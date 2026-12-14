"""API หน้าบ้านสำหรับนักเรียน นักศึกษา (สมัครสมาชิก อวท. ออนไลน์)

GET    /api/portal/public                   ข้อมูลสาธารณะ (สถานะเปิดรับสมัคร ประกาศที่ปักหมุด)
POST   /api/portal/register/check           ตรวจข้อมูลสมัครใช้งานก่อนส่ง (ช่องซ้ำ/รูปแบบผิด)
POST   /api/portal/register                 สมัครใช้งานระบบ
POST   /api/portal/login                    เข้าสู่ระบบ (ชื่อผู้ใช้งาน หรือรหัสนักศึกษา)
POST   /api/portal/logout                   ออกจากระบบ {all: true} = ทุกอุปกรณ์
POST   /api/portal/reset-password           ลืมรหัสผ่าน: ยืนยันตัวตนด้วย รหัสนักศึกษา + เลขบัตรประชาชน แล้วตั้งรหัสผ่านใหม่
GET    /api/portal/me                       ข้อมูลบัญชี + จำนวนแจ้งเตือนที่ยังไม่อ่าน
GET    /api/portal/meta                     ข้อมูลประกอบฟอร์ม (สาขาวิชา ชมรม ระดับชั้น จังหวัด ประกาศ)
PUT    /api/portal/profile                  บันทึกโปรไฟล์ (รวมลายเซ็น)
PUT    /api/portal/avatar                   เปลี่ยนรูปโปรไฟล์ {avatar: data URL | ''}
POST   /api/portal/change-password          เปลี่ยนรหัสผ่าน
GET    /api/portal/postal/<code>            ค้นหาแขวง/เขต/จังหวัดจากรหัสไปรษณีย์
GET    /api/portal/address/districts?province=<ชื่อ>               เขต/อำเภอ ในจังหวัด
GET    /api/portal/address/subdistricts?province=<ชื่อ>&district=  แขวง/ตำบล ในเขต/อำเภอ (พร้อมรหัสไปรษณีย์)
GET    /api/portal/applications             ใบสมัครของฉัน
POST   /api/portal/applications             สร้างแบบร่าง {form_type, data}
GET    /api/portal/applications/<id>
PUT    /api/portal/applications/<id>        แก้ไขแบบร่าง
DELETE /api/portal/applications/<id>        ลบแบบร่าง
POST   /api/portal/applications/<id>/submit ยืนยันการสมัคร (ล็อกข้อมูล)
GET    /api/portal/notifications            การแจ้งเตือน
POST   /api/portal/notifications/read       อ่านแล้ว {id} หรือทั้งหมด
"""
import re
from datetime import datetime

from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError

from models import (db, Student, Application, AppSetting, Club, Department, News, Notification, FormOption,
                    Province, District, Subdistrict, FORM_TYPES)
from models.application import PROFILE_FIELDS
from utils.applications import (apply_app_data, missing_fields, next_app_no, clean_image, check_formats, activity, notify,
                                STUDENT_CODE_RE)
from routes.address import thai_key
from utils.auth import create_student_token, error, student_required
from utils.validators import ValidationError, clean_str, parse_date, parse_int, EMAIL_RE
from utils.security import (password_problem, clean_person_name, digits_only, mail_enabled, MOBILE_RE,
                            PASSWORD_MIN, national_id_problem, hash_national_id, too_many_attempts)

bp = Blueprint("portal", __name__, url_prefix="/api/portal")
USERNAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.]{3,19}$")


def _news(limit=None, pinned=False):
    q = News.query.filter_by(is_visible=True)
    if pinned:
        q = q.filter_by(is_pinned=True)
    q = q.order_by(News.is_pinned.desc(), News.created_at.desc())
    return [n.to_dict() for n in (q.limit(limit) if limit else q)]


def _unread(st):
    return Notification.query.filter_by(student_id=st.id, is_read=False).count()


def _prefixes():
    return [p for p in FormOption.names("prefix") if p not in ("เด็กชาย", "เด็กหญิง")] or ["นาย", "นางสาว"]


@bp.get("/public")
def public():
    s = AppSetting.get()
    return jsonify({"success": True, "settings": s.to_dict(private=False), "news": _news(3, pinned=True),
                    "prefixes": _prefixes(), "password_min": PASSWORD_MIN, "mail_enabled": mail_enabled(),
                    "id_reset": True})


