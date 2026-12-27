'use strict';

/* ================= sabitler ================= */
const KEY = 'butce.v1';
const VERSION = '1.5.2';

const AREAS = {
  cash:   { name: 'Nakit + Banka Kartı', short: 'Nakit/Banka', color: 'var(--cash)',   hint: 'Ör. Köfteci Yusuf' },
  card:   { name: 'Kredi Kartı',         short: 'Kredi Kartı', color: 'var(--card-c)', hint: 'Ör. Aralık Ekstresi' },
  bill:   { name: 'Fatura',              short: 'Fatura',      color: 'var(--bill)',   hint: 'Ör. Aralık Faturası' },
  gift:   { name: 'Hediye Kartı',        short: 'Hediye Kartı',color: 'var(--gift)',   hint: 'Ör. Market' },
  income: { name: 'Gelir',               short: 'Gelir',       color: 'var(--income)', hint: 'Ör. Kasım Ayı Maaş' },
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
    // Her kayıtta ayrıca: u = son değişiklik (ms), s = tabloyla eşit mi, deleted = silindi (eşitleme için iz)
    entries: [],       // {id, area, date:'YYYY-MM-DD', cat, note, amount}
    installments: [],  // {id, bank, name, monthly, count, start:'YYYY-MM', paid:['YYYY-MM',...]}
    notes: {},         // dönem anahtarı -> metin
    lastBackup: null,
    sync: null,        // {url, token, last, error} — Google E-Tablolar bağlantısı (yedeğe yazılmaz)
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
    const st = {
      ...d, ...s,
      settings: { ...d.settings, ...(s.settings || {}) },
      categories: { ...d.categories, ...(s.categories || {}) },
      notes: s.notes || {},
    };
    for (const r of [...st.entries, ...st.installments]) {
      if (r.u == null) r.u = 1;       // eski kayıt: tablodaki daha yeni sürüm kazansın
      if (r.s == null) r.s = false;   // henüz tabloya gönderilmedi
    }
    return st;
  } catch (e) { return d; }
}
function persist() { localStorage.setItem(KEY, JSON.stringify(S)); }
function save() { persist(); if (syncOn() && hasDirty()) scheduleSync(); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const live = list => list.filter(x => !x.deleted);
const syncOn = () => !!(S.sync && S.sync.url && S.sync.token);
const hasDirty = () => S.entries.some(x => !x.s) || S.installments.some(x => !x.s);
function touch(rec) { rec.u = Date.now(); rec.s = false; return rec; }
function removeRec(listName, rec) {
  if (syncOn() || rec.s) { rec.deleted = true; touch(rec); }   // tabloya da silindiğini bildir
  else S[listName] = S[listName].filter(x => x !== rec);
}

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

/* ---- yazım: yalnızca ekranda büyütülür; kayıt, eşitleme, yedek ve CSV yazıldığı gibi kalır ---- */
// Her kelimenin ilk harfini büyütür, kalanına dokunmaz (KREDİ, iPhone gibi yazımlar aynı kalır).
const titleTR = s => String(s ?? '').replace(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*/gu,
  w => /^.+\p{Lu}/u.test(w) ? w : w[0].toLocaleUpperCase('tr-TR') + w.slice(1));
// Uygulamanın kendi hazır kategorileri; kullanıcının yazdığı adlar olduğu gibi gösterilir.
const CAT_LABELS = { [DEVIR]: 'Önceki Aydan Devir', 'Diğer gelir': 'Diğer Gelir' };
const catLabel = c => Object.hasOwn(CAT_LABELS, c) ? CAT_LABELS[c] : c;
const findCat = (list, n) => list.find(c => c === n || catLabel(c) === n);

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
const entriesOf = key => S.entries.filter(e => !e.deleted && periodOf(e.date) === key);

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
    $('#periodRange').textContent = 'Taksit Planı';
  } else if (UI.tab === 'ayarlar') {
    top.classList.add('hide-nav');
    $('#periodName').textContent = 'Ayarlar';
    $('#periodRange').textContent = '';
  } else {
    const p = periodInfo(UI.period);
    $('#periodName').textContent = p.label;
    $('#periodRange').textContent = `${fmtDY(p.start)} – ${fmtDY(p.end)}` + (UI.period === periodOf(todayStr()) ? ' · Bu Dönem' : '');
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

  if (syncOn() && S.sync.error) {
    h += `<div class="card small neg">E-Tablolar Eşitlemesi Başarısız: ${esc(S.sync.error)}
      <button class="link" data-act="sync-now">Tekrar Dene</button></div>`;
  } else if (!syncOn() && S.entries.length && daysSinceBackup() > 14) {
    h += `<div class="card small">Son Yedek: ${S.lastBackup ? fmtDY(S.lastBackup) : 'Hiç Alınmadı'}.
      <button class="link" data-act="goto-backup">Yedek Al</button></div>`;
  }

  if (s.isCurrent) {
    h += `<div class="card hero">
      <div class="label">Bugün Harcanabilecek Maksimum</div>
      <div class="big num ${s.maxToday < 0 ? 'neg' : ''}">${money(s.maxToday)}</div>
      <div class="small muted">Günlük Limit ${money(S.settings.dailyLimit)} · Maaşa ${s.days} Gün</div>
    </div>`;
  } else {
    h += `<div class="card hero">
      <div class="label">Dönem Sonu Kalan</div>
      <div class="big num ${s.kalan < 0 ? 'neg' : 'pos'}">${money(s.kalan)}</div>
    </div>`;
  }

  h += `<div class="grid2">
    <div class="card stat"><div class="label">Gelir</div><div class="val num pos">${money(s.t.income)}</div></div>
    <div class="card stat"><div class="label">Genel Toplam</div><div class="val num">${money(s.genel)}</div></div>
    <div class="card stat"><div class="label">Kalan</div><div class="val num ${s.kalan < 0 ? 'neg' : ''}">${money(s.kalan)}</div></div>
    <div class="card stat"><div class="label">Günlük Harcama Limiti</div><div class="val num">${s.dailySpend == null ? '–' : money(s.dailySpend)}</div></div>
  </div>`;

  h += `<div class="card"><h3>Alanlar</h3>`;
  for (const a of ['cash', 'card', 'bill']) {
    const extra = a === 'bill' && s.billPending ? ` <span class="badge">+${money(s.billPending)} Bekliyor</span>` : '';
    h += `<div class="row"><div class="l"><span class="dot" style="background:${AREAS[a].color}"></span>${AREAS[a].name}${extra}</div><div class="r">${money(s.t[a])}</div></div>`;
  }
  h += `<div class="row total"><div class="l">Genel Toplam</div><div class="r">${money(s.genel)}</div></div>`;
  h += `<div class="row"><div class="l"><span class="dot" style="background:${AREAS.gift.color}"></span>Hediye Kartı</div><div class="r">${money(s.t.gift)}</div></div>`;
  h += `<div class="row total"><div class="l">Genel Toplam + Hediye Kartı</div><div class="r">${money(s.genelGift)}</div></div>`;
  h += `</div>`;

  // hediye kartları kart bazında
  const giftByCat = {};
  entriesOf(UI.period).filter(e => e.area === 'gift').forEach(e => giftByCat[e.cat] = (giftByCat[e.cat] || 0) + e.amount);
  if (Object.keys(giftByCat).length) {
    h += `<div class="card"><h3>Hediye Kartları</h3>` +
      Object.entries(giftByCat).map(([c, v]) => `<div class="row"><div class="l">${esc(catLabel(c))}</div><div class="r">${money(v)}</div></div>`).join('') + `</div>`;
  }

  if (s.pendingBills.length) {
    h += `<div class="card"><h3>Bekleyen Faturalar</h3>` +
      s.pendingBills.sort((a, b) => a.date.localeCompare(b.date)).map(e =>
        `<div class="row"><div class="l">${esc(catLabel(e.cat))} <span class="muted small">${fmtD(e.date)}</span></div><div class="r">${money(e.amount)}</div></div>`).join('') + `</div>`;
  }

  // dönem başı yardımcıları
  const prevKey = ymAdd(UI.period, -1);
  const cur = entriesOf(UI.period);
  const prev = entriesOf(prevKey);
  let actions = '';
  if (prev.length && !cur.some(e => e.area === 'income' && e.cat === DEVIR)) {
    const pk = summary(prevKey, '9999-12-31').kalan;
    actions += `<button class="btn secondary" data-act="devir">${periodInfo(prevKey).label} Döneminden Devir Ekle (${money(pk)})</button>`;
  }
  if (prev.some(e => e.area === 'bill') && !cur.some(e => e.area === 'bill')) {
    actions += `<button class="btn secondary" data-act="copy-bills">Faturaları ${periodInfo(prevKey).label} Döneminden Kopyala</button>`;
  }
  if (actions) h += `<div class="card"><h3>Dönem Başı</h3>${actions}</div>`;

  if (s.isCurrent) h += viewToday();
  if (syncOn()) h += `<div class="small muted sync-line">${esc(syncStatusText())}</div>`;   // sayfanın en altı
  return h;
}

