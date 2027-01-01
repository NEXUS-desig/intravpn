import os
import pathlib
import sys
import tempfile

_tmp = tempfile.mkdtemp(prefix="intravpn-test-")
os.environ["VPN_DATA_DIR"] = _tmp
os.environ["VPN_DB_PATH"] = os.path.join(_tmp, "test.db")
os.environ["VPN_WG_DRIVER"] = "mock"
os.environ["VPN_ADMIN_EMAIL"] = "admin@example.com"
os.environ["VPN_ADMIN_PASSWORD"] = "Admin@123456"

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def admin_headers(client):
    r = client.post("/api/v1/auth/login", json={"email": "admin@example.com", "password": "Admin@123456"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}
