'use strict';

/* ================= sabitler ================= */
const KEY = 'butce.v1';
const VERSION = '1.0.0';

const AREAS = {
  cash:   { name: 'Nakit + Banka Kartı', short: 'Nakit/Banka', color: 'var(--cash)',   hint: 'ör. Köfteci Yusuf' },
  card:   { name: 'Kredi Kartı',         short: 'Kredi Kartı', color: 'var(--card-c)', hint: 'ör. Aralık ekstresi' },
  bill:   { name: 'Fatura',              short: 'Fatura',      color: 'var(--bill)',   hint: 'ör. Aralık faturası' },
  gift:   { name: 'Hediye Kartı',        short: 'Hediye Kartı',color: 'var(--gift)',   hint: 'ör. Market' },
  income: { name: 'Gelir',               short: 'Gelir',       color: 'var(--income)', hint: 'ör. Kasım ayı maaş' },
};
const AREA_ORDER = ['cash', 'card', 'bill', 'gift', 'income'];
const MONTH_ABBR = ['OCK', 'ŞBT', 'MRT', 'NSN', 'MYS', 'HZR', 'TMZ', 'AĞS', 'EYL', 'EKM', 'KSM', 'ARLK'];
const MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const MONTH_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const DEVIR = 'Önceki aydan devir';

function defaultState() {
  return {
    version: 1,
    settings: { payday: 10, dailyLimit: 1000 },
    categories: {
      cash: ['Market', 'Yemek', 'Eczane', 'Hanıma', 'Otopark', 'Mazot', 'HGS', 'Ebebek', 'Ekmek/Simit', 'Cafe', 'Kira', 'Yatırım', 'Diğer'],
      card: ['Yapı Kredi', 'Akbank', 'Enpara', 'Kuveyttürk', 'Garanti', 'QNB', 'Ziraat'],
      bill: ['Hanım Tel', 'Elektrik', 'Telefon', 'Su', 'Doğalgaz', 'İnternet'],
      gift: ['A (Arge)', 'B (Birey)'],
      income: ['Maaş', DEVIR, 'Kredi', 'Diğer gelir'],
      debt: ['EKO', 'EKO SNL', 'QNB', 'ZİRAAT', 'ENPARA', 'FIBABANK', 'KUVEYTTÜRK', 'GARANTİ', 'AKBANK'],
    },
    entries: [],       // {id, area, date:'YYYY-MM-DD', cat, note, amount}
    installments: [],  // {id, bank, name, monthly, count, start:'YYYY-MM'}
    notes: {},         // dönem anahtarı -> metin
    lastBackup: null,
  };
}

