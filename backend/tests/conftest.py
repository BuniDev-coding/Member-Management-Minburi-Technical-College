"""ตั้งค่าการทดสอบ: ใช้ฐานข้อมูล SQLite ชั่วคราว (ไม่แตะฐานข้อมูลจริง)

รัน:  cd backend && python -m pytest -q
ทดสอบกับ PostgreSQL: ตั้ง TEST_DATABASE_URL เป็นฐานข้อมูลเปล่าสำหรับทดสอบโดยเฉพาะ (ดู README)
"""
import os
import sys
import tempfile

import pytest

_TMP = tempfile.mkdtemp(prefix="avt-test-")
os.environ.update({
    "SECRET_KEY": "test-secret-key-for-pytest-only-0123456789",
    "DATABASE_URL": os.environ.get("TEST_DATABASE_URL")
    or "sqlite:///" + os.path.join(_TMP, "test.db").replace("\\", "/"),
    "UPLOAD_FOLDER": os.path.join(_TMP, "uploads"),
    "BACKUP_FOLDER": os.path.join(_TMP, "backups"),
    "SMTP_HOST": "",
    "CORS_ORIGINS": "",
    "TRUST_PROXY": "0",
    "FLASK_DEBUG": "0",
})
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import app as flask_app  # noqa: E402
from models import db, User  # noqa: E402

ADMIN_PW = "Admin12345"


@pytest.fixture(scope="session")
def app():
    flask_app.config["TESTING"] = True
    return flask_app


@pytest.fixture()
def client(app):
    return app.test_client()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def admin_token(app):
    """เข้าสู่ระบบด้วย admin เริ่มต้น เปลี่ยนรหัสผ่านตามที่ระบบบังคับ แล้วคืน token ที่ใช้งานได้"""
    c = app.test_client()
    r = c.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    assert r.status_code == 200, r.json
    assert r.json["must_change_password"] is True
    r = c.post("/api/auth/change-password", headers=auth(r.json["token"]),
               json={"old_password": "admin1234", "new_password": ADMIN_PW})
    assert r.status_code == 200, r.json
    return r.json["token"]


def make_user(app, username, role="registrar", password="Passw0rd99", club_id=None, scope="all", must_change=False):
    with app.app_context():
        u = User(username=username, full_name=f"ทดสอบ {username}", role=role, form_scope=scope, club_id=club_id)
        u.set_password(password, must_change=must_change)
        db.session.add(u)
        db.session.commit()
        return u.id


def login(client, username, password="Passw0rd99"):
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.json
    return r.json["token"]


def make_nid(n):
    """เลขบัตรประชาชนที่หลักตรวจสอบถูกต้อง สร้างจากตัวเลขลำดับ n (ไม่ซ้ำกันต่อ n)"""
    base = f"1{n:011d}"
    total = sum(int(base[i]) * (13 - i) for i in range(12))
    return base + str((11 - total % 11) % 10)
