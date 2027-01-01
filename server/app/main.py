"""应用入口。"""
from __future__ import annotations

import pathlib
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from . import services, wg
from .config import settings
from .db import connect, init_db
from .routers import admin, auth, devices

STATIC_DIR = pathlib.Path(__file__).resolve().parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    conn = connect()
    try:
        services.ensure_server(conn)
        services.sync_peers(conn)
        conn.commit()
    finally:
        conn.close()
    ok, msg = wg.get_driver().check()
    print(f"[{settings.app_name}] 网关驱动: {wg.get_driver().mode} -> {msg}")
    yield


app = FastAPI(title=f"{settings.app_name} API", version="1.0.0", lifespan=lifespan, docs_url="/api/docs", redoc_url=None)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(services.ServiceError)
async def _service_error_handler(_: Request, exc: services.ServiceError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


@app.get("/api/v1/health")
def health():
    driver = wg.get_driver()
    ok, msg = driver.check()
    return {"ok": ok, "app": settings.app_name, "driver": driver.mode, "message": msg}


@app.get("/", include_in_schema=False)
def index():
    return RedirectResponse(url="/admin/")


app.include_router(auth.router)
app.include_router(devices.router)
app.include_router(admin.router)

app.mount("/admin", StaticFiles(directory=str(STATIC_DIR / "admin"), html=True), name="admin")
