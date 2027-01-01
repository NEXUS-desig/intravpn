"""FastAPI 依赖：当前用户、管理员校验。"""
from __future__ import annotations

import sqlite3

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .db import db_dep
from .security import decode_token

_bearer = HTTPBearer(auto_error=False)


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else ""


def _user_from_credentials(conn: sqlite3.Connection, cred: HTTPAuthorizationCredentials | None) -> sqlite3.Row:
    if cred is None or cred.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="未登录或登录已失效")
    payload = decode_token(cred.credentials)
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    row = conn.execute("SELECT * FROM users WHERE id = ?", (payload["sub"],)).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="账号不存在")
    if row["status"] != "active":
        raise HTTPException(status_code=403, detail="账号已被禁用，请联系管理员")
    return row


def get_current_user(
    cred: HTTPAuthorizationCredentials | None = Depends(_bearer),
    conn: sqlite3.Connection = Depends(db_dep),
) -> sqlite3.Row:
    return _user_from_credentials(conn, cred)


def require_admin(user: sqlite3.Row = Depends(get_current_user)) -> sqlite3.Row:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return user
