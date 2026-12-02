/* Storage, agents, reminders and desktop features on top of the Claude artifact runtime. */
const MAX_LOG = 500, MAX_RUN_DOCS = 25;
let store, db, base, desktop, downloads, assets, mode = 'loading', loadNote = '';
const listeners = { changed: [], toast: [] };
const emit = (k, v) => listeners[k].forEach(f => f(v));
const saved = new Map();           // path -> canonical JSON last known in the database
let flushTimer = null, flushing = false;

const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x);
const plain = v => JSON.parse(JSON.stringify(v));

function toDocs(d) {
  const { cards, customers, journals, activity, runs, ...meta } = d;
  const docs = new Map([['meta', meta],
    ['log', { items: activity.slice(0, MAX_LOG).map(a => ({ ...a, text: a.text.slice(0, 240) })) }],
    ['runs', { items: runs.slice(0, MAX_RUN_DOCS).map(r => ({ ...r, output: r.output.slice(0, 4000) })) }]]);
  cards.forEach(c => docs.set('meta/cards/' + c.id, c));
  customers.forEach(c => docs.set('meta/customers/' + c.id, c));
  journals.forEach(j => docs.set('meta/journals/' + j.id, j));
  return docs;
}

function scheduleFlush() { clearTimeout(flushTimer); flushTimer = setTimeout(flush, 500); }
async function flush() {
  if (mode === 'local') { try { localStorage.setItem('istakip', JSON.stringify(store.data)); } catch {} return; }
  if (mode !== 'db') return;
  if (flushing) return scheduleFlush();
  flushing = true;
  try {
    const docs = toDocs(store.data);
    for (const [key, value] of docs) {
      const text = canon(value);
      if (saved.get(key) === text) continue;
      const before = saved.get(key);
      saved.set(key, text);
      try { await db.doc(base + '/' + key).set(plain(value)); }
      catch (e) { before === undefined ? saved.delete(key) : saved.set(key, before); throw e; }
    }
    for (const key of [...saved.keys()]) {
      if (docs.has(key) || !key.includes('/')) continue;
      await db.doc(base + '/' + key).delete(); saved.delete(key);
    }
  } catch (e) {
    emit('toast', e.code === 'quota_exceeded' ? 'Depolama doldu. Arşivdeki eski kartları sil.' : 'Kaydedilemedi, tekrar denenecek. (' + (e.code || e.message) + ')');
    if (!['invalid_argument', 'revoked', 'quota_exceeded'].includes(e.code)) setTimeout(scheduleFlush, 5000);
  } finally { flushing = false; }
}

function changed() { scheduleFlush(); emit('changed'); }

async function connect() {
  const claude = window.claude;
  const use = n => claude ? claude.use(n).catch(() => null) : Promise.resolve(null);
  use('downloads').then(x => { downloads = x; });
  use('desktop').then(setupDesktop);
  use('assets').then(x => { assets = x; });
  use('sample').then(aiSetup);
  const [d, user] = await Promise.all([use('db'), use('user')]);
  const uid = user ? await user.id() : null;
  if (!d || !uid) return startLocal('Bulut kaydı bu görünümde kapalı; veriler yalnızca bu cihazda tutuluyor.');
  db = d; base = 'data/users/' + uid;
  await loadFromDb();
}

function startLocal(note) {
  let data = null;
  try { const raw = localStorage.getItem('istakip'); if (raw) data = normalize(JSON.parse(raw)); } catch {}
  mode = 'local'; loadNote = note;
  store = createStore(data || defaults(), changed);
  ready();
}

function loadFromDb() {
  // The five parts are live subscriptions: the first confirmed answer loads the app, later ones sync other windows.
  const parts = { meta: undefined, log: undefined, runs: undefined, cards: undefined, customers: undefined, journals: undefined };
  const warn = setTimeout(() => { if (mode === 'loading') document.getElementById('main').textContent = 'Verilere henüz ulaşılamıyor. Bağlantını kontrol et; bekleniyor…'; }, 10000);
  const fail = e => { clearTimeout(warn); document.getElementById('main').textContent = 'Veriler okunamadı (' + e.code + '). Sayfayı yeniden aç.'; };
  const arrive = () => {
    if (mode !== 'loading' || Object.values(parts).some(v => v === undefined)) return;
    clearTimeout(warn);
    const base0 = defaults();
    const data = parts.meta ? normalize({ ...parts.meta, cards: parts.cards, customers: parts.customers, journals: parts.journals, activity: parts.log, runs: parts.runs }) : base0;
    mode = 'db';
    store = createStore(data, changed);
    scheduleFlush();
    ready();
  };
  const single = (key, name, pickValue) => db.doc(base + '/' + key).onSnapshot(snap => {
    if (snap.metadata.fromCache) return;
    const raw = snap.exists ? plain(snap.data()) : null;
    if (mode === 'loading') { parts[name] = pickValue(raw); if (raw) saved.set(key, canon(raw)); return arrive(); }
    if (!raw || snap.metadata.hasPendingWrites) return;
    const text = canon(raw);
    // Skip echoes of our own writes and never overwrite local edits that are not saved yet.
    if (saved.get(key) === text || saved.get(key) !== canon(toDocs(store.data).get(key))) return;
    saved.set(key, text);
    if (key === 'meta') Object.assign(store.data, raw); else store.data[name === 'log' ? 'activity' : 'runs'] = raw.items;
    emit('changed');
  }, fail);
  const many = name => db.collection(base + '/meta/' + name).limit(1000).onSnapshot(snap => {
    if (snap.metadata.fromCache) return;
    if (mode === 'loading') { parts[name] = snap.docs.map(d => { const v = plain(d.data()); saved.set(`meta/${name}/${d.id}`, canon(v)); return v; }); return arrive(); }
    if (snap.metadata.hasPendingWrites) return;
    let touched = false;
    for (const ch of snap.docChanges()) {
      const key = `meta/${name}/${ch.doc.id}`, list = store.data[name], i = list.findIndex(x => x.id === ch.doc.id);
      const localText = i < 0 ? undefined : canon(list[i]);
      if (saved.get(key) !== localText) continue;
      if (ch.type === 'removed') { if (i >= 0) { list.splice(i, 1); saved.delete(key); touched = true; } continue; }
      const v = plain(ch.doc.data()), text = canon(v);
      if (text === localText) continue;
      saved.set(key, text); i < 0 ? list.push(v) : list.splice(i, 1, v); touched = true;
    }
    if (touched) emit('changed');
  }, fail);
  single('meta', 'meta', v => v); single('log', 'log', v => v?.items || []); single('runs', 'runs', v => v?.items || []);
  many('cards'); many('customers'); many('journals');
}

