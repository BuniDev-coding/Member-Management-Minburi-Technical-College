/* ทะเบียนสมาชิก — รายชื่อจากใบสมัครที่อนุมัติแล้ว แยก อวท.10 (สมาชิกองค์การ) / อวท.06 (สมาชิกชมรม) */
(function () {
  const { esc, Fmt, toast, setLoading, options, debounce, emptyHtml, loadingHtml } = UI;
  Layout.init({ active: 'members', title: 'ทะเบียนสมาชิก', subtitle: 'สมาชิกที่ได้รับอนุมัติจากใบสมัคร อวท.๑๐ และ อวท.๐๖' });
  if (!Auth.require('applications')) return;

  const qs0 = new URLSearchParams(location.search);
  const st = { type: qs0.get('type') === '06' ? '06' : '10', q: '', major: '', club: '', left: '', page: 1, per_page: 25 };
  let rows = [];
  const root = document.getElementById('regCard');
  root.innerHTML = `
    <div class="card-head">
      <div class="tabs" id="tTabs"></div>
      <div class="toolbar">
        <button class="btn" id="btnPrint" aria-haspopup="true">${Icons.printer}พิมพ์แบบฟอร์ม</button>
        <button class="btn" id="btnCsv">${Icons.excel}ส่งออก Excel</button>
      </div>
    </div>
    <div class="toolbar" style="margin-bottom:14px">
      <div class="search-inline">${Icons.search}<input class="input" id="fQ" type="search" placeholder="ชื่อ รหัสนักศึกษา เลขทะเบียน..."></div>
      <select class="select" id="fMajor" style="width:auto"></select>
      <select class="select" id="fClub" style="width:auto"></select>
      <select class="select" id="fLeft" style="width:auto">${options([{ id: '0', name: 'สถานะปกติ' }, { id: '1', name: 'พ้นสภาพ' }], { placeholder: 'ทุกสถานะ' })}</select>
    </div>
    <div class="table-wrap"><table class="table"><thead id="thead"></thead><tbody id="body"><tr><td>${loadingHtml()}</td></tr></tbody></table></div>
    <div class="table-foot"><span id="pgInfo"></span><div class="pager" id="pager"></div></div>`;
  const $ = (s) => root.querySelector(s);

  $('#fQ').addEventListener('input', debounce((e) => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300));
  [['#fMajor', 'major'], ['#fClub', 'club'], ['#fLeft', 'left']].forEach(([s, k]) => $(s).addEventListener('change', (e) => { st[k] = e.target.value; st.page = 1; load(); }));
  const params = () => ({ status: 'approved', type: st.type, q: st.q, major: st.major, club: st.type === '06' ? st.club : '', left: st.left });
  $('#btnCsv').addEventListener('click', async (e) => {
    const b = e.currentTarget; setLoading(b, true);
    try { await API.download('/api/applications/export', params(), `members_${st.type}.csv`); } catch (err) { toast(err.message, 'error'); } finally { setLoading(b, false); }
  });
  let total = 0;
  async function printPage(b) {
    if (!rows.length) return toast('ไม่มีรายการให้พิมพ์', 'warning');
    setLoading(b, true, 'กำลังเตรียม...');
    try {
      const list = await Promise.all(rows.map(a => API.get('/api/applications/' + a.id).then(r => r.item)));
      AVT.print(list, `ทะเบียนสมาชิก_${AVT.code(st.type)}`);
    } catch (err) { toast(err.message, 'error'); } finally { setLoading(b, false); }
  }
  $('#btnPrint').addEventListener('click', (e) => {
    const b = e.currentTarget;
    UI.popMenu(b, [
      { label: `พิมพ์ทั้งหมดตามตัวกรอง (${Fmt.number(total)} ฉบับ)`, icon: Icons.printer, onClick: () => AVT.printFiltered(params(), { total, btn: b, title: `ทะเบียนสมาชิก_${AVT.code(st.type)}_ทั้งหมด` }) },
      { label: `พิมพ์เฉพาะหน้านี้ (${Fmt.number(rows.length)} ฉบับ)`, icon: Icons.file || Icons.printer, onClick: () => printPage(b) },
    ]);
  });

  async function tabs() {
    const [a, b] = await Promise.all(['10', '06'].map(t => API.get('/api/applications', { status: 'approved', type: t, per_page: 1 })));
    const n = { '10': a.total, '06': b.total };
    $('#tTabs').innerHTML = [['10', 'สมาชิก อวท. (อวท.๑๐)'], ['06', 'สมาชิกชมรมวิชาชีพ (อวท.๐๖)']].map(([t, l]) =>
      `<button type="button" class="tab ${st.type === t ? 'active' : ''}" data-t="${t}">${l} <span class="badge gray" style="margin-left:4px">${Fmt.number(n[t])}</span></button>`).join('');
    $('#tTabs').querySelectorAll('[data-t]').forEach(x => x.addEventListener('click', () => {
      st.type = x.dataset.t; st.page = 1; st.club = '';
      history.replaceState(history.state, '', 'members.html?type=' + st.type);
      tabs(); load();
    }));
  }

  async function load() {
    const is06 = st.type === '06';
    $('#fClub').hidden = !is06;
    $('#thead').innerHTML = `<tr><th>ทะเบียนเลขที่</th><th>ชื่อ-นามสกุล</th><th>สาขาวิชา / ระดับชั้น</th><th>${is06 ? 'ชมรมวิชาชีพ' : 'ระดับสมาชิก'}</th><th>วันที่อนุมัติ</th><th>สถานะ</th><th class="col-act"></th></tr>`;
    try {
      const r = await API.get('/api/applications', { ...params(), page: st.page, per_page: st.per_page });
      rows = r.items; total = r.total;
      $('#fMajor').innerHTML = options(r.majors, { placeholder: 'ทุกสาขาวิชา', selected: st.major });
      $('#fClub').innerHTML = options(r.clubs, { placeholder: 'ทุกชมรม', selected: st.club });
      $('#body').innerHTML = rows.map(a => `<tr>
        <td class="num"><b>${esc(a.reg_no || '-')}</b></td>
        <td><div class="p-main">${esc(a.full_name)}</div><div class="p-sub text-sm text-muted">${esc(a.student_code || '')}</div></td>
        <td class="text-sm">${esc(a.major_name || '-')}<div class="text-muted">${esc(a.level || '')}</div></td>
        <td class="text-sm">${is06 ? esc(a.club_name || '-') : esc(a.member_level ? 'สมาชิก' + a.member_level : '-')}</td>
        <td class="text-sm">${a.approved_at ? Fmt.date(a.approved_at) : '-'}</td>
        <td>${a.left ? `<span class="status inactive" title="${esc(a.leave_reason || '')}">พ้นสภาพ</span>` : '<span class="status active">ปกติ</span>'}</td>
        <td class="col-act"><a class="btn btn-sm" href="application-view.html?id=${a.id}">${Icons.eye}ดู</a></td></tr>`).join('')
        || `<tr><td colspan="7">${emptyHtml('ยังไม่มีสมาชิก', 'สมาชิกจะถูกเพิ่มอัตโนมัติเมื่ออนุมัติใบสมัครที่เมนู "ใบสมัคร / พิจารณา"')}</td></tr>`;
      pager(r);
    } catch (e) { $('#body').innerHTML = `<tr><td colspan="7">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</td></tr>`; }
  }

  function pager(r) {
    const page = r.page, pages = r.pages || 1;
    const from = r.total ? (page - 1) * r.per_page + 1 : 0, to = Math.min(page * r.per_page, r.total);
    $('#pgInfo').textContent = `แสดง ${from}-${to} จาก ${Fmt.number(r.total)} คน`;
    $('#pager').innerHTML = `<button data-p="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹</button><button class="active">${page} / ${pages}</button><button data-p="${page + 1}" ${page >= pages ? 'disabled' : ''}>›</button>`;
    $('#pager').querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => { st.page = +b.dataset.p; load(); }));
  }

  tabs(); load();
})();
