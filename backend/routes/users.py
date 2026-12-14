"""จัดการบัญชีเจ้าหน้าที่ (เฉพาะ ADMIN — สิทธิ์ "users")

บทบาทมี 2 แบบ: ผู้ดูแลระบบ (ADMIN) และ นายทะเบียน (ขอบเขต อวท.10 / อวท.06 / ทั้งสองแบบ)

GET    /api/users                       รายการผู้ใช้ (?q= &role= &status=active|inactive|locked)
GET    /api/users/permissions           บทบาท ขอบเขต รายชื่อชมรม คำนำหน้า
POST   /api/users                       เพิ่มผู้ใช้ (ไม่ส่ง password = สุ่มรหัสชั่วคราว และบังคับเปลี่ยนเมื่อเข้าระบบ)
PUT    /api/users/<id>                  แก้ไขข้อมูล บทบาท ขอบเขต สถานะ
POST   /api/users/<id>/reset-password   ออกรหัสผ่านชั่วคราว และออกจากระบบทุกอุปกรณ์
POST   /api/users/<id>/unlock           ปลดล็อกบัญชีที่ใส่รหัสผิดหลายครั้ง
POST   /api/users/<id>/revoke           บังคับออกจากระบบทุกอุปกรณ์
DELETE /api/users/<id>                  ลบ

ต้องมี ADMIN ที่ใช้งานได้อย่างน้อย 1 บัญชีเสมอ / ลบ ระงับ หรือเปลี่ยนบทบาทของตนเองไม่ได้
"""
import re

from flask import Blueprint, g, jsonify, request
from sqlalchemy import func, or_

from models import db, User, Club, ALL_PERMISSIONS, ROLES, FORM_SCOPES
from utils.applications import activity
from utils.auth import error, permission_required
from utils.security import password_problem, temp_password, clean_person_name
from utils.validators import clean_str, parse_bool, parse_int, EMAIL_RE

bp = Blueprint("users", __name__, url_prefix="/api/users")
USERNAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.]{2,49}$")
STAFF_PREFIXES = ["นาย", "นาง", "นางสาว", "ว่าที่ร้อยตรี", "ว่าที่ร้อยตรีหญิง", "ดร.", "ผศ.", "รศ.", "ศ."]


def _me():
    return g.user.display_name or g.user.username


def _can_manage(u: User):
    """สิทธิ์ users มีเฉพาะ ADMIN จึงจัดการได้ทุกบัญชี"""
    return g.user.is_admin


@bp.get("")
@permission_required("users")
def list_users():
    q = User.query
    text = clean_str(request.args.get("q"))
    if text:
        like = f"%{text}%"
        q = q.filter(or_(User.username.ilike(like), User.full_name.ilike(like), User.email.ilike(like),
                         User.phone.ilike(like), User.position_title.ilike(like)))
    role = request.args.get("role")
    if role in ROLES:
        q = q.filter(User.role == role)
    st = request.args.get("status")
    if st == "active":
        q = q.filter(User.is_active.is_(True))
    elif st == "inactive":
        q = q.filter(User.is_active.is_(False))
    items = [u.to_dict() for u in q.order_by(User.id)]
    if st == "locked":
        items = [u for u in items if u["locked"]]
    counts = {r: User.query.filter_by(role=r).count() for r in ROLES}
    counts["all"] = User.query.count()
    return jsonify({"success": True, "items": items, "counts": counts})


@bp.get("/permissions")
@permission_required("users")
def permissions():
    return jsonify({"success": True, "permissions": ALL_PERMISSIONS, "roles": ROLES, "all_roles": ROLES,
                    "scopes": FORM_SCOPES, "prefixes": STAFF_PREFIXES,
                    "clubs": [{"id": c.id, "name": c.name, "is_active": c.is_active}
                              for c in Club.query.order_by(Club.name)]})


def _superadmins_left(exclude_id):
    return User.query.filter(User.role == "superadmin", User.is_active.is_(True), User.id != exclude_id).count()


