"""สิทธิ์และขอบเขตข้อมูล: ADMIN / นายทะเบียน (อวท.10 · อวท.06 · ทั้งสองแบบ)"""
import pytest

from conftest import auth, make_user, login


@pytest.fixture(scope="module")
def clubs_and_apps(app):
    """ชมรม A/B และใบสมัคร อวท.06 ชมรมละ 1 ฉบับ + อวท.10 อีก 1 ฉบับ"""
    from models import db, Club, Student, Application
    with app.app_context():
        a, b = Club(name="ชมรมทดสอบ A"), Club(name="ชมรมทดสอบ B")
        st = Student(username="clubkid", first_name="ชมรม", last_name="ทดสอบ", student_code="66900001")
        st.set_password("Kid12345")
        db.session.add_all([a, b, st])
        db.session.flush()
        apps = [Application(form_type="06", student_id=st.id, status="submitted", first_name="ก", last_name="ข",
                            club_id=a.id, club_name=a.name, app_no="2569/8001"),
                Application(form_type="06", student_id=st.id, status="submitted", first_name="ค", last_name="ง",
                            club_id=b.id, club_name=b.name, app_no="2569/8002"),
                Application(form_type="10", student_id=st.id, status="submitted", first_name="จ", last_name="ฉ",
                            app_no="2569/8003")]
        db.session.add_all(apps)
        db.session.commit()
        return {"a": a.id, "b": b.id, "app_a": apps[0].id, "app_b": apps[1].id, "app_10": apps[2].id}


def _ids(client, tok):
    r = client.get("/api/applications", headers=auth(tok), query_string={"per_page": 200})
    return {i["id"] for i in r.json["items"]}


def test_registrar_all_sees_both_forms(app, client, clubs_and_apps):
    make_user(app, "reg_all", scope="all")
    tok = login(client, "reg_all")
    assert {clubs_and_apps["app_a"], clubs_and_apps["app_b"], clubs_and_apps["app_10"]} <= _ids(client, tok)
    assert client.get("/api/students", headers=auth(tok)).status_code == 200
    for path in ("/api/users", "/api/backups"):
        assert client.get(path, headers=auth(tok)).status_code == 403, path   # เฉพาะ ADMIN


def test_registrar_10_only(app, client, clubs_and_apps):
    make_user(app, "reg_10", scope="10")
    tok = login(client, "reg_10")
    ids = _ids(client, tok)
    assert clubs_and_apps["app_10"] in ids and clubs_and_apps["app_a"] not in ids
    assert client.get(f"/api/applications/{clubs_and_apps['app_a']}", headers=auth(tok)).status_code == 404
    assert client.get("/api/news", headers=auth(tok)).status_code == 200   # ดูแลระดับองค์การได้


def test_registrar_06_all_clubs(app, client, clubs_and_apps):
    make_user(app, "reg_06", scope="06")
    tok = login(client, "reg_06")
    ids = _ids(client, tok)
    assert {clubs_and_apps["app_a"], clubs_and_apps["app_b"]} <= ids and clubs_and_apps["app_10"] not in ids
    assert client.get(f"/api/applications/{clubs_and_apps['app_10']}", headers=auth(tok)).status_code == 404


def test_registrar_06_single_club(app, client, clubs_and_apps):
    make_user(app, "reg_06a", scope="06", club_id=clubs_and_apps["a"])
    tok = login(client, "reg_06a")
    assert _ids(client, tok) == {clubs_and_apps["app_a"]}
    assert client.post(f"/api/applications/{clubs_and_apps['app_b']}/reject", headers=auth(tok),
                       json={"reason": "x"}).status_code == 404
    assert [c["id"] for c in client.get("/api/clubs", headers=auth(tok)).json["items"]] == [clubs_and_apps["a"]]


def test_registrar_06_blocked_from_org_data(app, client, clubs_and_apps):
    make_user(app, "reg_06b", scope="06")
    tok = login(client, "reg_06b")
    for path in ("/api/students", "/api/news", "/api/app-settings", "/api/members", "/api/users", "/api/dashboard"):
        assert client.get(path, headers=auth(tok)).status_code == 403, path
    assert client.delete(f"/api/applications/{clubs_and_apps['app_b']}", headers=auth(tok)).status_code == 403
    # เพิ่ม/ลบชมรม: นายทะเบียน อวท.06 ทุกชมรมทำได้ (ดู test_club_permissions_by_scope) · ประจำชมรมทำไม่ได้


