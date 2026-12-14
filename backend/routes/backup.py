"""สำรองข้อมูล: ฐานข้อมูล + รูปที่อัปโหลด (ดู utils/backup.py)

GET    /api/backups               รายการไฟล์สำรอง
POST   /api/backups               สำรองตอนนี้ -> database/backups/app_YYYYMMDD_HHMMSS.zip
GET    /api/backups/<name>        ดาวน์โหลดไฟล์สำรอง
DELETE /api/backups/<name>        ลบไฟล์สำรอง
"""
import os

from flask import Blueprint, current_app, jsonify, send_from_directory

from utils import backup
from utils.auth import error, permission_required
from utils.backup import NAME_RE

bp = Blueprint("backup", __name__, url_prefix="/api/backups")


def _folder():
    return current_app.config["BACKUP_FOLDER"]


@bp.get("")
@permission_required("backup")
def list_backups():
    return jsonify({"success": True, "items": backup.listing(_folder())})


@bp.post("")
@permission_required("backup")
def create_backup():
    cfg = current_app.config
    try:
        name = backup.create(cfg["SQLALCHEMY_DATABASE_URI"], _folder(), cfg["UPLOAD_FOLDER"])
    except backup.BackupError as e:
        current_app.logger.error("สำรองข้อมูลไม่สำเร็จ: %s", e)
        return error("สำรองข้อมูลไม่สำเร็จ กรุณาตรวจสอบว่า Docker / PostgreSQL ทำงานอยู่ (รายละเอียดอยู่ใน log ของเซิร์ฟเวอร์)", 500)
    item = next(i for i in backup.listing(_folder()) if i["name"] == name)
    return jsonify({"success": True, "message": f"สำรองข้อมูลเรียบร้อย: {name}", "item": item}), 201


@bp.get("/<name>")
@permission_required("backup")
def download_backup(name):
    if not NAME_RE.match(name):
        return error("ชื่อไฟล์ไม่ถูกต้อง", 400)
    return send_from_directory(_folder(), name, as_attachment=True, download_name=name)


@bp.delete("/<name>")
@permission_required("backup")
def delete_backup(name):
    path = os.path.join(_folder(), name)
    if not NAME_RE.match(name) or not os.path.isfile(path):
        return error("ไม่พบไฟล์สำรอง", 404)
    os.remove(path)
    return jsonify({"success": True, "message": "ลบไฟล์สำรองแล้ว"})
