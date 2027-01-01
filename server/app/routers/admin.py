"""管理后台 API（需管理员 JWT）。"""
from __future__ import annotations

import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from .. import services, wg
from ..config import settings
from ..db import audit, db_dep, get_setting, new_id, set_setting, utcnow
from ..deps import client_ip, require_admin
from ..security import hash_password
from ..services import ServiceError

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


# ---------- 概览 ----------
@router.get("/overview")
def overview(admin: sqlite3.Row = Depends(require_admin), conn: sqlite3.Connection = Depends(db_dep)):
    driver = wg.get_driver()
    peers = driver.list_peers()
    ok, message = driver.check()

    users_total = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
    users_active = conn.execute("SELECT COUNT(*) AS c FROM users WHERE status = 'active'").fetchone()["c"]
    devices = conn.execute(
        "SELECT d.*, u.email FROM devices d JOIN users u ON u.id = d.user_id WHERE d.status = 'active'"
    ).fetchall()
    online = 0
    rx = tx = 0
    rows = []
    now = int(datetime.now(timezone.utc).timestamp())
    for d in devices:
        p = peers.get(d["public_key"], {})
        last = int(p.get("latest_handshake", 0) or 0)
        is_online = bool(last and now - last < settings.online_window_seconds)
        online += 1 if is_online else 0
        rx += int(p.get("rx", 0) or 0)
        tx += int(p.get("tx", 0) or 0)
        rows.append({
            "id": d["id"], "name": d["name"], "email": d["email"], "platform": d["platform"],
            "ip": d["ip"], "online": is_online, "rx": int(p.get("rx", 0) or 0), "tx": int(p.get("tx", 0) or 0),
        })
    rows.sort(key=lambda x: x["rx"] + x["tx"], reverse=True)

    recent_audit = [dict(r) for r in conn.execute(
        "SELECT * FROM audit_logs ORDER BY id DESC LIMIT 8"
    ).fetchall()]
    return {
        "users_total": users_total,
        "users_active": users_active,
        "devices_active": len(devices),
        "devices_online": online,
        "traffic": {"rx": rx, "tx": tx},
        "driver": {"mode": driver.mode, "ok": ok, "message": message},
        "server": services.get_server(conn),
        "top_devices": rows[:8],
        "recent_audit": recent_audit,
    }


# ---------- 用户 ----------
class UserCreateBody(BaseModel):
    email: str
    password: str = Field(min_length=8, max_length=72)
    name: str = Field(default="", max_length=40)
    role: str = Field(default="user", pattern="^(user|admin)$")


class UserPatchBody(BaseModel):
    name: str | None = Field(default=None, max_length=40)
    status: str | None = Field(default=None, pattern="^(active|disabled)$")
    role: str | None = Field(default=None, pattern="^(user|admin)$")
    password: str | None = Field(default=None, min_length=8, max_length=72)


def _user_dict(conn: sqlite3.Connection, row: sqlite3.Row) -> dict:
    cnt = conn.execute(
        "SELECT COUNT(*) AS c FROM devices WHERE user_id = ? AND status = 'active'", (row["id"],)
    ).fetchone()["c"]
    return {
        "id": row["id"], "email": row["email"], "name": row["name"], "role": row["role"],
        "status": row["status"], "created_at": row["created_at"], "last_login_at": row["last_login_at"],
        "device_count": cnt,
    }


@router.get("/users")
def list_users(q: str = Query(default="", max_length=80), admin: sqlite3.Row = Depends(require_admin),
               conn: sqlite3.Connection = Depends(db_dep)):
    if q.strip():
        like = f"%{q.strip()}%"
        rows = conn.execute("SELECT * FROM users WHERE email LIKE ? OR name LIKE ? ORDER BY created_at DESC", (like, like)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
    return {"items": [_user_dict(conn, r) for r in rows]}


@router.post("/users")
def create_user(body: UserCreateBody, request: Request, admin: sqlite3.Row = Depends(require_admin),
                conn: sqlite3.Connection = Depends(db_dep)):
    email = body.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="邮箱格式不正确")
    if conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
        raise HTTPException(status_code=409, detail="该邮箱已存在")
    uid = new_id()
    conn.execute(
        "INSERT INTO users(id, email, name, password_hash, role, status, created_at) VALUES (?,?,?,?,?, 'active', ?)",
        (uid, email, body.name.strip() or email.split("@")[0], hash_password(body.password), body.role, utcnow()),
    )
    audit(conn, admin["email"], "admin.user_create", target=uid, detail=email, ip=client_ip(request))
    return _user_dict(conn, conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone())


