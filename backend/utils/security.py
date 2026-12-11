"""นโยบายรหัสผ่าน การรีเซ็ตรหัสผ่าน และการส่งอีเมล (ใช้ร่วมกันระหว่างบัญชีเจ้าหน้าที่และนักเรียน)"""
import hashlib
import re
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

import jwt
from flask import current_app

PASSWORD_MIN = 8
PASSWORD_MAX = 72          # bcrypt ใช้ได้สูงสุด 72 ไบต์
RESET_MINUTES = 30

# รหัสผ่านที่เดาง่ายเกินไป (ตรวจแบบไม่สนตัวพิมพ์)
_COMMON = {"password", "password1", "12345678", "123456789", "1234567890", "qwerty123", "11111111", "00000000",
           "admin1234", "abc12345", "abcd1234", "iloveyou", "password123", "a1234567", "aa123456"}


def password_problem(pw, username=None):
    """คืนข้อความปัญหาของรหัสผ่าน หรือ None ถ้าใช้ได้
    เงื่อนไข: 8–72 ตัวอักษร มีทั้งตัวอักษรภาษาอังกฤษและตัวเลข ไม่ซ้ำชื่อผู้ใช้ ไม่ใช่รหัสที่เดาง่าย"""
    pw = pw or ""
    if len(pw) < PASSWORD_MIN:
        return f"รหัสผ่านต้องมีอย่างน้อย {PASSWORD_MIN} ตัวอักษร"
    if len(pw.encode("utf-8")) > PASSWORD_MAX:
        return f"รหัสผ่านยาวเกินไป (ไม่เกิน {PASSWORD_MAX} ตัวอักษร)"
    if pw != pw.strip():
        return "รหัสผ่านต้องไม่ขึ้นต้นหรือลงท้ายด้วยช่องว่าง"
    if not re.search(r"[A-Za-z]", pw) or not re.search(r"\d", pw):
        return "รหัสผ่านต้องมีทั้งตัวอักษรภาษาอังกฤษและตัวเลข"
    if username and pw.lower() == username.lower():
        return "รหัสผ่านต้องไม่เหมือนชื่อผู้ใช้"
    if pw.lower() in _COMMON:
        return "รหัสผ่านนี้เดาง่ายเกินไป กรุณาตั้งใหม่"
    return None


def temp_password(length=10):
    """รหัสผ่านชั่วคราวที่อ่านง่าย (ไม่มี 0/O, 1/l/I) และผ่านนโยบายรหัสผ่านเสมอ"""
    letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"
    digits = "23456789"
    chars = [secrets.choice(letters), secrets.choice(digits)]
    chars += [secrets.choice(letters + digits) for _ in range(length - 2)]
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


# ---------------------------------------------------------------------
# ลิงก์รีเซ็ตรหัสผ่าน — token ใช้ได้ครั้งเดียว: ผูกกับ hash รหัสผ่านปัจจุบัน
# เมื่อเปลี่ยนรหัสผ่านแล้ว token เดิมจะใช้ไม่ได้อีกทันที
# ---------------------------------------------------------------------
def _pw_fingerprint(account):
    return hashlib.sha256((account.password_hash or "").encode("utf-8")).hexdigest()[:16]


def create_reset_token(account, kind):
    now = datetime.now(timezone.utc)
    payload = {"sub": str(account.id), "typ": "reset", "acc": kind, "fp": _pw_fingerprint(account),
               "iat": now, "exp": now + timedelta(minutes=RESET_MINUTES), "jti": secrets.token_hex(8)}
    return jwt.encode(payload, current_app.config["SECRET_KEY"], algorithm=current_app.config["JWT_ALGORITHM"])


def read_reset_token(token):
    """คืน (kind, account_id, fingerprint) หรือ raise ValueError พร้อมข้อความภาษาไทย"""
    try:
        p = jwt.decode(token or "", current_app.config["SECRET_KEY"],
                       algorithms=[current_app.config["JWT_ALGORITHM"]])
    except jwt.ExpiredSignatureError:
        raise ValueError("ลิงก์รีเซ็ตรหัสผ่านหมดอายุแล้ว กรุณาขอลิงก์ใหม่")
    except jwt.InvalidTokenError:
        raise ValueError("ลิงก์รีเซ็ตรหัสผ่านไม่ถูกต้อง")
    if p.get("typ") != "reset" or p.get("acc") not in ("staff", "student"):
        raise ValueError("ลิงก์รีเซ็ตรหัสผ่านไม่ถูกต้อง")
    return p["acc"], int(p["sub"]), p.get("fp")


def reset_token_matches(account, fingerprint):
    return bool(account) and secrets.compare_digest(_pw_fingerprint(account), fingerprint or "")


# ---------------------------------------------------------------------
# อีเมล
# ---------------------------------------------------------------------
def mail_enabled():
    c = current_app.config
    return bool(c.get("SMTP_HOST") and c.get("MAIL_FROM"))