def _birth(value, errors, key="birth_date"):
    """วันเกิด (ค.ศ. YYYY-MM-DD) อายุอย่างน้อย 10 ปี"""
    from datetime import date
    try:
        bd = parse_date(value)
    except ValidationError:
        bd = None
    if not bd:
        errors[key] = "กรุณาเลือกวันเดือนปีเกิด"
    elif not (date(1940, 1, 1) <= bd <= date(date.today().year - 10, 12, 31)):
        errors[key] = "วันเดือนปีเกิดไม่ถูกต้อง"
        bd = None
    return bd


def _national_id(value, errors, exclude_id=None):
    """ตรวจเลขบัตรประชาชน (รูปแบบ + ซ้ำ) คืน hash หรือ None"""
    nid = digits_only(value)
    msg = national_id_problem(nid)
    if msg:
        errors["national_id"] = msg
        return None
    h = hash_national_id(nid)
    q = Student.query.filter(Student.national_id_hash == h)
    if exclude_id:
        q = q.filter(Student.id != exclude_id)
    if q.first():
        errors["national_id"] = "เลขประจำตัวประชาชนนี้มีบัญชีในระบบแล้ว หากลืมรหัสผ่านให้ใช้ “ลืมรหัสผ่าน”"
        return None
    return h


# =====================================================================
# บัญชีผู้ใช้
# =====================================================================
def _validate_registration(d):
    """ตรวจข้อมูลสมัครใช้งานทั้งหมดในครั้งเดียว คืน (ข้อมูลที่ทำความสะอาดแล้ว, errors)"""
    errors = {}
    v = {"prefix": (d.get("prefix") or "").strip()}
    if v["prefix"] not in _prefixes():
        errors["prefix"] = "กรุณาเลือกคำนำหน้า"
    for key, label in (("first_name", "ชื่อ"), ("last_name", "นามสกุล")):
        val, msg = clean_person_name(d.get(key))
        v[key] = val
        if not val:
            errors[key] = f"กรุณากรอก{label}"
        elif msg:
            errors[key] = f"{label}: {msg}"
    if v.get("first_name") and v["prefix"] and v["first_name"].startswith(v["prefix"]):
        errors["first_name"] = "ไม่ต้องพิมพ์คำนำหน้าซ้ำในช่องชื่อ"
    v["student_code"] = digits_only(d.get("student_code"))
    if not STUDENT_CODE_RE.match(v["student_code"]):
        errors["student_code"] = "รหัสนักเรียน นักศึกษาต้องเป็นตัวเลข 5–13 หลัก"
    elif Student.query.filter_by(student_code=v["student_code"]).first():
        errors["student_code"] = "รหัสนักเรียนนี้มีบัญชีในระบบแล้ว หากลืมรหัสผ่านให้ใช้ “ลืมรหัสผ่าน” หรือติดต่อนายทะเบียน"
    v["national_id_hash"] = _national_id(d.get("national_id"), errors)
    v["birth_date"] = _birth(d.get("birth_date"), errors)
    v["phone"] = digits_only(d.get("phone"))
    if not MOBILE_RE.match(v["phone"]):
        errors["phone"] = "เบอร์โทรศัพท์มือถือ 10 หลัก ขึ้นต้นด้วย 06 08 หรือ 09"
    v["username"] = (d.get("username") or "").strip()
    if not USERNAME_RE.match(v["username"]):
        errors["username"] = "ชื่อผู้ใช้งาน: a-z, 0-9, _ หรือ . ความยาว 4–20 ตัว"
    elif Student.query.filter(func.lower(Student.username) == v["username"].lower()).first():
        errors["username"] = "ชื่อผู้ใช้งานนี้ถูกใช้แล้ว"
    v["email"] = clean_str(d.get("email"), 150)
    if v["email"]:
        v["email"] = v["email"].lower()
        if not EMAIL_RE.match(v["email"]):
            errors["email"] = "รูปแบบอีเมลไม่ถูกต้อง"
        elif Student.query.filter(func.lower(Student.email) == v["email"]).first():
            errors["email"] = "อีเมลนี้มีบัญชีในระบบแล้ว"
    pw = d.get("password") or ""
    msg = password_problem(pw, v["username"])
    if msg:
        errors["password"] = msg
    elif pw != d.get("password2"):
        errors["password2"] = "รหัสผ่านทั้งสองช่องไม่ตรงกัน"
    if not d.get("pdpa"):
        errors["pdpa"] = "กรุณายินยอมการเก็บข้อมูลส่วนบุคคล"
    v["password"] = pw
    return v, errors


