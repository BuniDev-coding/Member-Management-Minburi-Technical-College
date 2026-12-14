# ระบบบริหารจัดการสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย วิทยาลัยเทคนิคมีนบุรี
**(Membership Management System for the Association of Future Thai Professionals, Minburi Technical College)**

> 📘 **สำหรับคู่มือการใช้งานระบบฉบับเต็ม:** ดูได้ที่ **[คู่มือการใช้งานระบบ (docs/USER-MANUAL.md)](docs/USER-MANUAL.md)** สำหรับเจ้าหน้าที่และผู้ดูแลระบบ

ระบบหลังบ้านสำหรับเจ้าหน้าที่ ข้อมูลและรูปภาพสมาชิกเปิดดูได้ผ่านระบบหลัง Login เท่านั้น
(แม้แต่ไฟล์รูปภาพก็ต้องมี token จึงจะเปิดได้) และมี **หน้าบ้านสำหรับนักเรียน นักศึกษา** (`student.html`)
สำหรับสมัครสมาชิก อวท. ออนไลน์ — กรอกใบสมัคร อวท.๑๐ / อวท.๐๖ ลงลายมือชื่ออิเล็กทรอนิกส์ ดูตัวอย่างแบบฟอร์มจริง
และติดตามผล โดยเจ้าหน้าที่พิจารณา อนุมัติ และขึ้นทะเบียนสมาชิกได้จากหลังบ้าน (นักเรียนเข้าถึง API หลังบ้านไม่ได้)

| ส่วน | เทคโนโลยี |
|---|---|
| Frontend | HTML, CSS, Vanilla JavaScript (`fetch()`), Chart.js |
| Backend | Python Flask (REST API), JWT, bcrypt |
| Database | PostgreSQL 17 (รันใน Docker) ผ่าน Flask-SQLAlchemy |
| รายงาน | openpyxl (Excel), reportlab + ฟอนต์ Sarabun (PDF ภาษาไทย) |

---

## 1. การติดตั้ง

ทั้งเว็บและฐานข้อมูลรันใน Docker — ต้องมีแค่ **Docker Desktop**

