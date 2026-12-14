"""การเข้าสู่ระบบ รหัสผ่าน Session และการลืมรหัสผ่าน"""
from conftest import auth, make_user, login, make_nid


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json["status"] == "ok"
    assert r.headers["Cache-Control"] == "no-store"
    assert r.headers["X-Content-Type-Options"] == "nosniff"


def test_default_admin_must_change_password(app, client):
    make_user(app, "mustchange", "registrar", must_change=True)
    tok = login(client, "mustchange")
    r = client.get("/api/applications/stats", headers=auth(tok))
    assert r.status_code == 403 and r.json["code"] == "password_change_required"
    assert client.get("/api/auth/me", headers=auth(tok)).status_code == 200


def test_change_password_revokes_old_tokens(app, client):
    make_user(app, "changer", "registrar")
    old = login(client, "changer")
    other_device = login(client, "changer")
    r = client.post("/api/auth/change-password", headers=auth(old),
                    json={"old_password": "Passw0rd99", "new_password": "NewPass123"})
    assert r.status_code == 200
    new = r.json["token"]
    assert client.get("/api/auth/me", headers=auth(other_device)).json["code"] == "revoked"
    assert client.get("/api/auth/me", headers=auth(new)).status_code == 200


def test_password_policy(app, client):
    make_user(app, "policy", "registrar")
    tok = login(client, "policy")
    for bad in ("short1", "onlyletters", "1234567890", "policy", "password123"):
        r = client.post("/api/auth/change-password", headers=auth(tok),
                        json={"old_password": "Passw0rd99", "new_password": bad})
        assert r.status_code == 422, bad
    r = client.post("/api/auth/change-password", headers=auth(tok),
                    json={"old_password": "Passw0rd99", "new_password": "Passw0rd99"})
    assert r.status_code == 422   # ซ้ำรหัสเดิม


def test_lockout_after_failed_logins(app, client):
    make_user(app, "locky", "registrar")
    for _ in range(4):
        assert client.post("/api/auth/login", json={"username": "locky", "password": "wrong"}).status_code == 401
    r = client.post("/api/auth/login", json={"username": "locky", "password": "wrong"})
    assert r.status_code == 423
    # ล็อกแล้วแม้รหัสถูกก็เข้าไม่ได้
    assert client.post("/api/auth/login", json={"username": "locky", "password": "Passw0rd99"}).status_code == 423


def test_username_case_insensitive(app, client):
    make_user(app, "CaseUser", "registrar")
    assert client.post("/api/auth/login", json={"username": "caseuser", "password": "Passw0rd99"}).status_code == 200


def test_logout_everywhere(app, client):
    make_user(app, "leaver", "registrar")
    a, b = login(client, "leaver"), login(client, "leaver")
    assert client.post("/api/auth/logout", headers=auth(a), json={}).status_code == 200
    assert client.get("/api/auth/me", headers=auth(b)).status_code == 200   # ออกเฉพาะเครื่องนี้
    client.post("/api/auth/logout", headers=auth(a), json={"all": True})
    assert client.get("/api/auth/me", headers=auth(b)).status_code == 401


def test_forgot_password_without_mail(client):
    r = client.post("/api/auth/forgot-password", json={"account": "staff", "identifier": "admin"})
    assert r.status_code == 200 and r.json["mail"] is False


def test_reset_token_single_use(app, client):
    from models import User
    from utils.security import create_reset_token
    make_user(app, "resetme", "registrar")
    with app.test_request_context():
        token = create_reset_token(User.query.filter_by(username="resetme").first(), "staff")
    r = client.post("/api/auth/reset-password", json={"token": token, "password": "Fresh1234"})
    assert r.status_code == 200, r.json
    assert login(client, "resetme", "Fresh1234")
    r = client.post("/api/auth/reset-password", json={"token": token, "password": "Again1234"})
    assert r.status_code == 400   # ใช้ซ้ำไม่ได้
    assert client.post("/api/auth/reset-password", json={"token": "garbage", "password": "Again1234"}).status_code == 400


def test_student_token_rejected_by_staff_api(client):
    r = client.post("/api/portal/register", json={
        "prefix": "นาย", "first_name": "แยก", "last_name": "โทเค็น", "student_code": "66000001",
        "phone": "0812345601", "username": "tokensplit", "national_id": make_nid(1), "birth_date": "2008-01-01", "password": "Stud3nt99", "password2": "Stud3nt99",
        "pdpa": True})
    assert r.status_code == 201, r.json
    st = r.json["token"]
    assert client.get("/api/auth/me", headers=auth(st)).json["code"] == "wrong_type"


def test_cors_closed_by_default(client):
    r = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in r.headers
