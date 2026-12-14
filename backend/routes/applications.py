"""API หลังบ้าน: พิจารณาใบสมัครออนไลน์ ชมรมวิชาชีพ ประกาศ บัญชีนักเรียน และตั้งค่าการรับสมัคร

GET    /api/applications                    รายการ (q, type, status|returned, major, level, page, per_page)
GET    /api/applications/stats              ภาพรวมสำหรับ Dashboard
GET    /api/applications/summary            รายงานสรุปตามสาขาวิชา / ระดับชั้น / ชมรม
GET    /api/applications/export             ส่งออก CSV ตามตัวกรอง
GET    /api/applications/<id>               รายละเอียด
POST   /api/applications/<id>/approve       อนุมัติและขึ้นทะเบียน
POST   /api/applications/bulk-approve       อนุมัติหลายรายการ {ids}
POST   /api/applications/<id>/reject        ไม่อนุมัติ {reason}
POST   /api/applications/<id>/return        ส่งกลับให้แก้ไข {note}
POST   /api/applications/<id>/unapprove     ยกเลิกการอนุมัติ
POST   /api/applications/<id>/reconsider    นำกลับมาพิจารณาใหม่
POST   /api/applications/<id>/leave         บันทึก/ยกเลิกพ้นสภาพ {reason, date}
PUT    /api/applications/<id>/officer       แก้ไข "บันทึกของเจ้าหน้าที่"
PUT    /api/applications/<id>/note          หมายเหตุภายใน
DELETE /api/applications/<id>

GET|POST /api/clubs · PUT|DELETE /api/clubs/<id> · GET /api/clubs/<id>/members
GET|POST /api/news  · PUT|DELETE /api/news/<id>
GET /api/students · PUT|DELETE /api/students/<id> · POST /api/students/<id>/reset-password
GET|PUT /api/app-settings · GET|DELETE /api/activity-logs
"""
import csv
import io
from datetime import date, datetime, timedelta

from flask import Blueprint, Response, g, jsonify, request
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError

from models import (db, Application, AppSetting, Club, Department, News, Student, ActivityLog, Notification,
                    FormOption, APP_STATUSES, MEMBER_LEVELS, NEWS_TYPES)
from utils.applications import notify, activity, link_member, reg_no_taken, suggest_reg_no, clean_image
from utils.auth import (error, login_required, permission_required, org_wide_required, scope_applications,
                        can_access_application, club_scope)
from utils.security import temp_password, digits_only, national_id_problem, hash_national_id
from utils.validators import ValidationError, clean_str, parse_bool, parse_date, parse_int, EMAIL_RE

bp = Blueprint("applications", __name__, url_prefix="/api")
PERM = "applications"


def _me():
    return g.user.full_name or g.user.username


def _app(aid):
    a = db.get_or_404(Application, aid, description="ไม่พบใบสมัคร")
    if not can_access_application(a):   # นอกขอบเขตชมรมของนายทะเบียนชมรม → ทำเหมือนไม่มี
        from flask import abort
        abort(404, description="ไม่พบใบสมัคร")
    return a


def _scoped():
    return scope_applications(Application.query)


def _ok(a, message):
    return jsonify({"success": True, "message": message, "item": a.to_dict(AppSetting.get(), staff=True)})


# =====================================================================
# ใบสมัคร
# =====================================================================
def _filtered(args):
    q = _scoped()
    t, st = args.get("type"), args.get("status")
    if t in ("10", "06"):
        q = q.filter(Application.form_type == t)
    if st == "returned":
        q = q.filter(Application.status == "draft", Application.return_note.isnot(None))
    elif st in APP_STATUSES:
        q = q.filter(Application.status == st)
    for key, col in (("major", Application.major_name), ("level", Application.level), ("club", Application.club_name)):
        if clean_str(args.get(key)):
            q = q.filter(col == args[key].strip())
    if args.get("left") == "1":
        q = q.filter(Application.leave_reason.isnot(None), Application.leave_reason != "")
    elif args.get("left") == "0":
        q = q.filter(or_(Application.leave_reason.is_(None), Application.leave_reason == ""))
    text = clean_str(args.get("q"))
    if text:
        like = f"%{text}%"
        q = q.filter(or_(Application.first_name.ilike(like), Application.last_name.ilike(like),
                         (Application.first_name + " " + Application.last_name).ilike(like),
                         Application.student_code.ilike(like), Application.app_no.ilike(like),
                         Application.club_name.ilike(like), Application.officer.ilike(like)))
    return q.order_by(Application.submitted_at.is_(None), Application.submitted_at.desc(),
                      Application.updated_at.desc())


@bp.get("/applications")
@permission_required(PERM)
def list_apps():
    q = _filtered(request.args)
    page = max(parse_int(request.args.get("page")) or 1, 1)
    per = min(max(parse_int(request.args.get("per_page")) or 15, 1), 200)
    total = q.count()
    items = [a.to_summary() for a in q.offset((page - 1) * per).limit(per)]
    counts = {s: _scoped().filter(Application.status == s).count() for s in APP_STATUSES}
    counts["returned"] = _scoped().filter(Application.status == "draft", Application.return_note.isnot(None)).count()
    counts["all"] = _scoped().count()
    majors = sorted({m for (m,) in scope_applications(db.session.query(Application.major_name)).distinct() if m})
    clubs = sorted({c for (c,) in scope_applications(db.session.query(Application.club_name)).distinct() if c})
    return jsonify({"success": True, "items": items, "total": total, "page": page, "per_page": per,
                    "pages": (total + per - 1) // per, "counts": counts, "majors": majors, "clubs": clubs,
                    "scope_club_id": club_scope()})


