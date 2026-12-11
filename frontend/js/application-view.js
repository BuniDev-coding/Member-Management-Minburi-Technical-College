/* หน้าพิจารณาใบสมัคร (อนุมัติ / ไม่อนุมัติ / ส่งกลับ / บันทึกของเจ้าหน้าที่) */
(function () {
  const { esc, Fmt, toast, confirm, formModal, setLoading, options, emptyHtml } = UI;
  Layout.init({ active: 'applications', title: 'พิจารณาใบสมัคร', subtitle: 'ใบสมัครออนไลน์ อวท.๑๐ / อวท.๐๖', search: false });
  if (!Auth.require('applications')) return;

  const id = +new URLSearchParams(location.search).get('id');
  const root = document.getElementById('appView');
  const today = () => new Date().toISOString().slice(0, 10);
  let a = null;

  async function load() {
    try {
      a = (await API.get('/api/applications/' + id)).item;
      render();
    } catch (e) { root.innerHTML = `<div class="card">${emptyHtml('ไม่พบใบสมัคร', e.message)}<div style="text-align:center"><a class="btn" href="applications.html">${Icons.arrowLeft}กลับไปหน้ารายการ</a></div></div>`; }
  }

  function banner() {
    const k = AVT.stKey(a);
    if (a.left) return `<div class="banner gray">${Icons.logout}<div class="grow"><b>พ้นสภาพสมาชิก</b><p>${esc(a.leave_reason)}${a.off.leaveDate ? ' · ' + Fmt.date(a.off.leaveDate, true) : ''}</p></div></div>`;
    if (k === 'approved') return `<div class="banner green">${Icons.checkCircle}<div class="grow"><b>อนุมัติแล้ว · ทะเบียนเลขที่ ${esc(a.reg_no || '-')}</b><p>${[a.member_level ? 'สมาชิก' + esc(a.member_level) : (a.form_type === '06' ? esc(a.data.club_name || '') : ''), 'อนุมัติเมื่อ ' + Fmt.datetime(a.approved_at)].filter(Boolean).join(' · ')}</p></div><a class="btn btn-sm" href="members.html?type=${a.form_type}">${Icons.award}ดูทะเบียนสมาชิก</a></div>`;
    if (k === 'rejected') return `<div class="banner red">${Icons.x}<div class="grow"><b>ไม่อนุมัติ</b><p>${esc(a.reject_reason || '')}</p></div></div>`;
    if (k === 'submitted') return `<div class="banner blue">${Icons.calendar}<div class="grow"><b>รอพิจารณา</b><p>ผู้สมัครยืนยันและลงลายมือชื่อแล้วเมื่อ ${Fmt.datetime(a.submitted_at)}</p></div></div>`;
    if (k === 'returned') return `<div class="banner orange">${Icons.alert}<div class="grow"><b>ส่งกลับให้ผู้สมัครแก้ไข</b><p>${esc(a.return_note || '')}</p><small>${Fmt.datetime(a.returned_at)}</small></div></div>`;
    return `<div class="banner amber">${Icons.edit}<div class="grow"><b>แบบร่าง</b><p>ผู้สมัครยังไม่ได้ยืนยันการสมัคร</p></div></div>`;
  }

  function actions() {
    const b = [];
    if (a.status === 'submitted') {
      b.push(`<button class="btn btn-success btn-block" data-a="approve">${Icons.checkCircle}อนุมัติและขึ้นทะเบียน</button>`);
      b.push(`<button class="btn btn-warning btn-block" data-a="return">${Icons.refresh}ส่งกลับให้แก้ไข</button>`);
      b.push(`<button class="btn btn-danger btn-block" data-a="reject">${Icons.x}ไม่อนุมัติ</button>`);
    }
    if (a.status === 'approved') {
      b.push(`<button class="btn btn-block" data-a="leave">${Icons.logout}${a.left ? 'แก้ไข / ยกเลิกการพ้นสภาพ' : 'บันทึกพ้นสภาพสมาชิก'}</button>`);
      b.push(`<button class="btn btn-block" data-a="unapprove">${Icons.refresh}ยกเลิกการอนุมัติ</button>`);
    }
    if (a.status === 'rejected') b.push(`<button class="btn btn-block" data-a="reconsider">${Icons.refresh}นำกลับมาพิจารณาใหม่</button>`);
    if (a.status !== 'draft') b.push(`<button class="btn btn-block" data-a="officer">${Icons.edit}บันทึกของเจ้าหน้าที่ (ส่วนล่างแบบฟอร์ม)</button>`);
    b.push(`<button class="btn btn-light btn-block" data-a="delete" style="color:var(--danger)">${Icons.trash}ลบใบสมัคร</button>`);
    return b.join('');
  }

  function render() {
    const d = a.data;
    document.querySelector('.page-title').innerHTML = `${esc(AVT.label(a))}<small>${esc(AVT.dispName(d))} · ${esc(d.student_code || '')}</small>`;
    root.innerHTML = `
      <div class="flex between"><a class="btn btn-light" href="applications.html">${Icons.arrowLeft}กลับไปหน้ารายการ</a>
        <div class="flex">${AVT.typeBadge(a.form_type)} ${AVT.badge(a)}</div></div>
      ${banner()}
      <div class="view-grid">
        <div class="card"><div class="card-head"><div class="card-title">แบบฟอร์ม ${AVT.code(a.form_type)}<div class="card-sub">ตามที่ผู้สมัครกรอก พร้อมบันทึกของเจ้าหน้าที่</div></div>
          <div class="pv-tools"><label class="check text-sm"><input type="checkbox" id="thaiNum" ${AVT.thai ? 'checked' : ''}> เลขไทย</label>
          <button class="btn btn-sm btn-primary" id="btnPrint">${Icons.printer}พิมพ์ / PDF</button></div></div>
          <div class="pv-scroll" id="pvBox"></div></div>
        <div style="display:flex;flex-direction:column;gap:20px">
          <div class="card"><div class="card-title" style="margin-bottom:12px">การพิจารณา</div><div style="display:flex;flex-direction:column;gap:8px">${actions()}</div></div>
          <div class="card"><div class="card-title" style="margin-bottom:12px">ข้อมูลผู้สมัคร</div>${AVT.summary(a)}
            <div class="kv" style="margin-top:12px"><div><span>บัญชีหน้าบ้าน</span><span>@${esc(a.username || '-')}</span></div></div></div>
          <div class="card"><div class="card-title" style="margin-bottom:8px">หมายเหตุภายใน<div class="card-sub">เห็นเฉพาะเจ้าหน้าที่</div></div>
            <textarea class="textarea" id="note" rows="3" placeholder="บันทึกเพิ่มเติม...">${esc(a.admin_note || '')}</textarea>
            <div style="text-align:right;margin-top:8px"><button class="btn btn-sm" id="btnNote">${Icons.check}บันทึกหมายเหตุ</button></div></div>
          <div class="card"><div class="card-title" style="margin-bottom:12px">ความเคลื่อนไหว</div>
            <ol class="timeline">${a.logs.slice().reverse().map(l => `<li><div class="t">${esc(l.t)}</div><div class="d">${Fmt.datetime(l.at)}${l.by ? ' · ' + esc(l.by) : ''}</div></li>`).join('')}</ol></div>
        </div>
      </div>`;
    const pv = root.querySelector('#pvBox');
    const draw = () => { pv.innerHTML = AVT.preview(a); AVT.layout(pv); };
    draw();
    root.querySelector('#thaiNum').addEventListener('change', (e) => { AVT.setThai(e.target.checked); draw(); });
    root.querySelector('#btnPrint').addEventListener('click', () => AVT.print(a));
    root.querySelector('#btnNote').addEventListener('click', async (e) => {
      const b = e.currentTarget; setLoading(b, true);
      try { const r = await API.put(`/api/applications/${id}/note`, { note: root.querySelector('#note').value }); toast(r.message); }
      catch (err) { toast(err.message, 'error'); } finally { setLoading(b, false); }
    });
    root.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => ACT[b.dataset.a]()));
  }

  const done = (r) => { toast(r.message); load(); };
  const chk = (name, label, sub, on = true) => `<div class="field col-12"><label class="check option-box"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span></label></div>`;

  // ผู้ลงนาม = ADMIN/นายทะเบียนที่กดอนุมัติ (ชื่อลงในแบบฟอร์มเสมอ) — ลายมือชื่อมาจาก "ลายมือชื่อของฉัน"
  const signInfo = (on, who) => {
    const me = Auth.user || {};
    const name = who || me.display_name || me.full_name || '';
    const mine = !who || who === (me.display_name || me.full_name);
    const warn = mine && !me.has_signature
      ? ` <span style="color:var(--warning,#B45309)">— คุณยังไม่ได้บันทึกลายมือชื่อ <a href="#" data-mysig>ตั้งค่าลายมือชื่อ</a></span>` : '';
    return `<div class="col-12 hint" style="margin:0">ผู้ลงนามในช่องนายทะเบียน: <b>${esc(name)}</b></div>`
      + chk('sign', 'ลงลายมือชื่ออิเล็กทรอนิกส์', `ใส่ลายมือชื่อของผู้ลงนามในแบบฟอร์ม${warn}`, on);
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-mysig]')) return;
    e.preventDefault();
    if (window.signatureDialog) window.signatureDialog();
  });

  // ---- ตรวจลายมือชื่อก่อนอนุมัติ: ผู้อนุมัติต้องมีเสมอ · อวท.06 ต้องมีของประธานและครูที่ปรึกษาชมรม ----
  const MISSING = {
    me: ['ลายมือชื่อของคุณ (ผู้อนุมัติ)', 'ใช้ลงนามในช่องนายทะเบียนของแบบฟอร์ม'],
    president: ['ชื่อและลายมือชื่อประธานชมรม', 'ใช้ลงนามในช่องประธานชมรมของแบบ อวท.๐๖'],
    advisor: ['ชื่อและลายมือชื่อครูที่ปรึกษาชมรม', 'ใช้ลงนามในช่องครูที่ปรึกษาของแบบ อวท.๐๖'],
  };
  function signMissing() {
    const c = a.form_type === '06' ? (a.club || {}) : null;
    const miss = (Auth.user || {}).has_signature ? [] : ['me'];
    if (c && !(c.president_name && c.has_president_signature)) miss.push('president');
    if (c && !(c.advisor_name && c.has_advisor_signature)) miss.push('advisor');
    return miss;
  }
  function missingModal(miss) {
    const me = Auth.user || {}, club = miss.some(k => k !== 'me');
    const canClub = me.club_edit !== false;
    const m = UI.modal({
      title: 'ยังอนุมัติไม่ได้', subtitle: 'ต้องมีลายมือชื่อครบก่อนจึงจะอนุมัติได้', icon: 'alert', size: 'sm',
      body: `<div class="miss-list">${miss.map(k => `<div class="miss-item">${Icons.x}<span><b>${MISSING[k][0]}</b><small>${MISSING[k][1]}</small></span></div>`).join('')}</div>
        ${club ? `<p class="hint" style="margin:12px 0 0">${a.club ? 'ชมรม: ' + esc(a.club.name) + ' · ' : ''}${canClub ? 'เพิ่มได้ที่หน้า “สาขาวิชา & ชมรม” › แก้ไขชมรม' : 'กรุณาติดต่อนายทะเบียนที่ดูแลชมรมนี้ให้เพิ่มลายมือชื่อ'}</p>` : ''}`,
      footer: `<button type="button" class="btn btn-light" data-close>ปิด</button>
        ${club && canClub && a.club ? `<a class="btn" href="clubs.html?edit=${a.club.id}">${Icons.book}เพิ่มลายมือชื่อชมรม</a>` : ''}
        ${miss.includes('me') ? `<button type="button" class="btn btn-primary" data-mysign>${Icons.edit}ตั้งลายมือชื่อของฉัน</button>` : ''}`,
    });
    const b = m.el.querySelector('[data-mysign]');
    if (b) b.addEventListener('click', () => { m.close(); window.signatureDialog && window.signatureDialog(); });
  }

  const ACT = {
    async approve() {
      try { await Auth.refresh(); } catch { /* ใช้ข้อมูลเดิม */ }
      const miss = signMissing();
      if (miss.length) return missingModal(miss);
      const is06 = a.form_type === '06', c = a.club || {};
      formModal({
        title: 'อนุมัติและขึ้นทะเบียน', subtitle: `${AVT.label(a)} · ${AVT.dispName(a.data)}`, icon: 'checkCircle', submitText: 'อนุมัติ',
        body: `
          <div class="field col-6"><label for="ap_no">ทะเบียนเลขที่ <span class="req">*</span></label><input class="input" id="ap_no" name="no" value="${esc(a.suggest_reg_no || '')}"><span class="hint">ระบบเสนอเลขถัดไปให้อัตโนมัติ</span></div>
          <div class="field col-6"><label for="ap_date">วันที่ขึ้นทะเบียน</label><input class="input" id="ap_date" type="date" name="date" value="${today()}"></div>
          ${is06 ? `
            <div class="field col-6"><label for="ap_pres">ประธานชมรม</label><input class="input" id="ap_pres" value="${esc(c.president_name || '')}" readonly><span class="hint">ลงลายมือชื่ออัตโนมัติ (จากข้อมูลชมรม)</span></div>
            <div class="field col-6"><label for="ap_adv">ครูที่ปรึกษาชมรม</label><input class="input" id="ap_adv" value="${esc(c.advisor_name || '')}" readonly><span class="hint">ลงลายมือชื่ออัตโนมัติ (จากข้อมูลชมรม)</span></div>
            <div class="field col-12"><label for="ap_cm">ความเห็นประธานชมรม</label><input class="input" id="ap_cm" name="comment" value="เห็นควรอนุมัติให้เป็นสมาชิกชมรม"></div>`
          : `<div class="field col-12"><label for="ap_lvl">ระดับสมาชิก</label><select class="select" id="ap_lvl" name="lvl">${options(Object.entries(AVT.LEVELS).map(([k, v]) => ({ id: k, name: v })), { selected: 'school' })}</select></div>
            ${chk('add_member', 'เพิ่มเข้าทะเบียนสมาชิก (หน้าสมาชิก)', 'สร้างหรือเชื่อมข้อมูลสมาชิกจากรหัสนักศึกษา พร้อมเลขทะเบียนและที่อยู่')}`}
          <div class="col-12 sig-ok">${Icons.checkCircle}<span>ลงนามนายทะเบียนโดย <b>${esc((Auth.user || {}).display_name || '')}</b> พร้อมลายมือชื่ออิเล็กทรอนิกส์</span></div>
          ${chk('noti', 'แจ้งเตือนผู้สมัคร', 'ผู้สมัครจะเห็นผลในหน้าบ้านทันที')}`,
        onSubmit: async (f, m) => {
          if (!f.no.value.trim()) return m.invalid({ no: 'กรุณากรอกทะเบียนเลขที่' });
          const body = { no: f.no.value.trim(), date: f.date.value, noti: f.noti.checked };
          if (is06) Object.assign(body, { comment: f.comment.value });
          else Object.assign(body, { lvl: f.lvl.value, add_member: f.add_member.checked });
          try { done(await API.post(`/api/applications/${id}/approve`, body)); }
          catch (e) {
            if (!(e.data && e.data.missing)) throw e;
            missingModal(e.data.missing);   // ข้อมูลเปลี่ยนระหว่างนั้น — เซิร์ฟเวอร์ตรวจซ้ำ
          }
        },
      });
    },
    reject() {
      formModal({
        title: 'ไม่อนุมัติใบสมัคร', subtitle: AVT.label(a), icon: 'x', submitText: 'บันทึกผลไม่อนุมัติ', size: 'sm',
        body: `<div class="field col-12"><label for="rj">เหตุผล <span class="req">*</span></label><textarea class="textarea" id="rj" name="reason" rows="4" placeholder="ผู้สมัครจะเห็นเหตุผลนี้"></textarea></div>`,
        onSubmit: async (f, m) => {
          if (!f.reason.value.trim()) return m.invalid({ reason: 'กรุณาระบุเหตุผล' });
          done(await API.post(`/api/applications/${id}/reject`, { reason: f.reason.value }));
        },
      });
    },
    return() {
      formModal({
        title: 'ส่งกลับให้ผู้สมัครแก้ไข', subtitle: 'ใบสมัครจะกลับเป็นแบบร่าง ผู้สมัครแก้ไขแล้วยืนยันใหม่ได้ (เลขที่เดิม)', icon: 'refresh', submitText: 'ส่งกลับ', size: 'sm',
        body: `<div class="field col-12"><label for="rt">สิ่งที่ต้องแก้ไข <span class="req">*</span></label><textarea class="textarea" id="rt" name="note" rows="4" placeholder="เช่น กรุณาตรวจสอบที่อยู่และลงลายมือชื่อใหม่"></textarea></div>`,
        onSubmit: async (f, m) => {
          if (!f.note.value.trim()) return m.invalid({ note: 'กรุณาระบุสิ่งที่ต้องแก้ไข' });
          done(await API.post(`/api/applications/${id}/return`, { note: f.note.value }));
        },
      });
    },
    unapprove() {
      confirm('ต้องการยกเลิกการอนุมัติใบสมัครนี้หรือไม่?', {
        title: 'ยกเลิกการอนุมัติ', okText: 'ยกเลิกการอนุมัติ', variant: 'warning', item: AVT.label(a), itemSub: AVT.dispName(a.data),
        detail: 'ใบสมัครจะกลับเป็น "รอพิจารณา" ข้อมูลที่เพิ่มในหน้าสมาชิกแล้วจะไม่ถูกลบ',
        onConfirm: async () => done(await API.post(`/api/applications/${id}/unapprove`)),
      });
    },
    reconsider() {
      confirm('นำใบสมัครนี้กลับมาพิจารณาใหม่หรือไม่?', {
        title: 'พิจารณาใหม่', okText: 'นำกลับมาพิจารณา', variant: 'info', item: AVT.label(a),
        onConfirm: async () => done(await API.post(`/api/applications/${id}/reconsider`)),
      });
    },
    leave() {
      formModal({
        title: 'พ้นสภาพสมาชิก', subtitle: 'เว้นว่างเหตุผลแล้วบันทึก เพื่อยกเลิกการพ้นสภาพ', icon: 'logout', size: 'sm', note: false,
        body: `<div class="field col-12"><label for="lv_r">เหตุที่พ้นสภาพ</label><input class="input" id="lv_r" name="reason" value="${esc(a.leave_reason || '')}" placeholder="เช่น สำเร็จการศึกษา / ลาออก"></div>
          <div class="field col-12"><label for="lv_d">วันที่</label><input class="input" id="lv_d" type="date" name="date" value="${esc(a.off.leaveDate || today())}"></div>`,
        onSubmit: async (f) => done(await API.post(`/api/applications/${id}/leave`, { reason: f.reason.value, date: f.date.value })),
      });
    },
    officer() {
      const o = a.off || {}, is06 = a.form_type === '06';
      const lv = o.levels || {};
      const body = is06 ? `
        <div class="field col-12"><span class="label">ผลการพิจารณา (ในแบบฟอร์ม)</span><div class="flex">
          ${[['1', 'อนุมัติ'], ['0', 'ไม่อนุมัติ'], ['', 'ยังไม่ระบุ']].map(([v, l]) => `<label class="check"><input type="radio" name="approve" value="${v}" ${String(o.approve === true ? '1' : o.approve === false ? '0' : '') === v ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
        <div class="field col-12"><label for="of_rs">เหตุผล (กรณีไม่อนุมัติ)</label><input class="input" id="of_rs" name="reason" value="${esc(o.reason || '')}"></div>
        <div class="field col-6"><label for="of_no">ทะเบียนเลขที่</label><input class="input" id="of_no" name="regNo" value="${esc(o.regNo || '')}"></div>
        <div class="field col-6"><label for="of_dt">วันที่</label><input class="input" id="of_dt" type="date" name="regDate" value="${esc(o.regDate || '')}"></div>
        <div class="field col-6"><label for="of_pr">ประธานชมรม</label><input class="input" id="of_pr" name="president" value="${esc(o.president || '')}"></div>
        <div class="field col-6"><label for="of_ad">ครูที่ปรึกษาชมรม</label><input class="input" id="of_ad" name="advisor" value="${esc(o.advisor || '')}"></div>
        <div class="field col-6"><label for="of_c1">ความเห็นประธานชมรม</label><input class="input" id="of_c1" name="comment" value="${esc(o.comment || '')}"></div>
        <div class="field col-6"><label for="of_c2">ความเห็นครูที่ปรึกษา</label><input class="input" id="of_c2" name="comment2" value="${esc(o.comment2 || '')}"></div>`
        : `${Object.entries(AVT.LEVELS).map(([k, l]) => `
          <div class="field col-6"><label for="of_${k}">${l} — เลขที่</label><input class="input" id="of_${k}" name="no_${k}" value="${esc((lv[k] || {}).no || '')}"></div>
          <div class="field col-6"><label for="od_${k}">วันที่</label><input class="input" id="od_${k}" type="date" name="dt_${k}" value="${esc((lv[k] || {}).date || '')}"></div>`).join('')}
          <div class="field col-8"><label for="of_lr">พ้นสภาพสมาชิกเพราะ</label><input class="input" id="of_lr" name="leave_reason" value="${esc(a.leave_reason || '')}"></div>
          <div class="field col-4"><label for="of_ld">วันที่</label><input class="input" id="of_ld" type="date" name="leave_date" value="${esc(o.leaveDate || '')}"></div>`;
      formModal({
        title: 'บันทึกของเจ้าหน้าที่', subtitle: 'ข้อมูลส่วนล่างของแบบฟอร์ม ' + AVT.code(a.form_type), icon: 'edit', size: 'lg', note: false, submitText: 'บันทึกลงแบบฟอร์ม',
        body: body + signInfo(!!o.signed, o.regName),
        onSubmit: async (f) => {
          let p;
          if (is06) {
            const ap = f.querySelector('[name=approve]:checked');
            p = { approve: ap ? ap.value : '', reason: f.reason.value, regNo: f.regNo.value, regDate: f.regDate.value, president: f.president.value, advisor: f.advisor.value, comment: f.comment.value, comment2: f.comment2.value };
          } else {
            const levels = {};
            Object.keys(AVT.LEVELS).forEach(k => { levels[k] = { no: f['no_' + k].value, date: f['dt_' + k].value }; });
            p = { levels, leave_reason: f.leave_reason.value, leave_date: f.leave_date.value };
          }
          p.sign = f.sign.checked;
          done(await API.put(`/api/applications/${id}/officer`, p));
        },
      });
    },
    delete() {
      confirm('ต้องการลบใบสมัครนี้หรือไม่?', {
        title: 'ลบใบสมัคร', okText: 'ลบใบสมัคร', item: AVT.label(a), itemSub: AVT.dispName(a.data),
        detail: 'ลบถาวร รวมประวัติความเคลื่อนไหว (ข้อมูลในหน้าสมาชิกไม่ถูกลบ)',
        onConfirm: async () => { const r = await API.del('/api/applications/' + id); toast(r.message); Nav.go('applications.html'); },
      });
    },
  };

  if (!id) { root.innerHTML = `<div class="card">${emptyHtml('ไม่พบใบสมัคร')}</div>`; return; }
  load();
})();
