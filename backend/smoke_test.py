"""ทดสอบระบบหลังติดตั้ง (Smoke test) — ตรวจว่าเว็บ ฐานข้อมูล และ API หลักทำงาน

ใช้กับระบบที่รันอยู่แล้ว (ไม่สร้าง/แก้ไขข้อมูลใด ๆ):
    python smoke_test.py                          # http://127.0.0.1:5000
    python smoke_test.py https://avt.example.ac.th
    docker compose exec app python smoke_test.py  # ภายในคอนเทนเนอร์

ถ้าต้องการทดสอบการเข้าสู่ระบบด้วย ให้ตั้ง SMOKE_USER / SMOKE_PASSWORD (บัญชีเจ้าหน้าที่ที่ใช้งานได้)
คืนค่า exit code 0 = ผ่านทั้งหมด, 1 = มีรายการไม่ผ่าน
"""
import json
import os
import sys
import urllib.error
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("SMOKE_URL", "http://127.0.0.1:5000")).rstrip("/")
results = []


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if r.headers.get_content_type() == "application/json" else raw)
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read())
        except ValueError:
            return e.code, {}


def check(name, ok, detail=""):
    results.append(ok)
    print(f"  [{'ผ่าน' if ok else 'ไม่ผ่าน'}] {name}{' — ' + detail if detail else ''}")


def main():
    print(f"ทดสอบระบบที่ {BASE}")
    try:
        st, d = call("GET", "/api/health")
    except OSError as e:
        print(f"  [ไม่ผ่าน] เชื่อมต่อเซิร์ฟเวอร์ไม่ได้: {e}")
        return 1
    check("เซิร์ฟเวอร์และฐานข้อมูล (/api/health)", st == 200 and d.get("status") == "ok", f"database={d.get('database')}")
    st, body = call("GET", "/")
    check("หน้าเว็บหลัก (index.html)", st == 200 and b"<html" in (body if isinstance(body, bytes) else b""))
    st, d = call("GET", "/api/portal/public")
    check("ข้อมูลสาธารณะหน้าบ้าน", st == 200 and d.get("success") is True)
    st, d = call("GET", "/api/members")
    check("API หลังบ้านต้อง login ก่อน", st == 401)
    st, d = call("POST", "/api/auth/login", {"username": "__smoke_no_user__", "password": "x"})
    check("ปฏิเสธบัญชีที่ไม่มีอยู่", st == 401)
    st, d = call("GET", "/api/files/../../.env")
    check("ป้องกันการอ่านไฟล์นอกโฟลเดอร์", st in (401, 404))

    user, pw = os.environ.get("SMOKE_USER"), os.environ.get("SMOKE_PASSWORD")
    if user and pw:
        st, d = call("POST", "/api/auth/login", {"username": user, "password": pw})
        ok = st == 200 and d.get("token")
        check(f"เข้าสู่ระบบด้วย {user}", bool(ok), d.get("message", "") if not ok else "")
        if ok:
            st, me = call("GET", "/api/auth/me", token=d["token"])
            check("อ่านข้อมูลบัญชี (/api/auth/me)", st == 200 or (st == 403 and me.get("code") == "password_change_required"))
            call("POST", "/api/auth/logout", {}, token=d["token"])
    else:
        print("  (ข้ามการทดสอบเข้าสู่ระบบ — ตั้ง SMOKE_USER / SMOKE_PASSWORD เพื่อทดสอบ)")

    passed = sum(results)
    print(f"สรุป: ผ่าน {passed}/{len(results)} รายการ")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
