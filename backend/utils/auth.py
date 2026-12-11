"""JWT และการตรวจสอบสิทธิ์

token มี 2 ประเภท แยกกันเด็ดขาด
- typ=staff    บัญชีเจ้าหน้าที่ (ตาราง users)     ใช้กับ /api/* หลังบ้าน
- typ=student  บัญชีนักเรียน (ตาราง students)    ใช้กับ /api/portal/* เท่านั้น

ทุก token มี ver = token_version ของบัญชี ณ ตอนออก — เมื่อเปลี่ยนรหัสผ่าน ถูกระงับ หรือสั่ง "ออกจากระบบทุกอุปกรณ์"
ระบบจะเพิ่ม token_version ทำให้ token เก่าทั้งหมดใช้ไม่ได้ทันที
"""
from datetime import datetime, timezone
from functools import wraps

import jwt
from flask import current_app, g, jsonify, request

from models import db, User, Student

# endpoint ที่ใช้ได้แม้ยังต้องเปลี่ยนรหัสผ่านก่อน
_PW_CHANGE_ALLOWED = {"auth.me", "auth.change_password", "auth.logout",
                      "portal.me", "portal.change_password", "portal.logout"}


def _encode(payload):
    return jwt.encode(payload, current_app.config["SECRET_KEY"], algorithm=current_app.config["JWT_ALGORITHM"])


def create_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    return _encode({"sub": str(user.id), "username": user.username, "role": user.role, "typ": "staff",
                    "ver": user.token_version or 0, "iat": now, "exp": now + current_app.config["JWT_EXPIRES"]})


def create_student_token(student: Student) -> str:
    now = datetime.now(timezone.utc)
    return _encode({"sub": str(student.id), "username": student.username, "typ": "student",
                    "ver": student.token_version or 0, "iat": now, "exp": now + current_app.config["JWT_EXPIRES"]})


def decode_token(token: str):
    return jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=[current_app.config["JWT_ALGORITHM"]])


def _bearer():
    header = request.headers.get("Authorization", "")
    return header[7:].strip() if header.startswith("Bearer ") else None


def _get_token():
    # ?token= ใช้กับ <img src> และลิงก์ดาวน์โหลดไฟล์ ที่ส่ง header ไม่ได้
    return _bearer() or request.args.get("token")


def error(message, status=400, **extra):
    return jsonify({"success": False, "message": message, **extra}), status


def _load(token, typ, model):
    """ตรวจ token แล้วคืน (บัญชี, None) หรือ (None, response ข้อผิดพลาด)"""
    if not token:
        return None, error("กรุณาเข้าสู่ระบบ", 401, code="no_token")
    try:
        payload = decode_token(token)
    except jwt.ExpiredSignatureError:
        return None, error("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่", 401, code="expired")
    except jwt.InvalidTokenError:
        return None, error("Token ไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่", 401, code="invalid")
    if payload.get("typ") != typ:
        msg = "กรุณาเข้าสู่ระบบด้วยบัญชีเจ้าหน้าที่" if typ == "staff" else "กรุณาเข้าสู่ระบบด้วยบัญชีนักเรียน"
        return None, error(msg, 401, code="wrong_type")
    try:
        acc = db.session.get(model, int(payload.get("sub")))
    except (TypeError, ValueError):
        acc = None
    if not acc or not acc.is_active:
        who = "กรุณาติดต่อผู้ดูแลระบบ" if typ == "staff" else "กรุณาติดต่อนายทะเบียนองค์การ"
        return None, error(f"บัญชีนี้ถูกระงับหรือถูกลบแล้ว {who}", 401, code="inactive")
    if int(payload.get("ver", 0)) != (acc.token_version or 0):
        return None, error("เซสชันนี้ถูกยกเลิกแล้ว (มีการเปลี่ยนรหัสผ่านหรือออกจากระบบทุกอุปกรณ์) กรุณาเข้าสู่ระบบใหม่",
                           401, code="revoked")
    if acc.must_change_password and request.endpoint not in _PW_CHANGE_ALLOWED:
        return None, error("กรุณาเปลี่ยนรหัสผ่านก่อนใช้งานระบบ", 403, code="password_change_required")
    return acc, None


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user, err = _load(_get_token(), "staff", User)
        if err:
            return err
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


def permission_required(*perms):
    """ต้องมีสิทธิ์อย่างน้อยหนึ่งรายการจาก perms"""
    def decorator(fn):
        @wraps(fn)
        @login_required
        def wrapper(*args, **kwargs):
            if not any(g.user.has_permission(p) for p in perms):
                return error("คุณไม่มีสิทธิ์ใช้งานส่วนนี้", 403, code="forbidden")
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def org_wide_required(fn):
    """ใช้หลัง permission_required — ข้อมูลระดับองค์การ (บัญชีนักเรียน ประกาศ ตั้งค่า)
    นายทะเบียนที่ดูแลเฉพาะ อวท.06 เข้าไม่ได้"""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not g.user.org_wide:
            return error("ส่วนนี้สำหรับผู้ดูแลระบบและนายทะเบียน อวท.๑๐ เท่านั้น", 403, code="forbidden")
        return fn(*args, **kwargs)
    return wrapper


def student_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        st, err = _load(_bearer(), "student", Student)
        if err:
            return err
        g.student = st
        return fn(*args, **kwargs)
    return wrapper


# =====================================================================
# ขอบเขตข้อมูลตามบทบาท
#   นายทะเบียน form_scope=10  → ใบสมัคร อวท.10 เท่านั้น
#   นายทะเบียน form_scope=06  → ใบสมัคร อวท.06 เท่านั้น (ถ้าผูกชมรม = เฉพาะชมรมนั้น)
# =====================================================================
def _user():
    return getattr(g, "user", None)


def club_scope():
    """club_id ที่ผู้ใช้ถูกจำกัดให้เห็น (นายทะเบียน อวท.06 ที่ผูกชมรม) — None = ไม่จำกัดชมรม"""
    u = _user()
    if u is not None and not u.is_admin and u.scope == "06" and u.club_id:
        return u.club_id
    return None


def form_scope():
    u = _user()
    return u.scope if u is not None else "all"


def scope_applications(q):
    from models import Application
    sc = form_scope()
    if sc in ("10", "06"):
        q = q.filter(Application.form_type == sc)
    cid = club_scope()
    if cid is not None:
        q = q.filter(Application.club_id == cid)
    return q


def can_access_application(a):
    sc = form_scope()
    if sc in ("10", "06") and a.form_type != sc:
        return False
    cid = club_scope()
    return cid is None or a.club_id == cid
