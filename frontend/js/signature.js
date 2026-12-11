/* ลายมือชื่อของฉัน — ADMIN/นายทะเบียนแต่ละคนตั้งลายมือชื่อของตนเอง ใช้ลงนามในใบสมัครที่ตนกดอนุมัติ */
(function () {
  const { esc, toast, setLoading, emptyHtml } = UI;
  Layout.init({ active: 'signature', title: 'ลายมือชื่อของฉัน', subtitle: 'ลายมือชื่อสำหรับลงนามในใบสมัครที่คุณอนุมัติ', search: false });
  if (!Auth.require()) return;

  const f = document.getElementById('sigForm');
  const scopeText = (u) => u.role === 'superadmin' ? 'ผู้ดูแลระบบ (ADMIN)'
    : 'นายทะเบียน ' + esc((u.scope_label || '').split(' (')[0]) + (u.club_name ? ' · ' + esc(u.club_name) : '');
  let sig = '', dirty = false;

  async function load() {
    try {
      sig = (await API.get('/api/auth/signature')).signature || ''; dirty = false;
      const me = Auth.user || {};
      f.innerHTML = `
        <div class="col-12 sig-owner">${Icons.edit}<span>ลายมือชื่อนี้เป็นของ <b>${esc(me.display_name || me.full_name || '')}</b> · ${scopeText(me)}<br>
          <small>เมื่อคุณกดอนุมัติใบสมัคร ชื่อของคุณจะลงในช่องนายทะเบียนของแบบฟอร์มเสมอ และใส่ลายมือชื่อนี้เมื่อเลือก “ลงลายมือชื่ออิเล็กทรอนิกส์” — แต่ละคนมีลายมือชื่อของตัวเอง</small></span></div>
        <div class="field col-12"><span class="label">ลายมือชื่อ ${esc(me.display_name || me.full_name || '')}</span>
          <div class="sig-pad" id="sgWrap" style="max-width:560px"><canvas id="sgCv"></canvas><span class="sig-ph">ลงลายมือชื่อที่นี่</span></div>
          <div class="sig-actions"><button type="button" class="btn btn-sm" id="sgClear">${Icons.refresh}ล้าง</button>
            <label class="btn btn-sm file-btn">${Icons.upload}อัปโหลดรูปลายเซ็น<input type="file" accept="image/*" id="sgFile"></label></div>
          <span class="hint">แนะนำเซ็นด้วยปากกาสีน้ำเงินบนพื้นขาว หรืออัปโหลดรูปพื้นหลังโปร่งใส</span></div>
        <div class="col-12 save-bar" style="margin:4px 0 0"><span class="msg" id="sgMsg">${sig ? 'บันทึกลายมือชื่อไว้แล้ว' : 'ยังไม่ได้บันทึกลายมือชื่อ'}</span>
          <button type="submit" class="btn btn-primary">${Icons.check}บันทึกลายมือชื่อ</button></div>`;
      const wrap = f.querySelector('#sgWrap');
      wrap.classList.toggle('has', !!sig);
      const pad = AVT.sigPad(f.querySelector('#sgCv'), sig, (v) => {
        sig = v || ''; dirty = true; wrap.classList.toggle('has', !!v);
        f.querySelector('#sgMsg').textContent = 'มีการเปลี่ยนแปลงที่ยังไม่บันทึก';
      });
      f.querySelector('#sgClear').addEventListener('click', () => pad.clear());
      f.querySelector('#sgFile').addEventListener('change', (e) => { AVT.readImg(e.target.files[0], 600, (src) => pad.set(src)); e.target.value = ''; });
    } catch (e) { f.innerHTML = `<div class="col-12">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</div>`; }
  }

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = f.querySelector('[type=submit]');
    setLoading(b, true, 'กำลังบันทึก...');
    try {
      const r = await API.put('/api/auth/signature', { signature: sig });
      API.store.user = r.user; dirty = false;
      f.querySelector('#sgMsg').textContent = sig ? 'บันทึกลายมือชื่อไว้แล้ว' : 'ยังไม่ได้บันทึกลายมือชื่อ';
      toast(r.message); loadStaff();
    } catch (err) { toast(err.message, 'error'); }
    finally { setLoading(b, false); }
  });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ADMIN: ดูว่าเจ้าหน้าที่คนไหนตั้งลายมือชื่อแล้วบ้าง
  async function loadStaff() {
    if (!Auth.can('users')) return;
    try {
      const items = (await API.get('/api/users')).items || [];
      const me = (Auth.user || {}).id;
      document.getElementById('staffCard').hidden = false;
      document.getElementById('staffSub').textContent = `ตั้งแล้ว ${items.filter(u => u.has_signature).length} จาก ${items.length} คน — แต่ละคนเข้าสู่ระบบด้วยบัญชีของตนแล้วตั้งที่หน้านี้`;
      document.getElementById('staffSigs').innerHTML = `<div class="staff-sigs">${items.map(u => `<div class="ss-row">
          <span><span><b>${esc(u.display_name || u.full_name)}</b>${u.id === me ? ' <small>(คุณ)</small>' : ''}</span><small>@${esc(u.username)} · ${scopeText(u)}</small></span>
          <span class="badge ${u.has_signature ? 'green' : 'orange'}">${u.has_signature ? 'มีลายมือชื่อ' : 'ยังไม่ตั้ง'}</span></div>`).join('')}</div>`;
    } catch { /* ไม่มีสิทธิ์ดูรายชื่อ — ข้ามส่วนนี้ */ }
  }

  load();
  loadStaff();
})();