def test_admin_creates_registrar(client, admin_token, clubs_and_apps):
    r = client.post("/api/users", headers=auth(admin_token), json={
        "username": "newreg", "prefix": "นาย", "first_name": "ครู", "last_name": "ชมรม", "role": "registrar",
        "form_scope": "06", "club_id": clubs_and_apps["a"], "phone": "0812223333"})
    assert r.status_code == 201, r.json
    item = r.json["item"]
    assert r.json["temp_password"] and item["must_change_password"] is True
    assert item["full_name"] == "ครู ชมรม" and item["form_scope"] == "06" and item["club_id"] == clubs_and_apps["a"]
    assert item["permissions"] == ["applications", "reports"]
    r = client.post("/api/users", headers=auth(admin_token), json={
        "username": "badrole", "first_name": "ก", "last_name": "ข", "role": "staff"})
    assert r.status_code == 422 and "role" in r.json["errors"]
    r = client.post("/api/users", headers=auth(admin_token), json={
        "username": "noname", "first_name": "", "last_name": "", "role": "registrar"})
    assert "first_name" in r.json["errors"] and "last_name" in r.json["errors"]


def test_scope_change_drops_club(client, admin_token, clubs_and_apps):
    r = client.post("/api/users", headers=auth(admin_token), json={
        "username": "movereg", "first_name": "ย้าย", "last_name": "งาน", "role": "registrar",
        "form_scope": "06", "club_id": clubs_and_apps["b"]})
    uid = r.json["item"]["id"]
    r = client.put(f"/api/users/{uid}", headers=auth(admin_token), json={"role": "registrar", "form_scope": "10"})
    assert r.status_code == 200 and r.json["item"]["club_id"] is None


def test_deactivate_revokes_session(app, client, admin_token):
    uid = make_user(app, "tobeoff")
    tok = login(client, "tobeoff")
    r = client.put(f"/api/users/{uid}", headers=auth(admin_token), json={"is_active": False})
    assert r.status_code == 200, r.json
    assert client.get("/api/auth/me", headers=auth(tok)).status_code == 401


def test_cannot_remove_last_admin(client, admin_token):
    me = client.get("/api/auth/me", headers=auth(admin_token)).json["user"]
    r = client.put(f"/api/users/{me['id']}", headers=auth(admin_token), json={"role": "registrar"})
    assert r.status_code == 422
    assert client.delete(f"/api/users/{me['id']}", headers=auth(admin_token)).status_code == 409


def test_legacy_roles_migrated(app):
    """บัญชีบทบาทเดิมในฐานข้อมูลเก่าถูกแปลงเป็น 2 บทบาทตอนเริ่มระบบ"""
    from models import db, User
    from seed_defaults import migrate_accounts
    with app.app_context():
        for name, role in (("old_staff", "staff"), ("old_club", "club_registrar"), ("old_admin", "admin")):
            db.session.execute(db.text(
                "INSERT INTO users (username, password_hash, full_name, role, permissions, is_active, "
                "must_change_password, token_version, failed_logins, form_scope, created_at, updated_at) "
                "VALUES (:u, 'x', 'เดิม เดิม', :r, '', TRUE, FALSE, 0, 0, 'all', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"),
                {"u": name, "r": role})
        db.session.commit()
        migrate_accounts()
        db.session.expire_all()
        got = {u.username: (u.role, u.form_scope) for u in User.query.filter(User.username.like("old_%"))}
    assert got == {"old_staff": ("registrar", "all"), "old_club": ("registrar", "06"), "old_admin": ("registrar", "all")}


# ---------------------------------------------------------------------
# ชมรม: สิทธิ์แก้ไข + ลายมือชื่อประธาน / ครูที่ปรึกษา
# ---------------------------------------------------------------------
SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="


