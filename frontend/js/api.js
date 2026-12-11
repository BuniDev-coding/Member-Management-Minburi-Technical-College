/* =====================================================================
   api.js — เรียก REST API ด้วย fetch() และจัดการ token
   ===================================================================== */
(function () {
  // ถ้าเปิดหน้าเว็บผ่าน Flask (พอร์ต 5000) ใช้ origin เดียวกัน
  // ถ้าเปิดแยก (เช่น VS Code Live Server หรือไฟล์ตรง) จะชี้ไปที่ http://127.0.0.1:5000
  const sameOrigin = location.protocol.startsWith('http') && !['5500', '5501', '3000', '8080'].includes(location.port);
  const API_BASE = window.APP_API_BASE || (sameOrigin ? '' : 'http://127.0.0.1:5000');
  const TOKEN_KEY = 'mtc_token';
  const USER_KEY = 'mtc_user';

  // ---------------------------------------------------------------------
  // เก็บ token แยกตามแท็บ (รองรับเปิดหลายบัญชีพร้อมกันคนละแท็บ)
  // - sessionStorage = token ของแท็บนี้ (แต่ละแท็บมีของตัวเอง)
  // - localStorage   = token ล่าสุด ให้แท็บที่เปิดใหม่ใช้ต่อได้โดยไม่ต้องเข้าระบบซ้ำ
  // แท็บที่ออกจากระบบแล้วจะไม่หยิบ token ของแท็บอื่นมาใช้เอง จนกว่าจะเข้าระบบใหม่
  // ---------------------------------------------------------------------
  const safe = (fn, d = null) => { try { return fn(); } catch (e) { return d; } };
  const ss = { get: k => safe(() => sessionStorage.getItem(k)), set: (k, v) => safe(() => sessionStorage.setItem(k, v)), del: k => safe(() => sessionStorage.removeItem(k)) };
  const ls = { get: k => safe(() => localStorage.getItem(k)), set: (k, v) => safe(() => localStorage.setItem(k, v)), del: k => safe(() => localStorage.removeItem(k)) };

  function tabStore(key) {
    const OUT = key + ':out';
    return {
      key,
      get() {
        let v = ss.get(key);
        if (v === null && !ss.get(OUT)) { v = ls.get(key); if (v) ss.set(key, v); }
        return v || null;
      },
      set(v) {
        if (v) { ss.set(key, v); ss.del(OUT); ls.set(key, v); return; }
        const mine = ss.get(key);
        ss.del(key); ss.set(OUT, '1');
        if (mine && ls.get(key) === mine) ls.del(key);   // ลบของส่วนกลางเฉพาะถ้าเป็นบัญชีเดียวกับแท็บนี้
      },
      /** อีกแท็บเปลี่ยน token ของบัญชีเดียวกัน (เช่นเปลี่ยนรหัสผ่าน / ออกจากระบบ) → cb(newValue|null) */
      watch(cb) {
        window.addEventListener('storage', (e) => {
          if (e.key !== key || e.storageArea !== localStorage) return;
          const mine = ss.get(key);
          if (!mine || e.oldValue !== mine) return;   // เป็นบัญชีอื่น ไม่เกี่ยวกับแท็บนี้
          if (e.newValue && sameAccount(e.newValue, mine)) { ss.set(key, e.newValue); cb(e.newValue); }
          else if (!e.newValue) cb(null);
        });
      },
    };
  }
  function claims(t) {
    try { return JSON.parse(decodeURIComponent(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''))); }
    catch (e) { return null; }
  }
  function sameAccount(a, b) { const x = claims(a), y = claims(b); return !!(x && y && x.sub === y.sub && x.typ === y.typ); }

  const tokenStore = tabStore(TOKEN_KEY);
  const store = {
    get token() { return tokenStore.get(); },
    set token(v) { tokenStore.set(v); if (!v) { ss.del(USER_KEY); } },
    get user() { return safe(() => JSON.parse(ss.get(USER_KEY) || (ss.get(TOKEN_KEY) && ss.get(TOKEN_KEY) === ls.get(TOKEN_KEY) ? ls.get(USER_KEY) : null) || 'null')); },
    set user(v) {
      if (!v) { ss.del(USER_KEY); return; }
      const j = JSON.stringify(v);
      ss.set(USER_KEY, j);
      if (ss.get(TOKEN_KEY) && ss.get(TOKEN_KEY) === ls.get(TOKEN_KEY)) ls.set(USER_KEY, j);
    },
  };

  class ApiError extends Error {
    constructor(message, status, data) { super(message); this.status = status; this.data = data || {}; }
  }

  function qs(params) {
    if (!params) return '';
    const p = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.append(k, v); });
    const s = p.toString();
    return s ? '?' + s : '';
  }

  async function request(method, path, { body, params, raw } = {}) {
    const headers = {};
    if (store.token) headers.Authorization = 'Bearer ' + store.token;
    let payload = body;
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(API_BASE + path + qs(params), { method, headers, body: payload });
    } catch (e) {
      throw new ApiError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบว่าเปิด Backend แล้ว', 0);
    }
    const next = () => encodeURIComponent(location.pathname.split('/').pop() + location.search);
    if (res.status === 401 && !/^\/api\/auth\/(login|forgot|reset)/.test(path)) {
      let code = '';
      try { code = (await res.clone().json()).code || ''; } catch (e) { /* ignore */ }
      store.token = null;
      const reason = code === 'revoked' ? 'revoked' : code === 'inactive' ? 'inactive' : 'expired';
      location.href = `index.html?${reason}=1&next=${next()}`;
      throw new ApiError('เซสชันหมดอายุ', 401);
    }
    if (res.status === 403 && !raw) {
      let d = {};
      try { d = await res.clone().json(); } catch (e) { /* ignore */ }
      if (d.code === 'password_change_required') {
        location.href = `index.html?change=1&next=${next()}`;
        throw new ApiError(d.message, 403, d);
      }
    }
    if (raw) {
      if (!res.ok) {
        let msg = 'ดาวน์โหลดไม่สำเร็จ';
        try { msg = (await res.json()).message || msg; } catch (e) { /* ignore */ }
        throw new ApiError(msg, res.status);
      }
      return res;
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* ไม่ใช่ JSON */ }
    if (!res.ok || data.success === false) {
      throw new ApiError(data.message || `เกิดข้อผิดพลาด (${res.status})`, res.status, data);
    }
    return data;
  }

  /** ดาวน์โหลดไฟล์ที่ต้องใช้ token (Excel / PDF / ไฟล์สำรอง) */
  async function download(path, params, fallbackName) {
    const f = await fetchFile(path, params, fallbackName);
    saveBlob(f.blob, f.name);
  }

  /** ดึงไฟล์ที่ต้องใช้ token มาเป็น Blob (ใช้แสดงตัวอย่าง / สั่งพิมพ์ / บันทึก) → { blob, name } */
  async function fetchFile(path, params, fallbackName) {
    const res = await request('GET', path, { params, raw: true });
    const blob = await res.blob();
    let name = fallbackName || 'download';
    const cd = res.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
    if (m) name = decodeURIComponent(m[1]);
    return { blob, name };
  }

  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** URL รูปภาพที่อัปโหลด (แนบ token เพราะ <img> ส่ง header ไม่ได้) */
  function fileUrl(path) {
    if (!path) return '';
    return `${API_BASE}/api/files/${path.split('/').map(encodeURIComponent).join('/')}?token=${encodeURIComponent(store.token || '')}`;
  }

  window.API = {
    base: API_BASE,
    store,
    tokenStore,
    tabStore,
    claims,
    ApiError,
    get: (path, params) => request('GET', path, { params }),
    post: (path, body) => request('POST', path, { body }),
    put: (path, body) => request('PUT', path, { body }),
    patch: (path, body) => request('PATCH', path, { body }),
    del: (path) => request('DELETE', path),
    download,
    fetchFile,
    saveBlob,
    fileUrl,
  };
})();
