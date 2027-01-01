"""集中配置。全部可通过环境变量覆盖，便于 Linux 服务器部署。"""
from __future__ import annotations

import os
import pathlib
import secrets

BASE_DIR = pathlib.Path(__file__).resolve().parent.parent  # server/
DATA_DIR = pathlib.Path(os.getenv("VPN_DATA_DIR", BASE_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)


def _load_or_create_secret() -> str:
    env = os.getenv("VPN_JWT_SECRET")
    if env:
        return env
    key_file = DATA_DIR / "jwt_secret.key"
    if key_file.exists():
        return key_file.read_text(encoding="utf-8").strip()
    secret = secrets.token_urlsafe(48)
    key_file.write_text(secret, encoding="utf-8")
    return secret


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


class Settings:
    # --- 基础 ---
    app_name: str = os.getenv("VPN_APP_NAME", "IntraVPN")
    db_path: str = os.getenv("VPN_DB_PATH", str(DATA_DIR / "vpn.db"))
    jwt_secret: str = _load_or_create_secret()
    jwt_algorithm: str = "HS256"
    token_ttl_hours: int = int(os.getenv("VPN_TOKEN_TTL_HOURS", "168"))  # 7 天

    # --- 默认管理员（首次启动写入数据库，之后以数据库为准） ---
    admin_email: str = os.getenv("VPN_ADMIN_EMAIL", "admin@example.com")
    admin_password: str = os.getenv("VPN_ADMIN_PASSWORD", "Admin@123456")

    # --- WireGuard 网关 ---
    # auto: Linux 且能找到 wg 命令时使用 linux 驱动，否则 mock；也可强制 mock / linux
    wg_driver: str = os.getenv("VPN_WG_DRIVER", "auto").lower()
    wg_interface: str = os.getenv("VPN_WG_INTERFACE", "wg0")
    wg_subnet: str = os.getenv("VPN_WG_SUBNET", "10.66.0.0/24")
    wg_endpoint: str = os.getenv("VPN_WG_ENDPOINT", "")  # 例如 vpn.example.com:51820
    wg_listen_port: int = int(os.getenv("VPN_WG_LISTEN_PORT", "51820"))
    wg_server_public_key: str = os.getenv("VPN_WG_SERVER_PUBLIC_KEY", "")
    wg_dns: str = os.getenv("VPN_DNS", "10.66.0.1")
    # 允许访问的目标网段（默认只走内网网段，即分流模式）
    wg_allowed_ips: str = os.getenv("VPN_WG_ALLOWED_IPS", "")

    # --- 业务限制 ---
    max_devices_per_user: int = int(os.getenv("VPN_MAX_DEVICES", "5"))
    default_require_invite: bool = _env_bool("VPN_REQUIRE_INVITE", False)
    default_allow_registration: bool = _env_bool("VPN_ALLOW_REGISTRATION", True)
    online_window_seconds: int = int(os.getenv("VPN_ONLINE_WINDOW", "180"))


settings = Settings()
