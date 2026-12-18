/* sms-qr.js — QR Code ประจำรายการวัสดุ (แทนบาร์โค้ดเดิม)
 * - QR เก็บ "ลิงก์ของรายการ" เช่น https://job-bcnb-p.github.io/BCNB-SMS/?item=A-0001
 *   สแกนด้วยกล้องมือถือธรรมดาก็เปิดระบบได้เลย → เห็นชื่อรายการ + ยอดคงเหลือล่าสุด (ดึงจากฐานข้อมูลตอนสแกน)
 *   → เลือกจำนวน → เบิกได้ทันที
 * - สแกนในระบบ (ปุ่ม 📷) ก็ได้ผลเดียวกัน และยังอ่านบาร์โค้ด/รหัสเดิม (เช่น A-0001) ได้
 * - ป้าย QR พิมพ์ได้ทีละรายการ หรือหลายรายการจากเมนูจัดการคลังวัสดุ
 */
(function () {
  'use strict';

  var MOD = {
    office:  { name: 'วัสดุสำนักงาน', color: '#2e6bf0', req: 'manuLi2', stock: 'manuLi5' },
    medsci:  { name: 'วัสดุวิทยาศาสตร์การแพทย์', color: '#0e9384', req: 'manuLi20', stock: 'manuLi23' },
    nondrug: { name: 'เวชภัณฑ์ที่ไม่ใช่ยา', color: '#c4320a', req: 'manuLi30', stock: 'manuLi33' }
  };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var appUrl = function () {
    return (window.SMS_CONFIG && SMS_CONFIG.APP_URL) || (location.origin + location.pathname);
  };
  var itemUrl = function (id) { return appUrl() + '?item=' + encodeURIComponent(id); };

  /** รูป QR (data URL) — cell = ขนาดจุด (px) */
  var qrDataUrl = function (text, cell) {
    if (typeof window.qrcode !== 'function') return '';
    var q = window.qrcode(0, 'M');
    q.addData(String(text), 'Byte');
    q.make();
    return q.createDataURL(cell || 4, 2);
  };
  var qrImg = function (id, px, cell) {
    var src = qrDataUrl(itemUrl(id), cell || 4);
    if (!src) return '<span class="text-muted" style="font-size:12px">' + esc(id) + '</span>';
    return '<img src="' + src + '" alt="QR ' + esc(id) + '" width="' + px + '" height="' + px +
      '" style="image-rendering:pixelated;display:block">';
  };

  /** แปลงข้อความที่สแกนได้ → รหัสวัสดุ (รองรับลิงก์ QR ใหม่ และรหัส/บาร์โค้ดเดิม) */
  var parseCode = function (text) {
    text = String(text || '').trim();
    var m = text.match(/[?&#]item=([^&#\s]+)/i);
    if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
    return text;
  };

  var rows = function () {
    try { return (typeof rawDataMaterial !== 'undefined' && rawDataMaterial) ? rawDataMaterial : []; } catch (e) { return []; }
  };
  var findItem = function (id) {
    id = String(id || '').trim().toLowerCase();
    return rows().find(function (r) { return String(r[0]).trim().toLowerCase() === id; }) || null;
  };
  var hasMenu = function (menuId) {
    var el = document.getElementById(menuId);
    return !!el && el.style.display !== 'none';
  };
  var parseThaiDate = function (s) {
    var p = String(s || '').split('/').map(Number);
    return (p.length === 3 && p[2]) ? new Date(p[2], p[1] - 1, p[0]) : null;
  };
  var fmt = function (n) {
    var x = parseFloat(n);
    return isNaN(x) ? String(n || '0') : x.toLocaleString('th-TH', { maximumFractionDigits: 2 });
  };

  // ---------- หน้าต่างรายการจากการสแกน ----------
  var ensureModal = function () {
    if (document.getElementById('qrItemModal')) return;
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="modal fade" id="qrItemModal" tabindex="-1" aria-hidden="true">' +
      '<div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 rounded-4 overflow-hidden">' +
      '<div class="modal-body p-0" id="qrItemBody"></div></div></div></div>';
    document.body.appendChild(wrap.firstChild);
  };

  var state = { id: '', qty: 1, max: 1 };

  var render = function () {
    var it = findItem(state.id);
    var body = document.getElementById('qrItemBody');
    if (!it) {
      body.innerHTML = '<div class="p-4 text-center"><div style="font-size:42px">🔍</div>' +
        '<div class="fw-bold mt-2">ไม่พบรายการ "' + esc(state.id) + '"</div>' +
        '<div class="text-muted mt-1" style="font-size:14px">รายการอาจถูกลบ หรือคุณไม่มีสิทธิ์ดูคลังนี้</div>' +
        '<button class="btn btn-sm close-button mt-3" data-bs-dismiss="modal">ปิด</button></div>';
      return;
    }
    var mod = MOD[it[14]] ? it[14] : 'office';
    var m = MOD[mod];
    var qty = parseFloat(it[3]) || 0;
    var min = parseFloat(it[6]);
    var exp = parseThaiDate(it[10]);
    var expired = exp && exp <= new Date();
    var active = it[13] === 'TRUE';
    var low = !isNaN(min) && it[6] !== '' && qty < min;
    var canReq = hasMenu(m.req) && localStorage.getItem('level') !== 'Student';
    var canStock = hasMenu(m.stock);
    var reason = !active ? 'รายการนี้ปิดการเบิกอยู่' : qty <= 0 ? 'คงคลังหมด' : expired ? 'หมดอายุแล้ว' :
      !canReq ? 'คุณไม่มีสิทธิ์เบิกคลัง' + m.name : '';
    state.max = Math.max(1, Math.floor(qty));
    if (state.qty > state.max) state.qty = state.max;

    var chips = '';
    if (!active) chips += '<span class="status warning me-1">⚠️ ไม่พร้อมใช้งาน</span>';
    if (qty <= 0) chips += '<span class="status error me-1">❌ หมดสต็อก</span>';
    else if (low) chips += '<span class="status warning me-1">⬇️ ต่ำกว่าขั้นต่ำ (' + fmt(min) + ')</span>';
    if (expired) chips += '<span class="status error me-1">📅 หมดอายุ ' + esc(it[10]) + '</span>';

    body.innerHTML =
      '<div style="background:' + m.color + ';color:#fff" class="px-3 py-2 d-flex justify-content-between align-items-center">' +
        '<span style="font-size:14px">📦 ' + esc(m.name) + '</span>' +
        '<button type="button" class="btn btn-sm text-white" data-bs-dismiss="modal" aria-label="ปิด"><i class="fa-solid fa-xmark"></i></button>' +
      '</div>' +
      '<div class="p-3">' +
        '<div class="d-flex gap-3 align-items-start">' +
          '<div class="position-relative flex-shrink-0">' +
            '<img src="' + esc(it[12]) + '" alt="" class="rounded-3" style="width:96px;height:96px;object-fit:cover;background:var(--bs-tertiary-bg)">' +
            (canStock ? '<button type="button" class="btn btn-sm position-absolute bottom-0 end-0 m-1 rounded-circle shadow" style="background:#fff;color:#111;width:32px;height:32px;padding:0" onclick="smsQr._photo()" title="ถ่ายรูปรายการ"><i class="fa-solid fa-camera"></i></button>' : '') +
          '</div>' +
          '<div class="flex-grow-1" style="min-width:0">' +
            '<div class="fw-bold" style="font-size:18px;line-height:1.3">' + esc(it[2]) + '</div>' +
            '<div class="text-muted" style="font-size:13px">รหัส ' + esc(it[0]) + ' · ' + esc(it[1]) + '</div>' +
            (it[8] ? '<div class="text-muted" style="font-size:13px">📍 ' + esc(it[8]) + '</div>' : '') +
            '<div class="mt-1">' + chips + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="rounded-3 p-3 mt-3 text-center" style="background:var(--bs-tertiary-bg)">' +
          '<div class="text-muted" style="font-size:13px">คงเหลือ</div>' +
          '<div style="font-size:40px;font-weight:700;line-height:1.1;color:' + (qty <= 0 ? 'var(--bs-red)' : low ? '#dc6803' : m.color) + '">' +
            fmt(qty) + ' <span style="font-size:18px;font-weight:500">' + esc(it[4]) + '</span></div>' +
          '<div class="text-muted" style="font-size:12px">ข้อมูล ณ ' + new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) + '</div>' +
        '</div>' +
        (it[9] ? '<div class="mt-2" style="font-size:13px">' + esc(it[9]) + '</div>' : '') +
        (reason
          ? '<div class="alert alert-light border mt-3 mb-0 text-center" style="font-size:14px">🚫 ' + esc(reason) + '</div>'
          : '<div class="mt-3">' +
              '<div class="d-flex align-items-center justify-content-center gap-2 mb-2">' +
                '<span style="font-size:14px">จำนวนที่เบิก</span>' +
                '<button class="btn btn-sm clear-button" style="width:38px" onclick="smsQr._step(-1)">−</button>' +
                '<input id="qrItemQty" type="number" inputmode="numeric" min="1" max="' + state.max + '" value="' + state.qty + '" ' +
                  'class="form-control form-control-sm text-center" style="width:70px" onchange="smsQr._set(this.value)">' +
                '<button class="btn btn-sm clear-button" style="width:38px" onclick="smsQr._step(1)">+</button>' +
                '<span style="font-size:14px">' + esc(it[4]) + '</span>' +
              '</div>' +
              '<div class="d-flex gap-2">' +
                '<button class="btn upload-button flex-fill" onclick="smsQr._add(false)"><i class="fa-solid fa-cart-plus"></i> เพิ่มในรายการ</button>' +
                '<button class="btn save-button flex-fill" onclick="smsQr._add(true)"><i class="fa-solid fa-check"></i> เบิกเลย</button>' +
              '</div>' +
            '</div>') +
        '<div class="d-flex justify-content-between align-items-center mt-3 pt-2 border-top">' +
          '<div class="d-flex align-items-center gap-2">' + qrImg(it[0], 56, 2) +
            '<span class="text-muted" style="font-size:12px">สแกนอีกครั้งเพื่อ<br>ดูยอดล่าสุด</span></div>' +
          '<div class="d-flex gap-1">' +
            '<button class="btn btn-sm clear-button" onclick="openQrScanner()" title="สแกนรายการถัดไป"><i class="fa-solid fa-qrcode"></i> สแกนต่อ</button>' +
            (canStock ? '<button class="btn btn-sm upload-button" onclick="smsQr._photo()" title="ถ่ายรูปรายการ"><i class="fa-solid fa-camera"></i> ถ่ายรูป</button>' : '') +
            (canStock ? '<button class="btn btn-sm clear-button" onclick="smsQr.printLabels([\'' + esc(it[0]) + '\'])" title="พิมพ์ป้าย QR"><i class="fa-solid fa-print"></i></button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
  };

  var openItem = function (id) {
    ensureModal();
    state = { id: String(id || '').trim(), qty: 1, max: 1 };
    render();
    if (window.bootstrap) bootstrap.Modal.getOrCreateInstance(document.getElementById('qrItemModal')).show();
    // ดึงยอดล่าสุดจากฐานข้อมูลทุกครั้งที่เปิด (กันยอดค้างจากตอนเปิดหน้า)
    if (typeof showGetDataMaterial === 'function') {
      Promise.resolve(showGetDataMaterial()).then(render, function () {});
    }
  };

  var add = function (goNow) {
    var it = findItem(state.id);
    if (!it) return;
    var mod = MOD[it[14]] ? it[14] : 'office';
    var qty = Math.min(Math.max(1, parseInt(state.qty, 10) || 1), state.max);
    if (mod !== currentModule) {
      if (selectedItemsMaterial.length) createToast('ℹ️ สลับไปคลัง' + MOD[mod].name + ' (รายการที่เลือกไว้ของคลังอื่นถูกล้าง)', 2);
      openModule(mod, 2);
    } else if (!$('#page2').is(':visible')) {
      changePage(2);
    }
    var inCart = selectedItemsMaterial.find(function (i) { return i[0] === it[0]; });
    if (!inCart) addCartMaterial(it[0]);
    inCart = selectedItemsMaterial.find(function (i) { return i[0] === it[0]; });
    if (!inCart) return;                 // เพิ่มไม่ได้ (addCartMaterial แจ้งเหตุผลแล้ว)
    inCart.qty = qty;
    updateCartMaterial();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('qrItemModal')).hide();
    if (goNow) setTimeout(openCartMaterialModal, 350);
    else createToast('🛒 ' + it[2] + ' × ' + qty + ' ' + it[4], 1);
  };

  // ---------- ป้าย QR สำหรับพิมพ์ ----------
  var labelHtml = function (it, opt) {
    var m = MOD[it[14]] || MOD.office;
    return '<div class="lbl">' +
      '<img class="qr" src="' + qrDataUrl(itemUrl(it[0]), 6) + '" alt="">' +
      '<div class="txt">' +
        (opt.name ? '<div class="nm">' + esc(it[2]) + '</div>' : '') +
        '<div class="id">' + esc(it[0]) + (opt.unit ? ' · ' + esc(it[4]) : '') + '</div>' +
        (opt.loc && it[8] ? '<div class="sm">📍 ' + esc(it[8]) + '</div>' : '') +
        (opt.price && it[5] !== '' ? '<div class="sm">ราคา ' + esc(it[5]) + ' บาท</div>' : '') +
        '<div class="mod" style="border-color:' + m.color + ';color:' + m.color + '">' + esc(m.name) + '</div>' +
        '<div class="hint">📱 สแกนเพื่อดูยอดคงเหลือ / เบิก</div>' +
      '</div></div>';
  };
  var LABEL_CSS =
    '.sheet{display:grid;gap:3mm;grid-template-columns:repeat(var(--cols),1fr)}' +
    '.lbl{display:flex;gap:2.5mm;align-items:center;border:1px dashed #9aa4b2;border-radius:2mm;padding:2.5mm;break-inside:avoid;page-break-inside:avoid;background:#fff;color:#111}' +
    '.lbl .qr{width:24mm;height:24mm;image-rendering:pixelated;flex-shrink:0}' +
    '.lbl .txt{min-width:0;font-family:Sarabun,Prompt,sans-serif;line-height:1.25}' +
    '.lbl .nm{font-weight:700;font-size:12pt;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}' +
    '.lbl .id{font-size:10pt}.lbl .sm{font-size:9pt;color:#444}' +
    '.lbl .mod{display:inline-block;margin-top:1mm;font-size:8pt;border:1px solid;border-radius:3mm;padding:0 2mm}' +
    '.lbl .hint{font-size:7.5pt;color:#666;margin-top:.8mm}';

  var labelOpts = function () {
    var g = function (id, d) { var el = document.getElementById(id); return el ? el.checked : d; };
    return { name: g('showName', true), price: g('showPrice', false), loc: g('showLocation', true), unit: true };
  };

  /** พิมพ์ป้าย: items = [[row, จำนวนป้าย], ...] หรือรหัสวัสดุ [id, ...] */
  var printLabels = function (items, cols) {
    // ใช้รูปแบบเดียวกับเมนู "พิมพ์ป้าย QR" (มีรูปรายการ) เมื่อสั่งพิมพ์ด้วยรหัสวัสดุ
    if (window.smsQrPrint && (items || []).every(function (x) { return typeof x === 'string'; })) return smsQrPrint.printIds(items);
    var list = (items || []).map(function (x) {
      if (Array.isArray(x) && Array.isArray(x[0])) return x;
      var it = Array.isArray(x) ? x : findItem(x);
      return it ? [it, 1] : null;
    }).filter(Boolean);
    if (!list.length) { createToast('⚠️ ไม่มีรายการให้พิมพ์', 0); return; }
    cols = cols || parseInt((document.getElementById('barcodeColumnCount') || {}).value, 10) || (list.length === 1 ? 1 : 2);
    var opt = labelOpts();
    var html = '';
    list.forEach(function (p) { for (var i = 0; i < (parseInt(p[1], 10) || 1); i++) html += labelHtml(p[0], opt); });
    var w = window.open('', '_blank');
    if (!w) { createToast('⚠️ เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต Pop-up', 0); return; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>ป้าย QR วัสดุ</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet">' +
      '<style>@page{size:A4;margin:8mm}body{margin:0}' + LABEL_CSS + (cols === 1 ? '.sheet{max-width:95mm}' : '') + '</style></head>' +
      '<body><div class="sheet" style="--cols:' + cols + '">' + html + '</div>' +
      '<script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>');
    w.document.close();
  };

  /** พรีวิวป้ายในหน้าต่างพิมพ์ของเมนูจัดการคลัง */
  var renderPreview = function (container, list, cols) {
    var opt = labelOpts();
    var html = '';
    list.forEach(function (p) { for (var i = 0; i < (parseInt(p[1], 10) || 1); i++) html += labelHtml(p[0], opt); });
    container.innerHTML = '<style>' + LABEL_CSS.replace(/mm/g, 'mm') + '</style><div class="sheet" style="--cols:' + cols + ';width:100%">' + html + '</div>';
  };

  // ---------- สแกน ----------
  var handleScan = function (text) {
    var id = parseCode(text);
    if (!id) return;
    openItem(id);
  };

  // ---------- เปิดจากลิงก์ QR (?item=...) ----------
  var pendingFromUrl = function () {
    try {
      var p = new URLSearchParams(location.search);
      var id = p.get('item');
      if (id) {
        sessionStorage.setItem('smsPendingItem', id);
        p.delete('item');
        var q = p.toString();
        history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
      }
    } catch (e) {}
  };
  /** [QR] การ์ดข้อมูลสาธารณะ (ไม่ต้องเข้าสู่ระบบ): รหัส ชื่อ คงเหลือ */
  var publicCard = function (id, box) {
    if (typeof window.smsCall !== 'function') return;
    smsCall('publicItem', id).then(function (it) {
      if (!it) {
        box.innerHTML = '<div class="alert alert-light border text-center py-2 mb-0" style="font-size:14px">🔍 ไม่พบรายการ <b>' + esc(id) + '</b></div>';
        return;
      }
      var m = MOD[it.module] || MOD.office;
      var qty = parseFloat(it.qty) || 0;
      var color = qty <= 0 ? '#d92d20' : it.low ? '#dc6803' : m.color;
      var chips = (!it.active ? '<span class="status warning me-1">⚠️ ไม่พร้อมใช้งาน</span>' : '') +
        (qty <= 0 ? '<span class="status error me-1">❌ หมดสต็อก</span>' : it.low ? '<span class="status warning me-1">⬇️ ใกล้หมด</span>' : '') +
        (it.expired ? '<span class="status error me-1">📅 หมดอายุ</span>' : '');
      box.innerHTML =
        '<div class="rounded-4 overflow-hidden border" style="background:var(--bs-body-bg);color:var(--bs-body-color);text-align:left">' +
          '<div class="px-3 py-1" style="background:' + m.color + ';color:#fff;font-size:13px">📦 ' + esc(m.name) + '</div>' +
          '<div class="p-3 d-flex gap-3 align-items-center">' +
            (it.picture ? '<img src="' + esc(it.picture) + '" alt="" class="rounded-3 flex-shrink-0" style="width:96px;height:96px;object-fit:cover;background:var(--bs-tertiary-bg)">' : '') +
            '<div style="min-width:0">' +
              '<div class="text-muted" style="font-size:12px">รหัส ' + esc(it.id) + '</div>' +
              '<div class="fw-bold" style="font-size:17px;line-height:1.3">' + esc(it.name) + '</div>' +
              (chips ? '<div class="mt-1">' + chips + '</div>' : '') +
            '</div>' +
          '</div>' +
          '<div class="px-3 pb-3 text-center">' +
            '<div class="text-muted" style="font-size:12px">คงเหลือ</div>' +
            '<div style="font-size:38px;font-weight:700;line-height:1.1;color:' + color + '">' + fmt(qty) +
              ' <span style="font-size:17px;font-weight:500">' + esc(it.unit) + '</span></div>' +
            '<div class="text-muted" style="font-size:11px">ข้อมูล ณ ' + esc(it.asof) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="text-center mt-2" style="font-size:13px;color:var(--grey-200)">ต้องการเบิก? เข้าสู่ระบบด้านล่าง ระบบจะเปิดรายการนี้ให้ต่อทันที</div>';
    }, function () {
      box.innerHTML = '<div class="alert alert-light border text-center py-2 mb-0" style="font-size:14px">📦 สแกนรายการ <b>' + esc(id) + '</b><br>เข้าสู่ระบบเพื่อดูยอดคงเหลือและเบิก</div>';
    });
  };

  var waitAndOpen = function () {
    var id = '';
    try { id = sessionStorage.getItem('smsPendingItem') || ''; } catch (e) {}
    if (!id) return;
    var hint = document.getElementById('qrLoginHint');
    if (localStorage.getItem('isLoggedIn') !== 'true') {
      if (!hint) {
        var form = document.getElementById('formLogin');
        if (form) {
          hint = document.createElement('div');
          hint.id = 'qrLoginHint';
          hint.className = 'mb-3';
          hint.innerHTML = '<div class="alert alert-light border text-center py-2 mb-0" style="font-size:14px">⏳ กำลังโหลดรายการ ' + esc(id) + '…</div>';
          form.insertBefore(hint, form.firstChild);
          publicCard(id, hint);
        }
      }
      return setTimeout(waitAndOpen, 800);
    }
    if (!rows().length) return setTimeout(waitAndOpen, 500);
    try { sessionStorage.removeItem('smsPendingItem'); } catch (e) {}
    if (hint) hint.remove();
    openItem(id);
  };

  // ---------- QR เล็กในหน้าต่างๆ ----------
  var renderAll = function (root) {
    (root || document).querySelectorAll('[data-qr]').forEach(function (el) {
      if (el.dataset.qrDone === el.dataset.qr) return;
      el.innerHTML = qrImg(el.dataset.qr, parseInt(el.dataset.qrSize, 10) || 64, parseInt(el.dataset.qrCell, 10) || 3);
      el.dataset.qrDone = el.dataset.qr;
    });
  };

  // ---------- 📷 ถ่ายรูปรายการ (ผู้มีสิทธิ์จัดการคลัง) ----------
  /** ย่อรูปจากกล้องให้ไม่เกิน 1280px (JPEG) ก่อนอัปโหลด — ประหยัดเน็ตมือถือและพื้นที่ Drive */
  var shrink = function (file, max) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('อ่านไฟล์รูปไม่ได้')); };
      img.src = url;
    });
  };
  /* หมายเหตุ: iPhone/Safari ไม่ส่งเหตุการณ์ change ให้ <input type=file> ที่ไม่ได้อยู่ในหน้า
     จึงใช้ช่องเลือกไฟล์ถาวรที่ซ่อนอยู่ในหน้า (รูปไม่ขึ้นหลังถ่ายบนมือถือบางรุ่น) */
  var photoInput = function () {
    var el = document.getElementById('qrPhotoInput');
    if (el) return el;
    el = document.createElement('input');
    el.type = 'file'; el.accept = 'image/*'; el.id = 'qrPhotoInput';
    el.setAttribute('capture', 'environment');
    el.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0';
    document.body.appendChild(el);
    el.addEventListener('change', function () {
      var f = el.files && el.files[0];
      var id = el.dataset.item;
      el.value = '';                      // เลือกรูปเดิมซ้ำได้ / ถ่ายใหม่ได้ทันที
      if (f && id) uploadPhoto(id, f);
    });
    return el;
  };
  var busy = false;
  var uploadPhoto = function (id, f) {
    if (f.type && !/^image\//.test(f.type)) { createToast('⚠️ กรุณาเลือกไฟล์รูปภาพ', 0); return; }
    if (busy) return;
    busy = true;
    var done = function () { busy = false; $("#customLoader").hide(); };
    $("#customLoader").show();
    createToast('⏳ กำลังอัปโหลดรูป ' + id + '…', 2, 4000);
    var timer = setTimeout(function () { if (busy) { done(); createToast('❌ อัปโหลดรูปใช้เวลานานเกินไป กรุณาลองใหม่ (ตรวจสัญญาณอินเทอร์เน็ต)', 0); } }, 90000);
    shrink(f, 1280).then(function (dataUrl) {
      google.script.run.withSuccessHandler(function (url) {
        clearTimeout(timer); done();
        var row = findItem(id);
        if (row && url) row[12] = url;
        if (state.id === id) render();
        createToast('📷 บันทึกรูปรายการ ' + id + ' แล้ว', 1);
        if (typeof showGetDataMaterial === 'function') Promise.resolve(showGetDataMaterial()).then(function () { if (state.id === id) render(); }, function () {});
      }).withFailureHandler(function (e) {
        clearTimeout(timer); done();
        createToast('❌ อัปโหลดรูปไม่สำเร็จ: ' + (e && e.message ? e.message : e), 0, 10000);
        console.error('[BCNB-SMS] upload photo', e);
      }).setMaterialPicture(id, dataUrl);
    }, function (e) { clearTimeout(timer); done(); createToast('❌ ' + e.message, 0); });
  };
  var photo = function () {
    var it = findItem(state.id);
    if (!it) return;
    var el = photoInput();
    el.dataset.item = it[0];
    el.click();
  };

  window.smsQr = {
    url: itemUrl, dataUrl: qrDataUrl, img: qrImg, parse: parseCode,
    openItem: openItem, handleScan: handleScan, printLabels: printLabels, renderPreview: renderPreview, renderAll: renderAll,
    _step: function (d) { state.qty = Math.min(state.max, Math.max(1, (parseInt(state.qty, 10) || 1) + d)); var el = document.getElementById('qrItemQty'); if (el) el.value = state.qty; },
    _set: function (v) { state.qty = Math.min(state.max, Math.max(1, parseInt(v, 10) || 1)); var el = document.getElementById('qrItemQty'); if (el) el.value = state.qty; },
    _add: add, _photo: photo
  };

  pendingFromUrl();
  document.addEventListener('DOMContentLoaded', function () { setTimeout(waitAndOpen, 600); });
})();
