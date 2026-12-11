/* =====================================================================
   avt-paper.js — แบบฟอร์ม อวท.10 / อวท.06 แบบ HTML (พิมพ์ / บันทึก PDF ได้)
   ใช้ร่วมกันทั้งหน้าบ้าน (student.html) และหลังบ้าน (applications)
   ต้องโหลด layout.js (UI.esc, Icons) ก่อน
   ===================================================================== */
(function () {
  const esc = (v) => (v === null || v === undefined ? '' : String(v))
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const TM = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const LOGO = 'img/avt-logo.jpg';
  const NKEY = 'avt_thainum';
  let THN = (() => { try { return localStorage.getItem(NKEY) !== '0'; } catch (e) { return true; } })();
  const N = (s) => THN ? String(s ?? '').replace(/\d/g, d => '๐๑๒๓๔๕๖๗๘๙'[d]) : String(s ?? '');

  const PW = 595.28;
  const T = (x, y, s, h) => `<div class="a s${s}" style="left:${x}pt;top:${y}pt">${h}</div>`;
  const R = (xr, y, s, h) => `<div class="a s${s}" style="right:${(PW - xr).toFixed(2)}pt;top:${y}pt">${h}</div>`;
  const C = (xc, y, s, h) => `<div class="a s${s}" style="left:${xc}pt;top:${y}pt;transform:translateX(-50%)">${h}</div>`;
  const S = (x0, x1, y, s, label, val, inner = '') => `<div class="seg s${s}" style="left:${x0}pt;top:${y}pt;width:${(x1 - x0).toFixed(2)}pt"><span>${label}</span><span class="fl"><span class="v">${esc(N(val ?? ''))}</span>${inner}</span></div>`;
  const F = (x0, x1, y, s, val, inner = '') => `<div class="seg s${s}" style="left:${x0}pt;top:${y}pt;width:${(x1 - x0).toFixed(2)}pt"><span class="fl" style="margin:0"><span class="v">${esc(N(val ?? ''))}</span>${inner}</span></div>`;
  const BX = (x, y, s, label, on) => T(x, y, s, `<span class="box${on ? ' on' : ''}"></span>${label}`);
  const dp = (v) => { if (!v) return ['', '', '']; const d = new Date(String(v).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? ['', '', ''] : [d.getDate(), TM[d.getMonth()], d.getFullYear() + 543]; };
  const sigImg = (src) => src ? `<img class="sig" src="${esc(src)}" alt="">` : '';
  const fullName = (d) => [d.first_name, d.last_name].filter(Boolean).join(' ');
  const dispName = (d) => d ? ((d.prefix || '') + fullName(d)) : '';
  const formDate = (a) => new Date(a.submitted_at || a.updated_at || Date.now());

  function paper10(a) {
    const d = a.data || {}, dt = formDate(a), pre = p => `<span class="${d.prefix && d.prefix !== p ? 'strike' : ''}">${p}</span>`;
    const [bd, bm, by] = dp(d.birth_date);
    const o = a.off || {}, LV = o.levels || {}, on = k => !!(LV[k] && LV[k].no);
    const reg = (k, x, e1, e2, e3, e4, y) => { const L = LV[k] || {}, [dd, mm, yy] = dp(L.date); return S(x, e1, y, 14, 'ทะเบียนเลขที่', L.no || '') + S(e1, e2, y, 14, 'วันที่', dd) + S(e2, e3, y, 14, 'เดือน', mm) + S(e3, e4, y, 14, 'พ.ศ.', yy); };
    const EX = LV.extra || {}, [xd, xm, xy] = dp(EX.date), [ld, lm, ly] = dp(o.leaveDate);
    const college = d.college_name || 'วิทยาลัยเทคนิคมีนบุรี';
    return `<div class="paper">
  ${T(482, 37, 16, 'แบบ อวท.๑๐')}
  <img src="${LOGO}" class="a" style="left:275.95pt;top:64pt;width:85.65pt;height:85.65pt" alt="">
  ${C(297.6, 164, 18, '<b>ใบสมัครสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย</b>')}
  ${C(297.6, 186, 16, `<b>${esc(college)}</b>`)}
  ${R(543, 203, 14, 'องค์การนักวิชาชีพในอนาคตแห่งประเทศไทย')}
  ${R(546, 219, 14, esc(college))}
  ${S(377, 418, 235, 14, 'วันที่', dt.getDate())}${S(418, 488, 235, 14, 'เดือน', TM[dt.getMonth()])}${S(488, 543, 235, 14, 'พ.ศ.', dt.getFullYear() + 543)}
  ${S(72, 312, 251, 16, `ข้าพเจ้า ${pre('นาย')} / ${pre('นางสาว')}`, fullName(d))}${S(312, 546, 251, 16, 'รหัสประจำตัวนักเรียน นักศึกษา', d.student_code)}
  ${S(72, 203, 269, 16, 'สาขาวิชา', d.major_name)}${S(203, 302, 269, 16, 'สาขางาน', d.field_name)}${S(302, 401, 269, 16, 'ระดับชั้น', d.level)}${S(401, 544, 269, 16, 'วิทยาลัย', d.college_name)}
  ${S(72, 162, 287, 16, 'เกิดวันที่', bd)}${S(162, 241, 287, 16, 'เดือน', bm)}${S(241, 313, 287, 16, 'พ.ศ.', by)}${S(313, 459, 287, 16, 'ที่อยู่ปัจจุบันบ้านเลขที่', d.house_no)}${S(459, 543, 287, 16, 'ตรอก/ซอย', d.soi || (d.house_no ? '-' : ''))}
  ${S(72, 161, 305, 16, 'ถนน/หมู่ที่', d.road || (d.house_no ? '-' : ''))}${S(161, 298, 305, 16, 'แขวง/ตำบล', d.sub_district)}${S(298, 419, 305, 16, 'เขต/อำเภอ', d.district)}${S(419, 543, 305, 16, 'จังหวัด', d.province)}
  ${S(72, 196, 323, 16, 'รหัสไปรษณีย์', d.postcode)}${S(196, 347, 323, 16, 'โทรศัพท์', d.phone)}${S(347, 532, 323, 16, 'ชื่อบิดา', d.father_name)}
  ${S(72, 535, 341, 16, 'ชื่อมารดา', d.mother_name)}
  ${C(308, 359, 16, `ขอสมัครเป็นสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย ${esc(college)}`)}
  ${S(185, 396, 407, 16, 'ลงชื่อ', '', sigImg(a.signature))}${T(396, 407, 16, 'ผู้สมัคร')}
  ${T(213, 425, 16, '(')}${F(217, 395, 425, 16, dispName(d))}${T(395, 425, 16, ')')}
  ${T(72, 443, 14, '<b>บันทึกของเจ้าหน้าที่</b> ระดับสมาชิก')}
  ${BX(106, 462, 14, 'สมาชิกสามัญ ระดับสถานศึกษา', on('school'))}${reg('school', 100, 275, 322, 410, 470, 477)}
  ${BX(106, 496, 14, 'สมาชิกสามัญ ระดับจังหวัด', on('province'))}${reg('province', 100, 275, 322, 410, 470, 512)}
  ${BX(106, 530, 14, 'สมาชิกสามัญ ระดับภาค', on('region'))}${reg('region', 100, 275, 322, 410, 470, 546)}
  ${BX(106, 565, 14, 'สมาชิกสามัญ ระดับชาติ', on('nation'))}${reg('nation', 103, 275, 322, 410, 470, 581)}
  ${T(106, 599, 14, `<span class="box${on('extra') ? ' on' : ''}"></span>`)}${S(118, 330, 599, 14, 'สมาชิกวิสามัญ ทะเบียนเลขที่', EX.no || '')}${S(330, 377, 599, 14, 'วันที่', xd)}${S(377, 460, 599, 14, 'เดือน', xm)}${S(460, 520, 599, 14, 'พ.ศ.', xy)}
  ${S(72, 189, 615, 14, 'พ้นสภาพสมาชิกด้วยเหตุ', o.leaveReason || '')}${S(189, 265, 615, 14, 'เมื่อวันที่', ld)}${S(265, 319, 615, 14, 'เดือน', lm)}${S(319, 394, 615, 14, 'พ.ศ.', ly)}
  ${S(333, 464, 661, 14, 'ลงชื่อ', '', sigImg(o.regSig))}${T(464, 661, 14, 'นายทะเบียนองค์การ')}
  ${T(354, 677, 14, '(')}${F(358, 465, 677, 14, o.regName || '')}${T(465, 677, 14, ')')}
  </div>`;
  }

  function paper06(a) {
    const d = a.data || {}, dt = formDate(a), pre = p => `<span class="${d.prefix && d.prefix !== p ? 'strike' : ''}">${p}</span>`;
    const o = a.off || {}, [rd, rm, ry] = dp(o.regDate);
    const college = d.college_name || 'วิทยาลัยเทคนิคมีนบุรี';
    return `<div class="paper">
  ${T(482, 37, 16, 'แบบ อวท.๐๖')}
  <img src="${LOGO}" class="a" style="left:255.6pt;top:64pt;width:84pt;height:84pt" alt="">
  ${C(297.6, 166, 18, '<b>ใบสมัครสมาชิกชมรมวิชาชีพ</b>')}
  ${C(297.6, 188, 16, `<b>องค์การนักวิชาชีพในอนาคตแห่งประเทศไทย ${esc(college)}</b>`)}
  ${R(544, 214, 14, 'องค์การนักวิชาชีพในอนาคตแห่งประเทศไทย')}${R(544, 230, 14, esc(college))}
  ${S(377, 418, 246, 14, 'วันที่', dt.getDate())}${S(418, 488, 246, 14, 'เดือน', TM[dt.getMonth()])}${S(488, 543, 246, 14, 'พ.ศ.', dt.getFullYear() + 543)}
  ${S(72, 312, 266, 16, `ข้าพเจ้า ${pre('นาย')} / ${pre('นางสาว')}`, fullName(d))}${S(312, 546, 266, 16, 'รหัสประจำตัวนักเรียน นักศึกษา', d.student_code)}
  ${S(72, 175, 284, 16, 'ระดับชั้น', d.level)}${S(175, 360, 284, 16, 'สาขาวิชา', d.major_name)}${S(360, 544, 284, 16, 'สาขางาน', d.field_name)}
  ${S(72, 290, 302, 16, 'วิทยาลัย', d.college_name)}${S(290, 544, 302, 16, 'โทรศัพท์', d.phone)}
  ${S(72, 544, 320, 16, 'เป็นสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย ทะเบียนเลขที่', d.avt_member_no || '-')}
  ${S(72, 544, 338, 16, 'มีความประสงค์ขอสมัครเป็นสมาชิก', d.club_name)}
  ${T(72, 356, 16, `องค์การนักวิชาชีพในอนาคตแห่งประเทศไทย ${esc(college)} และขอรับรองว่า`)}
  ${T(72, 374, 16, 'จะปฏิบัติตามระเบียบข้อบังคับของชมรมวิชาชีพและองค์การฯ ทุกประการ')}
  ${S(290, 470, 424, 16, 'ลงชื่อ', '', sigImg(a.signature))}${T(470, 424, 16, 'ผู้สมัคร')}
  ${T(314, 442, 16, '(')}${F(318, 468, 442, 16, dispName(d))}${T(468, 442, 16, ')')}
  ${T(72, 466, 14, '<b>ความเห็นของครูที่ปรึกษาชมรม</b>')}
  ${F(72, 544, 484, 14, o.comment || '')}${F(72, 544, 502, 14, o.comment2 || '')}
  ${S(80, 232, 540, 14, 'ลงชื่อ', '', sigImg(o.presSig))}${T(232, 540, 14, 'ประธานชมรม')}${T(98, 556, 14, '(')}${F(102, 226, 556, 14, o.president || '')}${T(226, 556, 14, ')')}
  ${S(318, 470, 540, 14, 'ลงชื่อ', '', sigImg(o.advSig))}${T(470, 540, 14, 'ครูที่ปรึกษาชมรม')}${T(336, 556, 14, '(')}${F(340, 464, 556, 14, o.advisor || '')}${T(464, 556, 14, ')')}
  ${T(72, 594, 14, '<b>บันทึกของเจ้าหน้าที่</b> ฝ่ายทะเบียนชมรมวิชาชีพ')}
  ${BX(106, 612, 14, 'อนุมัติให้เป็นสมาชิกชมรม', o.approve === true)}${T(260, 612, 14, `<span class="box${o.approve === false ? ' on' : ''}"></span>`)}${S(272, 544, 612, 14, 'ไม่อนุมัติ เนื่องจาก', o.approve === false ? (o.reason || '') : '')}
  ${S(100, 300, 630, 14, 'ทะเบียนสมาชิกชมรมเลขที่', o.regNo || '')}${S(300, 350, 630, 14, 'วันที่', rd)}${S(350, 440, 630, 14, 'เดือน', rm)}${S(440, 505, 630, 14, 'พ.ศ.', ry)}
  ${S(333, 464, 680, 14, 'ลงชื่อ', '', sigImg(o.regSig))}${T(464, 680, 14, 'นายทะเบียนชมรม')}${T(354, 696, 14, '(')}${F(358, 465, 696, 14, o.regName || '')}${T(465, 696, 14, ')')}
  </div>`;
  }
  const paperOf = (a) => a.form_type === '06' ? paper06(a) : paper10(a);

  /* ปรับขนาดฟอนต์ให้ความกว้างตัวอักษรเท่าต้นฉบับ (TH SarabunPSK) อัตโนมัติ */
  async function calib() {
    try { await Promise.all([document.fonts.load('16pt Sarabun', 'ก'), document.fonts.load('bold 16pt Sarabun', 'ก')]); } catch (e) { /* ignore */ }
    const d = document.createElement('div'); d.className = 'paper'; d.style.cssText = 'position:absolute;left:-99999px;top:0;width:auto;height:auto;';
    d.innerHTML = '<span id="cm" style="font-size:16pt;white-space:nowrap;line-height:normal">ข้าพเจ้า นาย / นางสาว</span><div id="cl" style="font-size:100px;line-height:normal;white-space:nowrap">ก<span id="cb" style="display:inline-block;width:1px;height:0"></span></div>';
    document.body.appendChild(d);
    const w = d.querySelector('#cm').getBoundingClientRect().width; let k = (114 * 96 / 72) / w; if (!isFinite(k) || k < .5 || k > 1.8) k = 1;
    const asc = (d.querySelector('#cb').getBoundingClientRect().top - d.querySelector('#cl').getBoundingClientRect().top) / 100;
    document.documentElement.style.setProperty('--k', k.toFixed(4));
    if (asc > .3 && asc < 1.6) document.documentElement.style.setProperty('--asc', asc.toFixed(3));
    d.remove(); layout();
  }
  function fitText(root) {
    root.querySelectorAll('.fl>.v').forEach(v => {
      v.style.fontSize = ''; let fs = parseFloat(getComputedStyle(v).fontSize), n = 0;
      while (v.scrollWidth > v.clientWidth + 1 && fs > 7 && n < 40) { fs -= .5; n++; v.style.fontSize = fs + 'px'; }
    });
  }
  function layout(root = document) {
    root.querySelectorAll('.pv').forEach(w => {
      const p = w.firstElementChild; if (!p) return;
      const s = w.clientWidth / (PW * 96 / 72); if (!s) return;
      p.style.transform = `scale(${s})`; w.style.height = (841.89 * 96 / 72 * s) + 'px'; fitText(p);
    });
  }
  const preview = (a, cls = '') => `<div class="pv ${cls}">${paperOf(a)}</div>`;

  function print(list, title) {
    list = Array.isArray(list) ? list : [list];
    if (!list.length) return;
    let root = document.getElementById('print-root');
    if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.appendChild(root); }
    root.innerHTML = list.map(paperOf).join('');
    root.style.cssText = 'display:block;position:fixed;left:-99999px;top:0'; fitText(root); root.style.cssText = '';
    const old = document.title;
    document.title = title || `${list[0].form_type === '06' ? 'อวท06' : 'อวท10'}_${(list[0].app_no || 'draft').replace('/', '-')}_${fullName(list[0].data || {})}`;
    document.body.classList.add('printing');
    setTimeout(() => {
      window.print();
      setTimeout(() => { document.title = old; document.body.classList.remove('printing'); }, 500);
    }, 80);
  }
  // พิมพ์ทุกฉบับตามตัวกรองของหน้ารายการ (หลังบ้าน) — ดึงฉบับเต็มครั้งเดียวจาก /api/applications/print
  function printFiltered(params, { total, title, btn } = {}) {
    if (!total) return UI.toast('ไม่มีรายการให้พิมพ์', 'warning');
    UI.confirm(`พิมพ์แบบฟอร์มทั้งหมด ${total.toLocaleString('th-TH')} ฉบับหรือไม่?`, {
      title: 'พิมพ์ทั้งหมดตามตัวกรอง', okText: 'พิมพ์', variant: 'info',
      detail: 'พิมพ์ทุกรายการที่ตรงกับแท็บ ตัวกรอง และคำค้นที่เลือกอยู่ (ไม่ใช่แค่หน้านี้) · ในหน้าต่างพิมพ์เลือก "บันทึกเป็น PDF" เพื่อเก็บเป็นไฟล์เดียวได้'
        + (total > 100 ? ' · จำนวนมากอาจใช้เวลาเตรียมสักครู่' : ''),
      onConfirm: async () => {
        btn && UI.setLoading(btn, true, 'กำลังเตรียม...');
        try {
          const r = await API.get('/api/applications/print', params);
          print(r.items, title || `แบบฟอร์ม_${r.items.length}_ฉบับ`);
        } catch (e) { UI.toast(e.message, 'error'); } finally { btn && UI.setLoading(btn, false); }
      },
    });
  }
  window.addEventListener('resize', () => { clearTimeout(window.__pvrz); window.__pvrz = setTimeout(() => layout(), 120); });

  // ---------------------------------------------------------------------
  // สถานะ / ป้าย
  // ---------------------------------------------------------------------
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const SI = {
    draft: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    returned: svg('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>'),
    submitted: svg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
    approved: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'),
    rejected: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
  };
  const ST_LABEL = { draft: 'แบบร่าง', returned: 'ส่งกลับให้แก้ไข', submitted: 'รอพิจารณา', approved: 'อนุมัติแล้ว', rejected: 'ไม่อนุมัติ' };
  const ST_LABEL_STUDENT = { draft: 'แบบร่าง (แก้ไขได้)', returned: 'ส่งกลับให้แก้ไข', submitted: 'ยืนยันแล้ว · รอตรวจสอบ', approved: 'อนุมัติ · ขึ้นทะเบียนแล้ว', rejected: 'ไม่อนุมัติ' };
  const stKey = (a) => (a.status === 'draft' && (a.returned || a.return_note)) ? 'returned' : a.status;
  const badge = (a, student) => { const k = stKey(a); return `<span class="app-badge ${k}">${SI[k] || ''}${(student ? ST_LABEL_STUDENT : ST_LABEL)[k] || esc(a.status)}</span>`; };
  const typeBadge = (t) => `<span class="type-badge t${t}">${t === '06' ? 'อวท.๐๖' : 'อวท.๑๐'}</span>`;
  const code = (t) => t === '06' ? 'อวท.๐๖' : 'อวท.๑๐';
  const label = (a) => a.app_no ? `${code(a.form_type)} เลขที่ ${N(a.app_no)}` : `${code(a.form_type)} (แบบร่าง)`;
  const LEVELS = { school: 'สมาชิกสามัญ ระดับสถานศึกษา', province: 'สมาชิกสามัญ ระดับจังหวัด', region: 'สมาชิกสามัญ ระดับภาค', nation: 'สมาชิกสามัญ ระดับชาติ', extra: 'สมาชิกวิสามัญ' };

  /** สถานะปิดรับสมัครของแบบฟอร์ม: null = เปิดรับ, หรือ { title, reason } (ปิดโดยเจ้าหน้าที่ / เลยวันปิดรับ) */
  const closedInfo = (st, t) => {
    if (!st || st['open' + t]) return null;
    const byDeadline = st['open_form' + t] && st.deadline;
    return {
      title: `ปิดรับสมัคร แบบ ${code(t)}`,
      reason: byDeadline ? `หมดเขตรับสมัครเมื่อ ${UI.Fmt.date(st.deadline, true)}` : 'เจ้าหน้าที่ปิดการรับสมัครแบบฟอร์มนี้แล้ว',
    };
  };

  /** ตารางสรุปข้อมูลที่กรอก */
  const FIELDS10 = [['prefix', 'คำนำหน้า'], ['first_name', 'ชื่อ'], ['last_name', 'นามสกุล'], ['student_code', 'รหัสนักศึกษา'], ['phone', 'โทรศัพท์'],
    ['major_name', 'สาขาวิชา'], ['field_name', 'สาขางาน'], ['level', 'ระดับชั้น'], ['college_name', 'วิทยาลัย'], ['birth_date', 'วันเกิด'],
    ['house_no', 'บ้านเลขที่'], ['soi', 'ตรอก/ซอย'], ['road', 'ถนน/หมู่ที่'], ['sub_district', 'แขวง/ตำบล'], ['district', 'เขต/อำเภอ'],
    ['province', 'จังหวัด'], ['postcode', 'รหัสไปรษณีย์'], ['father_name', 'ชื่อบิดา'], ['mother_name', 'ชื่อมารดา']];
  function summary(a) {
    const d = a.data || {};
    const f = a.form_type === '06' ? FIELDS10.slice(0, 9).concat([['club_name', 'ชมรมวิชาชีพ'], ['avt_member_no', 'ทะเบียนสมาชิก อวท.']], FIELDS10.slice(9)) : FIELDS10;
    return `<table class="sum-table">${f.map(([k, l]) => {
      let v = d[k] || '';
      if (k === 'birth_date' && v) { const [x, y, z] = dp(v); v = `${x} ${y} ${z}`; }
      return `<tr><td>${l}</td><td>${v ? esc(v) : '<span class="text-muted">—</span>'}</td></tr>`;
    }).join('')}<tr><td>ลายมือชื่อ</td><td>${a.signature ? `<img src="${esc(a.signature)}" alt="ลายมือชื่อ">` : '<span style="color:var(--warning)">ยังไม่ได้ลงลายมือชื่อ</span>'}</td></tr></table>`;
  }

  // ---------------------------------------------------------------------
  // Signature pad
  // ---------------------------------------------------------------------
  function sigPad(cv, init, onChange) {
    if (!cv) return null;
    const r = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * r; cv.height = h * r;
    const x = cv.getContext('2d'); x.scale(r, r); x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0b2a7a';
    const st = { cv, x, w, h, drawing: false, pts: [] };
    const draw = (src) => {
      x.clearRect(0, 0, w, h); if (!src) return;
      const im = new Image();
      im.onload = () => { const s = Math.min((w - 20) / im.width, (h - 20) / im.height, 1.6); x.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s); };
      im.src = src;
    };
    draw(init);
    const pos = (e) => { const b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    cv.onpointerdown = (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); st.drawing = true; st.pts = [pos(e)]; x.beginPath(); x.arc(st.pts[0].x, st.pts[0].y, 1.2, 0, 7); x.fillStyle = '#0b2a7a'; x.fill(); };
    cv.onpointermove = (e) => {
      if (!st.drawing) return; st.pts.push(pos(e)); if (st.pts.length < 3) return;
      const [a, b, c] = st.pts.slice(-3); x.lineWidth = 2.6; x.beginPath(); x.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2); x.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2); x.stroke();
    };
    cv.onpointerup = cv.onpointercancel = () => { if (!st.drawing) return; st.drawing = false; onChange(exportPad(cv)); };
    return {
      clear() { x.clearRect(0, 0, w, h); onChange(''); },
      set(src) { draw(src); onChange(src || ''); },
    };
  }
  function exportPad(cv) {
    const c = cv.getContext('2d'), d = c.getImageData(0, 0, cv.width, cv.height).data;
    let x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return '';
    const p = 8, o = document.createElement('canvas'); o.width = x1 - x0 + p * 2; o.height = y1 - y0 + p * 2;
    o.getContext('2d').drawImage(cv, x0 - p, y0 - p, o.width, o.height, 0, 0, o.width, o.height);
    // ย่อให้ไม่ใหญ่เกิน (ส่งขึ้นเซิร์ฟเวอร์)
    const s = Math.min(1, 600 / o.width), f = document.createElement('canvas'); f.width = o.width * s; f.height = o.height * s;
    f.getContext('2d').drawImage(o, 0, 0, f.width, f.height);
    return f.toDataURL('image/png');
  }
  function readImg(file, max, cb, type = 'image/png') {
    if (!file || !file.type.startsWith('image/')) { window.UI && UI.toast('กรุณาเลือกไฟล์รูปภาพ', 'error'); return; }
    const rd = new FileReader();
    rd.onload = () => {
      const im = new Image();
      im.onload = () => { const s = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = im.width * s; c.height = im.height * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL(type, .85)); };
      im.src = rd.result;
    };
    rd.readAsDataURL(file);
  }

  window.AVT = {
    paperOf, preview, layout, calib, print, printFiltered, fitText, N, dp, TM, LEVELS, badge, typeBadge, code, label, summary,
    sigPad, readImg, fullName, dispName, stKey, ST_LABEL, closedInfo,
    get thai() { return THN; },
    setThai(v) { THN = !!v; try { localStorage.setItem(NKEY, v ? '1' : '0'); } catch (e) { /* ignore */ } },
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', calib); else calib();
})();
