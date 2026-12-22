#!/usr/bin/env python3
"""build.py — รวมไฟล์ใน src/ เป็น index.html สำหรับ GitHub Pages
ใช้:  python build.py   (แก้ไฟล์ใน src/ แล้วรันใหม่ทุกครั้ง)"""
import re, pathlib, time
ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / 'src'
MAP = {
    'CS/css': 'css.html', 'CS/darkmode': 'DarkMode.html', 'JS/JavaScript': 'JavaScript.html',
    'page/00_FormLogin': 'FormLogin.html', 'page/01_Home': 'Home.html', 'page/02_MaterialDB': 'MaterialDB.html',
    'page/03_MaterialApp': 'MaterialApp.html', 'page/04_Report': 'Report.html',
    'page/05_ManageMaterialDB': 'ManageMaterialDB.html', 'page/06_Users': 'Users.html',
    'page/Modal': 'Modal.html', 'page/Navbar': 'Navbar.html', 'page/Register': 'Register_page.html',
    'page/Setting': 'Setting.html', 'page/Sidebar': 'Sidebar.html',
}
ver = time.strftime('%Y%m%d%H%M')
html = (SRC / 'Index.html').read_text(encoding='utf-8')
html = re.sub(r"<\?!=\s*include\s*\('([^']+)'\)\s*\?>",
              lambda m: (SRC / MAP[m.group(1)]).read_text(encoding='utf-8'), html)
if re.search(r'<\?', html):
    raise SystemExit('ยังมี scriptlet <? ?> ค้างอยู่')
head = ('  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>\n'
        f'  <script src="js/config.js?v={ver}"></script>\n'
        f'  <script src="js/sms-api.js?v={ver}"></script>\n'
        '  <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"></script>\n'
        f'  <script src="js/sms-qr.js?v={ver}"></script>\n'
        f'  <script src="js/sms-qr-print.js?v={ver}"></script>\n'
        f'  <script src="js/sms-list-print.js?v={ver}"></script>\n')
html = html.replace('</title>', '</title>\n' + head, 1)
(ROOT / 'index.html').write_text(html, encoding='utf-8')
print('index.html', len(html.splitlines()), 'lines')