@bp.post("/register/check")
def register_check():
    """ตรวจข้อมูลก่อนกดสมัคร (ใช้แสดงข้อผิดพลาดทันทีที่ออกจากช่อง) — ตรวจเฉพาะช่องที่ส่งมา"""
    d = request.get_json(silent=True) or {}
    _, errors = _validate_registration({**d, "pdpa": True, "password": d.get("password") or "Aa000000x",
                                        "password2": d.get("password2", d.get("password") or "Aa000000x")})
    if "birth_date" not in d:
        errors.pop("birth_date", None)
    return jsonify({"success": True, "errors": {k: v for k, v in errors.items() if k in d}})


@bp.post("/register")
def register():
    d = request.get_json(silent=True) or {}
    v, errors = _validate_registration(d)
    if errors:
        return error(f"กรุณาตรวจสอบข้อมูล {len(errors)} รายการ: {next(iter(errors.values()))}", 422, errors=errors)
    s = AppSetting.get()
    st = Student(username=v["username"], prefix=v["prefix"], first_name=v["first_name"], last_name=v["last_name"],
                 student_code=v["student_code"], phone=v["phone"], email=v["email"], college_name=s.college_name,
                 national_id_hash=v["national_id_hash"], birth_date=v["birth_date"], pdpa_consent_at=datetime.now())
    st.set_password(v["password"])
    st.register_success_login()
    db.session.add(st)
    activity(st.full_name, f"สมัครใช้งานระบบ (@{st.username})")
    try:
        db.session.commit()
    except IntegrityError:   # กดสมัครซ้ำพร้อมกัน 2 ครั้ง
        db.session.rollback()
        return error("ชื่อผู้ใช้งาน รหัสนักเรียน หรือเลขประจำตัวประชาชนนี้ถูกใช้แล้ว", 409)
    return jsonify({"success": True, "token": create_student_token(st), "student": st.to_dict()}), 201


@bp.post("/login")
def login():
    d = request.get_json(silent=True) or {}
    username = (d.get("username") or "").strip()
    if not username or not d.get("password"):
        return error("กรุณากรอกชื่อผู้ใช้งานและรหัสผ่าน", 422)
    # เข้าสู่ระบบด้วยชื่อผู้ใช้งาน หรือรหัสนักศึกษาก็ได้
    st = (Student.query.filter(func.lower(Student.username) == username.lower()).first()
          or Student.query.filter(Student.student_code == username).first())
    if st and st.is_locked():
        return error(f"บัญชีนี้ถูกล็อกชั่วคราวเนื่องจากใส่รหัสผ่านผิดหลายครั้ง กรุณาลองใหม่ใน {st.lock_minutes_left()} นาที",
                     423, code="locked")
    if not st or not st.check_password(d.get("password") or ""):
        if st:
            st.register_failed_login()
            db.session.commit()
            if st.is_locked():
                return error("ใส่รหัสผ่านผิดหลายครั้ง บัญชีถูกล็อกชั่วคราว 15 นาที", 423, code="locked")
        return error("ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง", 401, code="bad_credentials")
    if not st.is_active:
        return error("บัญชีนี้ถูกระงับ กรุณาติดต่อนายทะเบียนองค์การ", 403, code="inactive")
    st.register_success_login()
    activity(st.full_name, "เข้าสู่ระบบ (หน้าบ้าน)")
    db.session.commit()
    return jsonify({"success": True, "token": create_student_token(st), "student": st.to_dict(),
                    "must_change_password": bool(st.must_change_password)})


@bp.post("/logout")
@student_required
def logout():
    if (request.get_json(silent=True) or {}).get("all"):
        g.student.revoke_sessions()
    activity(g.student.full_name, "ออกจากระบบ (หน้าบ้าน)")
    db.session.commit()
    return jsonify({"success": True, "message": "ออกจากระบบเรียบร้อยแล้ว"})


RESET_FAIL_MSG = ("ข้อมูลไม่ตรงกับบัญชีในระบบ กรุณาตรวจสอบรหัสนักศึกษาและเลขประจำตัวประชาชน "
                  "(หากยังไม่เคยบันทึกเลขประจำตัวประชาชนในโปรไฟล์ กรุณาติดต่อนายทะเบียนองค์การ)")