function ready() {
  emit('changed');
  setTimeout(tick, 3000); setInterval(tick, 60000);
}

/* ---------- desktop app ---------- */
function icon() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#4f8cff'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 28; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.moveTo(70, 134); g.lineTo(112, 176); g.lineTo(190, 90); g.stroke();
  return c.toDataURL('image/png');
}
async function setupDesktop(d) {
  desktop = d;
  if (!d) return;
  d.app?.dock.setIcon(icon()).catch(() => {});
  try { if (await d.permissions?.state('menu-bar') === 'granted') await setTray(); } catch {}
  refreshDesktop();
}
const setTray = () => desktop.tray.set({ icon: icon(), iconIsTemplate: false, toolTip: 'Task Tracker', click: () => desktop.window.show() });
// Asking the desktop app takes a round trip, so the page reads a remembered answer and never waits for it.
let deskNow = { app: false, install: 'unavailable' };
async function refreshDesktop() {
  const next = await desktopState().catch(() => deskNow);
  if (canon(next) !== canon(deskNow)) { deskNow = next; if (store) emit('changed'); }
}
async function desktopState() {
  if (desktop?.notification) {
    const p = await desktop.permissions.state().catch(() => null);
    return { app: true, notifications: p?.notifications, tray: p?.['menu-bar'] };
  }
  return { app: false, install: await desktop?.install?.state().catch(() => 'unavailable') || 'unavailable' };
}
function notify({ title, body }) {
  emit('toast', `${title} — ${body}`);
  desktop?.permissions?.state('notifications').then(s => { if (s === 'granted') return desktop.notification.show({ body: `${title}: ${body}`.slice(0, 300) }); }).catch(() => {});
}

/* ---------- reminders ---------- */
function tick() {
  const reminders = collectReminders(store.data);
  if (!reminders.length) return;
  if (reminders.length > 4) notify({ title: `${reminders.length} iş seni bekliyor`, body: reminders.slice(0, 4).map(r => r.body).join(', ') });
  else reminders.forEach(notify);
  store.touch();
}

/* ---------- interface used by the page ---------- */
const must = () => { if (!store) throw new Error('Veriler henüz yüklenmedi.'); };
const api = {
  state() { must(); return { ...store.data, desktop: deskNow }; },
  async warning() { return loadNote; },
  async action({ type, payload }) {
    must(); if (/^(run|attach\.add)/.test(type)) throw new Error('İzin yok');
    const result = store.apply(type, payload);
    if (type.startsWith('card.')) setTimeout(tick, 100);
    return result?.id || null;
  },
  async upload(file) {
    if (!assets) throw new Error('Bu görünümde dosya yüklenemiyor.');
    try { return (await assets.upload(file)).id; }
    catch { throw new Error(`${file.name} yüklenemedi. Resim, PDF, video veya metin olmalı (en fazla 20 MB).`); }
  },
  async install() {
    const help = 'Buradan kurulamıyor. Bu sayfayı bilgisayardaki Claude uygulamasında aç ve tekrar bas.';
    if (await desktop?.install?.state().catch(() => null) !== 'available') throw new Error(help);
    const r = await desktop.install.request(); refreshDesktop(); if (r === 'failed' || r === 'unavailable') throw new Error(help);
  },
  async enableDesktop() {
    await desktop.permissions.request(['notifications', 'menu-bar']);
    const p = await desktop.permissions.state();
    if (p['menu-bar'] === 'granted') await setTray().catch(() => {});
    if (p.notifications === 'granted') await desktop.notification.show({ body: 'Task Tracker bildirimleri açık.' }); else { await desktop.permissions.manage(); }
    refreshDesktop();
  },
  async exportData() {
    must(); if (!downloads) throw new Error('Bu görünümde dosya indirilemiyor.');
    try { await downloads.save({ filename: `istakip-yedek-${new Date().toISOString().slice(0, 10)}.json`, data: JSON.stringify(store.data, null, 2) }); return true; }
    catch { return false; }
  },
  async importData(file) {
    must();
    let next;
    try { next = normalize(JSON.parse(await file.text())); } catch { throw new Error('Geçerli bir yedek dosyası değil.'); }
    delete next.settings.apiKeyEnc;
    // Ids become database paths, so refuse anything unusual.
    if ([...next.cards, ...next.customers, ...next.journals].some(x => !/^[\w.~:@+-]{1,60}$/.test(x.id) || x.id === '.' || x.id === '..')) throw new Error('Yedekte geçersiz kayıt var.');
    store.replace(next); return true;
  },
  onChanged: f => listeners.changed.push(f), onToast: f => listeners.toast.push(f)
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && store) flush(); else if (store) { tick(); refreshDesktop(); } });
