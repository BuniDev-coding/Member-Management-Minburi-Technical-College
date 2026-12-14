/* หน้าจัดการผู้ใช้งาน และสำรองข้อมูล */
(function () {
  const { esc, Fmt, toast, modal, confirm, avatar, setLoading, options } = UI;
  Layout.init({ active: 'users', title: 'บัญชีเจ้าหน้าที่ / สำรองข้อมูล', subtitle: 'บัญชี ADMIN และนายทะเบียน (อวท.๑๐ / อวท.๐๖) และการสำรองข้อมูล' });
  if (!Auth.canAny('users', 'backup')) { Auth.require('users'); return; }

  document.querySelectorAll('[data-icon]').forEach(e => { e.innerHTML = Icons[e.dataset.icon]; });
  let permInfo = null, users = [];

  // =====================================================================
  // ผู้ใช้งาน
  // =====================================================================
  if (Auth.can('users')) {
    document.getElementById('usersCard').hidden = false;
    const add = document.getElementById('btnAddUser');
    add.innerHTML = Icons.userPlus + 'เพิ่มบัญชีเจ้าหน้าที่';
    add.addEventListener('click', () => edit());
    API.get('/api/users/permissions').then(r => { permInfo = r; loadUsers(); });
  }

  const ROLE_BADGE = { superadmin: '', registrar: 'blue' };
  const SCOPE_BADGE = { all: 'green', '10': 'gold', '06': 'blue' };
  let filter = { q: '', role: '' };

  async function loadUsers() {
    const body = document.getElementById('userBody');
    try {
      const r = await API.get('/api/users', filter);
      users = r.items;
      const me = Auth.user || {};
      renderFilters(r.counts);
      body.innerHTML = users.map(u => `<tr>
        <td><div class="person">${avatar({ first_name: u.full_name, id: u.id })}<div><div class="p-main">${esc(u.display_name || u.full_name)}${u.id === me.id ? ' <span class="badge">คุณ</span>' : ''}</div>
          <div class="p-sub">@${esc(u.username)}${u.position_title ? ' · ' + esc(u.position_title) : ''}</div>
          <div class="p-sub">${[u.phone && Fmt.phone ? Fmt.phone(u.phone) : u.phone, u.email].filter(Boolean).map(esc).join(' · ')}</div></div></div></td>
        <td><span class="badge ${ROLE_BADGE[u.role] || 'gray'}">${esc(u.role_label || u.role)}</span></td>
        <td>${u.role === 'superadmin' ? '<span class="text-muted text-sm">ทั้งระบบ</span>'
          : `<span class="badge ${SCOPE_BADGE[u.form_scope] || 'gray'}">${esc(u.scope_label || '')}</span>${u.form_scope === '06' ? `<div class="p-sub" style="margin-top:4px">${esc(u.club_name || 'ทุกชมรม')}</div>` : ''}`}</td>
        <td class="text-sm">${u.last_login ? Fmt.datetime(u.last_login) : '<span class="text-muted">ยังไม่เคยเข้าระบบ</span>'}</td>
        <td><span class="status ${u.is_active && !u.locked ? 'active' : 'inactive'}">${!u.is_active ? 'ระงับ' : u.locked ? 'ล็อกชั่วคราว' : 'ใช้งาน'}</span>
          ${u.must_change_password ? '<div class="p-sub" style="margin-top:4px">รอเปลี่ยนรหัสผ่าน</div>' : ''}</td>
        <td class="col-act"><button class="icon-btn sm" data-menu="${u.id}" aria-label="ตัวเลือก">${Icons.more}</button></td></tr>`).join('')
        || `<tr><td colspan="6">${UI.emptyHtml('ไม่พบบัญชีผู้ใช้งาน', 'ลองเปลี่ยนคำค้นหาหรือบทบาท')}</td></tr>`;
      body.querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', () => {
        const u = users.find(x => x.id === +b.dataset.menu);
        const editable = canManage(u);
        const items = [{ label: editable ? 'แก้ไขข้อมูล / บทบาท' : 'ดูข้อมูล (แก้ไขได้เฉพาะ ADMIN)', icon: Icons.edit, onClick: () => editable && edit(u) }];
        if (editable && u.id !== me.id) {
          items.push({ label: 'ออกรหัสผ่านชั่วคราว', icon: Icons.key, onClick: () => resetPw(u) });
          if (u.locked) items.push({ label: 'ปลดล็อกบัญชี', icon: Icons.check, onClick: () => act(u, 'unlock') });
          items.push({ label: u.is_active ? 'ระงับการใช้งาน' : 'เปิดใช้งาน', icon: Icons.shield, onClick: () => toggleActive(u) });
          items.push({ label: 'บังคับออกจากระบบทุกอุปกรณ์', icon: Icons.logout, onClick: () => act(u, 'revoke') });
          items.push('-', { label: 'ลบผู้ใช้งาน', icon: Icons.trash, danger: true, onClick: () => remove(u) });
        }
        UI.popMenu(b, items);
      }));
    } catch (e) { body.innerHTML = `<tr><td colspan="6">${UI.emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</td></tr>`; }
  }

  const isRoot = () => Auth.user && Auth.user.role === 'superadmin';
  const canManage = () => isRoot();

  let filtersReady = false;
  function renderFilters(counts) {
    const head = document.querySelector('#usersCard .card-head');
    let bar = document.getElementById('userFilters');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'userFilters'; bar.className = 'flex'; bar.style.cssText = 'gap:8px;flex-wrap:wrap;padding:0 0 12px';
      head.insertAdjacentElement('afterend', bar);
    }
    if (!filtersReady) {
      bar.innerHTML = `<input class="input" type="search" id="uq" placeholder="ค้นหาชื่อ ชื่อผู้ใช้ อีเมล เบอร์โทร" style="max-width:280px" aria-label="ค้นหาผู้ใช้งาน">
        <select class="select" id="urole" style="max-width:220px" aria-label="กรองตามบทบาท"></select>`;
      const q = bar.querySelector('#uq');
      q.addEventListener('input', UI.debounce(() => { filter.q = q.value.trim(); loadUsers(); }, 300));
      bar.querySelector('#urole').addEventListener('change', (e) => { filter.role = e.target.value; loadUsers(); });
      filtersReady = true;
    }
    const sel = bar.querySelector('#urole');
    sel.innerHTML = `<option value="">ทุกบทบาท (${counts.all})</option>` + Object.entries(permInfo.all_roles)
      .map(([k, v]) => `<option value="${k}" ${filter.role === k ? 'selected' : ''}>${esc(v)} (${counts[k] || 0})</option>`).join('');
  }

  function showTempPassword(u, pw, title) {
    modal({
      title: title || 'รหัสผ่านชั่วคราว', icon: 'key', size: 'sm',
      body: `<p>แจ้งรหัสผ่านนี้ให้ <b>${esc(u.display_name || u.full_name)}</b> (@${esc(u.username)}) ทางช่องทางที่ปลอดภัย</p>
        <div class="input temp-pw">${esc(pw)}</div>
        <p class="hint" style="margin-top:10px">ผู้ใช้ต้องตั้งรหัสผ่านใหม่ของตนเองทันทีที่เข้าสู่ระบบครั้งแรก · ระบบจะไม่แสดงรหัสนี้อีก</p>`,
    });
  }

  function resetPw(u) {
    confirm('ออกรหัสผ่านชั่วคราวให้บัญชีนี้?', {
      title: 'ออกรหัสผ่านชั่วคราว', okText: 'ออกรหัสผ่าน', variant: 'warning', item: u.display_name || u.full_name, itemSub: '@' + u.username,
      detail: 'รหัสผ่านเดิมจะใช้ไม่ได้ และอุปกรณ์ที่เข้าระบบอยู่จะถูกออกจากระบบทันที',
      onConfirm: async () => { const r = await API.post(`/api/users/${u.id}/reset-password`); loadUsers(); showTempPassword(u, r.password); },
    });
  }

  async function act(u, what) {
    try { const r = await API.post(`/api/users/${u.id}/${what}`); toast(r.message); loadUsers(); }
    catch (e) { toast(e.message, 'error'); }
  }

  async function toggleActive(u) {
    const go = async () => { const r = await API.put('/api/users/' + u.id, { is_active: !u.is_active }); toast(r.message); loadUsers(); };
    if (!u.is_active) { try { await go(); } catch (e) { toast(e.message, 'error'); } return; }
    confirm('ระงับการใช้งานบัญชีนี้?', {
      title: 'ระงับบัญชี', okText: 'ระงับบัญชี', item: u.display_name || u.full_name, itemSub: '@' + u.username,
      detail: 'ผู้ใช้จะถูกออกจากระบบทันทีและเข้าสู่ระบบไม่ได้จนกว่าจะเปิดใช้งานอีกครั้ง',
      onConfirm: go,
    });
  }

  const SCOPE_HINT = {
    all: 'พิจารณาใบสมัครทั้ง อวท.๑๐ และ อวท.๐๖ ทุกชมรม และดูแลทะเบียนสมาชิก',
    '10': 'พิจารณาใบสมัคร อวท.๑๐ (ระดับองค์การ) และดูแลทะเบียนสมาชิก',
    '06': 'พิจารณาใบสมัคร อวท.๐๖ (ระดับชมรม) เท่านั้น — เลือกชมรมเพื่อจำกัดให้เห็นเฉพาะชมรมนั้น',
  };

  function edit(u = null) {
    if (!permInfo || !permInfo.scopes) {   // หน้าเว็บใหม่แต่เซิร์ฟเวอร์ยังรันโค้ดเก่า
      toast('เซิร์ฟเวอร์ยังเป็นเวอร์ชันเก่า กรุณารีสตาร์ตระบบ (ปิดแล้วเปิด app.py ใหม่) แล้วลองอีกครั้ง', 'error');
      return;
    }
    const isNew = !u;
    u = u || { role: 'registrar', form_scope: 'all', is_active: true };
    const roles = Object.entries(permInfo.roles).map(([k, v]) => ({ id: k, name: v }));
    const clubs = permInfo.clubs.filter(c => c.is_active || c.id === u.club_id);
    const full = (u.full_name || '').trim(), sp = full.indexOf(' ');
    const first = sp > 0 ? full.slice(0, sp) : full, last = sp > 0 ? full.slice(sp + 1) : '';
    const self = !isNew && u.id === (Auth.user || {}).id;
    UI.formModal({
      title: isNew ? 'เพิ่มบัญชีเจ้าหน้าที่' : 'แก้ไขบัญชีเจ้าหน้าที่', size: 'lg', icon: isNew ? 'userPlus' : 'shield',
      subtitle: isNew ? 'สร้างบัญชี ADMIN หรือนายทะเบียน' : `บัญชี @${u.username}`,
      submitText: isNew ? 'สร้างบัญชี' : 'บันทึกการแก้ไข',
      body: `
        <div class="col-12 form-section mt-0">ข้อมูลประจำตัว</div>
        <div class="field col-4"><label for="uf_prefix">คำนำหน้า</label><select class="select" id="uf_prefix" name="prefix">${options(['', ...permInfo.prefixes].map(p => ({ id: p, name: p || '-' })), { selected: u.prefix || '' })}</select></div>
        <div class="field col-4"><label for="uf_first">ชื่อ <span class="req">*</span></label><input class="input" id="uf_first" name="first_name" maxlength="60" autocomplete="off" value="${esc(first)}" placeholder="เช่น สมชาย"></div>
        <div class="field col-4"><label for="uf_last">นามสกุล <span class="req">*</span></label><input class="input" id="uf_last" name="last_name" maxlength="60" autocomplete="off" value="${esc(last)}" placeholder="เช่น ใจดี"></div>
        <div class="field col-6"><label for="uf_pos">ตำแหน่ง / หน้าที่</label><input class="input" id="uf_pos" name="position_title" maxlength="150" value="${esc(u.position_title || '')}" placeholder="เช่น ครูที่ปรึกษาชมรม"></div>
        <div class="field col-6"><label for="uf_phone">เบอร์โทรศัพท์</label><input class="input" id="uf_phone" name="phone" inputmode="tel" maxlength="12" value="${esc(u.phone || '')}" placeholder="0812345678"></div>
        <div class="field col-12"><label for="uf_email">อีเมล <small class="text-muted">(ไม่บังคับ)</small></label><input class="input" id="uf_email" type="email" name="email" value="${esc(u.email || '')}"></div>
        <div class="col-12 form-section">บัญชีเข้าสู่ระบบ</div>
        <div class="field col-6"><label for="uf_user">ชื่อผู้ใช้ <span class="req">*</span></label><input class="input" id="uf_user" name="username" autocomplete="off" autocapitalize="none" value="${esc(u.username || '')}" ${isNew ? 'placeholder="เช่น somchai.j"' : 'readonly'}></div>
        <div class="field col-6"><label for="uf_pass">${isNew ? 'รหัสผ่านเริ่มต้น' : 'ตั้งรหัสผ่านใหม่'}</label><input class="input" id="uf_pass" type="password" name="password" autocomplete="new-password" placeholder="${isNew ? 'เว้นว่าง = ระบบสุ่มรหัสชั่วคราวให้' : 'เว้นว่างถ้าไม่เปลี่ยน'}"><span class="hint">ผู้ใช้ต้องเปลี่ยนรหัสผ่านเองเมื่อเข้าสู่ระบบครั้งแรก</span></div>
        <div class="col-12 form-section">บทบาทและขอบเขตงาน</div>
        <div class="field col-6"><label for="uf_role">บทบาท <span class="req">*</span></label><select class="select" id="uf_role" name="role" ${self ? 'disabled' : ''}>${options(roles, { selected: u.role })}</select>${self ? '<span class="hint">เปลี่ยนบทบาทของตัวเองไม่ได้</span>' : ''}</div>
        <div class="field col-6"><span class="label">สถานะบัญชี</span><label class="check option-box"><span class="switch"><input type="checkbox" name="is_active" ${u.is_active ? 'checked' : ''} ${self ? 'disabled' : ''}><span></span></span>
          <span><b>เปิดใช้งาน</b><small>ปิดเพื่อระงับการเข้าสู่ระบบ</small></span></label></div>
        <div class="field col-12" data-scopewrap><span class="label">ดูแลใบสมัคร <span class="req">*</span></span>
          <div class="scope-pick">${['all', '10', '06'].filter(k => permInfo.scopes[k]).map(k => [k, permInfo.scopes[k]]).map(([k, v]) =>
            `<label class="check option-box"><input type="radio" name="form_scope" value="${k}" ${(u.form_scope || 'all') === k ? 'checked' : ''}><span><b>${esc(v)}</b></span></label>`).join('')}</div></div>
        <div class="field col-12" data-clubwrap><label for="uf_club">ชมรมที่รับผิดชอบ <small class="text-muted">(ไม่บังคับ)</small></label><select class="select" id="uf_club" name="club_id">${options(clubs, { selected: u.club_id, placeholder: '— ทุกชมรม —' })}</select></div>
        <p class="col-12 hint" data-rolehint style="margin:0"></p>`,
      onReady: (f) => {
        const sync = () => {
          const admin = f.role.value === 'superadmin';
          const scope = (f.querySelector('[name=form_scope]:checked') || {}).value || 'all';
          f.querySelector('[data-scopewrap]').hidden = admin;
          f.querySelector('[data-clubwrap]').hidden = admin || scope !== '06';
          f.querySelector('[data-rolehint]').textContent = admin
            ? 'ADMIN จัดการได้ทั้งระบบ รวมถึงบัญชีเจ้าหน้าที่ การตั้งค่า และการสำรองข้อมูล'
            : SCOPE_HINT[scope];
        };
        f.role.addEventListener('change', sync);
        f.querySelectorAll('[name=form_scope]').forEach(r => r.addEventListener('change', sync));
        sync();
      },
      onSubmit: async (f, m) => {
        const errs = {};
        const clean = (v) => v.trim().replace(/\s+/g, ' ');
        if (isNew && !/^[A-Za-z0-9][\w.]{2,49}$/.test(f.username.value.trim())) errs.username = 'อย่างน้อย 3 ตัว ใช้ได้เฉพาะ a-z, 0-9, _ และ .';
        const firstName = clean(f.first_name.value), lastName = clean(f.last_name.value);
        if (!firstName) errs.first_name = 'กรุณากรอกชื่อ';
        if (!lastName) errs.last_name = 'กรุณากรอกนามสกุล';
        if (f.email.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.value.trim())) errs.email = 'รูปแบบอีเมลไม่ถูกต้อง';
        const phone = f.phone.value.replace(/\D/g, '');
        if (phone && !/^0\d{8,9}$/.test(phone)) errs.phone = 'เบอร์โทรศัพท์ 9–10 หลัก ขึ้นต้นด้วย 0';
        if (f.password.value) { const p = UI.passwordProblem(f.password.value, f.username.value.trim()); if (p) errs.password = p; }
        if (Object.keys(errs).length) return m.invalid(errs);
        const role = f.role.value, scope = (f.querySelector('[name=form_scope]:checked') || {}).value || 'all';
        const body = {
          prefix: f.prefix.value, first_name: firstName, last_name: lastName, position_title: f.position_title.value,
          phone, email: f.email.value.trim(), role,
          form_scope: role === 'superadmin' ? 'all' : scope,
          club_id: role !== 'superadmin' && scope === '06' && f.club_id.value ? +f.club_id.value : null,
        };
        if (!self) body.is_active = f.is_active.checked;
        if (isNew) body.username = f.username.value.trim();
        if (f.password.value) body.password = f.password.value;
        const r = isNew ? await API.post('/api/users', body) : await API.put('/api/users/' + u.id, body);
        toast(r.message); loadUsers();
        if (r.temp_password) showTempPassword(r.item, r.temp_password, 'สร้างบัญชีแล้ว — รหัสผ่านชั่วคราว');
        if (self) Auth.refresh().then(() => location.reload());
      },
    });
  }

  function remove(u) {
    confirm('ต้องการลบบัญชีผู้ใช้งานนี้หรือไม่?', {
      title: 'ลบผู้ใช้งาน', okText: 'ลบผู้ใช้งาน', item: u.display_name || u.full_name, itemSub: '@' + u.username,
      detail: 'ผู้ใช้นี้จะเข้าสู่ระบบไม่ได้อีก หากต้องการระงับชั่วคราว ให้เลือก "ระงับการใช้งาน" แทน',
      onConfirm: async () => { const r = await API.del('/api/users/' + u.id); toast(r.message); loadUsers(); },
    });
  }

  // =====================================================================
  // สำรองข้อมูล
  // =====================================================================
  if (Auth.can('backup')) {
    document.getElementById('backupCard').hidden = false;
    const btn = document.getElementById('btnBackup');
    btn.innerHTML = Icons.database + 'สำรองข้อมูลตอนนี้';
    btn.addEventListener('click', async () => {
      setLoading(btn, true, 'กำลังสำรองข้อมูล...');
      try { const r = await API.post('/api/backups'); toast(r.message); loadBackups(); }
      catch (e) { toast(e.message, 'error'); } finally { setLoading(btn, false); }
    });
    loadBackups();
  }

  async function loadBackups() {
    const body = document.getElementById('backupBody');
    try {
      const res = await API.get('/api/backups'), items = res.items, auto = res.auto;
      const info = document.getElementById('autoBackup');
      info.className = 'hint ' + (auto.ok ? 'ok' : 'error');
      info.textContent = `สำรองอัตโนมัติทุกวัน ${auto.at} น. ${auto.keep_days > 0 ? `(เก็บ ${auto.keep_days} วัน) ` : ''}· `
        + [auto.time && 'ล่าสุด ' + Fmt.datetime(auto.time), auto.message, auto.copied && 'คัดลอกสำเนาแล้ว'].filter(Boolean).join(' · ');
      body.innerHTML = items.map(b => `<tr>
        <td class="num">${Icons.database.replace('<svg', '<svg style="width:16px;vertical-align:-3px;color:var(--primary);margin-right:6px"')}${esc(b.name)} <span class="badge ${b.auto ? 'green' : 'gray'}">${b.auto ? 'อัตโนมัติ' : 'สำรองเอง'}</span>${b.has_uploads ? '' : ' <span class="badge orange">ไม่มีรูป</span>'}</td>
        <td>${Fmt.datetime(b.created_at)}</td><td class="num">${Fmt.size(b.size)}</td>
        <td style="text-align:right;white-space:nowrap">
          <button class="btn btn-sm" data-dl="${esc(b.name)}">${Icons.download}ดาวน์โหลด</button>
          <button class="icon-btn sm danger" data-del="${esc(b.name)}" aria-label="ลบไฟล์สำรอง">${Icons.trash}</button>
        </td></tr>`).join('') || `<tr><td colspan="4">${UI.emptyHtml('ยังไม่มีไฟล์สำรอง', 'กดปุ่ม "สำรองข้อมูลตอนนี้" เพื่อสร้างไฟล์สำรองแรก')}</td></tr>`;
      body.querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', async () => {
        setLoading(b, true);
        try { await API.download('/api/backups/' + b.dataset.dl, null, b.dataset.dl); } catch (e) { toast(e.message, 'error'); } finally { setLoading(b, false); }
      }));
      body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
        const it = items.find(x => x.name === b.dataset.del) || {};
        confirm('ต้องการลบไฟล์สำรองนี้หรือไม่?', {
          title: 'ลบไฟล์สำรอง', okText: 'ลบไฟล์', item: b.dataset.del,
          itemSub: it.created_at ? `สำรองเมื่อ ${Fmt.datetime(it.created_at)} · ${Fmt.size(it.size)}` : '',
          detail: 'ถ้าลบแล้วจะกู้คืนข้อมูลจากไฟล์นี้ไม่ได้',
          onConfirm: async () => { const r = await API.del('/api/backups/' + b.dataset.del); toast(r.message); loadBackups(); },
        });
      }));
    } catch (e) { body.innerHTML = `<tr><td colspan="4">${UI.emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</td></tr>`; }
  }
})();
