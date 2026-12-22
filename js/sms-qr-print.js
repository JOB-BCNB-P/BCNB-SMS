/* sms-qr-print.js — เมนู "พิมพ์ป้าย QR" สำหรับติดหน้าชั้นวาง (พิมพ์หลายรายการพร้อมกัน)
 * - เลือกคลัง → กรองตามที่เก็บ/หมวดหมู่/ค้นหา → ติ๊กทีละรายการ หรือ "เลือกทั้งชั้น"
 * - 3 ขนาดป้าย: ป้ายชั้นวาง (ใหญ่) / มาตรฐาน / สติกเกอร์เล็ก · กำหนดจำนวนป้ายต่อรายการได้
 * - แยกหน้าตามที่เก็บ + หัวชั้นวาง · ดูตัวอย่างก่อนพิมพ์ · ใช้ได้เฉพาะผู้มีสิทธิ์จัดการคลังนั้น
 */
(function () {
  'use strict';
  var MOD = {
    office:  { name: 'วัสดุสำนักงาน', color: '#2e6bf0', stock: 'manuLi5' },
    medsci:  { name: 'วัสดุวิทยาศาสตร์การแพทย์', color: '#0e9384', stock: 'manuLi23' },
    nondrug: { name: 'เวชภัณฑ์ที่ไม่ใช่ยา', color: '#c4320a', stock: 'manuLi33' }
  };
  var SIZES = {
    lg: { name: 'ป้ายชั้นวาง (ใหญ่)', cols: 2, rows: 5, qr: 34, pic: 30, cell: 8, nm: 15, desc: '2 × 5 = 10 ป้าย/หน้า · อ่านง่ายจากระยะไกล' },
    md: { name: 'มาตรฐาน', cols: 3, rows: 8, qr: 22, pic: 19, cell: 6, nm: 11.5, desc: '3 × 8 = 24 ป้าย/หน้า' },
    sm: { name: 'สติกเกอร์เล็ก', cols: 4, rows: 10, qr: 16, pic: 13, cell: 5, nm: 9, desc: '4 × 10 = 40 ป้าย/หน้า · แปะกล่อง/ตัวสินค้า' }
  };
  var NOLOC = '(ไม่ระบุที่เก็บ)';
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var S = { mod: 'office', sel: {}, q: '', cat: '', loc: '', size: 'lg',
    opt: { name: true, loc: true, unit: true, price: false, pic: true, head: true, split: true } };
  try { var saved = JSON.parse(localStorage.getItem('smsQrPrint2') || '{}'); if (saved.size) S.size = saved.size; if (saved.opt) Object.assign(S.opt, saved.opt); } catch (e) {}
  var save = function () { try { localStorage.setItem('smsQrPrint2', JSON.stringify({ size: S.size, opt: S.opt })); } catch (e) {} };

  var allRows = function () { try { return rawDataMaterial || []; } catch (e) { return []; } };
  var can = function (mod) { var el = document.getElementById(MOD[mod].stock); return !!el && el.style.display !== 'none'; };
  var rowsOf = function (mod) { return allRows().filter(function (r) { return (MOD[r[14]] ? r[14] : 'office') === mod; }); };
  var locOf = function (r) { return String(r[8] || '').trim() || NOLOC; };
  var sel = function () { return S.sel[S.mod] || (S.sel[S.mod] = {}); };
  var byLocThenId = function (a, b) {
    var la = locOf(a), lb = locOf(b);
    if (la !== lb) return la === NOLOC ? 1 : lb === NOLOC ? -1 : la.localeCompare(lb, 'th', { numeric: true });
    return String(a[0]).localeCompare(String(b[0]), 'th', { numeric: true });
  };

  // ---------- ป้าย ----------
  var CSS = function (sz) {
    var z = SIZES[sz];
    return '.qsheet{display:grid;gap:3mm;grid-template-columns:repeat(' + z.cols + ',1fr)}' +
      '.qhead{grid-column:1/-1;font:700 13pt Sarabun,Prompt,sans-serif;color:#111;border-bottom:2px solid #111;padding:1mm 0;margin-top:1mm}' +
      '.qlbl{display:flex;gap:2.5mm;align-items:center;border:1px dashed #9aa4b2;border-radius:2mm;padding:2.5mm;break-inside:avoid;page-break-inside:avoid;background:#fff;color:#111;overflow:hidden}' +
      '.qlbl .qr{width:' + z.qr + 'mm;height:' + z.qr + 'mm;image-rendering:pixelated;flex-shrink:0}' +
      '.qlbl .pic{width:' + z.pic + 'mm;height:' + z.pic + 'mm;object-fit:contain;object-position:center;padding:.6mm;box-sizing:border-box;border-radius:1.5mm;flex-shrink:0;border:1px solid #e3e7ee;background:#fff}' +
      '.qlbl .tx{min-width:0;font-family:Sarabun,Prompt,sans-serif;line-height:1.22}' +
      '.qlbl .nm{font-weight:700;font-size:' + z.nm + 'pt;overflow:hidden;display:-webkit-box;-webkit-line-clamp:' + (sz === 'sm' ? 2 : 3) + ';-webkit-box-orient:vertical}' +
      '.qlbl .id{font-size:' + (z.nm * 0.72).toFixed(1) + 'pt}.qlbl .sm{font-size:' + (z.nm * 0.66).toFixed(1) + 'pt;color:#444}' +
      '.qlbl .md{display:inline-block;margin-top:.8mm;font-size:' + (z.nm * 0.56).toFixed(1) + 'pt;border:1px solid;border-radius:3mm;padding:0 1.6mm}' +
      '.qlbl .hn{font-size:' + (z.nm * 0.52).toFixed(1) + 'pt;color:#666;margin-top:.6mm}' +
      '.qbreak{grid-column:1/-1;break-after:page;page-break-after:always;height:0}';
  };
  var label = function (r) {
    var z = SIZES[S.size], o = S.opt, m = MOD[r[14]] || MOD.office;
    return '<div class="qlbl">' +
      '<img class="qr" src="' + smsQr.dataUrl(smsQr.url(r[0]), z.cell) + '" alt="">' +
      (o.pic && r[12] ? '<img class="pic" src="' + esc(r[12]) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.visibility=\'hidden\'">' : '') +
      '<div class="tx">' +
        (o.name ? '<div class="nm">' + esc(r[2]) + '</div>' : '') +
        '<div class="id">' + esc(r[0]) + (o.unit && r[4] ? ' · ' + esc(r[4]) : '') + '</div>' +
        (o.loc && S.size !== 'sm' && r[8] ? '<div class="sm">📍 ' + esc(r[8]) + '</div>' : '') +
        (o.price && r[5] !== '' ? '<div class="sm">ราคา ' + esc(r[5]) + ' บาท</div>' : '') +
        (S.size !== 'sm' ? '<div class="md" style="border-color:' + m.color + ';color:' + m.color + '">' + esc(m.name) + '</div>' : '') +
        (S.size === 'lg' ? '<div class="hn">📱 สแกนเพื่อดูยอดคงเหลือ / เบิก</div>' : '') +
      '</div></div>';
  };
  /** รายการที่เลือก → html ทั้งแผ่น (เรียงตามที่เก็บ) */
  var sheetHtml = function (limit) {
    var chosen = rowsOf(S.mod).filter(function (r) { return sel()[r[0]]; }).sort(byLocThenId);
    var html = '', lastLoc = null, count = 0, first = true;
    for (var i = 0; i < chosen.length; i++) {
      var r = chosen[i], loc = locOf(r);
      if (loc !== lastLoc) {
        if (S.opt.split && !first) html += '<div class="qbreak"></div>';
        if (S.opt.head) html += '<div class="qhead">📍 ' + esc(loc) + '</div>';
        lastLoc = loc; first = false;
      }
      var n = Math.max(1, Math.min(99, parseInt(sel()[r[0]], 10) || 1));
      for (var k = 0; k < n; k++) {
        if (limit && count >= limit) return { html: html, n: chosen.length };
        html += label(r); count++;
      }
    }
    return { html: html, n: chosen.length };
  };
  var totals = function () {
    var chosen = rowsOf(S.mod).filter(function (r) { return sel()[r[0]]; });
    var labels = 0, groups = {}, z = SIZES[S.size], per = z.cols * z.rows, pages = 0;
    chosen.forEach(function (r) {
      var n = Math.max(1, parseInt(sel()[r[0]], 10) || 1); labels += n;
      var g = locOf(r); groups[g] = (groups[g] || 0) + n;
    });
    if (S.opt.split) Object.keys(groups).forEach(function (g) { pages += Math.ceil(groups[g] / per); });
    else pages = Math.ceil(labels / per);
    return { items: chosen.length, labels: labels, pages: pages };
  };

  // ---------- หน้าจอ ----------
  var ensure = function () {
    if (document.getElementById('qrPrintModal')) return;
    var d = document.createElement('div');
    d.innerHTML =
      '<div class="modal fade" id="qrPrintModal" tabindex="-1" aria-hidden="true"><div class="modal-dialog modal-xl modal-fullscreen-lg-down modal-dialog-scrollable">' +
      '<div class="modal-content border-0">' +
        '<div class="modal-header py-2 flex-wrap gap-2">' +
          '<h5 class="modal-title mb-0" style="color:var(--bs-blue);font-weight:700">🏷️ พิมพ์ป้าย QR ติดชั้นวาง</h5>' +
          '<div id="qpMods" class="d-flex gap-1 flex-wrap ms-md-3"></div>' +
          '<button type="button" class="btn close-button btn-sm ms-auto" data-bs-dismiss="modal"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>' +
        '<div class="modal-body p-2 p-md-3"><div class="row g-3">' +
          '<div class="col-lg-7"><div class="card border-0 shadow-sm h-100"><div class="card-body p-2 p-md-3">' +
            '<div class="d-flex flex-wrap gap-2 mb-2">' +
              '<input type="search" id="qpSearch" class="form-control form-control-sm" style="max-width:220px" placeholder="🔍 ค้นหารหัส/ชื่อ">' +
              '<select id="qpLoc" class="form-select form-select-sm" style="max-width:200px"></select>' +
              '<select id="qpCat" class="form-select form-select-sm" style="max-width:180px"></select>' +
            '</div>' +
            '<div class="d-flex flex-wrap gap-2 align-items-center mb-2" style="font-size:13px">' +
              '<button class="btn btn-sm upload-button" onclick="smsQrPrint._all(true)">☑️ เลือกทั้งหมดที่แสดง</button>' +
              '<button class="btn btn-sm clear-button" onclick="smsQrPrint._all(false)">ล้างที่เลือก</button>' +
              '<span class="text-muted ms-auto" id="qpShown"></span>' +
            '</div>' +
            '<div id="qpList" style="max-height:62vh;overflow:auto"></div>' +
          '</div></div></div>' +
          '<div class="col-lg-5"><div class="card border-0 shadow-sm"><div class="card-body p-2 p-md-3">' +
            '<div class="fw-bold mb-2">รูปแบบป้าย</div><div id="qpSizes" class="d-grid gap-2 mb-3"></div>' +
            '<div class="fw-bold mb-1">แสดงบนป้าย</div><div id="qpOpts" class="d-flex flex-wrap gap-3 mb-3" style="font-size:14px"></div>' +
            '<div class="rounded-3 p-2 mb-2 text-center" style="background:var(--bs-tertiary-bg)" id="qpSum"></div>' +
            '<button class="btn save-button w-100 mb-2" onclick="smsQrPrint._print()"><i class="fa-solid fa-print"></i> พิมพ์ป้าย</button>' +
            '<div class="text-muted mb-1" style="font-size:12px">ตัวอย่าง (บางส่วน)</div>' +
            '<div id="qpPreview" class="border rounded-3 p-2" style="background:#fff;max-height:42vh;overflow:auto"></div>' +
          '</div></div></div>' +
        '</div></div>' +
      '</div></div></div>';
    document.body.appendChild(d.firstChild);
    var deb;
    document.getElementById('qpSearch').addEventListener('input', function (e) { clearTimeout(deb); deb = setTimeout(function () { S.q = e.target.value.trim().toLowerCase(); list(); }, 150); });
    document.getElementById('qpLoc').addEventListener('change', function (e) { S.loc = e.target.value; list(); });
    document.getElementById('qpCat').addEventListener('change', function (e) { S.cat = e.target.value; list(); });
  };

  var shown = function () {
    return rowsOf(S.mod).filter(function (r) {
      if (S.loc && locOf(r) !== S.loc) return false;
      if (S.cat && r[1] !== S.cat) return false;
      if (S.q && (String(r[0]) + ' ' + r[2] + ' ' + (r[8] || '')).toLowerCase().indexOf(S.q) < 0) return false;
      return true;
    }).sort(byLocThenId);
  };

  var mods = function () {
    document.getElementById('qpMods').innerHTML = Object.keys(MOD).filter(can).map(function (k) {
      var on = k === S.mod;
      return '<button class="btn btn-sm" style="border:1px solid ' + MOD[k].color + ';' + (on ? 'background:' + MOD[k].color + ';color:#fff' : 'color:' + MOD[k].color) +
        '" onclick="smsQrPrint._mod(\'' + k + '\')">' + esc(MOD[k].name) + '</button>';
    }).join('');
  };
  var filters = function () {
    var rs = rowsOf(S.mod), locs = {}, cats = {};
    rs.forEach(function (r) { locs[locOf(r)] = (locs[locOf(r)] || 0) + 1; if (r[1]) cats[r[1]] = 1; });
    var lk = Object.keys(locs).sort(function (a, b) { return a === NOLOC ? 1 : b === NOLOC ? -1 : a.localeCompare(b, 'th', { numeric: true }); });
    if (S.loc && !locs[S.loc]) S.loc = '';
    if (S.cat && !cats[S.cat]) S.cat = '';
    document.getElementById('qpLoc').innerHTML = '<option value="">📍 ทุกที่เก็บ (' + lk.length + ')</option>' +
      lk.map(function (l) { return '<option value="' + esc(l) + '"' + (l === S.loc ? ' selected' : '') + '>' + esc(l) + ' (' + locs[l] + ')</option>'; }).join('');
    document.getElementById('qpCat').innerHTML = '<option value="">🗂️ ทุกหมวดหมู่</option>' +
      Object.keys(cats).sort().map(function (c) { return '<option' + (c === S.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
  };

  var LOCKEYS = [];
  var list = function () {
    var rs = shown(), html = '', last = null, s = sel();
    LOCKEYS = [];
    document.getElementById('qpShown').textContent = 'แสดง ' + rs.length + ' รายการ';
    if (!rs.length) html = '<div class="text-center text-muted p-4">ไม่พบรายการ</div>';
    rs.forEach(function (r) {
      var loc = locOf(r);
      if (loc !== last) {
        var inLoc = rs.filter(function (x) { return locOf(x) === loc; });
        var all = inLoc.every(function (x) { return s[x[0]]; });
        html += '<div class="d-flex align-items-center gap-2 px-2 py-1 mt-2 rounded-2" style="background:var(--bs-tertiary-bg);position:sticky;top:0;z-index:1">' +
          '<input type="checkbox" class="form-check-input m-0" ' + (all ? 'checked' : '') + ' onchange="smsQrPrint._loc(' + (LOCKEYS.push(loc) - 1) + ',this.checked)">' +
          '<span class="fw-bold" style="font-size:14px">📍 ' + esc(loc) + '</span>' +
          '<span class="text-muted ms-auto" style="font-size:12px">เลือกทั้งชั้น · ' + inLoc.length + ' รายการ</span></div>';
        last = loc;
      }
      var on = !!s[r[0]];
      html += '<label class="d-flex align-items-center gap-2 px-2 py-1 border-bottom" style="cursor:pointer;' + (on ? 'background:rgba(46,107,240,.06)' : '') + '">' +
        '<input type="checkbox" class="form-check-input m-0 flex-shrink-0" ' + (on ? 'checked' : '') + ' onchange="smsQrPrint._tog(\'' + esc(r[0]) + '\',this.checked)">' +
        '<img src="' + esc(r[12]) + '" alt="" loading="lazy" class="rounded-2 flex-shrink-0" style="width:34px;height:34px;object-fit:contain;background:#fff;border:1px solid var(--bs-border-color)">' +
        '<span class="flex-grow-1" style="min-width:0;font-size:14px;line-height:1.25"><b>' + esc(r[0]) + '</b> ' + esc(r[2]) +
          '<br><small class="text-muted">' + esc(r[1]) + ' · คงเหลือ ' + esc(r[3]) + ' ' + esc(r[4]) + (r[13] !== 'TRUE' ? ' · ⚠️ ปิดใช้งาน' : '') + '</small></span>' +
        (on ? '<span class="d-flex align-items-center gap-1 flex-shrink-0" onclick="event.preventDefault()" style="font-size:12px">×' +
          '<input type="number" min="1" max="99" value="' + (parseInt(s[r[0]], 10) || 1) + '" class="form-control form-control-sm text-center" style="width:56px" ' +
          'onclick="event.stopPropagation()" onchange="smsQrPrint._n(\'' + esc(r[0]) + '\',this.value)" title="จำนวนป้าย"></span>' : '') +
        '</label>';
    });
    document.getElementById('qpList').innerHTML = html;
    summary();
  };

  var side = function () {
    document.getElementById('qpSizes').innerHTML = Object.keys(SIZES).map(function (k) {
      var z = SIZES[k], on = k === S.size;
      return '<label class="d-flex gap-2 align-items-center p-2 rounded-3" style="cursor:pointer;border:2px solid ' + (on ? 'var(--bs-blue)' : 'var(--bs-border-color)') + '">' +
        '<input type="radio" name="qpSize" class="form-check-input m-0" ' + (on ? 'checked' : '') + ' onchange="smsQrPrint._size(\'' + k + '\')">' +
        '<span><b>' + z.name + '</b><br><small class="text-muted">' + z.desc + '</small></span></label>';
    }).join('');
    var opts = [['name', 'ชื่อรายการ'], ['loc', 'ที่เก็บ'], ['unit', 'หน่วยนับ'], ['price', 'ราคา'], ['pic', 'รูปรายการ'], ['head', 'หัวชั้นวาง'], ['split', 'แยกหน้าตามที่เก็บ']];
    document.getElementById('qpOpts').innerHTML = opts.map(function (o) {
      return '<label class="form-check m-0"><input type="checkbox" class="form-check-input" ' + (S.opt[o[0]] ? 'checked' : '') +
        ' onchange="smsQrPrint._opt(\'' + o[0] + '\',this.checked)"> ' + o[1] + '</label>';
    }).join('');
  };

  var prevTimer;
  var summary = function () {
    var t = totals();
    document.getElementById('qpSum').innerHTML = t.items
      ? '<b>' + t.items + '</b> รายการ · <b>' + t.labels + '</b> ป้าย · ประมาณ <b>' + t.pages + '</b> หน้า A4'
      : '<span class="text-muted">ยังไม่ได้เลือกรายการ — ติ๊กรายการด้านซ้าย หรือกด "เลือกทั้งชั้น"</span>';
    clearTimeout(prevTimer);
    prevTimer = setTimeout(function () {
      var r = sheetHtml(12);
      var box = document.getElementById('qpPreview');
      box.innerHTML = r.n
        ? '<style>' + CSS(S.size) + '#qpPreview .qbreak{border-top:2px dashed #c3cbd8;height:0;margin:2mm 0}</style>' +
          '<div class="qsheet" id="qpSheet" style="width:194mm">' + r.html + '</div>'
        : '<div class="text-center text-muted p-3" style="font-size:13px">ตัวอย่างป้ายจะแสดงที่นี่</div>';
      // ย่อทั้งแผ่น A4 ให้พอดีกรอบตัวอย่าง (สัดส่วนเหมือนตอนพิมพ์จริง)
      var sh = document.getElementById('qpSheet');
      if (sh) sh.style.zoom = Math.min(1, (box.clientWidth - 18) / sh.offsetWidth).toFixed(3);
    }, 120);
  };

  var print = function () {
    var t = totals();
    if (!t.items) { createToast('⚠️ กรุณาเลือกรายการที่ต้องการพิมพ์', 0); return; }
    var w = window.open('', '_blank');
    if (!w) { createToast('⚠️ เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต Pop-up', 0); return; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>ป้าย QR — ' + esc(MOD[S.mod].name) + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet">' +
      '<style>@page{size:A4;margin:8mm}body{margin:0}' + CSS(S.size) + '</style></head><body>' +
      '<div class="qsheet">' + sheetHtml(0).html + '</div>' +
      '<script>(function(){var go=function(){setTimeout(function(){window.print()},300)};' +
      'var im=[].slice.call(document.images),n=im.length,t=setTimeout(go,8000);if(!n){clearTimeout(t);return window.onload=go;}' +
      'var one=function(){if(--n<=0){clearTimeout(t);go();}};im.forEach(function(i){if(i.complete)one();else{i.onload=one;i.addEventListener(\'error\',one);}});})()<\/script></body></html>');
    w.document.close();
  };

  /** พิมพ์ทันทีตามรูปแบบที่ตั้งไว้ล่าสุด (ใช้กับปุ่มพิมพ์ป้ายของรายการเดียว) */
  var printIds = function (ids) {
    var rs = allRows().filter(function (r) { return ids.indexOf(r[0]) > -1; });
    if (!rs.length) { createToast('⚠️ ไม่พบรายการ', 0); return; }
    var keep = { mod: S.mod, sel: S.sel[rs[0][14] || 'office'] };
    S.mod = MOD[rs[0][14]] ? rs[0][14] : 'office';
    S.sel[S.mod] = {}; rs.forEach(function (r) { S.sel[S.mod][r[0]] = 1; });
    print();
    S.sel[S.mod] = keep.sel || {}; S.mod = keep.mod;
  };

  var open = function (mod, preselect) {
    var ok = Object.keys(MOD).filter(can);
    if (!ok.length) { createToast('⚠️ คุณไม่มีสิทธิ์จัดการคลังวัสดุ', 0); return; }
    S.mod = ok.indexOf(mod) > -1 ? mod : (ok.indexOf(typeof currentModule !== 'undefined' ? currentModule : '') > -1 ? currentModule : ok[0]);
    if (preselect && preselect.length) { S.sel[S.mod] = {}; preselect.forEach(function (id) { S.sel[S.mod][id] = 1; }); }
    ensure(); mods(); filters(); side(); list();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('qrPrintModal')).show();
  };

  /** ซ่อน/แสดงเมนู "พิมพ์ป้าย QR" ตามสิทธิ์จัดการคลังของแต่ละคลัง */
  var syncMenu = function () {
    document.querySelectorAll('[data-qr-for]').forEach(function (li) {
      var src = document.getElementById(li.dataset.qrFor);
      li.style.display = (src && src.style.display !== 'none') ? 'block' : 'none';
    });
  };

  window.smsQrPrint = {
    open: open, syncMenu: syncMenu, printIds: printIds,
    _mod: function (k) { S.mod = k; S.loc = ''; S.cat = ''; mods(); filters(); list(); },
    _tog: function (id, on) { if (on) sel()[id] = sel()[id] || 1; else delete sel()[id]; list(); },
    _n: function (id, v) { sel()[id] = Math.max(1, Math.min(99, parseInt(v, 10) || 1)); summary(); },
    _loc: function (i, on) { var loc = LOCKEYS[i]; shown().forEach(function (r) { if (locOf(r) === loc) { if (on) sel()[r[0]] = sel()[r[0]] || 1; else delete sel()[r[0]]; } }); list(); },
    _all: function (on) { if (on) shown().forEach(function (r) { sel()[r[0]] = sel()[r[0]] || 1; }); else S.sel[S.mod] = {}; list(); },
    _size: function (k) { S.size = k; save(); side(); summary(); },
    _opt: function (k, v) { S.opt[k] = v; save(); summary(); },
    _print: print
  };
})();
