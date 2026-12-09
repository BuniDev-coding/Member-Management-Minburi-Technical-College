/* รายงานสรุป — สรุปใบสมัคร อวท.10 / อวท.06 ตามสาขาวิชา ระดับชั้น และชมรม */
(function () {
  const { esc, Fmt, toast, setLoading, emptyHtml, loadingHtml } = UI;
  Layout.init({ active: 'reports', title: 'รายงานสรุป', subtitle: 'สรุปผลการรับสมัครสมาชิก อวท.๑๐ และ อวท.๐๖' });
  if (!Auth.canAny('applications', 'reports') && !Auth.require('reports')) return;

  const $ = (id) => document.getElementById(id);
  document.querySelectorAll('[data-icon]').forEach(e => { e.innerHTML = Icons[e.dataset.icon]; });
  $('btnPrint').innerHTML = Icons.printer + 'พิมพ์รายงาน';
  $('btnCsv10').innerHTML = Icons.excel + 'สมาชิก อวท.๑๐ (CSV)';
  $('btnCsv06').innerHTML = Icons.excel + 'สมาชิก อวท.๐๖ (CSV)';
  $('btnPrint').addEventListener('click', () => window.print());
  ['10', '06'].forEach(t => $('btnCsv' + t).addEventListener('click', async (e) => {
    const b = e.currentTarget; setLoading(b, true);
    try { await API.download('/api/applications/export', { status: 'approved', type: t }, `members_${t}.csv`); }
    catch (err) { toast(err.message, 'error'); } finally { setLoading(b, false); }
  }));

  // ลำดับคอลัมน์ของ cells: [10 ยื่น, 10 อนุมัติ, 10 ไม่อนุมัติ, 06 ยื่น, 06 อนุมัติ]
  const HEAD = `<thead>
    <tr><th rowspan="2">LABEL</th><th colspan="3">แบบ อวท.๑๐ (สมาชิกองค์การ)</th><th colspan="2">แบบ อวท.๐๖ (สมาชิกชมรม)</th><th rowspan="2">ใบสมัครทั้งหมด</th></tr>
    <tr><th>รอพิจารณา</th><th>อนุมัติ</th><th>ไม่อนุมัติ</th><th>รอพิจารณา</th><th>อนุมัติ</th></tr></thead>`;
  const cell = (v) => `<td class="num">${v || '<span class="text-muted">–</span>'}</td>`;
  function table(label, rows, total) {
    rows = rows.filter(r => r.total || r.cells.some(Boolean));
    if (!rows.length) return emptyHtml('ยังไม่มีใบสมัคร');
    return `<table class="table matrix">${HEAD.replace('LABEL', label)}
      <tbody>${rows.map(r => `<tr><td>${esc(r.label)}</td>${r.cells.map(cell).join('')}<td class="num"><b>${Fmt.number(r.total)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><td>รวมทั้งหมด</td>${total.cells.map(v => `<td class="num">${Fmt.number(v)}</td>`).join('')}<td class="num">${Fmt.number(total.total)}</td></tr></tfoot></table>`;
  }
  const kpi = (icon, v, label, cls = '') => `<div class="card stat-card ${cls}"><div class="stat-icon">${Icons[icon]}</div><div class="stat-value">${v}</div><div class="stat-label">${label}</div></div>`;

  async function load() {
    $('tMajor').innerHTML = loadingHtml();
    try {
      const r = await API.get('/api/applications/summary');
      const k = r.kpi;
      $('asOf').textContent = `ข้อมูล ณ ${Fmt.today()} · สรุปจากใบสมัครที่ยื่นแล้วทั้งหมดในระบบ`;
      $('kpi').innerHTML = kpi('mail', Fmt.number(k.submitted), `ใบสมัครที่ยื่นแล้ว · รอพิจารณา ${Fmt.number(k.pending)}`)
        + kpi('award', Fmt.number(k.members10), 'สมาชิก อวท.๑๐ (สถานะปกติ)')
        + kpi('flag', Fmt.number(k.members06), 'สมาชิกชมรม อวท.๐๖', 's-gold')
        + kpi('checkCircle', k.rate == null ? '–' : k.rate + '%', `อัตราอนุมัติ · ยังไม่สมัคร ${Fmt.number(k.not_applied)} คน`);
      // ยอดรวมของตารางระดับชั้นคิดเฉพาะแถวที่แสดง (ใบสมัครที่ไม่ระบุระดับชั้นจะไม่อยู่ในตารางนี้)
      const lvTotal = r.by_level.reduce((t, row) => ({ cells: t.cells.map((v, i) => v + row.cells[i]), total: t.total + row.total }), { cells: [0, 0, 0, 0, 0], total: 0 });
      $('tMajor').innerHTML = table('สาขาวิชา', r.by_major, r.total);
      $('tLevel').innerHTML = table('ระดับชั้น', r.by_level, lvTotal);
      const clubs = r.clubs.slice().sort((a, b) => b.v - a.v);
      const max = Math.max(1, ...clubs.map(c => c.v));
      $('bClub').innerHTML = clubs.length ? clubs.map(c => `<div class="row"><span title="${esc(c.label)}">${esc(c.label)}</span><div class="bar"><i style="width:${c.v / max * 100}%"></i></div><b>${Fmt.number(c.v)}</b></div>`).join('')
        : emptyHtml('ยังไม่มีชมรม');
    } catch (e) { $('tMajor').innerHTML = emptyHtml('โหลดรายงานไม่สำเร็จ', e.message); }
  }
  load();
})();