/* ---- günün son işlemleri (Özet'in altı) ---- */
const TODAY_MAX = 5;
// Eklenme anı (ms): kimliğin ilk 8 hanesi zaman damgasıdır. Taksit (p-...) ve
// başka biçimdeki kimliklerde bu yok; onlarda son değişiklik anı (u) kullanılır.
function addedAt(e) {
  if (/^[0-9a-z]{9,13}$/.test(e.id)) {
    const ms = parseInt(e.id.slice(0, 8), 36);
    if (ms > 1.5e12 && ms <= Date.now() + 86400000) return ms;
  }
  return e.u || 0;
}
function viewToday() {
  const today = todayStr();
  const list = live(S.entries).filter(e => e.date === today)
    .map((e, i) => ({ e, i, at: addedAt(e) }))
    .sort((a, b) => b.at - a.at || b.i - a.i)   // aynı anda eklenenlerde listeye son giren üstte
    .slice(0, TODAY_MAX).map(x => x.e);
  return `<div class="card today-list"><h3>Günün Son İşlemleri</h3>` +
    (list.length ? list.map((e, i) => itemRow(e, i === list.length - 1, today)).join('')
      : `<div class="small muted">Bugün henüz işlem yok.</div>`) + `</div>`;
}

/* ---------------- Kalemler ---------------- */
function itemRow(e, isLast, today) {
  const pending = e.area === 'bill' && e.date > today;
  const sign = e.area === 'income' ? 'pos' : '';
  return `<button class="item ${isLast ? 'last' : ''} ${pending ? 'pending' : ''}" data-edit="${e.id}">
      <span class="dot" style="background:${AREAS[e.area].color}"></span>
      <span class="t"><div class="t1">${esc(catLabel(e.cat))}${e.note ? ' · ' + esc(titleTR(e.note)) : ''}</div>
      <div class="t2">${AREAS[e.area].short}${pending ? '<span class="badge">Bekliyor</span>' : ''}${e.id.startsWith('p-') ? '<span class="badge">Taksit</span>' : ''}</div></span>
      <span class="amt ${sign}">${e.area === 'income' ? '+' : ''}${money(e.amount)}</span></button>`;
}
function viewKalemler() {
  const chips = [['all', 'Tümü'], ...AREA_ORDER.map(a => [a, AREAS[a].short])]
    .map(([k, n]) => `<button class="chip ${UI.filter === k ? 'active' : ''}" data-filter="${k}">${n}</button>`).join('');
  let list = entriesOf(UI.period).filter(e => UI.filter === 'all' || e.area === UI.filter);
  list.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const today = todayStr();

  let h = `<div class="chips">${chips}</div>`;
  if (UI.filter !== 'all') {
    const tot = list.filter(e => !(e.area === 'bill' && e.date > today)).reduce((x, e) => x + e.amount, 0);
    h += `<div class="card"><div class="row total"><div class="l">${AREAS[UI.filter].name} Toplamı</div><div class="r">${money(tot)}</div></div></div>`;
  }
  if (!list.length) return h + `<div class="empty">Bu dönemde kalem yok.<br>Eklemek için + düğmesine dokun.</div>`;

  h += '<div class="list">';
  let lastDay = null;
  list.forEach((e, i) => {
    if (e.date !== lastDay) { h += `<div class="day-h">${fmtDY(e.date)}</div>`; lastDay = e.date; }
    const isLast = i === list.length - 1 || list[i + 1].date !== e.date;
    h += itemRow(e, isLast, today);
  });
  return h + '</div>';
}