@bp.post("/reset-password")
def reset_by_identity():
    """ลืมรหัสผ่าน (นักเรียน) โดยไม่ต้องใช้อีเมล — รหัสนักศึกษา + เลขบัตรประชาชน ต้องตรงกับบัญชีเดียวกัน
    ตอบข้อความเดียวกันทุกกรณีที่ไม่ผ่าน ไม่บอกว่าช่องไหนผิด · ผิด 5 ครั้งล็อกบัญชี 15 นาที · จำกัด 10 ครั้ง/15 นาที ต่อ IP"""
    d = request.get_json(silent=True) or {}
    errors = {}
    code = digits_only(d.get("student_code"))
    nid = digits_only(d.get("national_id"))
    if not code:
        errors["student_code"] = "กรุณากรอกรหัสนักเรียน นักศึกษา"
    if national_id_problem(nid):
        errors["national_id"] = national_id_problem(nid)
    pw = d.get("password") or ""
    msg = password_problem(pw)
    if msg:
        errors["password"] = msg
    elif pw != d.get("password2"):
        errors["password2"] = "รหัสผ่านทั้งสองช่องไม่ตรงกัน"
    if errors:
        return error(next(iter(errors.values())), 422, errors=errors)
    if too_many_attempts("portal-reset", request.remote_addr, current_app.config["RESET_LIMIT_PER_IP"]):
        return error("ลองหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่ หรือติดต่อนายทะเบียนองค์การ", 429, code="rate_limited")
    st = Student.query.filter_by(student_code=code).first()
    if st and st.is_locked():
        return error(f"บัญชีนี้ถูกล็อกชั่วคราว กรุณาลองใหม่ใน {st.lock_minutes_left()} นาที", 423, code="locked")
    ok = bool(st and st.is_active and st.national_id_hash and st.national_id_hash == hash_national_id(nid))
    if not ok:
        if st:
            st.register_failed_login()
            activity(st.full_name, "ตั้งรหัสผ่านใหม่ด้วยการยืนยันตัวตนไม่สำเร็จ (ข้อมูลไม่ตรง)")
            db.session.commit()
            if st.is_locked():
                return error("ข้อมูลไม่ตรงหลายครั้ง บัญชีถูกล็อกชั่วคราว 15 นาที", 423, code="locked")
        return error(RESET_FAIL_MSG, 400, code="identity_mismatch")
    msg = password_problem(pw, st.username)
    if msg:
        return error(msg, 422, errors={"password": msg})
    st.set_password(pw)
    st.revoke_sessions()
    notify(st.id, "มีการตั้งรหัสผ่านใหม่ด้วยการยืนยันตัวตน หากไม่ใช่คุณ กรุณาติดต่อนายทะเบียนองค์การทันที")
    activity(st.full_name, "ตั้งรหัสผ่านใหม่ด้วยการยืนยันตัวตน (เลขบัตรประชาชน)")
    db.session.commit()
    return jsonify({"success": True, "username": st.username,
                    "message": "ตั้งรหัสผ่านใหม่เรียบร้อย กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่"})


@bp.get("/me")
@student_required
def me():
    return jsonify({"success": True, "student": g.student.to_dict(), "unread": _unread(g.student)})


@bp.get("/meta")
@student_required
def meta():
    s = AppSetting.get()
    st = g.student
    a10 = (Application.query.filter_by(student_id=st.id, form_type="10", status="approved")
           .order_by(Application.approved_at.desc().nullslast()).first())
    return jsonify({
        "success": True,
        "settings": s.to_dict(private=False),
        "departments": [x.to_dict() for x in Department.query.order_by(Department.name)],
        "clubs": [c.to_dict() for c in Club.query.filter_by(is_active=True).order_by(Club.name)],
        "levels": FormOption.names("education_level"),
        "prefixes": _prefixes(),
        "provinces": [p.name_th for p in sorted(Province.query.all(),
                                                key=lambda p: (p.name_th != "กรุงเทพมหานคร", thai_key(p.name_th)))],
        "news": _news(6),
        "avt_no": a10.reg_no() if a10 else "",
    })


