/* หน้าเข้าสู่ระบบ — เลือกได้ว่าเป็น "นักเรียน นักศึกษา" หรือ "เจ้าหน้าที่" */
(function () {
  const params = new URLSearchParams(location.search);
  const next = params.get('next');
  const safeNext = next && /^[\w-]+\.html(\?.*)?$/.test(next) && !next.startsWith('index.html') ? next : 'dashboard.html';
  const ST_TOKEN = 'avt_student_token';
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  const tokenValid = (t) => {
    try { const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return p.exp * 1000 > Date.now() + 30000; }
    catch (e) { return false; }
  };

  // ขั้นที่ 1 ให้ผู้ใช้กดเลือกประเภทก่อนเสมอ ยกเว้นถูกส่งกลับมาจากระบบ
  // (?role= จากหน้าบ้าน, ?next / ?expired / ?logout จากหลังบ้าน) จะเข้าฟอร์มของประเภทนั้นทันที
  let role = params.get('role');
  if (!['student', 'staff'].includes(role)) role = (next || params.get('expired') || params.get('logout')) ? 'staff' : null;

  // มี token ที่ยังไม่หมดอายุอยู่แล้ว → เข้าระบบเลย
  if (role === 'staff' && Auth.isValid()) { location.replace(safeNext); return; }
  if (role === 'student' && !params.get('logout') && !params.get('expired') && tokenValid(ls.get(ST_TOKEN) || '')) { location.replace('student.html'); return; }

  // ---- ไอคอน ----
  document.getElementById('iUser').insertAdjacentHTML('afterbegin', Icons.user);
  document.getElementById('iPass').insertAdjacentHTML('afterbegin', Icons.lock);
  document.querySelectorAll('[data-ic]').forEach(e => e.insertAdjacentHTML('afterbegin', Icons[e.dataset.ic]));
  document.getElementById('riStudent').innerHTML = Icons.book;
  document.getElementById('riStaff').innerHTML = Icons.shield;
  document.querySelectorAll('[data-arrow]').forEach(e => { e.innerHTML = Icons.arrowLeft; });
  document.querySelectorAll('[data-back]').forEach(b => {
    b.innerHTML = Icons.arrowLeft + 'เปลี่ยนประเภทผู้ใช้งาน';
    b.addEventListener('click', () => { if (history.state && history.state.role) history.back(); else setRole(null); });
  });
  document.getElementById('staffNote').innerHTML = Icons.lock + '<span>เจ้าหน้าที่ไม่ต้องสมัครใช้งาน — บัญชีและรหัสผ่านสร้างโดย<b>ผู้ดูแลระบบสูงสุด (Super Admin)</b> หากยังไม่มีบัญชีหรือลืมรหัสผ่าน กรุณาติดต่อผู้ดูแลระบบ</span>';
  const toggle = document.getElementById('togglePass');
  toggle.innerHTML = Icons.eye;
  toggle.addEventListener('click', () => { const p = document.getElementById('password'); p.type = p.type === 'password' ? 'text' : 'password'; });
  document.querySelectorAll('[data-toggle]').forEach(b => {
    b.innerHTML = Icons.eye;
    b.addEventListener('click', () => { const p = document.getElementById(b.dataset.toggle); p.type = p.type === 'password' ? 'text' : 'password'; });
  });

  const FEAT = {
    student: [['report', 'สมัคร อวท.๑๐ ออนไลน์'], ['flag', 'สมัครชมรมวิชาชีพ อวท.๐๖'], ['edit', 'ลงลายมือชื่ออิเล็กทรอนิกส์'],
      ['pdf', 'พิมพ์/ส่งออก PDF ตามแบบฟอร์ม'], ['refresh', 'ดูประวัติการสมัครย้อนหลัง'], ['lock', 'ยืนยันแล้วข้อมูลถูกล็อก']],
    staff: [['checkCircle', 'พิจารณาใบสมัครออนไลน์'], ['users', 'ทะเบียนและประวัติสมาชิก'], ['award', 'ตำแหน่งและคณะกรรมการ'],
      ['report', 'รายงาน Excel / PDF'], ['message', 'ประกาศข่าวถึงนักเรียน'], ['shield', 'กำหนดสิทธิ์รายบุคคล']],
  };

  // ---- ข้อมูลสาธารณะ (ชื่อวิทยาลัย ประกาศที่ปักหมุด) ----
  let college = 'วิทยาลัยเทคนิคมีนบุรี';
  API.get('/api/portal/public').then((r) => {
    college = (r.settings && r.settings.college_name) || college;
    document.getElementById('laCollege').textContent = college;
    document.querySelector('.login-mobile-head span').textContent = college;
    renderArt();
    // แจ้งนักเรียนก่อนเข้าสู่ระบบ ถ้าแบบฟอร์มใดปิดรับสมัครอยู่
    const st = r.settings || {};
    const closed = [['10', 'อวท.๑๐'], ['06', 'อวท.๐๖']].filter(([t]) => !st['open' + t]).map(([, c]) => 'แบบ ' + c);
    const box = document.getElementById('stClosed');
    if (closed.length && box) {
      box.hidden = false;
      box.innerHTML = `${Icons.lock}<div class="grow"><b>ปิดรับสมัคร ${closed.join(' และ ')} อยู่ขณะนี้</b>
        <p>ยังเข้าสู่ระบบ กรอกและบันทึกแบบร่างได้ แต่ยืนยันการสมัครไม่ได้จนกว่าจะเปิดรับอีกครั้ง</p></div>`;
    }
    document.getElementById('laNews').innerHTML = (r.news || []).slice(0, 2).map(n =>
      `<div class="la-news"><b>${UI.esc(n.title)}</b><span>${UI.esc(n.body)}</span></div>`).join('');
  }).catch(() => {});

  function renderArt() {
    document.getElementById('laSub').textContent = role === 'staff'
      ? `ระบบบริหารจัดการสมาชิก · ${college}` : `ระบบรับสมัครสมาชิกออนไลน์ · ${college}`;
    document.getElementById('feat').innerHTML = FEAT[role || 'student'].map(([i, t]) => `<div>${Icons[i]}<span>${t}</span></div>`).join('');
    document.getElementById('loginFoot').textContent = role === 'staff'
      ? 'ระบบภายในสำหรับเจ้าหน้าที่ · ข้อมูลสมาชิกไม่มีการเผยแพร่สู่สาธารณะ'
      : role === 'student' ? 'ข้อมูลส่วนบุคคลใช้เพื่อการรับสมัครสมาชิกเท่านั้น (PDPA)'
        : 'นักเรียน นักศึกษาสมัครใช้งานได้ด้วยตนเอง · บัญชีเจ้าหน้าที่ออกให้โดยผู้ดูแลระบบสูงสุดเท่านั้น';
  }

  /** role = null → หน้าเลือกประเภทผู้ใช้, 'student' / 'staff' → ฟอร์มของประเภทนั้น */
  function setRole(r, focus = true) {
    role = r;
    document.getElementById('paneChoose').hidden = !!r;
    document.getElementById('paneStudent').hidden = r !== 'student';
    document.getElementById('paneStaff').hidden = r !== 'staff';
    document.title = (r === 'student' ? 'สมัครสมาชิก อวท. ออนไลน์' : r === 'staff' ? 'เข้าสู่ระบบเจ้าหน้าที่' : 'เข้าสู่ระบบ') + ' | ระบบบริหารจัดการสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย วิทยาลัยเทคนิคมีนบุรี';
    renderArt();
    const form = document.querySelector('.login-form');
    form.classList.remove('step-in'); void form.offsetWidth; form.classList.add('step-in');
    if (!focus) return;
    if (r === 'student') document.getElementById(tab === 'login' ? 's_user' : 'r_first').focus();
    else if (r === 'staff') document.getElementById('username').focus();
    else { const b = document.querySelector('[data-role=student]'); if (b) b.focus(); }
  }
  document.querySelectorAll('[data-role]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.role === 'staff' && Auth.isValid()) { location.replace(safeNext); return; }
    if (b.dataset.role === 'student' && tokenValid(ls.get(ST_TOKEN) || '') && !params.get('logout')) { location.replace('student.html'); return; }
    history.pushState({ role: b.dataset.role }, '');   // ปุ่มย้อนกลับของเบราว์เซอร์ → กลับมาหน้าเลือก
    setRole(b.dataset.role);
  }));
  window.addEventListener('popstate', (e) => setRole((e.state && e.state.role) || null));

  // =====================================================================
  // นักเรียน นักศึกษา
  // =====================================================================
  let tab = params.get('tab') === 'register' ? 'register' : 'login';
  const stMsg = document.getElementById('stMsg');
  const stShow = (text, ok) => { stMsg.hidden = !text; stMsg.textContent = text || ''; stMsg.style.cssText = ok ? 'background:#E8F9EF;color:#15803D;border-color:#BFE8CF' : ''; };
  function setTab(t) {
    tab = t;
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
    document.getElementById('stLogin').hidden = t !== 'login';
    document.getElementById('stRegister').hidden = t !== 'register';
    document.getElementById('stTitle').textContent = t === 'login' ? 'เข้าสู่ระบบ' : 'สมัครใช้งานระบบ';
    document.getElementById('stSub').textContent = t === 'login' ? 'สำหรับนักเรียน นักศึกษาที่ต้องการสมัครสมาชิก อวท.' : 'สร้างบัญชีเพื่อสมัครสมาชิกและติดตามประวัติการสมัคร';
    stShow('');
  }
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  document.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', (e) => { e.preventDefault(); setTab(a.dataset.go); }));

  async function portal(path, body) {
    const res = await fetch(API.base + '/api/portal' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .catch(() => { throw new API.ApiError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', 0); });
    let d = {};
    try { d = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok || d.success === false) throw new API.ApiError(d.message || `เกิดข้อผิดพลาด (${res.status})`, res.status, d);
    return d;
  }

  const fLogin = document.getElementById('stLogin');
  fLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = fLogin.querySelector('[type=submit]');
    if (!fLogin.username.value.trim() || !fLogin.password.value) return stShow('กรุณากรอกชื่อผู้ใช้งานและรหัสผ่าน');
    UI.setLoading(btn, true, 'กำลังเข้าสู่ระบบ...');
    try {
      const r = await portal('/login', { username: fLogin.username.value.trim(), password: fLogin.password.value });
      ls.set(ST_TOKEN, r.token);
      location.replace('student.html');
    } catch (err) { stShow(err.message); fLogin.password.value = ''; UI.setLoading(btn, false); }
  });

  const fReg = document.getElementById('stRegister');
  fReg.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(fReg)); d.pdpa = fReg.pdpa.checked;
    const errs = {};
    if (!d.first_name.trim()) errs.first_name = 'กรุณากรอกชื่อ';
    if (!d.last_name.trim()) errs.last_name = 'กรุณากรอกนามสกุล';
    if (d.password !== d.password2) errs.password2 = 'รหัสผ่านทั้งสองช่องไม่ตรงกัน';
    if (!d.pdpa) errs.pdpa = 'กรุณายินยอมการเก็บข้อมูลส่วนบุคคล';
    if (Object.keys(errs).length) { UI.showFieldErrors(fReg, errs); return stShow(Object.values(errs)[0]); }
    const btn = fReg.querySelector('[type=submit]');
    UI.setLoading(btn, true, 'กำลังสมัคร...');
    try {
      const r = await portal('/register', d);
      ls.set(ST_TOKEN, r.token);
      location.replace('student.html#/profile');
    } catch (err) {
      UI.showFieldErrors(fReg, (err.data && err.data.errors) || {});
      stShow(err.message); UI.setLoading(btn, false);
    }
  });

  // =====================================================================
  // เจ้าหน้าที่
  // =====================================================================
  const msg = document.getElementById('loginMsg');
  const show = (text, ok) => {
    msg.hidden = false;
    msg.className = 'login-error';
    if (ok) msg.style.cssText = 'background:#E8F9EF;color:#15803D';
    msg.textContent = text;
  };
  setTab(tab);
  setRole(role);
  if (params.get('expired')) (role === 'student' ? stShow : show)('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  if (params.get('logout')) (role === 'student' ? stShow : show)('ออกจากระบบเรียบร้อยแล้ว', true);

  const form = document.getElementById('loginForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = form.username.value.trim();
    const password = form.password.value;
    if (!username || !password) return show('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
    const btn = document.getElementById('btnLogin');
    UI.setLoading(btn, true, 'กำลังเข้าสู่ระบบ...');
    try {
      const r = await API.post('/api/auth/login', { username, password });
      API.store.token = r.token;
      API.store.user = r.user;
      location.replace(safeNext);
    } catch (err) {
      show(err.message);
      form.password.value = '';
      form.password.focus();
      UI.setLoading(btn, false);
    }
  });

})();