/* ---------------- Borçlar (taksit planı) ---------------- */
function installmentPayments(inst) {
  const out = [];
  const paid = inst.paid || [];
  for (let i = 0; i < inst.count; i++) {
    const ym = ymAdd(inst.start, i);
    out.push({ ym, no: i + 1, amount: inst.monthly, inst, paid: paid.includes(ym) });
  }
  return out;
}
const sumAmt = ps => ps.reduce((x, p) => x + p.amount, 0);
function setPaid(inst, ym, on) {
  const set = new Set(inst.paid || []);
  if (on) set.add(ym); else set.delete(ym);
  inst.paid = [...set].sort();
  touch(inst);
  return syncPayEntry(inst, ym, on);
}

/* Ödendi işareti ↔ Kalemler'de Kredi Kartı ödemesi. Kimlik sabit: p-<taksit>-<ay>,
   böylece işaret kalkınca aynı kalem silinir, tekrar konunca geri gelir (tabloyla da eşitlenir). */
const payEntryId = (inst, ym) => `p-${inst.id}-${ym}`;
const catKey = s => String(s).toLocaleLowerCase('tr').replace(/\s+/g, '');
function cardCategory(bank) {
  const found = S.categories.card.find(c => catKey(c) === catKey(bank));
  if (found) return found;
  S.categories.card.push(bank);
  return bank;
}
function syncPayEntry(inst, ym, on) {
  const id = payEntryId(inst, ym);
  const ex = S.entries.find(e => e.id === id);
  if (!on) { if (ex && !ex.deleted) removeRec('entries', ex); return null; }
  const p = installmentPayments(inst).find(x => x.ym === ym);
  const thisYm = todayStr().slice(0, 7);
  const rec = {
    area: 'card', cat: cardCategory(inst.bank),
    note: inst.count > 1 ? `${inst.name} ${p ? p.no : ''}/${inst.count}` : inst.name,
    amount: inst.monthly,
    date: ym >= thisYm ? todayStr() : payDate(ym), // geçmiş ay işaretlenirse o ayın dönemine yazılır
  };
  if (ex) { Object.assign(ex, rec); delete ex.deleted; touch(ex); return ex; }
  const e = touch({ id, ...rec });
  S.entries.push(e);
  return e;
}
function viewBorclar() {
  const all = live(S.installments).flatMap(installmentPayments);
  const thisYm = todayStr().slice(0, 7);
  const year = all.filter(p => p.ym.startsWith(UI.year + '-'));
  const unpaidAll = all.filter(p => !p.paid);
  const thisMonth = all.filter(p => p.ym === thisYm && !p.paid);

  let h = `<div class="grid2">
    <div class="card stat"><div class="label">Kalan Borç (Ödenmemiş)</div><div class="val num neg">${money(sumAmt(unpaidAll))}</div></div>
    <div class="card stat"><div class="label">Bu Ay Ödenecek</div><div class="val num">${money(sumAmt(thisMonth))}</div></div>
    <div class="card stat"><div class="label">${UI.year} Toplam</div><div class="val num">${money(sumAmt(year))}</div></div>
    <div class="card stat"><div class="label">${UI.year} Ödenen</div><div class="val num pos">${money(sumAmt(year.filter(p => p.paid)))}</div></div>
  </div>
  <div class="small muted" style="margin:-4px 4px 10px">Taksitin solundaki daireye dokun: ödendi olarak işaretlenir, kalan borçtan düşer ve Kalemler'e o banka adıyla Kredi Kartı ödemesi eklenir. İşaret kaldırılınca o kalem de silinir.</div>`;

  if (!live(S.installments).length) {
    return h + `<div class="empty">Henüz taksitli borç yok.<br>+ ile ekle: banka, aylık tutar, taksit sayısı, ilk taksit ayı.</div>`;
  }

  for (let m = 1; m <= 12; m++) {
    const ym = `${UI.year}-${pad(m)}`;
    const pays = all.filter(p => p.ym === ym);
    const tot = sumAmt(pays), unpaid = sumAmt(pays.filter(p => !p.paid));
    const allPaid = pays.length && pays.every(p => p.paid);
    const cur = ym === thisYm;
    const right = !pays.length ? money(0)
      : allPaid ? `<span class="pos">✓ ${money(tot)}</span>`
      : unpaid < tot ? `${money(unpaid)} <span class="small muted">/ ${money(tot)}</span>` : money(tot);
    const open = UI.openMonths ? UI.openMonths.includes(ym) : cur && pays.length;
    h += `<details class="month ${cur ? 'current' : ''} ${allPaid ? 'done' : ''}" data-ym="${ym}" ${open ? 'open' : ''}>
      <summary><span>${MONTH_NAMES[m - 1]}</span><span class="num">${right}</span></summary><div class="inner">`;
    if (!pays.length) h += `<div class="row muted small">Taksit Yok</div>`;
    const byBank = {};
    pays.forEach(p => (byBank[p.inst.bank] = byBank[p.inst.bank] || []).push(p));
    for (const [bank, ps] of Object.entries(byBank)) {
      h += `<div class="bank-h">${esc(bank)}</div>`;
      ps.forEach(p => {
        const lbl = p.inst.count > 1 ? `${esc(p.inst.name)} ${p.no}/${p.inst.count}` : esc(p.inst.name);
        h += `<div class="row inst ${p.paid ? 'paid' : ''}" data-inst="${p.inst.id}">
          <div class="l"><button class="chk" data-pay="${p.inst.id}" data-ym="${ym}" aria-label="Ödendi">${p.paid ? '✓' : ''}</button><span>${lbl}</span></div>
          <div class="r">${money(p.amount)}</div></div>`;
      });
    }
    if (pays.length) h += `<button class="link month-all" data-payall="${ym}" data-on="${allPaid ? '' : '1'}">${allPaid ? 'Bu Ayın İşaretlerini Kaldır' : 'Bu Ayın Tümünü Ödendi İşaretle'}</button>`;
    h += `</div></details>`;
  }
  return h;
}

