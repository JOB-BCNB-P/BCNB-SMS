/* sms-list-print.js — พิมพ์รายการวัสดุ (ชื่อรายการ + จำนวนคงเหลือ) ของคลังที่เปิดอยู่
 * ใช้ได้ทั้ง 3 คลัง: วัสดุสำนักงาน / วัสดุวิทยาศาสตร์การแพทย์ / เวชภัณฑ์ที่ไม่ใช่ยา
 * เรียกจากหน้า "จัดการคลังวัสดุ": smsListPrint.open()
 * แถวข้อมูล (allDataMaterial): [0 รหัส, 1 หมวด, 2 ชื่อ, 3 จำนวน, 4 หน่วย, 5 ราคา, 6 ขั้นต่ำ, 7 ขั้นสูง,
 *                             8 สถานที่, 9 รายละเอียด, 10 หมดอายุ, 11 อัปเดต, 12 รูป, 13 สถานะ, 14 คลัง] */
(function () {
  var KEY = 'smsListPrint1';
  var MOD = {
    office: { name: 'วัสดุสำนักงาน', color: '#1d4ed8' },
    medsci: { name: 'วัสดุวิทยาศาสตร์การแพทย์', color: '#0e9384' },
    nondrug: { name: 'เวชภัณฑ์ที่ไม่ใช่ยา', color: '#c4320a' }
  };
  var DEF = { scope: 'all', inactive: false, group: false, price: false, loc: false, count: true, note: false, sign: true, zero: true };
  var S = Object.assign({}, DEF);
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isNaN(n) ? null : n; }
  function fmt(n, d) { return n == null ? '' : n.toLocaleString('th-TH', { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 2 : d }); }
  function mod() { return (typeof currentModule !== 'undefined' && MOD[currentModule]) ? currentModule : 'office'; }
  function all() { return (typeof allDataMaterial !== 'undefined' ? allDataMaterial : []) || []; }
  function selectedIds() {
    try { if (typeof updateSelectedCodes === 'function') updateSelectedCodes(); } catch (e) { }
    return (typeof selectedMaterialCodes !== 'undefined' && selectedMaterialCodes) ? Array.from(selectedMaterialCodes) : [];
  }
  function searchText() { var el = document.getElementById('searchMaterial_DB'); return el ? el.value.trim() : ''; }
  function filtered() { return (typeof filteredMgrMaterial !== 'undefined' && filteredMgrMaterial) ? filteredMgrMaterial : all(); }

  function rows() {
    var base = S.scope === 'selected' ? (function () { var ids = selectedIds(); return all().filter(function (r) { return ids.indexOf(r[0]) >= 0; }); })()
      : S.scope === 'search' ? filtered() : all();
    return base.filter(function (r) {
      if (!S.inactive && String(r[13]).toUpperCase() === 'FALSE') return false;
      if (!S.zero && (num(r[3]) || 0) === 0) return false;
      return true;
    }).slice().sort(function (a, b) { return String(a[0]).localeCompare(String(b[0]), 'en', { numeric: true }); });
  }

  // ---------- หน้าต่างตั้งค่า ----------
  function ensureModal() {
    if (document.getElementById('smsListPrintModal')) return;
    var css = document.createElement('style');
    css.textContent = '#smsListPrintModal .lp-opt{display:flex;align-items:center;gap:.5rem;padding:.35rem 0}' +
      '#smsListPrintModal .lp-seg{display:flex;flex-wrap:wrap;gap:.4rem}#smsListPrintModal .lp-seg label{flex:1 1 auto;min-width:7.5rem;border:1px solid var(--bs-border-color);border-radius:.6rem;padding:.45rem .7rem;cursor:pointer;text-align:center;font-size:.9rem}' +
      '#smsListPrintModal .lp-seg input{display:none}#smsListPrintModal .lp-seg input:checked+span{font-weight:700}#smsListPrintModal .lp-seg label:has(input:checked){border-color:var(--lp-k);background:color-mix(in srgb,var(--lp-k) 12%,transparent)}' +
      '#smsListPrintModal .lp-seg label.disabled{opacity:.45;pointer-events:none}#smsListPrintModal .lp-sum{border-radius:.6rem;background:var(--bs-tertiary-bg);padding:.6rem .8rem;font-size:.9rem}';
    document.head.appendChild(css);
    var d = document.createElement('div');
    d.innerHTML =
      '<div class="modal fade" id="smsListPrintModal" tabindex="-1" aria-hidden="true"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 rounded-4">' +
      '<div class="modal-header"><h6 class="modal-title fw-bold">🖨️ พิมพ์รายการวัสดุ — <span id="lpMod"></span></h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>' +
      '<div class="modal-body">' +
      '<div class="small text-muted mb-1">รายการที่จะพิมพ์</div><div class="lp-seg mb-3" id="lpScope">' +
      '<label><input type="radio" name="lpScope" value="all"><span>ทั้งหมด</span></label>' +
      '<label><input type="radio" name="lpScope" value="selected"><span>ที่เลือก (<b id="lpSelN">0</b>)</span></label>' +
      '<label><input type="radio" name="lpScope" value="search"><span>ตามผลค้นหา</span></label></div>' +
      '<div class="small text-muted mb-1">คอลัมน์เพิ่มเติม (ชื่อรายการ จำนวน หน่วยนับ พิมพ์เสมอ)</div>' +
      '<div class="row g-0"><div class="col-6">' +
      '<label class="lp-opt"><input class="form-check-input m-0" type="checkbox" data-k="count"> ช่องตรวจนับจริง</label>' +
      '<label class="lp-opt"><input class="form-check-input m-0" type="checkbox" data-k="note"> ช่องหมายเหตุ</label>' +
      '<label class="lp-opt"><input class="form-check-input m-0" type="checkbox" data-k="price"> ราคา/หน่วย และมูลค่า</label>' +
      '<label class="lp-opt"><input class="form-check-input m-0" type="checkbox" data-k="loc"> สถานที่จัดเก็บ</label>' +
      '</div><div class="col-6">' +
      '<label class="lp-opt"><input class="form-check-input m-0" type="checkbox" data-k="group"> แยกตามหมวดหมู่</label>' +
      '<label class="lp-opt"><input class="form-check-input m-0" type="checkbox" data-k="zero"> รวมรายการที่คงเหลือ 0</label>' +
      '<label class="lp-opt"><input class="form-check-input m-0" type="checkbox" data-k="inactive"> รวมรายการที่ปิดใช้งาน</label>' +
      '<label class="lp-opt"><input class="form-check-input m-0" type="checkbox" data-k="sign"> ช่องลงชื่อท้ายเอกสาร</label>' +
      '</div></div>' +
      '<div class="lp-sum mt-3" id="lpSum"></div></div>' +
      '<div class="modal-footer"><button type="button" class="btn btn-sm clear-button" data-bs-dismiss="modal">ยกเลิก</button>' +
      '<button type="button" class="btn btn-sm save-button" id="lpGo"><i class="fa-solid fa-print"></i> พิมพ์</button></div>' +
      '</div></div></div>';
    document.body.appendChild(d.firstChild);
    var m = document.getElementById('smsListPrintModal');
    m.addEventListener('change', function (e) {
      var t = e.target;
      if (t.name === 'lpScope') S.scope = t.value;
      else if (t.dataset.k) S[t.dataset.k] = t.checked;
      save(); refresh();
    });
    document.getElementById('lpGo').onclick = function () { print(); };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

  function refresh() {
    var m = document.getElementById('smsListPrintModal'), k = mod();
    m.style.setProperty('--lp-k', MOD[k].color);
    document.getElementById('lpMod').textContent = MOD[k].name;
    var nSel = selectedIds().length, hasQ = !!searchText();
    document.getElementById('lpSelN').textContent = nSel;
    var lab = m.querySelectorAll('#lpScope label');
    lab[1].classList.toggle('disabled', !nSel); lab[2].classList.toggle('disabled', !hasQ);
    if ((S.scope === 'selected' && !nSel) || (S.scope === 'search' && !hasQ)) S.scope = 'all';
    m.querySelectorAll('input[name=lpScope]').forEach(function (i) { i.checked = i.value === S.scope; });
    m.querySelectorAll('input[data-k]').forEach(function (i) { i.checked = !!S[i.dataset.k]; });
    var r = rows(), zero = r.filter(function (x) { return (num(x[3]) || 0) === 0; }).length;
    document.getElementById('lpSum').innerHTML = 'จะพิมพ์ <b>' + r.length + '</b> รายการ' + (zero ? ' · คงเหลือ 0 จำนวน ' + zero + ' รายการ' : '') +
      (S.scope === 'search' ? '<br><span class="text-muted">คำค้น: “' + esc(searchText()) + '”</span>' : '');
    document.getElementById('lpGo').disabled = !r.length;
  }

  function open() {
    ensureModal(); refresh();
    var el = document.getElementById('smsListPrintModal');
    if (el.parentNode !== document.body) document.body.appendChild(el);
    bootstrap.Modal.getOrCreateInstance(el).show();
  }

  // ---------- เอกสารพิมพ์ ----------
  function docHtml() {
    var k = mod(), list = rows(), now = new Date();
    var org = (typeof systemData !== 'undefined' && systemData && systemData.nameThai) || '';
    var dt = now.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }) + ' เวลา ' +
      now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.';
    var cols = ['<th style="width:9mm">ลำดับ</th>', '<th style="width:20mm">รหัส</th>', '<th>ชื่อรายการ</th>', '<th style="width:20mm">คงเหลือ</th>', '<th style="width:16mm">หน่วยนับ</th>'];
    if (S.price) cols.push('<th style="width:20mm">ราคา/หน่วย</th>', '<th style="width:23mm">มูลค่า (บาท)</th>');
    if (S.loc) cols.push('<th style="width:32mm">สถานที่จัดเก็บ</th>');
    if (S.count) cols.push('<th style="width:20mm">ตรวจนับจริง</th>');
    if (S.note) cols.push('<th style="width:28mm">หมายเหตุ</th>');
    var nc = cols.length, total = 0, body = '', i = 0, lastCat = null;
    var groups = S.group ? list.slice().sort(function (a, b) {
      return String(a[1]).localeCompare(String(b[1]), 'th') || String(a[0]).localeCompare(String(b[0]), 'en', { numeric: true });
    }) : list;
    groups.forEach(function (r) {
      if (S.group && r[1] !== lastCat) {
        lastCat = r[1];
        var n = groups.filter(function (x) { return x[1] === lastCat; }).length;
        body += '<tr class="cat"><td colspan="' + nc + '">' + esc(lastCat || 'ไม่ระบุหมวดหมู่') + ' <span>(' + n + ' รายการ)</span></td></tr>';
      }
      i++;
      var q = num(r[3]), p = num(r[5]), v = (q != null && p != null) ? q * p : null;
      if (v != null) total += v;
      var off = String(r[13]).toUpperCase() === 'FALSE';
      body += '<tr' + ((q || 0) <= 0 ? ' class="z"' : '') + '><td class="c">' + i + '</td><td class="c id">' + esc(r[0]) + '</td>' +
        '<td>' + esc(r[2]) + (off ? ' <small>(ปิดใช้งาน)</small>' : '') + '</td>' +
        '<td class="r b">' + (q == null ? esc(r[3]) : fmt(q)) + '</td><td class="c">' + esc(r[4]) + '</td>' +
        (S.price ? '<td class="r">' + fmt(p, 2) + '</td><td class="r">' + fmt(v, 2) + '</td>' : '') +
        (S.loc ? '<td class="s">' + esc(r[8]) + '</td>' : '') +
        (S.count ? '<td></td>' : '') + (S.note ? '<td></td>' : '') + '</tr>';
    });
    var foot = '<tr class="ft"><td colspan="' + (S.price ? 6 : nc) + '">รวมทั้งสิ้น ' + list.length + ' รายการ</td>' +
      (S.price ? '<td class="r">' + fmt(total, 2) + '</td>' + (nc > 7 ? '<td colspan="' + (nc - 7) + '"></td>' : '') : '') + '</tr>';
    var sign = S.sign ? '<div class="sign"><div>ลงชื่อ ......................................................... ผู้จัดทำ/ผู้ตรวจนับ<br>(.........................................................)<br>วันที่ ........../........../..........</div>' +
      '<div>ลงชื่อ ......................................................... ผู้ตรวจสอบ<br>(.........................................................)<br>วันที่ ........../........../..........</div></div>' : '';
    return '<!doctype html><html><head><meta charset="utf-8"><title>รายการ' + esc(MOD[k].name) + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet">' +
      '<style>@page{size:A4;margin:12mm 10mm}*{box-sizing:border-box}body{margin:0;font:11pt/1.35 Sarabun,Tahoma,sans-serif;color:#111}' +
      'h1{font-size:15pt;margin:0;text-align:center}.sub{text-align:center;font-size:11pt;margin:1mm 0 4mm}.bar{height:1.2mm;background:' + MOD[k].color + ';margin-bottom:3mm}' +
      'table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{page-break-inside:avoid}' +
      'th,td{border:.25mm solid #555;padding:1.2mm 1.6mm;vertical-align:top}th{background:#eee;font-weight:700;text-align:center;font-size:10.5pt}' +
      '.c{text-align:center}.r{text-align:right}.b{font-weight:700}.id{white-space:nowrap}.s{font-size:9.5pt}td small{color:#666}' +
      'tr.z td.b{color:#b42318}tr.cat td{background:#f6f6f6;font-weight:700}tr.cat span{font-weight:400;color:#555}tr.ft td{font-weight:700;background:#fafafa}' +
      '.sign{display:flex;justify-content:space-around;margin-top:14mm;text-align:center;line-height:2;page-break-inside:avoid}' +
      '.meta{display:flex;justify-content:space-between;font-size:9.5pt;color:#444;margin-bottom:1.5mm}' +
      '@media screen{body{max-width:200mm;margin:8mm auto}}</style></head><body>' +
      '<h1>รายการ' + esc(MOD[k].name) + 'คงเหลือ</h1><div class="sub">' + esc(org) + '</div><div class="bar"></div>' +
      '<div class="meta"><span>ข้อมูล ณ วันที่ ' + dt + '</span><span>จำนวน ' + list.length + ' รายการ</span></div>' +
      '<table><thead><tr>' + cols.join('') + '</tr></thead><tbody>' + body + foot + '</tbody></table>' + sign +
      '<script>(document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){window.print()},250)});<\/script>' +
      '</body></html>';
  }

  function print() {
    if (!rows().length) { createToast('⚠️ ไม่มีรายการให้พิมพ์', 0); return; }
    var w = window.open('', '_blank');
    if (!w) { createToast('⚠️ เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต Pop-up', 0); return; }
    w.document.write(docHtml()); w.document.close();
    var el = document.getElementById('smsListPrintModal');
    if (el) bootstrap.Modal.getOrCreateInstance(el).hide();
  }

  window.smsListPrint = { open: open, print: print, _html: docHtml, _rows: rows, _S: S };
})();
