'use strict';
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
const MAX_ACTIVITY = 20000, MAX_RUNS = 200;

const COLOR_RE = /^#[0-9a-f]{6}$/i;
const newLists = boardId => [['Yapılacak', '#6c7a90'], ['İşlemde', '#d88e00'], ['Bitti', '#17915a']]
  .map(([name, color], order) => ({ id: id(), boardId, name, color, order, done: name === 'Bitti' }));

// How a column shows its cards. The stored (hand-made) order is never touched, so "manual" always comes back as it was.
const SORTS = { '': 'Elle (sürükleyerek)', stars: 'Yıldız (yüksekten düşüğe)', due: 'Tarih (en yakın üstte)', new: 'Eklenme (en yeni üstte)', name: 'Ada göre (A–Z)' };
const SORT_SHORT = { stars: 'Yıldıza göre', due: 'Tarihe göre', new: 'Yeniden eskiye', name: 'A–Z' };
function sortCards(cards, mode) {
  const manual = (a, b) => a.order - b.order, stars = (a, b) => (b.stars || 0) - (a.stars || 0), due = (a, b) => (a.due || '9').localeCompare(b.due || '9');
  const by = { stars: [stars, due], due: [due, stars], new: [(a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))], name: [(a, b) => a.title.localeCompare(b.title, 'tr')] }[mode] || [];
  return [...cards].sort((a, b) => { for (const f of [...by, manual]) { const n = f(a, b); if (n) return n; } return 0; });
}

// Brings older data up to date: every column has a color, every section has exactly one "finished" column.
function upgrade(data) {
  if (!data.upgraded) {
    data.lists = data.lists.filter(l => l.name !== 'Revize' || data.cards.some(c => c.listId === l.id));
    data.upgraded = 1;
  }
  for (const b of data.boards) {
    const lists = data.lists.filter(l => l.boardId === b.id).sort((a, c) => a.order - c.order);
    if (!lists.length) continue;
    if (!lists.some(l => l.done)) (lists.find(l => l.name === 'Bitti') || lists.at(-1)).done = true;
    lists.forEach((l, i) => { if (!l.color) l.color = l.done ? '#17915a' : ['#6c7a90', '#d88e00', '#7a55d6'][i % 3]; });
  }
  return data;
}

function defaults() {
  const board = { id: id(), name: 'İşlerim' };
  const lists = newLists(board.id);
  const labels = [['Reklam', '#1f845a'], ['İçerik', '#b65c02'], ['Görsel', '#946f00'], ['Acil', '#c9372c']]
    .map(([name, color]) => ({ id: id(), name, color }));
  const agent = (name, instructions, perms) => ({ id: id(), name, instructions, perms: { edit: false, web: false, notify: false, ...perms }, schedule: { type: 'manual', time: '09:00', hours: 4 }, lastRun: null });
  return {
    version: 1, upgraded: 1, boards: [board], lists, cards: [], labels, customers: [], journals: [], people: [{ id: id(), name: 'Ben' }],
    agents: [
      agent('Takipçi', 'Tarihi geçen ve yaklaşan işleri kontrol et. En önemlilerini kısaca bildir ve "yaptın mı?" diye sor.', { notify: true }),
      agent('Araştırmacı', 'Verilen konuyu web üzerinde araştır. Kısa, net, kaynak adresli Türkçe özet yaz.', { web: true, edit: true }),
      agent('Raporcu', 'Son hareketlere bakarak kısa bir özet rapor yaz: biten, bekleyen, geciken işler; kim ne yaptı.', {})
    ],
    runs: [], activity: [], aiNotes: [], aiChats: [], aiBoards: [], mnNotes: [], mnLog: [],
    settings: { model: 'claude-sonnet-5-5', followUpTime: '10:00', autostart: false, dailyRunLimit: 20 }
  };
}

