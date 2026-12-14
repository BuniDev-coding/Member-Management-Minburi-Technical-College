"""การตั้งค่าระบบ — อ่านค่าจากไฟล์ .env ที่โฟลเดอร์หลักของโปรเจกต์

- แก้ค่าที่ไฟล์ .env (ดูตัวอย่างและคำอธิบายใน .env.example)
- ถ้ายังไม่มี .env ระบบจะสร้างจาก .env.example ให้อัตโนมัติ พร้อมสุ่ม SECRET_KEY
- ค่าที่ตั้งเป็น environment variable ของระบบปฏิบัติการจะมีผลเหนือค่าในไฟล์ .env

ฐานข้อมูล: PostgreSQL ที่รันใน Docker (docker compose up -d db) — ใช้ค่า POSTGRES_* ใน .env
ถ้าตั้ง DATABASE_URL จะใช้ค่านั้นแทน เช่น sqlite:///database/app.db
"""
import os
import re
import secrets
from datetime import timedelta

from dotenv import load_dotenv
from sqlalchemy.engine import URL

BASE_DIR = os.path.abspath(os.path.dirname(__file__))          # backend/
PROJECT_DIR = os.path.dirname(BASE_DIR)                          # โฟลเดอร์โปรเจกต์
ENV_FILE = os.path.join(PROJECT_DIR, ".env")
ENV_EXAMPLE = os.path.join(PROJECT_DIR, ".env.example")


