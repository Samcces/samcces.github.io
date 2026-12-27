/* Draws a receipt, invoice or quote on canvas. The preview, the shared picture and the PDF are all this same drawing. */
(function (root) {
  'use strict';
  const C = root.Core;
  const COLORS = [
    { name: 'Carbon blue', hex: '#27307F' }, { name: 'Bottle green', hex: '#14583A' }, { name: 'Ink black', hex: '#1C1D22' },
    { name: 'Maroon', hex: '#7E1F3A' }, { name: 'Deep teal', hex: '#0B5563' }, { name: 'Burnt orange', hex: '#94400F' }
  ];
  const INK = '#1C1D2B', SOFT = '#5C6076', LINE = '#D5D8E6', STAMP = '#C22F45';
  const FONT = 'Familjen, "Noto Sans", Roboto, sans-serif';
  const meter = document.createElement('canvas').getContext('2d');
  const font = (size, w) => (w || 400) + ' ' + size + 'px ' + FONT;

  function wrap(text, size, weight, width) {
    meter.font = font(size, weight);
    const out = [];
    String(text).split(/\r?\n/).forEach(par => {
      let line = '';
      par.split(/\s+/).filter(Boolean).forEach(word => {
        while (meter.measureText(word).width > width) { // one very long word
          if (line) { out.push(line); line = ''; }
          let n = word.length - 1;
          while (n > 1 && meter.measureText(word.slice(0, n)).width > width) n--;
          n = Math.max(1, n);
          out.push(word.slice(0, n)); word = word.slice(n);
        }
        const next = line ? line + ' ' + word : word;
        if (meter.measureText(next).width > width) { out.push(line); line = word; } else line = next;
      });
      if (line) out.push(line);
    });
    return out;
  }
  function loadImg(src) {
    return new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  }

  /** Returns [canvas, ...]. opts: { logo, color, footer } */
  async function draw(doc, biz, prefs, opts) {
    const [logo] = await Promise.all([loadImg(opts.logo), document.fonts.load(font(20, 400), 'A₦'), document.fonts.load(font(20, 700), 'A₦')]);
    const slip = doc.type === 'receipt', W = slip ? 540 : 794, M = slip ? 34 : 56, R = W - M, IW = W - 2 * M;
    const k = slip ? 1.08 : 1, accent = COLORS[opts.color].hex, t = C.totals(doc), full = { full: 1 };
    const m = v => C.money(v, doc.cur, full), bare = v => C.money(v, doc.cur, { full: 1, bare: 1 });
    let ctx;
    const txt = (s, x, y, size, w, color, align) => { ctx.font = font(size, w); ctx.fillStyle = color || INK; ctx.textAlign = align || 'left'; ctx.fillText(s, x, y); };
    const fit = (s, size, w, max) => { meter.font = font(size, w); const n = meter.measureText(s).width; return n > max ? size * max / n : size; };
    const rule = (y, color, h) => { ctx.fillStyle = color || LINE; ctx.fillRect(M, y, IW, h || 1); };
    const blocks = [], add = (h, fn, o) => blocks.push(Object.assign({ h, fn }, o));

    // Heading: who it is from, and what it is
    const title = C.TYPES[doc.type].name.toUpperCase(), half = IW * (slip ? 0.6 : 0.56);
    const lw = logo ? Math.min(half * 0.6, 72 * k * Math.min(2.6, logo.width / logo.height)) : 0, lh = logo ? lw * logo.height / logo.width : 0;
    const nameL = wrap(biz.name || 'Your business name', 25 * k, 700, half);
    const info = [].concat(wrap(biz.address, 13 * k, 400, half), wrap([biz.phone, biz.email].filter(Boolean).join('   '), 13 * k, 400, half));
    const leftH = (logo ? lh + 14 : 0) + nameL.length * 28 * k + info.length * 18 * k;
    add(Math.max(leftH, 92 * k) + 22, y => {
      let yy = y;
      if (logo) { ctx.drawImage(logo, M, yy, lw, lh); yy += lh + 14; }
      nameL.forEach(l => { yy += 28 * k; txt(l, M, yy - 6 * k, 25 * k, 700, accent); });
      info.forEach(l => { yy += 18 * k; txt(l, M, yy - 3 * k, 13 * k, 400, SOFT); });
      const rw = IW - half - 16;
      txt(title, R, y + 21 * k, fit(title, 20 * k, 700, rw), 700, INK, 'right');
      txt(doc.no, R, y + 43 * k, fit(doc.no, 15 * k, 500, rw), 500, INK, 'right');
      txt(C.nice(doc.date), R, y + 63 * k, 13 * k, 400, SOFT, 'right');
      if (!slip && doc.dueDate) txt((doc.type === 'quote' ? 'Valid until ' : 'Due ') + C.nice(doc.dueDate), R, y + 83 * k, 13 * k, 700, INK, 'right');
    });

    if (doc.cust || doc.custPhone) {
      const cl = wrap(doc.cust, 17 * k, 700, IW), who = slip ? 'Received from' : doc.type === 'quote' ? 'Prepared for' : 'Bill to';
      const ph = doc.custPhone ? 18 * k : 0;
      add(20 * k + cl.length * 21 * k + ph + 22, y => {
        txt(who, M, y + 12 * k, 13 * k, 400, SOFT);
        cl.forEach((l, i) => txt(l, M, y + 34 * k + i * 21 * k, 17 * k, 700));
        if (ph) txt(doc.custPhone, M, y + 33 * k + cl.length * 21 * k, 13 * k, 400, SOFT);
      });
    }

    // Items
    const qx = M + IW * (slip ? 0.56 : 0.62), px = M + IW * (slip ? 0.77 : 0.81), nameW = qx - M - 44 * k;
    const head = { h: 34 * k, fn: y => {
      ctx.fillStyle = accent; ctx.fillRect(M, y, IW, 28 * k);
      const ty = y + 18.5 * k, s = 12.5 * k;
      txt('Item', M + 10, ty, s, 700, '#fff'); txt('Qty', qx, ty, s, 700, '#fff', 'right');
      txt('Price', px, ty, s, 700, '#fff', 'right'); txt('Amount', R - 10, ty, s, 700, '#fff', 'right');
    } };
    blocks.push(head);
    doc.items.forEach(it => {
      const nl = wrap(it.name || 'Item', 15 * k, 500, nameW - 10), h = Math.max(1, nl.length) * 19 * k + 15 * k;
      add(h, y => {
        const s = 14.5 * k, by = y + 19 * k, q = String(Number((it.qty || 0).toFixed(3)));
        nl.forEach((l, i) => txt(l, M + 10, by + i * 19 * k, 15 * k, 500));
        txt(q, qx, by, fit(q, s, 400, 40 * k), 400, INK, 'right');
        const p = bare(it.price), a = bare(C.lineTotal(it));
        txt(p, px, by, fit(p, s, 400, px - qx - 10), 400, INK, 'right');
        txt(a, R - 10, by, fit(a, s, 500, R - px - 18), 500, INK, 'right');
        rule(y + h - 2);
      }, { item: 1 });
    });

    // Totals, with the stamp in the empty space beside them
    const rows = [];
    if (t.disc || t.tax) rows.push(['Subtotal', m(t.sub)]);
    if (t.disc) rows.push([doc.discType === 'pct' ? 'Discount (' + doc.discVal + '%)' : 'Discount', '-' + m(t.disc)]);
    if (t.tax) rows.push([(doc.taxLabel || 'Tax') + ' (' + doc.taxRate + '%)', m(t.tax)]);
    const after = [];
    if (doc.type !== 'quote' && t.paid) {
      if (t.due || t.change) after.push(['Paid', m(t.paid)]);
      if (t.change) after.push(['Change', m(t.change)]);
    }
    const tx = M + IW * 0.46, rowH = 24 * k, big = 46 * k, showDue = doc.type !== 'quote' && t.paid && t.due;
    const st = C.status(doc, C.iso(new Date())), paidStamp = st.key === 'paid' && t.total > 0;
    const lastPay = (doc.payments || [])[doc.payments ? doc.payments.length - 1 : 0];
    add(Math.max(12 + rows.length * rowH + big + after.length * rowH + (showDue ? big : 0) + 12, paidStamp ? 112 * k : 0), y => {
      let yy = y + 12;
      const row = ([a, b]) => {
        txt(a, tx, yy + 15 * k, 14 * k, 400, SOFT); meter.font = font(14 * k, 400);
        txt(b, R - 10, yy + 15 * k, fit(b, 14 * k, 500, R - 20 - tx - meter.measureText(a).width), 500, INK, 'right'); yy += rowH;
      };
      const bigRow = (a, v, solid) => {
        ctx.fillStyle = solid ? accent : '#ECEEF8'; ctx.fillRect(tx - 12, yy + 2, R - tx + 12, big - 8);
        const col = solid ? '#fff' : INK;
        txt(a, tx, yy + 26 * k, 15 * k, 700, col);
        meter.font = font(15 * k, 700);
        txt(v, R - 10, yy + 27 * k, fit(v, 21 * k, 700, R - 24 - tx - meter.measureText(a).width), 700, col, 'right'); yy += big;
      };
      rows.forEach(row); bigRow('Total', m(t.total), !showDue); after.forEach(row);
      if (showDue) bigRow('Balance due', m(t.due), true);
      if (paidStamp) {
        ctx.save(); ctx.translate(M + IW * 0.2, y + 60 * k); ctx.rotate(-0.2); ctx.globalAlpha = 0.86;
        ctx.strokeStyle = STAMP; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-72 * k, -31 * k, 144 * k, 62 * k, 7) : ctx.rect(-72 * k, -31 * k, 144 * k, 62 * k); ctx.stroke();
        ctx.lineWidth = 1.2; ctx.strokeRect(-67 * k, -26 * k, 134 * k, 52 * k);
        txt('PAID', 0, 8 * k, 31 * k, 700, STAMP, 'center');
        txt(C.nice(lastPay ? lastPay.date : doc.date), 0, 21 * k, 10.5 * k, 700, STAMP, 'center'); ctx.restore();
      }
    });

    const para = (label, text, size, weight) => {
      const l = wrap(text, size * k, weight || 400, IW); if (!l.length) return;
      const lh2 = size * k * 1.36;
      add((label ? 20 * k : 0) + l.length * lh2 + 14, y => {
        if (label) txt(label, M, y + 13 * k, 13 * k, 400, SOFT);
        l.forEach((s, i) => txt(s, M, y + (label ? 20 * k : 0) + size * k + i * lh2, size * k, weight));
      });
    };
    if (prefs.words && doc.type !== 'quote' && t.total) para(slip ? 'Amount received in words' : 'Amount in words', C.inWords(slip ? Math.min(t.paid, t.total) : t.total, doc.cur), 15, 500);
    const hows = Array.from(new Set((doc.payments || []).map(p => p.how).filter(Boolean)));
    if (doc.type !== 'quote' && hows.length) para('Paid by', hows.join(', '), 15, 500);
    if (doc.type === 'invoice' && t.due && biz.acctNo) para('Pay to', [biz.bank, biz.acctNo, biz.acctName].filter(Boolean).join('\n'), 16, 700);
    para('Note', doc.note, 15);
    para('', prefs.thanks, 15, 500);

    // Lay the blocks out on pages
    const foot = opts.footer ? 34 : 14, top = M + 10, pages = [];
    let pageH;
    if (slip) {
      pages.push(blocks); pageH = Math.ceil(top + blocks.reduce((s, b) => s + b.h, 0) + foot + 20);
    } else {
      pageH = 1123; let page = [], y = top;
      blocks.forEach(b => {
        if (y + b.h > pageH - foot - 40 && page.length) { pages.push(page); page = []; y = top; if (b.item) { page.push(head); y += head.h; } }
        page.push(b); y += b.h;
      });
      pages.push(page);
    }
    const scale = Math.min(2, 15000 / pageH);
    return pages.map((page, i) => {
      const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(pageH * scale);
      ctx = c.getContext('2d'); ctx.scale(scale, scale); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, pageH);
      ctx.fillStyle = accent; ctx.fillRect(0, 0, W, 10);
      let y = top; page.forEach(b => { b.fn(y); y += b.h; });
      if (opts.footer) txt('Made with TradeSlip', W / 2, pageH - 20, 11.5, 400, SOFT, 'center');
      if (pages.length > 1) txt('Page ' + (i + 1) + ' of ' + pages.length, R, pageH - 20, 11.5, 400, SOFT, 'right');
      return c;
    });
  }

  const b64ToBytes = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  function bytesToB64(a) { let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); }
  function toPdf(canvases, title, a4) {
    const pw = a4 ? 595.28 : 340;
    return bytesToB64(C.pdf(canvases.map(c => ({ jpg: b64ToBytes(c.toDataURL('image/jpeg', 0.92).split(',')[1]), w: c.width, h: c.height, pw, ph: pw * c.height / c.width })), title));
  }
  function toImage(canvases) { // several pages become one tall picture
    if (canvases.length === 1) return { b64: canvases[0].toDataURL('image/png').split(',')[1], mime: 'image/png', ext: 'png' };
    const h = canvases.reduce((s, c) => s + c.height, 0), f = Math.min(1, 15000 / h), out = document.createElement('canvas');
    out.width = Math.round(canvases[0].width * f); out.height = Math.round(h * f);
    const x = out.getContext('2d'); let y = 0;
    canvases.forEach(c => { x.drawImage(c, 0, y, out.width, c.height * f); y += c.height * f; });
    return { b64: out.toDataURL('image/jpeg', 0.9).split(',')[1], mime: 'image/jpeg', ext: 'jpg' };
  }
  root.Render = { COLORS, draw, toPdf, toImage, bytesToB64 };
})(this);