@bp.put("/profile")
@student_required
def save_profile():
    st, d = g.student, request.get_json(silent=True) or {}
    errors = {}
    old_code, old_phone = st.student_code, st.phone
    for k, ln in PROFILE_FIELDS.items():
        if k == "major_name" or k not in d:
            continue
        if k in ("first_name", "last_name"):
            v, msg = clean_person_name(d.get(k), ln)
            if msg:
                errors[k] = msg
        else:
            v = clean_str(d.get(k), ln)
        if k in ("student_code", "phone", "postcode") and v:
            v = re.sub(r"[\s-]", "", v)
        setattr(st, k, v)
    if not st.first_name:
        errors["first_name"] = "กรุณากรอกชื่อ"
    if not st.last_name:
        errors["last_name"] = "กรุณากรอกนามสกุล"
    if "prefix" in d and st.prefix and st.prefix not in _prefixes():
        errors["prefix"] = "คำนำหน้าไม่ถูกต้อง"
    # รหัสนักศึกษาผูกกับใบสมัครที่ยื่นแล้ว/ทะเบียนสมาชิก — แก้เองไม่ได้ ต้องให้นายทะเบียนแก้
    if st.student_code != old_code and st.identity_locked():
        errors["student_code"] = "มีใบสมัครที่ยื่นแล้ว ไม่สามารถแก้รหัสนักศึกษาเองได้ กรุณาติดต่อนายทะเบียน"
    if not st.student_code:
        errors["student_code"] = "กรุณากรอกรหัสนักเรียน นักศึกษา"
    if st.phone != old_phone and st.phone and not MOBILE_RE.match(st.phone):
        errors["phone"] = "เบอร์โทรศัพท์มือถือ 10 หลัก ขึ้นต้นด้วย 06 08 หรือ 09"
    if "department_id" in d:
        dep = db.session.get(Department, parse_int(d.get("department_id")) or 0)
        st.department_id = dep.id if dep else None
    if "birth_date" in d:
        try:
            st.birth_date = parse_date(d.get("birth_date"))
        except ValidationError:
            errors["birth_date"] = "วันเกิดไม่ถูกต้อง"
    if digits_only(d.get("national_id")):
        if st.national_id_hash:
            if hash_national_id(digits_only(d.get("national_id"))) != st.national_id_hash:
                errors["national_id"] = "บันทึกเลขประจำตัวประชาชนไว้แล้ว หากต้องแก้ไข กรุณาติดต่อนายทะเบียน"
        else:
            h = _national_id(d.get("national_id"), errors, exclude_id=st.id)
            if h:
                st.national_id_hash = h
    if "email" in d:
        st.email = (clean_str(d.get("email"), 150) or "").lower() or None
        if st.email and not EMAIL_RE.match(st.email):
            errors["email"] = "อีเมลไม่ถูกต้อง"
        elif st.email and Student.query.filter(func.lower(Student.email) == st.email, Student.id != st.id).first():
            errors["email"] = "อีเมลนี้มีบัญชีอื่นใช้แล้ว"
    if "signature" in d:
        try:
            st.signature = clean_image(d.get("signature"))
        except ValidationError as e:
            errors.update(e.errors)
    check_formats({k: getattr(st, k, None) for k in ("student_code", "phone", "postcode")}, errors)
    if st.student_code and Student.query.filter(Student.student_code == st.student_code, Student.id != st.id).first():
        errors["student_code"] = "รหัสนักเรียนนี้มีบัญชีอื่นใช้แล้ว"
    if errors:
        db.session.rollback()
        return error(next(iter(errors.values())), 422, errors=errors)
    db.session.commit()
    return jsonify({"success": True, "message": "บันทึกโปรไฟล์เรียบร้อย", "student": st.to_dict()})


@bp.put("/avatar")
@student_required
def save_avatar():
    try:
        g.student.avatar = clean_image((request.get_json(silent=True) or {}).get("avatar"), "avatar")
    except ValidationError as e:
        return error(str(e), 422)
    db.session.commit()
    return jsonify({"success": True, "student": g.student.to_dict()})


