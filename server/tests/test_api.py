import base64
import os
import secrets


def pubkey() -> str:
    return base64.b64encode(secrets.token_bytes(32)).decode()


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def register(client, email: str, password: str = "Passw0rd!123", invite: str = ""):
    return client.post("/api/v1/auth/register", json={"email": email, "password": password, "name": "测试", "invite_code": invite})


def test_health(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json()["driver"] == "mock"


def test_register_login_me(client):
    email = f"u{secrets.token_hex(3)}@example.com"
    r = register(client, email)
    assert r.status_code == 200, r.text
    token = r.json()["token"]

    r = client.post("/api/v1/auth/login", json={"email": email, "password": "wrong-password"})
    assert r.status_code == 401

    r = client.post("/api/v1/auth/login", json={"email": email, "password": "Passw0rd!123"})
    assert r.status_code == 200

    r = client.get("/api/v1/auth/me", headers=auth(token))
    assert r.status_code == 200
    body = r.json()
    assert body["user"]["email"] == email
    assert body["device_count"] == 0

    # 重复注册
    assert register(client, email).status_code == 409
    # 弱密码
    assert register(client, f"x{secrets.token_hex(3)}@example.com", password="123").status_code == 422


def test_device_lifecycle(client):
    email = f"d{secrets.token_hex(3)}@example.com"
    token = register(client, email).json()["token"]
    h = auth(token)

    key = pubkey()
    r = client.post("/api/v1/devices", headers=h, json={"name": "办公室电脑", "platform": "windows", "public_key": key})
    assert r.status_code == 200, r.text
    bundle = r.json()
    assert bundle["address"].endswith("/32")
    assert bundle["server"]["public_key"]
    assert bundle["allowed_ips"] == "10.66.0.0/24"

    # 配置了额外内网网段时，分流 AllowedIPs = VPN 网段 + 额外网段
    from app import services
    from app.config import settings as _settings
    old_extra = _settings.wg_allowed_ips
    _settings.wg_allowed_ips = "192.168.122.0/24, 10.66.0.0/24, 172.16.0.0/12"
    try:
        bundle2 = services.build_connection_bundle(bundle["device"], bundle["server"])
    finally:
        _settings.wg_allowed_ips = old_extra
    assert bundle2["allowed_ips"] == "10.66.0.0/24, 192.168.122.0/24, 172.16.0.0/12"
    device_id = bundle["device"]["id"]

    # 幂等：同一公钥重复注册返回同一设备
    r2 = client.post("/api/v1/devices", headers=h, json={"name": "办公室电脑", "platform": "windows", "public_key": key})
    assert r2.status_code == 200 and r2.json()["device"]["id"] == device_id

    # 非法公钥
    bad = client.post("/api/v1/devices", headers=h, json={"name": "x", "platform": "linux", "public_key": "not-a-key"})
    assert bad.status_code == 400

    # 心跳
    hb = client.post(f"/api/v1/devices/{device_id}/heartbeat", headers=h, json={"rx": 1024, "tx": 2048})
    assert hb.status_code == 200

    # 连接参数下发（不含私钥）
    ci = client.get(f"/api/v1/devices/{device_id}/connection", headers=h)
    assert ci.status_code == 200
    assert ci.json()["server"]["public_key"] == bundle["server"]["public_key"]
    assert "private_key" not in str(ci.json()).lower()

    lst = client.get("/api/v1/devices", headers=h).json()["items"]
    assert len(lst) == 1
    assert lst[0]["rx"] == 1024 and lst[0]["tx"] == 2048
    assert lst[0]["online"] is True

    # 吊销
    assert client.delete(f"/api/v1/devices/{device_id}", headers=h).status_code == 200
    assert client.get("/api/v1/devices", headers=h).json()["items"] == []
    assert client.post(f"/api/v1/devices/{device_id}/heartbeat", headers=h, json={"rx": 1, "tx": 1}).status_code == 404

    # 吊销后 IP 可复用
    r3 = client.post("/api/v1/devices", headers=h, json={"name": "新设备", "platform": "android", "public_key": pubkey()})
    assert r3.status_code == 200
    assert r3.json()["device"]["ip"] == bundle["device"]["ip"]


def test_device_limit_and_other_user_conflict(client):
    email = f"l{secrets.token_hex(3)}@example.com"
    token = register(client, email).json()["token"]
    h = auth(token)
    keys = [pubkey() for _ in range(6)]
    for i in range(5):
        r = client.post("/api/v1/devices", headers=h, json={"name": f"dev{i}", "platform": "linux", "public_key": keys[i]})
        assert r.status_code == 200, r.text
    r = client.post("/api/v1/devices", headers=h, json={"name": "dev5", "platform": "linux", "public_key": keys[5]})
    assert r.status_code == 409

    # 别人用了同一公钥
    email2 = f"m{secrets.token_hex(3)}@example.com"
    h2 = auth(register(client, email2).json()["token"])
    r = client.post("/api/v1/devices", headers=h2, json={"name": "偷用", "platform": "linux", "public_key": keys[0]})
    assert r.status_code == 409


def test_admin_permissions_and_flow(client, admin_headers):
    email = f"n{secrets.token_hex(3)}@example.com"
    token = register(client, email).json()["token"]
    h = auth(token)

    # 普通用户不能访问管理接口
    assert client.get("/api/v1/admin/overview", headers=h).status_code == 403
    assert client.get("/api/v1/admin/overview").status_code == 401

    ov = client.get("/api/v1/admin/overview", headers=admin_headers).json()
    assert ov["users_total"] >= 2
    assert ov["server"]["subnet"] == "10.66.0.0/24"
    assert ov["driver"]["mode"] == "mock"

    # 用户列表 / 禁用 / 启用
    users = client.get("/api/v1/admin/users", headers=admin_headers, params={"q": email}).json()["items"]
    assert len(users) == 1
    uid = users[0]["id"]
    assert client.patch(f"/api/v1/admin/users/{uid}", headers=admin_headers, json={"status": "disabled"}).status_code == 200
    assert client.get("/api/v1/auth/me", headers=h).status_code == 403
    assert client.post("/api/v1/auth/login", json={"email": email, "password": "Passw0rd!123"}).status_code == 403
    assert client.patch(f"/api/v1/admin/users/{uid}", headers=admin_headers, json={"status": "active"}).status_code == 200
    assert client.get("/api/v1/auth/me", headers=h).status_code == 200

    # 管理员创建用户
    new_email = f"c{secrets.token_hex(3)}@example.com"
    r = client.post("/api/v1/admin/users", headers=admin_headers, json={"email": new_email, "password": "InitPass123"})
    assert r.status_code == 200, r.text
    assert client.post("/api/v1/auth/login", json={"email": new_email, "password": "InitPass123"}).status_code == 200

    # 不能禁用自己
    me = client.get("/api/v1/auth/me", headers=admin_headers).json()["user"]
    assert client.patch(f"/api/v1/admin/users/{me['id']}", headers=admin_headers, json={"status": "disabled"}).status_code == 400

    # 审计日志
    logs = client.get("/api/v1/admin/audit", headers=admin_headers).json()["items"]
    assert any(l["action"] == "admin.user_create" for l in logs)


def test_invite_and_registration_switch(client, admin_headers):
    # 开启邀请制
    r = client.put("/api/v1/admin/settings", headers=admin_headers, json={"require_invite": True})
    assert r.status_code == 200 and r.json()["require_invite"] is True

    email = f"i{secrets.token_hex(3)}@example.com"
    assert register(client, email).status_code == 400

    inv = client.post("/api/v1/admin/invites", headers=admin_headers, json={"max_uses": 1, "expires_hours": 24}).json()
    assert register(client, email, invite=inv["code"].lower()).status_code == 200
    # 已用完
    assert register(client, f"z{secrets.token_hex(3)}@example.com", invite=inv["code"]).status_code == 400

    # 关闭邀请制、关闭注册
    client.put("/api/v1/admin/settings", headers=admin_headers, json={"require_invite": False})
    client.put("/api/v1/admin/settings", headers=admin_headers, json={"allow_registration": False})
    assert register(client, f"y{secrets.token_hex(3)}@example.com").status_code == 403
    client.put("/api/v1/admin/settings", headers=admin_headers, json={"allow_registration": True})


def test_server_update_and_validation(client, admin_headers):
    srv = client.get("/api/v1/admin/server", headers=admin_headers).json()
    body = {
        "name": "上海机房",
        "endpoint": "vpn.example.com:51820",
        "public_key": srv["public_key"],
        "listen_port": 51820,
        "dns": "10.66.0.1",
    }
    r = client.put("/api/v1/admin/server", headers=admin_headers, json=body)
    assert r.status_code == 200 and r.json()["endpoint"] == "vpn.example.com:51820"

    # 下发给新设备的是更新后的地址
    email = f"s{secrets.token_hex(3)}@example.com"
    h = auth(register(client, email).json()["token"])
    bundle = client.post("/api/v1/devices", headers=h, json={"name": "pc", "platform": "windows", "public_key": pubkey()}).json()
    assert bundle["server"]["endpoint"] == "vpn.example.com:51820"
    assert bundle["server"]["name"] == "上海机房"

    bad = dict(body, public_key="bad")
    assert client.put("/api/v1/admin/server", headers=admin_headers, json=bad).status_code == 400


def test_overview_online_window_uses_settings(client, admin_headers):
    from app.config import settings
    email = f"w{secrets.token_hex(3)}@example.com"
    h = auth(register(client, email).json()["token"])
    dev = client.post("/api/v1/devices", headers=h, json={"name": "win", "platform": "windows", "public_key": pubkey()}).json()["device"]
    client.post(f"/api/v1/devices/{dev['id']}/heartbeat", headers=h, json={"rx": 1, "tx": 1})
    old_window = settings.online_window_seconds
    try:
        settings.online_window_seconds = 3600
        assert client.get("/api/v1/devices", headers=h).json()["items"][0]["online"] is True
        ov = client.get("/api/v1/admin/overview", headers=admin_headers).json()
        assert any(d["id"] == dev["id"] and d["online"] is True for d in ov["top_devices"])
        # 窗口设为 0：设备列表与概览必须都判定为离线
        settings.online_window_seconds = 0
        assert client.get("/api/v1/devices", headers=h).json()["items"][0]["online"] is False
        ov = client.get("/api/v1/admin/overview", headers=admin_headers).json()
        assert all(not d["online"] for d in ov["top_devices"] if d["id"] == dev["id"])
    finally:
        settings.online_window_seconds = old_window


def test_delete_user_aborts_when_gateway_removal_fails(client, admin_headers):
    from app import wg
    from app.wg import MockDriver

    class FailingRemoveDriver(MockDriver):
        def remove_peer(self, public_key: str) -> None:
            raise RuntimeError("wg remove simulated failure")

    email = f"g{secrets.token_hex(3)}@example.com"
    h = auth(register(client, email).json()["token"])
    dev = client.post("/api/v1/devices", headers=h, json={"name": "pc", "platform": "linux", "public_key": pubkey()}).json()["device"]
    uid = client.get("/api/v1/auth/me", headers=h).json()["user"]["id"]

    wg.set_driver(FailingRemoveDriver())
    try:
        r = client.delete(f"/api/v1/admin/users/{uid}", headers=admin_headers)
        assert r.status_code == 502, r.text
        # 用户和设备都还在（事务回滚），没有产生孤儿 peer
        assert client.get("/api/v1/auth/me", headers=h).status_code == 200
        items = client.get(f"/api/v1/admin/devices", headers=admin_headers).json()["items"]
        assert any(d["id"] == dev["id"] for d in items)
    finally:
        wg.set_driver(None)

    # 网关恢复后删除成功，设备一并吊销
    r = client.delete(f"/api/v1/admin/users/{uid}", headers=admin_headers)
    assert r.status_code == 200, r.text
    items = client.get(f"/api/v1/admin/devices", headers=admin_headers).json()["items"]
    assert all(d["id"] != dev["id"] for d in items)
