"""ข้อมูลพื้นฐานที่ระบบต้องมีเสมอ (เรียกอัตโนมัติตอนเริ่มระบบ)"""
import json
import os
import re
from datetime import date

from flask import current_app
from sqlalchemy import inspect, text

from models import (db, Position, AcademicYear, User, Member, Province, District, Subdistrict, ROLE_PERMISSIONS,
                    FormOption, OPTION_CATEGORIES, AppSetting, Application, Club, Department, News, Student)

ADDRESS_DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "thai_address.json")

# คอลัมน์ที่เพิ่มภายหลัง — ฐานข้อมูลเดิมจะถูกเพิ่มคอลัมน์ให้อัตโนมัติ (create_all ไม่เพิ่มคอลัมน์ในตารางที่มีอยู่แล้ว)
MEMBER_NEW_COLUMNS = {
    "house_no": "VARCHAR(50)", "moo": "VARCHAR(10)", "village": "VARCHAR(120)", "soi": "VARCHAR(100)",
    "road": "VARCHAR(100)", "province_id": "INTEGER", "district_id": "INTEGER", "subdistrict_id": "INTEGER",
    "postal_code": "VARCHAR(5)",
    "father_name": "VARCHAR(150)", "mother_name": "VARCHAR(150)", "member_type": "VARCHAR(30)",
    "registration_no": "VARCHAR(30)", "registrar_name": "VARCHAR(150)", "registered_date": "DATE",
    "leave_reason": "VARCHAR(255)", "left_date": "DATE",
}

DEFAULT_POSITIONS = [
    # name, level, is_executive, is_committee, color
    ("ประธาน", 1, True, True, "#991B1B"),
    ("รองประธาน", 2, True, True, "#D4A017"),
    ("กรรมการ", 3, False, True, "#0F8A78"),
    ("สมาชิกทั่วไป", 9, False, False, "#7A6E6E"),
]


# ตำแหน่งคณะกรรมการดำเนินงานตามแบบ อวท.09 (เพิ่มให้ฐานข้อมูลเดิมครั้งเดียว)
COMMITTEE_POSITIONS = [
    # name, level, color — ลำดับตามแบบ อวท.09: ประธาน รองประธาน กรรมการ เหรัญญิก ปฏิคม นายทะเบียน ประชาสัมพันธ์ เลขานุการ
    ("เหรัญญิก", 4, "#B5761F"),
    ("ปฏิคม", 5, "#1F8FB5"),
    ("นายทะเบียน", 6, "#4A6B1F"),
    ("ประชาสัมพันธ์", 7, "#B51F7A"),
    ("เลขานุการ", 8, "#6A3FB5"),
]
# ลำดับที่ระบบเคยตั้งไว้ในรุ่นก่อน (ใช้ตรวจว่าผู้ใช้ยังไม่ได้ปรับเอง ก่อนเรียงใหม่ตามแบบฟอร์ม)
_OLD_LEVELS = {"เลขานุการ": 3, "เหรัญญิก": 4, "ปฏิคม": 5, "นายทะเบียน": 6, "ประชาสัมพันธ์": 7, "กรรมการ": 8}


def ensure_committee_positions():
    """เพิ่มตำแหน่งตาม อวท.09 ถ้ายังไม่มีเลยสักตำแหน่ง (ถ้าผู้ใช้ลบเองภายหลังจะไม่เพิ่มกลับ)
    และเรียงลำดับใหม่ตามแบบฟอร์ม ถ้ายังเป็นลำดับเดิมของระบบรุ่นก่อน"""
    names = [n for n, _, _ in COMMITTEE_POSITIONS]
    existing = {p.name: p for p in Position.query.filter(Position.name.in_(names + ["กรรมการ"]))}
    if not any(n in existing for n in names):
        committee = existing.get("กรรมการ")
        if committee and committee.level in (3, 8):
            committee.level = 3
        for name, level, color in COMMITTEE_POSITIONS:
            db.session.add(Position(name=name, level=level, is_executive=False, is_committee=True, color=color))
        db.session.commit()
        return True
    if all(n in existing and existing[n].level == lv for n, lv in _OLD_LEVELS.items()):
        existing["กรรมการ"].level = 3
        for name, level, _ in COMMITTEE_POSITIONS:
            existing[name].level = level
        db.session.commit()
        return True
    return False


def migrate_member_types():
    """ระดับสมาชิกรุ่นก่อน → ระดับตามแบบ อวท.10"""
    mapping = {"สามัญ": "สามัญ ระดับสถานศึกษา", "กิตติมศักดิ์": None}
    changed = 0
    for old, new in mapping.items():
        changed += Member.query.filter(Member.member_type == old).update({Member.member_type: new})
    if changed:
        db.session.commit()


