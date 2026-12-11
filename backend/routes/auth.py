"""การเข้าสู่ระบบของเจ้าหน้าที่ และการรีเซ็ตรหัสผ่าน (ทั้งเจ้าหน้าที่และนักเรียน)

POST /api/auth/login             เข้าสู่ระบบ (ใส่ผิด 5 ครั้งติดกัน ล็อก 15 นาที)
GET  /api/auth/me                ข้อมูลบัญชีปัจจุบัน
POST /api/auth/logout            ออกจากระบบ {all: true} = ออกจากทุกอุปกรณ์
POST /api/auth/change-password   เปลี่ยนรหัสผ่าน (ยกเลิก token เดิมทั้งหมด แล้วออก token ใหม่ให้)
GET  /api/auth/password-policy   เงื่อนไขรหัสผ่าน + ระบบส่งอีเมลได้หรือไม่
POST /api/auth/forgot-password   ขอลิงก์รีเซ็ตทางอีเมล {account: staff|student, identifier}
POST /api/auth/reset-password    ตั้งรหัสผ่านใหม่จากลิงก์ {token, password}
"""
from flask import Blueprint, g, jsonify, request
from sqlalchemy import func, or_

from models import db, User, Student, AppSetting
from utils.applications import activity, clean_image
from utils.validators import ValidationError
from utils.auth import create_token, error, login_required
from utils.security import (password_problem, create_reset_token, read_reset_token, reset_token_matches,
                            mail_enabled, send_mail, public_url, PASSWORD_MIN, RESET_MINUTES)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _locked_msg(acc):
    return f"บัญชีนี้ถูกล็อกชั่วคราวเนื่องจากใส่รหัสผ่านผิดหลายครั้ง กรุณาลองใหม่ใน {acc.lock_minutes_left()} นาที"


@bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    if not username or not password:
        return error("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน", 422)
    user = User.query.filter(func.lower(User.username) == username.lower()).first()
    if user and user.is_locked():
        return error(_locked_msg(user), 423, code="locked")
    if not user or not user.check_password(password):
        if user:
            user.register_failed_login()
            activity(user.username, "เข้าสู่ระบบไม่สำเร็จ (รหัสผ่านไม่ถูกต้อง)")
            db.session.commit()
            if user.is_locked():
                return error(_locked_msg(user), 423, code="locked")
        return error("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง", 401, code="bad_credentials")
    if not user.is_active:
        return error("บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ", 403, code="inactive")
    user.register_success_login()
    activity(user.display_name, "เข้าสู่ระบบ (หลังบ้าน)")
    db.session.commit()
    return jsonify({"success": True, "token": create_token(user), "user": user.to_dict(),
                    "must_change_password": bool(user.must_change_password)})


@bp.get("/me")
@login_required
def me():
    return jsonify({"success": True, "user": g.user.to_dict()})


@bp.get("/signature")
@login_required
def my_signature():
    """ลายมือชื่อของตนเอง — ใช้ลงนามในใบสมัครที่ตนอนุมัติ"""
    return jsonify({"success": True, "signature": g.user.signature or ""})


@bp.put("/signature")
@login_required
def save_signature():
    try:
        g.user.signature = clean_image((request.get_json(silent=True) or {}).get("signature"), "signature")
    except ValidationError as e:
        return error(str(e), 422, errors=e.errors)
    activity(g.user.display_name, "บันทึกลายมือชื่อของตนเอง" if g.user.signature else "ลบลายมือชื่อของตนเอง")
    db.session.commit()
    return jsonify({"success": True, "message": "บันทึกลายมือชื่อแล้ว" if g.user.signature else "ลบลายมือชื่อแล้ว",
                    "user": g.user.to_dict()})


@bp.post("/logout")
@login_required
def logout():
    everywhere = bool((request.get_json(silent=True) or {}).get("all"))
    if everywhere:
        g.user.revoke_sessions()
    activity(g.user.display_name, "ออกจากระบบทุกอุปกรณ์" if everywhere else "ออกจากระบบ")
    db.session.commit()
    return jsonify({"success": True, "message": "ออกจากระบบเรียบร้อยแล้ว"})


@bp.post("/change-password")
@login_required
def change_password():
    data = request.get_json(silent=True) or {}
    if not g.user.check_password(data.get("old_password") or ""):
        return error("รหัสผ่านเดิมไม่ถูกต้อง", 422, errors={"old_password": "รหัสผ่านเดิมไม่ถูกต้อง"})
    new = data.get("new_password") or ""
    msg = password_problem(new, g.user.username)
    if not msg and g.user.check_password(new):
        msg = "รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม"
    if msg:
        return error(msg, 422, errors={"new_password": msg})
    g.user.set_password(new)
    g.user.revoke_sessions()          # อุปกรณ์อื่นที่ยังเข้าระบบด้วยรหัสเดิมจะถูกออกจากระบบ
    activity(g.user.display_name, "เปลี่ยนรหัสผ่าน")
    db.session.commit()
    return jsonify({"success": True, "message": "เปลี่ยนรหัสผ่านเรียบร้อย", "token": create_token(g.user),
                    "user": g.user.to_dict()})


