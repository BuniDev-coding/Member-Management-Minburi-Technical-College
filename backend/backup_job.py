"""สำรองข้อมูลอัตโนมัติทุกวัน (ฐานข้อมูล + รูป) ลบไฟล์เก่า และคัดลอกไปเก็บอีกที่หนึ่ง

    python backup_job.py          # ทำงานต่อเนื่อง สำรองทุกวันตามเวลา BACKUP_TIME (service "backup" ใน Docker)
    python backup_job.py --once   # สำรองทันที 1 ครั้งแล้วจบ (ใช้กับ Task Scheduler / cron ได้)

ตั้งค่าใน .env: BACKUP_TIME, BACKUP_KEEP_DAYS, BACKUP_COPY_DIR
"""
import sys
import time

from config import Config
from utils import backup

CHECK_EVERY = 60          # วินาที
RETRY_AFTER = 15 * 60     # สำรองไม่สำเร็จ → ลองใหม่อีก 15 นาที


def log(msg):
    print(msg, flush=True)


def run_once():
    """สำรอง 1 รอบ คืน True ถ้าสำรองสำเร็จ (คัดลอกไม่สำเร็จถือว่าสำรองแล้ว แต่แจ้งเตือนบนหน้าเว็บ)"""
    folder = Config.BACKUP_FOLDER
    try:
        name = backup.create(Config.SQLALCHEMY_DATABASE_URI, folder, Config.UPLOAD_FOLDER, prefix="auto")
    except Exception as e:   # noqa: BLE001 — งานเบื้องหลังต้องไม่หยุดทำงาน
        log(f"สำรองข้อมูลไม่สำเร็จ: {e}")
        backup.write_status(folder, ok=False, message="สำรองอัตโนมัติไม่สำเร็จ (ดู docker compose logs backup)")
        return False
    log(f"สำรองข้อมูลเรียบร้อย: {name}")
    ok, message, copied = True, "", False
    try:
        for old in backup.prune(folder, Config.BACKUP_KEEP_DAYS):
            log(f"ลบไฟล์เก่า: {old}")
        if Config.BACKUP_COPY_FOLDER:
            log(f"คัดลอกไปที่เก็บสำเนา {backup.mirror(folder, Config.BACKUP_COPY_FOLDER)} ไฟล์")
            backup.prune(Config.BACKUP_COPY_FOLDER, Config.BACKUP_KEEP_DAYS)
            copied = True
    except OSError as e:
        log(f"ลบไฟล์เก่า/คัดลอกสำเนาไม่สำเร็จ: {e}")
        ok, message = False, "สำรองแล้ว แต่ลบไฟล์เก่าหรือคัดลอกไปที่เก็บสำเนาไม่สำเร็จ (ดู docker compose logs backup)"
    backup.write_status(folder, ok=ok, message=message, copied=copied)
    return True


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if "--once" in sys.argv[1:]:
        sys.exit(0 if run_once() else 1)
    log(f"สำรองอัตโนมัติทุกวันเวลา {Config.BACKUP_TIME} เก็บย้อนหลัง {Config.BACKUP_KEEP_DAYS} วัน")
    while True:
        ok = True
        if backup.is_due(Config.BACKUP_FOLDER, Config.BACKUP_TIME):
            ok = run_once()
        time.sleep(CHECK_EVERY if ok else RETRY_AFTER)


if __name__ == "__main__":
    main()
