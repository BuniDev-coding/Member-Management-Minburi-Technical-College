"""ระบบรับสมัครสมาชิกออนไลน์ (หน้าบ้านนักเรียน + การพิจารณาในหลังบ้าน)

- AppSetting      ตั้งค่าการรับสมัคร (แถวเดียว id = 1)
- Club            ชมรมวิชาชีพ (ใช้กับแบบ อวท.06)
- Student         บัญชีนักเรียน นักศึกษา (แยกจากบัญชีเจ้าหน้าที่ในตาราง users)
- Application     ใบสมัคร แบบ อวท.10 / อวท.06 — เก็บข้อมูลผู้สมัครเป็นสำเนา ณ วันยื่น
- ApplicationLog  ประวัติการดำเนินการของใบสมัคร
- Notification    การแจ้งเตือนนักเรียน
- News            ประกาศข่าวสาร
- ActivityLog     บันทึกการใช้งานระบบ
"""
import json
from datetime import date, datetime

from . import db, BaseModel
from .lookup import _d
from .user import LoginGuardMixin

FORM_TYPES = {"10": "อวท.๑๐", "06": "อวท.๐๖"}
FORM_NAMES = {"10": "สมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย",
              "06": "สมาชิกชมรมวิชาชีพ องค์การนักวิชาชีพในอนาคตแห่งประเทศไทย"}
APP_STATUSES = {"draft": "แบบร่าง", "submitted": "รอพิจารณา", "approved": "อนุมัติแล้ว", "rejected": "ไม่อนุมัติ"}
# ระดับสมาชิกในส่วน "บันทึกของเจ้าหน้าที่" แบบ อวท.10
MEMBER_LEVELS = {"school": "สามัญ ระดับสถานศึกษา", "province": "สามัญ ระดับจังหวัด", "region": "สามัญ ระดับภาค",
                 "nation": "สามัญ ระดับชาติ", "extra": "วิสามัญ"}
NEWS_TYPES = {"info": "ประชาสัมพันธ์", "important": "สำคัญ", "event": "กิจกรรม"}

# ข้อมูลผู้สมัครที่คัดลอกจากโปรไฟล์ลงใบสมัคร: key → ความยาวสูงสุด
PROFILE_FIELDS = {
    "prefix": 20, "first_name": 100, "last_name": 100, "student_code": 13, "phone": 10,
    "major_name": 100, "field_name": 100, "level": 30, "college_name": 150,
    "house_no": 30, "soi": 100, "road": 100, "sub_district": 100, "district": 100, "province": 100,
    "postcode": 5, "father_name": 150, "mother_name": 150,
}


def _dt(v):
    return v.isoformat() if v else None


class AppSetting(BaseModel):
    __tablename__ = "app_settings"

    id = db.Column(db.Integer, primary_key=True, default=1)
    college_name = db.Column(db.String(150), nullable=False, default="วิทยาลัยเทคนิคมีนบุรี")
    open_form10 = db.Column(db.Boolean, nullable=False, default=True)
    open_form06 = db.Column(db.Boolean, nullable=False, default=True)
    deadline = db.Column(db.Date)
    registrar_name = db.Column(db.String(150))
    registrar_position = db.Column(db.String(150), default="นายทะเบียนองค์การ")
    registrar_signature = db.Column(db.Text)        # data URL (PNG)
    contact_phone = db.Column(db.String(50))
    app_seq_10 = db.Column(db.Integer, nullable=False, default=0)
    app_seq_06 = db.Column(db.Integer, nullable=False, default=0)
    reg_seq_06 = db.Column(db.Integer, nullable=False, default=0)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    @classmethod
    def get(cls):
        s = db.session.get(cls, 1)
        if not s:
            s = cls(id=1)
            db.session.add(s)
            db.session.commit()
        return s

    def is_open(self, form_type):
        if not getattr(self, f"open_form{form_type}", False):
            return False
        return not (self.deadline and date.today() > self.deadline)

    def to_dict(self, private=True):
        d = {
            "college_name": self.college_name,
            "open10": self.is_open("10"), "open06": self.is_open("06"),
            "open_form10": self.open_form10, "open_form06": self.open_form06,
            "deadline": _d(self.deadline),
            "registrar_name": self.registrar_name, "registrar_position": self.registrar_position,
            "contact_phone": self.contact_phone,
        }
        if private:
            d.update({"registrar_signature": self.registrar_signature, "app_seq_10": self.app_seq_10,
                      "app_seq_06": self.app_seq_06, "reg_seq_06": self.reg_seq_06})
        return d