const CARD_FIELDS = ['title', 'desc', 'listId', 'labels', 'customerId', 'assigneeId', 'start', 'due', 'remindBefore', 'starred', 'repeat', 'coverId', 'stars'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function pad(n) { return String(n).padStart(2, '0'); }
function localStamp(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function shiftDate(stamp, repeat) {
  const d = new Date(stamp);
  if (repeat === 'daily') d.setDate(d.getDate() + 1);
  else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
  else if (repeat === 'monthly') {
    const day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + 1);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return localStamp(d);
}

function createStore(data, onChange = () => {}, clock = () => new Date()) {
  const find = (coll, key) => {
    const x = data[coll].find(i => i.id === key);
    if (!x) throw new Error('Kayıt bulunamadı: ' + coll);
    return x;
  };
  const has = (coll, key) => data[coll].some(i => i.id === key);
  const text = (v, label) => { v = String(v ?? '').trim(); if (!v) throw new Error(label + ' boş olamaz'); return v.length > 300 ? Array.from(v).slice(0, 300).join('') : v; };

  function log(actor, message, card, extra = {}) {
    data.activity.unshift({ id: id(), at: clock().toISOString(), actor, text: message, cardId: card?.id || null,
      customerId: card?.customerId || null, assigneeId: card?.assigneeId || null, ...extra });
    if (data.activity.length > MAX_ACTIVITY) data.activity.length = MAX_ACTIVITY;
  }

  function cleanCard(p) {
    const out = {};
    for (const k of CARD_FIELDS) if (p[k] !== undefined) out[k] = p[k];
    if ('title' in out) out.title = text(out.title, 'Başlık');
    if ('desc' in out) out.desc = String(out.desc).slice(0, 20000);
    if ('listId' in out) find('lists', out.listId);
    for (const k of ['due', 'start']) if (k in out) { out[k] = out[k] || null; if (out[k] && (!DATE_RE.test(out[k]) || isNaN(new Date(out[k])))) throw new Error('Tarih biçimi YYYY-MM-DDTHH:mm olmalı'); }
    if ('customerId' in out) { out.customerId = out.customerId || null; if (out.customerId) find('customers', out.customerId); }
    if ('assigneeId' in out) { out.assigneeId = out.assigneeId || null; if (out.assigneeId) find('people', out.assigneeId); }
    if ('labels' in out) out.labels = [].concat(out.labels).filter(l => has('labels', l));
    if ('remindBefore' in out) out.remindBefore = Math.max(0, Number(out.remindBefore) || 0);
    if ('repeat' in out && !['', 'daily', 'weekly', 'monthly'].includes(out.repeat)) throw new Error('Geçersiz tekrar');
    if ('starred' in out) out.starred = !!out.starred;
    if ('stars' in out) out.stars = Math.min(3, Math.max(0, Math.round(Number(out.stars)) || 0));
    return out;
  }

  const endOrder = listId => Math.max(0, ...data.cards.filter(c => c.listId === listId).map(c => c.order)) + 1;
  function newCard(fields) {
    const c = { id: id(), title: '', desc: '', listId: null, labels: [], customerId: null, assigneeId: null, start: null, due: null, remindBefore: 1440,
      starred: false, stars: 0, repeat: '', coverId: null, checklist: [], attachments: [], comments: [], done: false, doneAt: null, archived: false,
      notified: {}, createdAt: clock().toISOString(), ...fields };
    c.order = endOrder(c.listId);
    data.cards.push(c);
    return c;
  }

  const actions = {
    'card.create'(p, who) {
      const f = cleanCard(p); if (!f.title) throw new Error('Başlık boş olamaz'); find('lists', f.listId);
      const c = newCard(f); log(who, `"${c.title}" kartını oluşturdu`, c); return c;
    },
    'card.update'(p, who) {
      const c = find('cards', p.id), f = cleanCard(p), changes = [];
      const names = { title: 'başlık', desc: 'açıklama', labels: 'etiket', start: 'başlangıç', due: 'bitiş tarihi', remindBefore: 'hatırlatma', repeat: 'tekrar', coverId: 'kapak' };
      for (const [k, v] of Object.entries(f)) {
        if (JSON.stringify(c[k]) === JSON.stringify(v) || (k === 'stars' && (c.stars || 0) === v)) continue;
        if (k === 'listId') changes.push(`liste: ${find('lists', c.listId).name} → ${find('lists', v).name}`);
        else if (k === 'assigneeId') changes.push(`sorumlu: ${v ? find('people', v).name : 'yok'}`);
        else if (k === 'customerId') changes.push(`müşteri: ${v ? find('customers', v).name : 'yok'}`);
        else if (k === 'stars') changes.push(v ? `öncelik: ${v} yıldız` : 'öncelik kaldırıldı');
        else if (k === 'starred') changes.push(v ? 'yıldızladı' : 'yıldızı kaldırdı');
        else changes.push(names[k]);
        if (k === 'listId') c.order = endOrder(v);
        if (k === 'due' || k === 'remindBefore') c.notified = {};
        c[k] = v;
      }
      if (changes.length) log(who, `"${c.title}" güncellendi (${changes.join(', ')})`, c);
      return c;
    },
    'card.move'(p, who) {
      const c = find('cards', p.id), to = find('lists', p.listId), from = find('lists', c.listId);
      const siblings = data.cards.filter(x => x.listId === to.id && x.id !== c.id).sort((a, b) => a.order - b.order);
      const at = siblings.findIndex(x => x.id === p.beforeId);
      siblings.splice(at < 0 ? siblings.length : at, 0, c);
      c.listId = to.id; siblings.forEach((x, i) => { x.order = i + 1; });
      if (from.id !== to.id) log(who, `"${c.title}" taşındı: ${from.name} → ${to.name}`, c);
      return c;
    },
    'card.done'(p, who) {
      const c = find('cards', p.id), done = !!p.done;
      if (c.done === done) return c;
      const by = p.byId ? find('people', p.byId) : null;
      c.done = done; c.doneAt = done ? clock().toISOString() : null;
      log(who, done ? `"${c.title}" tamamlandı${by ? ' — yapan: ' + by.name : ''}` : `"${c.title}" yeniden açıldı`, c, by ? { assigneeId: by.id } : {});
      if (done && c.repeat && !c.repeated) {
        c.repeated = true;
        const base = c.due || localStamp(clock());
        let next = shiftDate(base, c.repeat);
        while (new Date(next) <= clock()) next = shiftDate(next, c.repeat);
        const { title, desc, listId, labels, customerId, assigneeId, remindBefore, starred, repeat, stars } = c;
        newCard({ title, desc, listId, labels: [...labels], customerId, assigneeId, remindBefore, starred, repeat, stars: stars || 0, due: next,
          checklist: c.checklist.map(i => ({ id: id(), text: i.text, done: false })) });
      }
      return c;
    },
    'card.archive'(p, who) { const c = find('cards', p.id); c.archived = !!p.archived; log(who, `"${c.title}" ${c.archived ? 'arşivlendi' : 'arşivden çıkarıldı'}`, c); return c; },
    'card.delete'(p, who) {
      const c = find('cards', p.id); if (!c.archived) throw new Error('Önce arşivle');
      data.cards = data.cards.filter(x => x !== c); log(who, `"${c.title}" kalıcı silindi`, c); return c;
    },
    'check.add'(p, who) { const c = find('cards', p.cardId); c.checklist.push({ id: id(), text: text(p.text, 'Alt görev'), done: false }); log(who, `"${c.title}": alt görev eklendi`, c); },
    'check.toggle'(p, who) { const c = find('cards', p.cardId), i = c.checklist.find(x => x.id === p.id); if (!i) return; i.done = !i.done; log(who, `"${c.title}": "${i.text}" ${i.done ? 'yapıldı' : 'geri alındı'}`, c); },
    'check.remove'(p, who) { const c = find('cards', p.cardId), i = c.checklist.find(x => x.id === p.id); if (!i) return; c.checklist = c.checklist.filter(x => x !== i); log(who, `"${c.title}": "${i.text}" alt görevi silindi`, c); },
    'comment.add'(p, who) {
      const c = find('cards', p.cardId), body = String(p.text ?? '').trim().slice(0, 20000);
      if (!body) throw new Error('Not boş olamaz');
      const person = p.personId ? find('people', p.personId).name : who;
      c.comments.unshift({ id: id(), who: person, text: body, at: clock().toISOString() });
      log(who, `"${c.title}": ${person} adına not eklendi: ${body.slice(0, 120)}`, c);
    },
    'attach.add'(p, who) { const c = find('cards', p.cardId); c.attachments.push({ id: id(), name: p.name, file: p.file }); log(who, `"${c.title}": ek eklendi (${p.name})`, c); },
    'attach.remove'(p, who) { const c = find('cards', p.cardId), a = c.attachments.find(x => x.id === p.id); if (!a) return; c.attachments = c.attachments.filter(x => x !== a); if (c.coverId === a.id) c.coverId = null; log(who, `"${c.title}": ek kaldırıldı (${a.name})`, c); },

    'board.create'(p, who) {
      const b = { id: id(), name: text(p.name, 'Pano adı') }; data.boards.push(b);
      data.lists.push(...newLists(b.id));
      log(who, `"${b.name}" panosunu oluşturdu`); return b;
    },
    'board.rename'(p) { find('boards', p.id).name = text(p.name, 'Pano adı'); },
    // Puts a section where another one is; the ones in between shift over.
    'board.move'(p) {
      const b = find('boards', p.id), to = data.boards.indexOf(find('boards', p.toId));
      data.boards.splice(data.boards.indexOf(b), 1); data.boards.splice(to, 0, b);
    },
    'board.delete'(p, who) {
      const b = find('boards', p.id), ids = data.lists.filter(l => l.boardId === b.id).map(l => l.id);
      if (data.boards.length < 2) throw new Error('Son pano silinemez');
      if (data.cards.some(c => ids.includes(c.listId))) throw new Error('Panoda kart var (arşivdekiler dahil)');
      data.boards = data.boards.filter(x => x !== b); data.lists = data.lists.filter(l => l.boardId !== b.id); log(who, `"${b.name}" panosu silindi`);
    },
    'list.create'(p) {
      find('boards', p.boardId);
      const mine = data.lists.filter(l => l.boardId === p.boardId), done = mine.find(l => l.done);
      // A new column goes just before the finished column.
      const order = done ? done.order : Math.max(-1, ...mine.map(l => l.order)) + 1;
      if (done) done.order = order + 1;
      data.lists.push({ id: id(), boardId: p.boardId, name: text(p.name, 'Alan adı'), color: COLOR_RE.test(p.color) ? p.color : '#2457e6', order, done: false, sort: Object.hasOwn(SORTS, p.sort || '') ? p.sort || '' : '' });
    },
    'list.update'(p) { const l = find('lists', p.id); l.name = text(p.name, 'Alan adı'); if (COLOR_RE.test(p.color)) l.color = p.color; if (p.sort !== undefined && Object.hasOwn(SORTS, p.sort)) l.sort = p.sort; },
    'list.sort'(p) { if (!Object.hasOwn(SORTS, p.sort)) throw new Error('Geçersiz sıralama'); find('lists', p.id).sort = p.sort; },
    // Puts a column where another one is; the ones in between shift over.
    'list.move'(p) {
      const l = find('lists', p.id), to = find('lists', p.toId);
      if (l.boardId !== to.boardId) throw new Error('Alan yalnızca kendi bölümünde taşınır');
      const mine = data.lists.filter(x => x.boardId === l.boardId).sort((a, b) => a.order - b.order);
      const at = mine.indexOf(to);
      mine.splice(mine.indexOf(l), 1); mine.splice(at, 0, l);
      mine.forEach((x, i) => { x.order = i; });
    },
    'list.delete'(p) {
      const l = find('lists', p.id);
      if (l.done) throw new Error('Biten işlerin alanı silinemez; adını ve rengini değiştirebilirsin.');
      if (data.cards.some(c => c.listId === l.id)) throw new Error('Önce bu alandaki işleri (arşivdekiler dahil) başka alana taşı.');
      data.lists = data.lists.filter(x => x !== l);
    },
    'person.rename'(p) { find('people', p.id).name = text(p.name, 'Kişi adı'); },
    'journal.add'(p) {
      const customer = has('customers', p.ownerId);
      if (!customer) find('people', p.ownerId);
      const kind = customer && ['done', 'sent', 'ask'].includes(p.kind) ? p.kind : 'note';
      const body = String(p.text ?? '').trim().slice(0, 1000);
      if (!body && !p.file) throw new Error('Bir not yaz');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) throw new Error('Tarih seç');
      let j = data.journals.find(x => x.id === p.ownerId);
      if (!j) data.journals.push(j = { id: p.ownerId, items: [] });
      if (j.items.length >= 400) throw new Error('Bu kayıtta sınır (400) doldu; eski kayıtlardan sil.');
      j.items.push({ id: id(), kind, text: body, date: p.date, tone: kind !== 'ask' && ['good', 'bad'].includes(p.tone) ? p.tone : '',
        received: null, file: p.file || null, fileName: p.file ? String(p.fileName).slice(0, 120) : null });
    },
    'journal.received'(p) { const i = data.journals.find(x => x.id === p.ownerId)?.items.find(x => x.id === p.id); if (i && i.kind === 'ask') i.received = p.date || null; },
    'journal.remove'(p) { const j = data.journals.find(x => x.id === p.ownerId); if (j) j.items = j.items.filter(x => x.id !== p.id); },

    'customer.save'(p, who) {
      const f = { name: text(p.name, 'Müşteri adı'), notes: String(p.notes ?? '').slice(0, 50000) };
      if (p.id) { Object.assign(find('customers', p.id), f); log(who, `${f.name} müşteri bilgisi güncellendi`, null, { customerId: p.id }); return; }
      const c = { id: id(), ...f }; data.customers.push(c); log(who, `${c.name} müşterisi eklendi`, null, { customerId: c.id }); return c;
    },
    'customer.delete'(p, who) { const x = find('customers', p.id); data.customers = data.customers.filter(c => c !== x); data.cards.forEach(c => { if (c.customerId === x.id) c.customerId = null; }); data.journals = data.journals.filter(j => j.id !== x.id); log(who, `${x.name} müşterisi silindi`); },
    'customer.archive'(p, who) { const x = find('customers', p.id); x.archived = !!p.on; log(who, `${x.name} müşterisi ${x.archived ? 'arşivlendi' : 'geri getirildi'}`, null, { customerId: x.id }); },
    'person.add'(p) { data.people.push({ id: id(), name: text(p.name, 'Kişi adı') }); },
    'person.delete'(p) { if (data.people.length < 2) throw new Error('Son kişi silinemez'); data.people = data.people.filter(x => x.id !== p.id); data.journals = data.journals.filter(j => j.id !== p.id); data.cards.forEach(c => { if (c.assigneeId === p.id) c.assigneeId = null; }); },
    'label.add'(p) { const l = { id: id(), name: text(p.name, 'Etiket adı').slice(0, 40), color: COLOR_RE.test(p.color) ? p.color : '#5e4db2' }; data.labels.push(l); return l; },
    'label.update'(p) { const l = find('labels', p.id); l.name = text(p.name, 'Etiket adı').slice(0, 40); if (COLOR_RE.test(p.color)) l.color = p.color; },
    'label.delete'(p) { data.labels = data.labels.filter(x => x.id !== p.id); data.cards.forEach(c => { if (c.labels?.includes(p.id)) c.labels = c.labels.filter(l => l !== p.id); }); },

    'agent.save'(p, who) {
      const s = p.schedule || {};
      const f = { name: text(p.name, 'Ajan adı'), instructions: String(p.instructions ?? '').slice(0, 20000),
        perms: { edit: !!p.perms?.edit, web: !!p.perms?.web, notify: !!p.perms?.notify },
        schedule: { type: ['manual', 'daily', 'hours'].includes(s.type) ? s.type : 'manual', time: TIME_RE.test(s.time) ? s.time : '09:00', hours: Math.min(168, Math.max(1, Number(s.hours) || 4)) } };
      if (p.id) Object.assign(find('agents', p.id), f); else data.agents.push({ id: id(), lastRun: null, ...f });
      log(who, `"${f.name}" ajanı kaydedildi`);
    },
    'agent.delete'(p, who) { const a = find('agents', p.id); data.agents = data.agents.filter(x => x !== a); log(who, `"${a.name}" ajanı silindi`); },
    'run.start'(p) {
      const a = find('agents', p.agentId), r = { id: id(), agentId: a.id, agentName: a.name, at: clock().toISOString(), status: 'çalışıyor', output: '', task: p.task || '' };
      a.lastRun = r.at; data.runs.unshift(r); if (data.runs.length > MAX_RUNS) data.runs.length = MAX_RUNS; return r;
    },
    'run.finish'(p) { Object.assign(find('runs', p.id), { status: p.status, output: String(p.output).slice(0, 50000) }); },
    'settings.save'(p) {
      const s = data.settings;
      if (p.model) s.model = String(p.model).trim();
      if (TIME_RE.test(p.followUpTime)) s.followUpTime = p.followUpTime;
      if (p.autostart !== undefined) s.autostart = !!p.autostart;
      if (p.dailyRunLimit !== undefined) s.dailyRunLimit = Math.min(500, Math.max(1, Number(p.dailyRunLimit) || 20));
    }
  };

  return {
    get data() { return data; },
    replace(next) { data = next; onChange(); },
    apply(type, payload = {}, actor = 'Ben') {
      if (!Object.hasOwn(actions, type)) throw new Error('Bilinmeyen işlem: ' + type);
      const result = actions[type](payload, actor); onChange(); return result;
    },
    touch: () => onChange()
  };
}

// Validates a loaded/imported file and fills missing top-level keys.
function normalize(raw) {
  if (!raw || typeof raw !== 'object' || !['boards', 'lists', 'cards'].every(k => Array.isArray(raw[k]))) throw new Error('Geçerli bir yedek dosyası değil');
  const base = defaults();
  const out = { ...base, ...raw, upgraded: raw.upgraded || 0, settings: { ...base.settings, ...raw.settings } };
  for (const k of Object.keys(base)) if (Array.isArray(base[k]) && !Array.isArray(out[k])) out[k] = base[k];
  out.runs.forEach(r => { if (r.status === 'çalışıyor') { r.status = 'yarıda kaldı'; } });
  return upgrade(out);
}