@bp.get("/applications/stats")
@login_required
def stats():
    A = _scoped()
    c = {s: A.filter(Application.status == s).count() for s in APP_STATUSES}
    # รายชื่อผู้สมัคร (ข้อมูลส่วนบุคคล) แสดงเฉพาะผู้มีสิทธิ์พิจารณาใบสมัคร — ที่เหลือเห็นเฉพาะตัวเลข
    pending = (A.filter(Application.status == "submitted").order_by(Application.submitted_at).limit(7).all()
               if g.user.has_permission(PERM) else [])
    today = date.today()
    months = []
    for i in range(11, -1, -1):
        y, m = today.year, today.month - i
        while m <= 0:
            m += 12
            y -= 1
        start = datetime(y, m, 1)
        end = datetime(y + (m == 12), m % 12 + 1, 1)
        months.append({"y": y, "m": m, "n": A.filter(Application.submitted_at >= start,
                                                     Application.submitted_at < end).count()})
    return jsonify({"success": True, "counts": c, "pending": [a.to_summary() for a in pending], "months": months,
                    "students": Student.query.count() if g.user.org_wide else None,
                    "settings": AppSetting.get().to_dict(private=False)})


@bp.get("/applications/summary")
@permission_required(PERM, "reports")
def summary():
    rows = _scoped().all()
    keys = [("10", "submitted"), ("10", "approved"), ("10", "rejected"), ("06", "submitted"), ("06", "approved")]

    def group(attr, labels):
        out = []
        for lab in labels:
            sub = [a for a in rows if getattr(a, attr) == lab]
            out.append({"label": lab, "cells": [sum(1 for a in sub if a.form_type == t and a.status == s)
                                                for t, s in keys],
                        "total": sum(1 for a in sub if a.status != "draft")})
        return out
    majors = sorted({a.major_name for a in rows if a.major_name} | {d.name for d in Department.query})
    levels = FormOption.names("education_level")
    club_q = Club.query if club_scope() is None else Club.query.filter(Club.id == club_scope())
    clubs = sorted({a.club_name for a in rows if a.club_name} | {c.name for c in club_q})
    decided = sum(1 for a in rows if a.status in ("approved", "rejected"))
    applied = {a.student_id for a in rows if a.status != "draft"}
    st = AppSetting.get()
    return jsonify({
        "success": True,
        "college": st.college_name, "registrar_name": st.registrar_name or "",
        "registrar_position": st.registrar_position or "นายทะเบียนองค์การ",
        "by_major": group("major_name", majors), "by_level": group("level", levels),
        "total": {"cells": [sum(1 for a in rows if a.form_type == t and a.status == s) for t, s in keys],
                  "total": sum(1 for a in rows if a.status != "draft")},
        "clubs": [{"label": cname, "v": sum(1 for a in rows if a.form_type == "06" and a.status == "approved"
                                            and a.club_name == cname)} for cname in clubs],
        "kpi": {
            "submitted": sum(1 for a in rows if a.status != "draft"),
            "members10": sum(1 for a in rows if a.form_type == "10" and a.status == "approved" and not a.leave_reason),
            "members06": sum(1 for a in rows if a.form_type == "06" and a.status == "approved"),
            "pending": sum(1 for a in rows if a.status == "submitted"),
            "rate": round(sum(1 for a in rows if a.status == "approved") / decided * 100) if decided else None,
            "not_applied": (Student.query.filter(Student.id.notin_(applied or [0])).count()
                            if g.user.org_wide else None),
        },
    })


@bp.get("/applications/export")
@permission_required(PERM, "reports")
def export():
    rows = _filtered(request.args).all()
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["แบบฟอร์ม", "เลขที่ใบสมัคร", "สถานะ", "ทะเบียนเลขที่", "คำนำหน้า", "ชื่อ", "นามสกุล", "รหัสนักศึกษา",
                "สาขาวิชา", "สาขางาน", "ระดับชั้น", "ชมรม", "โทรศัพท์", "วันเกิด", "ที่อยู่", "บิดา", "มารดา",
                "ยืนยันเมื่อ", "อนุมัติเมื่อ", "เหตุผล"])
    fmt = lambda v: v.strftime("%d/%m/") + str(v.year + 543) + v.strftime(" %H:%M") if v else ""   # noqa: E731
    for a in rows:
        addr = " ".join(x for x in [a.house_no, a.soi and "ซ." + a.soi, a.road and "ถ." + a.road, a.sub_district,
                                    a.district, a.province, a.postcode] if x)
        bd = f"{a.birth_date.day}/{a.birth_date.month}/{a.birth_date.year + 543}" if a.birth_date else ""
        status = "ส่งกลับแก้ไข" if a.status == "draft" and a.return_note else APP_STATUSES.get(a.status)
        w.writerow([a.code, a.app_no or "", status, a.reg_no(), a.prefix, a.first_name, a.last_name, a.student_code,
                    a.major_name, a.field_name, a.level, a.club_name or "", a.phone, bd, addr, a.father_name,
                    a.mother_name, fmt(a.submitted_at), fmt(a.approved_at), a.reject_reason or a.return_note or ""])
    name = f"applications_{date.today():%Y%m%d}.csv"
    return Response("﻿" + out.getvalue(), mimetype="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{name}"})