@bp.post("/change-password")
@student_required
def change_password():
    d = request.get_json(silent=True) or {}
    if not g.student.check_password(d.get("old_password") or ""):
        return error("รหัสผ่านปัจจุบันไม่ถูกต้อง", 422, errors={"old": "รหัสผ่านปัจจุบันไม่ถูกต้อง"})
    new = d.get("new_password") or ""
    msg = password_problem(new, g.student.username)
    if not msg and g.student.check_password(new):
        msg = "รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม"
    if msg:
        return error(msg, 422, errors={"pw": msg})
    g.student.set_password(new)
    g.student.revoke_sessions()
    activity(g.student.full_name, "เปลี่ยนรหัสผ่าน (หน้าบ้าน)")
    db.session.commit()
    return jsonify({"success": True, "message": "เปลี่ยนรหัสผ่านเรียบร้อย", "token": create_student_token(g.student),
                    "student": g.student.to_dict()})


@bp.get("/postal/<code>")
@student_required
def postal(code):
    if not (len(code) == 5 and code.isdigit()):
        return jsonify({"success": True, "items": []})
    rows = Subdistrict.query.filter_by(postal_code=code).order_by(Subdistrict.name_th).limit(60).all()
    return jsonify({"success": True, "items": [{
        "sub_district": s.name_th, "sub_prefix": s.prefix, "district": s.district.name_th,
        "district_prefix": s.district.prefix, "province": s.district.province.name_th} for s in rows]})


@bp.get("/address/districts")
@student_required
def address_districts():
    pv = Province.query.filter_by(name_th=(request.args.get("province") or "").strip()).first()
    if not pv:
        return jsonify({"success": True, "items": []})
    rows = sorted(District.query.filter_by(province_id=pv.id), key=lambda d: thai_key(d.name_th))
    return jsonify({"success": True, "items": [{"name": d.name_th, "prefix": d.prefix} for d in rows]})


@bp.get("/address/subdistricts")
@student_required
def address_subdistricts():
    pv = Province.query.filter_by(name_th=(request.args.get("province") or "").strip()).first()
    ds = pv and District.query.filter_by(province_id=pv.id, name_th=(request.args.get("district") or "").strip()).first()
    if not ds:
        return jsonify({"success": True, "items": []})
    rows = sorted(Subdistrict.query.filter_by(district_id=ds.id), key=lambda x: thai_key(x.name_th))
    return jsonify({"success": True, "items": [{"name": x.name_th, "prefix": x.prefix, "postal_code": x.postal_code}
                                               for x in rows]})


# =====================================================================
# ใบสมัคร
# =====================================================================
def _mine(aid):
    a = db.session.get(Application, aid)
    if not a or a.student_id != g.student.id:
        return None
    return a


@bp.get("/applications")
@student_required
def my_apps():
    rows = (Application.query.filter_by(student_id=g.student.id)
            .order_by(Application.updated_at.desc(), Application.id.desc()).all())
    return jsonify({"success": True, "items": [a.to_summary() for a in rows]})


@bp.get("/applications/<int:aid>")
@student_required
def get_app(aid):
    a = _mine(aid)
    if not a:
        return error("ไม่พบใบสมัคร", 404)
    return jsonify({"success": True, "item": a.to_dict(AppSetting.get())})


def _save_draft(a, data, is_new):
    with db.session.no_autoflush:
        try:
            apply_app_data(a, data)
        except ValidationError as e:
            db.session.rollback()
            return error(str(e), 422, errors=e.errors)
    if not a.first_name or not a.last_name:
        db.session.rollback()
        return error("กรุณากรอกอย่างน้อย ชื่อ และ นามสกุล ก่อนบันทึกแบบร่าง", 422,
                     errors={"first_name": "กรุณากรอกชื่อ", "last_name": "กรุณากรอกนามสกุล"})
    if a.form_type == "06" and not a.club_id:
        db.session.rollback()
        return error("กรุณาเลือกชมรมวิชาชีพ", 422, errors={"club_id": "กรุณาเลือกชมรมวิชาชีพ"})
    a.updated_at = datetime.now()
    if is_new:
        db.session.add(a)
        a.add_log("สร้างและบันทึกแบบร่าง", g.student.full_name)
    else:
        a.add_log("แก้ไขและบันทึกแบบร่าง", g.student.full_name)
    db.session.commit()
    return jsonify({"success": True, "message": "บันทึกแบบร่างเรียบร้อย", "item": a.to_dict(AppSetting.get()),
                    "missing": missing_fields(a)})


@bp.post("/applications")
@student_required
def create_app():
    d = request.get_json(silent=True) or {}
    t = str(d.get("form_type") or "")
    if t not in FORM_TYPES:
        return error("แบบฟอร์มไม่ถูกต้อง")
    a = Application(form_type=t, student_id=g.student.id, status="draft")
    return _save_draft(a, d.get("data") or {}, True)