def migrate_elections_table():
    """ตาราง elections รุ่นก่อน (ผู้รับรอง/ผู้อนุมัติ) → ผู้ลงนาม 5 คนตามแบบ อวท.08
    ถ้ายังไม่มีข้อมูล: สร้างตารางใหม่ / ถ้ามีข้อมูลแล้ว: เพิ่มคอลัมน์ใหม่ (คอลัมน์เดิมเก็บไว้ไม่ลบ)"""
    insp = inspect(db.engine)
    if "elections" not in insp.get_table_names():
        return
    cols = {c["name"] for c in insp.get_columns("elections")}
    if "director_name" in cols:
        return
    with db.engine.begin() as conn:
        count = conn.execute(text("SELECT COUNT(*) FROM elections")).scalar()
        if not count:
            conn.execute(text("DROP TABLE IF EXISTS election_candidates"))
            conn.execute(text("DROP TABLE elections"))
        else:
            for name, typ in (("report_date", "DATE"), ("reporter_name", "VARCHAR(150)"), ("advisor_name", "VARCHAR(150)"),
                              ("activity_head_name", "VARCHAR(150)"), ("deputy_name", "VARCHAR(150)"),
                              ("director_name", "VARCHAR(150)")):
                conn.execute(text(f"ALTER TABLE elections ADD COLUMN {name} {typ}"))
            conn.execute(text("UPDATE elections SET advisor_name = certifier_name, director_name = approver_name"))
    db.create_all()


def current_thai_academic_year(today=None):
    """ปีการศึกษาไทยเริ่ม พ.ค. — ก่อน พ.ค. ยังนับเป็นปีการศึกษาก่อนหน้า"""
    today = today or date.today()
    return today.year + 543 - (1 if today.month < 5 else 0)


def migrate_columns():
    cols = {c["name"] for c in inspect(db.engine).get_columns("members")}
    missing = {k: v for k, v in MEMBER_NEW_COLUMNS.items() if k not in cols}
    if not missing:
        return
    with db.engine.begin() as conn:
        for name, typ in missing.items():
            conn.execute(text(f"ALTER TABLE members ADD COLUMN {name} {typ}"))


def _add_missing_columns(model):
    """เพิ่มคอลัมน์ที่โมเดลมีแต่ตารางในฐานข้อมูลเดิมยังไม่มี (ใช้ชนิดและค่าเริ่มต้นจากโมเดล)"""
    table = model.__table__
    have = {c["name"] for c in inspect(db.engine).get_columns(table.name)}
    dialect = db.engine.dialect
    missing = [c for c in table.columns if c.name not in have]
    if not missing:
        return
    with db.engine.begin() as conn:
        for col in missing:
            typ = col.type.compile(dialect=dialect)
            ddl = f"ALTER TABLE {table.name} ADD COLUMN {col.name} {typ}"
            default = col.default.arg if col.default is not None and not callable(col.default.arg) else None
            if default is None and col.server_default is not None:
                default = col.server_default.arg
            if isinstance(default, bool):
                default = (1 if default else 0) if dialect.name == "sqlite" else ("TRUE" if default else "FALSE")
            if default is not None:
                ddl += f" DEFAULT '{default}'" if isinstance(default, str) else f" DEFAULT {default}"
                if not col.nullable:
                    ddl += " NOT NULL"
            conn.execute(text(ddl))