class Club(BaseModel):
    __tablename__ = "clubs"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(150), unique=True, nullable=False)
    department_id = db.Column(db.Integer, db.ForeignKey("departments.id", ondelete="SET NULL"))
    advisor_name = db.Column(db.String(150))
    president_name = db.Column(db.String(150))
    advisor_signature = db.Column(db.Text)     # data URL (PNG) ลายมือชื่อครูที่ปรึกษาชมรม
    president_signature = db.Column(db.Text)   # data URL (PNG) ลายมือชื่อประธานชมรม
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.now)

    department = db.relationship("Department")

    def to_dict(self, signatures=False):
        """signatures=True เฉพาะหน้าแก้ไขชมรมของเจ้าหน้าที่ (ไม่ส่งรูปลายมือชื่อไปหน้าบ้าน)"""
        d = {"id": self.id, "name": self.name, "department_id": self.department_id,
             "department": self.department.name if self.department else None,
             "advisor_name": self.advisor_name, "president_name": self.president_name,
             "has_advisor_signature": bool(self.advisor_signature),
             "has_president_signature": bool(self.president_signature),
             "is_active": self.is_active}
        if signatures:
            d.update({"advisor_signature": self.advisor_signature, "president_signature": self.president_signature})
        return d


class Student(LoginGuardMixin, BaseModel):
    """บัญชีนักเรียน นักศึกษา — ข้อมูลโปรไฟล์ใช้เติมลงใบสมัครอัตโนมัติ"""
    __tablename__ = "students"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(30), unique=True, nullable=False)
    password_hash = db.Column(db.String(128), nullable=False)
    email = db.Column(db.String(150))
    avatar = db.Column(db.Text)                 # data URL (JPEG ย่อขนาดแล้ว)
    signature = db.Column(db.Text)              # ลายเซ็นประจำตัว data URL (PNG)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    must_change_password = db.Column(db.Boolean, nullable=False, default=False, server_default="0")
    token_version = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    failed_logins = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    locked_until = db.Column(db.DateTime)
    password_changed_at = db.Column(db.DateTime)
    pdpa_consent_at = db.Column(db.DateTime)
    last_login = db.Column(db.DateTime)
    # โปรไฟล์
    prefix = db.Column(db.String(20))
    first_name = db.Column(db.String(100), nullable=False)
    last_name = db.Column(db.String(100), nullable=False)
    student_code = db.Column(db.String(13), unique=True)
    # เลขประจำตัวประชาชน: เก็บเฉพาะ HMAC-SHA256 (utils.security.hash_national_id) ใช้ยืนยันตัวตนตอนลืมรหัสผ่านและกันสมัครซ้ำ
    national_id_hash = db.Column(db.String(64), unique=True)
    phone = db.Column(db.String(10))
    department_id = db.Column(db.Integer, db.ForeignKey("departments.id", ondelete="SET NULL"))
    field_name = db.Column(db.String(100))
    level = db.Column(db.String(30))
    college_name = db.Column(db.String(150))
    birth_date = db.Column(db.Date)
    house_no = db.Column(db.String(30))
    soi = db.Column(db.String(100))
    road = db.Column(db.String(100))
    sub_district = db.Column(db.String(100))
    district = db.Column(db.String(100))
    province = db.Column(db.String(100))
    postcode = db.Column(db.String(5))
    father_name = db.Column(db.String(150))
    mother_name = db.Column(db.String(150))
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.now)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    department = db.relationship("Department")

    REQUIRED = ("prefix", "first_name", "last_name", "student_code", "phone", "department_id", "field_name",
                "level", "college_name", "birth_date", "house_no", "sub_district", "district", "province",
                "postcode", "father_name", "mother_name")

    @property
    def full_name(self):
        return f"{self.prefix or ''}{self.first_name} {self.last_name}".strip()

    @property
    def major_name(self):
        return self.department.name if self.department else None

    def profile_pct(self):
        n = sum(1 for f in self.REQUIRED if getattr(self, f)) + (1 if self.signature else 0)
        return round(n / (len(self.REQUIRED) + 1) * 100)

    def identity_locked(self):
        """มีใบสมัครที่ยื่นแล้ว/อนุมัติแล้ว → ห้ามนักเรียนแก้รหัสนักศึกษาเอง (ผูกกับทะเบียนสมาชิกแล้ว)"""
        if not self.id:
            return False
        return db.session.query(Application.id).filter(Application.student_id == self.id,
                                                       Application.status.in_(("submitted", "approved"))).first() is not None

    def snapshot(self):
        """ข้อมูลสำหรับเติมลงใบสมัคร"""
        d = {k: getattr(self, k, None) for k in PROFILE_FIELDS}
        d["birth_date"] = _d(self.birth_date)
        return d

    def to_dict(self, with_images=True):
        d = {
            "id": self.id, "username": self.username, "email": self.email, "is_active": self.is_active,
            "full_name": self.full_name, "department_id": self.department_id, "major_name": self.major_name,
            "profile_pct": self.profile_pct(), "has_signature": bool(self.signature),
            "must_change_password": bool(self.must_change_password), "locked": self.is_locked(),
            "has_national_id": bool(self.national_id_hash),
            "identity_locked": self.identity_locked(),
            "last_login": _dt(self.last_login), "created_at": _dt(self.created_at),
        }
        for k in PROFILE_FIELDS:
            if k != "major_name":
                d[k] = getattr(self, k)
        d["birth_date"] = _d(self.birth_date)
        if with_images:
            d["avatar"] = self.avatar
            d["signature"] = self.signature
        return d


