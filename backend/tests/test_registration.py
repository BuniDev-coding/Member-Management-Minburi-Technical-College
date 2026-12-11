"""สมัครใช้งาน (นักเรียน): ตรวจข้อมูล ป้องกันสมัครซ้ำ และโปรไฟล์"""
from conftest import auth, make_nid

BASE = {"prefix": "นางสาว", "first_name": "สมหญิง", "last_name": "ใจดี", "student_code": "66100001",
        "phone": "081-234-5678", "username": "somying", "email": "Somying@Example.com",
        "password": "Somying99", "password2": "Somying99", "pdpa": True,
        "national_id": make_nid(100), "birth_date": "2008-05-17"}


def reg(client, **over):
    return client.post("/api/portal/register", json={**BASE, **over})


def test_register_success_and_normalise(client):
    r = reg(client, first_name="  สมหญิง  ", last_name="ใจดี")
    assert r.status_code == 201, r.json
    s = r.json["student"]
    assert s["first_name"] == "สมหญิง" and s["phone"] == "0812345678" and s["email"] == "somying@example.com"


def test_register_duplicates_blocked(client):
    reg(client)   # อาจสร้างแล้วจากเทสต์ก่อน
    r = reg(client, username="SOMYING", student_code="66100002", email="x1@example.com", national_id=make_nid(101))
    assert r.status_code == 422 and "username" in r.json["errors"]
    r = reg(client, username="somying2", email="x2@example.com", national_id=make_nid(102))
    assert "student_code" in r.json["errors"]
    r = reg(client, username="somying3", student_code="66100003", email="SOMYING@example.com", national_id=make_nid(103))
    assert "email" in r.json["errors"]
    r = reg(client, username="somying4", student_code="66100004", email="x4@example.com")   # เลขบัตรซ้ำ
    assert "national_id" in r.json["errors"]


def test_register_field_validation(client):
    r = reg(client, username="valid01", student_code="66100009", email="", prefix="Mr", first_name="สม1",
            phone="021234567", password="abc", pdpa=False, national_id="1234567890123", birth_date="2025-01-01")
    errs = r.json["errors"]
    for k in ("prefix", "first_name", "phone", "password", "pdpa", "national_id", "birth_date"):
        assert k in errs, k


def test_register_check_endpoint(client):
    reg(client)
    r = client.post("/api/portal/register/check", json={"username": "somying", "phone": "0812345678"})
    assert "username" in r.json["errors"] and "phone" not in r.json["errors"]


def test_login_with_student_code(client):
    reg(client)
    r = client.post("/api/portal/login", json={"username": "66100001", "password": "Somying99"})
    assert r.status_code == 200


def test_student_code_locked_after_submit(app, client):
    from models import db, Application, Student
    r = reg(client, username="locker1", student_code="66100077", email="locker@example.com", national_id=make_nid(177))
    tok, sid = r.json["token"], r.json["student"]["id"]
    with app.app_context():
        db.session.add(Application(form_type="10", student_id=sid, status="submitted", first_name="a", last_name="b",
                                   app_no="2569/9001"))
        db.session.commit()
    r = client.put("/api/portal/profile", headers=auth(tok), json={"student_code": "66100078"})
    assert r.status_code == 422 and "student_code" in r.json["errors"]
    with app.app_context():
        assert db.session.get(Student, sid).student_code == "66100077"


def test_staff_reset_forces_student_change(client, admin_token):
    r = reg(client, username="forgetful", student_code="66100088", email="forget@example.com", national_id=make_nid(188))
    sid, old_tok = r.json["student"]["id"], r.json["token"]
    r = client.post(f"/api/students/{sid}/reset-password", headers=auth(admin_token), json={})
    assert r.status_code == 200
    temp = r.json["password"]
    assert client.get("/api/portal/me", headers=auth(old_tok)).status_code == 401   # token เดิมถูกยกเลิก
    r = client.post("/api/portal/login", json={"username": "forgetful", "password": temp})
    assert r.json["must_change_password"] is True
    tok = r.json["token"]
    assert client.get("/api/portal/applications", headers=auth(tok)).status_code == 403
    r = client.post("/api/portal/change-password", headers=auth(tok),
                    json={"old_password": temp, "new_password": "Remember99"})
    assert r.status_code == 200
    assert client.get("/api/portal/applications", headers=auth(r.json["token"])).status_code == 200