def _drop_users_role_check():
    """รุ่นก่อนมี CHECK (role IN ('superadmin','admin','staff')) ทำให้เพิ่มบทบาทนายทะเบียนไม่ได้ → เอาออก
    SQLite แก้ constraint ไม่ได้ จึงสร้างตารางใหม่แล้วคัดลอกข้อมูล (สำรองไฟล์ฐานข้อมูลไว้ก่อนเสมอ)"""
    engine = db.engine
    if engine.dialect.name != "sqlite":
        stmt = {"postgresql": "ALTER TABLE users DROP CONSTRAINT IF EXISTS ck_users_role",
                "mysql": "ALTER TABLE users DROP CHECK ck_users_role"}.get(engine.dialect.name)
        if stmt:
            try:
                with engine.begin() as conn:
                    conn.execute(text(stmt))
            except Exception:   # noqa: BLE001 — ไม่มี constraint นี้อยู่แล้ว
                pass
        return
    with engine.connect() as conn:
        sql = conn.execute(text("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'")).scalar() or ""
    if "ck_users_role" not in sql and "role IN (" not in sql:   # มีชื่อ (สร้างจากโมเดล) หรือไม่มีชื่อ (schema.sql)
        return
    path = current_app.config.get("SQLITE_PATH")
    if path and os.path.exists(path):
        import shutil
        from datetime import datetime
        folder = current_app.config["BACKUP_FOLDER"]
        os.makedirs(folder, exist_ok=True)
        shutil.copy2(path, os.path.join(folder, f"before-migrate-users-{datetime.now():%Y%m%d-%H%M%S}.db"))
    from sqlalchemy.schema import CreateTable
    create_sql = str(CreateTable(User.__table__).compile(engine)).replace("CREATE TABLE users", "CREATE TABLE users_new", 1)
    new_cols = [c.name for c in User.__table__.columns]
    raw = engine.raw_connection()
    try:
        cur = raw.cursor()
        old_cols = [r[1] for r in cur.execute("PRAGMA table_info(users)").fetchall()]
        common = ", ".join(c for c in new_cols if c in old_cols)
        cur.execute("PRAGMA foreign_keys = OFF")
        cur.execute("BEGIN")
        cur.execute(create_sql)
        cur.execute(f"INSERT INTO users_new ({common}) SELECT {common} FROM users")
        cur.execute("DROP TABLE users")
        cur.execute("ALTER TABLE users_new RENAME TO users")
        raw.commit()
    except Exception:
        raw.rollback()
        raise
    finally:
        raw.cursor().execute("PRAGMA foreign_keys = ON")   # connection กลับเข้า pool ต้องเปิด FK ไว้เสมอ
        raw.close()


def migrate_signatures():
    """ใบสมัครที่อนุมัติก่อนมีคอลัมน์ signatures → เก็บลายมือชื่อปัจจุบันไว้กับใบสมัคร (ครั้งเดียวต่อใบ)"""
    rows = Application.query.filter(Application.status == "approved", Application.signatures.is_(None)).all()
    if not rows:
        return
    settings = AppSetting.get()
    for a in rows:
        a.freeze_signatures(settings)
    db.session.commit()


def migrate_accounts():
    """บัญชีเจ้าหน้าที่ / นักเรียน: บทบาทนายทะเบียน การล็อกบัญชี และการยกเลิก token เดิม"""
    _drop_users_role_check()
    _add_missing_columns(User)
    _add_missing_columns(Student)
    _add_missing_columns(Application)   # ลายมือชื่อ ณ วันที่อนุมัติ
    _add_missing_columns(Club)   # ลายมือชื่อประธานชมรม / ครูที่ปรึกษา
    # บทบาทเดิม 5 แบบ → 2 แบบ (ADMIN / นายทะเบียน)
    #   club_registrar → นายทะเบียน อวท.06 (คงชมรมเดิม) · admin / org_registrar / staff → นายทะเบียน อวท.10 + อวท.06
    with db.engine.begin() as conn:
        conn.execute(text("UPDATE users SET form_scope = '06' WHERE role = 'club_registrar'"))
        conn.execute(text("UPDATE users SET role = 'registrar' WHERE role NOT IN ('superadmin', 'registrar')"))
    # ADD COLUMN ใส่ UNIQUE ไม่ได้ → สร้าง unique index แยก (NULL ซ้ำกันได้ = นักเรียนที่ยังไม่บันทึกเลขบัตร)
    insp = inspect(db.engine)
    has_unique = any(c.get("column_names") == ["national_id_hash"] for c in insp.get_unique_constraints("students")) or \
        any(i.get("unique") and i.get("column_names") == ["national_id_hash"] for i in insp.get_indexes("students"))
    if not has_unique:
        with db.engine.begin() as conn:
            conn.execute(text("CREATE UNIQUE INDEX uq_students_national_id_hash ON students (national_id_hash)"))


def load_address_data():
    """นำเข้าข้อมูลจังหวัด/อำเภอ/ตำบล/รหัสไปรษณีย์ทั้งประเทศ (ครั้งแรกเท่านั้น)"""
    if db.session.query(Subdistrict.id).first():
        return False
    if not os.path.exists(ADDRESS_DATA):
        current_app.logger.warning("ไม่พบไฟล์ข้อมูลที่อยู่ %s — ช่องจังหวัด/อำเภอ/ตำบลจะว่าง", ADDRESS_DATA)
        return False
    with open(ADDRESS_DATA, encoding="utf-8") as f:
        data = json.load(f)
    db.session.query(Subdistrict).delete()
    db.session.query(District).delete()
    db.session.query(Province).delete()
    for model, key in ((Province, "provinces"), (District, "districts"), (Subdistrict, "subdistricts")):
        cols = data["columns"][key]
        db.session.execute(model.__table__.insert(), [dict(zip(cols, r)) for r in data[key]])
    db.session.commit()
    return True


