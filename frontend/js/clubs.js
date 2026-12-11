/* หน้าสาขาวิชา & ชมรมวิชาชีพ (สาขาวิชาใช้กับโปรไฟล์/ใบสมัคร อวท.10 · ชมรมใช้กับ อวท.06) */
(function () {
  const { esc, toast, confirm, formModal, modal, options, emptyHtml, loadingHtml, Fmt } = UI;
  Layout.init({ active: 'clubs', title: 'สาขาวิชา & ชมรม', subtitle: 'สาขาวิชาของนักเรียน และชมรมวิชาชีพสำหรับใบสมัคร อวท.๐๖' });
  if (!Auth.require('applications')) return;

  // สิทธิ์ชมรม (ตรวจซ้ำที่เซิร์ฟเวอร์):
  //   canManage = เพิ่ม/ลบ/แก้ชื่อชมรมได้ทุกชมรม — ADMIN, นายทะเบียน อวท.10+06, นายทะเบียน อวท.06 ทุกชมรม
  //   canEdit   = แก้ชื่อ + ลายมือชื่อประธาน/ครูที่ปรึกษา — รวมนายทะเบียน อวท.06 ประจำชมรม (เฉพาะชมรมตน)
  const me = Auth.user || {};
  const canManage = me.club_manage !== undefined ? me.club_manage : me.org_wide !== false;
  const canEdit = me.club_edit !== undefined ? me.club_edit : true;
  const clubOnly = me.org_wide === false;   // สาขาวิชา: เฉพาะระดับองค์การ
  const body = document.getElementById('clubBody');
  const add = document.getElementById('btnAddClub');
  add.innerHTML = Icons.plus + 'เพิ่มชมรม';
  add.addEventListener('click', () => edit());
  add.hidden = !canManage;
  let items = [], deps = [];

  const depBody = document.getElementById('depBody');
  const addDep = document.getElementById('btnAddDep');
  addDep.innerHTML = Icons.plus + 'เพิ่มสาขาวิชา';
  addDep.addEventListener('click', () => editDep());
  addDep.hidden = clubOnly;

  function renderDeps() {
    depBody.innerHTML = deps.map(d => {
      const nClub = items.filter(c => c.department_id === d.id).length;
      return `<tr><td class="text-muted">${esc(d.code || '-')}</td><td><b>${esc(d.name)}</b></td>
        <td class="num">${Fmt.number(d.student_count || 0)}</td><td class="num">${nClub || '-'}</td>
        <td class="col-act">${addDep.hidden ? '' : `<button class="icon-btn sm" data-dmenu="${d.id}" aria-label="ตัวเลือก">${Icons.more}</button>`}</td></tr>`;
    }).join('') || `<tr><td colspan="5">${emptyHtml('ยังไม่มีสาขาวิชา', 'กด "เพิ่มสาขาวิชา" เพื่อเริ่มต้น')}</td></tr>`;
    depBody.querySelectorAll('[data-dmenu]').forEach(b => b.addEventListener('click', () => {
      const d = deps.find(x => x.id === +b.dataset.dmenu);
      UI.popMenu(b, [
        { label: 'แก้ไข', icon: Icons.edit, onClick: () => editDep(d) },
        '-', { label: 'ลบสาขาวิชา', icon: Icons.trash, danger: true, onClick: () => removeDep(d) },
      ]);
    }));
  }

  function editDep(d = null) {
    const isNew = !d; d = d || {};
    formModal({
      title: isNew ? 'เพิ่มสาขาวิชา' : 'แก้ไขสาขาวิชา', icon: 'book', submitText: isNew ? 'เพิ่มสาขาวิชา' : 'บันทึก',
      body: `<div class="field col-4"><label for="d_code">รหัส</label><input class="input" id="d_code" name="code" maxlength="20" value="${esc(d.code || '')}"></div>
        <div class="field col-8"><label for="d_name">ชื่อสาขาวิชา <span class="req">*</span></label><input class="input" id="d_name" name="name" maxlength="120" value="${esc(d.name || '')}" placeholder="เช่น ช่างยนต์"></div>`,
      onSubmit: async (f, m) => {
        if (!f.name.value.trim()) return m.invalid({ name: 'กรุณากรอกชื่อสาขาวิชา' });
        const p = { name: f.name.value.trim(), code: f.code.value.trim() };
        const r = isNew ? await API.post('/api/departments', p) : await API.put('/api/departments/' + d.id, p);
        toast(r.message); UI.getMeta(true); load();
      },
    });
  }

  function removeDep(d) {
    confirm('ต้องการลบสาขาวิชานี้หรือไม่?', {
      title: 'ลบสาขาวิชา', okText: 'ลบสาขาวิชา', item: d.name, itemSub: `นักเรียน ${d.student_count || 0} คน`,
      detail: 'ลบได้เฉพาะสาขาวิชาที่ยังไม่มีนักเรียนหรือสมาชิกใช้งาน ใบสมัครเดิมยังเก็บชื่อสาขาวิชาไว้',
      onConfirm: async () => { const r = await API.del('/api/departments/' + d.id); toast(r.message); UI.getMeta(true); load(); },
    });
  }

  async function load() {
    try {
      const [r, dr] = await Promise.all([API.get('/api/clubs'), API.get('/api/departments')]);
      items = r.items; deps = dr.items || [];
      renderDeps();
      body.innerHTML = items.map(c => `<tr>
        <td><div class="p-main">${esc(c.name)}</div><div class="p-sub text-sm text-muted">${esc(c.department || 'ไม่ระบุสาขาวิชา')}</div></td>
        <td>${esc(c.president_name || '-')}${sigTag(c.has_president_signature)}</td>
        <td>${esc(c.advisor_name || '-')}${sigTag(c.has_advisor_signature)}</td>
        <td class="num"><button class="btn btn-sm btn-light" data-mem="${c.id}">${Fmt.number(c.member_count)} คน</button></td>
        <td class="num">${c.pending_count ? `<a class="badge orange" href="applications.html?type=06&status=submitted">${c.pending_count} รอพิจารณา</a>` : '-'}</td>
        <td><span class="status ${c.is_active ? 'active' : 'inactive'}">${c.is_active ? 'เปิดรับสมัคร' : 'ปิด'}</span></td>
        <td class="col-act"><button class="icon-btn sm" data-menu="${c.id}" aria-label="ตัวเลือก">${Icons.more}</button></td></tr>`).join('')
        || `<tr><td colspan="7">${emptyHtml('ยังไม่มีชมรม', 'กด "เพิ่มชมรม" เพื่อเริ่มต้น')}</td></tr>`;
      body.querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', () => {
        const c = items.find(x => x.id === +b.dataset.menu);
        UI.popMenu(b, [
          ...(canEdit ? [{ label: canManage ? 'แก้ไข' : 'แก้ไขประธาน / ครูที่ปรึกษา', icon: Icons.edit, onClick: () => edit(c) }] : []),
          { label: 'รายชื่อสมาชิกชมรม', icon: Icons.users, onClick: () => members(c) },
          ...(canManage ? ['-', { label: 'ลบชมรม', icon: Icons.trash, danger: true, onClick: () => remove(c) }] : []),
        ]);
      }));
      body.querySelectorAll('[data-mem]').forEach(b => b.addEventListener('click', () => members(items.find(x => x.id === +b.dataset.mem))));
    } catch (e) { body.innerHTML = `<tr><td colspan="7">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</td></tr>`; depBody.innerHTML = ''; }
  }

  const sigTag = (has) => has ? ' <span class="badge green" title="มีลายมือชื่อแล้ว">ลายเซ็น</span>' : '';

  const sigField = (key, label) => `
    <div class="field col-6"><span class="label">ลายมือชื่อ${label}</span>
      <div class="sig-pad sm" data-sigwrap="${key}"><canvas></canvas><span class="sig-ph">เซ็นชื่อที่นี่</span></div>
      <div class="sig-actions"><button type="button" class="btn btn-sm" data-sigclear="${key}">${Icons.refresh}ล้าง</button>
        <label class="btn btn-sm file-btn">${Icons.upload}อัปโหลดรูป<input type="file" accept="image/*" data-sigfile="${key}"></label></div></div>`;

  async function edit(c = null) {
    const isNew = !c;
    if (isNew && !canManage) return;
    if (!isNew) {   // โหลดลายมือชื่อ (รายการหลักไม่ได้ส่งรูปมา)
      try { c = (await API.get('/api/clubs/' + c.id)).item; } catch (e) { toast(e.message, 'error'); return; }
    }
    c = c || { is_active: true };
    const sig = { president_signature: c.president_signature || '', advisor_signature: c.advisor_signature || '' };
    const lock = !canManage;   // นายทะเบียนประจำชมรม: แก้ได้เฉพาะประธาน/ครูที่ปรึกษา
    formModal({
      title: isNew ? 'เพิ่มชมรมวิชาชีพ' : 'แก้ไขชมรมวิชาชีพ', icon: 'flag', size: 'lg', submitText: isNew ? 'เพิ่มชมรม' : 'บันทึก',
      subtitle: lock ? 'แก้ได้เฉพาะชื่อและลายมือชื่อประธานชมรม / ครูที่ปรึกษา' : '',
      body: `<div class="field col-8"><label for="c_name">ชื่อชมรม <span class="req">*</span></label><input class="input" id="c_name" name="name" value="${esc(c.name || '')}" placeholder="เช่น ชมรมวิชาชีพช่างยนต์" ${lock ? 'readonly' : ''}></div>
        <div class="field col-4"><label for="c_dep">สาขาวิชา</label><select class="select" id="c_dep" name="department_id" ${lock ? 'disabled' : ''}>${options(deps, { selected: c.department_id, placeholder: '— ไม่ระบุ —' })}</select></div>
        <div class="col-12 form-section">ผู้ลงนามในใบสมัคร อวท.๐๖</div>
        <div class="field col-6"><label for="c_pres">ชื่อประธานชมรม</label><input class="input" id="c_pres" name="president_name" value="${esc(c.president_name || '')}" placeholder="คำนำหน้า ชื่อ นามสกุล"></div>
        <div class="field col-6"><label for="c_adv">ชื่อครูที่ปรึกษาชมรม</label><input class="input" id="c_adv" name="advisor_name" value="${esc(c.advisor_name || '')}" placeholder="คำนำหน้า ชื่อ นามสกุล"></div>
        ${sigField('president_signature', 'ประธานชมรม')}
        ${sigField('advisor_signature', 'ครูที่ปรึกษาชมรม')}
        <p class="col-12 hint" style="margin:0">ลายมือชื่อจะแสดงในใบสมัคร อวท.๐๖ เมื่อชื่อในใบสมัครตรงกับชื่อที่บันทึกไว้นี้ (หากเปลี่ยนตัวประธาน/ครู ให้เปลี่ยนทั้งชื่อและลายมือชื่อ)</p>
        ${lock ? '' : `<div class="field col-12"><label class="check option-box"><span class="switch"><input type="checkbox" name="is_active" ${c.is_active ? 'checked' : ''}><span></span></span>
          <span><b>เปิดรับสมัคร</b><small>ปิดเพื่อซ่อนชมรมนี้จากหน้าบ้าน</small></span></label></div>`}`,
      onReady: (f) => {
        Object.keys(sig).forEach(k => {
          const wrap = f.querySelector(`[data-sigwrap="${k}"]`);
          wrap.classList.toggle('has', !!sig[k]);
          const pad = AVT.sigPad(wrap.querySelector('canvas'), sig[k], (v) => { sig[k] = v || ''; wrap.classList.toggle('has', !!v); });
          f.querySelector(`[data-sigclear="${k}"]`).addEventListener('click', () => pad.clear());
          f.querySelector(`[data-sigfile="${k}"]`).addEventListener('change', (e) => { AVT.readImg(e.target.files[0], 600, (src) => pad.set(src)); e.target.value = ''; });
        });
      },
      onSubmit: async (f, m) => {
        if (!f.name.value.trim()) return m.invalid({ name: 'กรุณากรอกชื่อชมรม' });
        const p = { name: f.name.value.trim(), department_id: f.department_id.value || null,
          president_name: f.president_name.value, advisor_name: f.advisor_name.value, ...sig };
        if (!lock) p.is_active = f.is_active.checked;
        const r = isNew ? await API.post('/api/clubs', p) : await API.put('/api/clubs/' + c.id, p);
        toast(r.message); load();
      },
    });
  }

  async function members(c) {
    const m = modal({ title: c.name, subtitle: 'สมาชิกชมรมที่อนุมัติแล้ว', icon: 'users', size: 'lg', body: loadingHtml() });
    try {
      const r = await API.get(`/api/clubs/${c.id}/members`);
      m.body.innerHTML = r.items.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>ทะเบียนเลขที่</th><th>ชื่อ-นามสกุล</th><th>รหัสนักศึกษา</th><th>ระดับชั้น</th><th></th></tr></thead><tbody>
        ${r.items.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.reg_no || '-')}</td><td>${esc(a.full_name)}</td><td>${esc(a.student_code || '')}</td><td>${esc(a.level || '')}</td>
          <td class="col-act"><a class="btn btn-sm" href="application-view.html?id=${a.id}">ดู</a></td></tr>`).join('')}</tbody></table></div>`
        : emptyHtml('ยังไม่มีสมาชิกชมรม');
      m.body.querySelectorAll('a[href]').forEach(x => x.addEventListener('click', () => m.close()));
    } catch (e) { m.body.innerHTML = emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message); }
  }

  function remove(c) {
    confirm('ต้องการลบชมรมนี้หรือไม่?', {
      title: 'ลบชมรม', okText: 'ลบชมรม', item: c.name, itemSub: `สมาชิก ${c.member_count} คน`,
      detail: 'ใบสมัครเดิมยังเก็บชื่อชมรมไว้ หากต้องการเพียงซ่อนจากหน้าบ้าน ให้ปิดการรับสมัครแทน',
      onConfirm: async () => { const r = await API.del('/api/clubs/' + c.id); toast(r.message); load(); },
    });
  }

  load().then(() => {   // ?edit=<id> — มาจากหน้าอนุมัติเพื่อเพิ่มลายมือชื่อประธาน/ครูที่ปรึกษา
    const eid = +new URLSearchParams(location.search).get('edit');
    const c = eid && items.find(x => x.id === eid);
    if (c && canEdit) edit(c);
  });
})();