PRINT_LIMIT = 500


@bp.get("/applications/print")
@permission_required(PERM)
def print_apps():
    """ใบสมัครฉบับเต็มทุกรายการตามตัวกรองเดียวกับหน้ารายการ — ใช้พิมพ์แบบฟอร์มทีละหลายฉบับ (สูงสุด 500)"""
    q = _filtered(request.args)
    total = q.count()
    if total > PRINT_LIMIT:
        return error(f"รายการตามตัวกรองมี {total} ฉบับ เกินที่พิมพ์ได้ครั้งละ {PRINT_LIMIT} ฉบับ "
                     "กรุณากรองตามสาขาวิชาหรือระดับชั้นเพื่อแบ่งพิมพ์", 422)
    s = AppSetting.get()
    return jsonify({"success": True, "total": total, "items": [a.to_dict(s, staff=True) for a in q]})


@bp.get("/applications/<int:aid>")
@permission_required(PERM)
def get_app(aid):
    a = _app(aid)
    d = a.to_dict(AppSetting.get(), staff=True)
    d["suggest_reg_no"] = suggest_reg_no(a, AppSetting.get())
    club = a.club
    d["club"] = club.to_dict() if club else None
    return jsonify({"success": True, "item": d})


SIGN_MISSING = {
    "me": "ลายมือชื่อของคุณ (ผู้อนุมัติ) — ตั้งที่เมนู “ลายมือชื่อของฉัน”",
    "president": "ชื่อและลายมือชื่อประธานชมรม — เพิ่มที่หน้า “สาขาวิชา & ชมรม”",
    "advisor": "ชื่อและลายมือชื่อครูที่ปรึกษาชมรม — เพิ่มที่หน้า “สาขาวิชา & ชมรม”",
}


def _sign_missing(a):
    """ลายมือชื่อที่ยังขาดก่อนอนุมัติ: ผู้อนุมัติต้องมีลายมือชื่อเสมอ · อวท.06 ต้องมีของประธานและครูที่ปรึกษาชมรม"""
    miss = [] if g.user.signature else ["me"]
    if a.form_type == "06":
        c = a.club
        if not (c and c.president_name and c.president_signature):
            miss.append("president")
        if not (c and c.advisor_name and c.advisor_signature):
            miss.append("advisor")
    return miss


def _sign_error(a, miss):
    return error("ยังอนุมัติไม่ได้ — ต้องมีลายมือชื่อครบก่อน: " + " · ".join(SIGN_MISSING[k].split(" — ")[0] for k in miss),
                 422, missing=miss, club_id=a.club_id if a.form_type == "06" else None)


def _approve(a, x, s):
    no, reg_date = x["no"], x["date"]
    o = a.off
    if a.form_type == "10":
        o.setdefault("levels", {})[x.get("lvl") or "school"] = {"no": no, "date": reg_date.isoformat()}
    else:
        o.update({"approve": True, "reason": "", "regNo": no, "regDate": reg_date.isoformat()})
        c = a.club   # ชื่อประธาน/ครูที่ปรึกษาจากข้อมูลชมรม (ให้ตรงกับลายมือชื่อที่บันทึกไว้)
        o["president"], o["advisor"] = c.president_name, c.advisor_name
        if x.get("comment") is not None:
            o["comment"] = x["comment"]
        if no == suggest_reg_no(a, s):   # ใช้เลขที่ระบบเสนอ → เลื่อนลำดับถัดไป
            s.reg_seq_06 = (s.reg_seq_06 or 0) + 1
    # ชื่อผู้อนุมัติ (ADMIN/นายทะเบียนที่กดอนุมัติ) ลงในแบบฟอร์มเสมอ — ลายมือชื่อใส่เมื่อเลือก "ลงนาม"
    o["regName"], o["regBy"], o["signed"] = g.user.display_name, g.user.id, True
    a.off = o
    a.freeze_signatures(s)
    now = datetime.now()
    a.status, a.approved_at, a.approved_by, a.updated_at = "approved", now, g.user.id, now
    a.reject_reason, a.return_note = None, None
    a.add_log(f"เจ้าหน้าที่อนุมัติและขึ้นทะเบียน เลขที่ {no}", _me())
    if a.form_type == "10" and x.get("add_member", True):
        link_member(a, no, reg_date, x.get("lvl") or "school", g.user.display_name, g.user.id)
    if x.get("noti", True):
        notify(a.student_id, f"ใบสมัคร {a.label()} ได้รับการอนุมัติแล้ว ทะเบียนเลขที่ {no}", a.id)
    activity(_me(), f"อนุมัติ {a.label()} — {a.full_name}")


