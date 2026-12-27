(function () {
  'use strict';
  const C = window.Core, R = window.Render, $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => C.iso(new Date());
  const FREE_COLORS = 2;

  /* ---- The phone side. In a normal browser these fall back so that the app can be tried out. ---- */
  const A = window.Android || null;
  const ON = window.__ts ? 'ios' : window.TRADESLIP_WEB ? 'web' : 'android', WEB = ON === 'web', IPHONE = 'standalone' in navigator;
  const store = {
    get() { try { return A ? A.load() : localStorage.getItem('tradeslip'); } catch (e) { return null; } },
    set(s) { try { if (A) return A.save(s); localStorage.setItem('tradeslip', s); return true; } catch (e) { return false; } }
  };
  let ready = null;
  function send(b64, name, mime, how) {
    if (A) return A.share(b64, name, mime, how);
    const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    if (window.saveFile) return window.saveFile(a, name, mime); // set by the online preview
    if (WEB && (how === 'share' || IPHONE)) { // the phone's own share menu, where the browser has one for files
      const files = [new File([a], name, { type: mime })];
      if (navigator.canShare && navigator.canShare({ files })) {
        navigator.share({ files }).catch(e => { if (e.name === 'NotAllowedError') sheet('<h2>Your file is ready</h2><p>Choose where to send it.</p><button type="button" class="btn" data-act="sendNow">Share</button><button type="button" class="btn ghost" data-act="closeSheet">Cancel</button>'); });
        ready = files; return;
      }
    }
    const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([a], { type: mime })); l.download = name; l.click();
    setTimeout(() => URL.revokeObjectURL(l.href), 9000);
  }
  const utf8b64 = s => R.bytesToB64(new TextEncoder().encode(s));

  let S, pro = A ? A.isPro() : false, view = 'home', arg = null, draft = null, dirty = false, q = '', filter = 'all', monthPick = null, limit = 60, onSheet = null;
  function save() { if (!store.set(JSON.stringify(S))) toast('Could not save. Check that your phone has free space.'); }

  const P = {
    home: 'M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5', records: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', sales: 'M4 21V11M10 21V4M16 21v-8M22 21H2', settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5',
    back: 'M15 4l-8 8 8 8', x: 'M5 5l14 14M19 5L5 19', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5', share: 'M12 15V3M7.5 7.5L12 3l4.5 4.5M5 12v9h14v-9', pdf: 'M6 2h8l5 5v15H6zM14 2v5h5M12.500 11v6M9.500 14.500l3 3 3-3',
    edit: 'M4 20l1-5L16 4l4 4L9 19z', copy: 'M8 8h12v13H8zM16 8V3H4v13h4', trash: 'M4 7h16M9 7V3h6v4M6 7l1 14h10l1-14', check: 'M4 12.500l5.500 5.500L20 6.500', shop: 'M4 10v11h16V10M2.500 9L5 3h14l2.500 6a3 3 0 01-6.300 0 3.200 3.200 0 01-6.400 0A3 3 0 012.500 9z', bank: 'M3 9l9-6 9 6zM5 9v9M10 9v9M14 9v9M19 9v9M3 21h18',
    paint: 'M4 4h16v7H4zM12 11v3h-2v7h4v-7', coin: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9 16V8l6 8V8M7.500 11h9M7.500 13.500h9', save: 'M12 3v12M7.500 10.500L12 15l4.500-4.500M4 17v4h16v-4', open: 'M12 15V3M7.500 7.500L12 3l4.500 4.500M4 17v4h16v-4', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4', info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.500v.1', next: 'M9 4l8 8-8 8'
  };
  const ic = (n, s) => `<svg width="${s || 24}" height="${s || 24}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n]}"/></svg>`;

  /* ---- Moving around ---- */
  const TABS = [['home', 'Home'], ['records', 'Records'], ['sales', 'Sales'], ['settings', 'Settings']];
  const PARENT = { doc: 'records', edit: 'home', business: 'settings', look: 'settings', money: 'settings', privacy: 'settings' };
  let cameFrom = 'home';
  function go(v, a) {
    if (TABS.some(t => t[0] === v)) cameFrom = v;
    view = v; arg = a == null ? null : a; limit = 60; paint(); $('#view').scrollTop = 0;
  }
  function paint() {
    closeSheet();
    $('#view').innerHTML = VIEWS[view]();
    const tab = TABS.some(t => t[0] === view), nav = $('#nav');
    nav.hidden = !tab;
    nav.innerHTML = TABS.map(t => `<button data-go="${t[0]}"${t[0] === view ? ' aria-current="page"' : ''}>${ic(t[0])}${t[1]}</button>`).join('');
    if (A) { A.setTop(view === 'home' || view === 'hello' ? '#27307F' : '#EEF0F8'); A.showBanner(!pro && S.docs.length > 0 && (view === 'records' || view === 'sales' || view === 'home')); }
    if (AFTER[view]) AFTER[view]();
  }
  window.onNativeBack = function () {
    if ($('#layer').firstChild) { closeSheet(); return true; }
    if (view === 'home' || view === 'hello') return false;
    back(); return true;
  };
  function back() {
    if (view === 'edit' && dirty) return sheet(`<h2>Leave without saving?</h2><p>What you typed on this ${C.TYPES[draft.type].name.toLowerCase()} will be lost.</p><button class="btn" data-act="closeSheet">Keep editing</button><button class="btn ghost" data-act="discard">Leave</button>`);
    leave();
  }
  function leave() {
    if (view === 'edit') { const id = draft.id; dropDraft(); return S.docs.some(d => d.id === id) ? go('doc', id) : go(cameFrom); }
    const wasDoc = view === 'doc';
    go(wasDoc ? cameFrom : PARENT[view] || 'home');
    if (wasDoc && A && !pro) A.pageBreak(); // the only place a full-screen advert may appear
  }
  function sheet(html, submit) { onSheet = submit || null; $('#layer').innerHTML = `<div class="scrim" data-act="scrim"><form class="sheet" role="dialog" aria-modal="true" novalidate>${html}</form></div>`; }
  function closeSheet() { $('#layer').innerHTML = ''; onSheet = null; }
  let toastT;
  function toast(m) { const t = $('#toast'); t.textContent = m; t.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 3200); }
  const top = (t, right) => `<header class="top"><div><h1>${t}</h1>${right || ''}</div></header>`;
  const topSub = (t, right) => `<header class="top sub"><div><button type="button" class="ico" data-act="back" aria-label="Back">${ic('back')}</button><h1>${t}</h1>${right || ''}</div></header>`;

  /* ---- Rows ---- */
  const sorted = () => S.docs.slice().sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
  function row(d) {
    const st = C.status(d, today()), t = C.totals(d);
    return `<button class="row" data-act="open" data-id="${esc(d.id)}"><i class="tab ${d.type}"></i><span class="mid"><b>${esc(d.cust || (d.type === 'receipt' ? 'Walk-in customer' : 'No customer name'))}</b><span>${esc(d.no)}, ${C.nice(d.date).replace(/ \d+$/, '')}</span></span><span class="end num">${esc(C.money(t.total, d.cur))}<br><span class="tag ${st.key}">${st.label}</span></span></button>`;
  }
  const proCard = () => pro || WEB ? '' : `<section class="pro"><h2>TradeSlip Pro</h2><ul><li>No adverts</li><li>Your logo on every document</li><li>All six document colours</li><li>No “Made with TradeSlip” line</li><li>Sales list for Excel</li></ul><button class="btn" data-act="buy">${A && A.proPrice() ? 'Get Pro for ' + esc(A.proPrice()) : 'Get Pro'}</button><p style="margin-top:9px;font-size:14px">Pay once. It is not a subscription.</p></section>`;

  /* ---- Screens ---- */
  const VIEWS = {
    hello: () => `<div class="hello"><div class="wrap">
      <svg width="62" height="62" viewBox="0 0 62 62" aria-hidden="true"><rect x="19" y="4" width="34" height="44" rx="3" fill="#f8e69a" transform="rotate(10 36 26)"/><rect x="13" y="6" width="34" height="44" rx="3" fill="#f8cfd9" transform="rotate(2 30 28)"/><path d="M8 9h34v45l-5.700-4-5.600 4-5.700-4-5.700 4-5.600-4L8 54z" fill="#fff"/><path d="M15 20h20M15 28h20M15 36h11" stroke="#27307f" stroke-width="3" stroke-linecap="round"/></svg>
      <h1>Your receipt book, on your phone</h1><p>Make a receipt, invoice or quote and send it to your customer on WhatsApp. It works without internet.</p>
      ${WEB && IPHONE && !navigator.standalone ? '<div class="card" style="color:var(--ink)"><h2>Put it on your home screen first</h2><p style="color:var(--soft)">In Safari, tap Share, then Add to Home Screen. Open TradeSlip from there. What you type in Safari does not move across, and Safari may clear it.</p></div>' : ''}
      <form class="card" data-form="hello" novalidate>
        <label class="f"><span>Business name</span><input class="in" name="name" maxlength="80" autocomplete="organization" placeholder="Ada Fabrics" value="${esc(S.biz.name)}"></label>
        <label class="f"><span>Phone number</span><input class="in" name="phone" type="tel" maxlength="40" autocomplete="tel" value="${esc(S.biz.phone)}"></label>
        <label class="f"><span>Currency</span>${curSelect()}</label>
        <button class="btn" style="margin-top:18px">Start</button><button type="button" class="btn ghost" data-act="restore">I have a backup file</button>
      </form></div></div>`,

    home() {
      const code = S.prefs.currency, now = today(), tk = C.takings(S.docs, code), sum = f => tk.filter(f).reduce((s, r) => s + r.amt, 0);
      const recent = sorted().slice(0, 6);
      return `<div class="hero"><div class="wrap"><div class="biz"><span>${esc(S.biz.name || 'TradeSlip')}</span></div>
        <p class="lab">Received today</p><p class="big num">${esc(C.money(sum(r => r.date === now), code))}</p>
        <div class="two num"><p><b>${esc(C.money(sum(r => r.date.slice(0, 7) === now.slice(0, 7)), code))}</b>this month</p><p><b>${esc(C.money(C.owed(S.docs, code), code))}</b>owed to you</p></div></div></div>
        <div class="wrap"><div class="pads">
        <button class="pad receipt" data-act="new" data-type="receipt"><small>They have paid</small>New receipt</button><button class="pad invoice" data-act="new" data-type="invoice"><small>They will pay</small>New invoice</button><button class="pad quote" data-act="new" data-type="quote"><small>They asked the price</small>New quote</button></div>
        <div class="bar"><h2>Recent</h2>${S.docs.length > 6 ? '<button class="link" data-go="records">See all</button>' : ''}</div>
        ${recent.length ? `<div class="list">${recent.map(row).join('')}</div>` : '<div class="empty"><b>No documents yet</b>Tap New receipt to write your first one. It takes about a minute.</div>'}</div>`;
    },

    records: () => top('Records') + `<div class="wrap"><label class="search">${ic('search', 20)}<input id="q" type="search" placeholder="Customer, item or number" aria-label="Search records" value="${esc(q)}"></label>
      <div class="chips">${[['all', 'All'], ['owing', 'Not fully paid'], ['receipt', 'Receipts'], ['invoice', 'Invoices'], ['quote', 'Quotes']].map(f => `<button class="chip" data-act="filter" data-f="${f[0]}" aria-pressed="${f[0] === filter}">${f[1]}</button>`).join('')}</div><div id="found">${found()}</div></div>`,

    edit: () => editView(),

    doc() {
      const d = S.docs.find(x => x.id === arg); if (!d) return topSub('Not found');
      const st = C.status(d, today()), n = C.TYPES[d.type].name, due = d.type !== 'quote' && C.totals(d).due > 0;
      return `<div class="full">${topSub(esc(d.no), `<button class="ico" data-act="edit" aria-label="Edit">${ic('edit')}</button><button class="ico" data-act="delete" aria-label="Delete">${ic('trash')}</button>`)}
        <div class="wrap"><div class="paper" id="paper" style="max-width:${d.type === 'receipt' ? 440 : 640}px" role="img" aria-label="${esc(`${n} ${d.no} for ${d.cust || 'customer'}, ${C.money(C.totals(d).total, d.cur)}, ${st.label}`)}"></div>
        <div class="acts">${due ? `<button class="btn" data-act="pay">${ic('check', 20)}Add payment</button>` : ''}${d.type === 'invoice' && C.totals(d).paid ? `<button class="btn ghost" data-act="toReceipt">Make receipt</button>` : ''}${d.type === 'quote' ? '<button class="btn" data-act="toInvoice">Make invoice</button>' : ''}<button class="btn ghost" data-act="dup">${ic('copy', 20)}Copy as new</button><button class="btn ghost" data-act="saveFile">${ic('save', 20)}Save PDF</button></div></div>
        <div class="foot"><div><button class="btn ghost" data-act="sharePdf">${ic('pdf', 21)}Send PDF</button><button class="btn" data-act="sharePic">${ic('share', 21)}Send picture</button></div></div></div>`;
    },

    sales() {
      const code = S.prefs.currency, tk = C.takings(S.docs, code), now = new Date(), months = [];
      for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ k: C.iso(d).slice(0, 7), n: C.MON[d.getMonth()], v: 0 }); }
      tk.forEach(r => { const m = months.find(x => x.k === r.date.slice(0, 7)); if (m) m.v += r.amt; });
      const pick = months.find(m => m.k === monthPick) || months[5], max = Math.max(1, ...months.map(m => m.v));
      const inM = S.docs.filter(d => d.type !== 'quote' && !d.link && d.cur === code && d.date.slice(0, 7) === pick.k);
      const items = C.tally([].concat(...inM.map(d => d.items)), i => i.name, C.lineTotal).slice(0, 5);
      const people = C.tally(tk.filter(r => r.date.slice(0, 7) === pick.k), r => r.doc.cust, r => r.amt).slice(0, 5);
      const tb = l => `<div class="list">${l.map(x => `<div class="row"><span class="mid"><b>${esc(x.name)}</b></span><span class="end num">${esc(C.money(x.total, code))}</span></div>`).join('')}</div>`;
      return top('Sales') + `<div class="wrap"><div class="card" style="margin-top:0"><p>Received in ${pick.n} ${pick.k.slice(0, 4)}</p><p class="stat num">${esc(C.money(pick.v, code))}</p>
        <div class="bars" style="margin-top:14px">${months.map(m => `<button data-act="month" data-k="${m.k}" aria-pressed="${m === pick}" aria-label="${m.n}, ${esc(C.money(m.v, code))}"><i style="height:${Math.round(m.v / max * 130)}px"></i>${m.n}</button>`).join('')}</div></div>
        <div class="bar"><h2>Best sellers in ${pick.n}</h2></div>${items.length ? tb(items) : '<div class="empty">Items you put on receipts and invoices show up here.</div>'}
        ${people.length ? `<div class="bar"><h2>Top customers in ${pick.n}</h2></div>${tb(people)}` : ''}
        <button class="btn ghost" style="margin-top:20px" data-act="csv">${ic('save', 20)}Sales list for Excel${pro ? '' : ' (Pro)'}</button></div>`;
    },

    settings() {
      const s = (act, i, t, sub) => `<button class="set" ${act}>${ic(i)}<div><b>${t}</b>${sub ? `<span>${sub}</span>` : ''}</div>${ic('next', 18)}</button>`;
      return top('Settings') + `<div class="wrap">${proCard()}${pro ? '<div class="card" style="margin-top:0"><b>TradeSlip Pro is on.</b> Thank you for your support.</div>' : ''}
        <div class="list" style="margin-top:16px">${s('data-go="business"', 'shop', 'Business details', esc(S.biz.name || 'Name, phone, address, bank account'))}${s('data-go="look"', 'paint', 'Logo and colour', 'How your documents look')}${s('data-go="money"', 'coin', 'Currency, tax and message', esc(S.prefs.currency + (S.prefs.taxRate ? `, ${S.prefs.taxLabel} ${S.prefs.taxRate}%` : ', no tax')))}</div>
        <div class="list" style="margin-top:16px">${s('data-act="backup"', 'save', 'Back up', 'Keep a copy of your records somewhere safe')}${s('data-act="restore"', 'open', 'Restore a backup', '')}</div>
        <div class="list" style="margin-top:16px">${pro || WEB ? '' : s('data-act="restorePro"', 'check', 'I already bought Pro', '')}${A && A.adChoices() ? s('data-act="adChoices"', 'lock', 'Advert privacy choices', '') : ''}${s('data-act="privacy"', 'lock', 'Privacy policy', '')}</div>
        <p style="color:var(--soft);text-align:center;margin-top:20px">We cannot see your records.${A ? '<br>Version ' + esc(A.version()) : ''}</p></div>`;
    },

    business() {
      const b = S.biz, f = (k, l, x) => `<label class="f"><span>${l}</span><input class="in" name="${k}" value="${esc(b[k])}" maxlength="120" ${x || ''}></label>`;
      return `<form class="full" data-form="business" novalidate>${topSub('Business details')}<div class="wrap"><div class="card" style="margin-top:0">${f('name', 'Business name')}${f('phone', 'Phone number', 'type="tel"')}${f('email', 'Email (optional)', 'type="email"')}<label class="f"><span>Address (optional)</span><textarea class="in" name="address" rows="2" maxlength="200">${esc(b.address)}</textarea></label></div>
        <div class="card"><h2>Bank account</h2><p style="color:var(--soft);margin:-6px 0 12px">Printed on unpaid invoices so customers know where to pay.</p>${f('bank', 'Bank')}${f('acctNo', 'Account number', 'inputmode="numeric"')}${f('acctName', 'Account name')}</div></div><div class="foot"><div><button class="btn">Save</button></div></div></form>`;
    },
    privacy: () => `${topSub('Privacy policy')}<div class="wrap"><div class="card legal" style="margin-top:0">${$('#privacy').innerHTML}</div></div>`,
    look: () => `${topSub('Logo and colour')}<div class="wrap"><div class="card" style="margin-top:0"><h2>Logo${pro ? '' : ' (Pro)'}</h2><div class="logo">${S.biz.logo ? `<img src="${esc(S.biz.logo)}" alt="Your logo">` : '<div class="no">No logo</div>'}<div style="flex:1"><button class="btn ghost" data-act="logo">${S.biz.logo ? 'Change' : 'Add logo'}</button>${S.biz.logo ? '<button class="btn ghost" data-act="noLogo">Remove</button>' : ''}</div></div></div>
      <div class="card"><h2>Colour</h2><div class="sw">${R.COLORS.map((c, i) => `<button style="background:${c.hex}" data-act="color" data-i="${i}" aria-pressed="${i === useColor()}" aria-label="${c.name}${!pro && i >= FREE_COLORS ? ', Pro' : ''}">${!pro && i >= FREE_COLORS ? ic('lock', 18) : ''}</button>`).join('')}</div></div><div class="paper" id="sample" style="max-width:440px;margin-top:18px"></div></div>`,
    money: () => `<form class="full" data-form="money" novalidate>${topSub('Currency, tax and message')}<div class="wrap"><div class="card" style="margin-top:0"><label class="f"><span>Currency</span>${curSelect()}<small>Documents you have already made keep their own currency.</small></label>
      <div class="g2"><label class="f"><span>Tax name</span><input class="in" name="taxLabel" maxlength="20" value="${esc(S.prefs.taxLabel)}"></label><label class="f"><span>Tax rate (%)</span><input class="in" name="taxRate" inputmode="decimal" maxlength="6" placeholder="0" value="${S.prefs.taxRate || ''}"></label></div><p style="color:var(--soft);font-size:14px;margin-top:6px">Added to new documents. Leave the rate empty if you do not charge tax.</p></div>
      <div class="card"><label class="f"><span>Message at the bottom</span><textarea class="in" name="thanks" rows="2" maxlength="160">${esc(S.prefs.thanks)}</textarea></label><label class="f" style="display:flex;align-items:center;min-height:44px"><input type="checkbox" name="words" ${S.prefs.words ? 'checked' : ''} style="width:24px;height:24px;margin:0 12px 0 0;accent-color:var(--blue)"><b style="font-weight:500">Write the amount in words</b></label></div></div><div class="foot"><div><button class="btn">Save</button></div></div></form>`
  };
  const useColor = () => (pro || S.prefs.color < FREE_COLORS ? S.prefs.color : 0);
  const drawOpts = () => ({ logo: pro ? S.biz.logo : '', color: useColor(), footer: !pro });
  function curSelect() {
    const names = { NGN: 'Nigerian naira', GHS: 'Ghanaian cedi', KES: 'Kenyan shilling', UGX: 'Ugandan shilling', TZS: 'Tanzanian shilling', RWF: 'Rwandan franc', ZAR: 'South African rand', ZMW: 'Zambian kwacha', XOF: 'West African CFA franc', XAF: 'Central African CFA franc', SLE: 'Sierra Leonean leone', GMD: 'Gambian dalasi', USD: 'US dollar', GBP: 'British pound', EUR: 'Euro', INR: 'Indian rupee', AED: 'UAE dirham', CAD: 'Canadian dollar', AUD: 'Australian dollar', PHP: 'Philippine peso' };
    return `<select class="in" name="currency">${Object.keys(names).map(k => `<option value="${k}"${k === S.prefs.currency ? ' selected' : ''}>${names[k]} (${esc(C.cur(k)[0].trim())})</option>`).join('')}</select>`;
  }
  function found() {
    const s = q.trim().toLowerCase(), hits = sorted().filter(d => {
      if (filter === 'owing' ? d.type === 'quote' || d.link || !C.totals(d).due : filter !== 'all' && d.type !== filter) return false;
      return !s || (d.no + ' ' + d.cust + ' ' + d.custPhone + ' ' + d.items.map(i => i.name).join(' ')).toLowerCase().includes(s);
    });
    if (!hits.length) return `<div class="empty" style="margin-top:14px"><b>${S.docs.length ? 'Nothing matches' : 'No records yet'}</b>${S.docs.length ? 'Try another name, or choose All.' : 'Everything you make is kept here.'}</div>`;
    let out = '', last = '';
    hits.slice(0, limit).forEach(d => {
      const m = d.date.slice(0, 7);
      if (m !== last) { out += (last ? '</div>' : '') + `<div class="month">${C.MON[m.slice(5) - 1]} ${m.slice(0, 4)}</div><div class="list">`; last = m; }
      out += row(d);
    });
    return out + '</div>' + (hits.length > limit ? '<button class="btn ghost" style="margin-top:14px" data-act="more">Show more</button>' : '');
  }

  /* ---- Writing a document ---- */
  function newDoc(type) {
    return { id: C.uid(), type, no: C.nextNumber(S, type), date: today(), dueDate: type === 'receipt' ? '' : C.addDays(today(), type === 'invoice' ? 7 : 14), cur: S.prefs.currency, cust: '', custPhone: '',
      items: [{ name: '', qty: 1, price: 0 }], discType: 'amt', discVal: 0, taxRate: S.prefs.taxRate, taxLabel: S.prefs.taxLabel, note: '', link: '', payments: type === 'receipt' ? [{ amt: 0, date: today(), how: 'Cash' }] : [], at: Date.now(), auto: true };
  }
  function startEdit(d) { draft = JSON.parse(JSON.stringify(d)); dirty = false; go('edit'); }
  function keepDraft() { dirty = true; try { localStorage.setItem('draft', JSON.stringify(draft)); } catch (e) { /* the draft copy is only a safety net */ } }
  function dropDraft() { draft = null; dirty = false; try { localStorage.removeItem('draft'); } catch (e) { /* same */ } }
  const HOWS = ['Cash', 'Transfer', 'POS', 'Other'];
  const symPad = () => 14 + C.cur(draft.cur)[0].trim().length * 11 + 6;
  const moneyIn = (attr, v, ph) => `<div class="pre" style="--pl:${symPad()}px"><i>${esc(C.cur(draft.cur)[0].trim())}</i><input class="in num" ${attr} inputmode="decimal" maxlength="16" placeholder="${ph || '0'}" value="${esc(v)}"></div>`;
  function itemHtml(it, i) {
    return `<div class="item" data-i="${i}"><div class="l1"><input class="in" data-k="name" maxlength="120" placeholder="Item or service" aria-label="Item ${i + 1} name" value="${esc(it.name)}">${draft.items.length > 1 ? `<button type="button" class="ico" data-act="delItem" data-i="${i}" aria-label="Remove item ${i + 1}">${ic('x', 20)}</button>` : ''}</div><div class="hint"></div>
      <div class="l2"><input class="in num" data-k="qty" inputmode="decimal" maxlength="9" placeholder="Qty" aria-label="Quantity" value="${it.qty || ''}">${moneyIn('data-k="price" aria-label="Price each"', C.plain(it.price, draft.cur), 'Price')}<span class="sum num">${esc(C.money(C.lineTotal(it), draft.cur))}</span></div></div>`;
  }
  function editView() {
    const d = draft, n = C.TYPES[d.type].name, exists = S.docs.some(x => x.id === d.id), pay = d.type === 'receipt' ? d.payments[0] || (d.payments[0] = { amt: 0, date: d.date, how: 'Cash' }) : null;
    return `<form class="full" data-form="edit" novalidate>${topSub((exists ? 'Edit ' : 'New ') + n.toLowerCase())}<div class="wrap">
      <div class="card" style="margin-top:0"><label class="f"><span>Customer</span><input class="in" name="cust" maxlength="100" autocomplete="off" placeholder="${d.type === 'receipt' ? 'Leave empty for a walk-in' : 'Customer or company name'}" value="${esc(d.cust)}"></label><div class="hint" id="custHint"></div><label class="f"><span>Customer phone or email (optional)</span><input class="in" name="custPhone" maxlength="60" autocomplete="off" value="${esc(d.custPhone)}"></label></div>
      <div class="card"><h2>Items</h2><div id="items">${d.items.map(itemHtml).join('')}</div><p class="err" id="itemErr" hidden></p><button type="button" class="btn ghost" data-act="addItem">${ic('plus', 20)}Add another item</button></div>
      <div class="card"><div class="f"><span>Discount</span><div style="display:grid;grid-template-columns:1fr 112px;gap:10px"><input class="in num" name="disc" inputmode="decimal" maxlength="16" placeholder="0" aria-label="Discount" value="${esc(d.discType === 'pct' ? d.discVal || '' : C.plain(d.discVal, d.cur))}"><div class="seg"><button type="button" data-act="disc" data-t="amt" aria-pressed="${d.discType === 'amt'}" aria-label="Amount">${esc(C.cur(d.cur)[0].trim())}</button><button type="button" data-act="disc" data-t="pct" aria-pressed="${d.discType === 'pct'}">%</button></div></div></div>
        <label class="f"><span>${esc(d.taxLabel || 'Tax')} (%)</span><input class="in num" name="taxRate" inputmode="decimal" maxlength="6" placeholder="0" value="${d.taxRate || ''}"></label><div class="sums num" id="sums" style="margin-top:14px"></div></div>
      ${pay ? `<div class="card"><h2>Payment</h2><div class="f"><span>Amount received</span>${moneyIn('name="paid" aria-label="Amount received"', d.auto ? '' : C.plain(pay.amt, d.cur))}<small id="payNote"></small></div><div class="f"><span>Paid by</span><div class="seg">${HOWS.map(h => `<button type="button" data-act="how" data-h="${h}" aria-pressed="${pay.how === h}">${h}</button>`).join('')}</div></div></div>` : ''}
      <div class="card"><div class="${d.type === 'receipt' ? '' : 'g2'}"${d.type === 'receipt' ? '' : ' style="margin-top:-12px"'}><label class="f"><span>Date</span><input class="in" type="date" name="date" value="${d.date}"></label>${d.type === 'receipt' ? '' : `<label class="f"><span>${d.type === 'quote' ? 'Valid until' : 'Pay before'}</span><input class="in" type="date" name="dueDate" value="${d.dueDate}"></label>`}</div>
        <label class="f" style="margin-top:12px"><span>Number</span><input class="in" name="no" maxlength="24" autocomplete="off" value="${esc(d.no)}"></label><p class="err" id="noErr" hidden></p><label class="f"><span>Note (optional)</span><textarea class="in" name="note" rows="2" maxlength="500">${esc(d.note)}</textarea></label></div></div>
      <div class="foot"><div><p class="tot"><span>Total</span><b class="num" id="ft"></b></p><button class="btn">Save ${n.toLowerCase()}</button></div></div></form>`;
  }
  function refreshSums() {
    const d = draft; if (d.auto && d.type === 'receipt') { d.payments = [Object.assign(d.payments[0] || { how: 'Cash' }, { amt: C.totals(Object.assign({}, d, { payments: [] })).total })]; }
    const t = C.totals(d), m = v => esc(C.money(v, d.cur));
    $('#sums').innerHTML = `${t.disc || t.tax ? `<div><span>Subtotal</span><span>${m(t.sub)}</span></div>` : ''}${t.disc ? `<div><span>Discount</span><span>-${m(t.disc)}</span></div>` : ''}${t.tax ? `<div><span>${esc(d.taxLabel || 'Tax')}</span><span>${m(t.tax)}</span></div>` : ''}<div class="t"><span>Total</span><span>${m(t.total)}</span></div>`;
    $('#ft').textContent = C.money(t.total, d.cur);
    const pn = $('#payNote'); if (pn) { pn.textContent = d.auto ? 'Leave empty if they paid the full amount.' : t.due ? 'Balance left: ' + C.money(t.due, d.cur) : t.change ? 'Change to give: ' + C.money(t.change, d.cur) : 'Paid in full.'; $('[name=paid]').placeholder = C.plain(t.total, d.cur) || '0'; }
  }
  function known(kind) { // names used before, newest first
    const seen = new Map();
    sorted().forEach(d => (kind === 'cust' ? [{ name: d.cust, extra: d.custPhone }] : d.items.map(i => ({ name: i.name, extra: i.price, cur: d.cur }))).forEach(x => { const k = x.name.trim().toLowerCase(); if (k && !seen.has(k)) seen.set(k, x); }));
    return Array.from(seen.values());
  }
  function hint(el, kind, text, i) {
    const s = text.trim().toLowerCase(), l = known(kind).filter(x => x.name.toLowerCase().includes(s) && x.name.toLowerCase() !== s).slice(0, 5);
    el.innerHTML = l.map(x => `<button type="button" class="chip" data-act="use" data-kind="${kind}" data-i="${i}" data-name="${esc(x.name)}">${esc(x.name)}</button>`).join('');
  }
  function saveDoc() {
    const d = draft, bad = (el, box, msg) => { box.textContent = msg; box.hidden = false; el.classList.add('wrong'); el.focus(); el.scrollIntoView({ block: 'center' }); };
    const filled = d.items.filter(i => i.name.trim() || i.price);
    if (!filled.length) return bad($('#items [data-k=name]'), $('#itemErr'), 'Add at least one item with a price.');
    const noPrice = d.items.findIndex(i => (i.name.trim() || i.price) && (!i.price || !i.qty));
    if (noPrice >= 0) return bad($(`.item[data-i="${noPrice}"] [data-k=${d.items[noPrice].price ? 'qty' : 'price'}]`), $('#itemErr'), d.items[noPrice].price ? 'Enter how many.' : 'Enter a price for this item.');
    d.no = d.no.trim() || C.nextNumber(S, d.type);
    if (S.docs.some(x => x.id !== d.id && x.no.toLowerCase() === d.no.toLowerCase())) return bad($('[name=no]'), $('#noErr'), 'You have already used this number.');
    d.items = filled; d.cust = d.cust.trim(); d.date = d.date || today();
    refreshSums();
    if (d.type === 'receipt') d.payments = d.payments.filter(p => p.amt > 0).map(p => Object.assign(p, { date: d.date }));
    const at = S.docs.findIndex(x => x.id === d.id), saved = Object.assign({}, d); delete saved.auto;
    if (at >= 0) S.docs[at] = saved; else { S.docs.push(saved); C.claimNumber(S, saved); }
    save(); dropDraft(); go('doc', saved.id);
  }
  const current = () => S.docs.find(d => d.id === arg);
  const fileName = d => (C.TYPES[d.type].name + ' ' + d.no + (d.cust ? ' ' + d.cust : '')).replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 70);
  async function showPaper(id, d) {
    const cs = await R.draw(d, S.biz, S.prefs, drawOpts()), box = $(id);
    if (!box) return;
    box.textContent = ''; // shown as pictures: some older phones leave a large canvas blank
    cs.forEach(c => { const i = new Image(); i.alt = ''; i.width = c.width; i.height = c.height; i.src = c.toDataURL('image/png'); box.appendChild(i); });
  }
  async function output(kind) {
    const d = current(); if (!d) return;
    const cs = await R.draw(d, S.biz, S.prefs, drawOpts()), name = fileName(d);
    if (kind === 'pic') { const p = R.toImage(cs); send(p.b64, name + '.' + p.ext, p.mime, 'share'); }
    else send(R.toPdf(cs, name, d.type !== 'receipt'), name + '.pdf', 'application/pdf', kind === 'save' ? 'save' : 'share');
    if (A && kind !== 'save' && !pro) A.afterShare();
  }
  const wantPro = what => sheet(WEB ? `<h2>${what} is part of Pro</h2><p>Pro is sold in the TradeSlip app, not in this web version.</p><button type="button" class="btn" data-act="closeSheet">OK</button>` : `<h2>${what} is part of Pro</h2><p>Pay once to remove adverts and unlock your logo, all colours and the Excel list.</p><button type="button" class="btn" data-act="buy">${A && A.proPrice() ? 'Get Pro for ' + esc(A.proPrice()) : 'Get Pro'}</button><button type="button" class="btn ghost" data-act="closeSheet">Not now</button>`);

  function pickFile(accept, fn) { const f = $('#file'); f.value = ''; f.accept = accept; f.onchange = () => { if (f.files[0]) fn(f.files[0]); }; f.click(); }
  function readLogo(file) {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const f = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * f)); c.height = Math.max(1, Math.round(img.height * f));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); S.biz.logo = c.toDataURL('image/png'); URL.revokeObjectURL(url); save(); paint(); toast('Logo added');
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('That file is not a picture we can read. Try a JPG or PNG.'); };
    img.src = url;
  }
  let incoming = null;
  async function readBackup(file) {
    try { incoming = C.clean(JSON.parse(await file.text())); } catch (e) { return toast('That is not a TradeSlip backup file.'); }
    const n = incoming.docs.length, have = S.docs.length;
    if (!have) return ACTS.doRestore();
    sheet(`<h2>Replace your records?</h2><p>The backup has ${n} document${n === 1 ? '' : 's'}. The ${have} on this phone will be removed.</p><button type="button" class="btn bad" data-act="doRestore">Replace my records</button><button type="button" class="btn ghost" data-act="closeSheet">Cancel</button>`);
  }

  /* ---- What taps do ---- */
  const ACTS = {
    back, closeSheet, discard: leave,
    scrim(b, e) { if (e.target === b) closeSheet(); },
    new: b => startEdit(newDoc(b.dataset.type)),
    open: b => go('doc', b.dataset.id),
    filter(b) { filter = b.dataset.f; limit = 60; document.querySelectorAll('.chips .chip').forEach(c => c.setAttribute('aria-pressed', c === b)); $('#found').innerHTML = found(); },
    more() { limit += 60; $('#found').innerHTML = found(); },
    month(b) { monthPick = b.dataset.k; const y = $('#view').scrollTop; paint(); $('#view').scrollTop = y; },
    addItem() { draft.items.push({ name: '', qty: 1, price: 0 }); redrawItems(); keepDraft(); $('.item:last-child [data-k=name]').focus(); },
    delItem(b) { draft.items.splice(Number(b.dataset.i), 1); redrawItems(); refreshSums(); keepDraft(); },
    use(b) {
      const x = known(b.dataset.kind).find(k => k.name === b.dataset.name); if (!x) return;
      if (b.dataset.kind === 'cust') { draft.cust = x.name; draft.custPhone = x.extra || draft.custPhone; $('[name=cust]').value = draft.cust; $('[name=custPhone]').value = draft.custPhone; $('#custHint').innerHTML = ''; }
      else { const it = draft.items[b.dataset.i]; it.name = x.name; if (x.cur === draft.cur) it.price = x.extra; redrawItems(); refreshSums(); }
      keepDraft();
    },
    disc(b) { draft.discType = b.dataset.t; readDisc(); b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); refreshSums(); keepDraft(); },
    how(b) { draft.payments[0].how = b.dataset.h; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); keepDraft(); },
    edit() { const d = current(); startEdit(d.type === 'receipt' && !d.payments.length ? Object.assign({}, d, { payments: [{ amt: 0, date: d.date, how: 'Cash' }] }) : d); },
    dup() { const d = current(), n = newDoc(d.type); startEdit(Object.assign(n, { cust: d.cust, custPhone: d.custPhone, cur: d.cur, items: d.items, discType: d.discType, discVal: d.discVal, taxRate: d.taxRate, taxLabel: d.taxLabel, note: d.note })); },
    toInvoice() { const d = current(), n = newDoc('invoice'); startEdit(Object.assign(n, { cust: d.cust, custPhone: d.custPhone, cur: d.cur, items: d.items, discType: d.discType, discVal: d.discVal, taxRate: d.taxRate, taxLabel: d.taxLabel, note: d.note })); },
    toReceipt() {
      const d = current(), old = S.docs.find(x => x.link === d.id), last = d.payments[d.payments.length - 1];
      const r = Object.assign(JSON.parse(JSON.stringify(d)), { id: old ? old.id : C.uid(), type: 'receipt', no: old ? old.no : C.nextNumber(S, 'receipt'), date: last.date || today(), dueDate: '', link: d.id, at: Date.now() });
      if (old) S.docs[S.docs.indexOf(old)] = r; else { S.docs.push(r); C.claimNumber(S, r); }
      save(); go('doc', r.id); toast(old ? 'Receipt updated' : 'Receipt made for ' + d.no);
    },
    pay() {
      const d = current(), t = C.totals(d); let how = 'Cash'; draft = null;
      const sym = C.cur(d.cur)[0].trim();
      sheet(`<h2>Add payment</h2><p>${esc(C.money(t.due, d.cur))} is still owed.</p><div class="f"><span>Amount received</span><div class="pre" style="--pl:${20 + sym.length * 11}px"><i>${esc(sym)}</i><input class="in num" name="amt" aria-label="Amount received" inputmode="decimal" maxlength="16" value="${C.plain(t.due, d.cur)}"></div></div><label class="f"><span>Date</span><input class="in" type="date" name="date" value="${today()}"></label><div class="f"><span>Paid by</span><div class="seg">${HOWS.map(h => `<button type="button" data-act="payHow" aria-pressed="${h === how}">${h}</button>`).join('')}</div></div><button class="btn">Save payment</button>`,
        f => {
          const amt = C.parseMoney(f.amt.value, d.cur); if (!amt) { f.amt.classList.add('wrong'); return f.amt.focus(); }
          d.payments.push({ amt, date: f.date.value || today(), how: $('.sheet [data-act=payHow][aria-pressed=true]').textContent }); save(); paint(); toast(C.totals(d).due ? 'Payment saved' : 'Paid in full');
        });
    },
    payHow(b) { b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); },
    delete() { const d = current(); sheet(`<h2>Delete ${esc(d.no)}?</h2><p>This also takes it out of your sales. It cannot be undone.</p><button type="button" class="btn bad" data-act="doDelete">Delete</button><button type="button" class="btn ghost" data-act="closeSheet">Keep it</button>`); },
    doDelete() { S.docs = S.docs.filter(d => d.id !== arg); S.docs.forEach(d => { if (d.link === arg) d.link = ''; }); save(); go(cameFrom); toast('Deleted'); },
    sharePic: () => output('pic'), sharePdf: () => output('pdf'), saveFile: () => output('save'),
    csv() { if (!pro) return wantPro('The Excel list'); send(utf8b64(C.csv(S.docs, S.prefs.currency)), 'TradeSlip sales.csv', 'text/csv', 'share'); },
    backup() { send(utf8b64(JSON.stringify(S)), 'TradeSlip backup ' + today() + '.json', 'application/json', 'save'); },
    restore() { pickFile('application/json,.json,application/octet-stream,text/plain', readBackup); },
    doRestore() { if (!incoming) return; S = incoming; S.setup = true; incoming = null; save(); go('home'); toast('Backup restored'); },
    logo() { if (!pro) return wantPro('Your logo'); pickFile('image/*', readLogo); },
    noLogo() { S.biz.logo = ''; save(); paint(); },
    color(b) { const i = Number(b.dataset.i); if (!pro && i >= FREE_COLORS) return wantPro('This colour'); S.prefs.color = i; save(); const y = $('#view').scrollTop; paint(); $('#view').scrollTop = y; },
    buy() { closeSheet(); if (A) A.buyPro(); else toast('Buying works in the installed app.'); },
    restorePro() { if (A) A.restorePro(); else toast('This works in the installed app.'); },
    sendNow() { closeSheet(); if (ready) navigator.share({ files: ready }).catch(() => {}); },
    adChoices() { A.openAdChoices(); },
    privacy: () => go('privacy')
  };
  window.onPro = function (on, msg) { const was = pro; pro = !!on; if (msg) toast(msg); if (was !== pro && view !== 'edit') paint(); };
  window.onMessage = toast;

  function redrawItems() { $('#items').innerHTML = draft.items.map(itemHtml).join(''); }
  function readDisc() { const v = $('[name=disc]').value; draft.discVal = draft.discType === 'pct' ? Math.min(100, C.parseNum(v)) : C.parseMoney(v, draft.cur); }
  const FORMS = {
    hello(form) { const f = form.elements; S.biz.name = f.name.value.trim(); S.biz.phone = f.phone.value.trim(); S.prefs.currency = f.currency.value; if (!S.biz.name) { f.name.classList.add('wrong'); return f.name.focus(); } S.setup = true; save(); go('home'); },
    business(f) { ['name', 'phone', 'email', 'address', 'bank', 'acctNo', 'acctName'].forEach(k => { S.biz[k] = f.elements[k].value.trim(); }); save(); go('settings'); toast('Saved'); },
    money(f) { const e = f.elements; Object.assign(S.prefs, { currency: e.currency.value, taxLabel: e.taxLabel.value.trim() || 'Tax', taxRate: Math.min(100, C.parseNum(e.taxRate.value)), thanks: e.thanks.value.trim(), words: e.words.checked }); save(); go('settings'); toast('Saved'); },
    edit: saveDoc
  };
  const AFTER = {
    edit: refreshSums,
    doc() { const d = current(); if (d) showPaper('#paper', d); },
    look() { showPaper('#sample', { type: 'receipt', no: 'RCT-0001', date: today(), cur: S.prefs.currency, cust: 'Sample customer', custPhone: '', items: [{ name: 'Sample item', qty: 2, price: 5000 * C.pow(S.prefs.currency) }], discType: 'amt', discVal: 0, taxRate: 0, note: '', payments: [{ amt: 10000 * C.pow(S.prefs.currency), date: today(), how: 'Cash' }] }); }
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-go],[data-act]'); if (!b) return;
    if (b.dataset.go) return go(b.dataset.go);
    ACTS[b.dataset.act](b, e);
  });
  document.addEventListener('submit', e => {
    e.preventDefault(); if (document.activeElement && e.target.dataset.form !== 'edit') document.activeElement.blur();
    if (e.target.dataset.form) FORMS[e.target.dataset.form](e.target);
    else if (onSheet) onSheet(e.target.elements);
  });
  document.addEventListener('focusin', e => {
    if (view !== 'edit' || !draft) return;
    if (e.target.name === 'cust') hint($('#custHint'), 'cust', draft.cust, 0);
    if (e.target.dataset.k === 'name') { document.querySelectorAll('.item .hint').forEach(h => { h.innerHTML = ''; }); const i = e.target.closest('.item').dataset.i; hint($('.hint', e.target.closest('.item')), 'item', draft.items[i].name, i); }
  });
  document.addEventListener('input', e => {
    const t = e.target; t.classList.remove('wrong');
    if (t.id === 'q') { q = t.value; limit = 60; $('#found').innerHTML = found(); return; }
    if (view !== 'edit' || !draft || $('#layer').firstChild) return;
    const v = t.value, box = t.closest('.item');
    if (box) {
      const it = draft.items[box.dataset.i], k = t.dataset.k;
      if (k === 'name') { it.name = v; hint($('.hint', box), 'item', v, box.dataset.i); }
      if (k === 'qty') it.qty = Math.min(999999, C.parseNum(v));
      if (k === 'price') it.price = C.parseMoney(v, draft.cur);
      $('.sum', box).textContent = C.money(C.lineTotal(it), draft.cur); $('#itemErr').hidden = true;
    } else if (t.name === 'cust') { draft.cust = v; hint($('#custHint'), 'cust', v, 0); }
    else if (t.name === 'disc') readDisc();
    else if (t.name === 'taxRate') draft.taxRate = Math.min(100, C.parseNum(v));
    else if (t.name === 'paid') { draft.auto = v.trim() === ''; draft.payments[0].amt = C.parseMoney(v, draft.cur); }
    else if (t.name === 'no') { draft.no = v; $('#noErr').hidden = true; }
    else if (['custPhone', 'date', 'dueDate', 'note'].includes(t.name)) draft[t.name] = v;
    refreshSums(); keepDraft();
  });

  /* ---- Start ---- */
  $('#privacy').content.querySelectorAll('[data-on]').forEach(n => { if (!n.dataset.on.split(' ').includes(ON)) n.remove(); });
  try { const s = store.get(); S = s ? C.clean(JSON.parse(s)) : C.blank(); } catch (e) { S = C.blank(); if (A) A.keepDamaged(); }
  let d0 = null; try { d0 = JSON.parse(localStorage.getItem('draft')); } catch (e) { /* no draft */ }
  if (S.setup && d0 && d0.id && C.TYPES[d0.type] && Array.isArray(d0.items) && Array.isArray(d0.payments)) { draft = d0; dirty = true; view = 'edit'; paint(); toast('Picked up where you stopped'); }
  else go(S.setup ? 'home' : 'hello');
})();