# ---- แปลงที่อยู่แบบข้อความเดิม → ช่องย่อย ---------------------------------------
_PREFIX_RE = r"(?:ตำบล|ต\.|แขวง|อำเภอ|อ\.|เขต|จังหวัด|จ\.)\s*"


def _find(text_, names, prefixes):
    """หาชื่อที่ยาวที่สุดที่ปรากฏในข้อความ (ให้ความสำคัญกับชื่อที่มีคำนำหน้า เช่น 'แขวงมีนบุรี')"""
    best = None
    for obj, name in names:
        for pre in prefixes:
            if pre + name in text_ and (best is None or len(name) > len(best[1])):
                best = (obj, name)
                break
    return best[0] if best else None


def parse_legacy_address(addr):
    """แยก '12/3 หมู่ 4 ซอยสุขใจ ถนนสีหบุรานุกิจ แขวงมีนบุรี เขตมีนบุรี กรุงเทพมหานคร 10510' เป็นช่องย่อย"""
    t = " ".join((addr or "").split())
    t = re.sub(r"(?:กทม\.?|กรุงเทพฯ|กรุงเทพ(?!มหานคร))", "กรุงเทพมหานคร", t)
    out = {}
    m = re.search(r"(?<!\d)(\d{5})\s*$", t) or re.search(r"(?<!\d)(\d{5})(?!\d)", t)
    if m:
        out["postal_code"] = m.group(1)
    provinces = Province.query.all()
    if out.get("postal_code"):   # มีรหัสไปรษณีย์ → จำกัดจังหวัดที่เป็นไปได้
        ids = {s_.district.province_id for s_ in Subdistrict.query.filter_by(postal_code=out["postal_code"])}
        provinces = [p for p in provinces if p.id in ids] or provinces
    names = [(p, p.name_th) for p in provinces]
    pv = (_find(t, names, ["จังหวัด", "จ."]) or _find(t, names, [""])
          or (provinces[0] if out.get("postal_code") and len(provinces) == 1 else None))
    ds = sd = None
    if pv:
        names = [(d, d.name_th) for d in District.query.filter_by(province_id=pv.id)]
        ds = _find(t, names, ["อำเภอ", "อ.", "เขต"]) or _find(t, names, [""])
    if ds:
        names = [(x, x.name_th) for x in Subdistrict.query.filter_by(district_id=ds.id)]
        sd = _find(t, names, ["ตำบล", "ต.", "แขวง"]) or _find(t, names, [""])
    if not (pv or ds or sd):
        return None
    out.update(province=pv, district=ds, subdistrict=sd)
    if sd and not out.get("postal_code"):
        out["postal_code"] = sd.postal_code

    # ตัดส่วนจังหวัด/อำเภอ/ตำบล/รหัสไปรษณีย์ออก เหลือรายละเอียดบ้านเลขที่ ถนน ซอย
    rest = t
    for obj in (sd, ds, pv):
        if obj:
            new = re.sub(_PREFIX_RE + re.escape(obj.name_th), " ", rest, count=1)
            rest = new if new != rest else rest.replace(obj.name_th, " ", 1)
    if out.get("postal_code"):
        rest = rest.replace(out["postal_code"], " ")
    rest = re.sub(_PREFIX_RE + r"(?=\s|$)", " ", rest)
    stop = r"(?=\s+(?:ถนน|ถ\.|ซอย|ซ\.|หมู่ที่|หมู่|ม\.)|$)"
    for key, pat in (("moo", r"(?:หมู่ที่|หมู่|ม\.)\s*(\d+)"), ("road", r"(?:ถนน|ถ\.)\s*(.+?)" + stop),
                     ("soi", r"(?:ซอย|ซ\.)\s*(.+?)" + stop)):
        m = re.search(pat, rest)
        if m:
            out[key] = m.group(1).strip()
            rest = rest[:m.start()] + " " + rest[m.end():]
    rest = " ".join(rest.split())
    m = re.match(r"^(?:(?:บ้าน)?เลขที่\s*)?(\d+(?:/\d+)*)\s*", rest)
    if m:
        out["house_no"] = m.group(1)
        rest = rest[m.end():].strip()
    if rest:
        out["village"] = rest[:120]
    return out