@bp.put("/applications/<int:aid>")
@student_required
def update_app(aid):
    a = _mine(aid)
    if not a:
        return error("ไม่พบใบสมัคร", 404)
    if a.status != "draft":
        return error("ใบสมัครนี้ยืนยันแล้ว ไม่สามารถแก้ไขได้", 409)
    return _save_draft(a, (request.get_json(silent=True) or {}).get("data") or {}, False)


@bp.delete("/applications/<int:aid>")
@student_required
def delete_app(aid):
    a = _mine(aid)
    if not a:
        return error("ไม่พบใบสมัคร", 404)
    if a.status != "draft" or a.app_no:
        return error("ใบสมัครที่ยืนยันแล้ว (มีเลขที่ใบสมัคร) ลบไม่ได้", 409)
    db.session.delete(a)
    db.session.commit()
    return jsonify({"success": True, "message": "ลบแบบร่างแล้ว"})


@bp.post("/applications/<int:aid>/submit")
@student_required
def submit_app(aid):
    a = _mine(aid)
    if not a:
        return error("ไม่พบใบสมัคร", 404)
    if a.status != "draft":
        return error("ใบสมัครนี้ยืนยันแล้ว", 409)
    data = (request.get_json(silent=True) or {}).get("data")
    if data:   # บันทึกข้อมูลล่าสุดก่อนยืนยัน
        try:
            apply_app_data(a, data)
        except ValidationError as e:
            db.session.rollback()
            return error(str(e), 422, errors=e.errors)
    errors = missing_fields(a)
    if errors:
        db.session.rollback()
        return error(f"ข้อมูลยังไม่ครบถ้วน {len(errors)} รายการ: {next(iter(errors.values()))}", 422, errors=errors)
    if not a.signature:
        db.session.rollback()
        return error("กรุณาลงลายมือชื่อผู้สมัครก่อนยืนยัน", 422, errors={"signature": "กรุณาลงลายมือชื่อ"})
    s = AppSetting.get()
    if not s.is_open(a.form_type):
        db.session.rollback()
        return error(f"ขณะนี้ปิดรับสมัคร แบบ {a.code} — บันทึกเป็นแบบร่างไว้ก่อนได้", 409)
    if a.form_type == "06":
        dup = (Application.query.filter(Application.student_id == g.student.id, Application.form_type == "06",
                                        Application.status.in_(("submitted", "approved")),
                                        Application.club_id == a.club_id, Application.id != a.id).first())
        if dup:
            db.session.rollback()
            return error(f"คุณยืนยันการสมัครชมรมนี้แล้ว ({dup.label()})", 409, errors={"club_id": "สมัครชมรมนี้ซ้ำไม่ได้"})
    if not a.app_no:
        a.app_no = next_app_no(s, a.form_type)
    now = datetime.now()
    a.status, a.submitted_at, a.updated_at = "submitted", now, now
    a.return_note = None
    a.returned_at = None
    a.add_log("ลงลายมือชื่ออิเล็กทรอนิกส์", g.student.full_name)
    a.add_log("ยืนยันการสมัคร (ข้อมูลถูกล็อก)", g.student.full_name)
    activity(g.student.full_name, f"ยื่นใบสมัคร {a.code} เลขที่ {a.app_no}")
    db.session.commit()
    return jsonify({"success": True, "message": f"ยืนยันการสมัครสำเร็จ {a.label()}", "item": a.to_dict(s)})


# =====================================================================
# การแจ้งเตือน
# =====================================================================
@bp.get("/notifications")
@student_required
def notifications():
    rows = (Notification.query.filter_by(student_id=g.student.id).order_by(Notification.created_at.desc())
            .limit(30).all())
    return jsonify({"success": True, "items": [n.to_dict() for n in rows], "unread": _unread(g.student)})


@bp.post("/notifications/read")
@student_required
def read_notifications():
    nid = parse_int((request.get_json(silent=True) or {}).get("id"))
    q = Notification.query.filter_by(student_id=g.student.id, is_read=False)
    if nid:
        q = q.filter_by(id=nid)
    q.update({Notification.is_read: True})
    db.session.commit()
    return jsonify({"success": True, "unread": _unread(g.student)})
