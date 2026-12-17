/* sms-api.js — ตัวเชื่อม BCNB-SMS (GitHub Pages) กับ Supabase
 * - เข้าสู่ระบบด้วย Google @bcn.ac.th ผ่าน Supabase Auth
 * - จำลอง google.script.run เดิม: ทุกการเรียก → rpc('sms_api', { fn, args })
 *   ฐานข้อมูลตรวจตัวตน/สิทธิ์เองจากอีเมลใน JWT (ไม่เชื่อค่าจากหน้าเว็บ)
 * - รูปภาพ: อัปโหลดเข้า Google Drive ผ่านตัวรับ Apps Script (UPLOAD_URL) แล้วเก็บลิงก์ในฐานข้อมูล
 */
(function () {
  'use strict';
  var CFG = window.SMS_CONFIG || {};
  var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'bcnb-sms-auth' }
  });
  window.smsSb = sb;

  // ---------- เข้าสู่ระบบ / ออกจากระบบ ----------
  window.smsGoogleLogin = function () {
    try { sessionStorage.setItem('smsLoginPending', '1'); } catch (e) {}
    return sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: location.origin + location.pathname,
        queryParams: { hd: CFG.ALLOWED_DOMAIN || 'bcn.ac.th', prompt: 'select_account' }
      }
    }).then(function (r) { if (r.error) throw r.error; });
  };

  window.smsSignOut = function () {
    return sb.auth.signOut().catch(function () {});
  };

  var session = function () {
    return sb.auth.getSession().then(function (r) { return (r && r.data && r.data.session) || null; });
  };
  window.smsSession = session;

  // ---------- คอลัมน์ข้อมูล (ลำดับเดียวกับชีตเดิม ที่หน้าเว็บใช้) ----------
  var COLS = {
    getDataMaterialDB: ['material_id', 'material_type', 'material_name', 'qty', 'unit', 'price', 'min_qty', 'max_qty',
      'location', 'description', 'expire_date', 'last_updated', 'picture_url', 'status', 'module'],
    getDataLogMaterial_DB: ['material_id', 'qty_change', 'log_date', 'material_status', 'order_id', 'action', 'module'],
    getDataMaterialOrder: ['order_id', 'order_date', 'status', 'requester_uid', 'requester_name', 'details',
      'approver1_uid', 'approver1_name', 'approver1_date', 'approver1_status',
      'approver2_uid', 'approver2_name', 'approver2_date', 'approver2_status', 'total_price',
      'approver1_by_uid', 'approver1_by_name', 'approver2_by_uid', 'approver2_by_name', 'module'],
    getDataLogMaterialOrder: ['id', 'order_id', 'log_date', 'status'],
    getDataUsers: ['uid', 'username', 'password', 'fullname', 'agency', 'department', 'level', 'img_url', 'sig_url', 'status'],
    getDataLogUsers: ['uid', 'username', 'ip_address', 'browser', 'logged_at', 'status'],
    getDataUsersMenu: ['menu_name', 'menu_item', 'super_admin', 'admin', 'super_user', 'user_role', 'student']
  };
  var toRows = function (rows, cols) {
    return (rows || []).map(function (r) {
      return cols.map(function (c) { return (r[c] === null || r[c] === undefined) ? '' : String(r[c]); });
    });
  };

  // ---------- Google Drive (ผ่าน Apps Script) ----------
  var driveCall = function (body) {
    return session().then(function (s) {
      if (!CFG.UPLOAD_URL) throw new Error('ยังไม่ได้ตั้งค่า UPLOAD_URL ใน config.js');
      body.token = s ? s.access_token : '';
      return fetch(CFG.UPLOAD_URL, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // ไม่ให้เบราว์เซอร์ส่ง preflight (Apps Script ไม่รองรับ)
        body: JSON.stringify(body)
      });
    }).then(function (res) { return res.json(); }).then(function (j) {
      if (!j || !j.ok) throw new Error((j && j.error) || 'อัปโหลดรูปไม่สำเร็จ');
      return j;
    });
  };
  var upload = function (kind, dataUrl, filetype, filename) {
    return driveCall({ action: 'upload', kind: kind, dataUrl: dataUrl, filetype: filetype || 'image/png', filename: filename || '' })
      .then(function (j) { return j.url; });
  };
  var trash = function (urls) {
    urls = (urls || []).filter(function (u) { return !!u; });
    if (!urls.length) return;
    driveCall({ action: 'trash', urls: urls }).catch(function (e) { console.warn('[BCNB-SMS] ลบรูปเก่าไม่สำเร็จ', e); });
  };

  // ---------- เตรียมอาร์กิวเมนต์ก่อนส่ง (อัปโหลดรูปก่อน แล้วส่งเฉพาะลิงก์) ----------
  var strip = function (o) { delete o.imageDataUrl; delete o.signatureCanvas; return o; };
  var PRE = {
    addDataMaterial: function (a) {
      var o = Object.assign({}, a[0]);
      var go = (o.datacheck !== '' && o.imageDataUrl) ? upload('img', o.imageDataUrl, o.filetype, o.filename) : Promise.resolve(o.imgMat || '');
      return go.then(function (u) { o.imgMat = u; return [strip(o)]; });
    },
    updateDataMaterial: function (a) {
      var o = Object.assign({}, a[0]);
      var go = (o.datacheck !== '' && o.imageDataUrl) ? upload('img', o.imageDataUrl, o.filetype, o.filename) : Promise.resolve(o.imgMat || '');
      return go.then(function (u) { o.imgMat = u; return [strip(o)]; });
    },
    saveUser: function (a) {
      var o = Object.assign({}, a[0]);
      var go = (o.check !== '' && o.imageDataUrl) ? upload('user', o.imageDataUrl, o.filetype, o.filename) : Promise.resolve(o.profile || '');
      return go.then(function (u) { o.profile = u; return [strip(o)]; });
    },
    editUser: function (a) { return PRE.saveUser(a); },
    updateProfile: function (a) {
      var o = Object.assign({}, a[0]);
      var go = (o.check !== '' && o.imageDataUrl) ? upload('img', o.imageDataUrl, o.filetype, o.filename) : Promise.resolve('');
      return go.then(function (u) { o.uploadedUrl = u; return [strip(o)]; });
    },
    // [QR] ถ่ายรูปรายการ: args = [รหัสวัสดุ, dataUrl] → อัปโหลดเข้า Drive ก่อน แล้วส่งเฉพาะลิงก์
    setMaterialPicture: function (a) {
      return upload('img', a[1], 'image/jpeg', 'รูปวัสดุ ' + a[0] + '.jpg').then(function (u) { return [a[0], u]; });
    },
    saveUploadSig: function (a) {
      var o = Object.assign({}, a[0]);
      var go = o.signatureCanvas ? upload('img', o.signatureCanvas, o.filetype, 'ลายเซ็น ' + (o.codeName || '')) : Promise.resolve('');
      return go.then(function (u) { o.uploadedUrl = u; return [strip(o)]; });
    }
  };

  // ฟังก์ชันที่ตอบได้เองในหน้าเว็บ
  var LOCAL = {
    getAppUrl: function () { return Promise.resolve(location.origin + location.pathname); },
    getActiveEmail: function () { return session().then(function (s) { return (s && s.user && s.user.email) || ''; }); }
  };

  var call = function (fn, args) {
    if (LOCAL[fn]) return LOCAL[fn].apply(null, args);
    var prep = PRE[fn] ? PRE[fn](args) : Promise.resolve(args);
    return session().then(function () { return prep; }).then(function (a) {
      return sb.rpc('sms_api', { fn: fn, args: JSON.parse(JSON.stringify(a === undefined ? [] : a)) });
    }).then(function (r) {
      if (r.error) throw new Error(r.error.message || String(r.error));
      var data = r.data;
      if (data && typeof data === 'object' && !Array.isArray(data) && Object.prototype.hasOwnProperty.call(data, '__trash')) {
        trash(data.__trash);
        data = data.result;
      }
      if (COLS[fn]) data = toRows(data, COLS[fn]);
      return data;
    });
  };
  window.smsCall = function (fn) { return call(fn, Array.prototype.slice.call(arguments, 1)); };

  // ---------- google.script.run จำลอง ----------
  var makeRunner = function (h) {
    return new Proxy({}, {
      get: function (_, p) {
        if (p === 'withSuccessHandler') return function (f) { return makeRunner(Object.assign({}, h, { s: f })); };
        if (p === 'withFailureHandler') return function (f) { return makeRunner(Object.assign({}, h, { f: f })); };
        if (p === 'withUserObject') return function (u) { return makeRunner(Object.assign({}, h, { u: u })); };
        if (typeof p !== 'string' || p === 'then' || p === 'toJSON') return undefined;
        return function () {
          var args = Array.prototype.slice.call(arguments);
          call(p, args).then(function (res) {
            if (h.s) h.s(res, h.u);
          }, function (err) {
            if (!(err instanceof Error)) err = new Error(String(err));
            if (h.f) h.f(err, h.u); else console.error('[BCNB-SMS] ' + p + ':', err.message);
          });
        };
      }
    });
  };
  window.google = window.google || {};
  window.google.script = { run: makeRunner({}), host: { close: function () {} } };
})();
