# ระบบรับสมัครสมาชิก อวท. — Flask + SQLite (เสิร์ฟ frontend จาก Flask ตัวเดียว)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TZ=Asia/Bangkok

# tzdata: ให้วันที่ (เช่น วันปิดรับสมัคร) ตรงกับเวลาประเทศไทย
RUN apt-get update \
    && apt-get install -y --no-install-recommends tzdata \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt gunicorn

COPY backend/ backend/
COPY frontend/ frontend/
COPY database/schema.sql database/schema.sql

# ไม่รันด้วย root — โฟลเดอร์ที่เขียนได้คือฐานข้อมูล/ไฟล์สำรอง และรูปที่อัปโหลด (ผูกกับ volume)
RUN useradd --system --uid 10001 --home-dir /app app \
    && mkdir -p database/backups backend/uploads \
    && chown -R app:app database backend/uploads
USER app

WORKDIR /app/backend
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/api/portal/public', timeout=4)"

# SQLite เขียนได้ทีละ process จึงใช้ 1 worker หลาย thread
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "1", "--threads", "8", "--timeout", "120", \
     "--access-logfile", "-", "app:app"]