def migrate_legacy_addresses():
    # แปลงเฉพาะที่อยู่แบบข้อความเดิมจริง ๆ = ทุกช่องย่อยยังว่าง (ไม่ทับข้อมูลที่ผู้ใช้กรอกเองบางช่อง)
    structured = (Member.house_no, Member.moo, Member.village, Member.soi, Member.road, Member.province_id,
                  Member.district_id, Member.subdistrict_id, Member.postal_code)
    q = Member.query.filter(Member.address.isnot(None), Member.address != "",
                            *[c.is_(None) for c in structured])
    changed = 0
    for m in q:
        r = parse_legacy_address(m.address)
        if not r:
            # แปลงไม่ได้ → เก็บข้อความเดิมไว้ในช่อง "หมู่บ้าน / อาคาร" ไม่ให้หายเมื่อแก้ไขแล้วบันทึก
            r = {"village": " ".join(m.address.split())[:120], "province": None, "district": None,
                 "subdistrict": None}
        for k in ("house_no", "moo", "village", "soi", "road", "postal_code"):
            setattr(m, k, r.get(k))
        m.province, m.district, m.subdistrict = r["province"], r["district"], r["subdistrict"]
        m.address = m.compose_address()
        changed += 1
    if changed:
        db.session.commit()
    return changed


def ensure_form_options():
    """ตัวเลือกดรอปดาวน์ตั้งต้นของแบบฟอร์มสมัคร (ครั้งแรกเท่านั้น — ถ้าผู้ใช้ลบเองภายหลังจะไม่เพิ่มกลับ)"""
    if db.session.query(FormOption.id).first():
        return
    for cat, (_label, _col, _max, defaults) in OPTION_CATEGORIES.items():
        for i, name in enumerate(defaults, 1):
            db.session.add(FormOption(category=cat, name=name, sort_order=i))
    db.session.commit()


def ensure_application_defaults():
    """ระบบรับสมัครออนไลน์: ตั้งค่าเริ่มต้น ชมรมวิชาชีพตามแผนกวิชา ประกาศแรก และสิทธิ์ "applications"
    (ทำครั้งแรกครั้งเดียว — ตอนที่ยังไม่มีแถวตั้งค่า)"""
    if db.session.get(AppSetting, 1):
        return
    s = AppSetting(id=1, registrar_position="นายทะเบียนองค์การ")
    reg = (Member.query.join(Member.positions).join(Position)
           .filter(Position.name == "นายทะเบียน").order_by(Member.id.desc()).first())
    s.registrar_name = reg.full_name if reg else None
    db.session.add(s)
    if not Club.query.first():
        for d in Department.query.order_by(Department.name):
            db.session.add(Club(name=f"ชมรมวิชาชีพ{d.name}", department_id=d.id))
    if not News.query.first():
        y = AcademicYear.current()
        db.session.add(News(title=f"เปิดรับสมัครสมาชิก อวท. ประจำปีการศึกษา {y.year if y else ''}".strip(),
                            body="นักเรียน นักศึกษาทุกระดับชั้นสมัครสมาชิกองค์การฯ ได้ทางระบบออนไลน์ "
                                 "กรอกแบบ อวท.๑๐ ลงลายมือชื่อ และพิมพ์เอกสารยื่นต่อนายทะเบียนองค์การ",
                            news_type="important", is_pinned=True))
    # ผู้ใช้เดิมที่จัดการสมาชิกได้ → ได้สิทธิ์พิจารณาใบสมัครด้วย
    for u in User.query.filter(User.role != "superadmin"):
        perms = u.permission_list
        if "members.edit" in perms and "applications" not in perms:
            u.set_permissions(perms + ["applications"])
    db.session.commit()


def ensure_defaults():
    migrate_columns()
    migrate_accounts()
    migrate_elections_table()
    migrate_member_types()
    ensure_form_options()
    load_address_data()
    migrate_legacy_addresses()
    changed = False
    if Position.query.count() == 0:
        for name, level, exe, com, color in DEFAULT_POSITIONS:
            db.session.add(Position(name=name, level=level, is_executive=exe, is_committee=com, color=color))
        changed = True
    if AcademicYear.query.count() == 0:
        y = current_thai_academic_year()
        db.session.add(AcademicYear(year=y, name=f"ปีการศึกษา {y}", is_current=True,
                                    start_date=date(y - 543, 5, 16), end_date=date(y - 542, 3, 31)))
        changed = True
    if User.query.count() == 0:
        u = User(username="admin", full_name="ผู้ดูแลระบบ", role="superadmin")
        u.set_password("admin1234", must_change=True)   # บังคับเปลี่ยนรหัสผ่านเริ่มต้นตอนเข้าสู่ระบบครั้งแรก
        u.set_permissions(ROLE_PERMISSIONS["superadmin"])
        db.session.add(u)
        changed = True
    if changed:
        db.session.commit()
    ensure_committee_positions()
    ensure_application_defaults()
    migrate_signatures()