class Application(BaseModel):
    __tablename__ = "applications"

    id = db.Column(db.Integer, primary_key=True)
    form_type = db.Column(db.String(2), nullable=False, index=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    status = db.Column(db.String(20), nullable=False, default="draft", index=True)
    app_no = db.Column(db.String(20))           # เลขที่ใบสมัคร เช่น 2569/0001 (ออกเมื่อยืนยันครั้งแรก)
    # ข้อมูลผู้สมัคร (snapshot)
    prefix = db.Column(db.String(20))
    first_name = db.Column(db.String(100), nullable=False, default="")
    last_name = db.Column(db.String(100), nullable=False, default="")
    student_code = db.Column(db.String(13))
    phone = db.Column(db.String(10))
    major_name = db.Column(db.String(100), index=True)
    field_name = db.Column(db.String(100))
    level = db.Column(db.String(30))
    college_name = db.Column(db.String(150))
    birth_date = db.Column(db.Date)
    house_no = db.Column(db.String(30))
    soi = db.Column(db.String(100))
    road = db.Column(db.String(100))
    sub_district = db.Column(db.String(100))
    district = db.Column(db.String(100))
    province = db.Column(db.String(100))
    postcode = db.Column(db.String(5))
    father_name = db.Column(db.String(150))
    mother_name = db.Column(db.String(150))
    # เฉพาะ อวท.06
    club_id = db.Column(db.Integer, db.ForeignKey("clubs.id", ondelete="SET NULL"), index=True)
    club_name = db.Column(db.String(150))
    avt_member_no = db.Column(db.String(30))
    # ลายมือชื่อผู้สมัคร
    signature = db.Column(db.Text)
    # บันทึกของเจ้าหน้าที่ (JSON) — อวท.10: {levels:{school:{no,date}}, regName, signed}
    #                                อวท.06: {approve, reason, regNo, regDate, comment, comment2, president, advisor, regName, signed}
    officer = db.Column(db.Text)
    # ลายมือชื่อ ณ วันที่อนุมัติ (JSON) — {reg: {by, img}, president: {name, img}, advisor: {name, img}}
    # แยกจาก officer เพราะช่องค้นหาใบสมัครค้นใน officer
    signatures = db.Column(db.Text)
    leave_reason = db.Column(db.String(255))
    leave_date = db.Column(db.Date)
    # ผลการพิจารณา
    return_note = db.Column(db.Text)
    returned_at = db.Column(db.DateTime)
    reject_reason = db.Column(db.Text)
    admin_note = db.Column(db.Text)
    member_id = db.Column(db.Integer, db.ForeignKey("members.id", ondelete="SET NULL"))   # สมาชิกในทะเบียนที่สร้างเมื่ออนุมัติ
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.now)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.now)
    submitted_at = db.Column(db.DateTime)
    approved_at = db.Column(db.DateTime)
    approved_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))

    student = db.relationship("Student")
    club = db.relationship("Club")
    logs = db.relationship("ApplicationLog", cascade="all, delete-orphan", passive_deletes=True,
                           order_by="ApplicationLog.id")

    __table_args__ = (
        db.UniqueConstraint("form_type", "app_no", name="uq_app_no"),
        db.CheckConstraint("form_type IN ('10','06')", name="ck_app_form_type"),
        db.CheckConstraint("status IN ('draft','submitted','approved','rejected')", name="ck_app_status"),
    )

    # ---- บันทึกของเจ้าหน้าที่ ----
    @property
    def off(self):
        try:
            return json.loads(self.officer or "{}")
        except ValueError:
            return {}

    @off.setter
    def off(self, v):
        self.officer = json.dumps(v or {}, ensure_ascii=False)

    # ---- ลายมือชื่อเจ้าหน้าที่บนแบบฟอร์ม ----
    def form_signatures(self, settings=None, frozen=True):
        """{regSig, presSig, advSig} ที่แสดงบนแบบฟอร์ม — ใช้รูปที่เก็บไว้ตอนอนุมัติก่อน
        ถ้าไม่มี (ยังไม่อนุมัติ / เปลี่ยนชื่อผู้ลงนามภายหลัง) ใช้รูปปัจจุบันของบัญชีและชมรม"""
        off, out = self.off, {}
        saved = json.loads(self.signatures or "{}") if frozen else {}
        if off.get("signed"):
            reg = saved.get("reg")
            if reg and reg["by"] == off.get("regBy"):
                out["regSig"] = reg["img"]
            elif off.get("regBy"):
                from .user import User
                u = db.session.get(User, off["regBy"])
                out["regSig"] = u.signature if u else None
            elif settings is not None:   # ใบสมัครเดิมที่ไม่มี regBy ใช้ลายมือชื่อจากหน้าตั้งค่า
                out["regSig"] = settings.registrar_signature
        if self.form_type == "06":
            # ใส่เฉพาะเมื่อชื่อในใบสมัครตรงกับเจ้าของลายมือชื่อ
            same = lambda a, b: bool(a) and bool(b) and " ".join(str(a).split()) == " ".join(str(b).split())
            c = self.club
            for role, key in (("president", "presSig"), ("advisor", "advSig")):
                s = saved.get(role)
                if s and same(off.get(role), s["name"]):
                    out[key] = s["img"]
                elif c and getattr(c, role + "_signature") and same(off.get(role), getattr(c, role + "_name")):
                    out[key] = getattr(c, role + "_signature")
        return out

    def freeze_signatures(self, settings=None):
        """เก็บลายมือชื่อปัจจุบันไว้กับใบสมัคร — เปลี่ยนลายมือชื่อหรือลบบัญชีภายหลังไม่กระทบใบนี้"""
        off, now, saved = self.off, self.form_signatures(settings, frozen=False), {}
        if now.get("regSig"):
            saved["reg"] = {"by": off.get("regBy"), "img": now["regSig"]}
        for role, key in (("president", "presSig"), ("advisor", "advSig")):
            if now.get(key):
                saved[role] = {"name": off[role], "img": now[key]}
        self.signatures = json.dumps(saved, ensure_ascii=False)

    @property
    def full_name(self):
        return f"{self.prefix or ''}{self.first_name} {self.last_name}".strip()

    @property
    def code(self):
        return FORM_TYPES.get(self.form_type, self.form_type)

    def label(self):
        return f"{self.code} เลขที่ {self.app_no}" if self.app_no else f"{self.code} (แบบร่าง)"

    def reg_no(self):
        o = self.off
        if self.form_type == "06":
            return o.get("regNo") or ""
        levels = o.get("levels") or {}
        for k in ("nation", "region", "province", "school", "extra"):
            if (levels.get(k) or {}).get("no"):
                return levels[k]["no"]
        return ""

    def member_level(self):
        levels = self.off.get("levels") or {}
        for k in ("nation", "region", "province", "school", "extra"):
            if (levels.get(k) or {}).get("no"):
                return MEMBER_LEVELS[k]
        return None

    def add_log(self, text, actor=None):
        self.logs.append(ApplicationLog(text=text[:255], actor=(actor or "")[:150]))

    def data(self):
        d = {k: getattr(self, k) for k in PROFILE_FIELDS}
        d.update({"birth_date": _d(self.birth_date), "club_id": self.club_id, "club_name": self.club_name,
                  "avt_member_no": self.avt_member_no})
        return d

    def to_summary(self):
        return {
            "id": self.id, "form_type": self.form_type, "code": self.code, "status": self.status,
            "status_label": APP_STATUSES.get(self.status, self.status), "returned": bool(self.return_note) and self.status == "draft",
            "app_no": self.app_no, "label": self.label(), "full_name": self.full_name,
            "student_code": self.student_code, "major_name": self.major_name, "level": self.level,
            "club_name": self.club_name, "reg_no": self.reg_no(), "member_level": self.member_level(),
            "left": bool(self.leave_reason), "leave_reason": self.leave_reason,
            "student_id": self.student_id, "username": self.student.username if self.student else None,
            "member_id": self.member_id,
            "created_at": _dt(self.created_at), "updated_at": _dt(self.updated_at),
            "submitted_at": _dt(self.submitted_at), "approved_at": _dt(self.approved_at),
        }

    def to_dict(self, settings=None, staff=False):
        d = self.to_summary()
        off = self.off
        off.update(self.form_signatures(settings))
        off["leaveReason"] = self.leave_reason
        off["leaveDate"] = _d(self.leave_date)
        d.update({
            "data": self.data(), "signature": self.signature, "off": off,
            "return_note": self.return_note, "returned_at": _dt(self.returned_at),
            "reject_reason": self.reject_reason,
            "logs": [lg.to_dict() for lg in self.logs],
        })
        if staff:
            d["admin_note"] = self.admin_note
        return d


