"""ฟังก์ชันที่ใช้ร่วมกันระหว่างหน้าบ้าน (portal) และหลังบ้าน (applications)"""
import re
from datetime import date, datetime

from flask import request
from sqlalchemy import func

from models import (db, Application, AppSetting, Club, Notification, ActivityLog, Member, AcademicYear,
                    Department, Province, District, Subdistrict, MEMBER_LEVELS)
from models.application import PROFILE_FIELDS
from .validators import clean_str, parse_date, parse_int, ValidationError

STUDENT_CODE_RE = re.compile(r"^\d{5,13}$")
PHONE_RE = re.compile(r"^0\d{8,9}$")
POSTCODE_RE = re.compile(r"^\d{5}$")
DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$")
MAX_IMAGE_CHARS = 600_000     # ลายเซ็น/รูปโปรไฟล์ (data URL) ไม่เกิน ~450 KB

REQUIRED_LABELS = {
    "prefix": "คำนำหน้า", "first_name": "ชื่อ", "last_name": "นามสกุล",
    "student_code": "รหัสประจำตัวนักเรียน นักศึกษา", "phone": "โทรศัพท์", "major_name": "สาขาวิชา",
    "field_name": "สาขางาน", "level": "ระดับชั้น", "college_name": "วิทยาลัย", "birth_date": "วันเดือนปีเกิด",
    "house_no": "บ้านเลขที่", "sub_district": "แขวง/ตำบล", "district": "เขต/อำเภอ", "province": "จังหวัด",
    "postcode": "รหัสไปรษณีย์", "father_name": "ชื่อบิดา", "mother_name": "ชื่อมารดา",
}


def clean_image(value, field="signature"):
    """รับ data URL รูปภาพ ('' = ลบ) คืนค่า หรือ raise ValidationError"""
    if value in (None, ""):
        return None
    v = str(value)
    if len(v) > MAX_IMAGE_CHARS or not DATA_URL_RE.match(v):
        raise ValidationError({field: "ไฟล์รูปภาพไม่ถูกต้องหรือมีขนาดใหญ่เกินไป"})
    return v


def check_formats(d, errors):
    """ตรวจรูปแบบรหัสนักศึกษา เบอร์โทร รหัสไปรษณีย์ (เฉพาะช่องที่กรอกแล้ว)"""
    if d.get("student_code") and not STUDENT_CODE_RE.match(d["student_code"]):
        errors["student_code"] = "รหัสนักศึกษาต้องเป็นตัวเลข 5–13 หลัก"
    if d.get("phone") and not PHONE_RE.match(d["phone"]):
        errors["phone"] = "เบอร์โทรศัพท์ 9–10 หลัก ขึ้นต้นด้วย 0"
    if d.get("postcode") and not POSTCODE_RE.match(d["postcode"]):
        errors["postcode"] = "รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก"


def apply_app_data(app: Application, data: dict):
    """เขียนข้อมูลจากฟอร์มลงใบสมัคร (ยังไม่ตรวจความครบถ้วน)"""
    errors = {}
    for k, ln in PROFILE_FIELDS.items():
        if k in data:
            v = clean_str(data.get(k), ln)
            if k in ("student_code", "phone", "postcode") and v:
                v = re.sub(r"[\s-]", "", v)
            setattr(app, k, v)
    if "birth_date" in data:
        try:
            bd = parse_date(data.get("birth_date"))
        except ValidationError:
            bd = None
            errors["birth_date"] = "วันเกิดไม่ถูกต้อง"
        if bd and not (date(1950, 1, 1) <= bd <= date.today()):
            errors["birth_date"] = "วันเกิดไม่ถูกต้อง"
        app.birth_date = bd
    if app.form_type == "06":
        if "club_id" in data:
            club = db.session.get(Club, parse_int(data.get("club_id")) or 0)
            app.club_id = club.id if club else None
            app.club_name = club.name if club else None
        if "avt_member_no" in data:
            app.avt_member_no = clean_str(data.get("avt_member_no"), 30)
    if "signature" in data:
        app.signature = clean_image(data.get("signature"))
    check_formats(app.data(), errors)
    if errors:
        raise ValidationError(errors)


def missing_fields(app: Application):
    """ช่องที่ยังขาดก่อนยืนยันการสมัคร {field: message}"""
    errors = {}
    for k, label in REQUIRED_LABELS.items():
        if not getattr(app, k):
            errors[k] = f"กรุณากรอก “{label}”"
    if app.form_type == "06" and not app.club_id:
        errors["club_id"] = "กรุณาเลือกชมรมวิชาชีพ"
    check_formats(app.data(), errors)
    return errors