def _apply(u: User, data, is_new):
    """เขียนข้อมูลจากฟอร์มลงบัญชี คืน dict ข้อผิดพลาดรายช่อง (ว่าง = ผ่าน)"""
    errors = {}
    if is_new:
        username = (data.get("username") or "").strip()
        if not USERNAME_RE.match(username):
            errors["username"] = "ชื่อผู้ใช้ 3–50 ตัว ขึ้นต้นด้วยตัวอักษร/ตัวเลข ใช้ได้เฉพาะ a-z, 0-9, _ และ ."
        elif User.query.filter(func.lower(User.username) == username.lower()).first():
            errors["username"] = "ชื่อผู้ใช้นี้ถูกใช้แล้ว"
        u.username = username

    if "prefix" in data or is_new:
        u.prefix = clean_str(data.get("prefix"), 20)
    if any(k in data for k in ("first_name", "last_name", "full_name")) or is_new:
        # รับชื่อ / นามสกุลแยกช่อง (หรือ full_name แบบเดิม) เก็บรวมเป็น full_name
        if "first_name" in data or "last_name" in data:
            first, m1 = clean_person_name(data.get("first_name"), 60)
            last, m2 = clean_person_name(data.get("last_name"), 60)
            if not first:
                errors["first_name"] = "กรุณากรอกชื่อ"
            elif m1:
                errors["first_name"] = m1
            if not last:
                errors["last_name"] = "กรุณากรอกนามสกุล"
            elif m2:
                errors["last_name"] = m2
            u.full_name = f"{first or ''} {last or ''}".strip()
        else:
            name, msg = clean_person_name(data.get("full_name"), 120)
            if not name or " " not in name:
                errors["first_name"] = "กรุณากรอกชื่อและนามสกุล"
            elif msg:
                errors["first_name"] = msg
            u.full_name = name
    if "position_title" in data or is_new:
        u.position_title = clean_str(data.get("position_title"), 150)
    if "phone" in data or is_new:
        phone = re.sub(r"\D", "", data.get("phone") or "")
        if phone and not re.match(r"^0\d{8,9}$", phone):
            errors["phone"] = "เบอร์โทรศัพท์ 9–10 หลัก ขึ้นต้นด้วย 0"
        u.phone = phone or None
    if "email" in data or is_new:
        email = (clean_str(data.get("email"), 120) or "").lower() or None
        if email and not EMAIL_RE.match(email):
            errors["email"] = "รูปแบบอีเมลไม่ถูกต้อง"
        elif email and User.query.filter(func.lower(User.email) == email, User.id != (u.id or 0)).first():
            errors["email"] = "อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว"
        u.email = email

    # ---- บทบาทและขอบเขต ------------------------------------------------
    role = data.get("role") or (u.role if not is_new else "registrar")
    if role not in ROLES:
        errors["role"] = "บทบาทไม่ถูกต้อง"
        role = u.role or "registrar"
    elif not is_new and u.role == "superadmin" and role != "superadmin" and not _superadmins_left(u.id):
        errors["role"] = "ต้องมีผู้ดูแลระบบ (ADMIN) อย่างน้อย 1 บัญชี"
    elif not is_new and u.id == g.user.id and role != u.role:
        errors["role"] = "ไม่สามารถเปลี่ยนบทบาทของตนเองได้"
    u.role = role
    if role == "registrar":
        scope = data.get("form_scope") or (u.form_scope if not is_new else "all")
        if scope not in FORM_SCOPES:
            errors["form_scope"] = "กรุณาเลือกขอบเขตงานของนายทะเบียน"
            scope = "all"
        u.form_scope = scope
        # อวท.06 ผูกชมรมได้ (ไม่บังคับ: ไม่เลือก = ทุกชมรม)
        if scope == "06" and "club_id" in data:
            cid = parse_int(data.get("club_id"))
            club = db.session.get(Club, cid) if cid else None
            if cid and not club:
                errors["club_id"] = "ไม่พบชมรม"
            u.club_id = club.id if club else None
        elif scope != "06":
            u.club_id = None
    else:
        u.form_scope, u.club_id = "all", None
    u.set_permissions(u.permission_list)

    # ---- สถานะ --------------------------------------------------------
    if "is_active" in data:
        active = parse_bool(data["is_active"])
        if not active and u.id == g.user.id:
            errors["is_active"] = "ไม่สามารถระงับบัญชีของตนเองได้"
        elif not active and u.role == "superadmin" and not _superadmins_left(u.id or 0):
            errors["is_active"] = "ต้องมีผู้ดูแลระบบ (ADMIN) ที่ใช้งานได้อย่างน้อย 1 บัญชี"
        elif u.is_active and not active:
            u.revoke_sessions()     # ระงับแล้ว token เดิมใช้ไม่ได้ทันที
        u.is_active = active
    elif is_new:
        u.is_active = True

    # ---- รหัสผ่าน -----------------------------------------------------
    password = data.get("password") or ""
    if password:
        msg = password_problem(password, u.username)
        if msg:
            errors["password"] = msg
        else:
            # ผู้ดูแลตั้งรหัสให้ = รหัสชั่วคราว ผู้ใช้ต้องเปลี่ยนเองเมื่อเข้าระบบ (ยกเว้นตั้งให้บัญชีตนเอง)
            u.set_password(password, must_change=u.id != g.user.id and parse_bool(data.get("must_change", True)))
            if not is_new:
                u.revoke_sessions()
    return errors