# ---------------------------------------------------------------------
# ลืมรหัสผ่านด้วยการยืนยันตัวตน (รหัสนักศึกษา + เลขบัตรประชาชน)
# ---------------------------------------------------------------------
def _reset(client, **over):
    body = {"student_code": "66200001", "national_id": make_nid(201), "password": "BrandNew88", "password2": "BrandNew88"}
    return client.post("/api/portal/reset-password", json={**body, **over})


def test_reset_by_identity(client):
    r = reg(client, username="idreset", student_code="66200001", email="idreset@example.com",
            national_id=make_nid(201), birth_date="2007-02-03", phone="0891112222")
    assert r.status_code == 201, r.json
    old_tok = r.json["token"]
    # ข้อมูลผิดทีละอย่าง → ข้อความเดียวกัน ไม่บอกว่าช่องไหนผิด
    msgs = {_reset(client, national_id=make_nid(299)).json["message"],
            _reset(client, student_code="66209999").json["message"]}
    assert len(msgs) == 1
    # ไม่ต้องใช้วันเกิด / เบอร์มือถือแล้ว (ส่งมาผิดก็ไม่มีผล)
    assert _reset(client, national_id=make_nid(299), phone="0800000000").status_code == 400
    r = _reset(client)
    assert r.status_code == 200 and r.json["username"] == "idreset"
    assert client.get("/api/portal/me", headers=auth(old_tok)).status_code == 401   # token เดิมถูกยกเลิก
    assert client.post("/api/portal/login", json={"username": "idreset", "password": "BrandNew88"}).status_code == 200


def test_reset_by_identity_lockout(client):
    reg(client, username="idlock", student_code="66200005", email="idlock@example.com",
        national_id=make_nid(205), birth_date="2007-02-03", phone="0891115555")
    codes = [_reset(client, student_code="66200005", national_id=make_nid(299)).status_code for _ in range(5)]
    assert codes[:4] == [400] * 4 and codes[4] == 423
    # ล็อกแล้ว ข้อมูลถูกก็ยังตั้งรหัสไม่ได้
    assert _reset(client, student_code="66200005", national_id=make_nid(205)).status_code == 423


def test_legacy_student_adds_national_id_once(app, client):
    from models import db, Student
    with app.app_context():
        st = Student(username="legacy1", first_name="เก่า", last_name="ก่อน", student_code="66200009", phone="0812220009")
        st.set_password("Legacy999")
        db.session.add(st)
        db.session.commit()
    tok = client.post("/api/portal/login", json={"username": "legacy1", "password": "Legacy999"}).json["token"]
    assert client.get("/api/portal/me", headers=auth(tok)).json["student"]["has_national_id"] is False
    r = client.put("/api/portal/profile", headers=auth(tok), json={"national_id": make_nid(100)})   # ซ้ำกับคนอื่น
    assert r.status_code == 422 and "national_id" in r.json["errors"]
    r = client.put("/api/portal/profile", headers=auth(tok), json={"national_id": make_nid(209)})
    assert r.status_code == 200 and r.json["student"]["has_national_id"] is True
    r = client.put("/api/portal/profile", headers=auth(tok), json={"national_id": make_nid(210)})   # เปลี่ยนเองไม่ได้
    assert r.status_code == 422


def test_national_id_never_stored_plain(app, client):
    from models import db
    reg(client)
    with app.app_context():
        raw = db.session.execute(db.text("SELECT national_id_hash FROM students WHERE username='somying'")).scalar()
    assert raw and make_nid(100) not in raw and len(raw) == 64