def send_mail(to, subject, body):
    """ส่งอีเมลแบบข้อความ คืน True ถ้าสำเร็จ (ไม่ raise เพื่อไม่ให้ผู้ใช้เห็นรายละเอียดเซิร์ฟเวอร์)"""
    c = current_app.config
    if not mail_enabled() or not to:
        return False
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject, c["MAIL_FROM"], to
    msg.set_content(body)
    try:
        if c.get("SMTP_SSL"):
            server = smtplib.SMTP_SSL(c["SMTP_HOST"], c["SMTP_PORT"], timeout=15)
        else:
            server = smtplib.SMTP(c["SMTP_HOST"], c["SMTP_PORT"], timeout=15)
            if c.get("SMTP_TLS"):
                server.starttls()
        with server:
            if c.get("SMTP_USER"):
                server.login(c["SMTP_USER"], c.get("SMTP_PASSWORD") or "")
            server.send_message(msg)
        return True
    except (OSError, smtplib.SMTPException) as e:
        current_app.logger.error("ส่งอีเมลไม่สำเร็จ: %s", e)
        return False


def public_url(request, path):
    """URL เต็มสำหรับใส่ในอีเมล — ใช้ PUBLIC_BASE_URL ถ้าตั้งไว้ (กรณีอยู่หลัง reverse proxy)"""
    base = (current_app.config.get("PUBLIC_BASE_URL") or request.host_url).rstrip("/")
    return f"{base}/{path.lstrip('/')}"


NAME_RE = re.compile(r"^[A-Za-z฀-๿][A-Za-z฀-๿ .\-']*$")
MOBILE_RE = re.compile(r"^0[689]\d{8}$")


def clean_person_name(value, max_len=100):
    """ชื่อ/นามสกุล: ตัดช่องว่างซ้ำ ใช้ได้เฉพาะอักษรไทย/อังกฤษ เว้นวรรค จุด ขีด — คืน (ค่า, ข้อความผิดพลาด)"""
    v = re.sub(r"\s+", " ", str(value or "")).strip()
    if not v:
        return None, None
    if len(v) > max_len:
        return v[:max_len], f"ยาวเกิน {max_len} ตัวอักษร"
    if not NAME_RE.match(v):
        return v, "ใช้ได้เฉพาะตัวอักษรไทยหรืออังกฤษ (ห้ามมีตัวเลขหรือสัญลักษณ์)"
    return v, None


def digits_only(value):
    return re.sub(r"\D", "", str(value or ""))


# ---------------------------------------------------------------------
# เลขประจำตัวประชาชน — เก็บเฉพาะ HMAC (ทางเดียว) ไว้เทียบตอนยืนยันตัวตน/ตรวจซ้ำ ไม่เก็บเลขจริง
# ---------------------------------------------------------------------
def thai_id_ok(nid):
    """เลข 13 หลัก และหลักสุดท้ายตรงตามสูตรของกรมการปกครอง"""
    if not (nid and len(nid) == 13 and nid.isdigit()) or nid[0] == "0":
        return False
    total = sum(int(nid[i]) * (13 - i) for i in range(12))
    return (11 - total % 11) % 10 == int(nid[12])


def hash_national_id(nid):
    import hmac
    key = (current_app.config.get("ID_HASH_KEY") or current_app.config["SECRET_KEY"]).encode("utf-8")
    return hmac.new(key, ("thai-id:" + nid).encode("utf-8"), hashlib.sha256).hexdigest()


def national_id_problem(nid):
    if not nid:
        return "กรุณากรอกเลขประจำตัวประชาชน"
    if len(nid) != 13:
        return "เลขประจำตัวประชาชนต้องมี 13 หลัก"
    if not thai_id_ok(nid):
        return "เลขประจำตัวประชาชนไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง"
    return None


# ---------------------------------------------------------------------
# จำกัดจำนวนครั้งต่อ IP (ในหน่วยความจำ — ระบบรัน 1 process ตาม Dockerfile)
# ---------------------------------------------------------------------
_HITS = {}


def too_many_attempts(bucket, ip, limit=10, minutes=15):
    """บันทึกความพยายาม 1 ครั้ง คืน True ถ้าเกิน limit ภายในช่วงเวลา"""
    now = datetime.now(timezone.utc).timestamp()
    key = (bucket, ip or "?")
    hits = [t for t in _HITS.get(key, []) if now - t < minutes * 60]
    hits.append(now)
    _HITS[key] = hits
    if len(_HITS) > 5000:   # กันหน่วยความจำโต
        for k in list(_HITS)[:1000]:
            _HITS.pop(k, None)
    return len(hits) > limit


__all__ = ["password_problem", "temp_password", "create_reset_token", "read_reset_token", "reset_token_matches",
           "mail_enabled", "send_mail", "public_url", "clean_person_name", "digits_only", "MOBILE_RE",
           "PASSWORD_MIN", "RESET_MINUTES", "thai_id_ok", "hash_national_id", "national_id_problem",
           "too_many_attempts"]
