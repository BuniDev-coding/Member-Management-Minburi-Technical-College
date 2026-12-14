"""ย้ายข้อมูลจาก SQLite (database/app.db) ไป PostgreSQL ตามค่าใน .env

    cd backend
    python migrate_to_postgres.py                   # ย้ายเข้าฐานข้อมูลที่ยังว่าง
    python migrate_to_postgres.py --replace         # ล้างข้อมูลใน PostgreSQL แล้วย้ายใหม่
    python migrate_to_postgres.py --source ../database/backups/app_20261101_120000.db

- ไฟล์ SQLite ถูกเปิดแบบอ่านอย่างเดียว ไม่มีการแก้ไข/ลบ
- ทำงานใน transaction เดียว: ผิดพลาดตรงไหน PostgreSQL จะกลับเป็นเหมือนเดิมทั้งหมด
- ปิดเว็บ (python app.py) ก่อนย้าย เพื่อไม่ให้มีข้อมูลใหม่เข้ามาระหว่างย้าย
"""
import argparse
import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, func, inspect, select, text

from config import Config, PROJECT_DIR
from models import db

DEFAULT_SOURCE = os.path.join(PROJECT_DIR, "database", "app.db")


def fail(msg):
    sys.exit(f"ย้ายข้อมูลไม่สำเร็จ: {msg}")


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="ย้ายข้อมูลจาก SQLite ไป PostgreSQL")
    ap.add_argument("--source", default=DEFAULT_SOURCE, help="ไฟล์ SQLite ต้นทาง (ค่าเริ่มต้น database/app.db)")
    ap.add_argument("--replace", action="store_true", help="ล้างข้อมูลเดิมใน PostgreSQL ก่อนย้าย")
    args = ap.parse_args()

    if not os.path.isfile(args.source):
        fail(f"ไม่พบไฟล์ {args.source}")
    dst = create_engine(Config.SQLALCHEMY_DATABASE_URI)
    if dst.dialect.name != "postgresql":
        fail("ปลายทางไม่ใช่ PostgreSQL — ตรวจ POSTGRES_* และลบ/ปิดบรรทัด DATABASE_URL ในไฟล์ .env")
    src = create_engine(f"sqlite:///{Path(args.source).resolve().as_uri()}?mode=ro&uri=true")
    print(f"ต้นทาง : {args.source}\nปลายทาง: {dst.url.render_as_string(hide_password=True)}")

    tables = db.metadata.sorted_tables      # เรียงตาม foreign key (ตารางแม่ก่อน)
    src_cols = {t: {c["name"] for c in inspect(src).get_columns(t)} for t in inspect(src).get_table_names()}
    for name in sorted(set(src_cols) - {t.name for t in tables}):
        print(f"  ! ข้ามตาราง {name} (ระบบปัจจุบันไม่ใช้แล้ว)")

    with src.connect() as s, dst.begin() as d:
        db.metadata.create_all(d)
        filled = [t.name for t in tables if d.execute(select(func.count()).select_from(t)).scalar()]
        if filled and not args.replace:
            fail(f"PostgreSQL มีข้อมูลอยู่แล้ว ({', '.join(filled[:5])} ...) — ถ้าต้องการล้างแล้วย้ายใหม่ให้ใส่ --replace")
        if filled:
            d.execute(text("TRUNCATE " + ", ".join(f'"{t.name}"' for t in tables) + " RESTART IDENTITY CASCADE"))

        for t in tables:
            if t.name not in src_cols:
                print(f"  - {t.name:<22} ไม่มีในต้นทาง")
                continue
            extra = src_cols[t.name] - {c.name for c in t.columns}
            if extra:
                print(f"  ! {t.name}: ไม่ย้ายคอลัมน์ {', '.join(sorted(extra))} (ระบบปัจจุบันไม่ใช้แล้ว)")
            # คอลัมน์ที่ต้นทางรุ่นเก่ายังไม่มี จะได้ค่าเริ่มต้นจากโมเดล
            cols = [c for c in t.columns if c.name in src_cols[t.name]]
            rows = [dict(r) for r in s.execute(select(*cols)).mappings()]
            if rows:
                d.execute(t.insert(), rows)
            n = d.execute(select(func.count()).select_from(t)).scalar()
            if n != len(rows):
                fail(f"ตาราง {t.name} จำนวนไม่ตรง (ต้นทาง {len(rows)} ปลายทาง {n})")
            # เลข id ถัดไปต้องต่อจากข้อมูลที่ย้ายมา
            pk = list(t.primary_key.columns)
            if len(pk) == 1:
                seq = d.execute(text("SELECT pg_get_serial_sequence(:t, :c)"), {"t": t.name, "c": pk[0].name}).scalar()
                if seq:
                    top = d.execute(select(func.max(pk[0]))).scalar()
                    d.execute(text("SELECT setval(CAST(:s AS regclass), :v, :called)"),
                              {"s": seq, "v": top or 1, "called": bool(top)})
            print(f"  ✓ {t.name:<22} {n:>6} แถว")
    print("ย้ายข้อมูลเรียบร้อย — เปิดเว็บได้ตามปกติ (ไฟล์ SQLite เดิมยังอยู่ ไม่ได้ถูกแก้ไข)")


if __name__ == "__main__":
    main()