def test_club_permissions_by_scope(app, client, clubs_and_apps):
    a, b = clubs_and_apps["a"], clubs_and_apps["b"]
    make_user(app, "cl_10", scope="10")
    make_user(app, "cl_06a", scope="06", club_id=a)
    make_user(app, "cl_06", scope="06")
    make_user(app, "cl_all", scope="all")
    t10, t06a, t06, tall = (login(client, u) for u in ("cl_10", "cl_06a", "cl_06", "cl_all"))
    leaders = {"president_name": "ประธาน ก", "advisor_name": "ครู ข", "president_signature": SIG}

    # อวท.10 อย่างเดียว: ดูได้ แก้/เพิ่ม/ลบไม่ได้
    assert client.get("/api/clubs", headers=auth(t10)).status_code == 200
    assert client.put(f"/api/clubs/{a}", headers=auth(t10), json=leaders).status_code == 403
    assert client.post("/api/clubs", headers=auth(t10), json={"name": "x10"}).status_code == 403

    # อวท.06 ประจำชมรม: แก้ประธาน/ครู/ลายมือชื่อได้เฉพาะชมรมตน · เปลี่ยนชื่อชมรม/เพิ่มชมรมไม่ได้
    r = client.put(f"/api/clubs/{a}", headers=auth(t06a), json={**leaders, "name": "เปลี่ยนชื่อ"})
    assert r.status_code == 200, r.json
    assert r.json["item"]["name"] == "ชมรมทดสอบ A" and r.json["item"]["has_president_signature"] is True
    assert client.put(f"/api/clubs/{b}", headers=auth(t06a), json=leaders).status_code == 403
    assert client.get(f"/api/clubs/{b}", headers=auth(t06a)).status_code == 404
    assert client.post("/api/clubs", headers=auth(t06a), json={"name": "x06a"}).status_code == 403

    # อวท.06 ทุกชมรม และ อวท.10+06: จัดการได้ทุกชมรม
    for tok, nm in ((t06, "ชมรมใหม่ 06"), (tall, "ชมรมใหม่ all")):
        r = client.post("/api/clubs", headers=auth(tok), json={"name": nm})
        assert r.status_code == 201, r.json
        assert client.put(f"/api/clubs/{b}", headers=auth(tok), json={"name": "ชมรมทดสอบ B", **leaders}).status_code == 200
        assert client.delete(f"/api/clubs/{r.json['item']['id']}", headers=auth(tok)).status_code == 200

    # หน้าบ้านไม่ได้รับรูปลายมือชื่อ
    got = client.get(f"/api/clubs/{a}", headers=auth(tall)).json["item"]
    assert got["president_signature"] == SIG
    assert "president_signature" not in client.get("/api/clubs", headers=auth(tall)).json["items"][0]


def test_club_signature_on_form06(app, client, admin_token, clubs_and_apps):
    from models import db, Application
    a = clubs_and_apps["a"]
    client.put(f"/api/clubs/{a}", headers=auth(admin_token), json={
        "name": "ชมรมทดสอบ A", "president_name": "ประธาน ก", "advisor_name": "ครู ข",
        "president_signature": SIG, "advisor_signature": SIG})
    with app.app_context():
        ap = db.session.get(Application, clubs_and_apps["app_a"])
        o = ap.off
        o.update({"president": "ประธาน  ก", "advisor": "คนอื่น"})   # ชื่อครูไม่ตรง → ไม่ใส่ลายมือชื่อ
        ap.off = o
        db.session.commit()
    off = client.get(f"/api/applications/{clubs_and_apps['app_a']}", headers=auth(admin_token)).json["item"]["off"]
    assert off.get("presSig") == SIG and "advSig" not in off


def test_approver_name_and_signature_on_form(app, client, admin_token, clubs_and_apps):
    """อนุมัติได้เมื่อมีลายมือชื่อครบ: ผู้อนุมัติเสมอ + อวท.06 ต้องมีของประธานและครูที่ปรึกษาชมรม"""
    make_user(app, "signer06", scope="06", club_id=clubs_and_apps["b"])
    make_user(app, "signer10", scope="10")
    t06, t10 = login(client, "signer06"), login(client, "signer10")
    body = {"date": "2026-12-11", "noti": False, "add_member": False}
    url_b, url_10 = (f"/api/applications/{clubs_and_apps[k]}/approve" for k in ("app_b", "app_10"))

    client.put(f"/api/clubs/{clubs_and_apps['b']}", headers=auth(admin_token), json={
        "name": "ชมรมทดสอบ B", "president_signature": "", "advisor_signature": ""})
    # ยังไม่มีลายมือชื่อใดเลย → อนุมัติไม่ได้ บอกสิ่งที่ขาด
    r = client.post(url_b, headers=auth(t06), json={**body, "no": "SG-06-1"})
    assert r.status_code == 422 and r.json["missing"] == ["me", "president", "advisor"]
    r = client.post(url_10, headers=auth(t10), json={**body, "no": "SG-10-1"})
    assert r.status_code == 422 and r.json["missing"] == ["me"]
    assert client.post("/api/applications/bulk-approve", headers=auth(t10),
                       json={"ids": [clubs_and_apps["app_10"]]}).status_code == 422

    r = client.put("/api/auth/signature", headers=auth(t06), json={"signature": SIG})
    assert r.status_code == 200 and r.json["user"]["has_signature"]
    assert client.get("/api/auth/signature", headers=auth(t06)).json["signature"] == SIG
    assert client.put("/api/auth/signature", headers=auth(t06), json={"signature": "nope"}).status_code == 422

    # ผู้อนุมัติมีแล้ว แต่ชมรมยังไม่มีลายมือชื่อประธาน/ครู → ยังไม่ได้
    r = client.post(url_b, headers=auth(t06), json={**body, "no": "SG-06-1"})
    assert r.status_code == 422 and r.json["missing"] == ["president", "advisor"]
    client.put(f"/api/clubs/{clubs_and_apps['b']}", headers=auth(t06), json={
        "president_name": "ประธาน ค", "advisor_name": "ครู ง", "president_signature": SIG, "advisor_signature": SIG})
    r = client.post(url_b, headers=auth(t06), json={**body, "no": "SG-06-1", "president": "ชื่ออื่น"})
    assert r.status_code == 200, r.json
    off = client.get(f"/api/applications/{clubs_and_apps['app_b']}", headers=auth(t06)).json["item"]["off"]
    me06 = client.get("/api/auth/me", headers=auth(t06)).json["user"]["display_name"]
    assert off["regName"] == me06 and off["signed"] and off["regSig"] == SIG
    assert off["president"] == "ประธาน ค" and off["presSig"] == SIG and off["advSig"] == SIG   # ใช้ชื่อจากชมรมเสมอ

    client.put("/api/auth/signature", headers=auth(t10), json={"signature": SIG})
    r = client.post(url_10, headers=auth(t10), json={**body, "no": "SG-10-1"})
    assert r.status_code == 200, r.json
    off = client.get(f"/api/applications/{clubs_and_apps['app_10']}", headers=auth(t10)).json["item"]["off"]
    assert off["regName"] == client.get("/api/auth/me", headers=auth(t10)).json["user"]["display_name"]
    assert off["signed"] and off["regSig"] == SIG