class ApplicationLog(BaseModel):
    __tablename__ = "application_logs"

    id = db.Column(db.Integer, primary_key=True)
    application_id = db.Column(db.Integer, db.ForeignKey("applications.id", ondelete="CASCADE"), nullable=False,
                               index=True)
    actor = db.Column(db.String(150))
    text = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.now)

    def to_dict(self):
        return {"at": _dt(self.created_at), "t": self.text, "by": self.actor}


class Notification(BaseModel):
    __tablename__ = "notifications"

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    application_id = db.Column(db.Integer, db.ForeignKey("applications.id", ondelete="CASCADE"))
    message = db.Column(db.String(500), nullable=False)
    is_read = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.now)

    def to_dict(self):
        return {"id": self.id, "text": self.message, "aid": self.application_id, "read": self.is_read,
                "at": _dt(self.created_at)}


class News(BaseModel):
    __tablename__ = "news"

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(255), nullable=False)
    body = db.Column(db.Text, nullable=False)
    news_type = db.Column(db.String(20), nullable=False, default="info")
    is_pinned = db.Column(db.Boolean, nullable=False, default=False)
    is_visible = db.Column(db.Boolean, nullable=False, default=True)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.now)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.now, onupdate=datetime.now)

    def to_dict(self):
        return {"id": self.id, "title": self.title, "body": self.body, "type": self.news_type,
                "type_label": NEWS_TYPES.get(self.news_type, self.news_type), "pin": self.is_pinned,
                "show": self.is_visible, "at": _dt(self.created_at)}


class ActivityLog(BaseModel):
    __tablename__ = "activity_logs"

    id = db.Column(db.Integer, primary_key=True)
    actor = db.Column(db.String(150))
    action = db.Column(db.String(255), nullable=False)
    ip_address = db.Column(db.String(45))
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.now, index=True)

    def to_dict(self):
        return {"at": _dt(self.created_at), "by": self.actor, "t": self.action}
