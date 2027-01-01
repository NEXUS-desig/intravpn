"""业务逻辑：网关信息初始化、IP 分配、设备注册/吊销、下发配置。"""
from __future__ import annotations

import base64
import binascii
import ipaddress
import re
import sqlite3

from . import wg
from .config import settings
from .db import new_id, utcnow

_PLATFORMS = {"windows", "linux", "android", "macos", "ios", "other"}


class ServiceError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def validate_public_key(public_key: str) -> str:
    key = (public_key or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=", key):
        raise ServiceError(400, "公钥格式不正确（应为 32 字节的 Base64 编码）")
    try:
        raw = base64.b64decode(key, validate=True)
    except (binascii.Error, ValueError):
        raise ServiceError(400, "公钥格式不正确")
    if len(raw) != 32:
        raise ServiceError(400, "公钥长度不正确")
    return key


def ensure_server(conn: sqlite3.Connection) -> None:
    """首次启动时写入网关信息（之后由管理后台维护）。"""
    row = conn.execute("SELECT * FROM servers WHERE id = 1").fetchone()
    driver = wg.get_driver()
    if row:
        conn.execute("UPDATE servers SET driver = ? WHERE id = 1", (driver.mode,))
        return

    public_key = settings.wg_server_public_key.strip()
    if not public_key:
        # Linux 下尝试从真实接口读取公钥
        if driver.mode == "linux":
            res = driver._run(["wg", "show", settings.wg_interface, "public-key"])
            if res.returncode == 0 and res.stdout.strip():
                public_key = res.stdout.strip()
        if not public_key:
            _, public_key = wg.generate_keypair()

    endpoint = settings.wg_endpoint.strip() or f"127.0.0.1:{settings.wg_listen_port}"
    conn.execute(
        """INSERT INTO servers(id, name, endpoint, public_key, listen_port, subnet, dns, interface, driver, updated_at)
           VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        ("默认网关", endpoint, public_key, settings.wg_listen_port, settings.wg_subnet,
         settings.wg_dns, settings.wg_interface, driver.mode, utcnow()),
    )


def get_server(conn: sqlite3.Connection) -> dict:
    row = conn.execute("SELECT * FROM servers WHERE id = 1").fetchone()
    if not row:
        raise ServiceError(500, "网关未初始化")
    return dict(row)


def sync_peers(conn: sqlite3.Connection) -> None:
    """把数据库里所有有效设备同步到 WireGuard 驱动（启动时调用，忽略单个失败）。"""
    driver = wg.get_driver()
    rows = conn.execute("SELECT public_key, ip FROM devices WHERE status = 'active'").fetchall()
    for r in rows:
        try:
            driver.add_peer(r["public_key"], r["ip"])
        except Exception as exc:  # 单个节点失败不影响启动
            print(f"[wg] 同步节点失败 {r['public_key'][:8]}...: {exc}")


def _server_ip(subnet: str) -> ipaddress.IPv4Address:
    net = ipaddress.ip_network(subnet, strict=False)
    return next(net.hosts())


def allocate_ip(conn: sqlite3.Connection, subnet: str) -> str:
    net = ipaddress.ip_network(subnet, strict=False)
    used = {_server_ip(subnet)}
    for row in conn.execute("SELECT ip FROM devices WHERE status = 'active'").fetchall():
        try:
            used.add(ipaddress.ip_address(row["ip"]))
        except ValueError:
            continue
    for host in net.hosts():
        if host not in used:
            return str(host)
    raise ServiceError(409, "地址池已耗尽，请联系管理员扩容")


def device_to_dict(row: sqlite3.Row, peers: dict[str, dict] | None = None) -> dict:
    d = {
        "id": row["id"],
        "user_id": row["user_id"],
        "name": row["name"],
        "platform": row["platform"],
        "public_key": row["public_key"],
        "ip": row["ip"],
        "status": row["status"],
        "created_at": row["created_at"],
        "last_seen_at": row["last_seen_at"],
        "revoked_at": row["revoked_at"],
    }
    if "email" in row.keys():
        d["email"] = row["email"]
    if peers is not None:
        p = peers.get(row["public_key"])
        d["online"] = bool(p and p.get("latest_handshake") and (utcnow_ts() - p["latest_handshake"]) < settings.online_window_seconds)
        d["rx"] = int(p["rx"]) if p else 0
        d["tx"] = int(p["tx"]) if p else 0
        d["endpoint"] = p.get("endpoint", "") if p else ""
        d["latest_handshake"] = int(p.get("latest_handshake", 0)) if p else 0
    return d


def utcnow_ts() -> int:
    import time
    return int(time.time())


def register_device(conn: sqlite3.Connection, user_id: str, name: str, platform: str, public_key: str) -> tuple[dict, dict]:
    name = (name or "").strip()
    if not name or len(name) > 40:
        raise ServiceError(400, "设备名称长度需在 1~40 个字符之间")
    platform = (platform or "other").lower()
    if platform not in _PLATFORMS:
        platform = "other"
    public_key = validate_public_key(public_key)

    server = get_server(conn)
    active_count = conn.execute(
        "SELECT COUNT(*) AS c FROM devices WHERE user_id = ? AND status = 'active'", (user_id,)
    ).fetchone()["c"]
    if active_count >= settings.max_devices_per_user:
        raise ServiceError(409, f"最多可同时绑定 {settings.max_devices_per_user} 台设备，请先解绑旧设备")

    existing = conn.execute("SELECT * FROM devices WHERE public_key = ? AND status = 'active'", (public_key,)).fetchone()
    if existing:
        if existing["user_id"] == user_id and existing["status"] == "active":
            # 同一台设备重复注册：直接返回已有信息（幂等）
            return device_to_dict(existing), server
        raise ServiceError(409, "该密钥已被其他设备使用，请重新生成密钥")

    ip = allocate_ip(conn, server["subnet"])
    device_id = new_id()
    conn.execute(
        """INSERT INTO devices(id, user_id, name, platform, public_key, ip, status, created_at)
           VALUES (?,?,?,?,?,?, 'active', ?)""",
        (device_id, user_id, name, platform, public_key, ip, utcnow()),
    )
    try:
        wg.get_driver().add_peer(public_key, ip)
    except Exception as exc:
        raise ServiceError(502, f"网关添加节点失败：{exc}")
    row = conn.execute("SELECT * FROM devices WHERE id = ?", (device_id,)).fetchone()
    return device_to_dict(row), server


def revoke_device(conn: sqlite3.Connection, device_row: sqlite3.Row) -> None:
    if device_row["status"] != "active":
        return
    try:
        wg.get_driver().remove_peer(device_row["public_key"])
    except Exception as exc:
        raise ServiceError(502, f"网关移除节点失败：{exc}")
    conn.execute(
        "UPDATE devices SET status = 'revoked', revoked_at = ? WHERE id = ?", (utcnow(), device_row["id"])
    )


def build_connection_bundle(device: dict, server: dict) -> dict:
    """下发给客户端的连接参数（不含私钥，私钥只在客户端本地生成与保存）。"""
    subnet = server["subnet"]
    # 分流模式始终包含 VPN 网段（网关/DNS 在网段内），再追加额外内网网段
    parts = [subnet]
    for item in settings.wg_allowed_ips.split(","):
        item = item.strip()
        if item and item not in parts:
            parts.append(item)
    split_allowed = ", ".join(parts)
    return {
        "device": device,
        "address": f"{device['ip']}/32",
        "server": {
            "name": server["name"],
            "endpoint": server["endpoint"],
            "public_key": server["public_key"],
            "listen_port": server["listen_port"],
            "dns": server["dns"],
            "subnet": subnet,
        },
        "allowed_ips": split_allowed,
        "full_tunnel_allowed_ips": "0.0.0.0/0, ::/0",
    }