@router.patch("/users/{user_id}")
def update_user(user_id: str, body: UserPatchBody, request: Request, admin: sqlite3.Row = Depends(require_admin),
                conn: sqlite3.Connection = Depends(db_dep)):
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="用户不存在")
    if user_id == admin["id"]:
        if body.status == "disabled":
            raise HTTPException(status_code=400, detail="不能禁用当前登录的管理员账号")
        if body.role == "user":
            raise HTTPException(status_code=400, detail="不能降级当前登录的管理员账号")
    if row["role"] == "admin" and (body.role == "user" or body.status == "disabled"):
        admins = conn.execute("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active'").fetchone()["c"]
        if admins <= 1:
            raise HTTPException(status_code=400, detail="至少需要保留一个可用的管理员")
    changes = []
    if body.name is not None:
        conn.execute("UPDATE users SET name = ? WHERE id = ?", (body.name.strip(), user_id)); changes.append("name")
    if body.status is not None:
        conn.execute("UPDATE users SET status = ? WHERE id = ?", (body.status, user_id)); changes.append(f"status={body.status}")
    if body.role is not None:
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (body.role, user_id)); changes.append(f"role={body.role}")
    if body.password is not None:
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(body.password), user_id)); changes.append("password")
    audit(conn, admin["email"], "admin.user_update", target=user_id, detail=", ".join(changes) or "无变化", ip=client_ip(request))
    return _user_dict(conn, conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone())


@router.delete("/users/{user_id}")
def delete_user(user_id: str, request: Request, admin: sqlite3.Row = Depends(require_admin),
                conn: sqlite3.Connection = Depends(db_dep)):
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="用户不存在")
    if user_id == admin["id"]:
        raise HTTPException(status_code=400, detail="不能删除当前登录的管理员账号")
    for d in conn.execute("SELECT * FROM devices WHERE user_id = ? AND status = 'active'", (user_id,)).fetchall():
        try:
            services.revoke_device(conn, d)
        except ServiceError as exc:
            # 网关移除失败时必须中止删除：否则数据库删除用户后对等端仍留在 wg0 中继续可连
            raise HTTPException(status_code=exc.status_code, detail=f"网关移除节点失败，已取消删除该用户：{exc.message}")
    conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
    audit(conn, admin["email"], "admin.user_delete", target=user_id, detail=row["email"], ip=client_ip(request))
    return {"ok": True}


# ---------- 设备 / 节点 ----------
@router.get("/devices")
def list_all_devices(admin: sqlite3.Row = Depends(require_admin), conn: sqlite3.Connection = Depends(db_dep)):
    peers = wg.get_driver().list_peers()
    rows = conn.execute(
        """SELECT d.*, u.email FROM devices d JOIN users u ON u.id = d.user_id
           WHERE d.status = 'active' ORDER BY d.created_at DESC"""
    ).fetchall()
    return {"items": [services.device_to_dict(r, peers) for r in rows]}


@router.delete("/devices/{device_id}")
def revoke_any_device(device_id: str, request: Request, admin: sqlite3.Row = Depends(require_admin),
                      conn: sqlite3.Connection = Depends(db_dep)):
    row = conn.execute(
        "SELECT d.*, u.email FROM devices d JOIN users u ON u.id = d.user_id WHERE d.id = ?", (device_id,)
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="设备不存在")
    try:
        services.revoke_device(conn, row)
    except ServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    audit(conn, admin["email"], "admin.device_revoke", target=device_id, detail=f"{row['email']} / {row['name']}", ip=client_ip(request))
    return {"ok": True}