def test_signatures_frozen_at_approval(app, client, admin_token, clubs_and_apps):
    """เปลี่ยนลายมือชื่อ เปลี่ยนประธานชมรม หรือลบบัญชีผู้อนุมัติ ต้องไม่กระทบใบที่อนุมัติแล้ว"""
    from models import db, Application, Club
    from seed_defaults import migrate_signatures
    new_sig = SIG[:-8] + "AAAAAAA="   # คนละรูปกับ SIG
    with app.app_context():
        club = Club(name="ชมรมลายเซ็น", president_name="ประธานเดิม", advisor_name="ครูเดิม",
                    president_signature=SIG, advisor_signature=SIG)
        db.session.add(club)
        db.session.flush()
        sid = db.session.get(Application, clubs_and_apps["app_a"]).student_id
        ap = Application(form_type="06", student_id=sid, status="submitted", first_name="ซ", last_name="ฌ",
                         club_id=club.id, club_name=club.name, app_no="2569/8010")
        db.session.add(ap)
        db.session.commit()
        aid, cid = ap.id, club.id
    uid = make_user(app, "signer_frozen")
    tok = login(client, "signer_frozen")
    client.put("/api/auth/signature", headers=auth(tok), json={"signature": SIG})
    r = client.post(f"/api/applications/{aid}/approve", headers=auth(tok),
                    json={"no": "SG-06-9", "date": "2026-12-11", "noti": False})
    assert r.status_code == 200, r.json

    def off():
        return client.get(f"/api/applications/{aid}", headers=auth(admin_token)).json["item"]["off"]

    # ใบที่อนุมัติก่อนมีคอลัมน์นี้: ได้รับการเก็บลายมือชื่อให้ตอนเริ่มระบบ
    with app.app_context():
        db.session.get(Application, aid).signatures = None
        db.session.commit()
        migrate_signatures()

    assert client.put("/api/auth/signature", headers=auth(tok), json={"signature": new_sig}).status_code == 200
    r = client.put(f"/api/clubs/{cid}", headers=auth(admin_token), json={
        "name": "ชมรมลายเซ็น", "president_name": "ประธานใหม่", "advisor_name": "ครูเดิม",
        "president_signature": new_sig, "advisor_signature": new_sig})
    assert r.status_code == 200, r.json
    o = off()
    assert (o["president"], o["presSig"], o["advSig"], o["regSig"]) == ("ประธานเดิม", SIG, SIG, SIG)

    assert client.delete(f"/api/users/{uid}", headers=auth(admin_token)).status_code == 200
    assert off()["regSig"] == SIG

    # ยกเลิกแล้วอนุมัติใหม่โดยคนอื่น → ใช้ชื่อและลายมือชื่อของผู้อนุมัติคนใหม่
    make_user(app, "signer_again")
    tok2 = login(client, "signer_again")
    client.put("/api/auth/signature", headers=auth(tok2), json={"signature": new_sig})
    client.post(f"/api/applications/{aid}/unapprove", headers=auth(tok2))
    r = client.post(f"/api/applications/{aid}/approve", headers=auth(tok2),
                    json={"no": "SG-06-9", "date": "2026-12-12", "noti": False})
    assert r.status_code == 200, r.json
    o = off()
    assert (o["president"], o["presSig"], o["regSig"]) == ("ประธานใหม่", new_sig, new_sig)
