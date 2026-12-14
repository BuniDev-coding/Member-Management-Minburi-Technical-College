"""รายงานสมาชิก (JSON / Excel / PDF)"""
import io

import pytest

from conftest import auth


@pytest.fixture(scope="module")
def data(app):
    """สมาชิก 2 คนในแผนกเดียวกัน: ประธาน 1 คน สมาชิกทั่วไป 1 คน"""
    from models import db, AcademicYear, Department, Member, MemberPosition, Position
    with app.app_context():
        year = AcademicYear.query.first()
        dept = Department(name="แผนกทดสอบรายงาน")
        db.session.add(dept)
        db.session.flush()
        ms = [Member(member_no=f"256930000{i}", first_name=n, last_name="รายงาน", academic_year_id=year.id,
                     department_id=dept.id, status=s) for i, n, s in ((1, "ทั่วไป", "inactive"), (2, "ประธาน", "active"))]
        db.session.add_all(ms)
        db.session.flush()
        pos = Position.query.filter_by(name="ประธาน").one()
        db.session.add(MemberPosition(member_id=ms[1].id, position_id=pos.id, academic_year_id=year.id))
        db.session.commit()
        return {"year_id": year.id, "department_id": dept.id, "position_id": pos.id}


def get(client, tok, **args):
    return client.get("/api/reports/members", headers=auth(tok), query_string=args)


def test_json_order_and_filters(client, admin_token, data):
    base = {"year_id": data["year_id"], "department_id": data["department_id"]}
    r = get(client, admin_token, **base)
    assert r.status_code == 200, r.json
    assert [(i["no"], i["member_no"], i["position"]) for i in r.json["items"]] == [
        (1, "2569300002", "ประธาน"), (2, "2569300001", "สมาชิกทั่วไป")]     # ตำแหน่งสูงกว่าขึ้นก่อน
    assert "แผนกทดสอบรายงาน" in r.json["title"]
    assert get(client, admin_token, **base, status="inactive").json["total"] == 1
    assert get(client, admin_token, **base, position_id=data["position_id"]).json["total"] == 1


def test_summary_counts(client, admin_token, data):
    r = client.get("/api/reports/summary", headers=auth(admin_token), query_string={"year_id": data["year_id"]}).json
    row = next(x for x in r["rows"] if x["department"] == "แผนกทดสอบรายงาน")
    assert row["total"] == 2 and row["counts"][r["positions"].index("ประธาน")] == 1
    assert r["grand_total"] == sum(x["total"] for x in r["rows"])


def test_excel(client, admin_token, data):
    from openpyxl import load_workbook
    r = get(client, admin_token, department_id=data["department_id"], format="xlsx")
    assert r.status_code == 200
    cells = [c for row in load_workbook(io.BytesIO(r.data)).worksheets[0].iter_rows(values_only=True) for c in row]
    assert "2569300001" in cells and "2569300002" in cells


def test_pdf(client, admin_token, data):
    r = get(client, admin_token, department_id=data["department_id"], format="pdf")
    assert r.status_code == 200 and r.data.startswith(b"%PDF")


def test_login_required_and_bad_format(client, admin_token):
    assert client.get("/api/reports/members").status_code == 401
    assert get(client, admin_token, format="doc").status_code == 400
