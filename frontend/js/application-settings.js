/* หน้าตั้งค่าการรับสมัครออนไลน์ + บันทึกการใช้งาน */
(function () {
  const { esc, Fmt, toast, confirm, setLoading, emptyHtml, showFieldErrors } = UI;
  Layout.init({ active: 'application-settings', title: 'ตั้งค่าระบบ', subtitle: 'เปิด/ปิดรับสมัครออนไลน์ นายทะเบียน และเลขที่เอกสาร', search: false });
  if (!Auth.canAny('applications', 'settings')) { Auth.require('applications'); return; }

  const f = document.getElementById('setForm');
  let regSig = '';
  let saved = {};   // สถานะเปิดรับที่บันทึกไว้ (ใช้ถามยืนยันตอนปิดรับสมัคร)

  async function load() {
    try {
      const r = await API.get('/api/app-settings');
      const s = r.settings;
      regSig = s.registrar_signature || '';
      f.innerHTML = `
        <div class="col-12 form-section mt-0">การรับสมัคร</div>
        <div class="col-12 open-status" id="openStatus"></div>
        <div class="field col-6"><label class="check option-box"><span class="switch"><input type="checkbox" name="open_form10" ${s.open_form10 ? 'checked' : ''}><span></span></span>
          <span><b>เปิดรับสมัคร อวท.๑๐</b><small>ใบสมัครสมาชิกองค์การ</small></span></label></div>
        <div class="field col-6"><label class="check option-box"><span class="switch"><input type="checkbox" name="open_form06" ${s.open_form06 ? 'checked' : ''}><span></span></span>
          <span><b>เปิดรับสมัคร อวท.๐๖</b><small>ใบสมัครเข้าร่วมชมรมวิชาชีพ</small></span></label></div>
        <div class="field col-6"><label for="s_dl">รับสมัครถึงวันที่</label><input class="input" id="s_dl" type="date" name="deadline" value="${esc(s.deadline || '')}"><span class="hint">เว้นว่าง = ไม่กำหนด · เลยวันที่แล้วจะปิดรับอัตโนมัติ</span></div>
        <div class="field col-6"><label for="s_col">ชื่อวิทยาลัย</label><input class="input" id="s_col" name="college_name" value="${esc(s.college_name || '')}"></div>
        <div class="field col-6"><label for="s_tel">เบอร์ติดต่อ (แสดงในหน้าบ้าน)</label><input class="input" id="s_tel" name="contact_phone" value="${esc(s.contact_phone || '')}"></div>
        <div class="col-12 form-section">นายทะเบียนองค์การ</div>
        <div class="field col-6"><label for="s_rn">ชื่อนายทะเบียน</label><input class="input" id="s_rn" name="registrar_name" value="${esc(s.registrar_name || '')}"></div>
        <div class="field col-6"><label for="s_rp">ตำแหน่ง</label><input class="input" id="s_rp" name="registrar_position" value="${esc(s.registrar_position || '')}"></div>
        <div class="field col-12"><span class="label">ลายมือชื่อนายทะเบียน (ใช้ลงนามอิเล็กทรอนิกส์ในแบบฟอร์ม)</span>
          <div class="sig-pad" id="rsWrap" style="max-width:520px"><canvas id="rsCv"></canvas><span class="sig-ph">ลงลายมือชื่อที่นี่</span></div>
          <div class="sig-actions"><button type="button" class="btn btn-sm" id="rsClear">${Icons.refresh}ล้าง</button>
            <label class="btn btn-sm file-btn">${Icons.upload}อัปโหลดรูปลายเซ็น<input type="file" accept="image/*" id="rsFile"></label></div></div>
        <div class="field col-12"><label class="check"><input type="checkbox" name="resign"> อัปเดตชื่อนายทะเบียนในใบสมัครที่ลงนามไปแล้วด้วย</label></div>
        <div class="col-12 form-section">เลขที่เอกสาร (ลำดับล่าสุดที่ใช้ไปแล้ว)</div>
        <div class="field col-4"><label for="q10">เลขที่ใบสมัคร อวท.๑๐</label><input class="input" id="q10" type="number" min="0" name="app_seq_10" value="${s.app_seq_10 || 0}"></div>
        <div class="field col-4"><label for="q06">เลขที่ใบสมัคร อวท.๐๖</label><input class="input" id="q06" type="number" min="0" name="app_seq_06" value="${s.app_seq_06 || 0}"></div>
        <div class="field col-4"><label for="r06">ทะเบียนสมาชิกชมรม (อวท.๐๖)</label><input class="input" id="r06" type="number" min="0" name="reg_seq_06" value="${s.reg_seq_06 || 0}"></div>
        <div class="col-12 hint">ทะเบียนสมาชิก อวท.๑๐ ใช้รูปแบบ ปี/รหัสนักศึกษา ตามทะเบียนสมาชิกเดิม · นักเรียน ${Fmt.number(r.counts.students)} บัญชี · ใบสมัคร ${Fmt.number(r.counts.applications)} รายการ</div>
        <div class="col-12 save-bar" style="margin:4px 0 0"><span class="msg">มีผลกับหน้าบ้านทันทีหลังบันทึก</span><button type="submit" class="btn btn-primary">${Icons.check}บันทึกการตั้งค่า</button></div>`;
      saved = { open_form10: s.open_form10, open_form06: s.open_form06 };
      ['open_form10', 'open_form06', 'deadline'].forEach(k => f[k].addEventListener('change', renderStatus));
      renderStatus();
      const wrap = f.querySelector('#rsWrap');
      wrap.classList.toggle('has', !!regSig);
      const pad = AVT.sigPad(f.querySelector('#rsCv'), regSig, (v) => { regSig = v; wrap.classList.toggle('has', !!v); });
      f.querySelector('#rsClear').addEventListener('click', () => pad.clear());
      f.querySelector('#rsFile').addEventListener('change', (e) => { AVT.readImg(e.target.files[0], 600, (src) => pad.set(src)); e.target.value = ''; });
    } catch (e) { f.innerHTML = `<div class="col-12">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</div>`; }
  }

  // สถานะที่นักเรียนจะเห็น คำนวณจากสวิตช์และวันปิดรับ (อัปเดตทันทีที่เปลี่ยน)
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function renderStatus() {
    const dl = f.deadline.value, past = dl && dl < todayIso();
    f.querySelector('#openStatus').innerHTML = [['10', 'แบบ อวท.๑๐', 'ใบสมัครสมาชิกองค์การ'], ['06', 'แบบ อวท.๐๖', 'ใบสมัครเข้าร่วมชมรมวิชาชีพ']].map(([t, l, sub]) => {
      const sw = f['open_form' + t].checked, on = sw && !past;
      const why = !sw ? 'ปิดโดยเจ้าหน้าที่ — นักเรียนยืนยันใบสมัครไม่ได้' : past ? 'เลยวันปิดรับสมัครแล้ว — นักเรียนยืนยันใบสมัครไม่ได้'
        : `${sub} · ${dl ? 'รับถึง ' + Fmt.date(dl, true) : 'ไม่กำหนดวันปิดรับ'}`;
      return `<div class="${on ? '' : 'off'}"><div><b>${l}</b><small>${why}</small></div><span class="open-pill ${on ? 'on' : 'off'}">${on ? 'เปิดรับสมัคร' : 'ปิดรับสมัคร'}</span></div>`;
    }).join('');
  }

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = f.querySelector('[type=submit]');
    const p = {
      open_form10: f.open_form10.checked, open_form06: f.open_form06.checked, deadline: f.deadline.value || null,
      college_name: f.college_name.value, contact_phone: f.contact_phone.value, registrar_name: f.registrar_name.value,
      registrar_position: f.registrar_position.value, registrar_signature: regSig, resign: f.resign.checked,
      app_seq_10: f.app_seq_10.value, app_seq_06: f.app_seq_06.value, reg_seq_06: f.reg_seq_06.value,
    };
    const closing = ['10', '06'].filter(t => saved['open_form' + t] && !p['open_form' + t]);
    if (closing.length && !(await confirm(`ต้องการปิดรับสมัคร ${closing.map(t => t === '06' ? 'แบบ อวท.๐๖' : 'แบบ อวท.๑๐').join(' และ ')} หรือไม่?`, {
      title: 'ปิดรับสมัคร', okText: 'ปิดรับสมัคร',
      detail: 'นักเรียนจะเห็นสถานะ "ปิดรับสมัคร" และยืนยันใบสมัครไม่ได้ (ยังบันทึกแบบร่างได้) ใบสมัครที่ยื่นแล้วยังพิจารณาได้ตามปกติ',
    }))) return;
    setLoading(b, true, 'กำลังบันทึก...');
    try {
      const r = await API.put('/api/app-settings', p); toast(r.message); f.resign.checked = false; loadLogs();
      saved = { open_form10: p.open_form10, open_form06: p.open_form06 };
    }
    catch (err) { showFieldErrors(f, (err.data && err.data.errors) || {}); toast(err.message, 'error'); }
    finally { setLoading(b, false); }
  });

  // ---- บันทึกการใช้งาน ----
  const logBody = document.getElementById('logBody');
  const btnClear = document.getElementById('btnClearLog');
  btnClear.innerHTML = Icons.trash + 'ล้างบันทึก';
  btnClear.addEventListener('click', () => confirm('ต้องการล้างบันทึกการใช้งานทั้งหมดหรือไม่?', {
    title: 'ล้างบันทึกการใช้งาน', okText: 'ล้างบันทึก',
    onConfirm: async () => { const r = await API.del('/api/activity-logs'); toast(r.message); loadLogs(); },
  }));
  async function loadLogs() {
    try {
      const r = await API.get('/api/activity-logs');
      logBody.innerHTML = r.items.map(l => `<tr><td class="text-sm" style="white-space:nowrap">${Fmt.datetime(l.at)}</td><td>${esc(l.by || '-')}</td><td>${esc(l.t)}</td></tr>`).join('')
        || `<tr><td colspan="3">${emptyHtml('ยังไม่มีบันทึก')}</td></tr>`;
    } catch (e) { logBody.innerHTML = `<tr><td colspan="3">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</td></tr>`; }
  }

  load();
  loadLogs();
})();