@bp.get("/password-policy")
def password_policy():
    s = AppSetting.get()
    return jsonify({"success": True, "min_length": PASSWORD_MIN, "require_letter_digit": True,
                    "mail_enabled": mail_enabled(), "contact_phone": s.contact_phone})


# =====================================================================
# ลืมรหัสผ่าน
# =====================================================================
def _find_account(kind, ident):
    ident = (ident or "").strip()
    if not ident:
        return None
    low = ident.lower()
    if kind == "staff":
        return User.query.filter(or_(func.lower(User.username) == low, func.lower(User.email) == low)).first()
    return (Student.query.filter(func.lower(Student.username) == low).first()
            or Student.query.filter(Student.student_code == ident).first()
            or Student.query.filter(func.lower(Student.email) == low).first())


@bp.post("/forgot-password")
def forgot_password():
    d = request.get_json(silent=True) or {}
    kind = d.get("account") if d.get("account") in ("staff", "student") else "student"
    ident = (d.get("identifier") or "").strip()
    if not ident:
        return error("กรุณากรอกชื่อผู้ใช้ อีเมล หรือรหัสนักศึกษา", 422, errors={"identifier": "กรุณากรอกข้อมูล"})
    s = AppSetting.get()
    who = "ผู้ดูแลระบบ" if kind == "staff" else "นายทะเบียนองค์การ"
    contact = f" โทร {s.contact_phone}" if s.contact_phone else ""
    if not mail_enabled():
        return jsonify({"success": True, "mail": False,
                        "message": f"ระบบยังไม่เปิดการส่งอีเมล กรุณาติดต่อ{who}{contact} เพื่อขอรหัสผ่านชั่วคราว "
                                   "(ต้องเปลี่ยนรหัสผ่านใหม่ทันทีเมื่อเข้าสู่ระบบ)"})
    acc = _find_account(kind, ident)
    if acc and acc.is_active and acc.email:
        token = create_reset_token(acc, kind)
        link = public_url(request, f"index.html?reset={token}")
        name = acc.display_name if kind == "staff" else acc.full_name
        send_mail(acc.email, "ตั้งรหัสผ่านใหม่ — ระบบสมาชิก อวท.",
                  f"เรียน {name}\n\nมีการขอตั้งรหัสผ่านใหม่สำหรับบัญชี @{acc.username}\n"
                  f"กดลิงก์นี้ภายใน {RESET_MINUTES} นาทีเพื่อตั้งรหัสผ่านใหม่ (ใช้ได้ครั้งเดียว)\n\n{link}\n\n"
                  "หากคุณไม่ได้เป็นผู้ขอ ไม่ต้องดำเนินการใด ๆ รหัสผ่านเดิมยังใช้ได้ตามปกติ")
        activity(acc.username, "ขอลิงก์ตั้งรหัสผ่านใหม่ทางอีเมล")
        db.session.commit()
    # ตอบเหมือนกันทุกกรณี — ไม่เปิดเผยว่ามีบัญชีหรืออีเมลนี้ในระบบหรือไม่
    return jsonify({"success": True, "mail": True,
                    "message": f"หากข้อมูลตรงกับบัญชีที่มีอีเมลในระบบ จะได้รับลิงก์ตั้งรหัสผ่านใหม่ภายในไม่กี่นาที "
                               f"(ลิงก์ใช้ได้ {RESET_MINUTES} นาที) หากไม่ได้รับ กรุณาติดต่อ{who}{contact}"})


@bp.post("/reset-password")
def reset_password():
    d = request.get_json(silent=True) or {}
    try:
        kind, aid, fp = read_reset_token(d.get("token"))
    except ValueError as e:
        return error(str(e), 400, code="bad_reset_token")
    acc = db.session.get(User if kind == "staff" else Student, aid)
    if not acc or not acc.is_active or not reset_token_matches(acc, fp):
        return error("ลิงก์นี้ถูกใช้ไปแล้วหรือไม่ถูกต้อง กรุณาขอลิงก์ใหม่", 400, code="bad_reset_token")
    pw = d.get("password") or ""
    msg = password_problem(pw, acc.username)
    if msg:
        return error(msg, 422, errors={"password": msg})
    acc.set_password(pw)
    acc.revoke_sessions()
    activity(acc.username, "ตั้งรหัสผ่านใหม่จากลิงก์อีเมล")
    db.session.commit()
    return jsonify({"success": True, "account": kind, "username": acc.username,
                    "message": "ตั้งรหัสผ่านใหม่เรียบร้อย กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่"})
