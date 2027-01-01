"""WireGuard 网关驱动。

- LinuxWGDriver: 在 Linux 网关机上调用 `wg` 命令实时增删对等端并读取流量。
- MockDriver:    开发/演示用，不碰系统网络，数据保存在内存中（管理后台会标注"模拟"）。
"""
from __future__ import annotations

import base64
import os
import platform
import secrets
import shutil
import subprocess
import threading
import time
from typing import Protocol

from .config import settings


class WGDriver(Protocol):
    mode: str

    def add_peer(self, public_key: str, ip: str) -> None: ...
    def remove_peer(self, public_key: str) -> None: ...
    def list_peers(self) -> dict[str, dict]: ...
    def touch(self, public_key: str, rx: int = 0, tx: int = 0) -> None: ...
    def check(self) -> tuple[bool, str]: ...


class MockDriver:
    """内存驱动：所有对等端只记录在进程内存里，用于没有 WireGuard 环境的开发演示。"""

    mode = "mock"

    def __init__(self) -> None:
        self._peers: dict[str, dict] = {}
        self._lock = threading.Lock()

    def add_peer(self, public_key: str, ip: str) -> None:
        with self._lock:
            self._peers.setdefault(
                public_key,
                {"ip": ip, "endpoint": "203.0.113.10:51820", "latest_handshake": 0, "rx": 0, "tx": 0},
            )

    def remove_peer(self, public_key: str) -> None:
        with self._lock:
            self._peers.pop(public_key, None)

    def list_peers(self) -> dict[str, dict]:
        with self._lock:
            return {k: dict(v) for k, v in self._peers.items()}

    def touch(self, public_key: str, rx: int = 0, tx: int = 0) -> None:
        with self._lock:
            peer = self._peers.get(public_key)
            if not peer:
                return
            peer["latest_handshake"] = int(time.time())
            peer["rx"] += rx
            peer["tx"] += tx

    def check(self) -> tuple[bool, str]:
        return True, "模拟模式（未连接真实 WireGuard 网关）"


class LinuxWGDriver:
    """调用 wg 工具操作内核/用户态 WireGuard 接口。需要以 root 运行后端（或配置 sudo）。"""

    mode = "linux"

    def __init__(self, interface: str) -> None:
        self.interface = interface

    def _run(self, args: list[str], timeout: int = 10) -> subprocess.CompletedProcess:
        return subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=False)

    def add_peer(self, public_key: str, ip: str) -> None:
        res = self._run(["wg", "set", self.interface, "peer", public_key, "allowed-ips", f"{ip}/32"])
        if res.returncode != 0:
            raise RuntimeError(f"wg set peer 失败: {res.stderr.strip()}")

    def remove_peer(self, public_key: str) -> None:
        res = self._run(["wg", "set", self.interface, "peer", public_key, "remove"])
        if res.returncode != 0:
            raise RuntimeError(f"wg remove peer 失败: {res.stderr.strip()}")

    def list_peers(self) -> dict[str, dict]:
        res = self._run(["wg", "show", self.interface, "dump"])
        if res.returncode != 0:
            return {}
        peers: dict[str, dict] = {}
        for line in res.stdout.strip().splitlines()[1:]:
            parts = line.split("\t")
            if len(parts) < 8:
                continue
            pub, _psk, endpoint, allowed, handshake, rx, tx, _ka = parts[:8]
            peers[pub] = {
                "ip": allowed.split("/")[0] if allowed else "",
                "endpoint": "" if endpoint == "(none)" else endpoint,
                "latest_handshake": int(handshake) if handshake.isdigit() else 0,
                "rx": int(rx) if rx.isdigit() else 0,
                "tx": int(tx) if tx.isdigit() else 0,
            }
        return peers

    def touch(self, public_key: str, rx: int = 0, tx: int = 0) -> None:
        # 真实网关的流量由内核统计，不需要额外写入
        return None

    def check(self) -> tuple[bool, str]:
        if not shutil.which("wg"):
            return False, "未找到 wg 命令（请安装 wireguard-tools）"
        res = self._run(["wg", "show", self.interface])
        if res.returncode != 0:
            return False, f"接口 {self.interface} 不可用: {res.stderr.strip()}"
        return True, f"接口 {self.interface} 正常"


_driver: WGDriver | None = None


def generate_keypair() -> tuple[str, str]:
    """仅用于 mock 模式生成一个形似 WireGuard 的公钥。"""
    priv = base64.b64encode(secrets.token_bytes(32)).decode()
    pub = base64.b64encode(secrets.token_bytes(32)).decode()
    return priv, pub


def get_driver() -> WGDriver:
    global _driver
    if _driver is not None:
        return _driver
    mode = settings.wg_driver
    if mode == "auto":
        mode = "linux" if (platform.system() == "Linux" and shutil.which("wg")) else "mock"
    if mode == "linux":
        _driver = LinuxWGDriver(settings.wg_interface)
    else:
        _driver = MockDriver()
    return _driver


def set_driver(driver: WGDriver | None) -> None:
    """测试用：注入驱动。"""
    global _driver
    _driver = driver