def _create_env_file():
    """สร้าง .env จาก .env.example ครั้งแรก และสุ่ม SECRET_KEY กับรหัสผ่าน PostgreSQL ให้"""
    if os.path.exists(ENV_FILE) or not os.path.exists(ENV_EXAMPLE):
        return
    with open(ENV_EXAMPLE, encoding="utf-8") as f:
        lines = f.read().splitlines()
    generated = {"SECRET_KEY=": secrets.token_hex(32), "POSTGRES_PASSWORD=": secrets.token_hex(16)}
    out = [next((k + v for k, v in generated.items() if ln.startswith(k)), ln) for ln in lines]
    with open(ENV_FILE, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    print(f"สร้างไฟล์ตั้งค่า {ENV_FILE} เรียบร้อย (สุ่ม SECRET_KEY และ POSTGRES_PASSWORD ให้แล้ว)")


_create_env_file()
load_dotenv(ENV_FILE, encoding="utf-8")   # ไม่ทับค่าที่มีอยู่แล้วใน environment


# ---- ตัวช่วยอ่านค่า -----------------------------------------------------
def env_str(key, default=""):
    v = os.environ.get(key)
    return v.strip() if v is not None and v.strip() != "" else default


def env_int(key, default):
    try:
        return int(env_str(key, str(default)))
    except ValueError:
        return default


def env_bool(key, default=False):
    v = env_str(key, "")
    return default if v == "" else v.lower() in ("1", "true", "yes", "on")


def env_time(key, default):
    """เวลา HH:MM — รูปแบบผิดใช้ค่าเริ่มต้น"""
    v = env_str(key, default)
    return v if re.fullmatch(r"([01]?\d|2[0-3]):[0-5]\d", v) else default


def env_path(key, default):
    """path แบบสัมพัทธ์จะนับจากโฟลเดอร์หลักของโปรเจกต์"""
    p = env_str(key, default)
    return p if os.path.isabs(p) else os.path.normpath(os.path.join(PROJECT_DIR, p))


# ---- ฐานข้อมูล ---------------------------------------------------------
def _database_url():
    url = env_str("DATABASE_URL")
    if not url and env_str("POSTGRES_PASSWORD"):
        return URL.create("postgresql+psycopg2", username=env_str("POSTGRES_USER", "avt"),
                          password=env_str("POSTGRES_PASSWORD"), host=env_str("POSTGRES_HOST", "127.0.0.1"),
                          port=env_int("POSTGRES_PORT", 5432), database=env_str("POSTGRES_DB", "managemember"),
                          ).render_as_string(hide_password=False)
    url = url or "sqlite:///database/app.db"
    # sqlite แบบ path สัมพัทธ์ (sqlite:///database/app.db) → แปลงเป็น path เต็มจากโฟลเดอร์โปรเจกต์
    if url.startswith("sqlite:///") and not url.startswith("sqlite:////"):
        path = url[len("sqlite:///"):]
        if path and path != ":memory:" and not os.path.isabs(path):
            url = "sqlite:///" + os.path.normpath(os.path.join(PROJECT_DIR, path)).replace("\\", "/")
    return url


DATABASE_URL = _database_url()
SQLITE_PATH = DATABASE_URL[len("sqlite:///"):] if DATABASE_URL.startswith("sqlite:///") else None
DATABASE_DIR = os.path.join(PROJECT_DIR, "database")


class Config:
    # ---- ความปลอดภัย ---------------------------------------------------
    SECRET_KEY = env_str("SECRET_KEY") or secrets.token_hex(32)   # ไม่ตั้ง = สุ่มใหม่ทุกครั้งที่รัน (ต้อง login ใหม่)
    SECRET_KEY_FROM_ENV = bool(env_str("SECRET_KEY"))

    # ---- ฐานข้อมูล -----------------------------------------------------
    SQLALCHEMY_DATABASE_URI = DATABASE_URL
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}
    SQLITE_PATH = SQLITE_PATH

    # ---- JWT -----------------------------------------------------------
    JWT_ALGORITHM = "HS256"
    JWT_EXPIRES = timedelta(hours=env_int("JWT_EXPIRES_HOURS", 8))

    # ---- เซิร์ฟเวอร์ ----------------------------------------------------
    HOST = env_str("HOST", "127.0.0.1")
    PORT = env_int("PORT", 5000)
    DEBUG = env_bool("FLASK_DEBUG", False)
    CORS_ORIGINS = env_str("CORS_ORIGINS")   # ว่าง = เฉพาะเว็บของระบบเอง · กรณีเปิด frontend แยกพอร์ตให้ใส่โดเมน (คั่นด้วย ,)
    # 1 = อยู่หลัง reverse proxy (Caddy) → เชื่อ IP/โปรโตคอลจริงจาก X-Forwarded-* · ห้ามเปิดถ้าเข้าถึงเว็บตรงได้จากเครื่องอื่น
    TRUST_PROXY = env_bool("TRUST_PROXY", False)

    # ลืมรหัสผ่านนักเรียน: จำนวนครั้งต่อ IP ใน 15 นาที (นอกเหนือจากการล็อกรายบัญชี)
    # ใน Docker Desktop ทุกเครื่องเห็นเป็น IP เดียวกัน จึงตั้งสูงขึ้นใน docker-compose.yml
    RESET_LIMIT_PER_IP = env_int("RESET_LIMIT_PER_IP", 10)

    # ---- อีเมล (ใช้ส่งลิงก์รีเซ็ตรหัสผ่าน — ไม่ตั้ง = ปิดการส่งอีเมล ให้นายทะเบียน/ADMIN รีเซ็ตให้แทน) ----
    SMTP_HOST = env_str("SMTP_HOST")
    SMTP_PORT = env_int("SMTP_PORT", 587)
    SMTP_USER = env_str("SMTP_USER")
    SMTP_PASSWORD = env_str("SMTP_PASSWORD")
    SMTP_TLS = env_bool("SMTP_TLS", True)          # STARTTLS (พอร์ต 587)
    SMTP_SSL = env_bool("SMTP_SSL", False)         # SSL ตั้งแต่ต้น (พอร์ต 465)
    MAIL_FROM = env_str("MAIL_FROM", env_str("SMTP_USER"))
    PUBLIC_BASE_URL = env_str("PUBLIC_BASE_URL")   # เช่น https://avt.example.ac.th (ใช้สร้างลิงก์ในอีเมล)

    # กุญแจสำหรับเข้ารหัสทางเดียว (HMAC) เลขประจำตัวประชาชนนักเรียน — ไม่ตั้ง = ใช้ SECRET_KEY
    # ห้ามเปลี่ยนหลังเริ่มใช้งาน (เลขที่บันทึกไว้จะเทียบไม่ได้) ถ้าจะเปลี่ยน SECRET_KEY ให้ตั้งค่านี้เป็น SECRET_KEY เดิมก่อน
    ID_HASH_KEY = env_str("ID_HASH_KEY")

    # ---- ไฟล์ ----------------------------------------------------------
    UPLOAD_FOLDER = env_path("UPLOAD_FOLDER", "backend/uploads")
    BACKUP_FOLDER = env_path("BACKUP_FOLDER", "database/backups")
    # สำรองอัตโนมัติ (backup_job.py)
    BACKUP_TIME = env_time("BACKUP_TIME", "02:00")
    BACKUP_KEEP_DAYS = env_int("BACKUP_KEEP_DAYS", 30)                # 0 = ไม่ลบไฟล์เก่า
    # ที่เก็บสำเนา (ว่าง = ไม่คัดลอก) — ใน Docker ใช้ตำแหน่งที่ผูกกับ BACKUP_COPY_DIR ใน docker-compose.yml
    BACKUP_COPY_FOLDER = env_str("BACKUP_COPY_FOLDER", env_str("BACKUP_COPY_DIR"))
    FONT_FOLDER = os.path.join(BASE_DIR, "fonts")
    FRONTEND_FOLDER = os.path.join(PROJECT_DIR, "frontend")
    MAX_UPLOAD_MB = env_int("MAX_UPLOAD_MB", 5)                       # ต่อไฟล์
    MAX_CONTENT_LENGTH = env_int("MAX_REQUEST_MB", 20) * 1024 * 1024  # รวมต่อคำขอ
    ALLOWED_IMAGE_EXT = {"jpg", "jpeg", "png", "gif", "webp"}

    # ---- ข้อมูลองค์กร (หัวรายงาน Excel / PDF) ----------------------------
    ORG_NAME = env_str("ORG_NAME", "องค์การนักวิชาชีพในอนาคตแห่งประเทศไทย วิทยาลัยเทคนิคมีนบุรี")
    # ใช้ในเอกสารตามแบบฟอร์ม อวท.08 / อวท.09 / อวท.10
    AVT_NAME = env_str("AVT_NAME", "องค์การนักวิชาชีพในอนาคตแห่งประเทศไทย")
    COLLEGE_NAME = env_str("COLLEGE_NAME", "วิทยาลัยเทคนิคมีนบุรี")
    # ตราบนหัวเอกสาร (PNG/JPG) — ถ้าไม่มีไฟล์นี้จะใช้โลโก้ของระบบ (frontend/img/logo.png)
    AVT_LOGO = env_path("AVT_LOGO", "backend/data/avt_logo.png")
