/* แดชบอร์ด — ภาพรวมการรับสมัคร อวท.10 / อวท.06 */
(function () {
  const { esc, Fmt, toast } = UI;
  Layout.init({ active: 'dashboard', title: 'แดชบอร์ด', subtitle: 'ภาพรวมการรับสมัครสมาชิกองค์การนักวิชาชีพในอนาคตแห่งประเทศไทย' });

  const $ = (id) => document.getElementById(id);
  const canApps = Auth.can('applications');
  const canSum = canApps || Auth.can('reports');
  if (!canApps) { $('hBtn').hidden = true; }
  if (!canSum) $('sumRow').hidden = true;
  let chart;

  const stat = (icon, v, label, href, cls = '') =>
    `<a class="card stat-card ${cls}" ${href ? `href="${href}"` : ''} style="color:inherit"><div class="stat-icon">${Icons[icon]}</div>
      <div class="stat-value">${Fmt.number(v)}</div><div class="stat-label">${label}</div></a>`;

  const bars = (rows, empty) => {
    const max = Math.max(1, ...rows.map(r => r.v));
    return rows.length ? rows.map(r => `<div class="row"><span title="${esc(r.label)}">${esc(r.label)}</span><div class="bar"><i style="width:${r.v / max * 100}%"></i></div><b>${Fmt.number(r.v)}</b></div>`).join('')
      : `<div class="text-muted text-sm">${empty}</div>`;
  };

  async function load() {
    try {
      const [s, sum, n10, n06] = await Promise.all([
        API.get('/api/applications/stats'),
        canSum ? API.get('/api/applications/summary') : null,
        canApps ? API.get('/api/applications', { status: 'approved', type: '10', left: '0', per_page: 1 }) : null,
        canApps ? API.get('/api/applications', { status: 'approved', type: '06', left: '0', per_page: 1 }) : null,
      ]);
      const set = s.settings;
      $('hTitle').textContent = set.college_name ? `ระบบรับสมัครสมาชิก อวท. · ${set.college_name}` : 'ระบบรับสมัครสมาชิก อวท.';
      $('hSub').textContent = `ข้อมูล ณ ${Fmt.today()} · มีใบสมัครรอพิจารณา ${Fmt.number(s.counts.submitted)} ฉบับ`;

      $('stats').innerHTML =
        stat('mail', s.counts.submitted, 'ใบสมัครรอพิจารณา', canApps && 'applications.html?status=submitted') +
        stat('award', n10 ? n10.total : s.counts.approved, n10 ? 'สมาชิก อวท.๑๐' : 'อนุมัติแล้ว', canApps && 'members.html?type=10') +
        stat('flag', n06 ? n06.total : s.counts.rejected, n06 ? 'สมาชิกชมรม อวท.๐๖' : 'ไม่อนุมัติ', canApps && 'members.html?type=06', 's-gold') +
        (s.students === null ? '' : stat('users', s.students, 'บัญชีนักเรียน', canApps && 'students.html'));

      // แจ้งเตือนสีแดงเมื่อมีแบบฟอร์มที่ปิดรับสมัครอยู่
      const closed = ['10', '06'].map(t => AVT.closedInfo(set, t)).filter(Boolean);
      $('closedAlert').hidden = !closed.length;
      $('closedAlert').innerHTML = closed.length ? `<div class="closed-box">${Icons.lock}<div class="grow"><b>${closed.map(c => c.title).join(' · ')}</b>
        <p>${[...new Set(closed.map(c => c.reason))].map(esc).join(' · ')} — นักเรียนยืนยันใบสมัครไม่ได้ (บันทึกแบบร่างได้)</p></div>
        ${canApps ? '<a class="btn btn-sm" href="application-settings.html">ตั้งค่าการรับสมัคร</a>' : ''}</div>` : '';
      $('pCount').textContent = Fmt.number(s.counts.submitted);
      $('pList').innerHTML = s.pending.map(a => `<a class="list-item" href="application-view.html?id=${a.id}">
        ${AVT.typeBadge(a.form_type)}
        <div class="grow"><div class="p-main" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.full_name)}</div><div class="text-sm text-muted">เลขที่ ${esc(a.app_no || '-')} · ${Fmt.datetime(a.submitted_at)}</div></div></a>`).join('')
        || '<div class="text-muted text-sm">ไม่มีใบสมัครที่รอพิจารณา</div>';

      const st = (open, label) => `<div class="open-row"><span>${label}</span><span class="open-pill ${open ? 'on' : 'off'}">${open ? 'เปิดรับสมัคร' : 'ปิดรับสมัคร'}</span></div>`;
      $('openInfo').innerHTML = st(set.open10, 'แบบ อวท.๑๐ (สมาชิกองค์การ)') + st(set.open06, 'แบบ อวท.๐๖ (สมาชิกชมรม)')
        + (set.deadline ? `<div class="text-muted" style="margin-top:8px">ปิดรับสมัคร ${Fmt.date(set.deadline)}</div>` : '')
        + (canApps ? '<a class="btn btn-sm btn-block" href="application-settings.html" style="margin-top:10px">ตั้งค่าการรับสมัคร</a>' : '');

      if (sum) {
        const ai = 1;   // cells: [10 submitted, 10 approved, 10 rejected, 06 submitted, 06 approved]
        $('barMajor').innerHTML = bars(sum.by_major.map(r => ({ label: r.label, v: r.cells[ai] })).filter(r => r.v).sort((a, b) => b.v - a.v), 'ยังไม่มีสมาชิกที่อนุมัติ');
        $('barClub').innerHTML = bars(sum.clubs.filter(r => r.v).sort((a, b) => b.v - a.v), 'ยังไม่มีสมาชิกชมรม');
      }
      drawMonths(s.months);
    } catch (e) { toast(e.message, 'error'); }
  }

  const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  function drawMonths(months) {
    const labels = months.map(m => `${TH_M[m.m - 1]} ${String(m.y + 543).slice(2)}`);
    if (!window.Chart) {   // ออฟไลน์ → แสดงเป็นแท่งแนวนอน
      $('chartMonth').parentNode.innerHTML = `<div class="hbar">${bars(months.map((m, i) => ({ label: labels[i], v: m.n })), '')}</div>`;
      return;
    }
    Chart.defaults.font.family = "'Sarabun', sans-serif"; Chart.defaults.font.size = 13; Chart.defaults.color = '#6B778C';
    chart && chart.destroy();
    chart = new Chart($('chartMonth'), {
      type: 'bar',
      data: { labels, datasets: [{ data: months.map(m => m.n), backgroundColor: months.map((_, i) => i === months.length - 1 ? '#991B1B' : '#F3B4AE'),
        hoverBackgroundColor: '#7A1414', borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 40 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { backgroundColor: '#172033', padding: 10, cornerRadius: 10, displayColors: false, callbacks: { label: (c) => `${Fmt.number(c.parsed.y)} ฉบับ` } } },
        scales: { y: { beginAtZero: true, grid: { color: '#EDF1F6', drawTicks: false }, border: { display: false }, ticks: { precision: 0, padding: 8 } },
                  x: { grid: { display: false }, border: { color: '#DFE5EE' } } },
      },
    });
  }

  load();
})();
