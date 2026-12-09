/* หน้าสาขาวิชา & ชมรมวิชาชีพ (สาขาวิชาใช้กับโปรไฟล์/ใบสมัคร อวท.10 · ชมรมใช้กับ อวท.06) */
(function () {
  const { esc, toast, confirm, formModal, modal, options, emptyHtml, loadingHtml, Fmt } = UI;
  Layout.init({ active: 'clubs', title: 'สาขาวิชา & ชมรม', subtitle: 'สาขาวิชาของนักเรียน และชมรมวิชาชีพสำหรับใบสมัคร อวท.๐๖' });
  if (!Auth.require('applications')) return;

  const body = document.getElementById('clubBody');
  const add = document.getElementById('btnAddClub');
  add.innerHTML = Icons.plus + 'เพิ่มชมรม';
  add.addEventListener('click', () => edit());
  let items = [], deps = [];

  const depBody = document.getElementById('depBody');
  const addDep = document.getElementById('btnAddDep');
  addDep.innerHTML = Icons.plus + 'เพิ่มสาขาวิชา';
  addDep.addEventListener('click', () => editDep());

  function renderDeps() {
    depBody.innerHTML = deps.map(d => {
      const nClub = items.filter(c => c.department_id === d.id).length;
      return `<tr><td class="text-muted">${esc(d.code || '-')}</td><td><b>${esc(d.name)}</b></td>
        <td class="num">${Fmt.number(d.student_count || 0)}</td><td class="num">${nClub || '-'}</td>
        <td class="col-act"><button class="icon-btn sm" data-dmenu="${d.id}" aria-label="ตัวเลือก">${Icons.more}</button></td></tr>`;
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
        <td>${esc(c.president_name || '-')}</td>
        <td>${esc(c.advisor_name || '-')}</td>
        <td class="num"><button class="btn btn-sm btn-light" data-mem="${c.id}">${Fmt.number(c.member_count)} คน</button></td>
        <td class="num">${c.pending_count ? `<a class="badge orange" href="applications.html?type=06&status=submitted">${c.pending_count} รอพิจารณา</a>` : '-'}</td>
        <td><span class="status ${c.is_active ? 'active' : 'inactive'}">${c.is_active ? 'เปิดรับสมัคร' : 'ปิด'}</span></td>
        <td class="col-act"><button class="icon-btn sm" data-menu="${c.id}" aria-label="ตัวเลือก">${Icons.more}</button></td></tr>`).join('')
        || `<tr><td colspan="7">${emptyHtml('ยังไม่มีชมรม', 'กด "เพิ่มชมรม" เพื่อเริ่มต้น')}</td></tr>`;
      body.querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', () => {
        const c = items.find(x => x.id === +b.dataset.menu);
        UI.popMenu(b, [
          { label: 'แก้ไข', icon: Icons.edit, onClick: () => edit(c) },
          { label: 'รายชื่อสมาชิกชมรม', icon: Icons.users, onClick: () => members(c) },
          '-', { label: 'ลบชมรม', icon: Icons.trash, danger: true, onClick: () => remove(c) },
        ]);
      }));
      body.querySelectorAll('[data-mem]').forEach(b => b.addEventListener('click', () => members(items.find(x => x.id === +b.dataset.mem))));
    } catch (e) { body.innerHTML = `<tr><td colspan="7">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</td></tr>`; depBody.innerHTML = ''; }
  }

  function edit(c = null) {
    const isNew = !c;
    c = c || { is_active: true };
    formModal({
      title: isNew ? 'เพิ่มชมรมวิชาชีพ' : 'แก้ไขชมรมวิชาชีพ', icon: 'flag', submitText: isNew ? 'เพิ่มชมรม' : 'บันทึก',
      body: `<div class="field col-12"><label for="c_name">ชื่อชมรม <span class="req">*</span></label><input class="input" id="c_name" name="name" value="${esc(c.name || '')}" placeholder="เช่น ชมรมวิชาชีพช่างยนต์"></div>
        <div class="field col-12"><label for="c_dep">สาขาวิชา</label><select class="select" id="c_dep" name="department_id">${options(deps, { selected: c.department_id, placeholder: '— ไม่ระบุ —' })}</select><span class="hint">ใช้เลือกชมรมให้นักเรียนอัตโนมัติตามสาขาวิชา</span></div>
        <div class="field col-6"><label for="c_pres">ประธานชมรม</label><input class="input" id="c_pres" name="president_name" value="${esc(c.president_name || '')}"></div>
        <div class="field col-6"><label for="c_adv">ครูที่ปรึกษาชมรม</label><input class="input" id="c_adv" name="advisor_name" value="${esc(c.advisor_name || '')}"></div>
        <div class="field col-12"><label class="check option-box"><span class="switch"><input type="checkbox" name="is_active" ${c.is_active ? 'checked' : ''}><span></span></span>
          <span><b>เปิดรับสมัคร</b><small>ปิดเพื่อซ่อนชมรมนี้จากหน้าบ้าน</small></span></label></div>`,
      onSubmit: async (f, m) => {
        if (!f.name.value.trim()) return m.invalid({ name: 'กรุณากรอกชื่อชมรม' });
        const p = { name: f.name.value.trim(), department_id: f.department_id.value || null, president_name: f.president_name.value, advisor_name: f.advisor_name.value, is_active: f.is_active.checked };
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

  load();
})();
