"""认证：注册、登录、个人信息、修改密码。"""
from __future__ import annotations

import re
import sqlite3
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .. import wg
from ..config import settings
from ..db import audit, db_dep, get_setting, new_id, utcnow
from ..deps import client_ip, get_current_user
from ..security import create_token, hash_password, verify_password

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


class RegisterBody(BaseModel):
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=8, max_length=72)
    name: str = Field(default="", max_length=40)
    invite_code: str = Field(default="", max_length=64)


class LoginBody(BaseModel):
    email: str
    password: str


class PasswordBody(BaseModel):
    old_password: str
    new_password: str = Field(min_length=8, max_length=72)


def user_public(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "email": row["email"],
        "name": row["name"],
        "role": row["role"],
        "status": row["status"],
        "created_at": row["created_at"],
        "last_login_at": row["last_login_at"],
    }


def _consume_invite(conn: sqlite3.Connection, code: str) -> None:
    code = (code or "").strip().upper()
    if not code:
        raise HTTPException(status_code=400, detail="本站已开启邀请制，请输入邀请码")
    row = conn.execute("SELECT * FROM invite_codes WHERE code = ?", (code,)).fetchone()
    if not row or row["disabled"]:
        raise HTTPException(status_code=400, detail="邀请码无效")
    if row["expires_at"]:
        try:
            exp = datetime.strptime(row["expires_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        except ValueError:
            exp = None
        if exp and exp < datetime.now(timezone.utc):
            raise HTTPException(status_code=400, detail="邀请码已过期")
    if row["used_count"] >= row["max_uses"]:
        raise HTTPException(status_code=400, detail="邀请码已被用完")
    # 条件更新保证并发注册时不会超过 max_uses
    cur = conn.execute(
        "UPDATE invite_codes SET used_count = used_count + 1 WHERE code = ? AND disabled = 0 AND used_count < max_uses",
        (code,),
    )
    if cur.rowcount != 1:
        raise HTTPException(status_code=400, detail="邀请码已被用完")


@router.post("/register")
def register(body: RegisterBody, request: Request, conn: sqlite3.Connection = Depends(db_dep)):
    email = body.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="邮箱格式不正确")
    if get_setting(conn, "allow_registration", "1") != "1":
        raise HTTPException(status_code=403, detail="当前未开放注册，请联系管理员")
    if conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
        raise HTTPException(status_code=409, detail="该邮箱已注册")

    if get_setting(conn, "require_invite", "0") == "1":
        _consume_invite(conn, body.invite_code)

    uid = new_id()
    name = body.name.strip() or email.split("@")[0]
    conn.execute(
        "INSERT INTO users(id, email, name, password_hash, role, status, created_at, last_login_at) VALUES (?,?,?,?,?,?,?,?)",
        (uid, email, name, hash_password(body.password), "user", "active", utcnow(), utcnow()),
    )
    audit(conn, email, "auth.register", target=uid, ip=client_ip(request))
    token, exp = create_token(uid, "user")
    row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    return {"token": token, "expires_at": exp, "user": user_public(row)}


@router.post("/login")
def login(body: LoginBody, request: Request, conn: sqlite3.Connection = Depends(db_dep)):
    email = body.email.strip().lower()
    row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not row or not verify_password(body.password, row["password_hash"]):
        audit(conn, email, "auth.login_failed", ip=client_ip(request))
        raise HTTPException(status_code=401, detail="邮箱或密码错误")
    if row["status"] != "active":
        raise HTTPException(status_code=403, detail="账号已被禁用，请联系管理员")
    conn.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (utcnow(), row["id"]))
    audit(conn, email, "auth.login", target=row["id"], ip=client_ip(request))
    token, exp = create_token(row["id"], row["role"])
    return {"token": token, "expires_at": exp, "user": user_public(row)}


@router.get("/me")
def me(user: sqlite3.Row = Depends(get_current_user), conn: sqlite3.Connection = Depends(db_dep)):
    devices = conn.execute(
        "SELECT * FROM devices WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC", (user["id"],)
    ).fetchall()
    peers = wg.get_driver().list_peers()
    rx = sum(int(peers.get(d["public_key"], {}).get("rx", 0)) for d in devices)
    tx = sum(int(peers.get(d["public_key"], {}).get("tx", 0)) for d in devices)
    return {
        "user": user_public(user),
        "device_count": len(devices),
        "max_devices": settings.max_devices_per_user,
        "traffic": {"rx": rx, "tx": tx},
        "driver_mode": wg.get_driver().mode,
    }


@router.post("/password")
def change_password(body: PasswordBody, request: Request, user: sqlite3.Row = Depends(get_current_user),
                    conn: sqlite3.Connection = Depends(db_dep)):
    if not verify_password(body.old_password, user["password_hash"]):
        raise HTTPException(status_code=400, detail="原密码不正确")
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(body.new_password), user["id"]))
    audit(conn, user["email"], "auth.change_password", target=user["id"], ip=client_ip(request))
    return {"ok": True}
