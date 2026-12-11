from datetime import datetime

import bcrypt

from . import db, BaseModel

# สิทธิ์การเข้าถึงทั้งหมดในระบบ
ALL_PERMISSIONS = {
    "members.view": "ดู/สืบค้นข้อมูลสมาชิก",
    "members.edit": "เพิ่ม/แก้ไขสมาชิก",
    "members.delete": "ลบสมาชิก",
    "applications": "พิจารณาใบสมัครออนไลน์ / ชมรม / ประกาศ / บัญชีนักเรียน",
    "settings": "จัดการตำแหน่ง ปีการศึกษา แผนกวิชา ข้อมูลการสมัคร",
    "reports": "ดูรายงานและส่งออกไฟล์",
    "users": "จัดการผู้ใช้งาน",
    "backup": "สำรองข้อมูล",
}

# บทบาท — มี 2 แบบ
#   superadmin  ผู้ดูแลระบบ (ADMIN) ได้ทุกสิทธิ์ จัดการบัญชี ตั้งค่า สำรองข้อมูล
#   registrar   นายทะเบียน — ขอบเขตตาม form_scope
#               all = อวท.10 และ อวท.06 · 10 = อวท.10 (นายทะเบียนองค์การ) · 06 = อวท.06 (นายทะเบียนชมรม เลือกชมรมได้)
ROLES = {
    "superadmin": "ผู้ดูแลระบบ (ADMIN)",
    "registrar": "นายทะเบียน",
}
FORM_SCOPES = {
    "all": "อวท.๑๐ และ อวท.๐๖",
    "10": "อวท.๑๐ (นายทะเบียนองค์การ)",
    "06": "อวท.๐๖ (นายทะเบียนชมรม)",
}

# สิทธิ์ตามบทบาท (คำนวณจากบทบาท ไม่ต้องติ๊กรายบุคคล)
REGISTRAR_PERMISSIONS = ["members.view", "members.edit", "applications", "reports"]
CLUB_REGISTRAR_PERMISSIONS = ["applications", "reports"]   # form_scope = 06
ROLE_PERMISSIONS = {
    "superadmin": list(ALL_PERMISSIONS),
    "registrar": REGISTRAR_PERMISSIONS,
}

MAX_FAILED_LOGINS = 5          # ใส่รหัสผิดติดกันกี่ครั้งจึงล็อกบัญชีชั่วคราว
LOCK_MINUTES = 15