@bp.post("/applications/<int:aid>/approve")
@permission_required(PERM)
def approve(aid):
    a, d, s = _app(aid), request.get_json(silent=True) or {}, AppSetting.get()
    if a.status != "submitted":
        return error("อนุมัติได้เฉพาะใบสมัครที่รอพิจารณา", 409)
    no = clean_str(d.get("no"), 30)
    if not no:
        return error("กรุณากรอกทะเบียนเลขที่", 422, errors={"no": "กรุณากรอกทะเบียนเลขที่"})
    if reg_no_taken(a.form_type, no, a.id):
        return error("ทะเบียนเลขที่นี้ถูกใช้แล้ว", 409, errors={"no": "ทะเบียนเลขที่นี้ถูกใช้แล้ว"})
    miss = _sign_missing(a)
    if miss:
        return _sign_error(a, miss)
    lvl = d.get("lvl") or "school"
    if lvl not in MEMBER_LEVELS:
        return error("ระดับสมาชิกไม่ถูกต้อง")
    try:
        reg_date = parse_date(d.get("date")) or date.today()
    except ValidationError:
        return error("วันที่ไม่ถูกต้อง", 422, errors={"date": "วันที่ไม่ถูกต้อง"})
    _approve(a, {"no": no, "date": reg_date, "lvl": lvl,
                 "comment": clean_str(d.get("comment"), 255), "noti": parse_bool(d.get("noti", True)),
                 "add_member": parse_bool(d.get("add_member", True))}, s)
    db.session.commit()
    return _ok(a, "อนุมัติและขึ้นทะเบียนเรียบร้อย")


@bp.post("/applications/bulk-approve")
@permission_required(PERM)
def bulk_approve():
    ids = [parse_int(i) for i in (request.get_json(silent=True) or {}).get("ids") or []]
    s = AppSetting.get()
    rows = _scoped().filter(Application.id.in_([i for i in ids if i]), Application.status == "submitted").all()
    if not g.user.signature:
        return error("ยังอนุมัติไม่ได้ — กรุณาตั้งลายมือชื่อของคุณก่อน (เมนู “ลายมือชื่อของฉัน”)", 422, missing=["me"])
    done, skipped, nosig = 0, [], []
    for a in rows:
        if _sign_missing(a):   # ชมรมยังไม่มีลายมือชื่อประธาน/ครูที่ปรึกษา
            nosig.append(a.label())
            continue
        no = suggest_reg_no(a, s)
        if reg_no_taken(a.form_type, no, a.id):
            skipped.append(a.label())
            continue
        _approve(a, {"no": no, "date": date.today(), "lvl": "school",
                     "comment": "เห็นควรอนุมัติให้เป็นสมาชิกชมรม"}, s)
        db.session.flush()
        done += 1
    db.session.commit()
    msg = f"อนุมัติ {done} รายการแล้ว" + (f" (ข้าม {len(skipped)} รายการ เลขทะเบียนซ้ำ)" if skipped else "") \
        + (f" (ข้าม {len(nosig)} รายการ ชมรมยังไม่มีลายมือชื่อประธาน/ครูที่ปรึกษา)" if nosig else "")
    return jsonify({"success": True, "message": msg, "done": done, "skipped": skipped + nosig})


@bp.post("/applications/<int:aid>/reject")
@permission_required(PERM)
def reject(aid):
    a = _app(aid)
    r = clean_str((request.get_json(silent=True) or {}).get("reason"), 500)
    if not r:
        return error("กรุณาระบุเหตุผล", 422, errors={"reason": "กรุณาระบุเหตุผล"})
    if a.status != "submitted":
        return error("ไม่อนุมัติได้เฉพาะใบสมัครที่รอพิจารณา", 409)
    a.status, a.reject_reason, a.updated_at = "rejected", r, datetime.now()
    if a.form_type == "06":
        o = a.off
        o.update({"approve": False, "reason": r})
        a.off = o
    a.add_log("เจ้าหน้าที่ไม่อนุมัติ: " + r, _me())
    notify(a.student_id, f"ใบสมัคร {a.label()} ไม่ได้รับการอนุมัติ: {r}", a.id)
    activity(_me(), f"ไม่อนุมัติ {a.label()} — {a.full_name}")
    db.session.commit()
    return _ok(a, "บันทึกผลไม่อนุมัติแล้ว")


@bp.post("/applications/<int:aid>/return")
@permission_required(PERM)
def return_app(aid):
    a = _app(aid)
    n = clean_str((request.get_json(silent=True) or {}).get("note"), 500)
    if not n:
        return error("กรุณาระบุสิ่งที่ต้องแก้ไข", 422, errors={"note": "กรุณาระบุสิ่งที่ต้องแก้ไข"})
    if a.status != "submitted":
        return error("ส่งกลับได้เฉพาะใบสมัครที่รอพิจารณา", 409)
    a.status, a.return_note, a.returned_at, a.updated_at = "draft", n, datetime.now(), datetime.now()
    a.add_log("เจ้าหน้าที่ส่งกลับให้แก้ไข: " + n, _me())
    notify(a.student_id, f"ใบสมัคร {a.label()} ถูกส่งกลับให้แก้ไข: {n}", a.id)
    activity(_me(), f"ส่งกลับแก้ไข {a.label()}")
    db.session.commit()
    return _ok(a, "ส่งกลับให้ผู้สมัครแก้ไขแล้ว")


@bp.post("/applications/<int:aid>/unapprove")
@permission_required(PERM)
def unapprove(aid):
    a = _app(aid)
    if a.status != "approved":
        return error("ใบสมัครนี้ยังไม่ได้อนุมัติ", 409)
    a.status, a.approved_at, a.updated_at = "submitted", None, datetime.now()
    if a.form_type == "06":
        o = a.off
        o["approve"] = None
        a.off = o
    a.add_log("เจ้าหน้าที่ยกเลิกการอนุมัติ", _me())
    activity(_me(), f"ยกเลิกการอนุมัติ {a.label()}")
    db.session.commit()
    return _ok(a, "ยกเลิกการอนุมัติแล้ว (ข้อมูลในหน้าสมาชิกยังคงอยู่)")