- **Windows:** เปิด Docker Desktop แล้วดับเบิลคลิก `run.bat` (สร้าง `.env` สุ่มรหัสลับ build และเปิดเว็บให้)
- **macOS / Linux:** ดูหัวข้อ [ติดตั้งด้วย Docker](#ติดตั้งด้วย-docker-ทั้งเว็บและฐานข้อมูล)

เปิดเบราว์เซอร์ที่ **http://127.0.0.1:5000** · แก้โค้ดหรือ `.env` แล้วรัน `run.bat` (หรือ `docker compose up -d --build`) อีกครั้ง

### รันแบบนักพัฒนา (ไม่ต้อง build ใหม่ทุกครั้งที่แก้โค้ด)

เว็บรันด้วย Python ในเครื่อง ส่วน PostgreSQL ยังอยู่ใน Docker — ต้องมี **Python 3.10 ขึ้นไป**

```bash
cd managemember

# สร้าง virtual environment
python -m venv backend/.venv

# เปิดใช้งาน venv
backend\.venv\Scripts\activate          # Windows
source backend/.venv/bin/activate       # macOS / Linux

# ติดตั้งแพ็กเกจ
pip install -r backend/requirements.txt
```

ตารางในฐานข้อมูลจะถูกสร้างอัตโนมัติเมื่อรันระบบครั้งแรก (พร้อมข้อมูลจังหวัด/อำเภอ/ตำบล/รหัสไปรษณีย์ทั้งประเทศ และบัญชี `admin`)

## 2. การรันระบบ (แบบนักพัฒนา)

```bash
cd backend
python -c "import config"           # ครั้งแรกเท่านั้น: สร้าง .env และสุ่มรหัสผ่านให้
docker compose stop app             # ปิดเว็บใน Docker ก่อน (ใช้พอร์ตเดียวกัน)
docker compose up -d --wait db      # เปิดเฉพาะ PostgreSQL
python app.py
```

### บัญชีเริ่มต้น

| ชื่อผู้ใช้ | รหัสผ่าน | บทบาท |
|---|---|---|
| `admin` | `admin1234` | ผู้ดูแลระบบ ADMIN (ทุกสิทธิ์) |

> ⚠️ เข้าสู่ระบบครั้งแรกด้วย `admin1234` แล้ว **ระบบจะบังคับให้ตั้งรหัสผ่านใหม่ทันที** ก่อนใช้งานส่วนอื่น (ไฟล์ `.env` สุ่ม `SECRET_KEY` ให้แล้วตอนรันครั้งแรก)

### ทดสอบระบบ

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest -q                 # ทดสอบอัตโนมัติ (ใช้ฐานข้อมูลชั่วคราว ไม่แตะข้อมูลจริง)
python smoke_test.py                # ทดสอบระบบที่รันอยู่ (http://127.0.0.1:5000) หลังติดตั้ง
```

ทดสอบอัตโนมัติใช้ SQLite ชั่วคราวเป็นค่าเริ่มต้น ถ้าจะทดสอบกับ PostgreSQL ให้สร้างฐานข้อมูลเปล่าแยกต่างหาก
(`docker exec avt-postgres createdb -U avt avt_test`) แล้วตั้ง `TEST_DATABASE_URL=postgresql+psycopg2://avt:<รหัสผ่าน>@127.0.0.1:5432/avt_test`

### ไฟล์ตั้งค่า `.env`

ค่าตั้งค่าทั้งหมดอยู่ในไฟล์ **`.env`** ที่โฟลเดอร์หลักของโปรเจกต์
- รันครั้งแรกถ้ายังไม่มีไฟล์ ระบบจะสร้างจาก [.env.example](.env.example) ให้อัตโนมัติ และ**สุ่ม `SECRET_KEY` กับ `POSTGRES_PASSWORD` ให้**
- แก้ค่าแล้วต้องรีสตาร์ตเซิร์ฟเวอร์
- **ห้ามนำ `.env` ขึ้น Git หรือส่งต่อ** (อยู่ใน `.gitignore` แล้ว) ให้ใช้ `.env.example` เป็นแม่แบบแทน

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `SECRET_KEY` | (สุ่มให้ตอนสร้างไฟล์) | กุญแจเซ็น token — ถ้าเปลี่ยน ผู้ใช้ทุกคนต้อง login ใหม่ |
| `JWT_EXPIRES_HOURS` | `8` | อายุการเข้าสู่ระบบ (ชั่วโมง) |
| `POSTGRES_USER` / `POSTGRES_DB` | `avt` / `managemember` | ผู้ใช้และชื่อฐานข้อมูล PostgreSQL |
| `POSTGRES_PASSWORD` | (สุ่มให้ตอนสร้างไฟล์) | รหัสผ่านฐานข้อมูล — มีผลตอนสร้างฐานข้อมูลครั้งแรก |
| `POSTGRES_HOST` / `POSTGRES_PORT` | `127.0.0.1` / `5432` | ที่อยู่ฐานข้อมูล (เปลี่ยนพอร์ตได้ถ้าชนกับโปรแกรมอื่น) |
| `DATABASE_URL` | (ว่าง) | ใช้ฐานข้อมูลอื่นแทน เช่น `sqlite:///database/app.db` — มีผลเหนือ `POSTGRES_*` |
| `HOST` / `PORT` | `127.0.0.1` / `5000` | ที่อยู่เซิร์ฟเวอร์ (ให้เครื่องอื่นใน LAN เข้าได้ใช้ `HOST=0.0.0.0`) |
| `RESET_LIMIT_PER_IP` | `10` (ใน Docker `100`) | จำนวนครั้งที่ลองตั้งรหัสผ่านใหม่ได้ต่อ IP ใน 15 นาที |
| `FLASK_DEBUG` | `0` | `1` = โหมดพัฒนา, `0` = ใช้งานจริง |
| `CORS_ORIGINS` | (ว่าง) | โดเมนอื่นที่เรียก API ได้ กรณีเปิด frontend แยกพอร์ต (คั่นด้วย `,`) — ว่าง = เฉพาะเว็บของระบบเอง |
| `BACKUP_TIME` / `BACKUP_KEEP_DAYS` | `02:00` / `30` | เวลาสำรองอัตโนมัติทุกวัน / จำนวนวันที่เก็บ (`0` = ไม่ลบ) |
| `BACKUP_COPY_DIR` | (ว่าง) | โฟลเดอร์เก็บสำเนาไฟล์สำรองอีกที่ เช่น `E:/avt-backup` |
| `COMPOSE_PROFILES` / `SITE_ADDRESS` / `TRUST_PROXY` | (ว่าง) | เปิดใช้ HTTPS — ดู [เปิดใช้ HTTPS](#เปิดใช้-https) |
| `UPLOAD_FOLDER` / `BACKUP_FOLDER` | `backend/uploads` / `database/backups` | โฟลเดอร์รูปภาพ / ไฟล์สำรอง |
| `MAX_UPLOAD_MB` / `MAX_REQUEST_MB` | `5` / `20` | ขนาดรูปสูงสุดต่อไฟล์ / ขนาดรวมต่อการบันทึก 1 ครั้ง |
| `ORG_NAME` | ชื่อองค์การ | ชื่อหัวรายงาน Excel/PDF |

ค่าที่ตั้งเป็น environment variable ของระบบปฏิบัติการ (เช่นบนเซิร์ฟเวอร์จริง) จะมีผลเหนือค่าในไฟล์ `.env`

### ฐานข้อมูล PostgreSQL (Docker)

PostgreSQL 17 รันใน container `avt-postgres` ข้อมูลอยู่ใน volume `avt-postgres` และเปิดพอร์ตให้เฉพาะเครื่องนี้ (`127.0.0.1`)

| คำสั่ง | ผล |
|---|---|
| `docker compose up -d db` | เปิด PostgreSQL |
| `docker compose stop db` | ปิด (ข้อมูลไม่หาย) |
| `docker compose logs -f db` | ดู log |
| `docker exec -it avt-postgres psql -U avt -d managemember` | เปิดหน้าคำสั่ง SQL |

> ⚠️ `docker compose down -v` **ลบข้อมูลทั้งหมดใน PostgreSQL** — ถ้าแค่จะปิดใช้ `stop` หรือ `down` (ไม่มี `-v`)

**ย้ายข้อมูลจาก SQLite เดิม (`database/app.db`)** — ปิดเว็บก่อน แล้วรันครั้งเดียว (ไฟล์เดิมไม่ถูกแก้ไข):

```bash
docker compose up -d --wait db
cd backend
python migrate_to_postgres.py              # --replace = ล้างข้อมูลใน PostgreSQL แล้วย้ายใหม่
```

ไฟล์ `.env` เดิมต้องลบหรือใส่ `#` หน้าบรรทัด `DATABASE_URL=sqlite:///...` แล้วเพิ่ม `POSTGRES_*` ตาม [.env.example](.env.example) ก่อน
ถ้าเดิมรันเว็บใน Docker ด้วย SQLite ให้ย้ายด้วย `docker compose run --rm --build app python migrate_to_postgres.py` ก่อนเปิด `app`

### สำรองและกู้คืนข้อมูล

ไฟล์สำรอง 1 ไฟล์ (`.zip`) มีทั้งฐานข้อมูลและรูปที่อัปโหลด เก็บใน `database/backups`

- `app_*.zip` — กดปุ่มสำรองเอง ไม่ถูกลบอัตโนมัติ
- `auto_*.zip` — service `backup` สร้างทุกวันตาม `BACKUP_TIME` (เครื่องปิดอยู่จะสำรองทันทีที่เปิด) และลบเมื่อเก่าเกิน `BACKUP_KEEP_DAYS` โดยเก็บ 7 ไฟล์ล่าสุดไว้เสมอ
- **ควรตั้ง `BACKUP_COPY_DIR`** เป็นไดรฟ์อื่นหรือโฟลเดอร์ที่ซิงก์ขึ้นคลาวด์ เพื่อให้มีสำเนานอกเครื่องนี้ (โฟลเดอร์/ไดรฟ์ต้องมีอยู่ตอนเปิดระบบ) ไฟล์สำรองมีข้อมูลส่วนบุคคลและไม่ได้เข้ารหัส จึงควรจำกัดคนที่เข้าถึงโฟลเดอร์นั้น
- ดูผลครั้งล่าสุดได้ที่หน้า "บัญชีเจ้าหน้าที่ / สำรองข้อมูล" หรือ `docker compose logs backup`
- **ไฟล์สำรองไม่มี `.env`** — คัดลอก `.env` เก็บไว้ในที่ปลอดภัยแยกต่างหาก (เช่น โปรแกรมจัดการรหัสผ่าน) ถ้า `SECRET_KEY` / `ID_HASH_KEY` หาย จะเทียบเลขบัตรประชาชนเดิมไม่ได้แม้กู้ฐานข้อมูลสำเร็จ

**กู้คืน** (ข้อมูลปัจจุบันถูกแทนที่ทั้งหมด ระบบสำรองข้อมูลปัจจุบันไว้ให้ก่อน · ใช้กับไฟล์ `.dump` รุ่นเก่าได้ด้วย แต่จะไม่มีรูป):

```bash
docker compose stop app backup
docker compose run --rm app python restore_backup.py app_YYYYMMDD_HHMMSS.zip
docker compose start app backup
```

### ใช้งานจริง (Production)

```bash
pip install waitress
cd backend
waitress-serve --host=0.0.0.0 --port=5000 app:app
```

ก่อนใช้งานจริงตรวจในไฟล์ `.env` ว่า `FLASK_DEBUG=0` และ `SECRET_KEY` เป็นค่าสุ่มยาว ๆ

### ติดตั้งด้วย Docker (ทั้งเว็บและฐานข้อมูล)

```bash
cp .env.example .env               # แล้วใส่ SECRET_KEY และ POSTGRES_PASSWORD (python -c "import secrets; print(secrets.token_hex(32))")
docker compose up -d --build
docker compose ps                  # STATUS ต้องเป็น healthy (ตรวจผ่าน /api/health ทุก 30 วินาที)
docker compose exec app python smoke_test.py
```

- ไฟล์สำรองอยู่ที่ `database/backups` และรูปอยู่ที่ `backend/uploads` ในเครื่อง · ฐานข้อมูลอยู่ใน volume `avt-postgres` — `docker compose down` ไม่ลบข้อมูล (ยกเว้นใส่ `-v`)
- อัปเดตรุ่นใหม่: `git pull && docker compose up -d --build` — ระบบเพิ่มคอลัมน์/ปรับตารางให้อัตโนมัติตอนเริ่มทำงาน (กดสำรองข้อมูลก่อนอัปเดตทุกครั้ง)
- Linux: ให้ container เขียนโฟลเดอร์ได้ก่อนเปิดครั้งแรก — `sudo chown -R 10001 database/backups backend/uploads`
- ให้เครื่องอื่นใน LAN เข้าได้: ตั้ง `HOST=0.0.0.0` ใน `.env` แล้วรัน `docker compose up -d` ใหม่
- ถ้าให้เครื่องอื่นเข้า ควร[เปิดใช้ HTTPS](#เปิดใช้-https)
- นักเรียนที่ลืมรหัสผ่าน **ยืนยันตัวตนเองได้โดยไม่ต้องใช้อีเมล** (รหัสนักศึกษา + เลขบัตรประชาชน ต้องตรงกับบัญชีเดียวกัน แล้วตั้งรหัสผ่านใหม่ได้ทันที)
  เลขบัตรประชาชนเก็บเป็น HMAC-SHA256 เท่านั้น — **ห้ามเปลี่ยน `ID_HASH_KEY` (หรือ `SECRET_KEY` ถ้าไม่ได้ตั้ง) หลังเริ่มใช้งาน** ไม่อย่างนั้นเลขที่บันทึกไว้จะเทียบไม่ได้
- (ไม่บังคับ) เปิด "ลืมรหัสผ่านทางอีเมล" โดยตั้ง `SMTP_*` และ `MAIL_FROM` — ใช้ Gmail + App Password ได้ฟรี · เจ้าหน้าที่ที่ลืมรหัสผ่านให้ ADMIN ออกรหัสชั่วคราว

### เปิดใช้ HTTPS

ระบบรับรหัสผ่านและเลขบัตรประชาชน จึงควรใช้ HTTPS เมื่อให้เครื่องอื่นเข้า ตั้งใน `.env` แล้วรัน `docker compose up -d`:

```env
HOST=127.0.0.1                      # คงไว้ — เครื่องอื่นเข้าผ่าน HTTPS เท่านั้น
COMPOSE_PROFILES=https
SITE_ADDRESS=avt.example.ac.th      # โดเมน หรือ IP ของเครื่องนี้ เช่น 192.168.1.100
TRUST_PROXY=1
PUBLIC_BASE_URL=https://avt.example.ac.th
```

- **มีโดเมนจริง:** ชี้ DNS มาที่เครื่องนี้ และเปิดพอร์ต 80/443 จากอินเทอร์เน็ต — Caddy ขอและต่ออายุใบรับรองให้เอง
- **ใช้ IP ใน LAN:** Caddy ออกใบรับรองเอง เบราว์เซอร์จะเตือนจนกว่าจะติดตั้ง root certificate ในเครื่องผู้ใช้ — ดึงไฟล์ด้วย `docker cp avt-https:/data/caddy/pki/authorities/local/root.crt .`
- อย่าเปิด `TRUST_PROXY=1` คู่กับ `HOST=0.0.0.0` เพราะคนที่เข้าพอร์ต 5000 ตรงจะปลอม IP ได้

---

## 3. โครงสร้างโปรเจกต์

```
managemember/
├─ frontend/
│  ├─ index.html            หน้าเข้าสู่ระบบ: เลือก "นักเรียน นักศึกษา" (เข้าสู่ระบบ/สมัครใช้งาน) หรือ "เจ้าหน้าที่" (เข้าสู่ระบบเท่านั้น)
│  ├─ student.html          หน้าบ้านนักเรียน: หน้าหลัก การรับสมัคร แบบ อวท.10 แบบ อวท.06 ประวัติการสมัคร โปรไฟล์
│  ├─ dashboard.html        แดชบอร์ด (ใบสมัครรอพิจารณา สมาชิก 10/06 กราฟรายเดือน สรุปตามสาขา/ชมรม)
│  ├─ applications.html     ใบสมัคร / พิจารณา (อนุมัติหลายรายการ ส่งออก CSV พิมพ์)
│  ├─ application-view.html พิจารณาใบสมัคร (อนุมัติ/ไม่อนุมัติ/ส่งกลับ/บันทึกของเจ้าหน้าที่)
│  ├─ members.html          ทะเบียนสมาชิก — ใบสมัครที่อนุมัติแล้ว แยกแท็บ อวท.10 / อวท.06
│  ├─ students.html         นักเรียน / ผู้ใช้งาน (บัญชีหน้าบ้าน)
│  ├─ clubs.html            สาขาวิชา & ชมรมวิชาชีพ
│  ├─ news.html             ประกาศข่าวสาร ที่แสดงในหน้าบ้าน
│  ├─ reports.html          รายงานสรุป (ตามสาขาวิชา ระดับชั้น ชมรม) + ส่งออก CSV
│  ├─ application-settings.html  ตั้งค่าระบบ: เปิด/ปิดรับสมัคร นายทะเบียน เลขที่เอกสาร บันทึกการใช้งาน
│  ├─ users.html            บัญชีเจ้าหน้าที่ สิทธิ์ และสำรองข้อมูล
│  ├─ css/  style.css, avt-paper.css (แบบฟอร์ม อวท. + หน้าบ้าน)
│  └─ js/   api.js, auth.js, layout.js, avt-paper.js (วาดแบบฟอร์ม อวท.10/06),
│           student-app.js (หน้าบ้าน) และไฟล์ JS แยกตามหน้า
├─ backend/
│  ├─ app.py                สร้าง Flask app, ลงทะเบียน API, เสิร์ฟ frontend
│  ├─ config.py             อ่านค่าตั้งค่าจากไฟล์ .env
│  ├─ migrate_to_postgres.py  ย้ายข้อมูลจาก SQLite เดิมไป PostgreSQL
│  ├─ seed_defaults.py      ข้อมูลพื้นฐานที่สร้างอัตโนมัติ (ตำแหน่ง, ปีปัจจุบัน, admin)
│  ├─ models/               SQLAlchemy models
│  ├─ routes/               REST API แยกตามโมดูล
│  ├─ utils/                JWT/สิทธิ์, ตรวจสอบข้อมูล, ไฟล์, ฟอนต์ไทย
│  ├─ fonts/                Sarabun (สำหรับ PDF)
│  ├─ uploads/              รูปภาพที่อัปโหลด (เก็บ path ในฐานข้อมูล)
│  └─ requirements.txt
├─ database/
│  ├─ schema.sql            SQL Schema (SQLite — เอกสารอ้างอิง)
│  └─ backups/              ไฟล์สำรอง app_*.zip (กดเอง) / auto_*.zip (อัตโนมัติ)
├─ docs/ER-diagram.md       ER Diagram และหลักการออกแบบ
├─ .env                     ไฟล์ตั้งค่า (สร้างอัตโนมัติ — ห้ามขึ้น Git)
└─ .env.example             แม่แบบไฟล์ตั้งค่า
```

---

## 4. Database Schema

ดู ER Diagram ฉบับเต็มที่ [docs/ER-diagram.md](docs/ER-diagram.md) และ SQL ที่ [database/schema.sql](database/schema.sql)

| ตาราง | เก็บข้อมูล |
|---|---|
| `users` | บัญชีเจ้าหน้าที่, รหัสผ่าน bcrypt, บทบาท, ชมรมที่รับผิดชอบ, สิทธิ์, การล็อก/ยกเลิก token |
| `academic_years` | ปีการศึกษา (พ.ศ.), ปีปัจจุบัน |
| `departments` | แผนกวิชา |
| `positions` | ประธาน / รองประธาน / กรรมการ / สมาชิกทั่วไป (+ ผู้บริหาร / กรรมการ / สี) |
| `members` | ข้อมูลส่วนตัว ติดต่อ ข้อมูลสมาชิก ประวัติ และรูปแบบการแสดงผล |
| `member_positions` | ประวัติการดำรงตำแหน่ง — 1 คนมีได้หลายปี (ปีละ 1 ตำแหน่ง) |
| `member_educations` | ประวัติการศึกษา |
| `member_activities` | ผลงาน/รางวัล, กิจกรรม, ประวัติการทำงาน |
| `member_images` | รูปภาพประกอบ |
| `students` | บัญชีนักเรียนหน้าบ้าน + โปรไฟล์ + ลายมือชื่อประจำตัว |
| `applications` | ใบสมัครออนไลน์ อวท.10 / อวท.06 (ข้อมูล ณ วันที่สมัคร ลายมือชื่อ บันทึกของเจ้าหน้าที่ สถานะ) |
| `application_logs` | ความเคลื่อนไหวของใบสมัคร |
| `clubs` | ชมรมวิชาชีพ ประธาน ครูที่ปรึกษา |
| `notifications` / `news` | การแจ้งเตือนนักเรียน / ประกาศข่าวสาร |
| `app_settings` / `activity_logs` | ตั้งค่าการรับสมัคร (1 แถว) / บันทึกการใช้งาน |

**กติกาสำคัญ**
- เลขสมาชิก 10 หลัก ห้ามซ้ำ — ตรวจ 3 ชั้น: JavaScript (รูปแบบ + ถามเซิร์ฟเวอร์แบบทันที), Python, และฐานข้อมูล (`UNIQUE` + `CHECK`)
- เปิด `PRAGMA foreign_keys = ON` ทุกครั้งที่เชื่อมต่อ SQLite (ใช้ตอนรันเทสต์)
- ลบสมาชิก → ลบประวัติตำแหน่ง/การศึกษา/ผลงาน/รูปตามไปด้วย (CASCADE) และลบไฟล์รูปออกจาก `uploads/`
- ลบตำแหน่ง/ปีการศึกษา/แผนกที่ยังถูกใช้งานไม่ได้

---

## 5. REST API

ทุก endpoint (ยกเว้น login) ต้องส่ง header `Authorization: Bearer <token>`
ตอบกลับเป็น JSON รูปแบบ `{ "success": true, ... }` หรือ `{ "success": false, "message": "...", "errors": {...} }`

### Auth
| Method | Path | คำอธิบาย |
|---|---|---|
| POST | `/api/auth/login` | `{username, password}` → `{token, user, must_change_password}` (ผิด 5 ครั้งติดกัน ล็อก 15 นาที → 423) |
| GET | `/api/auth/me` | ข้อมูลผู้ใช้และสิทธิ์ปัจจุบัน |
| POST | `/api/auth/logout` | ออกจากระบบ `{all: true}` = ยกเลิกทุกอุปกรณ์ |
| POST | `/api/auth/change-password` | `{old_password, new_password}` → token ใหม่ (token เดิมทุกเครื่องใช้ไม่ได้) |
| POST | `/api/auth/forgot-password` | `{account: staff\|student, identifier}` ส่งลิงก์รีเซ็ตทางอีเมล (ถ้าตั้ง SMTP) |
| POST | `/api/auth/reset-password` | `{token, password}` ตั้งรหัสผ่านใหม่จากลิงก์ (ใช้ได้ครั้งเดียว 30 นาที) |
| GET | `/api/health` | ตรวจสถานะเซิร์ฟเวอร์และฐานข้อมูล (ไม่ต้อง Login) |

**รหัสผ่าน:** อย่างน้อย 8 ตัวอักษร มีทั้งตัวอักษรภาษาอังกฤษและตัวเลข ไม่ซ้ำชื่อผู้ใช้ (ใช้กับทั้งเจ้าหน้าที่และนักเรียน)
**Session:** token มี `ver` ผูกกับบัญชี — เปลี่ยนรหัสผ่าน ถูกระงับ หรือ "ออกจากระบบทุกอุปกรณ์" ทำให้ token เดิมใช้ไม่ได้ทันที
บัญชีที่ได้รหัสผ่านชั่วคราว (สร้างใหม่/ถูกรีเซ็ต) จะได้ 403 `password_change_required` จนกว่าจะเปลี่ยนรหัสผ่าน
**หลายบัญชีพร้อมกัน:** เว็บเก็บ token แยกตามแท็บ เปิดคนละบัญชีคนละแท็บได้ ออกจากระบบแท็บหนึ่งไม่กระทบบัญชีอื่น

### Dashboard / ข้อมูลประกอบ
| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/dashboard?year_id=` | สถิติรวม, จำนวนต่อปี, ต่อตำแหน่ง, ต่อสถานะ/แผนก, ข้อมูลไม่ครบ |
| GET | `/api/meta` | ปีการศึกษา ตำแหน่ง แผนก สถานะ ระดับชั้น รูปแบบการแสดงผล |

### ทะเบียนสมาชิกเดิม (API เดิม ไม่มีหน้าจอแล้ว · สิทธิ์ `members.view` / `members.edit` / `members.delete`)
| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/members` | รายการ/สืบค้น: `q, name, member_no, year_id, position_id, department_id, status, level, incomplete, sort, order, page, per_page` |
| GET | `/api/members/<id>` | ข้อมูลและประวัติเต็ม |
| POST | `/api/members` | เพิ่มสมาชิก — `multipart/form-data`: `data` (JSON), `photo` (ไฟล์), `gallery` (หลายไฟล์) |
| PUT | `/api/members/<id>` | แก้ไขสมาชิก (รูปแบบเดียวกับ POST) |
| DELETE | `/api/members/<id>` | ลบสมาชิก |
| POST | `/api/members/bulk` | `{ids, action: "delete" \| "status", status}` |
| PATCH | `/api/members/<id>/status` | เปลี่ยนสถานะ/ตรวจสอบ `{status}` |
| PATCH | `/api/members/<id>/template` | เลือกรูปแบบการแสดงประวัติ `{profile_template}` |
| GET | `/api/members/check-number?member_no=&exclude_id=` | ตรวจเลขสมาชิกซ้ำ |
| GET | `/api/members/next-number?year=` | เลขสมาชิกถัดไป (ปี พ.ศ. + ลำดับ 6 หลัก) |
| POST | `/api/members/<id>/images` | เพิ่มรูปภาพประกอบ (`images`) |
| DELETE | `/api/members/<id>/images/<image_id>` | ลบรูปภาพประกอบ |

ตัวอย่าง `data` สำหรับเพิ่มสมาชิก:
```json
{
  "member_no": "2569000027", "prefix": "นาย", "first_name": "ธนพล", "last_name": "ใจดี",
  "academic_year_id": 1, "department_id": 3, "education_level": "ปวช.2", "status": "pending",
  "profile_template": "biography",
  "positions":  [{"academic_year_id": 1, "position_id": 3, "start_date": "2026-05-16"}],
  "educations": [{"level": "ม.3", "institution": "โรงเรียนมีนบุรี", "graduated_year": 2568}],
  "activities": [{"category": "achievement", "title": "แข่งขันทักษะวิชาชีพ", "role": "เหรียญทอง"}]
}
```

### ตั้งค่า (แก้ไขต้องมีสิทธิ์ `settings` · หน้าจอใช้เฉพาะ `/api/departments` ในหน้า "สาขาวิชา & ชมรม")
| Method | Path | คำอธิบาย |
|---|---|---|
| GET / POST | `/api/positions` | รายการ (พร้อมจำนวนในปี `?year_id=`) / เพิ่ม |
| PUT / DELETE | `/api/positions/<id>` | แก้ไข / ลบ |
| GET / POST | `/api/years` | รายการ (พร้อมจำนวนสมาชิก) / เพิ่ม |
| PUT / DELETE | `/api/years/<id>` | แก้ไข / ลบ |
| POST | `/api/years/<id>/set-current` | ตั้งเป็นปีการศึกษาปัจจุบัน |
| GET / POST | `/api/departments` | รายการ / เพิ่ม |
| PUT / DELETE | `/api/departments/<id>` | แก้ไข / ลบ |
| GET / POST | `/api/options` | ตัวเลือกดรอปดาวน์ของแบบฟอร์มสมัคร (คำนำหน้า เพศ กรุ๊ปเลือด ระดับชั้น ระดับสมาชิก) / เพิ่ม |
| PUT / DELETE | `/api/options/<id>` | แก้ไข / ลบ ตัวเลือก |
| POST | `/api/options/reorder` | จัดลำดับตัวเลือก |
| GET / POST | `/api/address/provinces` · `districts` · `subdistricts` | รายการ / เพิ่ม จังหวัด อำเภอ ตำบล (ตำบลมีรหัสไปรษณีย์) |
| PUT / DELETE | `/api/address/provinces/<id>` · `districts/<id>` · `subdistricts/<id>` | แก้ไข / ลบ |

### รายงานทะเบียนเดิม (API เดิม · สิทธิ์ `reports`) — รายงานสรุปปัจจุบันใช้ `/api/applications/summary`
| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/reports/members?year_id=&position_id=&department_id=&status=&format=json\|xlsx\|pdf` | รายงานรายชื่อ / ส่งออกไฟล์ |
| GET | `/api/reports/summary?year_id=` | ตารางสรุป ตำแหน่ง × แผนกวิชา |

### ผู้ใช้งาน (สิทธิ์ `users`) และสำรองข้อมูล (สิทธิ์ `backup`)
| Method | Path | คำอธิบาย |
|---|---|---|
| GET / POST | `/api/users` | รายการ (`q`, `role`, `status`) / เพิ่มผู้ใช้ (ไม่ส่ง password = สุ่มรหัสชั่วคราว) |
| PUT / DELETE | `/api/users/<id>` | แก้ไขข้อมูล บทบาท ชมรม สิทธิ์ สถานะ / ลบ |
| POST | `/api/users/<id>/reset-password` `unlock` `revoke` | ออกรหัสชั่วคราว / ปลดล็อก / บังคับออกจากระบบทุกอุปกรณ์ |
| GET | `/api/users/permissions` | รายการสิทธิ์ บทบาท สิทธิ์เริ่มต้นตามบทบาท และรายชื่อชมรม |
| GET / POST | `/api/backups` | รายการไฟล์สำรองและผลสำรองอัตโนมัติ / สำรองฐานข้อมูลและรูปตอนนี้ |
| GET / DELETE | `/api/backups/<name>` | ดาวน์โหลด / ลบไฟล์สำรอง |
| GET | `/api/files/<path>?token=` | เปิดรูปภาพที่อัปโหลด (ต้องมี token) |

### หน้าบ้านนักเรียน (`/api/portal`, token แยกจากเจ้าหน้าที่)
| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/portal/public` | สถานะเปิดรับสมัคร + ประกาศที่ปักหมุด (ไม่ต้อง Login) |
| POST | `/api/portal/register` / `/api/portal/login` | สมัครใช้งาน / เข้าสู่ระบบ (ชื่อผู้ใช้งาน หรือรหัสนักศึกษา) |
| POST | `/api/portal/register/check` | ตรวจข้อมูลซ้ำ/รูปแบบก่อนสมัคร (รหัสนักศึกษา ชื่อผู้ใช้ อีเมล) |
| POST | `/api/portal/logout` / `/api/portal/change-password` | ออกจากระบบ / เปลี่ยนรหัสผ่าน |
| POST | `/api/portal/reset-password` | ลืมรหัสผ่าน (ไม่ต้องใช้อีเมล): `{student_code, national_id, password, password2}` รหัสนักศึกษาและเลขบัตรต้องตรงกับบัญชีเดียวกัน |
| GET | `/api/portal/me` / `/api/portal/meta` | บัญชี + แจ้งเตือนที่ยังไม่อ่าน / ข้อมูลประกอบฟอร์ม |
| PUT | `/api/portal/profile` / `/api/portal/avatar` | บันทึกโปรไฟล์ (รวมลายเซ็น) / รูปโปรไฟล์ |
| GET / POST | `/api/portal/applications` | ใบสมัครของฉัน / สร้างแบบร่าง |
| GET / PUT / DELETE | `/api/portal/applications/<id>` | ดู / แก้ไขแบบร่าง / ลบแบบร่าง |
| POST | `/api/portal/applications/<id>/submit` | ยืนยันการสมัคร (ล็อกข้อมูล ออกเลขที่) |
| GET / POST | `/api/portal/notifications` / `.../read` | การแจ้งเตือน / อ่านแล้ว |

### ใบสมัครออนไลน์ (สิทธิ์ `applications`)
| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/applications` | รายการ + จำนวนแยกสถานะ (`status`, `type`, `major`, `club`, `q`) |
| GET | `/api/applications/stats` / `summary` / `export` | สถิติ Dashboard / สรุปตามสาขา-ระดับชั้น / CSV |
| GET / DELETE | `/api/applications/<id>` | ดู (พร้อมเลขทะเบียนที่เสนอ) / ลบ |
| POST | `/api/applications/<id>/approve` `reject` `return` `unapprove` `reconsider` `leave` | การพิจารณา |
| POST | `/api/applications/bulk-approve` | อนุมัติหลายรายการ `{ids}` |
| PUT | `/api/applications/<id>/officer` / `note` | บันทึกของเจ้าหน้าที่ / หมายเหตุภายใน |
| GET / POST / PUT / DELETE | `/api/clubs`, `/api/news`, `/api/students` | ชมรม / ประกาศ / บัญชีนักเรียน (`/api/students/<id>/reset-password`) |
| GET / PUT | `/api/app-settings` | ตั้งค่าการรับสมัคร (สิทธิ์ `applications` หรือ `settings`) |
| GET / DELETE | `/api/activity-logs` | บันทึกการใช้งาน |

### บทบาทและสิทธิ์การเข้าถึง

มี 2 บทบาท — นายทะเบียนกำหนด **ขอบเขตใบสมัคร** (`form_scope`) ได้ 3 แบบ

| บทบาท (`role`) | `form_scope` | ขอบเขต |
|---|---|---|
| `superadmin` ADMIN | – | ทุกสิทธิ์ · คนเดียวที่จัดการบัญชีเจ้าหน้าที่ สำรองข้อมูล และลบทะเบียนสมาชิกได้ |
| `registrar` นายทะเบียน | `all` | ใบสมัคร อวท.10 + อวท.06 ทุกชมรม ทะเบียนสมาชิก นักเรียน ประกาศ ตั้งค่าการรับสมัคร รายงาน |
| `registrar` นายทะเบียน | `10` | เหมือนด้านบน แต่เห็น/พิจารณาเฉพาะใบสมัคร อวท.10 |
| `registrar` นายทะเบียน | `06` | **เฉพาะใบสมัคร อวท.06** (+ รายงาน) — ถ้าระบุ `club_id` จะจำกัดเฉพาะชมรมนั้น · ไม่เห็นบัญชีนักเรียน ประกาศ ตั้งค่า หรือทะเบียนสมาชิก และใช้ลายมือชื่ออิเล็กทรอนิกส์ไม่ได้ |

สิทธิ์ถูกคำนวณจากบทบาทและขอบเขตอัตโนมัติ (ไม่ต้องติ๊กสิทธิ์รายข้อ) และตรวจที่เซิร์ฟเวอร์ทุกคำขอ
ฐานข้อมูลเก่าที่มีบทบาท `admin` / `org_registrar` / `staff` จะถูกแปลงเป็น `registrar` ขอบเขต `all` และ `club_registrar` เป็น `registrar` ขอบเขต `06` อัตโนมัติเมื่อเริ่มระบบ

---

## 6. หมายเหตุ

- **ระบบเหลือเฉพาะแบบ อวท.10 และ อวท.06**: หน้าจอรับสมาชิกใหม่ ตำแหน่ง คณะกรรมการ (อวท.09) การเลือกตั้ง (อวท.08) และปีการศึกษา ถูกนำออกจากหน้าจอแล้ว ตาราง/API เดิม (`members`, `positions`, `academic_years` ฯลฯ) ยังเก็บไว้เพื่อไม่ให้ข้อมูลเก่าสูญหาย และใบสมัคร อวท.10 ที่อนุมัติยังเชื่อมกับตาราง `members` ตามเดิม
- เปิดหน้าเว็บผ่าน Flask (พอร์ต 5000) เพื่อใช้ origin เดียวกัน หากเปิดผ่าน VS Code Live Server (พอร์ต 5500) ระบบจะเรียก API ที่ `http://127.0.0.1:5000` ให้อัตโนมัติ
- Chart.js และฟอนต์ Google โหลดจาก CDN ถ้าเครื่องออฟไลน์ แดชบอร์ดจะแสดงเป็นแท่งแนวนอนแทนกราฟ
- PDF ใช้ฟอนต์ใน `backend/fonts/` (Sarabun) ถ้าไม่มีจะใช้ฟอนต์ไทยของระบบ (Leelawadee/Tahoma บน Windows, Noto Sans Thai/Loma บน Linux)
# Member-Management-Minburi-Technical-College