class LoginGuardMixin:
    """ตัวนับการเข้าสู่ระบบผิด + ล็อกชั่วคราว และ token_version สำหรับยกเลิก token เดิม
    (ใช้ร่วมกันระหว่างบัญชีเจ้าหน้าที่และบัญชีนักเรียน)"""

    def is_locked(self):
        return bool(self.locked_until and self.locked_until > datetime.now())

    def lock_minutes_left(self):
        if not self.is_locked():
            return 0
        return max(1, int((self.locked_until - datetime.now()).total_seconds() // 60) + 1)

    def register_failed_login(self):
        from datetime import timedelta
        self.failed_logins = (self.failed_logins or 0) + 1
        if self.failed_logins >= MAX_FAILED_LOGINS:
            self.locked_until = datetime.now() + timedelta(minutes=LOCK_MINUTES)
            self.failed_logins = 0

    def register_success_login(self):
        self.failed_logins = 0
        self.locked_until = None
        self.last_login = datetime.now()

    def revoke_sessions(self):
        """ทำให้ token ที่ออกไปก่อนหน้านี้ใช้ไม่ได้ทั้งหมด (เปลี่ยนรหัสผ่าน / ระงับบัญชี / ออกจากทุกอุปกรณ์)"""
        self.token_version = (self.token_version or 0) + 1

    def set_password(self, raw: str, must_change=False):
        self.password_hash = bcrypt.hashpw(raw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
        self.must_change_password = bool(must_change)
        self.password_changed_at = datetime.now()
        self.failed_logins = 0
        self.locked_until = None

    def check_password(self, raw: str) -> bool:
        try:
            return bcrypt.checkpw(raw.encode("utf-8"), self.password_hash.encode("utf-8"))
        except ValueError:
            return False


class User(LoginGuardMixin, BaseModel):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50), unique=True, nullable=False)
    password_hash = db.Column(db.String(128), nullable=False)
    prefix = db.Column(db.String(20))
    full_name = db.Column(db.String(120), nullable=False)
    position_title = db.Column(db.String(150))       # ตำแหน่ง/หน้าที่ เช่น ครูที่ปรึกษาชมรม
    phone = db.Column(db.String(20))
    email = db.Column(db.String(120))
    # บทบาท — ตรวจค่าในโค้ด (ROLES) ไม่ใช้ CHECK constraint
    role = db.Column(db.String(20), nullable=False, default="registrar")
    form_scope = db.Column(db.String(3), nullable=False, default="all", server_default="all")   # นายทะเบียน: all/10/06
    club_id = db.Column(db.Integer, db.ForeignKey("clubs.id", ondelete="SET NULL"))   # นายทะเบียน อวท.06 เฉพาะชมรม (ไม่บังคับ)
    signature = db.Column(db.Text)   # ลายมือชื่อของเจ้าหน้าที่ (data URL) ใช้ลงนามในใบสมัครที่ตนอนุมัติ
    permissions = db.Column(db.Text, nullable=False, default="")
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    must_change_password = db.Column(db.Boolean, nullable=False, default=False, server_default="0")
    token_version = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    failed_logins = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    locked_until = db.Column(db.DateTime)
    password_changed_at = db.Column(db.DateTime)
    last_login = db.Column(db.DateTime)
    created_by = db.Column(db.Integer)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.now)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    club = db.relationship("Club", foreign_keys=[club_id])

    # ---- สิทธิ์ ----------------------------------------------------------
    @property
    def is_admin(self):
        return self.role == "superadmin"

    @property
    def scope(self):
        """ขอบเขตแบบฟอร์ม: all / 10 / 06 (ADMIN = all เสมอ)"""
        return "all" if self.is_admin else (self.form_scope if self.form_scope in FORM_SCOPES else "all")

    @property
    def club_manager(self):
        """เพิ่ม/ลบ/แก้ชื่อชมรมได้ทุกชมรม — ADMIN, นายทะเบียน อวท.10+06 และนายทะเบียน อวท.06 (ทุกชมรม)"""
        return self.is_admin or self.scope == "all" or (self.scope == "06" and not self.club_id)

    @property
    def club_editor(self):
        """แก้ชื่อ/ลายมือชื่อประธานชมรมและครูที่ปรึกษาได้ (นายทะเบียน อวท.06 ประจำชมรม = เฉพาะชมรมตน)"""
        return self.club_manager or self.scope == "06"

    @property
    def org_wide(self):
        """ดูแลข้อมูลระดับองค์การได้ (บัญชีนักเรียน ประกาศ ตั้งค่าการรับสมัคร) — ADMIN และนายทะเบียนที่ดูแล อวท.10"""
        return self.is_admin or self.scope in ("all", "10")

    @property
    def permission_list(self):
        if self.is_admin:
            return list(ALL_PERMISSIONS)
        return list(CLUB_REGISTRAR_PERMISSIONS if self.scope == "06" else REGISTRAR_PERMISSIONS)

    def set_permissions(self, perms):
        """เก็บไว้เพื่อความเข้ากันได้กับข้อมูลเดิม — สิทธิ์จริงคำนวณจากบทบาท (permission_list)"""
        self.permissions = ",".join(p for p in (perms or []) if p in ALL_PERMISSIONS)

    def has_permission(self, perm: str) -> bool:
        return perm in self.permission_list

    @property
    def display_name(self):
        return f"{self.prefix or ''}{self.full_name}".strip()

    def to_dict(self):
        return {
            "id": self.id,
            "username": self.username,
            "prefix": self.prefix,
            "full_name": self.full_name,
            "display_name": self.display_name,
            "position_title": self.position_title,
            "phone": self.phone,
            "email": self.email,
            "role": self.role,
            "role_label": ROLES.get(self.role, self.role),
            "form_scope": self.scope,
            "scope_label": None if self.is_admin else FORM_SCOPES[self.scope],
            "org_wide": self.org_wide,
            "club_manage": self.club_manager, "club_edit": self.club_editor,
            "has_signature": bool(self.signature),
            "club_id": self.club_id,
            "club_name": self.club.name if self.club else None,
            "permissions": self.permission_list,
            "is_active": self.is_active,
            "must_change_password": bool(self.must_change_password),
            "locked": self.is_locked(),
            "last_login": self.last_login.isoformat() if self.last_login else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