# ---------- 网关配置 ----------
class ServerBody(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    endpoint: str = Field(min_length=3, max_length=120)
    public_key: str = Field(default="", max_length=128)
    listen_port: int = Field(ge=1, le=65535)
    dns: str = Field(min_length=1, max_length=120)


@router.get("/server")
def get_server(admin: sqlite3.Row = Depends(require_admin), conn: sqlite3.Connection = Depends(db_dep)):
    return services.get_server(conn)


@router.put("/server")
def update_server(body: ServerBody, request: Request, admin: sqlite3.Row = Depends(require_admin),
                  conn: sqlite3.Connection = Depends(db_dep)):
    try:
        pub = services.validate_public_key(body.public_key)
    except ServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    conn.execute(
        """UPDATE servers SET name = ?, endpoint = ?, public_key = ?, listen_port = ?, dns = ?, updated_at = ? WHERE id = 1""",
        (body.name.strip(), body.endpoint.strip(), pub, body.listen_port, body.dns.strip(), utcnow()),
    )
    audit(conn, admin["email"], "admin.server_update", target="server:1", detail=body.endpoint, ip=client_ip(request))
    return services.get_server(conn)


# ---------- 注册策略 ----------
class SettingsBody(BaseModel):
    allow_registration: bool | None = None
    require_invite: bool | None = None


@router.get("/settings")
def read_settings(admin: sqlite3.Row = Depends(require_admin), conn: sqlite3.Connection = Depends(db_dep)):
    return {
        "allow_registration": get_setting(conn, "allow_registration", "1") == "1",
        "require_invite": get_setting(conn, "require_invite", "0") == "1",
    }


@router.put("/settings")
def write_settings(body: SettingsBody, request: Request, admin: sqlite3.Row = Depends(require_admin),
                   conn: sqlite3.Connection = Depends(db_dep)):
    if body.allow_registration is not None:
        set_setting(conn, "allow_registration", "1" if body.allow_registration else "0")
    if body.require_invite is not None:
        set_setting(conn, "require_invite", "1" if body.require_invite else "0")
    audit(conn, admin["email"], "admin.settings_update", target="settings", ip=client_ip(request))
    return read_settings(admin, conn)


# ---------- 邀请码 ----------
class InviteBody(BaseModel):
    max_uses: int = Field(default=1, ge=1, le=1000)
    expires_hours: int = Field(default=24, ge=0, le=24 * 365)


@router.get("/invites")
def list_invites(admin: sqlite3.Row = Depends(require_admin), conn: sqlite3.Connection = Depends(db_dep)):
    rows = conn.execute("SELECT * FROM invite_codes ORDER BY created_at DESC").fetchall()
    now = utcnow()
    items = []
    for r in rows:
        expired = bool(r["expires_at"] and r["expires_at"] < now)
        items.append({
            "code": r["code"], "max_uses": r["max_uses"], "used_count": r["used_count"],
            "expires_at": r["expires_at"], "created_at": r["created_at"], "disabled": bool(r["disabled"]),
            "exhausted": r["used_count"] >= r["max_uses"], "expired": expired,
        })
    return {"items": items}


@router.post("/invites")
def create_invite(body: InviteBody, request: Request, admin: sqlite3.Row = Depends(require_admin),
                  conn: sqlite3.Connection = Depends(db_dep)):
    code = secrets.token_hex(4).upper()
    expires_at = None
    if body.expires_hours > 0:
        expires_at = (datetime.now(timezone.utc) + timedelta(hours=body.expires_hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
    conn.execute(
        "INSERT INTO invite_codes(code, max_uses, used_count, expires_at, created_by, created_at) VALUES (?,?,0,?,?,?)",
        (code, body.max_uses, expires_at, admin["email"], utcnow()),
    )
    audit(conn, admin["email"], "admin.invite_create", target=code, detail=f"max_uses={body.max_uses}", ip=client_ip(request))
    return {"code": code, "max_uses": body.max_uses, "used_count": 0, "expires_at": expires_at, "disabled": False,
            "exhausted": False, "expired": False, "created_at": utcnow()}


@router.delete("/invites/{code}")
def disable_invite(code: str, request: Request, admin: sqlite3.Row = Depends(require_admin),
                   conn: sqlite3.Connection = Depends(db_dep)):
    conn.execute("UPDATE invite_codes SET disabled = 1 WHERE code = ?", (code.upper(),))
    audit(conn, admin["email"], "admin.invite_disable", target=code.upper(), ip=client_ip(request))
    return {"ok": True}


# ---------- 审计日志 ----------
@router.get("/audit")
def audit_logs(limit: int = Query(default=100, ge=1, le=500), admin: sqlite3.Row = Depends(require_admin),
               conn: sqlite3.Connection = Depends(db_dep)):
    rows = conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return {"items": [dict(r) for r in rows]}
