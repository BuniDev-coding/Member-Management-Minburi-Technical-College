"""ทะเบียนสมาชิก: เพิ่ม แก้ไข ค้นหา ลบ รูป และสิทธิ์"""
import io
import json
import os

import pytest

from conftest import auth, login, make_nid, make_user

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\rIDATx\x9cc\xf8\xcf\xc0\xf0\x1f\x00\x05\x00\x01\xff\x89\x99=\x1d\x00\x00\x00\x00IEND\xaeB`\x82")


@pytest.fixture(scope="module")
def year_id(app):
    from models import AcademicYear
    with app.app_context():
        return AcademicYear.query.first().id


def payload(no, year_id, **kw):
    return {"member_no": no, "first_name": "สมชาย", "last_name": "ใจดี", "academic_year_id": year_id,
            "status": "active", **kw}


def create(client, tok, body):
    r = client.post("/api/members", headers=auth(tok), json=body)
    assert r.status_code == 201, r.json
    return r.json["member"]


def test_create_edit_search_delete(client, admin_token, year_id):
    m = create(client, admin_token, payload("2569100001", year_id, last_name="ค้นหาเจอ", phone="081-234-5678"))
    assert m["phone"] == "0812345678"
    url = f"/api/members/{m['id']}"
    r = client.put(url, headers=auth(admin_token), json={"nickname": "ชาย"})
    assert r.status_code == 200, r.json
    got = client.get(url, headers=auth(admin_token)).json["member"]
    assert got["nickname"] == "ชาย" and got["last_name"] == "ค้นหาเจอ"     # ช่องที่ไม่ส่งมาต้องไม่หาย

    for q in ("ค้นหาเจอ", "สมชาย ค้นหาเจอ", "2569100001"):
        r = client.get("/api/members", headers=auth(admin_token), query_string={"q": q})
        assert [i["id"] for i in r.json["items"]] == [m["id"]], q
    assert client.delete(url, headers=auth(admin_token)).status_code == 200
    assert client.get(url, headers=auth(admin_token)).status_code == 404


def test_validation_and_duplicates(client, admin_token, year_id):
    nid = make_nid(770001)
    create(client, admin_token, payload("2569100002", year_id, national_id=nid))
    cases = [
        ({"member_no": "123"}, "member_no"),
        ({"member_no": "2569100002"}, "member_no"),
        ({"first_name": " "}, "first_name"),
        ({"national_id": nid}, "national_id"),
        ({"national_id": nid[:-1] + str((int(nid[-1]) + 1) % 10)}, "national_id"),
        ({"phone": "12345"}, "phone"),
        ({"email": "ไม่ใช่อีเมล"}, "email"),
        ({"academic_year_id": None}, "academic_year_id"),
    ]
    for change, field in cases:
        r = client.post("/api/members", headers=auth(admin_token),
                        json={**payload("2569100003", year_id), **change})
        assert r.status_code == 422 and field in r.json["errors"], (change, r.json)
    r = client.get("/api/members/check-number", headers=auth(admin_token), query_string={"member_no": "2569100003"})
    assert r.json["available"] is True       # กรอกผิดแล้วต้องไม่มีข้อมูลค้างในทะเบียน


def test_next_number(client, admin_token, year_id):
    create(client, admin_token, payload("2599000041", year_id))
    r = client.get("/api/members/next-number", headers=auth(admin_token), query_string={"year": 2599})
    assert r.json["member_no"] == "2599000042"


def test_photo_saved_and_removed_with_member(app, client, admin_token, year_id):
    body = {"data": json.dumps(payload("2569100005", year_id)), "photo": (io.BytesIO(PNG), "me.png")}
    r = client.post("/api/members", headers=auth(admin_token), data=body, content_type="multipart/form-data")
    assert r.status_code == 201, r.json
    from models import db, Member
    with app.app_context():
        rel = db.session.get(Member, r.json["member"]["id"]).photo_path
    path = os.path.join(app.config["UPLOAD_FOLDER"], rel)
    assert os.path.isfile(path)
    assert client.delete(f"/api/members/{r.json['member']['id']}", headers=auth(admin_token)).status_code == 200
    assert not os.path.exists(path)


def test_bulk_status_and_delete(client, admin_token, year_id):
    ids = [create(client, admin_token, payload(f"256920000{i}", year_id))["id"] for i in (1, 2)]
    r = client.post("/api/members/bulk", headers=auth(admin_token),
                    json={"ids": ids, "action": "status", "status": "inactive"})
    assert r.status_code == 200, r.json
    assert client.get(f"/api/members/{ids[0]}", headers=auth(admin_token)).json["member"]["status"] == "inactive"
    assert client.post("/api/members/bulk", headers=auth(admin_token),
                       json={"ids": ids, "action": "delete"}).status_code == 200
    assert client.get(f"/api/members/{ids[1]}", headers=auth(admin_token)).status_code == 404


def test_permissions(app, client, admin_token, year_id):
    m = create(client, admin_token, payload("2569100009", year_id))
    url = f"/api/members/{m['id']}"
    assert client.get(url).status_code == 401
    make_user(app, "reg_members")
    tok = login(client, "reg_members")
    assert client.get(url, headers=auth(tok)).status_code == 200
    assert client.delete(url, headers=auth(tok)).status_code == 403
    assert client.post("/api/members/bulk", headers=auth(tok),
                       json={"ids": [m["id"]], "action": "delete"}).status_code == 403