/* ---------------- Ayarlar ---------------- */
let catArea = 'cash';
function viewAyarlar() {
  const segNames = { ...Object.fromEntries(AREA_ORDER.map(a => [a, AREAS[a].short])), debt: 'Borç Bankası' };
  const seg = Object.entries(segNames).map(([k, n]) =>
    `<button data-catarea="${k}" class="${catArea === k ? 'active' : ''}" style="${catArea === k ? `background:${k === 'debt' ? 'var(--accent)' : AREAS[k].color}` : ''}">${n}</button>`).join('');
  const cats = S.categories[catArea].map((c, i) =>
    `<div class="row"><div class="l">${esc(catLabel(c))}</div><div class="r">
      <button class="link" data-cat-up="${i}" aria-label="Yukarı">↑</button>
      <button class="link" data-cat-ren="${i}">Adını Değiştir</button>
      <button class="link neg" data-cat-del="${i}">Sil</button></div></div>`).join('');

  return `
  <div class="card"><h3>Hesap</h3>
    <div class="field"><label>Maaş Günü (dönem bu günde başlar)</label>
      <input id="setPayday" type="number" inputmode="numeric" min="1" max="28" value="${S.settings.payday}"></div>
    <div class="field"><label>Günlük Limit (₺)</label>
      <input id="setLimit" type="text" inputmode="decimal" value="${nf.format(S.settings.dailyLimit)}"></div>
  </div>

  <div class="card cat-list"><h3>Kategoriler</h3>
    <div class="seg" style="margin-bottom:10px">${seg}</div>
    ${cats || '<div class="muted small">Kategori Yok</div>'}
    <div class="cat-row" style="margin-top:10px">
      <input id="newCat" placeholder="Yeni Kategori Adı">
      <button class="btn inline" data-act="add-cat">Ekle</button>
    </div>
  </div>

  <div class="card" id="syncCard"><h3>Google E-Tablolar</h3>
    ${syncOn() ? `
      <div class="small ${S.sync.error ? 'neg' : 'muted'}">${syncStatusText()}</div>
      <button class="btn" data-act="sync-now">Şimdi Eşitle</button>
      <button class="btn danger" data-act="sync-off">Bağlantıyı Kaldır</button>
    ` : `
      <div class="small muted">Kalemler Google E-Tablolar dosyandaki "Uygulama_Veri" sayfasıyla iki yönlü eşitlenir.
        Adresi ve anahtarı tablodaki Bütçe betiği verir.</div>
      <div class="field" style="margin-top:10px"><label>Web Uygulaması Adresi</label>
        <input id="syncUrl" type="url" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="https://script.google.com/macros/s/.../exec"></div>
      <div class="field"><label>Anahtar</label>
        <input id="syncToken" autocapitalize="off" autocorrect="off" spellcheck="false"></div>
      <button class="btn" data-act="sync-connect">Bağlan Ve Eşitle</button>
    `}
  </div>

  <div class="card" id="backupCard"><h3>Yedek</h3>
    <div class="small muted">Veriler yalnızca bu telefonda duruyor. Düzenli yedek al ve Dosyalar'a / iCloud'a kaydet.
      Son Yedek: ${S.lastBackup ? fmtDY(S.lastBackup) : 'Hiç Alınmadı'}.</div>
    <button class="btn" data-act="backup">Yedeği Dışa Aktar (JSON)</button>
    <button class="btn secondary" data-act="restore">Yedekten Geri Yükle</button>
    <button class="btn secondary" data-act="csv">Excel İçin CSV Dışa Aktar</button>
    <input type="file" id="restoreFile" accept=".json,application/json" hidden>
  </div>

  <div class="card"><h3>Veri</h3>
    <div class="small muted">${live(S.entries).length} Kalem · ${live(S.installments).length} Taksitli Borç · Sürüm ${VERSION}</div>
    <button class="btn danger" data-act="wipe">Tüm Verileri Sil</button>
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
    else if (d.pay || d.payall) {
      UI.openMonths = [...v.querySelectorAll('details.month[open]')].map(x => x.dataset.ym);
      const made = [];
      let removed = 0;
      const flip = (inst, ym, on) => { const e = setPaid(inst, ym, on); if (e) made.push(e); else removed++; };
      if (d.pay) {
        const inst = S.installments.find(x => x.id === d.pay);
        flip(inst, d.ym, !(inst.paid || []).includes(d.ym));
      } else {
        live(S.installments).flatMap(installmentPayments).filter(p => p.ym === d.payall)
          .forEach(p => { if (p.paid !== !!d.on) flip(p.inst, p.ym, !!d.on); });
      }
      save(); render();
      if (made.length === 1) toast(`Kredi Kartı · ${made[0].cat}: ${money(made[0].amount)} → ${periodInfo(periodOf(made[0].date)).label}`);
      else if (made.length) toast(`${made.length} Kredi Kartı Kalemi Eklendi (${money(sumAmt(made))})`);
      else if (removed) toast(removed === 1 ? 'Kredi Kartı Kalemi Kaldırıldı' : `${removed} Kredi Kartı Kalemi Kaldırıldı`);
    }
    else if (d.inst) openInstallment(S.installments.find(x => x.id === d.inst));
    else if (d.catarea) { catArea = d.catarea; render(); }
    else if (d.catUp) moveCat(+d.catUp);
    else if (d.catRen) renameCat(+d.catRen);
    else if (d.catDel) deleteCat(+d.catDel);
    else if (d.act) actions[d.act]?.();
  };
  const pd = $('#setPayday');
  if (pd) pd.onchange = () => {
    const n = Math.round(Number(pd.value));
    if (n >= 1 && n <= 28) { S.settings.payday = n; save(); if (syncOn()) scheduleSync(); UI.period = periodOf(todayStr()); toast('Maaş Günü Kaydedildi'); }
    else { pd.value = S.settings.payday; toast('1 ile 28 arasında olmalı'); }
  };
  const lim = $('#setLimit');
  if (lim) lim.onchange = () => {
    const n = parseAmount(lim.value);
    if (n >= 0) { S.settings.dailyLimit = n; save(); if (syncOn()) scheduleSync(); lim.value = nf.format(n); toast('Günlük Limit Kaydedildi'); }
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
    S.entries.push(touch({ id: uid(), area: 'income', date: periodInfo(UI.period).start, cat: DEVIR, note: periodInfo(prevKey).label, amount: k }));
    save(); render(); toast('Devir Eklendi');
  },
  'copy-bills'() {
    const prevKey = ymAdd(UI.period, -1);
    entriesOf(prevKey).filter(e => e.area === 'bill').forEach(e => {
      const d = parseD(e.date);
      const y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
      const m = (d.getMonth() + 1) % 12 + 1;
      const nd = `${y}-${pad(m)}-${pad(Math.min(d.getDate(), daysInMonth(y, m)))}`;
      S.entries.push(touch({ id: uid(), area: 'bill', date: nd, cat: e.cat, note: e.note, amount: e.amount }));
    });
    save(); render(); toast('Faturalar kopyalandı, tutarları güncellemeyi unutma');
  },
  'add-cat'() {
    const inp = $('#newCat'); const n = inp.value.trim();
    if (!n) return;
    if (findCat(S.categories[catArea], n)) return toast('Bu kategori zaten var');
    S.categories[catArea].push(n); save(); render();
  },
  backup() {
    S.lastBackup = todayStr(); persist();
    const { sync, ...data } = S;   // bağlantı anahtarı yedeğe yazılmaz
    shareOrDownload(`butce-yedek-${todayStr()}.json`, JSON.stringify(data, null, 1), 'application/json');
    render();
  },
  async 'sync-connect'() {
    const url = $('#syncUrl').value.trim(), token = $('#syncToken').value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(url)) return toast('Adres https://script.google.com/... ile başlamalı');
    if (!token) return toast('Anahtarı Gir');
    S.sync = { url, token, last: null, error: null };
    persist(); render();
    await sync(true);
  },
  'sync-now'() { sync(true); },
  'sync-off'() {
    if (!confirm('E-Tablolar bağlantısı kaldırılsın mı? Telefondaki ve tablodaki veriler silinmez.')) return;
    S.sync = null;
    S.entries.forEach(r => r.s = false); S.installments.forEach(r => r.s = false); // yeniden bağlanınca hepsi gönderilsin
    persist(); render();
  },
  restore() { $('#restoreFile').click(); },
  csv() {
    const rows = [['Dönem', 'Alan', 'Tarih', 'Kategori', 'Açıklama', 'Tutar']];
    live(S.entries).sort((a, b) => a.date.localeCompare(b.date)).forEach(e => rows.push([
      periodInfo(periodOf(e.date)).label, AREAS[e.area].name, e.date.split('-').reverse().join('.'),
      e.cat, e.note || '', String(e.amount).replace('.', ','),
    ]));
    const csv = '\ufeff' + rows.map(r => r.map(c => /[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(';')).join('\r\n');
    shareOrDownload(`butce-${todayStr()}.csv`, csv, 'text/csv');
  },
  wipe() {
    const extra = syncOn() ? ' (E-Tablolar bağlantısı da kaldırılır; tablodaki veriler silinmez)' : '';
    if (!confirm(`Bu telefondaki tüm kalemler, borçlar ve ayarlar silinecek${extra}. Geri alınamaz. Emin misin?`)) return;
    if (!confirm('Son kez soruyorum: her şey silinsin mi?')) return;
    S = defaultState(); persist(); render(); toast('Veriler Silindi');
  },
};

function moveCat(i) {
  if (i === 0) return;
  const l = S.categories[catArea];[l[i - 1], l[i]] = [l[i], l[i - 1]]; save(); render();
}
function renameCat(i) {
  const l = S.categories[catArea]; const old = l[i];
  const n = (prompt('Yeni Ad', catLabel(old)) || '').trim();
  if (!n || n === old || n === catLabel(old)) return;
  l[i] = n;
  if (catArea === 'debt') live(S.installments).forEach(x => { if (x.bank === old) touch(x).bank = n; });
  else live(S.entries).forEach(e => { if (e.area === catArea && e.cat === old) touch(e).cat = n; });
  save(); render(); toast('Eski kalemler de güncellendi');
}
function deleteCat(i) {
  const l = S.categories[catArea];
  if (!confirm(`"${catLabel(l[i])}" listeden kaldırılsın mı? Eski kalemler silinmez.`)) return;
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
      const n = s.entries.filter(x => !x.deleted).length;
      const extra = syncOn() ? ' Kalemler E-Tablolar\'a da gönderilecek.' : '';
      if (!confirm(`Yedekte ${n} kalem var. Şu anki verilerin yerine geçsin mi?${extra}`)) return;
      const keepSync = S.sync;
      [...s.entries, ...(s.installments || [])].forEach(r => { r.s = false; if (r.u == null) r.u = 1; });
      localStorage.setItem(KEY, JSON.stringify({ ...s, sync: keepSync }));
      S = load(); save(); render(); toast('Yedek Geri Yüklendi');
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
  const opts = list.map(c => `<option value="${esc(c)}" ${c === selected ? 'selected' : ''}>${esc(catLabel(c))}</option>`);
  if (selected && !list.includes(selected)) opts.unshift(`<option value="${esc(selected)}" selected>${esc(catLabel(selected))}</option>`);
  return opts.join('') + `<option value="__new">＋ Yeni Kategori…</option>`;
}
function askNewCat(listKey, select, fallback) {
  let n = (prompt('Yeni Kategori Adı') || '').trim();
  n = findCat(S.categories[listKey], n) || n;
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
    <h2>${isNew ? 'Kalem Ekle' : 'Kalemi Düzenle'}<button class="link" id="cancel">Vazgeç</button></h2>
    <div class="field"><label>Alan</label><div class="seg" id="areaSeg">${segHtml()}</div></div>
    <div class="field"><label>Tutar (₺)</label>
      <input id="fAmount" class="amount-input" type="text" inputmode="decimal" placeholder="0,00" value="${entry ? nf.format(entry.amount) : ''}"></div>
    <div class="field"><label>Kategori</label><select id="fCat">${catOptions(S.categories[area], entry?.cat)}</select></div>
    <div class="field"><label>Açıklama (İsteğe Bağlı)</label><input id="fNote" placeholder="${AREAS[area].hint}" value="${esc(entry?.note || '')}"></div>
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
    if (!Number.isFinite(amount) || amount === 0) return toast('Tutar Gir');
    if (!cat.value || cat.value === '__new') return toast('Kategori Seç');
    if (!date.value) return toast('Tarih Seç');
    const data = { area, date: date.value, cat: cat.value, note: $('#fNote').value.trim(), amount };
    if (isNew) S.entries.push(touch({ id: uid(), ...data })); else touch(Object.assign(entry, data));
    save(); closeSheet();
    const pk = periodOf(data.date);
    if (pk !== UI.period) toast(`${periodInfo(pk).label} Dönemine Kaydedildi`); else toast('Kaydedildi');
    render();
  };
  if (!isNew) $('#delBtn').onclick = () => {
    if (!confirm('Bu kalem silinsin mi?')) return;
    removeRec('entries', entry); save(); closeSheet(); render(); toast('Silindi');
  };
}

function openInstallment(inst) {
  const isNew = !inst;
  const startDefault = `${UI.year}-${pad(UI.year === new Date().getFullYear() ? new Date().getMonth() + 1 : 1)}`;
  openSheet(`
    <h2>${isNew ? 'Taksitli Borç Ekle' : 'Borcu Düzenle'}<button class="link" id="cancel">Vazgeç</button></h2>
    <div class="field"><label>Banka / Kart</label><select id="iBank">${catOptions(S.categories.debt, inst?.bank)}</select></div>
    <div class="field"><label>Açıklama</label><input id="iName" placeholder="Ör. Klima" value="${esc(inst?.name || '')}"></div>
    <div class="field"><label>Aylık Taksit Tutarı (₺)</label>
      <input id="iMonthly" class="amount-input" type="text" inputmode="decimal" placeholder="0,00" value="${inst ? nf.format(inst.monthly) : ''}"></div>
    <div class="field"><label>Taksit Sayısı</label><input id="iCount" type="number" inputmode="numeric" min="1" max="60" value="${inst?.count || 1}"></div>
    <div class="field"><label>İlk Taksit Ayı</label><input id="iStart" type="month" value="${inst?.start || startDefault}"></div>
    <div class="small muted" id="iTotal"></div>
    <button class="btn" id="saveBtn">Kaydet</button>
    ${isNew ? '' : '<button class="btn danger" id="delBtn">Sil</button>'}
  `);
  const bank = $('#iBank');
  const updTotal = () => {
    const m = parseAmount($('#iMonthly').value), c = Math.round(Number($('#iCount').value));
    const s = $('#iStart').value;
    $('#iTotal').textContent = Number.isFinite(m) && c > 0 && s
      ? `Toplam ${money(m * c)} · Son Taksit ${MONTH_NAMES[Number(ymAdd(s, c - 1).slice(5)) - 1]} ${ymAdd(s, c - 1).slice(0, 4)}` : '';
  };
  ['iMonthly', 'iCount', 'iStart'].forEach(id => $('#' + id).oninput = updTotal); updTotal();
  bank.onchange = () => { if (bank.value === '__new') askNewCat('debt', bank, S.categories.debt[0]); };
  $('#cancel').onclick = closeSheet;
  $('#saveBtn').onclick = () => {
    const monthly = parseAmount($('#iMonthly').value), count = Math.round(Number($('#iCount').value));
    const start = $('#iStart').value, name = $('#iName').value.trim();
    if (!name) return toast('Açıklama Gir');
    if (!Number.isFinite(monthly) || monthly <= 0) return toast('Aylık Tutar Gir');
    if (!(count >= 1)) return toast('Taksit Sayısı Gir');
    if (!/^\d{4}-\d{2}$/.test(start)) return toast('İlk Taksit Ayını Seç');
    if (!bank.value || bank.value === '__new') return toast('Banka Seç');
    const data = { bank: bank.value, name, monthly, count, start };
    if (isNew) S.installments.push(touch({ id: uid(), ...data })); else touch(Object.assign(inst, data));
    save(); closeSheet(); render(); toast('Kaydedildi');
  };
  if (!isNew) $('#delBtn').onclick = () => {
    if (!confirm('Bu borç ve tüm taksitleri silinsin mi?')) return;
    removeRec('installments', inst); save(); closeSheet(); render(); toast('Silindi');
  };
}

let toastTimer;
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 2200);
}

/* ================= Google E-Tablolar eşitleme ================= */
// Kurallar: telefonda değişen kayıtlar (s=false) gönderilir; tablo her kayıt için en yeni
// sürümü (u) tutar ve tüm tabloyu geri döner. Tablodan elle silinen satır telefondan da kalkar.
let syncing = false, syncAgain = false, syncTimer = null;

function scheduleSync(ms = 1500) { clearTimeout(syncTimer); syncTimer = setTimeout(() => sync(false), ms); }

function syncStatusText() {
  if (!syncOn()) return '';
  if (syncing) return 'Eşitleniyor…';
  if (S.sync.error) return 'Hata: ' + S.sync.error;
  if (!S.sync.last) return 'Henüz Eşitlenmedi';
  const d = new Date(S.sync.last);
  const day = dstr(d) === todayStr() ? 'Bugün' : fmtD(dstr(d));
  return `E-Tablolar İle Eşit · ${day} ${pad(d.getHours())}:${pad(d.getMinutes())}` + (hasDirty() ? ' · Gönderilmeyi Bekleyen Var' : '');
}

const strip = ({ s, ...r }) => r;

function mergeList(local, server) {
  const byId = new Map(local.map(r => [r.id, r]));
  const seen = new Set();
  const out = [];
  for (const sr of server) {
    seen.add(sr.id);
    const lr = byId.get(sr.id);
    if (lr && !lr.s && (lr.u || 0) > (sr.u || 0)) { out.push(lr); continue; } // istek sürerken değişti
    if (sr.deleted) continue;
    out.push({ ...sr, s: true });
  }
  for (const lr of local) if (!seen.has(lr.id) && !lr.s) out.push(lr);    // henüz tabloda yok
  return out;
}

function addMissingCats() {
  for (const e of live(S.entries)) if (e.cat && !S.categories[e.area]?.includes(e.cat)) S.categories[e.area].push(e.cat);
  for (const x of live(S.installments)) if (x.bank && !S.categories.debt.includes(x.bank)) S.categories.debt.push(x.bank);
}

async function sync(manual) {
  if (!syncOn()) { if (manual) toast('Önce E-Tablolar bağlantısını kur'); return; }
  if (syncing) { syncAgain = true; return; }
  syncing = true; clearTimeout(syncTimer);
  refreshSyncText();
  const cfg = S.sync;
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // ön kontrol (CORS preflight) olmasın
      body: JSON.stringify({
        token: cfg.token,
        entries: S.entries.filter(x => !x.s).map(strip),
        installments: S.installments.filter(x => !x.s).map(strip),
        settings: { payday: S.settings.payday, dailyLimit: S.settings.dailyLimit },
      }),
    });
    let data;
    try { data = await res.json(); } catch (e) { throw new Error('Betik yanıtı okunamadı (adres doğru mu, erişim "Herkes" mi?)'); }
    if (!data.ok) throw new Error(data.error === 'anahtar' ? 'Anahtar Yanlış' : data.error || 'Bilinmeyen Hata');
    if (S.sync !== cfg) return; // bu arada bağlantı kaldırıldı
    const syncedBefore = S.entries.filter(x => x.s).length;
    if (!data.entries.length && syncedBefore > 5) throw new Error('Tablo boş göründü; telefondaki veriler korunuyor');
    S.entries = mergeList(S.entries, data.entries);
    S.installments = mergeList(S.installments, data.installments);
    addMissingCats();
    S.sync.last = Date.now(); S.sync.error = null;
    persist();
    if (manual) toast('Eşitlendi');
  } catch (err) {
    if (S.sync === cfg) {
      S.sync.error = err.name === 'TypeError' ? 'Bağlantı Kurulamadı (İnternet?)' : String(err.message || err);
      persist();
    }
    if (manual) toast('Eşitleme Hatası: ' + (S.sync?.error || err));
  } finally {
    syncing = false;
    const busy = document.activeElement && document.activeElement.closest('#view') && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
    if (!$('#sheet').classList.contains('open') && !busy) render(); else refreshSyncText();
    if (syncAgain || (syncOn() && !S.sync.error && hasDirty())) { syncAgain = false; scheduleSync(500); }
  }
}
function refreshSyncText() { const el = document.querySelector('#syncCard .small'); if (el && syncOn()) el.textContent = syncStatusText(); }

/* ================= genel bağlantılar ================= */
document.querySelector('.tabbar').onclick = e => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  UI.tab = b.dataset.tab; render(); window.scrollTo(0, 0);
};
$('#periodBtn').onclick = () => { if (UI.tab === 'borclar') openYearPicker(); else if (UI.tab !== 'ayarlar') openPeriodPicker(); };

/* ---- üstteki tarih alanı: dönem (ay + yıl) / borçlarda yıl seçimi ---- */
function dataYears() {
  const ys = new Set([new Date().getFullYear(), UI.year, Number(UI.period.slice(0, 4))]);
  S.entries.forEach(e => { if (!e.deleted) ys.add(Number(periodOf(e.date).slice(0, 4))); });
  S.installments.forEach(x => { if (!x.deleted) installmentPayments(x).forEach(p => ys.add(Number(p.ym.slice(0, 4)))); });
  const arr = [...ys].filter(Number.isFinite);
  const lo = Math.min(...arr), hi = Math.max(...arr) + 1;
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}
function openPeriodPicker() {
  let y = Number(UI.period.slice(0, 4));
  const cur = periodOf(todayStr());
  const used = new Set(S.entries.filter(e => !e.deleted).map(e => periodOf(e.date)));
  const draw = () => {
    const cells = Array.from({ length: 12 }, (_, i) => {
      const key = `${y}-${pad(i + 1)}`, p = periodInfo(key);
      const cls = [key === UI.period ? 'active' : '', key === cur ? 'today' : '', used.has(key) ? 'has' : ''].join(' ');
      return `<button class="pick ${cls}" data-key="${key}"><b>${p.label}</b><span>${fmtDY(p.start).replace(/ \d{4}$/, '')}</span></button>`;
    }).join('');
    openSheet(`
      <h2>Dönem Seç<button class="link" id="cancel">Kapat</button></h2>
      <div class="yearstep"><button class="nav-btn" id="yPrev" aria-label="Önceki Yıl">‹</button><b>${y}</b><button class="nav-btn" id="yNext" aria-label="Sonraki Yıl">›</button></div>
      <div class="pick-grid">${cells}</div>
      <div class="small muted pick-hint">Her dönem ayın ${S.settings.payday}. günü başlar · Nokta: Kayıt Var</div>
      ${UI.period !== cur ? '<button class="btn secondary" id="goNow">Bu Döneme Dön</button>' : ''}`);
    $('#cancel').onclick = closeSheet;
    $('#yPrev').onclick = () => { y--; draw(); };
    $('#yNext').onclick = () => { y++; draw(); };
    if ($('#goNow')) $('#goNow').onclick = () => pick(cur);
    document.querySelectorAll('#sheet .pick').forEach(b => b.onclick = () => pick(b.dataset.key));
  };
  const pick = key => { UI.period = key; closeSheet(); render(); window.scrollTo(0, 0); };
  draw();
}
function openYearPicker() {
  const now = new Date().getFullYear();
  const cells = dataYears().map(y =>
    `<button class="pick ${y === UI.year ? 'active' : ''} ${y === now ? 'today' : ''}" data-y="${y}"><b>${y}</b></button>`).join('');
  openSheet(`
    <h2>Yıl Seç<button class="link" id="cancel">Kapat</button></h2>
    <div class="pick-grid">${cells}</div>
    ${UI.year !== now ? '<button class="btn secondary" id="goNow">Bu Yıla Dön</button>' : ''}`);
  const pick = y => { UI.year = y; UI.openMonths = null; closeSheet(); render(); window.scrollTo(0, 0); };
  $('#cancel').onclick = closeSheet;
  if ($('#goNow')) $('#goNow').onclick = () => pick(now);
  document.querySelectorAll('#sheet .pick').forEach(b => b.onclick = () => pick(Number(b.dataset.y)));
}

$('#prevPeriod').onclick = () => { if (UI.tab === 'borclar') { UI.year--; UI.openMonths = null; } else UI.period = ymAdd(UI.period, -1); render(); };
$('#nextPeriod').onclick = () => { if (UI.tab === 'borclar') { UI.year++; UI.openMonths = null; } else UI.period = ymAdd(UI.period, 1); render(); };
$('#fab').onclick = () => UI.tab === 'borclar' ? openInstallment() : openEntry();

// uygulama arka plandan dönünce tarih değişmiş olabilir; tabloda da değişiklik olabilir
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (!$('#sheet').classList.contains('open')) render();
  if (syncOn()) sync(false);
});
window.addEventListener('online', () => { if (syncOn()) sync(false); });
if (syncOn()) setTimeout(() => sync(false), 300);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
render();
