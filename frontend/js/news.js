/* หน้าประกาศ / ข่าวสาร (แสดงในหน้าบ้าน) */
(function () {
  const { esc, toast, confirm, formModal, options, emptyHtml, Fmt } = UI;
  Layout.init({ active: 'news', title: 'ประกาศข่าวสาร', subtitle: 'ข่าวประชาสัมพันธ์ที่แสดงในหน้าบ้านสำหรับนักเรียน', search: false });
  if (!Auth.require('applications')) return;

  const list = document.getElementById('newsList');
  const add = document.getElementById('btnAddNews');
  add.innerHTML = Icons.plus + 'เพิ่มประกาศ';
  add.addEventListener('click', () => edit());
  let items = [], types = {};

  async function load() {
    try {
      const r = await API.get('/api/news');
      items = r.items; types = r.types;
      list.innerHTML = items.map(n => `<div class="news-item" style="display:flex;gap:12px;align-items:flex-start">
        <div style="flex:1;min-width:0">
          <div class="flex" style="gap:6px"><span class="news-type ${esc(n.type)}">${esc(n.type_label)}</span>
            ${n.pin ? '<span class="badge orange">ปักหมุด</span>' : ''}${n.show ? '' : '<span class="badge gray">ซ่อน</span>'}</div>
          <h4>${esc(n.title)}</h4><p>${esc(n.body)}</p><small>${Fmt.datetime(n.at)}</small>
        </div>
        <button class="icon-btn sm" data-menu="${n.id}" aria-label="ตัวเลือก">${Icons.more}</button></div>`).join('')
        || emptyHtml('ยังไม่มีประกาศ', 'กด "เพิ่มประกาศ" เพื่อประชาสัมพันธ์ถึงนักเรียน');
      list.querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', () => {
        const n = items.find(x => x.id === +b.dataset.menu);
        UI.popMenu(b, [
          { label: 'แก้ไข', icon: Icons.edit, onClick: () => edit(n) },
          { label: n.pin ? 'เลิกปักหมุด' : 'ปักหมุด', icon: Icons.star, onClick: () => quick(n, { pin: !n.pin }) },
          { label: n.show ? 'ซ่อนจากหน้าบ้าน' : 'แสดงในหน้าบ้าน', icon: Icons.eye, onClick: () => quick(n, { show: !n.show }) },
          '-', { label: 'ลบประกาศ', icon: Icons.trash, danger: true, onClick: () => remove(n) },
        ]);
      }));
    } catch (e) { list.innerHTML = emptyHtml('โหลดข้อมูลไม่สำเร็จ', e.message); }
  }

  async function quick(n, patch) {
    try { const r = await API.put('/api/news/' + n.id, { ...n, ...patch }); toast(r.message); load(); }
    catch (e) { toast(e.message, 'error'); }
  }

  function edit(n = null) {
    const isNew = !n;
    n = n || { type: 'info', pin: false, show: true };
    formModal({
      title: isNew ? 'เพิ่มประกาศ' : 'แก้ไขประกาศ', icon: 'message', size: 'lg', submitText: isNew ? 'เผยแพร่' : 'บันทึก',
      body: `<div class="field col-8"><label for="n_title">หัวข้อ <span class="req">*</span></label><input class="input" id="n_title" name="title" value="${esc(n.title || '')}"></div>
        <div class="field col-4"><label for="n_type">ประเภท</label><select class="select" id="n_type" name="type">${options(Object.entries(types).map(([k, v]) => ({ id: k, name: v })), { selected: n.type })}</select></div>
        <div class="field col-12"><label for="n_body">รายละเอียด <span class="req">*</span></label><textarea class="textarea" id="n_body" name="body" rows="6">${esc(n.body || '')}</textarea></div>
        <div class="field col-4"><label class="check"><input type="checkbox" name="pin" ${n.pin ? 'checked' : ''}> ปักหมุดไว้ด้านบน</label></div>
        <div class="field col-4"><label class="check"><input type="checkbox" name="show" ${n.show ? 'checked' : ''}> แสดงในหน้าบ้าน</label></div>
        <div class="field col-4"><label class="check"><input type="checkbox" name="notify" ${isNew ? 'checked' : ''}> แจ้งเตือนนักเรียนทุกคน</label></div>`,
      onSubmit: async (f, m) => {
        const errs = {};
        if (!f.title.value.trim()) errs.title = 'กรุณากรอกหัวข้อ';
        if (!f.body.value.trim()) errs.body = 'กรุณากรอกรายละเอียด';
        if (Object.keys(errs).length) return m.invalid(errs);
        const p = { title: f.title.value, body: f.body.value, type: f.type.value, pin: f.pin.checked, show: f.show.checked, notify: f.notify.checked };
        const r = isNew ? await API.post('/api/news', p) : await API.put('/api/news/' + n.id, p);
        toast(r.message); load();
      },
    });
  }

  function remove(n) {
    confirm('ต้องการลบประกาศนี้หรือไม่?', {
      title: 'ลบประกาศ', okText: 'ลบประกาศ', item: n.title, itemSub: Fmt.datetime(n.at),
      onConfirm: async () => { const r = await API.del('/api/news/' + n.id); toast(r.message); load(); },
    });
  }

  load();
})();
