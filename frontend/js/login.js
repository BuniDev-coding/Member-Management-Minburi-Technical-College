/* หน้าเข้าสู่ระบบ — เลือกได้ว่าเป็น "นักเรียน นักศึกษา" หรือ "เจ้าหน้าที่"
   รวมถึง: สมัครใช้งาน · ลืมรหัสผ่าน · ตั้งรหัสผ่านใหม่จากลิงก์อีเมล (?reset=) · บังคับเปลี่ยนรหัสผ่าน (?change=1) */
(function () {
  const params = new URLSearchParams(location.search);
  const next = params.get('next');
  const safeNext = next && /^[\w-]+\.html(\?.*)?$/.test(next) && !next.startsWith('index.html') ? next : 'dashboard.html';
  const stStore = API.tabStore('avt_student_token');   // token นักเรียน แยกตามแท็บเหมือนฝั่งเจ้าหน้าที่
  const tokenValid = (t) => { const p = t && API.claims(t); return !!(p && p.exp * 1000 > Date.now() + 30000); };
  const $ = (id) => document.getElementById(id);

  // ไม่ให้ URL ที่มี token รีเซ็ตค้างอยู่ในประวัติ/แถบที่อยู่
  const resetToken = params.get('reset');
  if (resetToken) history.replaceState(null, '', 'index.html');

  // ขั้นที่ 1 ให้ผู้ใช้กดเลือกประเภทก่อนเสมอ ยกเว้นถูกส่งกลับมาจากระบบ
  let role = params.get('role');
  if (!['student', 'staff'].includes(role)) {
    role = (next || params.get('expired') || params.get('logout') || params.get('revoked') || params.get('inactive') || params.get('change')) ? 'staff' : null;
  }
  // กดออกจากระบบเอง (ทั้งเจ้าหน้าที่และนักเรียน) → กลับหน้า "ยินดีต้อนรับ" ให้เลือกประเภทผู้ใช้ใหม่
  const loggedOut = params.get('logout') === '1' && !params.get('other');
  if (loggedOut) { role = null; history.replaceState(null, '', 'index.html'); }
  const changeMode = params.get('change') === '1';

  // มี token ที่ยังไม่หมดอายุอยู่แล้ว → เข้าระบบเลย (ยกเว้นต้องเปลี่ยนรหัสผ่าน)
  const leaving = params.get('logout') || params.get('expired') || params.get('revoked') || params.get('inactive');
  if (!resetToken && !changeMode && !leaving) {
    if (role === 'staff' && Auth.isValid()) { location.replace(safeNext); return; }
    if (role === 'student' && tokenValid(stStore.get())) { location.replace('student.html#/home'); return; }
  }

  // ---- ไอคอน ----
  $('iUser').insertAdjacentHTML('afterbegin', Icons.user);
  $('iPass').insertAdjacentHTML('afterbegin', Icons.lock);
  document.querySelectorAll('[data-ic]').forEach(e => e.insertAdjacentHTML('afterbegin', Icons[e.dataset.ic]));
  $('riStudent').innerHTML = Icons.book;
  $('riStaff').innerHTML = Icons.shield;
  document.querySelectorAll('[data-arrow]').forEach(e => { e.innerHTML = Icons.arrowLeft; });
  document.querySelectorAll('[data-back]').forEach(b => {
    b.innerHTML = Icons.arrowLeft + 'เปลี่ยนประเภทผู้ใช้งาน';
    b.addEventListener('click', () => { if (history.state && history.state.role) history.back(); else setRole(null); });
  });
  document.querySelectorAll('[data-back-login]').forEach(b => {
    b.innerHTML = Icons.arrowLeft + 'กลับไปหน้าเข้าสู่ระบบ';
    b.addEventListener('click', () => setRole(role || 'student'));
  });
  $('staffNote').innerHTML = Icons.lock + '<span>เจ้าหน้าที่ไม่ต้องสมัครใช้งาน — บัญชีสร้างโดย<b>ผู้ดูแลระบบ (ADMIN)</b> เท่านั้น หากยังไม่มีบัญชีหรือบัญชีถูกระงับ กรุณาติดต่อผู้ดูแลระบบ</span>';
  document.querySelectorAll('[data-pwrules]').forEach(box => UI.bindPwRules(box, $(box.dataset.pwrules)));
  // วันเกิด (พ.ศ.) และเลขบัตรประชาชน
  const bdReset = [];
  document.querySelectorAll('[data-bd]').forEach(box => bdReset.push(UI.bindBirthSelects(box, $(box.dataset.bd))));
  ['r_nid', 'fi_nid'].forEach(id => UI.bindThaiId($(id)));
  let mailEnabled = false;

  const FEAT = {
    student: [['report', 'สมัคร อวท.๑๐ ออนไลน์'], ['flag', 'สมัครชมรมวิชาชีพ อวท.๐๖'], ['edit', 'ลงลายมือชื่ออิเล็กทรอนิกส์'],
      ['pdf', 'พิมพ์/ส่งออก PDF ตามแบบฟอร์ม'], ['refresh', 'ดูประวัติการสมัครย้อนหลัง'], ['lock', 'ยืนยันแล้วข้อมูลถูกล็อก']],
    staff: [['checkCircle', 'พิจารณาใบสมัครออนไลน์'], ['users', 'ทะเบียนและประวัติสมาชิก'], ['award', 'ตำแหน่งและคณะกรรมการ'],
      ['report', 'รายงาน Excel / PDF'], ['message', 'ประกาศข่าวถึงนักเรียน'], ['shield', 'สิทธิ์ตามบทบาท ADMIN / นายทะเบียน']],
  };

  // ---- ข้อมูลสาธารณะ (ชื่อวิทยาลัย ประกาศที่ปักหมุด คำนำหน้า) ----
  let college = 'วิทยาลัยเทคนิคมีนบุรี';
  API.get('/api/portal/public').then((r) => {
    college = (r.settings && r.settings.college_name) || college;
    mailEnabled = !!r.mail_enabled;
    $('laCollege').textContent = college;
    document.querySelector('.login-mobile-head span').textContent = college;
    renderArt();
    if (r.prefixes && r.prefixes.length) {
      const sel = $('r_prefix'), cur = sel.value;
      sel.innerHTML = '<option value="">เลือก</option>' + r.prefixes.map(p => `<option value="${UI.esc(p)}">${UI.esc(p)}</option>`).join('');
      sel.value = cur;
    }
    // แจ้งนักเรียนก่อนเข้าสู่ระบบ ถ้าแบบฟอร์มใดปิดรับสมัครอยู่
    const st = r.settings || {};
    const closed = [['10', 'อวท.๑๐'], ['06', 'อวท.๐๖']].filter(([t]) => !st['open' + t]).map(([, c]) => 'แบบ ' + c);
    const box = $('stClosed');
    if (closed.length && box) {
      box.hidden = false;
      box.innerHTML = `${Icons.lock}<div class="grow"><b>ปิดรับสมัคร ${closed.join(' และ ')} อยู่ขณะนี้</b>
        <p>ยังเข้าสู่ระบบ กรอกและบันทึกแบบร่างได้ แต่ยืนยันการสมัครไม่ได้จนกว่าจะเปิดรับอีกครั้ง</p></div>`;
    }
    $('laNews').innerHTML = (r.news || []).slice(0, 2).map(n =>
      `<div class="la-news"><b>${UI.esc(n.title)}</b><span>${UI.esc(n.body)}</span></div>`).join('');
  }).catch(() => {});

  function renderArt() {
    $('laSub').textContent = role === 'staff'
      ? `ระบบบริหารจัดการสมาชิก · ${college}` : `ระบบรับสมัครสมาชิกออนไลน์ · ${college}`;
    $('feat').innerHTML = FEAT[role || 'student'].map(([i, t]) => `<div>${Icons[i]}<span>${t}</span></div>`).join('');
    $('loginFoot').textContent = role === 'staff'
      ? 'ระบบภายในสำหรับเจ้าหน้าที่ · ข้อมูลสมาชิกไม่มีการเผยแพร่สู่สาธารณะ'
      : role === 'student' ? 'ข้อมูลส่วนบุคคลใช้เพื่อการรับสมัครสมาชิกเท่านั้น (PDPA)'
        : 'นักเรียน นักศึกษาสมัครใช้งานได้ด้วยตนเอง · บัญชีเจ้าหน้าที่ออกให้โดยผู้ดูแลระบบเท่านั้น';
  }

  const PANES = ['paneChoose', 'paneStudent', 'paneStaff', 'paneForgot', 'panePassword'];
  function showPane(id) {
    PANES.forEach(p => { $(p).hidden = p !== id; });
    const form = document.querySelector('.login-form');
    form.classList.remove('step-in'); void form.offsetWidth; form.classList.add('step-in');
  }

  /** role = null → หน้าเลือกประเภทผู้ใช้, 'student' / 'staff' → ฟอร์มของประเภทนั้น */
  function setRole(r, focus = true) {
    role = r;
    showPane(r === 'student' ? 'paneStudent' : r === 'staff' ? 'paneStaff' : 'paneChoose');
    document.title = (r === 'student' ? 'สมัครสมาชิก อวท. ออนไลน์' : r === 'staff' ? 'เข้าสู่ระบบเจ้าหน้าที่' : 'เข้าสู่ระบบ') + ' | ระบบบริหารจัดการสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย วิทยาลัยเทคนิคมีนบุรี';
    renderArt();
    if (!focus) return;
    if (r === 'student') $(tab === 'login' ? 's_user' : 'r_user').focus();
    else if (r === 'staff') $('username').focus();
    else { const b = document.querySelector('[data-role=student]'); if (b) b.focus(); }
  }
  document.querySelectorAll('[data-role]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.role === 'staff' && Auth.isValid()) { location.replace(safeNext); return; }
    if (b.dataset.role === 'student' && tokenValid(stStore.get())) { location.replace('student.html#/home'); return; }
    history.pushState({ role: b.dataset.role }, '');   // ปุ่มย้อนกลับของเบราว์เซอร์ → กลับมาหน้าเลือก
    setRole(b.dataset.role);
  }));
  window.addEventListener('popstate', (e) => setRole((e.state && e.state.role) || null));

  /** ข้อความแจ้งในกล่อง (ok = สีเขียว) */
  function say(box, text, ok) {
    box.hidden = !text;
    box.className = 'login-error';
    box.textContent = text || '';
    box.style.cssText = ok ? 'background:#E8F9EF;color:#15803D;border-color:#BFE8CF' : '';
  }

  async function post(path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(API.base + path, { method: 'POST', headers, body: JSON.stringify(body) })
      .catch(() => { throw new API.ApiError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง', 0); });
    let d = {};
    try { d = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok || d.success === false) throw new API.ApiError(d.message || `เกิดข้อผิดพลาด (${res.status})`, res.status, d);
    return d;
  }

  // ---- ล้างข้อมูลที่ค้างในฟอร์ม (กดย้อนกลับมาหลังออกจากระบบ / เบราว์เซอร์เติมให้เอง) ----
  function clearForms() {
    document.querySelectorAll('form').forEach(f => { f.reset(); UI.showFieldErrors(f, {}); });
    bdReset.forEach(fn => fn(''));
    document.querySelectorAll('[data-pwrules]').forEach(box => { const i = $(box.dataset.pwrules); i && i.dispatchEvent(new Event('input')); });
  }
  window.addEventListener('pageshow', (e) => { if (e.persisted) { clearForms(); document.querySelectorAll('.btn').forEach(b => UI.setLoading(b, false)); } });
  if (leaving) clearForms();

  // =====================================================================
  // นักเรียน นักศึกษา
  // =====================================================================
  let tab = params.get('tab') === 'register' ? 'register' : 'login';
  const stMsg = $('stMsg');
  const stShow = (text, ok) => say(stMsg, text, ok);
  function setTab(t) {
    tab = t;
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
    $('stLogin').hidden = t !== 'login';
    $('stRegister').hidden = t !== 'register';
    $('stTitle').textContent = t === 'login' ? 'เข้าสู่ระบบ' : 'สมัครใช้งานระบบ';
    $('stSub').textContent = t === 'login' ? 'สำหรับนักเรียน นักศึกษาที่ต้องการสมัครสมาชิก อวท.' : 'สร้างบัญชีเพื่อสมัครสมาชิกและติดตามประวัติการสมัคร (1 คน ต่อ 1 บัญชี)';
    stShow('');
  }
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  document.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', (e) => { e.preventDefault(); setTab(a.dataset.go); }));

  const fLogin = $('stLogin');
  fLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = fLogin.querySelector('[type=submit]');
    if (!fLogin.username.value.trim() || !fLogin.password.value) return stShow('กรุณากรอกชื่อผู้ใช้งานและรหัสผ่าน');
    UI.setLoading(btn, true, 'กำลังเข้าสู่ระบบ...');
    try {
      const r = await post('/api/portal/login', { username: fLogin.username.value.trim(), password: fLogin.password.value });
      stStore.set(r.token);
      if (r.must_change_password) { const old = fLogin.password.value; fLogin.reset(); UI.setLoading(btn, false); return openChange('student', old); }
      location.replace('student.html#/home');
    } catch (err) { stShow(err.message); fLogin.password.value = ''; UI.setLoading(btn, false); }
  });

  // ---- สมัครใช้งาน: ตรวจทันทีเมื่อออกจากช่อง + ตรวจทั้งฟอร์มก่อนส่ง ----
  const fReg = $('stRegister');
  const fieldErr = (name, msg) => {
    const el = fReg.elements[name]; if (!el) return;
    const fld = el.closest('.field') || el.parentElement;
    el.classList.toggle('invalid', !!msg);
    let m = fld.querySelector('.field-error');
    if (msg) { if (!m) { m = document.createElement('div'); m.className = 'field-error'; fld.appendChild(m); } m.textContent = msg; }
    else if (m) m.remove();
  };
  function localCheck(name) {
    const v = (fReg.elements[name] || {}).value || '';
    const digits = v.replace(/\D/g, '');
    switch (name) {
      case 'prefix': return v ? '' : 'กรุณาเลือกคำนำหน้า';
      case 'first_name': case 'last_name': {
        const t = v.trim().replace(/\s+/g, ' ');
        if (!t) return name === 'first_name' ? 'กรุณากรอกชื่อ' : 'กรุณากรอกนามสกุล';
        if (!/^[A-Za-z฀-๿][A-Za-z฀-๿ .\-']*$/.test(t)) return 'ใช้ได้เฉพาะตัวอักษรไทยหรืออังกฤษ';
        if (name === 'first_name' && fReg.prefix.value && t.startsWith(fReg.prefix.value)) return 'ไม่ต้องพิมพ์คำนำหน้าซ้ำในช่องชื่อ';
        return '';
      }
      case 'student_code': return /^\d{5,13}$/.test(digits) ? '' : 'ตัวเลข 5–13 หลัก';
      case 'national_id': return UI.nationalIdProblem(v) || '';
      case 'birth_date': return v ? '' : 'กรุณาเลือกวัน เดือน และปีเกิดให้ครบ';
      case 'phone': return /^0[689]\d{8}$/.test(digits) ? '' : 'เบอร์มือถือ 10 หลัก ขึ้นต้นด้วย 06 08 หรือ 09';
      case 'email': return !v.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim()) ? '' : 'รูปแบบอีเมลไม่ถูกต้อง';
      case 'username': return /^[A-Za-z0-9][A-Za-z0-9_.]{3,19}$/.test(v.trim()) ? '' : 'a-z, 0-9, _ . ความยาว 4–20 ตัว';
      case 'password': return UI.passwordProblem(v, fReg.username.value.trim()) || '';
      case 'password2': return v === fReg.password.value ? '' : 'รหัสผ่านทั้งสองช่องไม่ตรงกัน';
      case 'pdpa': return fReg.pdpa.checked ? '' : 'กรุณายินยอมการเก็บข้อมูลส่วนบุคคล';
      default: return '';
    }
  }
  // จัดรูปแบบเบอร์โทร / รหัสนักศึกษาให้เหลือแต่ตัวเลขขณะพิมพ์
  fReg.student_code.addEventListener('input', () => { fReg.student_code.value = fReg.student_code.value.replace(/\D/g, '').slice(0, 13); });
  fReg.phone.addEventListener('input', () => {
    const d = fReg.phone.value.replace(/\D/g, '').slice(0, 10);
    fReg.phone.value = d.length > 6 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d;
  });
  fReg.birth_date.addEventListener('change', () => { if (fReg.birth_date.value) fieldErr('birth_date', ''); });
  ['prefix', 'first_name', 'last_name', 'national_id', 'student_code', 'phone', 'email', 'username', 'password', 'password2'].forEach(name => {
    const el = fReg.elements[name];
    el.addEventListener('blur', async () => {
      if (!el.value && name !== 'prefix') return fieldErr(name, '');
      const msg = localCheck(name);
      fieldErr(name, msg);
      // ตรวจข้อมูลซ้ำกับเซิร์ฟเวอร์ (รหัสนักศึกษา ชื่อผู้ใช้ อีเมล)
      if (!msg && ['national_id', 'student_code', 'username', 'email'].includes(name) && el.value.trim()) {
        try {
          const r = await post('/api/portal/register/check', { [name]: el.value.trim() });
          if (r.errors && r.errors[name]) fieldErr(name, r.errors[name]);
        } catch (e) { /* ไม่ขัดการกรอก */ }
      }
    });
    el.addEventListener('input', () => { if (el.classList.contains('invalid') && !localCheck(name)) fieldErr(name, ''); });
  });
  fReg.pdpa.addEventListener('change', () => fieldErr('pdpa', localCheck('pdpa')));

  fReg.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = fReg.querySelector('[type=submit]');
    if (btn.disabled) return;   // กันกดซ้ำ
    const errs = {};
    ['prefix', 'first_name', 'last_name', 'national_id', 'birth_date', 'student_code', 'phone', 'email', 'username', 'password', 'password2', 'pdpa']
      .forEach(n => { const m = localCheck(n); if (m) errs[n] = m; });
    if (Object.keys(errs).length) {
      UI.showFieldErrors(fReg, errs);
      return stShow(`กรุณาตรวจสอบข้อมูล ${Object.keys(errs).length} รายการ`);
    }
    const d = Object.fromEntries(new FormData(fReg));
    d.pdpa = fReg.pdpa.checked;
    d.first_name = d.first_name.trim().replace(/\s+/g, ' ');
    d.last_name = d.last_name.trim().replace(/\s+/g, ' ');
    d.national_id = d.national_id.replace(/\D/g, '');
    UI.setLoading(btn, true, 'กำลังสมัคร...');
    try {
      const r = await post('/api/portal/register', d);
      stStore.set(r.token);
      clearForms();
      location.replace('student.html#/profile');
    } catch (err) {
      UI.showFieldErrors(fReg, (err.data && err.data.errors) || {});
      stShow(err.message); UI.setLoading(btn, false);
    }
  });

  // =====================================================================
  // เจ้าหน้าที่
  // =====================================================================
  const msg = $('loginMsg');
  const show = (text, ok) => say(msg, text, ok);
  setTab(tab);
  setRole(role, !resetToken && !changeMode);
  const notice = params.get('revoked') ? 'เซสชันนี้ถูกยกเลิก (มีการเปลี่ยนรหัสผ่านหรือออกจากระบบทุกอุปกรณ์) กรุณาเข้าสู่ระบบใหม่'
    : params.get('inactive') ? 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ'
      : params.get('expired') ? 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่'
        : params.get('other') ? 'บัญชีนี้ออกจากระบบจากแท็บอื่นแล้ว'
          : params.get('logout') ? 'ออกจากระบบเรียบร้อยแล้ว' : '';
  if (loggedOut) UI.toast(notice);
  else if (notice) (role === 'student' ? stShow : show)(notice, !!params.get('logout') && !params.get('other'));

  const form = $('loginForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = form.username.value.trim();
    const password = form.password.value;
    if (!username || !password) return show('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
    const btn = $('btnLogin');
    UI.setLoading(btn, true, 'กำลังเข้าสู่ระบบ...');
    try {
      const r = await post('/api/auth/login', { username, password });
      API.store.token = r.token;
      API.store.user = r.user;
      form.reset();
      if (r.must_change_password) { UI.setLoading(btn, false); return openChange('staff', password); }
      location.replace(safeNext);
    } catch (err) {
      show(err.message);
      form.password.value = '';
      form.password.focus();
      UI.setLoading(btn, false);
    }
  });

  // =====================================================================
  // ลืมรหัสผ่าน
  // =====================================================================
  let forgotFor = 'student';
  document.querySelectorAll('[data-forgot]').forEach(a => a.addEventListener('click', (e) => {
    e.preventDefault();
    forgotFor = a.dataset.forgot;
    $('fgLabel').textContent = forgotFor === 'staff' ? 'ชื่อผู้ใช้ หรืออีเมลของบัญชีเจ้าหน้าที่' : 'ชื่อผู้ใช้งาน อีเมล หรือรหัสนักเรียน นักศึกษา';
    $('fgSub').textContent = forgotFor === 'staff'
      ? 'ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปยังอีเมลของบัญชี หรือติดต่อผู้ดูแลระบบเพื่อขอรหัสผ่านชั่วคราว'
      : 'ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปยังอีเมลที่ลงทะเบียนไว้ หรือติดต่อนายทะเบียนองค์การเพื่อขอรหัสผ่านชั่วคราว';
    say($('fgMsg'), '');
    $('fgForm').reset(); $('fgIdForm').reset(); bdReset.forEach(fn => fn(''));
    UI.showFieldErrors($('fgIdForm'), {});
    // นักเรียน: ยืนยันตัวตนด้วยเลขบัตรประชาชนเป็นหลัก (อีเมลเป็นทางเลือกถ้าระบบตั้งค่าไว้)
    showForgotForm(forgotFor === 'student' ? 'id' : 'mail');
    showPane('paneForgot');
    (forgotFor === 'student' ? $('fi_code') : $('fg_id')).focus();
  }));
  function showForgotForm(which) {
    $('fgForm').hidden = which !== 'mail';
    $('fgIdForm').hidden = which !== 'id';
    $('fgToId').hidden = forgotFor !== 'student';
    $('fgToMail').hidden = !mailEnabled;
    if (forgotFor === 'student') {
      $('fgSub').textContent = which === 'id'
        ? 'ยืนยันตัวตนด้วยข้อมูลที่ลงทะเบียนไว้ แล้วตั้งรหัสผ่านใหม่ได้ทันที'
        : 'ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปยังอีเมลที่ลงทะเบียนไว้';
    }
    say($('fgMsg'), '');
  }
  $('fgToId').querySelector('a').addEventListener('click', (e) => { e.preventDefault(); showForgotForm('id'); $('fi_code').focus(); });
  $('fgToMail').querySelector('a').addEventListener('click', (e) => { e.preventDefault(); showForgotForm('mail'); $('fg_id').focus(); });

  const fId = $('fgIdForm');
  fId.student_code.addEventListener('input', () => { fId.student_code.value = fId.student_code.value.replace(/\D/g, '').slice(0, 13); });
  fId.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = fId.querySelector('[type=submit]');
    if (btn.disabled) return;
    const errs = {};
    if (!/^\d{5,13}$/.test(fId.student_code.value)) errs.student_code = 'กรุณากรอกรหัสนักเรียน นักศึกษา';
    const nidErr = UI.nationalIdProblem(fId.national_id.value);
    if (nidErr) errs.national_id = nidErr;
    const pErr = UI.passwordProblem(fId.password.value);
    if (pErr) errs.password = pErr;
    else if (fId.password.value !== fId.password2.value) errs.password2 = 'รหัสผ่านทั้งสองช่องไม่ตรงกัน';
    if (Object.keys(errs).length) { UI.showFieldErrors(fId, errs); return say($('fgMsg'), `กรุณาตรวจสอบข้อมูล ${Object.keys(errs).length} รายการ`); }
    UI.showFieldErrors(fId, {});
    UI.setLoading(btn, true, 'กำลังตรวจสอบ...');
    try {
      const r = await post('/api/portal/reset-password', {
        student_code: fId.student_code.value.replace(/\D/g, ''), national_id: fId.national_id.value.replace(/\D/g, ''),
        password: fId.password.value, password2: fId.password2.value,
      });
      fId.reset(); bdReset.forEach(fn => fn(''));
      UI.setLoading(btn, false);
      setRole('student'); setTab('login');
      $('s_user').value = r.username; stShow(r.message, true); $('s_pass').focus();
    } catch (err) {
      fId.password.value = ''; fId.password2.value = ''; fId.password.dispatchEvent(new Event('input'));
      UI.showFieldErrors(fId, (err.data && err.data.errors) || {});
      say($('fgMsg'), err.message);
      UI.setLoading(btn, false);
    }
  });
  $('fgForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget, btn = f.querySelector('[type=submit]');
    if (!f.identifier.value.trim()) return say($('fgMsg'), 'กรุณากรอกข้อมูลบัญชี');
    UI.setLoading(btn, true, 'กำลังส่งคำขอ...');
    try {
      const r = await post('/api/auth/forgot-password', { account: forgotFor, identifier: f.identifier.value.trim() });
      say($('fgMsg'), r.message, true);
      f.reset();
    } catch (err) { say($('fgMsg'), err.message); }
    UI.setLoading(btn, false);
  });

  // =====================================================================
  // ตั้งรหัสผ่านใหม่ (ลิงก์อีเมล) และบังคับเปลี่ยนรหัสผ่าน (รหัสชั่วคราว / รหัสเริ่มต้น)
  // =====================================================================
  let pwMode = null;   // { kind: 'reset', token } | { kind: 'change', account: 'staff'|'student' }
  const pwForm = $('pwForm');
  function openPw(mode, title, sub, oldPw) {
    pwMode = mode;
    pwForm.reset();
    say($('pwMsg'), '');
    $('pwTitle').textContent = title;
    $('pwSub').textContent = sub;
    $('pwOldWrap').hidden = mode.kind !== 'change' || !!oldPw;
    pwForm.old.value = oldPw || '';
    $('pwCancelWrap').hidden = mode.kind !== 'change';
    $('pw_new').dispatchEvent(new Event('input'));
    showPane('panePassword');
    (pwForm.old.value || mode.kind === 'reset' ? $('pw_new') : pwForm.old).focus();
  }
  function openChange(account, oldPw) {
    openPw({ kind: 'change', account }, 'กรุณาตั้งรหัสผ่านใหม่',
      'บัญชีนี้ใช้รหัสผ่านชั่วคราวหรือรหัสผ่านเริ่มต้นอยู่ ต้องตั้งรหัสผ่านใหม่ของตนเองก่อนเริ่มใช้งาน', oldPw);
  }
  $('pwCancel').addEventListener('click', (e) => {
    e.preventDefault();
    if (pwMode && pwMode.account === 'student') stStore.set(null); else Auth.logout();
    location.replace('index.html?logout=1' + (pwMode && pwMode.account === 'student' ? '&role=student' : ''));
  });
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('pwBtn');
    const pw = pwForm.pw.value;
    const errs = {};
    if (pwMode.kind === 'change' && !pwForm.old.value) errs.old = 'กรุณากรอกรหัสผ่านปัจจุบัน';
    const p = UI.passwordProblem(pw);
    if (p) errs.pw = p;
    else if (pwMode.kind === 'change' && pw === pwForm.old.value) errs.pw = 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม';
    if (!errs.pw && pw !== pwForm.cf.value) errs.cf = 'ยืนยันรหัสผ่านไม่ตรงกัน';
    if (Object.keys(errs).length) { UI.showFieldErrors(pwForm, errs); return say($('pwMsg'), Object.values(errs)[0]); }
    UI.setLoading(btn, true, 'กำลังบันทึก...');
    try {
      if (pwMode.kind === 'reset') {
        const r = await post('/api/auth/reset-password', { token: pwMode.token, password: pw });
        pwForm.reset();
        UI.setLoading(btn, false);
        setRole(r.account === 'staff' ? 'staff' : 'student');
        if (r.account === 'staff') { $('username').value = r.username; show(r.message, true); $('password').focus(); }
        else { setTab('login'); $('s_user').value = r.username; stShow(r.message, true); $('s_pass').focus(); }
        return;
      }
      if (pwMode.account === 'student') {
        const r = await post('/api/portal/change-password', { old_password: pwForm.old.value, new_password: pw }, stStore.get());
        stStore.set(r.token);
        location.replace('student.html#/home');
      } else {
        const r = await post('/api/auth/change-password', { old_password: pwForm.old.value, new_password: pw }, API.store.token);
        API.store.token = r.token; API.store.user = r.user;
        location.replace(safeNext);
      }
    } catch (err) {
      const se = (err.data && err.data.errors) || {};
      const fe = {};
      if (se.old_password || se.old) { fe.old = se.old_password || se.old; $('pwOldWrap').hidden = false; }
      if (se.new_password || se.pw || se.password) fe.pw = se.new_password || se.pw || se.password;
      UI.showFieldErrors(pwForm, fe);
      say($('pwMsg'), err.message);
      UI.setLoading(btn, false);
    }
  });

  if (resetToken) {
    openPw({ kind: 'reset', token: resetToken }, 'ตั้งรหัสผ่านใหม่', 'ลิงก์นี้ใช้ได้ครั้งเดียว เมื่อตั้งรหัสผ่านใหม่แล้ว อุปกรณ์ที่ยังเข้าระบบอยู่จะถูกออกจากระบบ');
  } else if (changeMode) {
    const acc = role === 'student' ? 'student' : 'staff';
    const tok = acc === 'student' ? stStore.get() : API.store.token;
    if (tokenValid(tok)) openChange(acc);
  }
})();
