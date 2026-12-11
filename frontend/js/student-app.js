/* =====================================================================
   student-app.js — หน้าบ้านสำหรับนักเรียน นักศึกษา (สมัครสมาชิก อวท. ออนไลน์)
   hash router: #/home #/apply #/form/10 #/form/06 #/form/edit/<id> #/history #/view/<id> #/profile  (#/form/xx เปิดแบบร่างเดิมถ้ามี · #/form/xx/new สร้างใหม่)
   ===================================================================== */
(function () {
  const { esc, Fmt, toast, modal, confirm, formModal, setLoading, loadingHtml, emptyHtml, showFieldErrors, options, debounce } = UI;
  const app = document.getElementById('app');
  const TOKEN_KEY = 'avt_student_token';
  const tokens = API.tabStore(TOKEN_KEY);   // แยกตามแท็บ — เปิดหลายบัญชีคนละแท็บได้

  // ---------------------------------------------------------------------
  // API (แยก token จากฝั่งเจ้าหน้าที่)
  // ---------------------------------------------------------------------
  const P = {
    get token() { return tokens.get(); },
    set token(v) { tokens.set(v); },
    async req(method, path, body) {
      const headers = {};
      if (this.token) headers.Authorization = 'Bearer ' + this.token;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      let res;
      try {
        res = await fetch(API.base + '/api/portal' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
      } catch (e) { throw new API.ApiError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', 0); }
      let data = {};
      try { data = await res.json(); } catch (e) { /* ignore */ }
      if (res.status === 401 && !/^\/(login|register)/.test(path)) {
        this.token = null; state.me = null; dirty = false;
        renderAuth(data.code === 'revoked' ? 'revoked' : 'expired');
        throw new API.ApiError('เซสชันหมดอายุ', 401);
      }
      if (res.status === 403 && data.code === 'password_change_required') {
        dirty = false; clearInterval(pollTimer);
        location.replace('index.html?role=student&change=1');
        throw new API.ApiError(data.message, 403, data);
      }
      if (!res.ok || data.success === false) throw new API.ApiError(data.message || `เกิดข้อผิดพลาด (${res.status})`, res.status, data);
      return data;
    },
    get(p) { return this.req('GET', p); },
    post(p, b) { return this.req('POST', p, b || {}); },
    put(p, b) { return this.req('PUT', p, b || {}); },
    del(p) { return this.req('DELETE', p); },
  };

  const state = { me: null, meta: null, unread: 0, publicInfo: null };
  let dirty = false;          // ฟอร์มมีข้อมูลที่ยังไม่บันทึก
  let pollTimer = null;
  const ic = (n, style = '') => style ? Icons[n].replace('<svg', `<svg style="${style}"`) : Icons[n];
  const N = (v) => AVT.N(v);

  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // =====================================================================
  // เข้าสู่ระบบ / สมัครใช้งาน → ใช้หน้าเข้าสู่ระบบรวม (index.html เลือก "นักเรียน นักศึกษา")
  // =====================================================================
  function renderAuth(reason) {
    clearInterval(pollTimer);
    const q = reason === 'expired' ? '&expired=1' : reason === 'revoked' ? '&revoked=1' : reason === 'logout' ? '&logout=1'
      : reason === 'other' ? '&logout=1&other=1' : '';
    location.replace('index.html?role=student' + q);
  }

  // =====================================================================
  // โครงหน้า (Sidebar + Header)
  // =====================================================================
  const MENU = [
    { key: 'home', label: 'หน้าหลัก', icon: 'dashboard' },
    { key: 'apply', label: 'การรับสมัคร', icon: 'mail' },
    { key: 'form10', label: 'แบบ อวท.๑๐', icon: 'award', href: '#/form/10' },
    { key: 'form06', label: 'แบบ อวท.๐๖', icon: 'flag', href: '#/form/06' },
    { key: 'history', label: 'ประวัติการสมัคร', icon: 'list' },
    { key: 'profile', label: 'โปรไฟล์', icon: 'user' },
  ];

  function avatarHtml(s, cls = '') {
    if (s.avatar) return `<span class="avatar ${cls}"><img src="${esc(s.avatar)}" alt=""></span>`;
    return UI.avatar({ first_name: s.first_name || '?', id: s.id }, cls);
  }

  function renderShell() {
    app.innerHTML = `<div class="layout">
      <aside class="sidebar" id="sidebar">
        <a class="brand" href="#/home" title="สมัครสมาชิก อวท. ออนไลน์"><img src="img/avt-logo.jpg" alt="ตรา อวท."></a>
        <nav aria-label="เมนูหลัก">${MENU.map(m => `<a class="nav-item" href="${m.href || '#/' + m.key}" data-key="${m.key}" data-tip="${m.label}" aria-label="${m.label}">${Icons[m.icon]}</a>`).join('')}
          <button class="nav-item nav-logout" data-tip="ออกจากระบบ" aria-label="ออกจากระบบ" id="btnLogout">${Icons.logout}</button>
        </nav>
      </aside>
      <div class="main">
        <header class="header" id="hdr"></header>
        <section class="content" id="view"></section>
      </div>
    </div>`;
    app.querySelector('#btnLogout').addEventListener('click', logout);
    renderHeader('', '');
  }

  function renderHeader(title, sub) {
    const s = state.me || {};
    const h = document.getElementById('hdr');
    h.innerHTML = `<h1 class="page-title">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</h1>
      <div class="header-right">
        <div class="header-date">${Icons.calendar}<span>${Fmt.today()}</span></div>
        <div class="bell-wrap profile-wrap" id="bellWrap">
          <button class="icon-btn bell-btn" id="bellBtn" aria-label="การแจ้งเตือน">${Icons.bell}<span class="dot" id="bellDot" ${state.unread ? '' : 'hidden'}>${state.unread > 99 ? '99+' : state.unread}</span></button>
          <div class="dropdown bell-pop" id="bellPop"></div>
        </div>
        <div class="profile-wrap" id="profileWrap">
          <button class="profile-btn" id="profileBtn" aria-haspopup="true">${avatarHtml(s)}
            <span class="p-text"><span class="p-name">${esc(s.full_name || '')}</span><span class="p-role">${esc(s.student_code || 'นักเรียน นักศึกษา')}</span></span>
          </button>
          <div class="dropdown" id="profileMenu">
            <div style="padding:10px 12px 6px"><strong>${esc(s.full_name || '')}</strong><div class="text-muted text-sm">@${esc(s.username || '')}</div></div>
            <hr>
            <a href="#/profile">${Icons.user}โปรไฟล์ของฉัน</a>
            <button type="button" data-act="password">${Icons.key}เปลี่ยนรหัสผ่าน</button>
            <hr>
            <button type="button" class="danger" data-act="logout">${Icons.logout}ออกจากระบบ</button>
          </div>
        </div>
      </div>`;
    window.MobileNav && MobileNav.mount(h);
    const menu = h.querySelector('#profileMenu'), pop = h.querySelector('#bellPop');
    h.querySelector('#profileBtn').addEventListener('click', () => { pop.classList.remove('open'); menu.classList.toggle('open'); });
    menu.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act], a'); if (!a) return;
      menu.classList.remove('open');
      if (a.dataset.act === 'logout') logout();
      if (a.dataset.act === 'password') changePassword();
    });
    h.querySelector('#bellBtn').addEventListener('click', () => { menu.classList.remove('open'); pop.classList.toggle('open'); if (pop.classList.contains('open')) loadBell(); });
  }
  document.addEventListener('click', (e) => {
    ['profileWrap', 'bellWrap'].forEach(id => {
      const w = document.getElementById(id);
      if (w && !w.contains(e.target)) w.querySelector('.dropdown').classList.remove('open');
    });
  });

  function setUnread(n) {
    state.unread = n || 0;
    const d = document.getElementById('bellDot');
    if (d) { d.hidden = !state.unread; d.textContent = state.unread > 99 ? '99+' : state.unread; }
  }

  async function loadBell() {
    const pop = document.getElementById('bellPop');
    pop.innerHTML = `<div class="bp-head">การแจ้งเตือน</div><div class="bp-list">${loadingHtml('กำลังโหลด...')}</div>`;
    try {
      const r = await P.get('/notifications');
      setUnread(r.unread);
      pop.innerHTML = `<div class="bp-head"><span>การแจ้งเตือน</span>${r.unread ? '<button type="button" data-all>อ่านทั้งหมด</button>' : ''}</div>
        <div class="bp-list">${r.items.map(n => `<a class="bp-item ${n.read ? '' : 'unread'}" href="${n.aid ? '#/view/' + n.aid : '#/home'}" data-id="${n.id}">${esc(n.text)}<small>${Fmt.datetime(n.at)}</small></a>`).join('')
          || '<div class="bp-empty">ยังไม่มีการแจ้งเตือน</div>'}</div>`;
      const all = pop.querySelector('[data-all]');
      if (all) all.addEventListener('click', async (e) => { e.stopPropagation(); const x = await P.post('/notifications/read'); setUnread(x.unread); loadBell(); });
      pop.querySelectorAll('[data-id]').forEach(a => a.addEventListener('click', () => {
        pop.classList.remove('open');
        if (a.classList.contains('unread')) P.post('/notifications/read', { id: +a.dataset.id }).then(x => setUnread(x.unread)).catch(() => {});
      }));
    } catch (e) { pop.querySelector('.bp-list').innerHTML = `<div class="bp-empty">${esc(e.message)}</div>`; }
  }

  function page(key, title, sub) {
    document.title = `${title} | สมัครสมาชิก อวท. ออนไลน์`;
    document.querySelectorAll('#sidebar .nav-item[data-key]').forEach(a => a.classList.toggle('active', a.dataset.key === key));
    renderHeader(title, sub);
    const v = document.getElementById('view');
    v.classList.remove('page-enter'); void v.offsetWidth; v.classList.add('page-enter');
    v.innerHTML = loadingHtml();
    window.scrollTo(0, 0);
    return v;
  }

  async function logout() {
    if (dirty && !(await confirm('มีข้อมูลที่ยังไม่บันทึก ต้องการออกจากระบบหรือไม่?', { title: 'ออกจากระบบ', okText: 'ออกจากระบบ', variant: 'warning' }))) return;
    if (!dirty && !(await confirm('ต้องการออกจากระบบหรือไม่?', { title: 'ออกจากระบบ', okText: 'ออกจากระบบ', variant: 'info', icon: 'logout' }))) return;
    try { await P.post('/logout', {}); } catch (e) { /* ออกจากระบบฝั่งเครื่องต่อไปได้ */ }
    dirty = false; P.token = null; state.me = null; state.meta = null;
    renderAuth('logout');
  }

  function changePassword() {
    formModal({
      title: 'เปลี่ยนรหัสผ่าน', subtitle: 'อย่างน้อย 8 ตัวอักษร มีทั้งตัวอักษรภาษาอังกฤษและตัวเลข', icon: 'key', size: 'sm', submitText: 'เปลี่ยนรหัสผ่าน',
      body: `<div class="field col-12"><label for="cp_old">รหัสผ่านปัจจุบัน <span class="req">*</span></label><input class="input" id="cp_old" type="password" name="old" autocomplete="current-password"></div>
        <div class="field col-12"><label for="cp_new">รหัสผ่านใหม่ <span class="req">*</span></label><input class="input" id="cp_new" type="password" name="pw" autocomplete="new-password"></div>
        <div class="col-12 pw-rules" data-rules></div>
        <div class="field col-12"><label for="cp_cf">ยืนยันรหัสผ่านใหม่ <span class="req">*</span></label><input class="input" id="cp_cf" type="password" name="cf" autocomplete="new-password"></div>
        <p class="hint col-12" style="margin:0">เมื่อเปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นที่ยังเข้าระบบด้วยบัญชีนี้จะถูกออกจากระบบ</p>`,
      onReady: (f) => UI.bindPwRules(f.querySelector('[data-rules]'), f.pw),
      onSubmit: async (f, m) => {
        if (!f.old.value) return m.invalid({ old: 'กรุณากรอกรหัสผ่านปัจจุบัน' });
        const p = UI.passwordProblem(f.pw.value, state.me && state.me.username);
        if (p) return m.invalid({ pw: p });
        if (f.pw.value === f.old.value) return m.invalid({ pw: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม' });
        if (f.pw.value !== f.cf.value) return m.invalid({ cf: 'ยืนยันรหัสผ่านไม่ตรงกัน' });
        const r = await P.post('/change-password', { old_password: f.old.value, new_password: f.pw.value });
        P.token = r.token;   // token เดิมถูกยกเลิกแล้ว
        toast(r.message);
      },
    });
  }

  // =====================================================================
  // Router
  // =====================================================================
  let curHash = '';
  async function route() {
    if (!P.token) return renderAuth();
    if (!document.getElementById('view') || location.hash === curHash) return;
    if (dirty) {
      const target = location.hash;
      history.replaceState(null, '', curHash || '#/home');
      const ok = await confirm('ข้อมูลในใบสมัครยังไม่ได้บันทึก ต้องการออกจากหน้านี้หรือไม่?', {
        title: 'ออกจากหน้าแบบฟอร์ม', okText: 'ออกโดยไม่บันทึก', variant: 'warning',
        detail: 'กด "บันทึกแบบร่าง" ก่อน หากต้องการเก็บข้อมูลไว้แก้ไขภายหลัง',
      });
      if (!ok) return;
      dirty = false;
      history.replaceState(null, '', target);
    }
    curHash = location.hash;
    const [r, a, b] = location.hash.replace(/^#\/?/, '').split('/');
    try {
      switch (r) {
        case 'apply': return await viewApply();
        case 'form': return await viewForm(a === 'edit' ? null : a, a === 'edit' ? +b : null, b === 'new');
        case 'history': return await viewHistory();
        case 'view': return await viewApp(+a);
        case 'profile': return await viewProfile();
        default: return await viewHome();
      }
    } catch (e) {
      if (e.status === 401) return;
      const v = document.getElementById('view');
      if (v) v.innerHTML = `<div class="card">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</div>`;
    }
  }
  const go = (h) => { if (location.hash === h) { curHash = ''; route(); } else location.hash = h; };
  window.addEventListener('hashchange', route);

  async function refreshMe() {
    const r = await P.get('/me');
    state.me = r.student; setUnread(r.unread);
    return r.student;
  }
  async function getMeta(force) {
    if (!state.meta || force) state.meta = await P.get('/meta');
    return state.meta;
  }

  async function boot() {
    try { await refreshMe(); } catch (e) { if (e.status !== 401) { const v = document.getElementById('app'); v.innerHTML = `<div class="card" style="margin:40px auto;max-width:520px">${emptyHtml('เชื่อมต่อระบบไม่สำเร็จ', e.message)}</div>`; } return; }
    renderShell();
    // เข้าระบบมาครั้งแรก (student.html ไม่มี #) → เริ่มที่หน้าหลักเสมอ ไม่ให้หน้าว่าง
    if (!location.hash || location.hash === '#' || location.hash === '#/') history.replaceState(null, '', '#/home');
    curHash = null;   // บังคับให้ route() วาดหน้าแรก
    await route();
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (P.token && document.visibilityState === 'visible') P.get('/me').then(r => setUnread(r.unread)).catch(() => {}); }, 60000);
  }

  // =====================================================================
  // หน้าหลัก
  // =====================================================================
  const openPill = (on) => `<span class="open-pill ${on ? 'on' : 'off'}">${on ? 'เปิดรับสมัคร' : 'ปิดรับสมัคร'}</span>`;
  const newsHtml = (n) => `<div class="news-item"><div class="flex" style="gap:6px"><span class="news-type ${esc(n.type)}">${esc(n.type_label)}</span>${n.pin ? '<span class="badge orange">ปักหมุด</span>' : ''}</div>
    <h4>${esc(n.title)}</h4><p>${esc(n.body)}</p><small>${Fmt.datetime(n.at)}</small></div>`;

  function appRows(items, compact) {
    if (!items.length) return `<tr><td colspan="${compact ? 4 : 6}">${emptyHtml('ยังไม่มีใบสมัคร', 'เริ่มกรอกใบสมัครได้จากเมนู "การรับสมัคร"')}</td></tr>`;
    return items.map(a => `<tr>
      <td>${AVT.typeBadge(a.form_type)}</td>
      <td><div class="p-main">${a.app_no ? 'เลขที่ ' + esc(N(a.app_no)) : '<span class="text-muted">แบบร่าง</span>'}</div>${a.form_type === '06' && a.club_name ? `<div class="p-sub text-sm text-muted">${esc(a.club_name)}</div>` : ''}</td>
      ${compact ? '' : `<td class="text-sm">${a.submitted_at ? Fmt.datetime(a.submitted_at) : '-'}</td><td class="text-sm">${a.reg_no ? esc(N(a.reg_no)) : '-'}</td>`}
      <td>${AVT.badge(a, true)}</td>
      <td class="col-act" style="text-align:right;white-space:nowrap">${a.status === 'draft'
        ? `<a class="btn btn-sm btn-primary" href="#/form/edit/${a.id}">${Icons.edit}แก้ไข</a>`
        : `<a class="btn btn-sm" href="#/view/${a.id}">${Icons.eye}ดู</a>`}</td></tr>`).join('');
  }

  async function viewHome() {
    const v = page('home', 'หน้าหลัก', 'สมัครสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย ออนไลน์');
    const [meta, list] = await Promise.all([getMeta(true), P.get('/applications')]);
    const s = state.me, st = meta.settings, items = list.items;
    const approved10 = items.find(a => a.form_type === '10' && a.status === 'approved');
    const pending = items.filter(a => a.status === 'submitted').length;
    const returned = items.filter(a => a.returned);
    v.innerHTML = `
      <div class="card hero"><div class="hero-row">
        ${s.avatar ? `<img class="hero-av" src="${esc(s.avatar)}" alt="">` : UI.avatar({ first_name: s.first_name, id: s.id })}
        <div><h2>สวัสดี ${esc(s.full_name)}</h2><p>${esc([s.major_name ? 'สาขาวิชา' + s.major_name : '', s.level].filter(Boolean).join(' · ') || 'ยินดีต้อนรับสู่ระบบสมัครสมาชิก อวท. ออนไลน์')}</p>
          ${approved10 ? `<p style="margin-top:6px"><span class="badge" style="background:var(--gold);color:#560D0D">สมาชิก อวท. ทะเบียนเลขที่ ${esc(N(approved10.reg_no || ''))}</span></p>` : ''}</div>
        <div class="pf"><small><span>ความครบถ้วนของโปรไฟล์</span><b>${s.profile_pct}%</b></small><div class="pf-bar"><i style="width:${s.profile_pct}%"></i></div>
          ${s.profile_pct < 100 ? '<a href="#/profile" class="btn btn-sm" style="margin-top:10px">กรอกโปรไฟล์ให้ครบ</a>' : ''}</div>
      </div></div>
      ${returned.map(a => `<div class="banner orange">${Icons.alert}<div class="grow"><b>${esc(a.label)} ถูกส่งกลับให้แก้ไข</b><p>กรุณาแก้ไขข้อมูลตามที่นายทะเบียนแจ้ง แล้วยืนยันการสมัครอีกครั้ง</p></div><a class="btn btn-sm btn-warning" href="#/form/edit/${a.id}">${Icons.edit}แก้ไขใบสมัคร</a></div>`).join('')}
      ${!s.has_national_id ? `<div class="banner amber">${Icons.key}<div class="grow"><b>ยังไม่ได้บันทึกเลขประจำตัวประชาชน</b><p>บันทึกไว้เพื่อใช้ยืนยันตัวตนและตั้งรหัสผ่านใหม่ได้เองเมื่อลืมรหัสผ่าน</p></div><a class="btn btn-sm" href="#/profile">ไปที่โปรไฟล์</a></div>` : ''}
      ${!s.has_signature ? `<div class="banner amber">${Icons.edit}<div class="grow"><b>ยังไม่ได้บันทึกลายมือชื่อประจำตัว</b><p>บันทึกลายเซ็นไว้ในโปรไฟล์ เพื่อใช้ลงในใบสมัครได้ทันที</p></div><a class="btn btn-sm" href="#/profile">ไปที่โปรไฟล์</a></div>` : ''}
      <div class="grid grid-3">
        <div class="card stat-card"><div class="stat-icon">${Icons.report}</div><div class="stat-value">${items.length}</div><div class="stat-label">ใบสมัครทั้งหมด</div></div>
        <div class="card stat-card"><div class="stat-icon">${Icons.calendar}</div><div class="stat-value">${pending}</div><div class="stat-label">รอนายทะเบียนพิจารณา</div></div>
        <div class="card stat-card"><div class="stat-icon">${Icons.checkCircle}</div><div class="stat-value">${items.filter(a => a.status === 'approved').length}</div><div class="stat-label">อนุมัติ / ขึ้นทะเบียนแล้ว</div></div>
      </div>
      <div class="dash-grid">
        <div class="dash-main">
          ${applyCards(st, items)}
          <div class="card"><div class="card-head"><div class="card-title">ใบสมัครล่าสุด${items.length > 5 ? `<small class="text-muted" style="font-weight:400;margin-left:8px">5 รายการล่าสุด จากทั้งหมด ${items.length}</small>` : ''}</div><a class="btn btn-sm" href="#/history">ดูทั้งหมด${items.length > 5 ? ` (${items.length})` : ''}</a></div>
            <div class="table-wrap"><table class="table"><thead><tr><th>แบบ</th><th>เลขที่</th><th>สถานะ</th><th class="col-act"></th></tr></thead><tbody>${appRows(items.slice(0, 5), true)}</tbody></table></div></div>
        </div>
        <div class="dash-side">
          <div class="card"><div class="card-head"><div class="card-title">ประกาศ / ข่าวสาร</div></div>
            ${meta.news.slice(0, 8).map(newsHtml).join('') || emptyHtml('ยังไม่มีประกาศ')}</div>
          ${st.deadline || st.contact_phone ? `<div class="card"><div class="card-title" style="margin-bottom:10px">ข้อมูลการรับสมัคร</div><div class="kv">
            ${st.deadline ? `<div><span>รับสมัครถึง</span><span>${Fmt.date(st.deadline, true)}</span></div>` : ''}
            ${st.registrar_name ? `<div><span>นายทะเบียน</span><span>${esc(st.registrar_name)}</span></div>` : ''}
            ${st.contact_phone ? `<div><span>ติดต่อ</span><span>${esc(st.contact_phone)}</span></div>` : ''}</div></div>` : ''}
        </div>
      </div>`;
    bindClosedLinks(v, st);
  }

  function applyCards(st, items) {
    const d10 = items.find(a => a.form_type === '10' && a.status === 'draft');
    const has10 = items.find(a => a.form_type === '10' && ['submitted', 'approved'].includes(a.status));
    const d06 = items.find(a => a.form_type === '06' && a.status === 'draft');
    const card = (t, title, desc, open, draft, done) => {
      const ci = AVT.closedInfo(st, t), dc = ci ? `data-closed="${t}"` : '';
      return `<div class="card apply-card t${t}">
      <h3>${AVT.typeBadge(t)} ${title}</h3>
      <p>${desc}</p>
      ${ci ? `<p class="closed-note">${Icons.lock}ปิดรับสมัครอยู่ขณะนี้ · ${esc(ci.reason)}</p>` : ''}
      <div class="foot">${openPill(open)}<span style="flex:1"></span>
        ${draft ? `<a class="btn btn-sm" href="#/form/edit/${draft.id}" ${dc}>${Icons.edit}แก้ไขแบบร่าง</a>` : ''}
        ${done && t === '10' ? `<a class="btn btn-sm" href="#/view/${done.id}">${Icons.eye}ดูใบสมัคร</a>`
          : `<a class="btn btn-sm ${ci ? 'btn-closed' : 'btn-primary'}" href="#/form/${t}/new" ${dc}>${ci ? Icons.lock : Icons.plus}กรอกใบสมัครใหม่</a>`}
      </div></div>`;
    };
    return `<div class="grid grid-2">
      ${card('10', 'ใบสมัครสมาชิก', 'สมัครเป็นสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย (อวท.) ระดับสถานศึกษา สำหรับนักเรียน นักศึกษาทุกคน', st.open10, d10, has10)}
      ${card('06', 'ใบสมัครเข้าร่วมชมรมวิชาชีพ', 'สมัครเป็นสมาชิกชมรมวิชาชีพในสาขาของตน (ต้องเป็นสมาชิก อวท. แล้ว) เลือกชมรมได้ตามสาขาวิชา', st.open06, d06, null)}
    </div>`;
  }

  // =====================================================================
  // ปิดรับสมัคร: กล่องแจ้งเตือน และลิงก์ที่ต้องถามก่อนเข้าแบบฟอร์ม
  // =====================================================================
  let skipClosedOnce = false;   // ผู้ใช้กด "กรอกแบบร่างไว้ก่อน" แล้ว ไม่ต้องเตือนซ้ำตอนเปิดแบบฟอร์ม
  function closedModal(t, ci, { saved = false, primary, onPrimary, secondary, onSecondary } = {}) {
    const st = (state.meta && state.meta.settings) || {};
    const m = modal({
      title: ci.title, icon: 'lock', size: 'sm', className: 'closed-modal',
      body: `<div class="closed-box">${Icons.lock}<div class="grow"><b>ขณะนี้ปิดรับสมัคร</b><p>${esc(ci.reason)}</p></div></div>
        <p style="margin:14px 0 0;line-height:1.7">${saved
          ? 'ระบบบันทึกข้อมูลของคุณเป็น <b>แบบร่าง</b> แล้ว แต่ยัง<b>ยืนยันการสมัครไม่ได้</b> กลับมายืนยันได้เมื่อเปิดรับสมัครอีกครั้ง'
          : 'ตอนนี้ยัง<b>ยืนยันการสมัคร</b>แบบฟอร์มนี้ไม่ได้ แต่กรอกและบันทึกเป็นแบบร่างเก็บไว้ก่อนได้'}</p>
        ${st.contact_phone ? `<p class="text-muted text-sm" style="margin:8px 0 0">สอบถามเพิ่มเติม โทร ${esc(st.contact_phone)}</p>` : ''}`,
      footer: primary
        ? `<button type="button" class="btn btn-light" data-sec>${secondary || 'ปิด'}</button><button type="button" class="btn btn-primary" data-pri>${primary}</button>`
        : '<button type="button" class="btn btn-primary" data-close>รับทราบ</button>',
    });
    const pri = m.el.querySelector('[data-pri]'), sec = m.el.querySelector('[data-sec]');
    if (pri) pri.addEventListener('click', () => { m.close(); onPrimary && onPrimary(); });
    if (sec) sec.addEventListener('click', () => { m.close(); onSecondary && onSecondary(); });
    return m;
  }
  function bindClosedLinks(root, st) {
    root.querySelectorAll('[data-closed]').forEach(a => a.addEventListener('click', (e) => {
      e.preventDefault();
      const ci = AVT.closedInfo(st, a.dataset.closed);
      if (!ci) { location.hash = a.getAttribute('href'); return; }
      closedModal(a.dataset.closed, ci, {
        primary: 'กรอกแบบร่างไว้ก่อน', secondary: 'กลับ',
        onPrimary: () => { skipClosedOnce = true; location.hash = a.getAttribute('href'); },
      });
    }));
  }

  async function viewApply() {
    const v = page('apply', 'การรับสมัครสมาชิก', 'เลือกแบบฟอร์ม กรอกข้อมูล ลงลายมือชื่อ แล้วยืนยันการสมัคร');
    const [meta, list] = await Promise.all([getMeta(true), P.get('/applications'), refreshMe()]);
    const st = meta.settings, items = list.items, me = state.me;
    const has = (...ks) => ks.every(k => me[k]);
    const approved10 = items.find(a => a.form_type === '10' && a.status === 'approved' && !a.left);
    const base = [
      ['ข้อมูลผู้สมัคร (ชื่อ-นามสกุล รหัสนักศึกษา โทรศัพท์)', has('prefix', 'first_name', 'last_name', 'student_code', 'phone')],
      ['ข้อมูลการศึกษา (สาขาวิชา สาขางาน ระดับชั้น)', has('major_name', 'field_name', 'level')],
      ['วันเดือนปีเกิด', has('birth_date')],
      ['ที่อยู่ปัจจุบัน', has('house_no', 'sub_district', 'district', 'province', 'postcode')],
      ['ชื่อบิดา และมารดา', has('father_name', 'mother_name')],
      ['ลายมือชื่อผู้สมัคร', !!me.has_signature],
    ];
    const INFO = {
      '10': { title: 'ใบสมัครสมาชิก อวท.', desc: 'สมัครเป็นสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย ระดับสถานศึกษา สำหรับนักเรียน นักศึกษาทุกคน', open: st.open10, chk: base },
      '06': { title: 'ใบสมัครเข้าร่วมชมรมวิชาชีพ', desc: 'สมัครเป็นสมาชิกชมรมวิชาชีพในสาขาของตน เลือกชมรมได้ในใบสมัคร', open: st.open06,
        chk: [...base, ['เลือกชมรมวิชาชีพที่ต้องการ (เลือกในใบสมัคร)', null], ['เป็นสมาชิก อวท. แล้ว (อวท.๑๐ อนุมัติ)', !!approved10]] },
    };
    const mark = (ok) => ok === null ? `<i class="ck dot"></i>` : ok ? `<i class="ck ok">${Icons.check}</i>` : `<i class="ck no"></i>`;
    const act = (a) => `
      <a class="icon-btn sm" href="#/view/${a.id}" title="ดูใบสมัคร" aria-label="ดูใบสมัคร">${Icons.eye}</a>
      ${a.status === 'draft' ? `<a class="icon-btn sm" href="#/form/edit/${a.id}" title="แก้ไข" aria-label="แก้ไข" ${AVT.closedInfo(st, a.form_type) ? `data-closed="${a.form_type}"` : ''}>${Icons.edit}</a>` : ''}
      <button type="button" class="icon-btn sm" data-print="${a.id}" title="พิมพ์ / บันทึก PDF" aria-label="พิมพ์">${Icons.printer}</button>
      ${a.status === 'draft' && !a.app_no ? `<button type="button" class="icon-btn sm danger" data-del="${a.id}" title="ลบแบบร่าง" aria-label="ลบแบบร่าง">${Icons.trash}</button>` : ''}`;
    const card = (t) => {
      const I = INFO[t], mine = items.filter(a => a.form_type === t);
      const draft = mine.find(a => a.status === 'draft');
      const active10 = t === '10' && mine.find(a => ['submitted', 'approved'].includes(a.status));
      const nDone = mine.filter(a => a.status !== 'draft').length, nDraft = mine.length - nDone;
      const ci = AVT.closedInfo(st, t), dc = ci ? `data-closed="${t}"` : '';
      const main = ci ? 'btn-closed' : (t === '06' ? 'btn-gold' : 'btn-primary');
      const btn = draft ? `<a class="btn btn-lg btn-block ${main}" href="#/form/edit/${draft.id}" ${dc}>${ci ? Icons.lock : Icons.edit}แก้ไขใบสมัคร แบบ ${AVT.code(t)} (${draft.returned ? 'ส่งกลับแก้ไข' : 'แบบร่าง'})</a>`
        : active10 ? `<a class="btn btn-lg btn-block" href="#/view/${active10.id}">${Icons.eye}ดูใบสมัคร แบบ ${AVT.code(t)} ของฉัน</a>`
        : `<a class="btn btn-lg btn-block ${main}" href="#/form/${t}/new" ${dc}>${ci ? Icons.lock + 'ปิดรับสมัคร แบบ ' + AVT.code(t) : Icons.plus + 'กรอกใบสมัคร แบบ ' + AVT.code(t)}</a>`;
      return `<div class="card ap-card t${t}">
        <div class="ap-head"><div class="ap-top"><span class="ap-code">แบบ ${AVT.code(t)}</span>${openPill(I.open)}</div><h3>${I.title}</h3><p>${I.desc}</p></div>
        <div class="ap-body">
          <div class="ap-sec">ข้อมูลที่ต้องกรอก</div>
          <ul class="ap-chk">${I.chk.map(([l, ok]) => `<li>${mark(ok)}<span>${l}</span></li>`).join('')}</ul>
          <div class="ap-count"><div><b>${nDone}</b><span>ยืนยันแล้ว</span></div><div><b>${nDraft}</b><span>แบบร่าง</span></div></div>
          <div class="ap-sec ap-sec-row"><span>ใบสมัครล่าสุดของฉัน</span>${mine.length > 1 ? `<a href="#/history">ดูทั้งหมด (${mine.length})</a>` : ''}</div>
          <div class="ap-list">${mine.slice(0, 1).map(a => `<div class="ap-row"><div class="grow"><div class="p-main">${esc(a.app_no ? 'เลขที่ ' + N(a.app_no) : 'แบบร่าง')}${t === '06' && a.club_name ? ` · <span class="text-muted">${esc(a.club_name)}</span>` : ''}</div>
              <div class="text-sm text-muted">${AVT.badge(a, true)} ${a.submitted_at ? 'ยืนยันเมื่อ ' + Fmt.datetime(a.submitted_at) : 'แก้ไขล่าสุด ' + Fmt.datetime(a.updated_at)}</div></div>
              <div class="ap-act">${act(a)}</div></div>`).join('') || `<div class="text-muted text-sm" style="padding:8px 2px">ยังไม่มีใบสมัครแบบนี้</div>`}</div>
          ${ci ? `<div class="closed-box">${Icons.lock}<div class="grow"><b>ปิดรับสมัครอยู่ขณะนี้</b><p>${esc(ci.reason)} · ยืนยันการสมัครไม่ได้จนกว่าจะเปิดรับอีกครั้ง</p></div></div>` : ''}
          ${btn}
        </div></div>`;
    };
    v.innerHTML = `<div class="grid grid-2 ap-grid">${card('10')}${card('06')}</div>
      <div class="card ap-steps-card"><div class="grow"><b>ขั้นตอนการสมัคร</b>
        <ol class="ap-steps"><li>กรอกข้อมูลให้ครบถ้วน (ระบบเติมข้อมูลจากโปรไฟล์ให้)</li><li>ลงลายมือชื่อ</li><li>บันทึก และตรวจสอบตัวอย่างเอกสาร</li><li>ยืนยันการสมัคร — ระบบออกเลขที่ใบสมัครและส่งให้นายทะเบียนพิจารณา ติดตามผลได้ที่ "ประวัติการสมัคร"</li></ol>
        ${st.deadline || st.contact_phone ? `<small>${[st.deadline ? 'รับสมัครถึง ' + Fmt.date(st.deadline, true) : '', st.contact_phone ? 'ติดต่อ ' + esc(st.contact_phone) : ''].filter(Boolean).join(' · ')}</small>` : ''}</div>
        ${me.profile_pct < 100 ? `<a class="btn btn-sm" href="#/profile">กรอกโปรไฟล์ (${me.profile_pct}%)</a>` : ''}</div>`;
    bindClosedLinks(v, st);
    v.querySelectorAll('[data-print]').forEach(b => b.addEventListener('click', async () => {
      setLoading(b, true, '');
      try { AVT.print((await P.get('/applications/' + b.dataset.print)).item); } catch (e) { toast(e.message, 'error'); } finally { setLoading(b, false); }
    }));
    v.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
      const a = items.find(x => x.id === +b.dataset.del);
      confirm('ต้องการลบแบบร่างนี้หรือไม่?', {
        title: 'ลบแบบร่าง', okText: 'ลบแบบร่าง', item: AVT.label(a), detail: 'ข้อมูลที่กรอกไว้ในแบบร่างนี้จะถูกลบถาวร',
        onConfirm: async () => { const r = await P.del('/applications/' + a.id); toast(r.message); curHash = ''; route(); },
      });
    }));
  }

  // =====================================================================
  // แบบฟอร์มใบสมัคร
  // =====================================================================
  const fld = (name, label, val, o = {}) => `<div class="field col-${o.col || 6}"><label for="f_${name}">${label}${o.req === false ? '' : ' <span class="req">*</span>'}</label>
    <input class="input" id="f_${name}" name="${name}" type="${o.type || 'text'}" value="${esc(val ?? '')}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.attrs || ''}>${o.hint ? `<span class="hint">${o.hint}</span>` : ''}</div>`;
  const sel = (name, label, list, val, o = {}) => {
    const l = list.slice();
    if (val && !l.some(x => String(typeof x === 'object' ? x.id : x) === String(val))) l.unshift(val);
    return `<div class="field col-${o.col || 6}"><label for="f_${name}">${label}${o.req === false ? '' : ' <span class="req">*</span>'}</label>
      <select class="select" id="f_${name}" name="${name}">${options(l, { selected: val, placeholder: '— เลือก —', ...(o.opts || {}) })}</select></div>`;
  };

  // วันเดือนปีเกิด: เลือก วัน / เดือนไทย / ปี พ.ศ. แล้วเก็บเป็น YYYY-MM-DD ในช่องซ่อน birth_date
  const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const pad2 = (n) => String(n).padStart(2, '0');
  function birthSel(val) {
    const nowBE = new Date().getFullYear() + 543, years = [];
    for (let y = nowBE - 10; y >= nowBE - 70; y--) years.push(y);
    const opt = (arr, ph, lab = (x) => x) => `<option value="">${ph}</option>` + arr.map(x => `<option value="${x}">${lab(x)}</option>`).join('');
    const days = Array.from({ length: 31 }, (_, i) => i + 1), months = Array.from({ length: 12 }, (_, i) => i + 1);
    return `<div class="field col-12"><label for="bd_d">วัน เดือน ปีเกิด (พ.ศ.) <span class="req">*</span></label>
      <input type="hidden" name="birth_date" value="${esc(val || '')}">
      <div class="bd-row">
        <select class="select" id="bd_d" data-bd="d" aria-label="วันที่">${opt(days, 'วันที่')}</select>
        <select class="select" data-bd="m" aria-label="เดือน">${opt(months, 'เดือน', (m) => TH_MONTHS[m - 1])}</select>
        <select class="select" data-bd="y" aria-label="ปี พ.ศ.">${opt(years, 'ปี พ.ศ.')}</select>
      </div></div>`;
  }
  function setBirth(f, val) {
    const [y, m, d] = String(val || '').split('-').map(Number);
    const s = (k) => f.querySelector(`[data-bd="${k}"]`);
    if (!s('d')) return;
    if (y && !s('y').querySelector(`option[value="${y + 543}"]`)) s('y').add(new Option(y + 543, y + 543));
    s('d').value = d || ''; s('m').value = m || ''; s('y').value = y ? y + 543 : '';
    f.birth_date.value = val || '';
  }
  function bindBirth(f) {
    const s = (k) => f.querySelector(`[data-bd="${k}"]`);
    if (!s('d')) return;
    setBirth(f, f.birth_date.value);
    const sync = () => {
      const d = +s('d').value, m = +s('m').value, y = +s('y').value - 543;
      let iso = '';
      if (d && m && s('y').value) { const dt = new Date(y, m - 1, d); if (dt.getMonth() === m - 1) iso = `${y}-${pad2(m)}-${pad2(d)}`; }
      f.birth_date.value = iso;
      s('d').classList.toggle('invalid', !!(d && m && s('y').value) && !iso);
    };
    f.querySelectorAll('[data-bd]').forEach(x => x.addEventListener('change', sync));
  }

  function personSections(d, meta, { major = 'name' } = {}) {
    const majors = meta.departments;
    return [
      { icon: 'user', title: 'ข้อมูลผู้สมัคร', html: `
        ${sel('prefix', 'คำนำหน้า', meta.prefixes, d.prefix, { col: 4 })}
        ${fld('first_name', 'ชื่อ', d.first_name, { col: 4 })}
        ${fld('last_name', 'นามสกุล', d.last_name, { col: 4 })}
        ${fld('student_code', 'รหัสประจำตัวนักเรียน นักศึกษา', d.student_code, { col: 6, attrs: 'inputmode="numeric" maxlength="13"' + (d.identity_locked ? ' readonly title="มีใบสมัครที่ยื่นแล้ว หากต้องแก้ไขรหัสนักศึกษา กรุณาติดต่อนายทะเบียน"' : '') })}
        ${fld('phone', 'โทรศัพท์', d.phone, { col: 6, attrs: 'inputmode="tel" maxlength="12"' })}` },
      { icon: 'book', title: 'ข้อมูลการศึกษา', html: `
        ${major === 'id'
          ? sel('department_id', 'สาขาวิชา', majors, d.department_id, { col: 6 })
          : sel('major_name', 'สาขาวิชา', majors.map(x => x.name), d.major_name, { col: 6 })}
        ${fld('field_name', 'สาขางาน', d.field_name, { col: 6 })}
        ${sel('level', 'ระดับชั้น', meta.levels, d.level, { col: 6 })}
        ${fld('college_name', 'วิทยาลัย', d.college_name, { col: 6 })}` },
      { icon: 'calendar', title: 'วันเดือนปีเกิด', html: birthSel(d.birth_date) },
      { icon: 'map', title: 'ที่อยู่ปัจจุบัน', sub: 'ที่อยู่ที่ติดต่อได้', html: `
        ${fld('house_no', 'บ้านเลขที่', d.house_no, { col: 4 })}
        ${fld('soi', 'ตรอก/ซอย', d.soi, { col: 4, req: false })}
        ${fld('road', 'ถนน/หมู่ที่', d.road, { col: 4, req: false })}
        ${sel('province', 'จังหวัด', meta.provinces, d.province, { col: 6 })}
        ${sel('district', 'เขต/อำเภอ', [], d.district, { col: 6 })}
        ${sel('sub_district', 'แขวง/ตำบล', [], d.sub_district, { col: 6 })}
        ${fld('postcode', 'รหัสไปรษณีย์', d.postcode, { col: 6, attrs: 'inputmode="numeric" maxlength="5"', hint: 'ขึ้นอัตโนมัติเมื่อเลือกแขวง/ตำบล หรือพิมพ์รหัสเพื่อค้นหาที่อยู่' })}` },
      { icon: 'users', title: 'บิดา มารดา', html: `
        ${fld('father_name', 'ชื่อ-นามสกุล บิดา', d.father_name, { col: 6 })}
        ${fld('mother_name', 'ชื่อ-นามสกุล มารดา', d.mother_name, { col: 6 })}` },
    ];
  }
  // โปรไฟล์: แสดงต่อกันในการ์ดเดียว คั่นด้วยหัวข้อ
  const personFields = (d, meta, o) => personSections(d, meta, o)
    .map((x, i) => `<div class="col-12 form-section ${i ? '' : 'mt-0'}">${x.title}</div>${x.html}`).join('');
  // ใบสมัคร: การ์ดแยกแต่ละส่วน พร้อมไอคอนหัวข้อ
  const secCard = (x) => `<div class="card fsec"><div class="fsec-head"><span class="fsec-ic">${Icons[x.icon]}</span><div><b>${x.title}</b>${x.sub ? `<small>${x.sub}</small>` : ''}</div></div>
    <div class="form-grid">${x.html}</div></div>`;

  // ที่อยู่: เลือก จังหวัด → เขต/อำเภอ → แขวง/ตำบล แล้วรหัสไปรษณีย์ขึ้นเอง
  // หรือพิมพ์รหัสไปรษณีย์ 5 หลักเพื่อเลือกที่อยู่ย้อนกลับ
  const addrCache = {};
  const addrList = (url) => addrCache[url] || (addrCache[url] = P.get(url).then(r => r.items).catch(() => { delete addrCache[url]; return null; }));
  const ADDR_ERR = '— โหลดรายการไม่สำเร็จ ลองรีเฟรชหน้า —';
  function bindAddress(f, after) {
    const pv = f.province, ds = f.district, sd = f.sub_district, pc = f.postcode;
    const fill = (el, items, val, label) => {
      const list = items.slice();
      if (val && !list.some(x => x.name === val)) list.unshift({ name: val });
      el.innerHTML = `<option value="">${label}</option>` + list.map(x =>
        `<option value="${esc(x.name)}" ${x.postal_code ? `data-pc="${x.postal_code}"` : ''} ${x.name === val ? 'selected' : ''}>${esc(x.name)}${x.postal_code ? ' · ' + x.postal_code : ''}</option>`).join('');
    };
    async function loadDistricts(val) {
      if (!pv.value) return fill(ds, [], '', '— เลือกจังหวัดก่อน —');
      fill(ds, [], val, 'กำลังโหลด...');
      const p = pv.value, items = await addrList('/address/districts?province=' + encodeURIComponent(p));
      if (pv.value === p) fill(ds, items || [], val, items ? '— เลือกเขต/อำเภอ —' : ADDR_ERR);
    }
    async function loadSubs(val) {
      if (!pv.value || !ds.value) return fill(sd, [], '', '— เลือกเขต/อำเภอก่อน —');
      fill(sd, [], val, 'กำลังโหลด...');
      const p = pv.value, d = ds.value;
      const items = await addrList(`/address/subdistricts?province=${encodeURIComponent(p)}&district=${encodeURIComponent(d)}`);
      if (pv.value === p && ds.value === d) fill(sd, items || [], val, items ? '— เลือกแขวง/ตำบล —' : ADDR_ERR);
    }
    pv.addEventListener('change', () => { loadDistricts(''); fill(sd, [], '', '— เลือกเขต/อำเภอก่อน —'); });
    ds.addEventListener('change', () => loadSubs(''));
    sd.addEventListener('change', () => {
      const code = sd.selectedOptions[0]?.dataset.pc;
      if (code && pc.value !== code) { pc.value = code; after && after(); }
    });
    pc.addEventListener('input', async () => {
      const v = pc.value.replace(/\D/g, '');
      if (v.length !== 5) return;
      let r;
      try { r = await P.get('/postal/' + v); } catch (e) { return; }
      if (!r.items.length || pc.value.replace(/\D/g, '') !== v) return;
      const apply = async (it) => {
        if (![...pv.options].some(o => o.value === it.province)) pv.add(new Option(it.province, it.province));
        pv.value = it.province;
        await loadDistricts(it.district);
        await loadSubs(it.sub_district);
        after && after();
      };
      if (r.items.length === 1) apply(r.items[0]);
      else UI.popMenu(pc, r.items.map(it => ({ label: `${it.sub_district} · ${it.district} · ${it.province}`, icon: Icons.map, onClick: () => apply(it) })));
    });
    loadDistricts(ds.value).then(() => loadSubs(sd.value));
  }

  function sigBox(id) {
    return `<div class="sig-pad" id="${id}Wrap"><canvas id="${id}" aria-label="พื้นที่ลงลายมือชื่อ"></canvas><span class="sig-ph">ลงลายมือชื่อที่นี่ (ใช้เมาส์ นิ้ว หรือปากกา)</span></div>
      <div class="sig-actions">
        <button type="button" class="btn btn-sm" data-sig="clear">${Icons.refresh}ล้าง</button>
        ${state.me.signature ? `<button type="button" class="btn btn-sm" data-sig="profile">${Icons.user}ใช้ลายเซ็นจากโปรไฟล์</button>` : ''}
        <label class="btn btn-sm file-btn">${Icons.upload}อัปโหลดรูปลายเซ็น<input type="file" accept="image/*" data-sig="file"></label>
      </div>`;
  }
  function bindSig(root, id, init, onChange) {
    const cv = root.querySelector('#' + id), wrap = root.querySelector('#' + id + 'Wrap');
    const mark = (v) => wrap.classList.toggle('has', !!v);
    mark(init);
    const pad = AVT.sigPad(cv, init, (v) => { mark(v); onChange(v); });
    root.querySelectorAll('[data-sig]').forEach(b => {
      if (b.dataset.sig === 'clear') b.addEventListener('click', () => pad.clear());
      if (b.dataset.sig === 'profile') b.addEventListener('click', () => pad.set(state.me.signature));
      if (b.dataset.sig === 'file') b.addEventListener('change', () => { AVT.readImg(b.files[0], 600, (src) => pad.set(src)); b.value = ''; });
    });
    return pad;
  }

  const DATA_KEYS = ['prefix', 'first_name', 'last_name', 'student_code', 'phone', 'birth_date', 'major_name', 'field_name', 'level',
    'college_name', 'house_no', 'soi', 'road', 'postcode', 'sub_district', 'district', 'province', 'father_name', 'mother_name'];

  const REQ_KEYS = ['prefix', 'first_name', 'last_name', 'student_code', 'phone', 'major_name', 'field_name', 'level', 'college_name',
    'birth_date', 'house_no', 'sub_district', 'district', 'province', 'postcode', 'father_name', 'mother_name'];
  const STEPS = ['กรอกข้อมูลครบถ้วน', 'ลงลายมือชื่อ', 'บันทึก / ตรวจสอบ', 'ยืนยันการสมัคร'];

  async function viewForm(type, id, forceNew) {
    let cur = null;
    // เมนู "แบบ อวท.xx": เปิดแบบร่างที่มีอยู่ หรือใบสมัคร อวท.10 ที่ยื่นแล้ว แทนการสร้างใหม่
    if (!id && !forceNew && ['10', '06'].includes(type)) {
      const mine = (await P.get('/applications')).items.filter(a => a.form_type === type);
      const draft = mine.find(a => a.status === 'draft');
      const done10 = type === '10' && mine.find(a => ['submitted', 'approved'].includes(a.status));
      const target = draft ? '#/form/edit/' + draft.id : done10 ? '#/view/' + done10.id : null;
      if (target) {
        history.replaceState(null, '', target); curHash = location.hash;
        if (!draft) { await viewApp(done10.id, 'form10'); return; }
        id = draft.id;
      }
    }
    if (id) {
      cur = (await P.get('/applications/' + id)).item;
      if (cur.status !== 'draft') { history.replaceState(null, '', '#/view/' + id); curHash = location.hash; return viewApp(id); }
      type = cur.form_type;
    }
    if (!['10', '06'].includes(type)) { go('#/apply'); return; }
    const meta = await getMeta(true);   // สถานะเปิด/ปิดรับสมัครล่าสุด
    const me = state.me;
    const v = page('form' + type, `แบบ ${AVT.code(type)}`,
      cur ? `${cur.returned ? 'ส่งกลับให้แก้ไข' : 'แบบร่าง'} · แก้ไขล่าสุด ${Fmt.datetime(cur.updated_at)}` : 'ข้อมูลจากโปรไฟล์ถูกเติมให้อัตโนมัติ ตรวจสอบและแก้ไขได้');
    let d;
    if (cur) d = { ...cur.data };
    else {
      d = {};
      DATA_KEYS.forEach(k => { d[k] = me[k] || ''; });
      if (type === '06') {
        d.avt_member_no = meta.avt_no || '';
        const c = meta.clubs.find(x => x.department_id && x.department_id === me.department_id);
        d.club_id = c ? c.id : '';
      }
    }
    let sig = cur ? (cur.signature || '') : (me.signature || '');
    let ci = AVT.closedInfo(meta.settings, type);
    const clubSec = { icon: 'flag', title: 'ชมรมวิชาชีพที่ต้องการสมัคร', html: `
      ${sel('club_id', 'ชมรมวิชาชีพ', meta.clubs, d.club_id, { col: 8 })}
      ${fld('avt_member_no', 'ทะเบียนสมาชิก อวท. เลขที่', d.avt_member_no, { col: 4, req: false, hint: meta.avt_no ? 'ดึงจากใบสมัคร อวท.๑๐ ที่อนุมัติแล้ว' : 'ถ้ายังไม่มี เว้นว่างได้' })}` };
    const sigSec = { icon: 'edit', title: 'ลายมือชื่อผู้สมัคร', sub: 'ลงลายมือชื่อด้วยเมาส์ นิ้ว หรือปากกา หรือใช้ลายเซ็นจากโปรไฟล์', html: `<div class="col-12" data-name="signature">${sigBox('sigCv')}</div>` };

    v.innerHTML = `
      ${cur && cur.return_note ? `<div class="banner orange">${Icons.alert}<div class="grow"><b>นายทะเบียนส่งกลับให้แก้ไข</b><p>${esc(cur.return_note)}</p>${cur.returned_at ? `<small>เมื่อ ${Fmt.datetime(cur.returned_at)}</small>` : ''}</div></div>` : ''}
      <div id="closedBox"></div>
      <div class="card form-top t${type}">
        <div class="ft-row">
          <div class="ft-title"><span class="ft-code">${AVT.code(type)}</span><div><b>${type === '06' ? 'ใบสมัครเข้าร่วมชมรมวิชาชีพ' : 'ใบสมัครสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย'}</b>
            <small>กรอกข้อมูลด้านซ้าย ตัวอย่างเอกสารด้านขวาจะอัปเดตทันที</small></div></div>
          <button type="button" class="btn" id="btnPull">${Icons.refresh}ดึงข้อมูลจากโปรไฟล์</button>
        </div>
        <ol class="stepper" id="stepper">${STEPS.map((l, i) => `<li><span class="n">${i + 1}</span><span class="l">${l}</span></li>`).join('')}</ol>
      </div>
      <div class="form-cols">
        <form id="appForm" class="form-stack" novalidate autocomplete="off">
          ${type === '06' ? secCard(clubSec) : ''}
          ${personSections(d, meta).map(secCard).join('')}
          ${secCard(sigSec)}
        </form>
        <div class="pv-col"><div class="card">
          <div class="card-head"><div class="card-title">ตัวอย่างเอกสาร <span class="text-muted text-sm" style="font-weight:400">(อัปเดตทันที)</span></div></div>
          <div class="pv-tools" style="margin:-6px 0 12px"><label class="check text-sm"><input type="checkbox" id="thaiNum" ${AVT.thai ? 'checked' : ''}> แสดงเลขไทย</label>
            <span style="flex:1"></span>
            <button type="button" class="btn btn-sm" id="btnPrint">${Icons.printer}พิมพ์ตัวอย่าง</button>
            <button type="button" class="btn btn-sm" id="btnFull">${Icons.layout}ขยายดูเต็มหน้า</button></div>
          <div class="pv-scroll" id="pvBox"></div>
        </div></div>
      </div>
      <div class="save-bar"><span class="msg" id="saveMsg">${cur ? 'บันทึกแบบร่างแล้ว' : 'ยังไม่ได้บันทึก'}</span>
        ${cur && !cur.app_no ? `<button type="button" class="btn btn-danger" id="btnDel">${Icons.trash}ลบแบบร่าง</button>` : ''}
        <button type="button" class="btn" id="btnSave">${Icons.download}บันทึกแบบร่าง</button>
        <button type="button" class="btn btn-primary" id="btnSubmit"></button>
      </div>`;

    const f = v.querySelector('#appForm'), msg = v.querySelector('#saveMsg'), pvBox = v.querySelector('#pvBox');
    const collect = () => {
      const o = {};
      DATA_KEYS.forEach(k => { o[k] = f[k].value.trim(); });
      if (type === '06') {
        o.club_id = f.club_id.value ? +f.club_id.value : null;
        const c = meta.clubs.find(x => x.id === o.club_id);
        o.club_name = c ? c.name : (cur && cur.data.club_id === o.club_id ? cur.data.club_name : '');
        o.avt_member_no = f.avt_member_no.value.trim();
      }
      return o;
    };
    const snapshot = () => ({ ...(cur || {}), form_type: type, app_no: cur ? cur.app_no : '', data: collect(), signature: sig, off: (cur && cur.off) || {} });
    const renderPv = () => { pvBox.innerHTML = AVT.preview(snapshot()); AVT.layout(pvBox); };
    const renderPvLater = debounce(renderPv, 220);

    // ขั้นตอน: ข้อมูลครบ → ลายมือชื่อ → บันทึกแล้ว (ไม่มีการแก้ไขค้าง) → ยืนยัน (ทำในหน้าต่างตรวจสอบ)
    const steps = [...v.querySelectorAll('#stepper li')];
    const updSteps = () => {
      const o = collect();
      const done = [REQ_KEYS.every(k => String(o[k] || '').trim()) && (type !== '06' || o.club_id), !!sig, !!cur && !dirty, false];
      const first = done.indexOf(false);
      steps.forEach((li, i) => { li.classList.toggle('done', done[i]); li.classList.toggle('current', i === first); });
    };
    const changed = () => { dirty = true; msg.textContent = 'มีการแก้ไขที่ยังไม่บันทึก'; msg.style.color = 'var(--warning)'; renderPvLater(); updSteps(); };
    f.addEventListener('input', changed);
    f.addEventListener('change', changed);
    bindAddress(f, changed);
    bindBirth(f);
    renderPv();
    const pad = bindSig(v, 'sigCv', sig, (val) => { sig = val; changed(); });
    updSteps();
    const btnSubmit = v.querySelector('#btnSubmit');
    const setClosed = (info) => {
      ci = info;
      v.querySelector('#closedBox').innerHTML = ci ? `<div class="closed-box">${Icons.lock}<div class="grow"><b>${ci.title} อยู่ขณะนี้</b>
        <p>${esc(ci.reason)} · กรอกและบันทึกแบบร่างได้ แต่ยืนยันการสมัครไม่ได้จนกว่าจะเปิดรับอีกครั้ง</p></div></div>` : '';
      btnSubmit.className = 'btn ' + (ci ? 'btn-closed' : 'btn-primary');
      btnSubmit.innerHTML = ci ? `${Icons.lock}ปิดรับสมัคร — ยืนยันไม่ได้` : `${Icons.checkCircle}ตรวจสอบและยืนยันการสมัคร`;
    };
    setClosed(ci);
    if (ci && !skipClosedOnce) closedModal(type, ci, { primary: 'กรอกแบบร่างต่อ', secondary: 'กลับหน้าการรับสมัคร', onSecondary: () => go('#/apply') });
    skipClosedOnce = false;
    v.querySelector('#thaiNum').addEventListener('change', (e) => { AVT.setThai(e.target.checked); renderPv(); });
    v.querySelector('#btnPrint').addEventListener('click', () => AVT.print(snapshot()));
    v.querySelector('#btnFull').addEventListener('click', () => {
      const m = modal({ title: 'ตัวอย่างเอกสาร ' + AVT.code(type), icon: 'eye', size: 'xl', body: '<div class="pv-scroll pv-full"></div>',
        footer: `<button type="button" class="btn btn-light" data-close>ปิด</button><button type="button" class="btn btn-primary" data-p>${Icons.printer}พิมพ์ตัวอย่าง</button>` });
      const box = m.el.querySelector('.pv-full');
      box.innerHTML = AVT.preview(snapshot());
      requestAnimationFrame(() => AVT.layout(box));
      m.el.querySelector('[data-p]').addEventListener('click', () => AVT.print(snapshot()));
    });
    v.querySelector('#btnPull').addEventListener('click', async () => {
      if (!(await confirm('ดึงข้อมูลจากโปรไฟล์มาใส่ในแบบฟอร์มหรือไม่?', {
        title: 'ดึงข้อมูลจากโปรไฟล์', okText: 'ดึงข้อมูล', variant: 'info', icon: 'refresh',
        detail: 'ข้อมูลในแบบฟอร์มจะถูกแทนที่ด้วยข้อมูลจากโปรไฟล์ ช่องที่โปรไฟล์ยังไม่มีข้อมูลจะคงค่าเดิมไว้',
      }))) return;
      let p;
      try { p = await refreshMe(); } catch (e) { toast(e.message, 'error'); return; }
      let n = 0;
      DATA_KEYS.forEach(k => {
        if (!p[k]) return;
        if (k === 'birth_date') setBirth(f, p[k]);
        else {
          const el = f[k];
          if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === String(p[k]))) el.add(new Option(p[k], p[k]));
          el.value = p[k];
        }
        n++;
      });
      if (p.signature) pad.set(p.signature);
      changed();
      toast(n ? `ดึงข้อมูลจากโปรไฟล์แล้ว ${n} รายการ` : 'โปรไฟล์ยังไม่มีข้อมูล', n ? 'success' : 'warning');
    });

    async function save(quiet) {
      const body = { form_type: type, data: { ...collect(), signature: sig } };
      f.querySelectorAll('.field-error').forEach(x => x.remove());
      f.querySelectorAll('.invalid').forEach(x => x.classList.remove('invalid'));
      const r = cur ? await P.put('/applications/' + cur.id, body) : await P.post('/applications', body);
      const isNew = !cur;
      cur = r.item; dirty = false;
      msg.style.color = ''; msg.textContent = `บันทึกแบบร่างแล้ว ${Fmt.datetime(cur.updated_at)}` + (Object.keys(r.missing || {}).length ? ` · ยังขาดข้อมูล ${Object.keys(r.missing).length} รายการ` : '');
      if (isNew) { history.replaceState(null, '', '#/form/edit/' + cur.id); curHash = location.hash; }
      updSteps();
      if (!quiet) toast(r.message);
      return r;
    }
    const fail = (err) => {
      const errs = (err.data && err.data.errors) || {};
      showFieldErrors(f, errs);
      if (errs.signature) { const w = v.querySelector('#sigCvWrap'); w.classList.add('invalid'); w.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      toast(err.message, 'error');
    };
    v.querySelector('#btnSave').addEventListener('click', async (e) => {
      const b = e.currentTarget; setLoading(b, true, 'กำลังบันทึก...');
      try { await save(); } catch (err) { fail(err); } finally { setLoading(b, false); }
    });
    const del = v.querySelector('#btnDel');
    if (del) del.addEventListener('click', () => confirm('ต้องการลบแบบร่างนี้หรือไม่?', {
      title: 'ลบแบบร่าง', okText: 'ลบแบบร่าง', item: AVT.label(cur), detail: 'ข้อมูลที่กรอกไว้ในแบบร่างนี้จะถูกลบถาวร',
      onConfirm: async () => { const r = await P.del('/applications/' + cur.id); dirty = false; toast(r.message); go('#/apply'); },
    }));
    btnSubmit.addEventListener('click', async (e) => {
      const b = e.currentTarget; setLoading(b, true, 'กำลังตรวจสอบ...');
      let r;
      try { r = await save(true); } catch (err) { fail(err); setLoading(b, false); return; }
      // ตรวจสถานะรับสมัครล่าสุด (เจ้าหน้าที่อาจปิด/เปิดระหว่างที่กรอกอยู่)
      try { ci = AVT.closedInfo((await getMeta(true)).settings, type); } catch (err) { /* ใช้สถานะเดิม */ }
      setLoading(b, false);
      setClosed(ci);
      if (ci) { closedModal(type, ci, { saved: true }); return; }
      const miss = { ...(r.missing || {}) };
      if (!sig) miss.signature = 'กรุณาลงลายมือชื่อ';
      if (Object.keys(miss).length) {
        showFieldErrors(f, miss);
        if (miss.signature) v.querySelector('#sigCvWrap').classList.add('invalid');
        toast(`ข้อมูลยังไม่ครบถ้วน ${Object.keys(miss).length} รายการ`, 'error');
        return;
      }
      steps[3].classList.add('current');
      reviewSubmit(cur);
    });
  }

  function reviewSubmit(a) {
    const m = modal({
      title: 'ตรวจสอบข้อมูลก่อนยืนยันการสมัคร', subtitle: AVT.code(a.form_type) + (a.form_type === '06' ? ' · ' + (a.data.club_name || '') : ''), icon: 'checkCircle', size: 'lg',
      body: `<div class="banner amber" style="margin-bottom:14px">${Icons.lock}<div class="grow"><b>เมื่อยืนยันแล้ว ข้อมูลจะถูกล็อกและแก้ไขไม่ได้</b><p>ระบบจะออกเลขที่ใบสมัครและส่งให้นายทะเบียนพิจารณา หากต้องแก้ไขต้องให้นายทะเบียนส่งกลับ</p></div></div>
        ${AVT.summary(a)}
        <label class="check option-box" style="margin-top:14px"><input type="checkbox" id="cfOk"><span><b>ข้าพเจ้าขอรับรองว่าข้อความข้างต้นเป็นความจริงทุกประการ</b><small>และยินยอมปฏิบัติตามระเบียบขององค์การนักวิชาชีพในอนาคตแห่งประเทศไทย</small></span></label>`,
      footer: `<button type="button" class="btn btn-light" data-close>กลับไปแก้ไข</button><button type="button" class="btn btn-primary" id="cfGo" disabled>${Icons.check}ยืนยันการสมัคร</button>`,
    });
    const ok = m.el.querySelector('#cfOk'), go2 = m.el.querySelector('#cfGo');
    ok.addEventListener('change', () => { go2.disabled = !ok.checked; });
    go2.addEventListener('click', async () => {
      setLoading(go2, true, 'กำลังยืนยัน...');
      try {
        const r = await P.post(`/applications/${a.id}/submit`);
        dirty = false; m.close(); toast(r.message);
        go('#/view/' + a.id);
      } catch (err) {
        if (err.status === 409 && /ปิดรับสมัคร/.test(err.message)) {
          m.close();
          const st = (await getMeta(true)).settings;
          closedModal(a.form_type, AVT.closedInfo(st, a.form_type) || { title: 'ปิดรับสมัคร แบบ ' + AVT.code(a.form_type), reason: err.message }, { saved: true });
          skipClosedOnce = true; curHash = ''; route();
          return;
        }
        m.setError(err.message); setLoading(go2, false);
      }
    });
  }

  // =====================================================================
  // ประวัติ / ดูใบสมัคร
  // =====================================================================
  async function viewHistory() {
    const v = page('history', 'ประวัติการสมัคร', 'ใบสมัครทั้งหมดของคุณและสถานะการพิจารณา');
    const r = await P.get('/applications');
    v.innerHTML = `<div class="card"><div class="card-head"><div class="card-title">ใบสมัครของฉัน<div class="card-sub">${r.items.length} รายการ</div></div>
      <a class="btn btn-primary" href="#/apply">${Icons.plus}สมัครเพิ่ม</a></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>แบบ</th><th>เลขที่ใบสมัคร</th><th>วันที่ยืนยัน</th><th>เลขทะเบียน</th><th>สถานะ</th><th class="col-act"></th></tr></thead>
      <tbody>${appRows(r.items)}</tbody></table></div></div>`;
  }

  function statusBanner(a) {
    const k = AVT.stKey(a);
    if (a.left) return `<div class="banner gray">${Icons.logout}<div class="grow"><b>ลาออก / พ้นสภาพสมาชิกแล้ว</b><p>${esc(a.leave_reason || '')}</p></div></div>`;
    if (k === 'approved') return `<div class="banner green">${Icons.checkCircle}<div class="grow"><b>อนุมัติและขึ้นทะเบียนแล้ว${a.reg_no ? ` · ทะเบียนเลขที่ ${esc(N(a.reg_no))}` : ''}</b><p>${[a.member_level ? 'สมาชิก' + esc(a.member_level) : (a.form_type === '06' ? esc(a.data.club_name || '') : ''), a.approved_at ? 'อนุมัติเมื่อ ' + Fmt.datetime(a.approved_at) : ''].filter(Boolean).join(' · ')}</p></div></div>`;
    if (k === 'rejected') return `<div class="banner red">${Icons.x}<div class="grow"><b>ไม่อนุมัติ</b><p>${esc(a.reject_reason || '-')}</p><small>สอบถามรายละเอียดเพิ่มเติมได้ที่นายทะเบียนองค์การ</small></div></div>`;
    if (k === 'submitted') return `<div class="banner blue">${Icons.calendar}<div class="grow"><b>ยืนยันการสมัครแล้ว · รอนายทะเบียนพิจารณา</b><p>ข้อมูลถูกล็อกแล้ว ระบบจะแจ้งเตือนเมื่อมีผลการพิจารณา</p>${a.submitted_at ? `<small>ยืนยันเมื่อ ${Fmt.datetime(a.submitted_at)}</small>` : ''}</div></div>`;
    if (k === 'returned') return `<div class="banner orange">${Icons.alert}<div class="grow"><b>ส่งกลับให้แก้ไข</b><p>${esc(a.return_note || '')}</p></div><a class="btn btn-sm btn-warning" href="#/form/edit/${a.id}">${Icons.edit}แก้ไขใบสมัคร</a></div>`;
    return `<div class="banner amber">${Icons.edit}<div class="grow"><b>แบบร่าง · ยังไม่ได้ยืนยันการสมัคร</b><p>แก้ไขและยืนยันการสมัครเพื่อส่งให้นายทะเบียนพิจารณา</p></div><a class="btn btn-sm btn-primary" href="#/form/edit/${a.id}">${Icons.edit}แก้ไข / ยืนยัน</a></div>`;
  }

  async function viewApp(id, key = 'history') {
    const v = page(key, 'รายละเอียดใบสมัคร', '');
    const a = (await P.get('/applications/' + id)).item;
    renderHeader(AVT.label(a), a.form_type === '06' ? (a.data.club_name || '') : 'ใบสมัครสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย');
    v.innerHTML = `${statusBanner(a)}
      <div class="view-grid">
        <div class="card"><div class="card-head"><div class="card-title">แบบฟอร์ม ${AVT.code(a.form_type)}</div>
          <div class="pv-tools"><label class="check text-sm"><input type="checkbox" id="thaiNum" ${AVT.thai ? 'checked' : ''}> เลขไทย</label>
            <button type="button" class="btn btn-sm btn-primary" id="btnPrint">${Icons.printer}พิมพ์ / บันทึก PDF</button></div></div>
          <div class="pv-scroll" id="pvBox"></div></div>
        <div style="display:flex;flex-direction:column;gap:20px">
          <div class="card"><div class="card-title" style="margin-bottom:12px">ข้อมูลใบสมัคร</div><div class="kv">
            <div><span>แบบฟอร์ม</span><span>${AVT.typeBadge(a.form_type)}</span></div>
            <div><span>เลขที่ใบสมัคร</span><span>${a.app_no ? esc(N(a.app_no)) : '-'}</span></div>
            <div><span>สถานะ</span><span>${AVT.badge(a, true)}</span></div>
            ${a.form_type === '06' ? `<div><span>ชมรม</span><span>${esc(a.data.club_name || '-')}</span></div>` : ''}
            <div><span>วันที่ยืนยัน</span><span>${a.submitted_at ? Fmt.datetime(a.submitted_at) : '-'}</span></div>
            ${a.reg_no ? `<div><span>เลขทะเบียน</span><span>${esc(N(a.reg_no))}</span></div>` : ''}
          </div>
          ${a.status === 'draft' ? `<div class="flex" style="gap:8px;margin-top:14px"><a class="btn btn-primary btn-sm" href="#/form/edit/${a.id}">${Icons.edit}แก้ไข</a></div>` : ''}</div>
          <div class="card"><div class="card-title" style="margin-bottom:12px">ความเคลื่อนไหว</div>
            <ol class="timeline">${a.logs.slice().reverse().map(l => `<li><div class="t">${esc(l.t)}</div><div class="d">${Fmt.datetime(l.at)}${l.by ? ' · ' + esc(l.by) : ''}</div></li>`).join('') || '<li><div class="d">ยังไม่มีข้อมูล</div></li>'}</ol></div>
        </div>
      </div>`;
    const pv = v.querySelector('#pvBox');
    const render = () => { pv.innerHTML = AVT.preview(a); AVT.layout(pv); };
    render();
    v.querySelector('#thaiNum').addEventListener('change', (e) => { AVT.setThai(e.target.checked); render(); });
    v.querySelector('#btnPrint').addEventListener('click', () => AVT.print(a));
  }

  // =====================================================================
  // โปรไฟล์
  // =====================================================================
  async function viewProfile() {
    const v = page('profile', 'โปรไฟล์ของฉัน', 'ข้อมูลนี้จะถูกเติมลงใบสมัครอัตโนมัติ');
    const [meta] = await Promise.all([getMeta(), refreshMe()]);
    const s = state.me;
    let sig = s.signature || '';
    v.innerHTML = `<div class="view-grid pf-grid">
      <div style="display:flex;flex-direction:column;gap:20px">
        <div class="card" style="text-align:center">
          <div class="av-big" id="avBig">${s.avatar ? `<img src="${esc(s.avatar)}" alt="">` : esc((s.first_name || '?').charAt(0))}</div>
          <h3 style="margin:12px 0 2px">${esc(s.full_name)}</h3>
          <div class="text-muted text-sm">@${esc(s.username)} · ${esc(s.student_code || '')}</div>
          <div class="flex" style="gap:8px;justify-content:center;margin-top:12px">
            <label class="btn btn-sm file-btn">${Icons.camera}เปลี่ยนรูป<input type="file" accept="image/*" id="avFile"></label>
            ${s.avatar ? `<button type="button" class="btn btn-sm" id="avDel">${Icons.trash}ลบรูป</button>` : ''}
          </div>
          <div style="margin-top:18px;text-align:left"><small class="flex between text-sm"><span>ความครบถ้วนของโปรไฟล์</span><b>${s.profile_pct}%</b></small><div class="pf-bar" style="margin-top:6px"><i style="width:${s.profile_pct}%"></i></div></div>
          <button type="button" class="btn btn-block" style="margin-top:16px" id="btnPw">${Icons.key}เปลี่ยนรหัสผ่าน</button>
        </div>
        <div class="card"><div class="card-title" style="margin-bottom:4px">ลายมือชื่อประจำตัว</div><p class="hint" style="margin:0 0 10px">ใช้ลงในใบสมัครได้ทันทีโดยไม่ต้องเซ็นใหม่</p>
          ${sigBox('pfSig')}
          <button type="button" class="btn btn-primary btn-block" id="btnSig" style="margin-top:10px">${Icons.check}บันทึกลายมือชื่อ</button></div>
      </div>
      <div class="card"><form id="pfForm" class="form-grid" novalidate autocomplete="off">
        ${personFields({ ...s }, meta, { major: 'id' })}
        <div class="col-12 form-section">บัญชีผู้ใช้</div>
        ${fld('email', 'อีเมล', s.email, { col: 6, type: 'email', req: false })}
        ${s.has_national_id
          ? `<div class="field col-6"><span class="label">เลขประจำตัวประชาชน</span><div class="input" style="background:var(--hover)">${Icons.check.replace('<svg', '<svg style="width:16px;vertical-align:-3px;color:var(--success)"')} บันทึกแล้ว (เก็บแบบเข้ารหัส)</div><span class="hint">หากต้องแก้ไข กรุณาติดต่อนายทะเบียน</span></div>`
          : `<div class="field col-6"><label for="f_national_id">เลขประจำตัวประชาชน <span class="req">*</span></label><input class="input" id="f_national_id" name="national_id" inputmode="numeric" maxlength="17" autocomplete="off" placeholder="x-xxxx-xxxxx-xx-x"><span class="hint">ใช้ยืนยันตัวตนเมื่อลืมรหัสผ่าน · บันทึกได้ครั้งเดียว ตรวจให้ถูกต้องก่อนบันทึก</span></div>`}
        <div class="col-12 save-bar" style="margin:6px 0 0"><span class="msg">ข้อมูลที่บันทึกจะใช้กับใบสมัครที่สร้างใหม่ (แบบร่างเดิมไม่เปลี่ยน)</span>
          <button type="submit" class="btn btn-primary">${Icons.check}บันทึกโปรไฟล์</button></div>
      </form></div>
    </div>`;
    const f = v.querySelector('#pfForm');
    if (f.national_id) UI.bindThaiId(f.national_id);
    bindAddress(f);
    bindBirth(f);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = f.querySelector('[type=submit]');
      const body = Object.fromEntries(new FormData(f));
      body.department_id = body.department_id ? +body.department_id : null;
      if (body.national_id !== undefined) {
        body.national_id = body.national_id.replace(/\D/g, '');
        const nErr = body.national_id ? UI.nationalIdProblem(body.national_id) : null;
        if (nErr) { showFieldErrors(f, { national_id: nErr }); return toast(nErr, 'error'); }
        if (!body.national_id) delete body.national_id;
      }
      setLoading(b, true, 'กำลังบันทึก...');
      try {
        const r = await P.put('/profile', body);
        state.me = r.student; toast(r.message); curHash = ''; route();
      } catch (err) { showFieldErrors(f, (err.data && err.data.errors) || {}); toast(err.message, 'error'); setLoading(b, false); }
    });
    bindSig(v, 'pfSig', sig, (val) => { sig = val; });
    v.querySelector('#btnSig').addEventListener('click', async (e) => {
      const b = e.currentTarget; setLoading(b, true, 'กำลังบันทึก...');
      try { const r = await P.put('/profile', { signature: sig }); state.me = r.student; toast(sig ? 'บันทึกลายมือชื่อเรียบร้อย' : 'ลบลายมือชื่อแล้ว'); }
      catch (err) { toast(err.message, 'error'); } finally { setLoading(b, false); }
    });
    v.querySelector('#btnPw').addEventListener('click', changePassword);
    const setAv = async (src) => {
      try { const r = await P.put('/avatar', { avatar: src }); state.me = r.student; toast(src ? 'เปลี่ยนรูปโปรไฟล์แล้ว' : 'ลบรูปโปรไฟล์แล้ว'); curHash = ''; route(); }
      catch (err) { toast(err.message, 'error'); }
    };
    v.querySelector('#avFile').addEventListener('change', (e) => AVT.readImg(e.target.files[0], 320, setAv, 'image/jpeg'));
    const avDel = v.querySelector('#avDel');
    if (avDel) avDel.addEventListener('click', () => setAv(''));
  }

  // =====================================================================
  // เริ่มต้น
  // =====================================================================
  // แท็บอื่นของบัญชีเดียวกันออกจากระบบ → แท็บนี้ออกด้วย (บัญชีอื่นในแท็บอื่นไม่กระทบ)
  tokens.watch((v) => { if (!v) { dirty = false; renderAuth('other'); } });

  if (P.token) boot(); else renderAuth();
})();
