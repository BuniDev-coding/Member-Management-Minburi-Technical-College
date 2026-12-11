/* หน้ารายการใบสมัครออนไลน์ (อวท.10 / อวท.06) */
(function () {
  const { esc, Fmt, toast, confirm, setLoading, options, debounce, emptyHtml, loadingHtml } = UI;
  Layout.init({ active: 'applications', title: 'ใบสมัคร / พิจารณา', subtitle: 'พิจารณาใบสมัคร อวท.๑๐ / อวท.๐๖ ที่นักเรียนยื่นผ่านหน้าบ้าน', search: false });
  if (!Auth.require('applications')) return;

  const qs0 = new URLSearchParams(location.search);
  const st = { status: qs0.get('status') || (qs0.get('q') ? '' : 'submitted'), type: qs0.get('type') || '', major: '', club: '', q: qs0.get('q') || '', page: 1, per_page: 25 };
  const selected = new Set();
  let rows = [];
  const TABS = [['submitted', 'รอพิจารณา'], ['returned', 'ส่งกลับแก้ไข'], ['approved', 'อนุมัติแล้ว'], ['rejected', 'ไม่อนุมัติ'], ['draft', 'แบบร่าง'], ['', 'ทั้งหมด']];

  const root = document.getElementById('appsCard');
  root.innerHTML = `
    <div class="card-head">
      <div class="tabs" id="stTabs"></div>
      <div class="toolbar">
        <a class="btn" href="student.html" target="_blank" rel="noopener">${Icons.eye}เปิดหน้าบ้าน</a>
        <button class="btn" id="btnPrintAll">${Icons.printer}พิมพ์ทั้งหมด</button>
        <button class="btn" id="btnCsv">${Icons.excel}ส่งออก Excel</button>
      </div>
    </div>
    <div class="toolbar" style="margin-bottom:14px">
      <div class="search-inline">${Icons.search}<input class="input" id="fQ" type="search" placeholder="ชื่อ รหัสนักศึกษา เลขที่ใบสมัคร..."></div>
      <select class="select" id="fType" style="width:auto">${options([{ id: '10', name: 'อวท.๑๐ ใบสมัครสมาชิก' }, { id: '06', name: 'อวท.๐๖ ใบสมัครชมรม' }], { placeholder: 'ทุกแบบฟอร์ม', selected: st.type })}</select>
      <select class="select" id="fMajor" style="width:auto"><option value="">ทุกสาขาวิชา</option></select>
      <select class="select" id="fClub" style="width:auto"><option value="">ทุกชมรม</option></select>
    </div>
    <div class="bulk-bar" id="bulk" hidden></div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th style="width:36px"><input type="checkbox" id="chkAll" aria-label="เลือกทั้งหมด"></th><th>แบบ / เลขที่</th><th>ผู้สมัคร</th><th>สาขาวิชา / ระดับชั้น</th><th>ยืนยันเมื่อ</th><th>สถานะ</th><th class="col-act"></th></tr></thead>
      <tbody id="appBody"><tr><td colspan="7">${loadingHtml()}</td></tr></tbody>
    </table></div>
    <div class="table-foot"><span id="pgInfo"></span><div class="pager" id="pager"></div></div>`;

  const $ = (s) => root.querySelector(s);
  $('#fQ').value = st.q;
  $('#fQ').addEventListener('input', debounce((e) => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300));
  [['#fType', 'type'], ['#fMajor', 'major'], ['#fClub', 'club']].forEach(([s, k]) => $(s).addEventListener('change', (e) => { st[k] = e.target.value; st.page = 1; load(); }));
  let total = 0;
  $('#btnPrintAll').addEventListener('click', (e) => AVT.printFiltered(params(), { total, btn: e.currentTarget, title: `ใบสมัคร_ทั้งหมด_${total}_ฉบับ` }));
  $('#btnCsv').addEventListener('click', async (e) => {
    const b = e.currentTarget; setLoading(b, true);
    try { await API.download('/api/applications/export', params(), 'applications.csv'); } catch (err) { toast(err.message, 'error'); } finally { setLoading(b, false); }
  });
  $('#chkAll').addEventListener('change', (e) => {
    rows.forEach(a => { if (e.target.checked) selected.add(a.id); else selected.delete(a.id); });
    render();
  });

  const params = () => ({ status: st.status, type: st.type, major: st.major, club: st.club, q: st.q });

  async function load() {
    try {
      const r = await API.get('/api/applications', { ...params(), page: st.page, per_page: st.per_page });
      rows = r.items; total = r.total;
      $('#stTabs').innerHTML = TABS.map(([k, l]) => {
        const n = r.counts[k || 'all'] || 0;
        return `<button type="button" class="tab ${st.status === k ? 'active' : ''}" data-st="${k}">${l}${n ? ` <span class="badge ${k === 'submitted' ? 'orange' : 'gray'}" style="margin-left:4px">${Fmt.number(n)}</span>` : ''}</button>`;
      }).join('');
      $('#stTabs').querySelectorAll('[data-st]').forEach(b => b.addEventListener('click', () => { st.status = b.dataset.st; st.page = 1; selected.clear(); load(); }));
      fillSel('#fMajor', r.majors, st.major, 'ทุกสาขาวิชา');
      fillSel('#fClub', r.clubs, st.club, 'ทุกชมรม');
      render();
      renderPager(r);
    } catch (e) { $('#appBody').innerHTML = `<tr><td colspan="7">${emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message)}</td></tr>`; }
  }
  function fillSel(sel, list, val, ph) { $(sel).innerHTML = options(list, { placeholder: ph, selected: val }); }

  function render() {
    $('#appBody').innerHTML = rows.map(a => `<tr data-id="${a.id}" style="cursor:pointer">
      <td onclick="event.stopPropagation()"><input type="checkbox" data-chk="${a.id}" ${selected.has(a.id) ? 'checked' : ''} aria-label="เลือก"></td>
      <td>${AVT.typeBadge(a.form_type)}<div class="text-sm" style="margin-top:4px">${a.app_no ? 'เลขที่ ' + esc(a.app_no) : '<span class="text-muted">แบบร่าง</span>'}</div></td>
      <td><div class="p-main">${esc(a.full_name)}</div><div class="p-sub text-sm text-muted">${esc(a.student_code || '')}${a.username ? ' · @' + esc(a.username) : ''}</div></td>
      <td class="text-sm">${esc(a.major_name || '-')}<div class="text-muted">${esc(a.level || '')}${a.form_type === '06' && a.club_name ? ' · ' + esc(a.club_name) : ''}</div></td>
      <td class="text-sm">${a.submitted_at ? Fmt.datetime(a.submitted_at) : '-'}</td>
      <td>${AVT.badge(a)}${a.reg_no ? `<div class="text-sm text-muted" style="margin-top:4px">ทะเบียน ${esc(a.reg_no)}</div>` : ''}${a.left ? '<div><span class="badge gray">พ้นสภาพ</span></div>' : ''}</td>
      <td class="col-act"><a class="btn btn-sm ${a.status === 'submitted' ? 'btn-primary' : ''}" href="application-view.html?id=${a.id}">${a.status === 'submitted' ? 'พิจารณา' : 'ดู'}</a></td>
    </tr>`).join('') || `<tr><td colspan="7">${emptyHtml('ไม่พบใบสมัคร', st.status === 'submitted' ? 'ไม่มีใบสมัครที่รอพิจารณา' : 'ลองเปลี่ยนตัวกรอง')}</td></tr>`;
    $('#appBody').querySelectorAll('tr[data-id]').forEach(tr => tr.addEventListener('click', (e) => {
      if (e.target.closest('a,button,input')) return;
      Nav.go('application-view.html?id=' + tr.dataset.id);
    }));
    $('#appBody').querySelectorAll('[data-chk]').forEach(c => c.addEventListener('change', () => {
      c.checked ? selected.add(+c.dataset.chk) : selected.delete(+c.dataset.chk); renderBulk();
    }));
    $('#chkAll').checked = rows.length > 0 && rows.every(a => selected.has(a.id));
    renderBulk();
  }

  function renderBulk() {
    const bar = $('#bulk'), n = selected.size;
    bar.hidden = !n;
    if (!n) return;
    const sub = rows.filter(a => selected.has(a.id) && a.status === 'submitted').length;
    bar.innerHTML = `<span>เลือกแล้ว ${n} รายการ</span><span style="flex:1"></span>
      ${sub ? `<button class="btn btn-sm btn-success" data-b="approve">${Icons.checkCircle}อนุมัติ ${sub} รายการ</button>` : ''}
      <button class="btn btn-sm" data-b="print">${Icons.printer}พิมพ์แบบฟอร์ม</button>
      <button class="btn btn-sm btn-light" data-b="clear">ยกเลิกเลือก</button>`;
    bar.querySelector('[data-b=clear]').addEventListener('click', () => { selected.clear(); render(); });
    bar.querySelector('[data-b=print]').addEventListener('click', async (e) => {
      const b = e.currentTarget; setLoading(b, true, 'กำลังเตรียม...');
      try {
        const list = await Promise.all([...selected].map(id => API.get('/api/applications/' + id).then(r => r.item)));
        AVT.print(list, `ใบสมัคร_${list.length}_รายการ`);
      } catch (err) { toast(err.message, 'error'); } finally { setLoading(b, false); }
    });
    const ap = bar.querySelector('[data-b=approve]');
    if (ap) ap.addEventListener('click', async () => {
      try { await Auth.refresh(); } catch { /* ใช้ข้อมูลเดิม */ }
      if (!(Auth.user || {}).has_signature) {   // ผู้อนุมัติต้องมีลายมือชื่อก่อน
        const m = UI.modal({ title: 'ยังอนุมัติไม่ได้', subtitle: 'ต้องมีลายมือชื่อครบก่อนจึงจะอนุมัติได้', icon: 'alert', size: 'sm',
          body: `<div class="miss-list"><div class="miss-item">${Icons.x}<span><b>ลายมือชื่อของคุณ (ผู้อนุมัติ)</b><small>ใช้ลงนามในช่องนายทะเบียนของแบบฟอร์ม</small></span></div></div>`,
          footer: `<button type="button" class="btn btn-light" data-close>ปิด</button><button type="button" class="btn btn-primary" data-mysign>${Icons.edit}ตั้งลายมือชื่อของฉัน</button>` });
        m.el.querySelector('[data-mysign]').addEventListener('click', () => { m.close(); window.signatureDialog(); });
        return;
      }
      confirm(`อนุมัติใบสมัครที่เลือก ${sub} รายการหรือไม่?`, {
      title: 'อนุมัติหลายรายการ', okText: 'อนุมัติทั้งหมด', variant: 'info',
      detail: 'ระบบจะใช้เลขทะเบียนที่เสนออัตโนมัติ ระดับสถานศึกษา วันที่วันนี้ ลงนามด้วยชื่อและลายมือชื่อของคุณ และเพิ่มเข้าทะเบียนสมาชิก (อวท.๑๐) พร้อมแจ้งเตือนผู้สมัคร · อวท.๐๖ ของชมรมที่ยังไม่มีลายมือชื่อประธาน/ครูที่ปรึกษาจะถูกข้าม',
      onConfirm: async () => {
        const ids = rows.filter(a => selected.has(a.id) && a.status === 'submitted').map(a => a.id);
        const r = await API.post('/api/applications/bulk-approve', { ids });
        toast(r.message, r.skipped && r.skipped.length ? 'warning' : 'success');
        selected.clear(); load();
      },
    });
    });
  }

  function renderPager(r) {
    const page = r.page, pages = r.pages || 1;
    const from = r.total ? (page - 1) * r.per_page + 1 : 0, to = Math.min(page * r.per_page, r.total);
    $('#pgInfo').textContent = `แสดง ${from}-${to} จาก ${Fmt.number(r.total)} รายการ`;
    const nums = [];
    for (let i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
      else if (nums[nums.length - 1] !== '…') nums.push('…');
    }
    $('#pager').innerHTML = `<button data-p="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="ก่อนหน้า">‹</button>` +
      nums.map(n => n === '…' ? '<button disabled>…</button>' : `<button data-p="${n}" class="${n === page ? 'active' : ''}">${n}</button>`).join('') +
      `<button data-p="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="ถัดไป">›</button>`;
    $('#pager').querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => { st.page = +b.dataset.p; load(); }));
  }

  load();
})();
