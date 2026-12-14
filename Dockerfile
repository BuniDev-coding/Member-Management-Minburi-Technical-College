# ระบบรับสมัครสมาชิก อวท. — Flask + PostgreSQL (เสิร์ฟ frontend จาก Flask ตัวเดียว)
# trixie มี postgresql-client 17 ตรงกับ postgres:17 ใน docker-compose.yml (pg_dump ต้องไม่เก่ากว่าเซิร์ฟเวอร์)
FROM python:3.12-slim-trixie

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TZ=Asia/Bangkok

# tzdata: ให้วันที่ (เช่น วันปิดรับสมัคร) ตรงกับเวลาประเทศไทย · postgresql-client: ปุ่มสำรองข้อมูล (pg_dump)
RUN apt-get update \
    && apt-get install -y --no-install-recommends tzdata postgresql-client \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt gunicorn

COPY backend/ backend/
COPY frontend/ frontend/
COPY database/schema.sql database/schema.sql

# ไม่รันด้วย root — โฟลเดอร์ที่เขียนได้คือไฟล์สำรอง และรูปที่อัปโหลด (ผูกกับโฟลเดอร์ในเครื่อง)
RUN useradd --system --uid 10001 --home-dir /app app \
    && mkdir -p database/backups backend/uploads \
    && chown -R app:app database backend/uploads
USER app

WORKDIR /app/backend
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/api/health', timeout=4)"

# 1 worker หลาย thread — ตัวนับจำกัดจำนวนครั้งที่ลองรหัส (too_many_attempts) เก็บในหน่วยความจำของ process
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "1", "--threads", "8", "--timeout", "120", \
     "--access-logfile", "-", "app:app"]
