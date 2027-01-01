"""密码哈希与 JWT。"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import settings


def hash_password(password: str) -> str:
    # bcrypt 只处理前 72 字节
    return bcrypt.hashpw(password.encode("utf-8")[:72], bcrypt.gensalt(rounds=11)).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8")[:72], password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_token(user_id: str, role: str) -> tuple[str, int]:
    now = datetime.now(timezone.utc)
    exp = now + timedelta(hours=settings.token_ttl_hours)
    payload = {"sub": user_id, "role": role, "iat": int(now.timestamp()), "exp": int(exp.timestamp())}
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token, int(exp.timestamp())


def decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        return None
