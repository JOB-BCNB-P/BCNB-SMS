# BCNB-SMS — ระบบบริหารจัดการวัสดุอุปกรณ์สำหรับงานวิชาการ (GitHub Pages + Supabase)

ลิงก์ใช้งาน: https://job-bcnb-p.github.io/BCNB-SMS/

| ส่วน | อยู่ที่ |
|---|---|
| หน้าเว็บ | GitHub Pages (`index.html`, `js/`) |
| เข้าสู่ระบบ | Supabase Auth → Google (เฉพาะ @bcn.ac.th และต้องมีรายชื่อในเมนู "ข้อมูลผู้ใช้งาน") |
| ข้อมูล + สิทธิ์ | Supabase โปรเจกต์ BCNB-SMS — ฟังก์ชัน `sms_api` (ตรวจสิทธิ์ทุกคำสั่งในฐานข้อมูล) |
| รูปวัสดุ/โปรไฟล์/ลายเซ็น | Google Drive โฟลเดอร์เดิม ผ่าน Apps Script "BCNB-SMS Upload" |

## ติดตั้ง (ทำครั้งเดียว)

### 1) ฐานข้อมูล — ✅ ทำแล้ว
`sql/08_web_api.sql` รันใน Supabase แล้ว (ระบบ Apps Script เดิมยังใช้งานได้ตามปกติ)

### 2) ตัวรับอัปโหลดรูปเข้า Google Drive
1. script.google.com → New project ชื่อ **BCNB-SMS Upload** → วางโค้ด `apps-script-upload/Upload.gs`
2. Project Settings → Script Properties
   - `SUPABASE_URL` = `https://gjajgcwqnzbrfbbenaex.supabase.co`
   - `SUPABASE_KEY` = Secret key (`sb_secret_...`) จาก Supabase → Settings → API Keys (ค่าเดียวกับในระบบ Apps Script เดิม)
3. เลือกฟังก์ชัน `authorize_once` → Run → อนุญาต
4. Deploy → New deployment → Web app → **Execute as: Me** · **Who has access: Anyone** → Deploy
5. คัดลอกลิงก์ `/exec` ไปใส่ `UPLOAD_URL` ใน `js/config.js`

### 3) Google Sign-in ใน Supabase
1. Google Cloud Console → Credentials → OAuth Client (ใช้ตัวเดียวกับ AAMS ได้)
   → Authorized redirect URIs เพิ่ม `https://gjajgcwqnzbrfbbenaex.supabase.co/auth/v1/callback`
2. Supabase (โปรเจกต์ BCNB-SMS) → Authentication → Sign In / Providers → **Google** → Enable → ใส่ Client ID / Client Secret → Save
3. Authentication → URL Configuration
   - Site URL = `https://job-bcnb-p.github.io/BCNB-SMS/`
   - Redirect URLs เพิ่ม `https://job-bcnb-p.github.io/BCNB-SMS/`

### 4) GitHub Pages
1. สร้าง repo **BCNB-SMS** ใน JOB-BCNB-P
2. อัปโหลด `index.html`, `.nojekyll`, โฟลเดอร์ `js/` (และ `src/`, `build.py`, `sql/`, `apps-script-upload/` เก็บไว้ได้)
3. Settings → Pages → Branch `main` / root → Save

## แก้ไขหน้าเว็บภายหลัง
แก้ไฟล์ใน `src/` แล้วรัน `python build.py` จะได้ `index.html` ใหม่ → push ขึ้น GitHub