@bp.post("/applications/<int:aid>/reconsider")
@permission_required(PERM)
def reconsider(aid):
    a = _app(aid)
    if a.status != "rejected":
        return error("ใบสมัครนี้ไม่ได้อยู่ในสถานะไม่อนุมัติ", 409)
    a.status, a.reject_reason, a.updated_at = "submitted", None, datetime.now()
    if a.form_type == "06":
        o = a.off
        o["approve"] = None
        a.off = o
    a.add_log("นำกลับมาพิจารณาใหม่", _me())
    activity(_me(), f"พิจารณาใหม่ {a.label()}")
    db.session.commit()
    return _ok(a, "นำกลับมาพิจารณาใหม่แล้ว")


@bp.post("/applications/<int:aid>/leave")
@permission_required(PERM)
def leave(aid):
    a, d = _app(aid), request.get_json(silent=True) or {}
    if a.status != "approved":
        return error("บันทึกพ้นสภาพได้เฉพาะสมาชิกที่อนุมัติแล้ว", 409)
    r = clean_str(d.get("reason"), 255)
    try:
        dt = parse_date(d.get("date")) if r else None
    except ValidationError:
        return error("วันที่ไม่ถูกต้อง", 422, errors={"date": "วันที่ไม่ถูกต้อง"})
    a.leave_reason, a.leave_date, a.updated_at = r, (dt or date.today()) if r else None, datetime.now()
    a.add_log("บันทึกพ้นสภาพสมาชิก: " + r if r else "ยกเลิกการพ้นสภาพ", _me())
    if r:
        notify(a.student_id, f"สถานะสมาชิก {a.label()}: พ้นสภาพ ({r})", a.id)
    activity(_me(), f"{'พ้นสภาพ' if r else 'ยกเลิกพ้นสภาพ'} {a.full_name}")
    db.session.commit()
    return _ok(a, "บันทึกแล้ว")


@bp.put("/applications/<int:aid>/officer")
@permission_required(PERM)
def save_officer(aid):
    a, d, s = _app(aid), request.get_json(silent=True) or {}, AppSetting.get()
    if a.status == "draft":
        return error("ใบสมัครยังไม่ได้ยืนยัน", 409)
    o = a.off
    try:
        if a.form_type == "10":
            levels = {}
            for k in MEMBER_LEVELS:
                v = (d.get("levels") or {}).get(k) or {}
                no, dt = clean_str(v.get("no"), 30), parse_date(v.get("date"))
                if no or dt:
                    levels[k] = {"no": no or "", "date": dt.isoformat() if dt else ""}
            o["levels"] = levels
            a.leave_reason = clean_str(d.get("leave_reason"), 255)
            a.leave_date = parse_date(d.get("leave_date")) if a.leave_reason else None
        else:
            ap = d.get("approve")
            o["approve"] = True if ap in (True, "1") else False if ap in (False, "0") else None
            for k, ln in (("reason", 255), ("regNo", 30), ("comment", 255), ("comment2", 255),
                          ("president", 150), ("advisor", 150)):
                o[k] = clean_str(d.get(k), ln) or ""
            rd = parse_date(d.get("regDate"))
            o["regDate"] = rd.isoformat() if rd else ""
    except ValidationError:
        return error("วันที่ไม่ถูกต้อง", 422)
    if not o.get("regBy"):   # ยังไม่มีผู้ลงนาม (หรือเป็นข้อมูลเดิม) → ใช้ผู้ที่บันทึกตอนนี้
        o["regName"], o["regBy"] = g.user.display_name, g.user.id
    o["signed"] = parse_bool(d.get("sign"))
    a.off = o
    a.updated_at = datetime.now()
    a.add_log("เจ้าหน้าที่บันทึกข้อมูลส่วน “บันทึกของเจ้าหน้าที่”", _me())
    activity(_me(), f"แก้ไขบันทึกเจ้าหน้าที่ {a.label()}")
    db.session.commit()
    return _ok(a, "บันทึกลงแบบฟอร์มแล้ว")


@bp.put("/applications/<int:aid>/note")
@permission_required(PERM)
def save_note(aid):
    a = _app(aid)
    a.admin_note = clean_str((request.get_json(silent=True) or {}).get("note"))
    db.session.commit()
    return jsonify({"success": True, "message": "บันทึกหมายเหตุแล้ว"})


@bp.delete("/applications/<int:aid>")
@permission_required(PERM)
@org_wide_required
def delete_app(aid):
    a = _app(aid)
    label, name = a.label(), a.full_name
    db.session.delete(a)
    activity(_me(), f"ลบใบสมัคร {label} — {name}")
    db.session.commit()
    return jsonify({"success": True, "message": "ลบใบสมัครแล้ว"})


