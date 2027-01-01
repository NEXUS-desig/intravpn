"""SQLite 存储层：建表、种子数据、连接管理。"""
from __future__ import annotations

import contextlib
import sqlite3
import uuid
from datetime import datetime, timezone

from .config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,
    email       TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role        TEXT NOT NULL DEFAULT 'user',      -- user | admin
    status      TEXT NOT NULL DEFAULT 'active',    -- active | disabled
    created_at  TEXT NOT NULL,
    last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS devices (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    platform    TEXT NOT NULL DEFAULT 'unknown',   -- windows | linux | android | other
    public_key  TEXT NOT NULL,
    ip          TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'active',    -- active | revoked
    created_at  TEXT NOT NULL,
    last_seen_at TEXT,
    revoked_at  TEXT
);

CREATE TABLE IF NOT EXISTS servers (
    id          INTEGER PRIMARY KEY CHECK (id = 1),
    name        TEXT NOT NULL,
    endpoint    TEXT NOT NULL,
    public_key  TEXT NOT NULL,
    listen_port INTEGER NOT NULL,
    subnet      TEXT NOT NULL,
    dns         TEXT NOT NULL,
    interface   TEXT NOT NULL,
    driver      TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invite_codes (
    code        TEXT PRIMARY KEY,
    max_uses    INTEGER NOT NULL DEFAULT 1,
    used_count  INTEGER NOT NULL DEFAULT 0,
    expires_at  TEXT,
    created_by  TEXT,
    created_at  TEXT NOT NULL,
    disabled    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    actor       TEXT,
    action      TEXT NOT NULL,
    target      TEXT,
    detail      TEXT,
    ip          TEXT,
    created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_devices_ip_active ON devices(ip) WHERE status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS idx_devices_key_active ON devices(public_key) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs(created_at);
"""


def utcnow() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def new_id() -> str:
    return uuid.uuid4().hex


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(settings.db_path, timeout=30, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextlib.contextmanager
def get_conn():
    """每次请求一个短连接，退出时自动提交/回滚并关闭。"""
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def db_dep():
    """FastAPI 依赖：每个请求一个连接，请求结束自动提交/回滚并关闭。"""
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    from .security import hash_password

    with get_conn() as conn:
        conn.executescript(SCHEMA)

        # 默认管理员
        row = conn.execute("SELECT id FROM users WHERE email = ?", (settings.admin_email.lower(),)).fetchone()
        if not row:
            conn.execute(
                "INSERT INTO users(id, email, name, password_hash, role, status, created_at) VALUES (?,?,?,?,?,?,?)",
                (new_id(), settings.admin_email.lower(), "管理员", hash_password(settings.admin_password), "admin", "active", utcnow()),
            )

        # 默认设置项
        defaults = {
            "allow_registration": "1" if settings.default_allow_registration else "0",
            "require_invite": "1" if settings.default_require_invite else "0",
        }
        for k, v in defaults.items():
            conn.execute("INSERT OR IGNORE INTO settings(key, value) VALUES (?,?)", (k, v))


def get_setting(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def set_setting(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute(
        "INSERT INTO settings(key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )


def audit(conn: sqlite3.Connection, actor: str | None, action: str, target: str | None = None,
          detail: str | None = None, ip: str | None = None) -> None:
    conn.execute(
        "INSERT INTO audit_logs(actor, action, target, detail, ip, created_at) VALUES (?,?,?,?,?,?)",
        (actor, action, target, detail, ip, utcnow()),
    )
