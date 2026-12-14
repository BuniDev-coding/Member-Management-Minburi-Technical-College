"""กู้คืนฐานข้อมูลและรูปจากไฟล์สำรอง (.zip หรือ .dump / .db รุ่นเก่า)

    docker compose stop app backup
    docker compose run --rm app python restore_backup.py app_20261214_150000.zip
    docker compose start app backup

- ข้อมูลปัจจุบันจะถูกแทนที่ทั้งหมด ระบบจึงสำรองข้อมูลปัจจุบันไว้ให้ก่อนเสมอ
- กู้คืนใน transaction เดียว: ผิดพลาดตรงไหน ฐานข้อมูลจะกลับเป็นเหมือนเดิม
"""
import argparse
import os
import sys

from config import Config
from utils import backup


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="กู้คืนข้อมูลจากไฟล์สำรอง")
    ap.add_argument("file", help="ชื่อไฟล์ใน database/backups หรือ path เต็ม")
    ap.add_argument("--yes", action="store_true", help="ไม่ต้องถามยืนยัน")
    args = ap.parse_args()

    path = args.file if os.path.isfile(args.file) else os.path.join(Config.BACKUP_FOLDER, args.file)
    if not os.path.isfile(path):
        sys.exit(f"ไม่พบไฟล์ {args.file}")
    if not args.yes:
        print(f"ข้อมูลปัจจุบันทั้งหมดจะถูกแทนที่ด้วยข้อมูลใน {os.path.basename(path)}")
        if input("พิมพ์ yes เพื่อยืนยัน: ").strip().lower() != "yes":
            sys.exit("ยกเลิกแล้ว ไม่มีการเปลี่ยนแปลง")
    try:
        safety = backup.create(Config.SQLALCHEMY_DATABASE_URI, Config.BACKUP_FOLDER, Config.UPLOAD_FOLDER)
        print(f"สำรองข้อมูลปัจจุบันไว้ที่ {safety}")
        images = backup.restore(path, Config.SQLALCHEMY_DATABASE_URI, Config.UPLOAD_FOLDER)
    except backup.BackupError as e:
        sys.exit(f"กู้คืนไม่สำเร็จ: {e}")
    print(f"กู้คืนเรียบร้อย (รูป {images} ไฟล์) — เปิดเว็บได้ด้วย docker compose start app backup")


if __name__ == "__main__":
    main()
