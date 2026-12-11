/* หน้าบัญชีนักเรียน (ผู้ใช้หน้าบ้าน) */
(function () {
  const { esc, Fmt, toast, confirm, formModal, modal, options, debounce, emptyHtml, loadingHtml } = UI;
  Layout.init({ active: 'students', title: 'นักเรียน / ผู้ใช้งาน', subtitle: 'ผู้ใช้หน้าบ้านที่สมัครใช้งานเพื่อยื่นใบสมัครออนไลน์', search: false });
  if (!Auth.require('applications')) return;

  const st = { q: '', status: '', page: 1, per_page: 25 };
  const root = document.getElementById('stuCard');
  root.innerHTML = `<div class="card-head"><div class="tabs" id="tabs"></div>
      <div class="toolbar"><div class="search-inline">${Icons.search}<input class="input" id="fQ" type="search" placeholder="ชื่อ รหัสนักศึกษา ชื่อผู้ใช้..."></div></div></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>นักเรียน</th><th>สาขาวิชา / ระดับชั้น</th><th>โปรไฟล์</th><th>ใบสมัคร</th><th>เข้าระบบล่าสุด</th><th>สถานะ</th><th class="col-act"></th></tr></thead>
      <tbody id="body"><tr><td colspan="7">${loadingHtml()}</td></tr></tbody></table></div>
    <div class="table-foot"><span id="pgInfo"></span><div class="pager" id="pager"></div></div>`;
  const $ = (s) => root.querySelector(s);
  $('#fQ').addEventListener('input', debounce((e) => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300));
  let items = [], deps = [], levels = [];
  UI.getMeta().then(m => { deps = m.departments || []; levels = m.levels || []; }).catch(() => {});

  const av = (s) => s.avatar ? `<span class="avatar"><img src="${esc(s.avatar)}" alt=""></span>` : UI.avatar({ first_name: s.first_name, id: s.id });

  async function load() {
    try {
      const r = await API.get('/api/students', st);
      items = r.items;
      $('#tabs').innerHTML = [['', 'ทั้งหมด', r.counts.all], ['active', 'ใช้งาน', r.counts.active], ['inactive', 'ระงับ', r.counts.inactive]]
        .map(([k, l, n]) => `<button type="button" class="tab ${st.status === k ? 'active' : ''}" data-st="${k}">${l} <span class="badge gray" style="margin-left:4px">${n}</span></button>`).join('');
      $('#tabs').querySelectorAll('[data-st]').forEach(b => b.addEventListener('click', () => { st.status = b.dataset.st; st.page = 1; load(); }));
      $('#body').innerHTML = items.map(s => `<tr>
        <td><div class="person">${av(s)}<div><div class="p-main">${esc(s.full_name)}</div><div class="p-sub">@${esc(s.username)} · ${esc(s.student_code || '')}</div></div></div></td>
        <td class="text-sm">${esc(s.major_name || '-')}<div class="text-muted">${esc(s.level || '')}</div></td>
        <td style="min-width:110px"><div class="pf-bar"><i style="width:${s.profile_pct}%"></i></div><div class="text-sm text-muted">${s.profile_pct}%${s.has_signature ? ' · มีลายเซ็น' : ''}</div></td>
        <td><div class="flex" style="gap:4px">${s.apps.map(a => `<a href="application-view.html?id=${a.id}" title="${esc(a.label)}">${AVT.badge({ status: a.status })}</a>`).join('') || '<span class="text-muted text-sm">ยังไม่สมัคร</span>'}</div></td>
        <td class="text-sm">${s.last_login ? Fmt.datetime(s.last_login) : '-'}</td>
        <td><span class="status ${s.is_active ? 'active' : 'inactive'}">${s.is_active ? 'ใช้งาน' : 'ระงับ'}</span></td>
        <td class="col-act"><button class="icon-btn sm" data-menu="${s.id}" aria-label="ตัวเลือก">${Icons.more}</button></td></tr>`).join('')
        || `<tr><td colspan="7">${emptyHtml('ไม่พบบัญชีนักเรียน', 'นักเรียนสมัครใช้งานได้ที่หน้าบ้าน (student.html)')}</td></tr>`;
      $('#body').querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', () => {
        const s = items.find(x => x.id === +b.dataset.menu);
        UI.popMenu(b, [
          { label: 'ดูรายละเอียด', icon: Icons.eye, onClick: () => view(s) },
          { label: 'แก้ไขข้อมูล', icon: Icons.edit, onClick: () => edit(s) },
          { label: 'ออกรหัสผ่านชั่วคราว', icon: Icons.key, onClick: () => reset(s) },
          { label: s.is_active ? 'ระงับบัญชี' : 'เปิดใช้งานบัญชี', icon: Icons.lock, onClick: () => toggle(s) },
          '-', { label: 'ลบบัญชี', icon: Icons.trash, danger: true, onClick: () => remove(s) },
        ]);
      }));
      pager(r);
    } catch (e) { $('#body').innerHTML = `<tr><td colspan="7">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</td></tr>`; }
  }

  function pager(r) {
    const page = r.page, pages = r.pages || 1;
    const from = r.total ? (page - 1) * r.per_page + 1 : 0, to = Math.min(page * r.per_page, r.total);
    $('#pgInfo').textContent = `แสดง ${from}-${to} จาก ${Fmt.number(r.total)} บัญชี`;
    $('#pager').innerHTML = `<button data-p="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹</button><button class="active">${page} / ${pages}</button><button data-p="${page + 1}" ${page >= pages ? 'disabled' : ''}>›</button>`;
    $('#pager').querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => { st.page = +b.dataset.p; load(); }));
  }

  async function view(s) {
    const m = modal({ title: s.full_name, subtitle: '@' + s.username, icon: 'user', size: 'lg', body: loadingHtml() });
    try {
      const d = (await API.get('/api/students/' + s.id)).item;
      const addr = [d.house_no, d.soi && 'ซ.' + d.soi, d.road && 'ถ.' + d.road, d.sub_district, d.district, d.province, d.postcode].filter(Boolean).join(' ');
      m.body.innerHTML = `<div class="grid grid-2"><div class="kv">
          <div><span>รหัสนักศึกษา</span><span>${esc(d.student_code || '-')}</span></div>
          <div><span>สาขาวิชา</span><span>${esc(d.major_name || '-')} ${d.field_name ? '· ' + esc(d.field_name) : ''}</span></div>
          <div><span>ระดับชั้น</span><span>${esc(d.level || '-')}</span></div>
          <div><span>วันเกิด</span><span>${d.birth_date ? Fmt.date(d.birth_date, true) : '-'}</span></div>
          <div><span>เลขประจำตัวประชาชน</span><span>${d.has_national_id ? 'บันทึกแล้ว (เข้ารหัส)' : '<span class="text-muted">ยังไม่บันทึก — ลืมรหัสผ่านต้องให้นายทะเบียนออกรหัสชั่วคราว</span>'}</span></div>
          <div><span>โทรศัพท์</span><span>${Fmt.phone(d.phone)}</span></div>
          <div><span>อีเมล</span><span>${esc(d.email || '-')}</span></div>
          <div><span>ที่อยู่</span><span>${esc(addr || '-')}</span></div>
          <div><span>บิดา / มารดา</span><span>${esc(d.father_name || '-')} / ${esc(d.mother_name || '-')}</span></div>
          <div><span>สมัครเมื่อ</span><span>${Fmt.datetime(d.created_at)}</span></div>
        </div><div>
          <div class="label" style="margin-bottom:6px">ลายมือชื่อประจำตัว</div>
          ${d.signature ? `<img src="${esc(d.signature)}" alt="ลายมือชื่อ" style="max-height:80px;border:1px solid var(--border);border-radius:8px;padding:6px;background:#fff">` : '<span class="text-muted">ยังไม่มี</span>'}
          <div class="label" style="margin:14px 0 6px">ใบสมัคร</div>
          ${d.apps.map(a => `<div class="flex" style="margin-bottom:6px">${AVT.typeBadge(a.form_type)} <a href="application-view.html?id=${a.id}">${esc(a.label)}</a> ${AVT.badge(a)}</div>`).join('') || '<span class="text-muted">ยังไม่สมัคร</span>'}
        </div></div>`;
      m.body.querySelectorAll('a[href]').forEach(x => x.addEventListener('click', () => m.close()));
    } catch (e) { m.body.innerHTML = emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message); }
  }

  function edit(s) {
    formModal({
      title: 'แก้ไขข้อมูลบัญชีนักเรียน', subtitle: '@' + s.username, icon: 'edit',
      body: `<div class="field col-4"><label for="s_pre">คำนำหน้า</label><select class="select" id="s_pre" name="prefix">${options(['นาย', 'นางสาว', 'นาง'], { selected: s.prefix })}</select></div>
        <div class="field col-4"><label for="s_fn">ชื่อ <span class="req">*</span></label><input class="input" id="s_fn" name="first_name" value="${esc(s.first_name)}"></div>
        <div class="field col-4"><label for="s_ln">นามสกุล <span class="req">*</span></label><input class="input" id="s_ln" name="last_name" value="${esc(s.last_name)}"></div>
        <div class="field col-6"><label for="s_code">รหัสนักศึกษา</label><input class="input" id="s_code" name="student_code" value="${esc(s.student_code || '')}"></div>
        <div class="field col-6"><label for="s_ph">โทรศัพท์</label><input class="input" id="s_ph" name="phone" value="${esc(s.phone || '')}"></div>
        <div class="field col-6"><label for="s_dep">สาขาวิชา</label><select class="select" id="s_dep" name="department_id">${options(deps, { selected: s.department_id, placeholder: '— ไม่ระบุ —' })}</select></div>
        <div class="field col-6"><label for="s_lv">ระดับชั้น</label><select class="select" id="s_lv" name="level">${options(levels, { selected: s.level, placeholder: '— ไม่ระบุ —' })}</select></div>
        <div class="field col-12"><label for="s_em">อีเมล</label><input class="input" id="s_em" name="email" type="email" value="${esc(s.email || '')}"></div>
        <div class="field col-12"><span class="label">วันเดือนปีเกิด</span><div class="bd-row" data-bd></div><input type="hidden" name="birth_date"></div>
        <div class="field col-12"><label for="s_nid">เลขประจำตัวประชาชน ${s.has_national_id ? '<small class="text-muted">(บันทึกแล้ว · กรอกเฉพาะเมื่อต้องการแก้ไข)</small>' : '<small class="text-muted">(ยังไม่บันทึก)</small>'}</label>
          <input class="input" id="s_nid" name="national_id" inputmode="numeric" maxlength="17" autocomplete="off" placeholder="x-xxxx-xxxxx-xx-x">
          <span class="hint">ตรวจกับบัตรประชาชน/บัตรนักเรียนของนักเรียนก่อนบันทึก · นักเรียนใช้เลขนี้ยืนยันตัวตนเมื่อลืมรหัสผ่าน</span></div>`,
      onReady: (f) => { UI.bindThaiId(f.national_id); UI.bindBirthSelects(f.querySelector('[data-bd]'), f.birth_date, s.birth_date); },
      onSubmit: async (f, m) => {
        if (!f.first_name.value.trim() || !f.last_name.value.trim()) return m.invalid({ first_name: 'กรุณากรอกชื่อ–นามสกุล' });
        const body = Object.fromEntries(new FormData(f));
        body.national_id = body.national_id.replace(/\D/g, '');
        if (body.national_id) { const e = UI.nationalIdProblem(body.national_id); if (e) return m.invalid({ national_id: e }); }
        const r = await API.put('/api/students/' + s.id, body);
        toast(r.message); load();
      },
    });
  }

  function reset(s) {
    formModal({
      title: 'ออกรหัสผ่านชั่วคราว', subtitle: `${s.full_name} (@${s.username})`, icon: 'key', size: 'sm', submitText: 'ออกรหัสผ่าน', note: false,
      body: `<div class="field col-12"><label for="rp">รหัสผ่านชั่วคราว</label><input class="input" id="rp" name="password" autocomplete="off" placeholder="เว้นว่างเพื่อสุ่มรหัสผ่านให้"></div>
        <p class="hint col-12" style="margin:0">นักเรียนต้องตั้งรหัสผ่านใหม่ของตนเองทันทีที่เข้าสู่ระบบ และอุปกรณ์ที่เข้าระบบอยู่จะถูกออกจากระบบ · ควรตรวจสอบตัวตนนักเรียน (บัตรนักเรียน) ก่อนออกรหัส</p>`,
      onSubmit: async (f, m) => {
        if (f.password.value) { const p = UI.passwordProblem(f.password.value, s.username); if (p) return m.invalid({ password: p }); }
        const r = await API.post(`/api/students/${s.id}/reset-password`, f.password.value ? { password: f.password.value } : {});
        modal({ title: 'ออกรหัสผ่านชั่วคราวแล้ว', icon: 'key', size: 'sm', body: `<p>แจ้งรหัสผ่านนี้ให้นักเรียน <b>@${esc(s.username)}</b></p><div class="input temp-pw">${esc(r.password)}</div><p class="hint" style="margin-top:10px">นักเรียนเข้าสู่ระบบด้วยชื่อผู้ใช้งานหรือรหัสนักศึกษา แล้วตั้งรหัสผ่านใหม่</p>` });
      },
    });
  }

  async function toggle(s) {
    try { const r = await API.put('/api/students/' + s.id, { is_active: !s.is_active }); toast(r.message); load(); }
    catch (e) { toast(e.message, 'error'); }
  }

  function remove(s) {
    confirm('ต้องการลบบัญชีนักเรียนนี้หรือไม่?', {
      title: 'ลบบัญชีนักเรียน', okText: 'ลบบัญชี', item: s.full_name, itemSub: `@${s.username} · ใบสมัคร ${s.apps.length} รายการ`,
      detail: 'ใบสมัครและการแจ้งเตือนทั้งหมดของบัญชีนี้จะถูกลบด้วย (ข้อมูลในหน้าสมาชิกไม่ถูกลบ) หากต้องการหยุดใช้งานชั่วคราว ให้ระงับบัญชีแทน',
      onConfirm: async () => { const r = await API.del('/api/students/' + s.id); toast(r.message); load(); },
    });
  }

  load();
})();
