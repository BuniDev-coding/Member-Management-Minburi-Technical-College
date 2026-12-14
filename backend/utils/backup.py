"""สำรอง / กู้คืนข้อมูล — ใช้ร่วมกันโดยปุ่มบนเว็บ (routes/backup.py) และ restore_backup.py

ไฟล์สำรอง 1 ไฟล์ = .zip ที่มี
    database.dump (PostgreSQL) หรือ database.db (SQLite)
    uploads/...   รูปที่อัปโหลดทั้งหมด

ชื่อไฟล์  app_YYYYMMDD_HHMMSS.zip · app_*.dump / app_*.db คือไฟล์รุ่นเก่า (มีเฉพาะฐานข้อมูล)
"""
import os
import re
import shutil
import sqlite3
import subprocess
import tempfile
import zipfile
from datetime import datetime

from sqlalchemy.engine import make_url

NAME_RE = re.compile(r"^app_(\d{8}_\d{6})\.(zip|db|dump)$")
DB_CONTAINER = "avt-postgres"   # ชื่อ container ใน docker-compose.yml


class BackupError(RuntimeError):
    pass


# =====================================================================
# ฐานข้อมูล
# =====================================================================
def _copy_sqlite(src_path, dst_path):
    # ใช้ SQLite Online Backup API — ปลอดภัยแม้ระบบกำลังใช้งาน
    src = sqlite3.connect(src_path)
    dst = sqlite3.connect(dst_path)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()


def _dump_postgres(url, path):
    """pg_dump แบบ custom format — ใช้ pg_dump ในเครื่อง
    ถ้าไม่มีหรือรุ่นเก่ากว่าเซิร์ฟเวอร์ จะเรียก pg_dump ที่อยู่ใน container ของฐานข้อมูลแทน"""
    args = ["-Fc", "-U", url.username, "-d", url.database]
    cmds = []
    if shutil.which("pg_dump"):
        cmds.append(["pg_dump", "-h", url.host, "-p", str(url.port or 5432), *args])
    if url.host in ("127.0.0.1", "localhost") and shutil.which("docker"):
        cmds.append(["docker", "exec", DB_CONTAINER, "pg_dump", *args])
    if not cmds:
        raise BackupError("ไม่พบโปรแกรม pg_dump หรือ Docker ในเครื่องนี้")
    env = {**os.environ, "PGPASSWORD": url.password or ""}
    problem = ""
    for cmd in cmds:
        try:
            with open(path, "wb") as f:
                r = subprocess.run(cmd, stdout=f, stderr=subprocess.PIPE, env=env, timeout=300)
        except (OSError, subprocess.TimeoutExpired) as e:
            problem = str(e)
            continue
        if r.returncode == 0:
            return
        problem = r.stderr.decode("utf-8", "replace").strip()
    raise BackupError(problem)


# =====================================================================
# สำรอง
# =====================================================================
def create(db_url, folder, uploads):
    """สร้างไฟล์สำรอง คืนชื่อไฟล์ — ผิดพลาดตรงไหนจะไม่เหลือไฟล์ที่ไม่สมบูรณ์ไว้ในรายการ"""
    url = make_url(db_url)
    backend = url.get_backend_name()
    if backend not in ("postgresql", "sqlite"):
        raise BackupError("รองรับเฉพาะ PostgreSQL และ SQLite")
    os.makedirs(folder, exist_ok=True)
    name = f"app_{datetime.now():%Y%m%d_%H%M%S}.zip"
    final = os.path.join(folder, name)
    part, db_part = final + ".part", final + ".db.part"
    try:
        # ฐานข้อมูลก่อน แล้วค่อยรูป — รูปที่เพิ่มระหว่างสำรองจะเป็นแค่ไฟล์เกิน ไม่ใช่รูปที่หาย
        if backend == "postgresql":
            _dump_postgres(url, db_part)
        else:
            _copy_sqlite(url.database, db_part)
        with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(db_part, "database.dump" if backend == "postgresql" else "database.db")
            for root, _dirs, files in os.walk(uploads):
                for fn in files:
                    if fn == ".gitkeep":
                        continue
                    path = os.path.join(root, fn)
                    try:
                        z.write(path, "uploads/" + os.path.relpath(path, uploads).replace(os.sep, "/"))
                    except FileNotFoundError:   # ถูกลบระหว่างสำรอง
                        pass
        os.replace(part, final)
    except (OSError, sqlite3.Error, zipfile.BadZipFile) as e:
        raise BackupError(str(e)) from e
    finally:
        for p in (part, db_part):
            if os.path.exists(p):
                os.remove(p)
    return name


def listing(folder):
    """ไฟล์สำรองทั้งหมด ใหม่สุดก่อน"""
    if not os.path.isdir(folder):
        return []
    items = []
    for name in os.listdir(folder):
        m = NAME_RE.match(name)
        if m:
            items.append({"name": name, "size": os.path.getsize(os.path.join(folder, name)), "has_uploads": m[2] == "zip",
                          "created_at": datetime.strptime(m[1], "%Y%m%d_%H%M%S").isoformat()})
    return sorted(items, key=lambda i: i["created_at"], reverse=True)


# =====================================================================
# กู้คืน
# =====================================================================
def restore(path, db_url, uploads):
    """แทนที่ฐานข้อมูลด้วยข้อมูลในไฟล์สำรอง และคืนรูป (รูปที่มีอยู่แล้วแต่ไม่อยู่ในไฟล์สำรองจะไม่ถูกลบ)
    คืนจำนวนรูปที่กู้คืน"""
    url = make_url(db_url)
    backend = url.get_backend_name()
    want = {"postgresql": "dump", "sqlite": "db"}.get(backend)
    with tempfile.TemporaryDirectory() as tmp:
        if path.endswith(".zip"):
            with zipfile.ZipFile(path) as z:
                if z.testzip():
                    raise BackupError("ไฟล์สำรองเสียหาย")
                if f"database.{want}" not in z.namelist():
                    raise BackupError("ไฟล์สำรองนี้ไม่ใช่ของฐานข้อมูลชนิดที่ใช้อยู่")
                z.extractall(tmp)
            db_file = os.path.join(tmp, f"database.{want}")
        elif path.endswith(f".{want}"):
            db_file = path
        else:
            raise BackupError("ไฟล์สำรองนี้ไม่ใช่ของฐานข้อมูลชนิดที่ใช้อยู่")

        if backend == "sqlite":
            _copy_sqlite(db_file, url.database)
        else:
            if not shutil.which("pg_restore"):
                raise BackupError("ไม่พบโปรแกรม pg_restore — ให้รันผ่าน docker compose run --rm app ...")
            r = subprocess.run(["pg_restore", "-h", url.host, "-p", str(url.port or 5432), "-U", url.username,
                                "-d", url.database, "--clean", "--if-exists", "--no-owner", "--single-transaction",
                                db_file], stderr=subprocess.PIPE, env={**os.environ, "PGPASSWORD": url.password or ""})
            if r.returncode:
                raise BackupError(r.stderr.decode("utf-8", "replace").strip())

        src, count = os.path.join(tmp, "uploads"), 0
        for root, _dirs, files in os.walk(src):
            dst = os.path.join(uploads, os.path.relpath(root, src))
            os.makedirs(dst, exist_ok=True)
            for fn in files:
                shutil.copyfile(os.path.join(root, fn), os.path.join(dst, fn))
                count += 1
        return count