def _fail(errors):
    db.session.rollback()
    return error(f"กรุณาตรวจสอบข้อมูล: {next(iter(errors.values()))}", 422, errors=errors)


@bp.post("")
@permission_required("users")
def create_user():
    data = request.get_json(silent=True) or {}
    u = User(created_by=g.user.id)
    generated = None
    if not data.get("password"):
        generated = temp_password()
        data = {**data, "password": generated, "must_change": True}
    with db.session.no_autoflush:
        errors = _apply(u, data, True)
    if errors:
        return _fail(errors)
    db.session.add(u)
    activity(_me(), f"เพิ่มบัญชีเจ้าหน้าที่ @{u.username} ({ROLES[u.role]})")
    db.session.commit()
    return jsonify({"success": True, "message": "เพิ่มผู้ใช้งานแล้ว", "item": u.to_dict(),
                    "temp_password": generated}), 201


@bp.put("/<int:uid>")
@permission_required("users")
def update_user(uid):
    u = db.get_or_404(User, uid, description="ไม่พบผู้ใช้งาน")
    if not _can_manage(u):
        return error("ไม่มีสิทธิ์แก้ไขบัญชีผู้ดูแลระบบ", 403)
    with db.session.no_autoflush:
        errors = _apply(u, request.get_json(silent=True) or {}, False)
    if errors:
        return _fail(errors)
    activity(_me(), f"แก้ไขบัญชีเจ้าหน้าที่ @{u.username}")
    db.session.commit()
    return jsonify({"success": True, "message": "บันทึกแล้ว", "item": u.to_dict()})


@bp.post("/<int:uid>/reset-password")
@permission_required("users")
def reset_password(uid):
    u = db.get_or_404(User, uid, description="ไม่พบผู้ใช้งาน")
    if not _can_manage(u):
        return error("ไม่มีสิทธิ์รีเซ็ตรหัสผ่านบัญชีผู้ดูแลระบบ", 403)
    if u.id == g.user.id:
        return error("เปลี่ยนรหัสผ่านของตนเองที่เมนูโปรไฟล์ → เปลี่ยนรหัสผ่าน", 409)
    pw = temp_password()
    u.set_password(pw, must_change=True)
    u.revoke_sessions()
    activity(_me(), f"ออกรหัสผ่านชั่วคราวให้ @{u.username}")
    db.session.commit()
    return jsonify({"success": True, "message": "ออกรหัสผ่านชั่วคราวแล้ว ผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบ",
                    "password": pw, "item": u.to_dict()})


@bp.post("/<int:uid>/unlock")
@permission_required("users")
def unlock(uid):
    u = db.get_or_404(User, uid, description="ไม่พบผู้ใช้งาน")
    if not _can_manage(u):
        return error("ไม่มีสิทธิ์แก้ไขบัญชีผู้ดูแลระบบ", 403)
    u.failed_logins, u.locked_until = 0, None
    activity(_me(), f"ปลดล็อกบัญชี @{u.username}")
    db.session.commit()
    return jsonify({"success": True, "message": "ปลดล็อกบัญชีแล้ว", "item": u.to_dict()})


@bp.post("/<int:uid>/revoke")
@permission_required("users")
def revoke(uid):
    u = db.get_or_404(User, uid, description="ไม่พบผู้ใช้งาน")
    if not _can_manage(u):
        return error("ไม่มีสิทธิ์แก้ไขบัญชีผู้ดูแลระบบ", 403)
    u.revoke_sessions()
    activity(_me(), f"บังคับออกจากระบบทุกอุปกรณ์ @{u.username}")
    db.session.commit()
    return jsonify({"success": True, "message": "บังคับออกจากระบบทุกอุปกรณ์แล้ว", "item": u.to_dict()})


@bp.delete("/<int:uid>")
@permission_required("users")
def delete_user(uid):
    u = db.get_or_404(User, uid, description="ไม่พบผู้ใช้งาน")
    if u.id == g.user.id:
        return error("ไม่สามารถลบบัญชีของตนเองได้", 409)
    if not _can_manage(u) or (u.role == "superadmin" and not _superadmins_left(u.id)):
        return error("ไม่สามารถลบบัญชีผู้ดูแลระบบนี้ได้", 409)
    name = u.username
    db.session.delete(u)
    activity(_me(), f"ลบบัญชีเจ้าหน้าที่ @{name}")
    db.session.commit()
    return jsonify({"success": True, "message": "ลบผู้ใช้งานแล้ว"})
