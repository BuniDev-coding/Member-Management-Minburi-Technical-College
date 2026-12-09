/* รายงานสรุป — สรุปใบสมัคร อวท.10 / อวท.06 ตามสาขาวิชา ระดับชั้น และชมรม */
(function () {
  const { esc, Fmt, toast, setLoading, emptyHtml, loadingHtml } = UI;
  Layout.init({ active: 'reports', title: 'รายงานสรุป', subtitle: 'สรุปผลการรับสมัครสมาชิก อวท.๑๐ และ อวท.๐๖' });
  if (!Auth.canAny('applications', 'reports') && !Auth.require('reports')) return;

  const $ = (id) => document.getElementById(id);
  $('btnPrint').innerHTML = Icons.printer + 'พิมพ์รายงาน';
  $('btnCsv10').innerHTML = Icons.excel + 'สมาชิก อวท.๑๐ (Excel)';
  $('btnCsv06').innerHTML = Icons.excel + 'สมาชิก อวท.๐๖ (Excel)';
  // ฉบับพิมพ์: ใส่ขอบกระดาษ A4 + เลขหน้าเฉพาะตอนพิมพ์หน้านี้ (ทั้งกดปุ่มและ Ctrl+P)
  document.body.classList.add('page-report');
  const PAGE_CSS = `@page { size: A4 portrait; margin: 14mm 14mm 16mm;
    @bottom-left { content: "รายงานสรุปการรับสมัครสมาชิก อวท."; font-family: Sarabun, sans-serif; font-size: 8.5pt; color: #777; }
    @bottom-right { content: "หน้า " counter(page) " / " counter(pages); font-family: Sarabun, sans-serif; font-size: 8.5pt; color: #777; } }`;
  let pageStyle = null, oldTitle = '';
  function beforePrint() {
    const u = Auth.user || {};
    $('rpPrinted').textContent = `พิมพ์เมื่อ ${Fmt.datetime(new Date())}${u.full_name ? ' · โดย ' + u.full_name : ''}`;
    if (!pageStyle) { pageStyle = document.createElement('style'); pageStyle.textContent = PAGE_CSS; document.head.appendChild(pageStyle); }
    oldTitle = document.title;
    document.title = `รายงานสรุปการรับสมัคร_${new Date().toISOString().slice(0, 10)}`;
  }
  function afterPrint() {
    if (pageStyle) { pageStyle.remove(); pageStyle = null; }
    if (oldTitle) { document.title = oldTitle; oldTitle = ''; }
  }
  window.addEventListener('beforeprint', beforePrint);
  window.addEventListener('afterprint', afterPrint);
  $('btnPrint').addEventListener('click', () => window.print());
  ['10', '06'].forEach(t => $('btnCsv' + t).addEventListener('click', async (e) => {
    const b = e.currentTarget; setLoading(b, true);
    try { await API.download('/api/applications/export', { status: 'approved', type: t }, `members_${t}.csv`); }
    catch (err) { toast(err.message, 'error'); } finally { setLoading(b, false); }
  }));

  // ลำดับคอลัมน์ของ cells: [10 รอพิจารณา, 10 อนุมัติ, 10 ไม่อนุมัติ, 06 รอพิจารณา, 06 อนุมัติ]
  const HEAD = `<thead>
    <tr><th rowspan="2" class="lbl">LABEL</th><th colspan="3" class="grp">แบบ อวท.๑๐ (สมาชิกองค์การ)</th><th colspan="2" class="grp">แบบ อวท.๐๖ (สมาชิกชมรม)</th><th rowspan="2" class="tot">รวมใบสมัคร</th></tr>
    <tr><th>รอพิจารณา</th><th>อนุมัติ</th><th>ไม่อนุมัติ</th><th>รอพิจารณา</th><th>อนุมัติ</th></tr></thead>`;
  const cell = (v) => `<td class="num">${v ? Fmt.number(v) : '<span class="text-muted">–</span>'}</td>`;
  function table(label, rows, total) {
    rows = rows.filter(r => r.total || r.cells.some(Boolean));
    if (!rows.length) return emptyHtml('ยังไม่มีใบสมัคร');
    return `<table class="table matrix rp-table">${HEAD.replace('LABEL', label)}
      <tbody>${rows.map((r, i) => `<tr><td><span class="rp-no">${i + 1}.</span>${esc(r.label)}</td>${r.cells.map(cell).join('')}<td class="num tot"><b>${Fmt.number(r.total)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><td>รวมทั้งหมด</td>${total.cells.map(v => `<td class="num">${Fmt.number(v)}</td>`).join('')}<td class="num tot">${Fmt.number(total.total)}</td></tr></tfoot></table>`;
  }
  const kpi = (v, label, sub = '', cls = '') => `<div class="rp-k ${cls}"><span>${label}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;

  async function load() {
    $('tMajor').innerHTML = loadingHtml();
    try {
      const r = await API.get('/api/applications/summary');
      const k = r.kpi;
      if (r.college) $('rpCollege').textContent = r.college;
      $('asOf').textContent = `ข้อมูล ณ ${Fmt.today()}`;
      $('kpi').innerHTML = kpi(Fmt.number(k.submitted), 'ใบสมัครที่ยื่นแล้ว', `รอพิจารณา ${Fmt.number(k.pending)} ฉบับ`)
        + kpi(Fmt.number(k.members10), 'สมาชิก อวท.๑๐', 'สถานะปกติ', 'red')
        + kpi(Fmt.number(k.members06), 'สมาชิกชมรม อวท.๐๖', 'อนุมัติแล้ว', 'gold')
        + kpi(k.rate == null ? '–' : k.rate + '%', 'อัตราอนุมัติ', `ยังไม่ยื่นใบสมัคร ${Fmt.number(k.not_applied)} คน`);
      // ยอดรวมของตารางระดับชั้นคิดเฉพาะแถวที่แสดง (ใบสมัครที่ไม่ระบุระดับชั้นจะไม่อยู่ในตารางนี้)
      const lvTotal = r.by_level.reduce((t, row) => ({ cells: t.cells.map((v, i) => v + row.cells[i]), total: t.total + row.total }), { cells: [0, 0, 0, 0, 0], total: 0 });
      $('tMajor').innerHTML = table('สาขาวิชา', r.by_major, r.total);
      $('tLevel').innerHTML = table('ระดับชั้น', r.by_level, lvTotal);
      const clubs = r.clubs.slice().sort((a, b) => b.v - a.v || a.label.localeCompare(b.label, 'th'));
      const sum = clubs.reduce((t, c) => t + c.v, 0), max = Math.max(1, ...clubs.map(c => c.v));
      $('bClub').innerHTML = clubs.length ? `<table class="table rp-table rp-clubs no-stack">
        <thead><tr><th class="lbl">ชมรมวิชาชีพ</th><th class="num">สมาชิก (คน)</th><th class="bar-col">สัดส่วน</th></tr></thead>
        <tbody>${clubs.map((c, i) => `<tr><td><span class="rp-no">${i + 1}.</span>${esc(c.label)}</td><td class="num">${c.v ? Fmt.number(c.v) : '<span class="text-muted">–</span>'}</td>
          <td class="bar-col"><div class="rp-bar"><i style="width:${c.v / max * 100}%"></i></div><small>${sum ? Math.round(c.v / sum * 100) : 0}%</small></td></tr>`).join('')}</tbody>
        <tfoot><tr><td>รวมทั้งหมด</td><td class="num">${Fmt.number(sum)}</td><td></td></tr></tfoot></table>`
        : emptyHtml('ยังไม่มีชมรม');
      const reg = r.registrar_name ? esc(r.registrar_name) : '<span class="rp-blank"></span>';
      $('rpSign').innerHTML = `<div><span>ลงชื่อ</span><i></i><span>ผู้จัดทำรายงาน</span><em>(<span class="rp-blank"></span>)</em></div>
        <div><span>ลงชื่อ</span><i></i><span>${esc(r.registrar_position)}</span><em>(${reg})</em></div>`;
    } catch (e) { $('tMajor').innerHTML = emptyHtml('โหลดรายงานไม่สำเร็จ', e.message); }
  }
  load();
})();
