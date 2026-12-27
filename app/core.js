/* TradeSlip core: money, totals, numbering, reports, PDF. No DOM in here, so it can be tested in Node. */
(function (root) {
  'use strict';
  // code: [symbol, decimals, major singular, major plural, minor plural]
  const CUR = {
    NGN: ['₦', 2, 'naira', 'naira', 'kobo'], GHS: ['GH₵', 2, 'cedi', 'cedis', 'pesewas'],
    KES: ['KSh ', 2, 'shilling', 'shillings', 'cents'], UGX: ['USh ', 0, 'shilling', 'shillings', ''],
    TZS: ['TSh ', 2, 'shilling', 'shillings', 'cents'], RWF: ['FRw ', 0, 'franc', 'francs', ''],
    ZAR: ['R', 2, 'rand', 'rand', 'cents'], ZMW: ['K', 2, 'kwacha', 'kwacha', 'ngwee'],
    XOF: ['CFA ', 0, 'franc', 'francs', ''], XAF: ['FCFA ', 0, 'franc', 'francs', ''],
    SLE: ['Le ', 2, 'leone', 'leones', 'cents'], GMD: ['D', 2, 'dalasi', 'dalasis', 'bututs'],
    USD: ['$', 2, 'dollar', 'dollars', 'cents'], GBP: ['£', 2, 'pound', 'pounds', 'pence'],
    EUR: ['€', 2, 'euro', 'euros', 'cents'], INR: ['₹', 2, 'rupee', 'rupees', 'paise'],
    AED: ['AED ', 2, 'dirham', 'dirhams', 'fils'], CAD: ['CA$', 2, 'dollar', 'dollars', 'cents'],
    AUD: ['A$', 2, 'dollar', 'dollars', 'cents'], PHP: ['₱', 2, 'peso', 'pesos', 'centavos']
  };
  const TYPES = {
    receipt: { name: 'Receipt', prefix: 'RCT' },
    invoice: { name: 'Invoice', prefix: 'INV' },
    quote: { name: 'Quote', prefix: 'QTE' }
  };
  const cur = c => CUR[c] || [c + ' ', 2, c, c, 'cents'];
  const pow = c => Math.pow(10, cur(c)[1]);
  const MAX_MINOR = 1e14; // keeps every sum well inside exact integers

  /** Reads what a person typed ("12,500.50") into whole minor units. Blank or bad input gives 0. */
  function parseMoney(text, code) {
    const n = parseFloat(String(text == null ? '' : text).replace(/[^0-9.]/g, ''));
    if (!isFinite(n)) return 0;
    return Math.min(MAX_MINOR, Math.round(Number((n * pow(code)).toPrecision(15))));
  }
  function parseNum(text) {
    const n = parseFloat(String(text == null ? '' : text).replace(/[^0-9.]/g, ''));
    return isFinite(n) ? n : 0;
  }
  const group = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  function money(minor, code, opt) {
    opt = opt || {};
    const d = cur(code)[1], neg = minor < 0, a = Math.abs(Math.round(minor));
    const major = Math.floor(a / pow(code)), rest = a % pow(code);
    let s = group(String(major));
    if (d && (rest || opt.full)) s += '.' + String(rest).padStart(d, '0');
    return (neg ? '-' : '') + (opt.bare ? '' : cur(code)[0]) + s;
  }
  function plain(minor, code) { // for putting back in an input
    if (!minor) return '';
    const d = cur(code)[1], v = minor / pow(code);
    return minor % pow(code) ? v.toFixed(d) : String(v);
  }
  const lineTotal = it => Math.round(Number(((it.qty || 0) * (it.price || 0)).toPrecision(15)));

  function totals(doc) {
    const sub = doc.items.reduce((s, i) => s + lineTotal(i), 0);
    let disc = doc.discType === 'pct' ? Math.round(sub * Math.min(100, doc.discVal || 0) / 100) : (doc.discVal || 0);
    disc = Math.min(disc, sub);
    const tax = Math.round((sub - disc) * (doc.taxRate || 0) / 100);
    const total = sub - disc + tax;
    const paid = (doc.payments || []).reduce((s, p) => s + p.amt, 0);
    return { sub, disc, tax, total, paid, due: Math.max(0, total - paid), change: Math.max(0, paid - total) };
  }
  function status(doc, today) {
    const t = totals(doc);
    if (doc.type === 'quote') return { key: 'quote', label: 'Quote' };
    if (t.due === 0) return { key: 'paid', label: 'Paid' };
    if (doc.type === 'invoice' && doc.dueDate && doc.dueDate < today) return { key: 'overdue', label: 'Overdue' };
    if (t.paid > 0) return { key: 'part', label: 'Part paid' };
    return { key: 'unpaid', label: 'Unpaid' };
  }

  /* Dates are plain YYYY-MM-DD strings in the phone's own time zone. */
  const p2 = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const toDate = s => { const a = s.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); };
  const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const nice = s => { if (!s) return ''; const a = s.split('-'); return Number(a[2]) + ' ' + MON[a[1] - 1] + ' ' + a[0]; };

  /* Amount in words, as hand-written receipts have it. */
  const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function under1000(n) {
    const h = Math.floor(n / 100), r = n % 100, out = [];
    if (h) out.push(ONES[h] + ' hundred');
    if (r) {
      const w = r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : '');
      out.push((h ? 'and ' : '') + w);
    }
    return out.join(' ');
  }
  function intWords(n) {
    if (n === 0) return 'zero';
    const parts = [];
    [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']].forEach(([v, name]) => {
      const q = Math.floor(n / v);
      if (q) { parts.push(under1000(q) + ' ' + name); n %= v; }
    });
    if (n) parts.push((parts.length && n < 100 ? 'and ' : '') + under1000(n));
    return parts.length > 1 && !/^and /.test(parts[parts.length - 1]) ? parts.join(', ') : parts.join(' ').trim();
  }
  function inWords(minor, code) {
    const c = cur(code), major = Math.floor(minor / pow(code)), rest = minor % pow(code);
    let s = intWords(major) + ' ' + (major === 1 ? c[2] : c[3]);
    if (rest) s += ', ' + intWords(rest) + ' ' + c[4];
    s += ' only';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function nextNumber(state, type) {
    const pre = TYPES[type].prefix;
    const used = {};
    state.docs.forEach(d => { used[d.no] = 1; });
    let n = (state.prefs.counters && state.prefs.counters[type]) || 1;
    while (used[pre + '-' + String(n).padStart(4, '0')]) n++;
    return pre + '-' + String(n).padStart(4, '0');
  }
  function claimNumber(state, doc) { // move the counter past a number just used
    const m = /^([A-Z]+)-(\d+)$/.exec(doc.no);
    if (!m || m[1] !== TYPES[doc.type].prefix) return;
    state.prefs.counters[doc.type] = Math.max(state.prefs.counters[doc.type] || 1, Number(m[2]) + 1);
  }

  const blank = () => ({
    v: 1, setup: false,
    biz: { name: '', phone: '', email: '', address: '', logo: '', bank: '', acctNo: '', acctName: '' },
    prefs: { currency: 'NGN', taxRate: 0, taxLabel: 'VAT', color: 0, thanks: 'Thank you for your business.', words: true, counters: { receipt: 1, invoice: 1, quote: 1 } },
    docs: []
  });

  /** Accepts saved or restored data, keeps only what it knows, and throws if it is not a TradeSlip file. */
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.docs) || !raw.biz || !raw.prefs) throw new Error('Not a TradeSlip backup');
    const b = blank(), str = (x, n) => String(x == null ? '' : x).slice(0, n || 300);
    const num = x => (typeof x === 'number' && isFinite(x) && x >= 0 ? Math.min(x, MAX_MINOR) : 0);
    const int = x => Math.round(num(x));
    const day = x => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '');
    b.setup = !!raw.setup;
    Object.keys(b.biz).forEach(k => { if (k !== 'logo') b.biz[k] = str(raw.biz[k]); });
    b.biz.logo = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(raw.biz.logo) ? raw.biz.logo : '';
    const p = raw.prefs;
    b.prefs.currency = CUR[p.currency] ? p.currency : 'NGN';
    b.prefs.taxRate = Math.min(100, num(p.taxRate));
    b.prefs.taxLabel = str(p.taxLabel, 20) || 'VAT';
    b.prefs.color = int(p.color) % 6;
    b.prefs.thanks = str(p.thanks, 200);
    b.prefs.words = p.words !== false;
    Object.keys(TYPES).forEach(t => { b.prefs.counters[t] = Math.max(1, int((p.counters || {})[t])); });
    const seen = {};
    raw.docs.forEach(d => {
      if (!d || !TYPES[d.type] || !Array.isArray(d.items)) return;
      let id = /^[a-z0-9]{4,40}$/.test(d.id) ? d.id : uid();
      if (seen[id]) id = uid();
      seen[id] = 1;
      b.docs.push({
        id, type: d.type, no: str(d.no, 30), date: day(d.date) || iso(new Date()), dueDate: day(d.dueDate),
        cur: CUR[d.cur] ? d.cur : b.prefs.currency, cust: str(d.cust, 120), custPhone: str(d.custPhone, 60),
        items: d.items.map(i => ({ name: str(i && i.name, 160), qty: num(i && i.qty), price: int(i && i.price) })),
        discType: d.discType === 'pct' ? 'pct' : 'amt', discVal: num(d.discVal), taxRate: Math.min(100, num(d.taxRate)),
        taxLabel: str(d.taxLabel, 20), note: str(d.note, 600), link: /^[a-z0-9]{4,40}$/.test(d.link) ? d.link : '',
        payments: (Array.isArray(d.payments) ? d.payments : []).filter(Boolean).map(x => ({ amt: int(x.amt), date: day(x.date) || day(d.date), how: str(x.how, 30) })),
        at: num(d.at)
      });
    });
    return b;
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  /** Money received, one row per payment. A receipt made from an invoice repeats that invoice's money, so it is skipped. */
  function takings(docs, code) {
    const rows = [];
    docs.forEach(d => {
      if (d.type === 'quote' || d.link || d.cur !== code) return;
      let left = totals(d).total;
      (d.payments || []).forEach(p => {
        const amt = Math.min(p.amt, left);
        left -= amt;
        if (amt > 0) rows.push({ date: p.date, amt, how: p.how, doc: d });
      });
    });
    return rows;
  }
  const owed = (docs, code) => docs.reduce((s, d) => s + (d.type !== 'quote' && !d.link && d.cur === code ? totals(d).due : 0), 0);
  function tally(list, key, val) {
    const m = new Map();
    list.forEach(x => {
      const name = key(x).trim(); if (!name) return;
      const k = name.toLowerCase(), e = m.get(k) || { name, total: 0, n: 0 };
      e.total += val(x); e.n++; m.set(k, e);
    });
    return Array.from(m.values()).sort((a, b) => b.total - a.total);
  }
  function csv(docs, code) {
    const q = s => { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const out = [['Date received', 'Document', 'Customer', 'Method', 'Amount (' + code + ')'].map(q).join(',')];
    takings(docs, code).sort((a, b) => (a.date < b.date ? -1 : 1)).forEach(r =>
      out.push([q(r.date), q(r.doc.no), q(r.doc.cust), q(r.how), (r.amt / pow(code)).toFixed(cur(code)[1])].join(',')));
    return '\ufeff' + out.join('\r\n') + '\r\n';
  }

  /** Wraps JPEG pages in a PDF. pages: [{jpg: Uint8Array, w, h (pixels), pw, ph (points)}] */
  function pdf(pages, title) {
    const enc = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };
    const parts = [], offs = []; let len = 0;
    const add = x => { const a = typeof x === 'string' ? enc(x) : x; parts.push(a); len += a.length; };
    const obj = (n, body) => { offs[n] = len; add(n + ' 0 obj\n'); body(); add('\nendobj\n'); };
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const kids = pages.map((_, i) => (4 + i * 3) + ' 0 R').join(' ');
    obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => add('<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>'));
    let hex = 'FEFF';
    for (let i = 0; i < title.length; i++) hex += title.charCodeAt(i).toString(16).padStart(4, '0');
    obj(3, () => add('<< /Title <' + hex.toUpperCase() + '> /Producer (TradeSlip) >>'));
    pages.forEach((p, i) => {
      const n = 4 + i * 3, c = 'q ' + p.pw.toFixed(2) + ' 0 0 ' + p.ph.toFixed(2) + ' 0 0 cm /I Do Q';
      obj(n, () => add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + p.pw.toFixed(2) + ' ' + p.ph.toFixed(2) + '] /Resources << /XObject << /I ' + (n + 1) + ' 0 R >> >> /Contents ' + (n + 2) + ' 0 R >>'));
      obj(n + 1, () => {
        add('<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpg.length + ' >>\nstream\n');
        add(p.jpg); add('\nendstream');
      });
      obj(n + 2, () => add('<< /Length ' + c.length + ' >>\nstream\n' + c + '\nendstream'));
    });
    const xref = len, total = offs.length;
    let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    add(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R /Info 3 0 R >>\nstartxref\n' + xref + '\n%%EOF');
    const out = new Uint8Array(len); let at = 0;
    parts.forEach(a => { out.set(a, at); at += a.length; });
    return out;
  }

  const api = { CUR, TYPES, MON, cur, pow, parseMoney, parseNum, money, plain, lineTotal, totals, status, iso, toDate, addDays, nice, inWords, nextNumber, claimNumber, blank, clean, uid, takings, owed, tally, csv, pdf };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