# =====================================================================
# ชมรมวิชาชีพ
# =====================================================================
@bp.get("/clubs")
@login_required
def list_clubs():
    items = []
    q = Club.query if club_scope() is None else Club.query.filter(Club.id == club_scope())
    for c in q.order_by(Club.name):
        d = c.to_dict()
        d["member_count"] = Application.query.filter_by(form_type="06", status="approved", club_id=c.id).count()
        d["pending_count"] = Application.query.filter_by(form_type="06", status="submitted", club_id=c.id).count()
        items.append(d)
    return jsonify({"success": True, "items": items})


@bp.get("/clubs/<int:cid>/members")
@permission_required(PERM)
def club_members(cid):
    c = db.get_or_404(Club, cid, description="ไม่พบชมรม")
    if club_scope() not in (None, c.id):
        return error("ไม่พบชมรม", 404)
    rows = (Application.query.filter_by(form_type="06", status="approved", club_id=c.id)
            .order_by(Application.approved_at).all())
    return jsonify({"success": True, "club": c.to_dict(), "items": [a.to_summary() for a in rows]})


def _club_leaders(c, d):
    """ชื่อ + ลายมือชื่อประธานชมรม / ครูที่ปรึกษา (ลายมือชื่อเปลี่ยนเฉพาะเมื่อส่งมา, '' = ลบ)"""
    c.advisor_name = clean_str(d.get("advisor_name"), 150)
    c.president_name = clean_str(d.get("president_name"), 150)
    for k in ("advisor_signature", "president_signature"):
        if k in d:
            setattr(c, k, clean_image(d.get(k), k))


def _club_from(c, d):
    if not g.user.club_manager:   # นายทะเบียน อวท.06 ประจำชมรม: แก้ได้เฉพาะประธาน/ครูที่ปรึกษา
        _club_leaders(c, d)
        return
    name = clean_str(d.get("name"), 150)
    if not name:
        raise ValidationError({"name": "กรุณากรอกชื่อชมรม"})
    c.name = name
    dep = db.session.get(Department, parse_int(d.get("department_id")) or 0)
    c.department_id = dep.id if dep else None
    _club_leaders(c, d)
    c.is_active = parse_bool(d.get("is_active", True))


def _save_club(c, is_new):
    try:
        _club_from(c, request.get_json(silent=True) or {})
    except ValidationError as e:
        return error(str(e), 422, errors=e.errors)
    if is_new:
        db.session.add(c)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return error("มีชื่อชมรมนี้อยู่แล้ว", 409, errors={"name": "มีชื่อชมรมนี้อยู่แล้ว"})
    return jsonify({"success": True, "message": "บันทึกชมรมแล้ว", "item": c.to_dict()}), (201 if is_new else 200)


CLUB_FORBIDDEN = "บัญชีนี้ไม่มีสิทธิ์จัดการชมรม (เฉพาะ ADMIN และนายทะเบียนที่ดูแล อวท.06)"


@bp.post("/clubs")
@permission_required(PERM)
def create_club():
    if not g.user.club_manager:
        return error(CLUB_FORBIDDEN, 403)
    return _save_club(Club(), True)


@bp.get("/clubs/<int:cid>")
@permission_required(PERM)
def get_club(cid):
    """ข้อมูลชมรมพร้อมลายมือชื่อ สำหรับหน้าแก้ไข"""
    if not g.user.club_editor or club_scope() not in (None, cid):
        return error("ไม่พบชมรม", 404)
    return jsonify({"success": True, "item": db.get_or_404(Club, cid, description="ไม่พบชมรม").to_dict(signatures=True)})


@bp.put("/clubs/<int:cid>")
@permission_required(PERM)
def update_club(cid):
    if not g.user.club_editor:
        return error(CLUB_FORBIDDEN, 403)
    if club_scope() not in (None, cid):
        return error("แก้ไขได้เฉพาะชมรมที่รับผิดชอบ", 403)
    return _save_club(db.get_or_404(Club, cid, description="ไม่พบชมรม"), False)


@bp.delete("/clubs/<int:cid>")
@permission_required(PERM)
def delete_club(cid):
    if not g.user.club_manager:
        return error(CLUB_FORBIDDEN, 403)
    c = db.get_or_404(Club, cid, description="ไม่พบชมรม")
    db.session.delete(c)   # ใบสมัครเดิมยังเก็บชื่อชมรมไว้ (club_name)
    db.session.commit()
    return jsonify({"success": True, "message": "ลบชมรมแล้ว"})


# =====================================================================
# ประกาศข่าวสาร
# =====================================================================
@bp.get("/news")
@permission_required(PERM)
@org_wide_required
def list_news():
    rows = News.query.order_by(News.is_pinned.desc(), News.created_at.desc()).all()
    return jsonify({"success": True, "items": [n.to_dict() for n in rows], "types": NEWS_TYPES})


def _save_news(n, is_new):
    d = request.get_json(silent=True) or {}
    title, body = clean_str(d.get("title"), 255), clean_str(d.get("body"))
    errors = {}
    if not title:
        errors["title"] = "กรุณากรอกหัวข้อ"
    if not body:
        errors["body"] = "กรุณากรอกรายละเอียด"
    if errors:
        return error(next(iter(errors.values())), 422, errors=errors)
    n.title, n.body = title, body
    n.news_type = d.get("type") if d.get("type") in NEWS_TYPES else "info"
    n.is_pinned, n.is_visible = parse_bool(d.get("pin", False)), parse_bool(d.get("show", True))
    if is_new:
        n.created_by = g.user.id
        db.session.add(n)
    if parse_bool(d.get("notify", False)):
        for (sid,) in db.session.query(Student.id).filter(Student.is_active.is_(True)):
            notify(sid, "📢 ประกาศ: " + title)
    activity(_me(), "บันทึกประกาศ " + title)
    db.session.commit()
    return jsonify({"success": True, "message": "บันทึกประกาศแล้ว", "item": n.to_dict()}), (201 if is_new else 200)


