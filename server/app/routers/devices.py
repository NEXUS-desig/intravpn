"""设备管理：注册/列表/吊销/心跳。"""
from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .. import services, wg
from ..db import audit, db_dep, utcnow
from ..deps import client_ip, get_current_user
from ..services import ServiceError

router = APIRouter(prefix="/api/v1/devices", tags=["devices"])


class DeviceCreateBody(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    platform: str = Field(default="other", max_length=16)
    public_key: str = Field(default="", max_length=128)


class HeartbeatBody(BaseModel):
    rx: int = Field(default=0, ge=0)
    tx: int = Field(default=0, ge=0)


def _raise(exc: ServiceError):
    raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.get("")
def list_devices(user: sqlite3.Row = Depends(get_current_user), conn: sqlite3.Connection = Depends(db_dep)):
    peers = wg.get_driver().list_peers()
    rows = conn.execute(
        "SELECT * FROM devices WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC", (user["id"],)
    ).fetchall()
    return {"items": [services.device_to_dict(r, peers) for r in rows]}


@router.post("")
def create_device(body: DeviceCreateBody, request: Request, user: sqlite3.Row = Depends(get_current_user),
                  conn: sqlite3.Connection = Depends(db_dep)):
    try:
        device, server = services.register_device(conn, user["id"], body.name, body.platform, body.public_key)
    except ServiceError as exc:
        _raise(exc)
    audit(conn, user["email"], "device.register", target=device["id"], detail=f"{device['name']} ({device['platform']}) {device['ip']}", ip=client_ip(request))
    return services.build_connection_bundle(device, server)


@router.get("/{device_id}/connection")
def connection_info(device_id: str, user: sqlite3.Row = Depends(get_current_user), conn: sqlite3.Connection = Depends(db_dep)):
    row = conn.execute(
        "SELECT * FROM devices WHERE id = ? AND user_id = ? AND status = 'active'", (device_id, user["id"])
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="设备不存在或已被吊销")
    device = services.device_to_dict(row, wg.get_driver().list_peers())
    return services.build_connection_bundle(device, services.get_server(conn))


@router.delete("/{device_id}")
def delete_device(device_id: str, request: Request, user: sqlite3.Row = Depends(get_current_user),
                  conn: sqlite3.Connection = Depends(db_dep)):
    row = conn.execute("SELECT * FROM devices WHERE id = ? AND user_id = ?", (device_id, user["id"])).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="设备不存在")
    try:
        services.revoke_device(conn, row)
    except ServiceError as exc:
        _raise(exc)
    audit(conn, user["email"], "device.revoke", target=device_id, detail=row["name"], ip=client_ip(request))
    return {"ok": True}


@router.post("/{device_id}/heartbeat")
def heartbeat(device_id: str, body: HeartbeatBody, user: sqlite3.Row = Depends(get_current_user),
              conn: sqlite3.Connection = Depends(db_dep)):
    row = conn.execute(
        "SELECT * FROM devices WHERE id = ? AND user_id = ? AND status = 'active'", (device_id, user["id"])
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="设备不存在或已被吊销")
    conn.execute("UPDATE devices SET last_seen_at = ? WHERE id = ?", (utcnow(), device_id))
    wg.get_driver().touch(row["public_key"], body.rx, body.tx)
    return {"ok": True, "server_time": utcnow()}
