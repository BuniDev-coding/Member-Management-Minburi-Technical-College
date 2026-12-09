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
| Database | SQLite (`database/app.db`) ผ่าน Flask-SQLAlchemy ย้ายไป PostgreSQL/MySQL ได้ |
| รายงาน | openpyxl (Excel), reportlab + ฟอนต์ Sarabun (PDF ภาษาไทย) |

---

## 1. การติดตั้ง

ต้องมี **Python 3.10 ขึ้นไป**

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

ฐานข้อมูลจะถูกสร้างอัตโนมัติเมื่อรันระบบครั้งแรก (พร้อมข้อมูลจังหวัด/อำเภอ/ตำบล/รหัสไปรษณีย์ทั้งประเทศ และบัญชี `admin`)

## 2. การรันระบบ

```bash
cd backend
python app.py
```

เปิดเบราว์เซอร์ที่ **http://127.0.0.1:5000**

บน Windows ดับเบิลคลิก `run.bat` ได้เลย (สคริปต์จะสร้าง venv, ติดตั้งแพ็กเกจ, และเปิดเซิร์ฟเวอร์ให้)

### บัญชีเริ่มต้น

| ชื่อผู้ใช้ | รหัสผ่าน | บทบาท |
|---|---|---|
| `admin` | `admin1234` | ผู้ดูแลระบบสูงสุด (ทุกสิทธิ์) |

> ⚠️ **เปลี่ยนรหัสผ่านทันทีหลังติดตั้ง** (เมนูโปรไฟล์มุมขวาบน → เปลี่ยนรหัสผ่าน) (ไฟล์ `.env` สุ่ม `SECRET_KEY` ให้แล้วตอนรันครั้งแรก)

### คำสั่งที่ใช้บ่อย

| คำสั่ง | ผล |
|---|---|
| `sqlite3 database/app.db < database/schema.sql` | สร้างฐานข้อมูลเปล่าจาก SQL (ไม่บังคับ ระบบสร้างตารางเองเมื่อรันครั้งแรก) |

### ไฟล์ตั้งค่า `.env`

ค่าตั้งค่าทั้งหมดอยู่ในไฟล์ **`.env`** ที่โฟลเดอร์หลักของโปรเจกต์
- รันครั้งแรกถ้ายังไม่มีไฟล์ ระบบจะสร้างจาก [.env.example](.env.example) ให้อัตโนมัติ และ**สุ่ม `SECRET_KEY` ให้**
- แก้ค่าแล้วต้องรีสตาร์ตเซิร์ฟเวอร์
- **ห้ามนำ `.env` ขึ้น Git หรือส่งต่อ** (อยู่ใน `.gitignore` แล้ว) ให้ใช้ `.env.example` เป็นแม่แบบแทน

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `SECRET_KEY` | (สุ่มให้ตอนสร้างไฟล์) | กุญแจเซ็น token — ถ้าเปลี่ยน ผู้ใช้ทุกคนต้อง login ใหม่ |
| `JWT_EXPIRES_HOURS` | `8` | อายุการเข้าสู่ระบบ (ชั่วโมง) |
| `DATABASE_URL` | `sqlite:///database/app.db` | ที่อยู่ฐานข้อมูล (path สัมพัทธ์นับจากโฟลเดอร์หลัก) |
| `HOST` / `PORT` | `127.0.0.1` / `5000` | ที่อยู่เซิร์ฟเวอร์ (ให้เครื่องอื่นใน LAN เข้าได้ใช้ `HOST=0.0.0.0`) |
| `FLASK_DEBUG` | `0` | `1` = โหมดพัฒนา, `0` = ใช้งานจริง |
| `CORS_ORIGINS` | `*` | โดเมนที่เรียก API ได้ กรณีเปิด frontend แยกพอร์ต (คั่นด้วย `,`) |
| `UPLOAD_FOLDER` / `BACKUP_FOLDER` | `backend/uploads` / `database/backups` | โฟลเดอร์รูปภาพ / ไฟล์สำรอง |
| `MAX_UPLOAD_MB` / `MAX_REQUEST_MB` | `5` / `20` | ขนาดรูปสูงสุดต่อไฟล์ / ขนาดรวมต่อการบันทึก 1 ครั้ง |
| `ORG_NAME` | ชื่อองค์การ | ชื่อหัวรายงาน Excel/PDF |