@bp.post("/news")
@permission_required(PERM)
@org_wide_required
def create_news():
    return _save_news(News(), True)


@bp.put("/news/<int:nid>")
@permission_required(PERM)
@org_wide_required
def update_news(nid):
    return _save_news(db.get_or_404(News, nid, description="ไม่พบประกาศ"), False)


@bp.delete("/news/<int:nid>")
@permission_required(PERM)
@org_wide_required
def delete_news(nid):
    db.session.delete(db.get_or_404(News, nid, description="ไม่พบประกาศ"))
    db.session.commit()
    return jsonify({"success": True, "message": "ลบประกาศแล้ว"})


# =====================================================================
# บัญชีนักเรียน
# =====================================================================
@bp.get("/students")
@permission_required(PERM)
@org_wide_required
def list_students():
    q = Student.query
    text = clean_str(request.args.get("q"))
    if text:
        like = f"%{text}%"
        q = q.filter(or_(Student.username.ilike(like), Student.first_name.ilike(like), Student.last_name.ilike(like),
                         (Student.first_name + " " + Student.last_name).ilike(like), Student.student_code.ilike(like),
                         Student.email.ilike(like)))
    st = request.args.get("status")
    if st == "active":
        q = q.filter(Student.is_active.is_(True))
    elif st == "inactive":
        q = q.filter(Student.is_active.is_(False))
    page = max(parse_int(request.args.get("page")) or 1, 1)
    per = min(max(parse_int(request.args.get("per_page")) or 15, 1), 200)
    total = q.count()
    rows = q.order_by(Student.created_at.desc()).offset((page - 1) * per).limit(per).all()
    items = []
    for s in rows:
        d = s.to_dict(with_images=False)
        d["avatar"] = s.avatar
        d["apps"] = [{"id": a.id, "code": a.code, "status": a.status, "label": a.label()}
                     for a in Application.query.filter_by(student_id=s.id).order_by(Application.id)]
        items.append(d)
    counts = {"all": Student.query.count(), "active": Student.query.filter_by(is_active=True).count()}
    counts["inactive"] = counts["all"] - counts["active"]
    return jsonify({"success": True, "items": items, "total": total, "page": page, "per_page": per,
                    "pages": (total + per - 1) // per, "counts": counts})


@bp.get("/students/<int:sid>")
@permission_required(PERM)
@org_wide_required
def get_student(sid):
    s = db.get_or_404(Student, sid, description="ไม่พบบัญชี")
    d = s.to_dict()
    d["apps"] = [a.to_summary() for a in Application.query.filter_by(student_id=s.id).order_by(Application.id)]
    return jsonify({"success": True, "item": d})


@bp.put("/students/<int:sid>")
@permission_required(PERM)
@org_wide_required
def update_student(sid):
    s, d = db.get_or_404(Student, sid, description="ไม่พบบัญชี"), request.get_json(silent=True) or {}
    errors = {}
    if "is_active" in d and len(d) == 1:
        active = parse_bool(d["is_active"])
        if s.is_active and not active:
            s.revoke_sessions()
        s.is_active = active
        activity(_me(), f"{'เปิดใช้' if s.is_active else 'ระงับ'}บัญชีนักเรียน @{s.username}")
        db.session.commit()
        return jsonify({"success": True, "message": "เปิดใช้งานบัญชีแล้ว" if s.is_active else "ระงับบัญชีแล้ว"})
    for k, ln in (("prefix", 20), ("first_name", 100), ("last_name", 100), ("level", 30), ("email", 150)):
        if k in d:
            setattr(s, k, clean_str(d.get(k), ln))
    for k in ("student_code", "phone"):
        if k in d:
            setattr(s, k, digits_only(d.get(k)) or None)
    if not s.first_name or not s.last_name:
        errors["first_name"] = "กรุณากรอกชื่อ–นามสกุล"
    if not s.student_code or not (5 <= len(s.student_code) <= 13):
        errors["student_code"] = "รหัสนักเรียน นักศึกษาต้องเป็นตัวเลข 5–13 หลัก"
    elif Student.query.filter(Student.student_code == s.student_code, Student.id != s.id).first():
        errors["student_code"] = "รหัสนักเรียนนี้มีบัญชีอื่นใช้แล้ว"
    if s.phone and not (s.phone.startswith("0") and len(s.phone) in (9, 10)):
        errors["phone"] = "เบอร์โทรศัพท์ 9–10 หลัก ขึ้นต้นด้วย 0"
    if s.email:
        s.email = s.email.lower()
        if not EMAIL_RE.match(s.email):
            errors["email"] = "อีเมลไม่ถูกต้อง"
        elif Student.query.filter(db.func.lower(Student.email) == s.email, Student.id != s.id).first():
            errors["email"] = "อีเมลนี้มีบัญชีอื่นใช้แล้ว"
    if "department_id" in d:
        dep = db.session.get(Department, parse_int(d.get("department_id")) or 0)
        s.department_id = dep.id if dep else None
    # เลขประจำตัวประชาชน: นายทะเบียนบันทึก/แก้ไขให้ได้ (ตรวจบัตรนักเรียนก่อน) · ส่ง clear_national_id เพื่อลบ
    nid = digits_only(d.get("national_id"))
    if nid:
        msg = national_id_problem(nid)
        h = None if msg else hash_national_id(nid)
        if msg:
            errors["national_id"] = msg
        elif Student.query.filter(Student.national_id_hash == h, Student.id != s.id).first():
            errors["national_id"] = "เลขประจำตัวประชาชนนี้มีบัญชีอื่นใช้แล้ว"
        else:
            s.national_id_hash = h
            activity(_me(), f"บันทึกเลขประจำตัวประชาชนของ @{s.username}")
    elif parse_bool(d.get("clear_national_id", False)):
        s.national_id_hash = None
        activity(_me(), f"ลบเลขประจำตัวประชาชนของ @{s.username}")
    if "birth_date" in d:
        try:
            s.birth_date = parse_date(d.get("birth_date"))
        except ValidationError:
            errors["birth_date"] = "วันเกิดไม่ถูกต้อง"
    if errors:
        db.session.rollback()
        return error(next(iter(errors.values())), 422, errors=errors)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return error("รหัสนักเรียนหรือเลขประจำตัวประชาชนนี้มีบัญชีอื่นใช้แล้ว", 409)
    return jsonify({"success": True, "message": "บันทึกแล้ว"})


@bp.post("/students/<int:sid>/reset-password")
@permission_required(PERM)
@org_wide_required
def reset_student_password(sid):
    s = db.get_or_404(Student, sid, description="ไม่พบบัญชี")
    pw = (request.get_json(silent=True) or {}).get("password") or temp_password()
    from utils.security import password_problem
    msg = password_problem(pw, s.username)
    if msg:
        return error(msg, 422, errors={"password": msg})
    s.set_password(pw, must_change=True)   # นักเรียนต้องตั้งรหัสผ่านใหม่เองเมื่อเข้าสู่ระบบ
    s.revoke_sessions()
    activity(_me(), f"ออกรหัสผ่านชั่วคราวให้นักเรียน @{s.username}")
    db.session.commit()
    return jsonify({"success": True, "message": "ออกรหัสผ่านชั่วคราวแล้ว นักเรียนต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบ",
                    "password": pw})


@bp.delete("/students/<int:sid>")
@permission_required(PERM)
@org_wide_required
def delete_student(sid):
    s = db.get_or_404(Student, sid, description="ไม่พบบัญชี")
    name = s.username
    Notification.query.filter_by(student_id=s.id).delete()
    for a in Application.query.filter_by(student_id=s.id):
        db.session.delete(a)
    db.session.delete(s)
    activity(_me(), f"ลบบัญชีนักเรียน @{name}")
    db.session.commit()
    return jsonify({"success": True, "message": "ลบบัญชีแล้ว"})


# =====================================================================
# ตั้งค่าการรับสมัคร + บันทึกการใช้งาน
# =====================================================================
@bp.get("/app-settings")
@permission_required(PERM, "settings")
@org_wide_required
def get_settings():
    return jsonify({"success": True, "settings": AppSetting.get().to_dict(),
                    "counts": {"students": Student.query.count(), "applications": Application.query.count()}})


@bp.put("/app-settings")
@permission_required(PERM, "settings")
@org_wide_required
def save_settings():
    s, d = AppSetting.get(), request.get_json(silent=True) or {}
    try:
        s.open_form10 = parse_bool(d.get("open_form10", s.open_form10))
        s.open_form06 = parse_bool(d.get("open_form06", s.open_form06))
        s.deadline = parse_date(d.get("deadline"))
        s.college_name = clean_str(d.get("college_name"), 150) or s.college_name
        s.registrar_name = clean_str(d.get("registrar_name"), 150)
        s.registrar_position = clean_str(d.get("registrar_position"), 150)
        s.contact_phone = clean_str(d.get("contact_phone"), 50)
        for k in ("app_seq_10", "app_seq_06", "reg_seq_06"):
            if k in d:
                setattr(s, k, max(parse_int(d.get(k)) or 0, 0))
        if "registrar_signature" in d:
            s.registrar_signature = clean_image(d.get("registrar_signature"), "registrar_signature")
    except ValidationError as e:
        return error(str(e), 422, errors=e.errors)
    activity(_me(), "แก้ไขการตั้งค่าการรับสมัคร")
    db.session.commit()
    return jsonify({"success": True, "message": "บันทึกการตั้งค่าแล้ว — มีผลกับหน้าบ้านทันที",
                    "settings": s.to_dict()})


@bp.get("/activity-logs")
@permission_required(PERM, "settings")
@org_wide_required
def activity_logs():
    rows = ActivityLog.query.order_by(ActivityLog.id.desc()).limit(200).all()
    return jsonify({"success": True, "items": [r.to_dict() for r in rows]})


@bp.delete("/activity-logs")
@permission_required(PERM, "settings")
@org_wide_required
def clear_logs():
    ActivityLog.query.filter(ActivityLog.created_at < datetime.now() - timedelta(seconds=1)).delete()
    db.session.commit()
    return jsonify({"success": True, "message": "ล้างบันทึกแล้ว"})