def next_app_no(settings: AppSetting, form_type, year=None):
    year = year or current_be_year()
    col = f"app_seq_{form_type}"
    # ล็อกแถวตั้งค่าจนกว่าจะ commit — นักเรียนยื่นพร้อมกันหลายคนจะไม่ได้เลขที่ซ้ำ (SQLite ไม่มีผล)
    db.session.flush()
    db.session.refresh(settings, with_for_update=True)
    while True:
        seq = (getattr(settings, col) or 0) + 1
        setattr(settings, col, seq)
        no = f"{year}/{seq:04d}"
        if not Application.query.filter_by(form_type=form_type, app_no=no).first():
            return no


def current_be_year():
    cur = AcademicYear.current()
    return cur.year if cur else date.today().year + 543


def suggest_reg_no(app: Application, settings: AppSetting):
    """เลขทะเบียนที่เสนอ: อวท.10 = ปี 2 หลัก/รหัสนักศึกษา (รูปแบบเดียวกับหน้าสมาชิก) · อวท.06 = ปี/ลำดับ 4 หลัก"""
    year = current_be_year()
    if app.form_type == "10":
        return f"{year % 100:02d}/{app.student_code or ''}"
    return f"{year}/{(settings.reg_seq_06 or 0) + 1:04d}"


def notify(student_id, text, app_id=None):
    db.session.add(Notification(student_id=student_id, message=text[:500], application_id=app_id))


def activity(actor, text):
    db.session.add(ActivityLog(actor=(actor or "")[:150], action=text[:255],
                               ip_address=(request.remote_addr or "")[:45] if request else None))


def reg_no_taken(form_type, no, exclude_id=None):
    q = Application.query.filter(Application.form_type == form_type, Application.status == "approved")
    if exclude_id:
        q = q.filter(Application.id != exclude_id)
    return any(a.reg_no() == no for a in q)


# ---------------------------------------------------------------------
# อนุมัติ อวท.10 → เพิ่ม/เชื่อมสมาชิกในทะเบียนสมาชิก (หน้า "สมาชิก")
# ---------------------------------------------------------------------
def _strip(name, prefixes):
    name = (name or "").strip()
    for p in prefixes:
        if name.startswith(p):
            return name[len(p):].strip()
    return name


def _next_member_no(year):
    prefix = str(year)[:4]
    last = db.session.query(func.max(Member.member_no)).filter(Member.member_no.like(f"{prefix}%")).scalar()
    seq = int(last[4:]) + 1 if last and last[4:].isdigit() else 1
    return f"{prefix}{seq:06d}"


def link_member(app: Application, reg_no, reg_date, level_key, registrar, user_id):
    """สร้างสมาชิกในทะเบียนจากใบสมัครที่อนุมัติ (ถ้ามีรหัสนักศึกษาเดิมอยู่แล้วจะเชื่อมกับคนเดิม)"""
    m = None
    if app.member_id:
        m = db.session.get(Member, app.member_id)
    if not m and app.student_code:
        m = Member.query.filter_by(student_id=app.student_code).first()
    year = AcademicYear.current()
    if not m:
        if not year:
            return None
        m = Member(member_no=_next_member_no(year.year), academic_year_id=year.id, status="active",
                   created_by=user_id, profile_template="card")
        m.student_id = app.student_code
        m.prefix, m.first_name, m.last_name = app.prefix, app.first_name, app.last_name
        m.phone = app.phone
        m.birth_date = app.birth_date
        m.education_level = app.level
        dep = Department.query.filter_by(name=app.major_name).first() if app.major_name else None
        m.department_id = dep.id if dep else None
        m.father_name, m.mother_name = app.father_name, app.mother_name
        m.house_no, m.soi, m.road = app.house_no, app.soi, app.road
        pv = Province.query.filter_by(name_th=_strip(app.province, ["จังหวัด", "จ."])).first() if app.province else None
        ds = sd = None
        if pv and app.district:
            ds = District.query.filter_by(province_id=pv.id, name_th=_strip(app.district, ["อำเภอ", "อ.", "เขต"])).first()
        if ds and app.sub_district:
            sd = Subdistrict.query.filter_by(district_id=ds.id,
                                             name_th=_strip(app.sub_district, ["ตำบล", "ต.", "แขวง"])).first()
        m.province, m.district, m.subdistrict = pv, ds, sd
        m.postal_code = app.postcode
        m.gender = "ชาย" if app.prefix == "นาย" else ("หญิง" if app.prefix in ("นางสาว", "นาง") else None)
        db.session.add(m)
        db.session.flush()
        m.address = m.compose_address()
    m.status = "active"
    m.member_type = MEMBER_LEVELS.get(level_key) or m.member_type
    if not m.registration_no and reg_no and not Member.query.filter(Member.registration_no == reg_no,
                                                                     Member.id != m.id).first():
        m.registration_no = reg_no
    m.registered_date = m.registered_date or reg_date
    m.joined_date = m.joined_date or reg_date
    m.registrar_name = m.registrar_name or registrar
    app.member_id = m.id
    return m


def now():
    return datetime.now()