ค่าที่ตั้งเป็น environment variable ของระบบปฏิบัติการ (เช่นบนเซิร์ฟเวอร์จริง) จะมีผลเหนือค่าในไฟล์ `.env`

### ย้ายไป PostgreSQL / MySQL

แก้ `DATABASE_URL` ในไฟล์ `.env` แล้วติดตั้งไดรเวอร์:

```bash
pip install psycopg2-binary   # postgresql+psycopg2://user:pass@localhost:5432/managemember
pip install PyMySQL           # mysql+pymysql://user:pass@localhost:3306/managemember?charset=utf8mb4
```

โค้ดทั้งหมดใช้ SQLAlchemy จึงไม่ต้องแก้ส่วนอื่น (ปุ่มสำรองข้อมูลในระบบรองรับเฉพาะ SQLite ฐานข้อมูลอื่นให้ใช้ `pg_dump` / `mysqldump`)

### ใช้งานจริง (Production)

```bash
pip install waitress
cd backend
waitress-serve --host=0.0.0.0 --port=5000 app:app
```

ก่อนใช้งานจริงตรวจในไฟล์ `.env` ว่า `FLASK_DEBUG=0` และ `SECRET_KEY` เป็นค่าสุ่มยาว ๆ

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
│  ├─ seed_defaults.py      ข้อมูลพื้นฐานที่สร้างอัตโนมัติ (ตำแหน่ง, ปีปัจจุบัน, admin)
│  ├─ models/               SQLAlchemy models
│  ├─ routes/               REST API แยกตามโมดูล
│  ├─ utils/                JWT/สิทธิ์, ตรวจสอบข้อมูล, ไฟล์, ฟอนต์ไทย
│  ├─ fonts/                Sarabun (สำหรับ PDF)
│  ├─ uploads/              รูปภาพที่อัปโหลด (เก็บ path ในฐานข้อมูล)
│  └─ requirements.txt
├─ database/
│  ├─ schema.sql            SQL Schema (SQLite)
│  ├─ app.db                สร้างอัตโนมัติเมื่อรันครั้งแรก
│  └─ backups/              ไฟล์สำรอง app_YYYYMMDD_HHMMSS.db
├─ docs/ER-diagram.md       ER Diagram และหลักการออกแบบ
├─ .env                     ไฟล์ตั้งค่า (สร้างอัตโนมัติ — ห้ามขึ้น Git)
└─ .env.example             แม่แบบไฟล์ตั้งค่า
```

---

## 4. Database Schema

ดู ER Diagram ฉบับเต็มที่ [docs/ER-diagram.md](docs/ER-diagram.md) และ SQL ที่ [database/schema.sql](database/schema.sql)

| ตาราง | เก็บข้อมูล |
|---|---|
| `users` | บัญชี Admin, รหัสผ่าน bcrypt, บทบาท, สิทธิ์ |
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
- เปิด `PRAGMA foreign_keys = ON` ทุกครั้งที่เชื่อมต่อ SQLite
- ลบสมาชิก → ลบประวัติตำแหน่ง/การศึกษา/ผลงาน/รูปตามไปด้วย (CASCADE) และลบไฟล์รูปออกจาก `uploads/`
- ลบตำแหน่ง/ปีการศึกษา/แผนกที่ยังถูกใช้งานไม่ได้

---

## 5. REST API

ทุก endpoint (ยกเว้น login) ต้องส่ง header `Authorization: Bearer <token>`
ตอบกลับเป็น JSON รูปแบบ `{ "success": true, ... }` หรือ `{ "success": false, "message": "...", "errors": {...} }`

### Auth
| Method | Path | คำอธิบาย |
|---|---|---|
| POST | `/api/auth/login` | `{username, password}` → `{token, user}` |
| GET | `/api/auth/me` | ข้อมูลผู้ใช้และสิทธิ์ปัจจุบัน |
| POST | `/api/auth/change-password` | `{old_password, new_password}` |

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
| GET / POST | `/api/users` | รายการ / เพิ่มผู้ใช้ |
| PUT / DELETE | `/api/users/<id>` | แก้ไข (ส่ง `password` เพื่อรีเซ็ต) / ลบ |
| GET | `/api/users/permissions` | รายการสิทธิ์และสิทธิ์เริ่มต้นตามบทบาท |
| GET / POST | `/api/backups` | รายการไฟล์สำรอง / สำรอง `app.db` ตอนนี้ |
| GET / DELETE | `/api/backups/<name>` | ดาวน์โหลด / ลบไฟล์สำรอง |
| GET | `/api/files/<path>?token=` | เปิดรูปภาพที่อัปโหลด (ต้องมี token) |

### หน้าบ้านนักเรียน (`/api/portal`, token แยกจากเจ้าหน้าที่)
| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/portal/public` | สถานะเปิดรับสมัคร + ประกาศที่ปักหมุด (ไม่ต้อง Login) |
| POST | `/api/portal/register` / `/api/portal/login` | สมัครใช้งาน / เข้าสู่ระบบ |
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

