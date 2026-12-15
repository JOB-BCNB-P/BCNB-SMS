/* config.js — ค่าตั้งค่าของ BCNB-SMS (เป็นข้อมูลสาธารณะ ไม่มีความลับ)
 * SUPABASE_ANON_KEY = Publishable key เท่านั้น (ห้ามใส่ service_role หรือ sb_secret_ เด็ดขาด) */
window.SMS_CONFIG = {
  SUPABASE_URL: 'https://gjajgcwqnzbrfbbenaex.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_QmF9DnR-sXVeH5G4zDv7eQ_UJZXjUTX',
  UPLOAD_URL: 'https://script.google.com/macros/s/AKfycbwPSfseuRstQa9kQTep_ngodN_s_0ivOHEzIzFqgWtBa53NMCOCK3h5kA9yumFXL_-s/exec',   // ← วางลิงก์ /exec ของ Apps Script "BCNB-SMS Upload" (ขั้นตอนที่ 2 ใน README)
  ALLOWED_DOMAIN: 'bcn.ac.th'
};
