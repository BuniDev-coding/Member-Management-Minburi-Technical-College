"""สำรองข้อมูล กู้คืน และงานอัตโนมัติ"""
import io
import os
import shutil
import sqlite3
import zipfile
from datetime import datetime

import pytest

from conftest import auth, login, make_user
from utils import backup


@pytest.fixture()
def photo(app):
    path = os.path.join(app.config["UPLOAD_FOLDER"], "members", "2026", "12", "รูป.png")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(b"fake-image")
    return path


def _touch(folder, *names):
    for n in names:
        (folder / n).write_bytes(b"x")


def test_backup_contains_database_and_uploads(client, admin_token, photo):
    r = client.post("/api/backups", headers=auth(admin_token))
    assert r.status_code == 201, r.json
    item = r.json["item"]
    assert item["has_uploads"] and not item["auto"]
    r = client.get("/api/backups", headers=auth(admin_token))
    assert item["name"] in [i["name"] for i in r.json["items"]]
    assert not [f for f in os.listdir(client.application.config["BACKUP_FOLDER"]) if f.endswith(".part")]

    r = client.get("/api/backups/" + item["name"], headers=auth(admin_token))
    with zipfile.ZipFile(io.BytesIO(r.data)) as z:
        assert z.read("uploads/members/2026/12/รูป.png") == b"fake-image"
        assert {"database.db", "database.dump"} & set(z.namelist())
    r.close()
    assert client.delete("/api/backups/" + item["name"], headers=auth(admin_token)).status_code == 200
    assert client.delete("/api/backups/" + item["name"], headers=auth(admin_token)).status_code == 404


def test_backup_admin_only_and_safe_names(app, client, admin_token):
    assert client.get("/api/backups").status_code == 401
    make_user(app, "reg_backup")
    tok = login(client, "reg_backup")
    assert client.get("/api/backups", headers=auth(tok)).status_code == 403
    assert client.post("/api/backups", headers=auth(tok)).status_code == 403
    for bad in ("auto_status.json", "..%2F..%2F.env", "app_1.zip"):
        assert client.get("/api/backups/" + bad, headers=auth(admin_token)).status_code in (400, 404)


def test_failed_backup_leaves_no_file(tmp_path):
    with pytest.raises(backup.BackupError):
        backup.create("mysql://u:p@h/d", str(tmp_path), str(tmp_path))
    assert os.listdir(tmp_path) == []


def test_restore_database_and_uploads(app, photo, tmp_path):
    """กู้คืนลงฐานข้อมูลใหม่ (SQLite) ไม่แตะฐานข้อมูลที่ใช้ทดสอบ"""
    src, dst = tmp_path / "src.db", tmp_path / "dst.db"
    for path, value in ((src, "เดิม"), (dst, "ใหม่")):
        c = sqlite3.connect(path)
        c.execute("CREATE TABLE t (v TEXT)")
        c.execute("INSERT INTO t VALUES (?)", (value,))
        c.commit()
        c.close()
    name = backup.create(f"sqlite:///{src}", str(tmp_path / "b"), app.config["UPLOAD_FOLDER"])
    n = backup.restore(str(tmp_path / "b" / name), f"sqlite:///{dst}", str(tmp_path / "up"))
    assert n >= 1
    assert (tmp_path / "up" / "members" / "2026" / "12" / "รูป.png").read_bytes() == b"fake-image"
    c = sqlite3.connect(dst)
    assert c.execute("SELECT v FROM t").fetchall() == [("เดิม",)]
    c.close()


def test_restore_postgres(app, tmp_path):
    """สำรอง → แก้ข้อมูล → กู้คืน ต้องได้ข้อมูลเดิม (เฉพาะเมื่อทดสอบกับ PostgreSQL)"""
    from models import db, Club
    url = app.config["SQLALCHEMY_DATABASE_URI"]
    if not url.startswith("postgresql") or not shutil.which("pg_restore"):
        pytest.skip("ต้องใช้ PostgreSQL และ pg_restore")
    with app.app_context():
        db.session.add(Club(name="ชมรมก่อนสำรอง"))
        db.session.commit()
        name = backup.create(url, str(tmp_path), str(tmp_path / "none"))
        Club.query.filter_by(name="ชมรมก่อนสำรอง").delete()
        db.session.commit()
        db.session.remove()
        db.engine.dispose()
        backup.restore(str(tmp_path / name), url, str(tmp_path / "up"))
        club = Club.query.filter_by(name="ชมรมก่อนสำรอง").one()
        db.session.delete(club)
        db.session.commit()


def test_restore_rejects_wrong_type(tmp_path):
    _touch(tmp_path, "app_20260101_000000.dump")
    with pytest.raises(backup.BackupError):
        backup.restore(str(tmp_path / "app_20260101_000000.dump"), f"sqlite:///{tmp_path / 'x.db'}", str(tmp_path))


def test_prune_only_old_auto_files(tmp_path):
    old = [f"auto_202601{d:02d}_020000.zip" for d in range(1, 11)]
    _touch(tmp_path, *old, "app_20250101_000000.zip", "app_20250101_000000.dump", "other.zip")
    now = datetime(2026, 6, 1)
    assert backup.prune(str(tmp_path), 0, now) == []
    removed = backup.prune(str(tmp_path), 30, now)
    assert sorted(removed) == old[:3]          # เก็บ 7 ไฟล์ล่าสุดไว้เสมอ
    left = os.listdir(tmp_path)
    assert {"app_20250101_000000.zip", "app_20250101_000000.dump", "other.zip"} <= set(left)


def test_is_due_catches_up(tmp_path):
    now = datetime(2026, 6, 2, 8, 0)
    assert backup.is_due(str(tmp_path), "02:00", now)
    _touch(tmp_path, "app_20260602_070000.zip", "auto_20260601_020001.zip")
    assert backup.is_due(str(tmp_path), "02:00", now)          # เครื่องปิดตอนตี 2 → สำรองเมื่อเปิด
    _touch(tmp_path, "auto_20260602_020001.zip")
    assert not backup.is_due(str(tmp_path), "02:00", now)


def test_job_copies_and_reports_status(app, client, admin_token, monkeypatch, tmp_path):
    import backup_job
    from config import Config
    folder = tmp_path / "b"
    monkeypatch.setattr(Config, "BACKUP_FOLDER", str(folder))
    monkeypatch.setitem(app.config, "BACKUP_FOLDER", str(folder))
    monkeypatch.setattr(Config, "BACKUP_COPY_FOLDER", str(tmp_path / "copy"))
    assert client.get("/api/backups", headers=auth(admin_token)).json["auto"]["ok"] is False   # ยังไม่เคยสำรอง
    assert backup_job.run_once()
    names = [n for n in os.listdir(folder) if n.endswith(".zip")]
    assert names == os.listdir(tmp_path / "copy") and names[0].startswith("auto_")
    st = client.get("/api/backups", headers=auth(admin_token)).json["auto"]
    assert st["ok"] and st["copied"]

    # คัดลอกไม่ได้ → ยังสำรองสำเร็จ แต่ต้องแจ้งเตือน
    _touch(tmp_path, "not-a-folder")
    monkeypatch.setattr(Config, "BACKUP_COPY_FOLDER", str(tmp_path / "not-a-folder"))
    assert backup_job.run_once()
    st = client.get("/api/backups", headers=auth(admin_token)).json["auto"]
    assert st["ok"] is False and "สำเนา" in st["message"]