### สิทธิ์การเข้าถึง

| สิทธิ์ | superadmin | admin | staff |
|---|:-:|:-:|:-:|
| `members.view` ดู/สืบค้น | ✓ | ✓ | ✓ |
| `members.edit` เพิ่ม/แก้ไข | ✓ | ✓ | |
| `members.delete` ลบ | ✓ | ✓ | |
| `settings` ตั้งค่าระบบ / สาขาวิชา | ✓ | ✓ | |
| `reports` รายงาน | ✓ | ✓ | ✓ |
| `backup` สำรองข้อมูล | ✓ | ✓ | |
| `users` จัดการผู้ใช้ | ✓ | | |
| `applications` ใบสมัครออนไลน์/ชมรม/ประกาศ/บัญชีนักเรียน | ✓ | ✓ | |

สิทธิ์ข้างต้นเป็นค่าเริ่มต้น ปรับรายบุคคลได้ในหน้า "บัญชีเจ้าหน้าที่"

---

## 6. หมายเหตุ

- **ระบบเหลือเฉพาะแบบ อวท.10 และ อวท.06**: หน้าจอรับสมาชิกใหม่ ตำแหน่ง คณะกรรมการ (อวท.09) การเลือกตั้ง (อวท.08) และปีการศึกษา ถูกนำออกจากหน้าจอแล้ว ตาราง/API เดิม (`members`, `positions`, `academic_years` ฯลฯ) ยังเก็บไว้เพื่อไม่ให้ข้อมูลเก่าสูญหาย และใบสมัคร อวท.10 ที่อนุมัติยังเชื่อมกับตาราง `members` ตามเดิม
- เปิดหน้าเว็บผ่าน Flask (พอร์ต 5000) เพื่อใช้ origin เดียวกัน หากเปิดผ่าน VS Code Live Server (พอร์ต 5500) ระบบจะเรียก API ที่ `http://127.0.0.1:5000` ให้อัตโนมัติ
- Chart.js และฟอนต์ Google โหลดจาก CDN ถ้าเครื่องออฟไลน์ แดชบอร์ดจะแสดงเป็นแท่งแนวนอนแทนกราฟ
- PDF ใช้ฟอนต์ใน `backend/fonts/` (Sarabun) ถ้าไม่มีจะใช้ฟอนต์ไทยของระบบ (Leelawadee/Tahoma บน Windows, Noto Sans Thai/Loma บน Linux)
# Member-Management-Minburi-Technical-College
