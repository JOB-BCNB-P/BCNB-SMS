/**
 * Upload.gs — ตัวรับอัปโหลดรูปเข้า Google Drive ให้หน้าเว็บ BCNB-SMS (GitHub Pages)
 * โปรเจกต์ Apps Script แยกต่างหาก (ไม่เกี่ยวกับระบบเดิม)
 *
 * ตั้งค่า Project Settings > Script Properties:
 *   SUPABASE_URL = https://xxxxxxxx.supabase.co
 *   SUPABASE_KEY = service_role key หรือ Secret key (sb_secret_...)   ** อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น **
 * Deploy > New deployment > Web app:  Execute as: Me  ·  Who has access: Anyone
 *
 * ความปลอดภัย
 *  - ทุกคำขอต้องแนบ access token ของ Supabase Auth → ตรวจกับ Supabase ว่าเป็นผู้ใช้ @bcn.ac.th ที่ลงทะเบียนและเปิดใช้งาน
 *  - ลบไฟล์ได้เฉพาะไฟล์ในโฟลเดอร์ Img / Users ของระบบ และต้อง "ไม่มีข้อมูลใดอ้างถึงแล้ว" (ลบรูปที่ยังใช้อยู่ไม่ได้)
 *  - โฟลเดอร์ปลายทางอ่านจากตาราง sms_settings (ตำแหน่ง 1 = Img, 2 = Users) เหมือนระบบเดิม
 */

const ALLOWED_DOMAIN_ = 'bcn.ac.th';
const MAX_BYTES_ = 10 * 1024 * 1024; // รูปละไม่เกิน 10 MB

const conf_ = () => {
  const p = PropertiesService.getScriptProperties();
  const url = (p.getProperty('SUPABASE_URL') || '').replace(/\/+$/, '');
  const key = p.getProperty('SUPABASE_KEY') || '';
  if (!url || !key) throw new Error('ยังไม่ได้ตั้งค่า SUPABASE_URL / SUPABASE_KEY ใน Script Properties');
  return { url, key };
};

const sbGet_ = (path, bearer) => {
  const { url, key } = conf_();
  const h = { apikey: key };
  if (bearer) h.Authorization = 'Bearer ' + bearer;
  else if (key.indexOf('eyJ') === 0) h.Authorization = 'Bearer ' + key;
  const res = UrlFetchApp.fetch(url + path, { method: 'get', headers: h, muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Supabase ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
  return JSON.parse(res.getContentText() || 'null');
};

const enc_ = (v) => encodeURIComponent(v);

/** ตรวจ access token → คืนผู้ใช้ในระบบ */
const verifyUser_ = (token) => {
  if (!token) throw new Error('🔒 กรุณาเข้าสู่ระบบ');
  const cache = CacheService.getScriptCache();
  const ck = 'tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const au = sbGet_('/auth/v1/user', token);
  const email = String((au && au.email) || '').toLowerCase();
  if (!email.endsWith('@' + ALLOWED_DOMAIN_)) throw new Error('⚠️ ต้องเป็นบัญชี @' + ALLOWED_DOMAIN_);
  const u = sbGet_('/rest/v1/sms_users?select=uid,username,is_active&username=eq.' + enc_(email) + '&limit=1')[0];
  if (!u || !u.is_active) throw new Error('⚠️ บัญชีนี้ใช้งานระบบไม่ได้');
  cache.put(ck, JSON.stringify(u), 300);
  return u;
};

const folders_ = () => {
  const rows = sbGet_('/rest/v1/sms_settings?select=position,value&position=in.(1,2)');
  const f = {};
  rows.forEach(r => { f[r.position] = String(r.value || '').trim(); });
  return { img: f[1], user: f[2] };
};

const driveIdOf_ = (url) => {
  const m = String(url || '').match(/^https:\/\/lh3\.googleusercontent\.com\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : '';
};

const upload_ = (b) => {
  const fid = folders_()[b.kind === 'user' ? 'user' : 'img'];
  if (!fid) throw new Error('ยังไม่ได้ตั้งค่าโฟลเดอร์รูปในเมนูตั้งค่าระบบ');
  const dataUrl = String(b.dataUrl || '');
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('ไฟล์ไม่ถูกต้อง');
  const type = String(b.filetype || dataUrl.slice(5, dataUrl.indexOf(';')) || 'image/png');
  if (!/^image\//.test(type)) throw new Error('อัปโหลดได้เฉพาะไฟล์รูปภาพ');
  const bytes = Utilities.base64Decode(dataUrl.slice(comma + 1));
  if (bytes.length > MAX_BYTES_) throw new Error('ไฟล์ใหญ่เกิน 10 MB');
  const name = String(b.filename || ('upload-' + Date.now())).replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
  const file = DriveApp.getFolderById(fid).createFile(Utilities.newBlob(bytes, type, name));
  return 'https://lh3.googleusercontent.com/d/' + file.getId();
};

/** ทิ้งไฟล์ที่ไม่มีข้อมูลใดอ้างถึงแล้ว และอยู่ในโฟลเดอร์ของระบบเท่านั้น */
const trash_ = (urls) => {
  const f = folders_();
  const allowed = [f.img, f.user].filter(Boolean);
  const done = [];
  (urls || []).forEach(url => {
    const id = driveIdOf_(url);
    if (!id) return;
    const q = enc_(url);
    const inUse = sbGet_('/rest/v1/sms_materials?select=material_id&picture_url=eq.' + q + '&limit=1').length ||
      sbGet_('/rest/v1/sms_users?select=uid&or=' + enc_('(img_url.eq."' + url + '",sig_url.eq."' + url + '")') + '&limit=1').length;
    if (inUse) return;
    try {
      const file = DriveApp.getFileById(id);
      const parents = file.getParents();
      let ok = false;
      while (parents.hasNext()) { if (allowed.indexOf(parents.next().getId()) > -1) ok = true; }
      if (ok) { file.setTrashed(true); done.push(url); }
    } catch (e) { console.warn('trash failed ' + id + ': ' + e); }
  });
  return done;
};

const json_ = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

function doPost(e) {
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    verifyUser_(b.token);
    if (b.action === 'upload') return json_({ ok: true, url: upload_(b) });
    if (b.action === 'trash') return json_({ ok: true, trashed: trash_(b.urls) });
    throw new Error('ไม่รู้จักคำสั่ง ' + b.action);
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return json_({ ok: true, service: 'BCNB-SMS upload' });
}

/** รันครั้งเดียวในหน้าแก้โค้ด เพื่ออนุญาตสิทธิ์ Drive / UrlFetch */
function authorize_once() {
  Logger.log(JSON.stringify(folders_()));
  Logger.log(DriveApp.getRootFolder().getName());
}