/* ================= depolama ================= */
let S = load();
function load() {
  const d = defaultState();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    return {
      ...d, ...s,
      settings: { ...d.settings, ...(s.settings || {}) },
      categories: { ...d.categories, ...(s.categories || {}) },
      notes: s.notes || {},
    };
  } catch (e) { return d; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ================= yardımcılar ================= */
const pad = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayStr = () => dstr(new Date());
const daysBetween = (a, b) => Math.round((parseD(a) - parseD(b)) / 86400000); // a - b
const daysInMonth = (y, m) => new Date(y, m, 0).getDate(); // m: 1-12
const fmtD = s => { const d = parseD(s); return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`; };
const fmtDY = s => { const d = parseD(s); return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`; };
const nf = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = n => nf.format(n || 0) + ' ₺';
const r2 = n => Math.round(n * 100) / 100;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = sel => document.querySelector(sel);

function parseAmount(s) {
  s = String(s).trim().replace(/[\s₺]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? r2(n) : NaN;
}

/* ---- ay (YYYY-MM) ve dönem ---- */
function ymAdd(ym, n) {
  let [y, m] = ym.split('-').map(Number);
  m += n; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
  return `${y}-${pad(m)}`;
}
function payDate(ym) { // o ayın maaş günü
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${pad(Math.min(S.settings.payday, daysInMonth(y, m)))}`;
}
function periodOf(date) { // dönem anahtarı = dönemin başladığı ay
  const ym = date.slice(0, 7);
  return date >= payDate(ym) ? ym : ymAdd(ym, -1);
}
function periodInfo(key) {
  const start = payDate(key);
  const nextPay = payDate(ymAdd(key, 1));
  const endD = parseD(nextPay); endD.setDate(endD.getDate() - 1);
  const m = Number(key.slice(5));
  return { key, start, end: dstr(endD), nextPay, label: `${MONTH_ABBR[m - 1]}-${MONTH_ABBR[m % 12]}` };
}
const entriesOf = key => S.entries.filter(e => periodOf(e.date) === key);

/* ================= hesaplar (Excel ARALK-OCK sayfasıyla aynı) ================= */
function summary(key, today = todayStr()) {
  const p = periodInfo(key);
  const t = { cash: 0, card: 0, bill: 0, gift: 0, income: 0 };
  let billPending = 0;
  const pendingBills = [];
  for (const e of entriesOf(key)) {
    if (e.area === 'bill' && e.date > today) { billPending += e.amount; pendingBills.push(e); continue; }
    t[e.area] += e.amount;
  }
  const genel = t.cash + t.card + t.bill;                     // GENEL TOPLAM
  const genelGift = genel + t.gift;                           // GENEL TOPLAM + HEDİYE KARTI
  const kalan = t.income - genel;                             // KALAN
  const isCurrent = today >= p.start && today <= p.end;
  const days = isCurrent ? daysBetween(p.nextPay, today) : 0; // GÜN
  const L = S.settings.dailyLimit;
  const dailySpend = days > 0 ? kalan / days : null;          // GÜNLÜK HARCAMA LİMİTİ
  const maxToday = kalan < 1 ? 0 : kalan - (L * days - L);    // BUGÜN HARCANABİLECEK MAKSİMUM
  return { p, t, billPending, pendingBills, genel, genelGift, kalan, isCurrent, days, dailySpend, maxToday };
}

/* ================= arayüz durumu ================= */
const UI = {
  tab: 'ozet',
  period: periodOf(todayStr()),
  year: new Date().getFullYear(),
  filter: 'all',
};

function render() {
  const top = $('.topbar');
  top.classList.remove('hide-nav');
  if (UI.tab === 'borclar') {
    $('#periodName').textContent = String(UI.year);
    $('#periodRange').textContent = 'Taksit planı';
  } else if (UI.tab === 'ayarlar') {
    top.classList.add('hide-nav');
    $('#periodName').textContent = 'Ayarlar';
    $('#periodRange').textContent = '';
  } else {
    const p = periodInfo(UI.period);
    $('#periodName').textContent = p.label;
    $('#periodRange').textContent = `${fmtDY(p.start)} – ${fmtDY(p.end)}` + (UI.period === periodOf(todayStr()) ? ' · bu dönem' : '');
  }
  $('#fab').style.display = UI.tab === 'ayarlar' ? 'none' : '';
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === UI.tab));
  const v = $('#view');
  v.innerHTML = ({ ozet: viewOzet, kalemler: viewKalemler, borclar: viewBorclar, ayarlar: viewAyarlar })[UI.tab]();
  bindView();
}

/* ---------------- Özet ---------------- */
function viewOzet() {
  const s = summary(UI.period);
  let h = '';

  if (S.entries.length && daysSinceBackup() > 14) {
    h += `<div class="card small">Son yedek: ${S.lastBackup ? fmtDY(S.lastBackup) : 'hiç alınmadı'}.
      <button class="link" data-act="goto-backup">Yedek al</button></div>`;
  }

  if (s.isCurrent) {
    h += `<div class="card hero">
      <div class="label">Bugün harcanabilecek maksimum</div>
      <div class="big num ${s.maxToday < 0 ? 'neg' : ''}">${money(s.maxToday)}</div>
      <div class="small muted">Günlük limit ${money(S.settings.dailyLimit)} · maaşa ${s.days} gün</div>
    </div>`;
  } else {
    h += `<div class="card hero">
      <div class="label">Dönem sonu kalan</div>
      <div class="big num ${s.kalan < 0 ? 'neg' : 'pos'}">${money(s.kalan)}</div>
    </div>`;
  }

  h += `<div class="grid2">
    <div class="card stat"><div class="label">Gelir</div><div class="val num pos">${money(s.t.income)}</div></div>
    <div class="card stat"><div class="label">Genel toplam</div><div class="val num">${money(s.genel)}</div></div>
    <div class="card stat"><div class="label">Kalan</div><div class="val num ${s.kalan < 0 ? 'neg' : ''}">${money(s.kalan)}</div></div>
    <div class="card stat"><div class="label">Günlük harcama limiti</div><div class="val num">${s.dailySpend == null ? '–' : money(s.dailySpend)}</div></div>
  </div>`;

  h += `<div class="card"><h3>Alanlar</h3>`;
  for (const a of ['cash', 'card', 'bill']) {
    const extra = a === 'bill' && s.billPending ? ` <span class="badge">+${money(s.billPending)} bekliyor</span>` : '';
    h += `<div class="row"><div class="l"><span class="dot" style="background:${AREAS[a].color}"></span>${AREAS[a].name}${extra}</div><div class="r">${money(s.t[a])}</div></div>`;
  }
  h += `<div class="row total"><div class="l">Genel toplam</div><div class="r">${money(s.genel)}</div></div>`;
  h += `<div class="row"><div class="l"><span class="dot" style="background:${AREAS.gift.color}"></span>Hediye kartı</div><div class="r">${money(s.t.gift)}</div></div>`;
  h += `<div class="row total"><div class="l">Genel toplam + hediye kartı</div><div class="r">${money(s.genelGift)}</div></div>`;
  h += `</div>`;

  // hediye kartları kart bazında
  const giftByCat = {};
  entriesOf(UI.period).filter(e => e.area === 'gift').forEach(e => giftByCat[e.cat] = (giftByCat[e.cat] || 0) + e.amount);
  if (Object.keys(giftByCat).length) {
    h += `<div class="card"><h3>Hediye kartları</h3>` +
      Object.entries(giftByCat).map(([c, v]) => `<div class="row"><div class="l">${esc(c)}</div><div class="r">${money(v)}</div></div>`).join('') + `</div>`;
  }

  if (s.pendingBills.length) {
    h += `<div class="card"><h3>Bekleyen faturalar</h3>` +
      s.pendingBills.sort((a, b) => a.date.localeCompare(b.date)).map(e =>
        `<div class="row"><div class="l">${esc(e.cat)} <span class="muted small">${fmtD(e.date)}</span></div><div class="r">${money(e.amount)}</div></div>`).join('') + `</div>`;
  }

  // dönem başı yardımcıları
  const prevKey = ymAdd(UI.period, -1);
  const cur = entriesOf(UI.period);
  const prev = entriesOf(prevKey);
  let actions = '';
  if (prev.length && !cur.some(e => e.area === 'income' && e.cat === DEVIR)) {
    const pk = summary(prevKey, '9999-12-31').kalan;
    actions += `<button class="btn secondary" data-act="devir">${periodInfo(prevKey).label} döneminden devir ekle (${money(pk)})</button>`;
  }
  if (prev.some(e => e.area === 'bill') && !cur.some(e => e.area === 'bill')) {
    actions += `<button class="btn secondary" data-act="copy-bills">Faturaları ${periodInfo(prevKey).label} döneminden kopyala</button>`;
  }
  if (actions) h += `<div class="card"><h3>Dönem başı</h3>${actions}</div>`;

  h += `<div class="card"><h3>Dönem notu</h3>
    <textarea id="periodNote" placeholder="ör. Arge hediye karta 205 ₺ yüklendi">${esc(S.notes[UI.period] || '')}</textarea></div>`;
  return h;
}

/* ---------------- Kalemler ---------------- */
function viewKalemler() {
  const chips = [['all', 'Tümü'], ...AREA_ORDER.map(a => [a, AREAS[a].short])]
    .map(([k, n]) => `<button class="chip ${UI.filter === k ? 'active' : ''}" data-filter="${k}">${n}</button>`).join('');
  let list = entriesOf(UI.period).filter(e => UI.filter === 'all' || e.area === UI.filter);
  list.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const today = todayStr();

  let h = `<div class="chips">${chips}</div>`;
  if (UI.filter !== 'all') {
    const tot = list.filter(e => !(e.area === 'bill' && e.date > today)).reduce((x, e) => x + e.amount, 0);
    h += `<div class="card"><div class="row total"><div class="l">${AREAS[UI.filter].name} toplamı</div><div class="r">${money(tot)}</div></div></div>`;
  }
  if (!list.length) return h + `<div class="empty">Bu dönemde kalem yok.<br>Eklemek için + düğmesine dokun.</div>`;

  h += '<div class="list">';
  let lastDay = null;
  list.forEach((e, i) => {
    if (e.date !== lastDay) { h += `<div class="day-h">${fmtDY(e.date)}</div>`; lastDay = e.date; }
    const isLast = i === list.length - 1 || list[i + 1].date !== e.date;
    const pending = e.area === 'bill' && e.date > today;
    const sign = e.area === 'income' ? 'pos' : '';
    h += `<button class="item ${isLast ? 'last' : ''} ${pending ? 'pending' : ''}" data-edit="${e.id}">
      <span class="dot" style="background:${AREAS[e.area].color}"></span>
      <span class="t"><div class="t1">${esc(e.cat)}${e.note ? ' · ' + esc(e.note) : ''}</div>
      <div class="t2">${AREAS[e.area].short}${pending ? '<span class="badge">bekliyor</span>' : ''}</div></span>
      <span class="amt ${sign}">${e.area === 'income' ? '+' : ''}${money(e.amount)}</span></button>`;
  });
  return h + '</div>';
}

/* ---------------- Borçlar (taksit planı) ---------------- */
function installmentPayments(inst) {
  const out = [];
  for (let i = 0; i < inst.count; i++) out.push({ ym: ymAdd(inst.start, i), no: i + 1, amount: inst.monthly, inst });
  return out;
}
function viewBorclar() {
  const all = S.installments.flatMap(installmentPayments);
  const thisYm = todayStr().slice(0, 7);
  const yearTotal = all.filter(p => p.ym.startsWith(UI.year + '-')).reduce((x, p) => x + p.amount, 0);
  const remaining = all.filter(p => p.ym >= thisYm).reduce((x, p) => x + p.amount, 0);

  let h = `<div class="grid2">
    <div class="card stat"><div class="label">${UI.year} toplam</div><div class="val num">${money(yearTotal)}</div></div>
    <div class="card stat"><div class="label">Bu aydan itibaren kalan</div><div class="val num">${money(remaining)}</div></div>
  </div>`;

  if (!S.installments.length) {
    return h + `<div class="empty">Henüz taksitli borç yok.<br>+ ile ekle: banka, aylık tutar, taksit sayısı, ilk taksit ayı.</div>`;
  }

  for (let m = 1; m <= 12; m++) {
    const ym = `${UI.year}-${pad(m)}`;
    const pays = all.filter(p => p.ym === ym);
    const tot = pays.reduce((x, p) => x + p.amount, 0);
    const cur = ym === thisYm;
    h += `<details class="month ${cur ? 'current' : ''}" ${cur && pays.length ? 'open' : ''}>
      <summary><span>${MONTH_NAMES[m - 1]}</span><span class="num">${money(tot)}</span></summary><div class="inner">`;
    if (!pays.length) h += `<div class="row muted small">Taksit yok</div>`;
    const byBank = {};
    pays.forEach(p => (byBank[p.inst.bank] = byBank[p.inst.bank] || []).push(p));
    for (const [bank, ps] of Object.entries(byBank)) {
      h += `<div class="bank-h">${esc(bank)}</div>`;
      ps.forEach(p => {
        const lbl = p.inst.count > 1 ? `${esc(p.inst.name)} ${p.no}/${p.inst.count}` : esc(p.inst.name);
        h += `<div class="row" data-inst="${p.inst.id}"><div class="l">${lbl}</div><div class="r">${money(p.amount)}</div></div>`;
      });
    }
    h += `</div></details>`;
  }
  return h;
}

/* ---------------- Ayarlar ---------------- */
let catArea = 'cash';
function viewAyarlar() {
  const segNames = { ...Object.fromEntries(AREA_ORDER.map(a => [a, AREAS[a].short])), debt: 'Borç bankası' };
  const seg = Object.entries(segNames).map(([k, n]) =>
    `<button data-catarea="${k}" class="${catArea === k ? 'active' : ''}" style="${catArea === k ? `background:${k === 'debt' ? 'var(--accent)' : AREAS[k].color}` : ''}">${n}</button>`).join('');
  const cats = S.categories[catArea].map((c, i) =>
    `<div class="row"><div class="l">${esc(c)}</div><div class="r">
      <button class="link" data-cat-up="${i}" aria-label="Yukarı">↑</button>
      <button class="link" data-cat-ren="${i}">Adını değiştir</button>
      <button class="link neg" data-cat-del="${i}">Sil</button></div></div>`).join('');

  return `
  <div class="card"><h3>Hesap</h3>
    <div class="field"><label>Maaş günü (dönem bu günde başlar)</label>
      <input id="setPayday" type="number" inputmode="numeric" min="1" max="28" value="${S.settings.payday}"></div>
    <div class="field"><label>Günlük limit (₺)</label>
      <input id="setLimit" type="text" inputmode="decimal" value="${nf.format(S.settings.dailyLimit)}"></div>
  </div>

  <div class="card cat-list"><h3>Kategoriler</h3>
    <div class="seg" style="margin-bottom:10px">${seg}</div>
    ${cats || '<div class="muted small">Kategori yok</div>'}
    <div class="cat-row" style="margin-top:10px">
      <input id="newCat" placeholder="Yeni kategori adı">
      <button class="btn inline" data-act="add-cat">Ekle</button>
    </div>
  </div>

  <div class="card" id="backupCard"><h3>Yedek</h3>
    <div class="small muted">Veriler yalnızca bu telefonda duruyor. Düzenli yedek al ve Dosyalar'a / iCloud'a kaydet.
      Son yedek: ${S.lastBackup ? fmtDY(S.lastBackup) : 'hiç alınmadı'}.</div>
    <button class="btn" data-act="backup">Yedeği dışa aktar (JSON)</button>
    <button class="btn secondary" data-act="restore">Yedekten geri yükle</button>
    <button class="btn secondary" data-act="csv">Excel için CSV dışa aktar</button>
    <input type="file" id="restoreFile" accept=".json,application/json" hidden>
  </div>

  <div class="card"><h3>Veri</h3>
    <div class="small muted">${S.entries.length} kalem · ${S.installments.length} taksitli borç · sürüm ${VERSION}</div>
    <button class="btn danger" data-act="wipe">Tüm verileri sil</button>
  </div>`;
}

/* ================= olaylar ================= */
function bindView() {
  const v = $('#view');
  v.onclick = e => {
    const t = e.target.closest('button, [data-inst]');
    if (!t) return;
    const d = t.dataset;
    if (d.filter) { UI.filter = d.filter; render(); }
    else if (d.edit) openEntry(S.entries.find(x => x.id === d.edit));
    else if (d.inst) openInstallment(S.installments.find(x => x.id === d.inst));
    else if (d.catarea) { catArea = d.catarea; render(); }
    else if (d.catUp) moveCat(+d.catUp);
    else if (d.catRen) renameCat(+d.catRen);
    else if (d.catDel) deleteCat(+d.catDel);
    else if (d.act) actions[d.act]?.();
  };
  const note = $('#periodNote');
  if (note) note.oninput = () => { S.notes[UI.period] = note.value; if (!note.value) delete S.notes[UI.period]; save(); };
  const pd = $('#setPayday');
  if (pd) pd.onchange = () => {
    const n = Math.round(Number(pd.value));
    if (n >= 1 && n <= 28) { S.settings.payday = n; save(); UI.period = periodOf(todayStr()); toast('Maaş günü kaydedildi'); }
    else { pd.value = S.settings.payday; toast('1 ile 28 arasında olmalı'); }
  };
  const lim = $('#setLimit');
  if (lim) lim.onchange = () => {
    const n = parseAmount(lim.value);
    if (n >= 0) { S.settings.dailyLimit = n; save(); lim.value = nf.format(n); toast('Günlük limit kaydedildi'); }
    else lim.value = nf.format(S.settings.dailyLimit);
  };
  const rf = $('#restoreFile');
  if (rf) rf.onchange = () => restoreFrom(rf.files[0]);
}

const actions = {
  'goto-backup'() { UI.tab = 'ayarlar'; render(); $('#backupCard').scrollIntoView({ behavior: 'smooth' }); },
  devir() {
    const prevKey = ymAdd(UI.period, -1);
    const k = r2(summary(prevKey, '9999-12-31').kalan);
    S.entries.push({ id: uid(), area: 'income', date: periodInfo(UI.period).start, cat: DEVIR, note: periodInfo(prevKey).label, amount: k });
    save(); render(); toast('Devir eklendi');
  },
  'copy-bills'() {
    const prevKey = ymAdd(UI.period, -1);
    entriesOf(prevKey).filter(e => e.area === 'bill').forEach(e => {
      const d = parseD(e.date);
      const y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
      const m = (d.getMonth() + 1) % 12 + 1;
      const nd = `${y}-${pad(m)}-${pad(Math.min(d.getDate(), daysInMonth(y, m)))}`;
      S.entries.push({ id: uid(), area: 'bill', date: nd, cat: e.cat, note: e.note, amount: e.amount });
    });
    save(); render(); toast('Faturalar kopyalandı, tutarları güncellemeyi unutma');
  },
  'add-cat'() {
    const inp = $('#newCat'); const n = inp.value.trim();
    if (!n) return;
    if (S.categories[catArea].includes(n)) return toast('Bu kategori zaten var');
    S.categories[catArea].push(n); save(); render();
  },
  backup() {
    S.lastBackup = todayStr(); save();
    shareOrDownload(`butce-yedek-${todayStr()}.json`, JSON.stringify(S, null, 1), 'application/json');
    render();
  },
  restore() { $('#restoreFile').click(); },
  csv() {
    const rows = [['Dönem', 'Alan', 'Tarih', 'Kategori', 'Açıklama', 'Tutar']];
    [...S.entries].sort((a, b) => a.date.localeCompare(b.date)).forEach(e => rows.push([
      periodInfo(periodOf(e.date)).label, AREAS[e.area].name, e.date.split('-').reverse().join('.'),
      e.cat, e.note || '', String(e.amount).replace('.', ','),
    ]));
    const csv = '\ufeff' + rows.map(r => r.map(c => /[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(';')).join('\r\n');
    shareOrDownload(`butce-${todayStr()}.csv`, csv, 'text/csv');
  },
  wipe() {
    if (!confirm('Tüm kalemler, borçlar ve ayarlar silinecek. Geri alınamaz. Emin misin?')) return;
    if (!confirm('Son kez soruyorum: her şey silinsin mi?')) return;
    S = defaultState(); save(); render(); toast('Veriler silindi');
  },
};

function moveCat(i) {
  if (i === 0) return;
  const l = S.categories[catArea];[l[i - 1], l[i]] = [l[i], l[i - 1]]; save(); render();
}
function renameCat(i) {
  const l = S.categories[catArea]; const old = l[i];
  const n = (prompt('Yeni ad', old) || '').trim();
  if (!n || n === old) return;
  l[i] = n;
  if (catArea === 'debt') S.installments.forEach(x => { if (x.bank === old) x.bank = n; });
  else S.entries.forEach(e => { if (e.area === catArea && e.cat === old) e.cat = n; });
  save(); render(); toast('Eski kalemler de güncellendi');
}
function deleteCat(i) {
  const l = S.categories[catArea];
  if (!confirm(`"${l[i]}" listeden kaldırılsın mı? Eski kalemler silinmez.`)) return;
  l.splice(i, 1); save(); render();
}

async function shareOrDownload(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function restoreFrom(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const s = JSON.parse(r.result);
      if (!Array.isArray(s.entries) || !s.categories) throw new Error('biçim');
      if (!confirm(`Yedekte ${s.entries.length} kalem var. Şu anki verilerin yerine geçsin mi?`)) return;
      localStorage.setItem(KEY, JSON.stringify(s)); S = load(); render(); toast('Yedek geri yüklendi');
    } catch (e) { alert('Bu dosya geçerli bir yedek değil.'); }
  };
  r.readAsText(file);
}
const daysSinceBackup = () => S.lastBackup ? daysBetween(todayStr(), S.lastBackup) : Infinity;

/* ================= alt sayfa (form) ================= */
function openSheet(html) {
  $('#sheet').innerHTML = `<div class="grab"></div>${html}`;
  $('#sheet').classList.add('open'); $('#backdrop').classList.add('open');
}
function closeSheet() { $('#sheet').classList.remove('open'); $('#backdrop').classList.remove('open'); }
$('#backdrop').onclick = closeSheet;

function catOptions(list, selected) {
  const opts = list.map(c => `<option ${c === selected ? 'selected' : ''}>${esc(c)}</option>`);
  if (selected && !list.includes(selected)) opts.unshift(`<option selected>${esc(selected)}</option>`);
  return opts.join('') + `<option value="__new">＋ Yeni kategori…</option>`;
}
function askNewCat(listKey, select, fallback) {
  const n = (prompt('Yeni kategori adı') || '').trim();
  if (n && !S.categories[listKey].includes(n)) { S.categories[listKey].push(n); save(); }
  select.innerHTML = catOptions(S.categories[listKey], n || fallback);
}

function defaultDateFor(periodKey) {
  const p = periodInfo(periodKey), t = todayStr();
  return t >= p.start && t <= p.end ? t : p.start;
}

function openEntry(entry, presetArea) {
  const isNew = !entry;
  let area = entry?.area || presetArea || (UI.filter !== 'all' ? UI.filter : 'cash');
  const segHtml = () => AREA_ORDER.map(a =>
    `<button type="button" data-area="${a}" class="${a === area ? 'active' : ''}" style="${a === area ? `background:${AREAS[a].color}` : ''}">${AREAS[a].short}</button>`).join('');

  openSheet(`
    <h2>${isNew ? 'Kalem ekle' : 'Kalemi düzenle'}<button class="link" id="cancel">Vazgeç</button></h2>
    <div class="field"><label>Alan</label><div class="seg" id="areaSeg">${segHtml()}</div></div>
    <div class="field"><label>Tutar (₺)</label>
      <input id="fAmount" class="amount-input" type="text" inputmode="decimal" placeholder="0,00" value="${entry ? nf.format(entry.amount) : ''}"></div>
    <div class="field"><label>Kategori</label><select id="fCat">${catOptions(S.categories[area], entry?.cat)}</select></div>
    <div class="field"><label>Açıklama (isteğe bağlı)</label><input id="fNote" placeholder="${AREAS[area].hint}" value="${esc(entry?.note || '')}"></div>
    <div class="field"><label>Tarih</label><input id="fDate" type="date" value="${entry?.date || defaultDateFor(UI.period)}"></div>
    <div class="small muted" id="billHint"></div>
    <button class="btn" id="saveBtn">Kaydet</button>
    ${isNew ? '' : '<button class="btn danger" id="delBtn">Sil</button>'}
  `);

  const cat = $('#fCat'), date = $('#fDate');
  const updHint = () => {
    $('#billHint').textContent = area === 'bill' && date.value > todayStr()
      ? 'Tarihi henüz gelmediği için bu fatura o güne kadar hesaba girmez (Excel\'deki gibi).' : '';
  };
  $('#areaSeg').onclick = e => {
    const b = e.target.closest('[data-area]'); if (!b) return;
    area = b.dataset.area;
    $('#areaSeg').innerHTML = segHtml();
    cat.innerHTML = catOptions(S.categories[area]);
    $('#fNote').placeholder = AREAS[area].hint;
    updHint();
  };
  cat.onchange = () => { if (cat.value === '__new') askNewCat(area, cat, S.categories[area][0]); };
  date.onchange = updHint; updHint();
  $('#cancel').onclick = closeSheet;
  if (isNew) setTimeout(() => $('#fAmount').focus(), 280);

  $('#saveBtn').onclick = () => {
    const amount = parseAmount($('#fAmount').value);
    if (!Number.isFinite(amount) || amount === 0) return toast('Tutar gir');
    if (!cat.value || cat.value === '__new') return toast('Kategori seç');
    if (!date.value) return toast('Tarih seç');
    const data = { area, date: date.value, cat: cat.value, note: $('#fNote').value.trim(), amount };
    if (isNew) S.entries.push({ id: uid(), ...data }); else Object.assign(entry, data);
    save(); closeSheet();
    const pk = periodOf(data.date);
    if (pk !== UI.period) toast(`${periodInfo(pk).label} dönemine kaydedildi`); else toast('Kaydedildi');
    render();
  };
  if (!isNew) $('#delBtn').onclick = () => {
    if (!confirm('Bu kalem silinsin mi?')) return;
    S.entries = S.entries.filter(x => x !== entry); save(); closeSheet(); render(); toast('Silindi');
  };
}

function openInstallment(inst) {
  const isNew = !inst;
  const startDefault = `${UI.year}-${pad(UI.year === new Date().getFullYear() ? new Date().getMonth() + 1 : 1)}`;
  openSheet(`
    <h2>${isNew ? 'Taksitli borç ekle' : 'Borcu düzenle'}<button class="link" id="cancel">Vazgeç</button></h2>
    <div class="field"><label>Banka / kart</label><select id="iBank">${catOptions(S.categories.debt, inst?.bank)}</select></div>
    <div class="field"><label>Açıklama</label><input id="iName" placeholder="ör. Klima" value="${esc(inst?.name || '')}"></div>
    <div class="field"><label>Aylık taksit tutarı (₺)</label>
      <input id="iMonthly" class="amount-input" type="text" inputmode="decimal" placeholder="0,00" value="${inst ? nf.format(inst.monthly) : ''}"></div>
    <div class="field"><label>Taksit sayısı</label><input id="iCount" type="number" inputmode="numeric" min="1" max="60" value="${inst?.count || 1}"></div>
    <div class="field"><label>İlk taksit ayı</label><input id="iStart" type="month" value="${inst?.start || startDefault}"></div>
    <div class="small muted" id="iTotal"></div>
    <button class="btn" id="saveBtn">Kaydet</button>
    ${isNew ? '' : '<button class="btn danger" id="delBtn">Sil</button>'}
  `);
  const bank = $('#iBank');
  const updTotal = () => {
    const m = parseAmount($('#iMonthly').value), c = Math.round(Number($('#iCount').value));
    const s = $('#iStart').value;
    $('#iTotal').textContent = Number.isFinite(m) && c > 0 && s
      ? `Toplam ${money(m * c)} · son taksit ${MONTH_NAMES[Number(ymAdd(s, c - 1).slice(5)) - 1]} ${ymAdd(s, c - 1).slice(0, 4)}` : '';
  };
  ['iMonthly', 'iCount', 'iStart'].forEach(id => $('#' + id).oninput = updTotal); updTotal();
  bank.onchange = () => { if (bank.value === '__new') askNewCat('debt', bank, S.categories.debt[0]); };
  $('#cancel').onclick = closeSheet;
  $('#saveBtn').onclick = () => {
    const monthly = parseAmount($('#iMonthly').value), count = Math.round(Number($('#iCount').value));
    const start = $('#iStart').value, name = $('#iName').value.trim();
    if (!name) return toast('Açıklama gir');
    if (!Number.isFinite(monthly) || monthly <= 0) return toast('Aylık tutar gir');
    if (!(count >= 1)) return toast('Taksit sayısı gir');
    if (!/^\d{4}-\d{2}$/.test(start)) return toast('İlk taksit ayını seç');
    if (!bank.value || bank.value === '__new') return toast('Banka seç');
    const data = { bank: bank.value, name, monthly, count, start };
    if (isNew) S.installments.push({ id: uid(), ...data }); else Object.assign(inst, data);
    save(); closeSheet(); render(); toast('Kaydedildi');
  };
  if (!isNew) $('#delBtn').onclick = () => {
    if (!confirm('Bu borç ve tüm taksitleri silinsin mi?')) return;
    S.installments = S.installments.filter(x => x !== inst); save(); closeSheet(); render(); toast('Silindi');
  };
}

let toastTimer;
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 2200);
}

/* ================= genel bağlantılar ================= */
document.querySelector('.tabbar').onclick = e => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  UI.tab = b.dataset.tab; render(); window.scrollTo(0, 0);
};
$('#prevPeriod').onclick = () => { if (UI.tab === 'borclar') UI.year--; else UI.period = ymAdd(UI.period, -1); render(); };
$('#nextPeriod').onclick = () => { if (UI.tab === 'borclar') UI.year++; else UI.period = ymAdd(UI.period, 1); render(); };
$('#fab').onclick = () => UI.tab === 'borclar' ? openInstallment() : openEntry();

// uygulama arka plandan dönünce tarih değişmiş olabilir
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
render();
