let S, page = 'pano', boardId, owner = null, perfTab = 'team', period = '30', pending = false;
const drafts = {};
const SWATCHES = ['#6c7a90', '#2457e6', '#0e8f9e', '#17915a', '#d88e00', '#d9561f', '#c22f25', '#c23a85', '#7a55d6', '#8a5a3b'];

// DOM builder: all user text goes in as text nodes, never as HTML.
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(3).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const button = (text, onclick, cls) => h('button', { type: 'button', class: cls, onclick }, text);

function toast(message) {
  const el = h('div', { class: 'toast', role: 'status' }, message);
  // An open dialog sits above the page, so the message has to live inside it to be visible.
  ([...document.querySelectorAll('dialog[open]')].pop() || document.getElementById('toasts')).append(el);
  setTimeout(() => el.remove(), 6000);
}
async function call(name, arg) {
  try { const v = await api[name](arg); refresh(); return v ?? true; }
  catch (e) { toast(e.message); return false; }
}
const act = (type, payload) => call('action', { type, payload });

const listsOf = board => S.lists.filter(l => l.boardId === board).sort((a, b) => a.order - b.order);
const doneList = board => listsOf(board).find(l => l.done) || listsOf(board).at(-1);
const openList = board => listsOf(board).find(l => l.id !== doneList(board).id) || doneList(board);
const tone = color => `--tone:${color}`;
const nameOf = (coll, id) => S[coll].find(x => x.id === id)?.name;
// The finished column and the done mark always agree.
async function moveTo(id, listId, beforeId) {
  const list = S.lists.find(l => l.id === listId);
  if (await act('card.move', { id, listId, beforeId }) === false) return;
  await act('card.done', { id, done: doneList(list.boardId).id === listId });
}
function toggleDone(c) {
  const board = S.lists.find(l => l.id === c.listId).boardId;
  return moveTo(c.id, (c.done ? openList(board) : doneList(board)).id);
}

const stamp = d => localStamp(d);
const dayFrom = n => { const d = new Date(); d.setDate(d.getDate() + n); return stamp(d).slice(0, 10); };
function dueText(due) {
  const day = due.slice(0, 10), time = due.slice(11);
  const name = day === dayFrom(0) ? 'Bugün' : day === dayFrom(1) ? 'Yarın' : day === dayFrom(-1) ? 'Dün'
    : new Date(due).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  return `${name} ${time}`;
}
function dueTag(c) {
  if (!c.due) return null;
  const late = !c.done && new Date(c.due) <= new Date();
  const today = !c.done && !late && c.due.startsWith(dayFrom(0));
  return h('span', { class: 'due' + (late ? ' late' : today ? ' today' : '') }, (late ? 'Gecikti: ' : '') + dueText(c.due));
}
const doneButton = c => h('button', { type: 'button', class: 'tick' + (c.done ? ' on' : ''), title: c.done ? 'Geri al' : 'Tamamlandı', 'aria-label': c.done ? 'Geri al' : 'Tamamlandı', 'aria-pressed': String(c.done),
  onclick: e => { e.stopPropagation(); toggleDone(c); } }, '✓');

const stars = (value, pick) => h('span', { class: 'stars s' + value, role: 'group', 'aria-label': 'Öncelik' }, [1, 2, 3].map(n =>
  h('button', { type: 'button', class: n <= value ? 'on' : '', title: n === value ? 'Önceliği kaldır' : n + ' yıldız', 'aria-label': n + ' yıldız', 'aria-pressed': String(n === value),
    onclick: e => { e.stopPropagation(); pick(n === value ? 0 : n); } }, '★')));
const clearDrop = () => document.querySelectorAll('.drop-before,.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
const lowerHalf = e => { const r = e.currentTarget.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
// In a sorted column the position follows the sort rule, so only the column of a dropped card matters.
function dropInto(id, listId) {
  const list = S.lists.find(l => l.id === listId);
  if (S.cards.find(x => x.id === id)?.listId !== listId) return moveTo(id, listId);
  toast(`Bu alan "${SORT_SHORT[list.sort]}" sıralı. Elle dizmek için ✎ → Sıralama → Elle seç.`);
}
// Drops the dragged card just above or below the card under the pointer.
function dropBeside(id, c, listId, after) {
  if (S.lists.find(l => l.id === listId)?.sort) return dropInto(id, listId);
  const order = S.cards.filter(x => x.listId === listId && !x.archived && x.id !== id).sort((a, b) => a.order - b.order);
  moveTo(id, listId, after ? order[order.findIndex(x => x.id === c.id) + 1]?.id : c.id);
}

function cardEl(c, listId, showBoard) {
  const done = c.checklist.filter(i => i.done).length;
  const level = c.stars || 0, reorder = !showBoard, sorted = reorder && !!S.lists.find(l => l.id === listId)?.sort;
  const tags = (c.labels || []).map(id => S.labels.find(l => l.id === id)).filter(Boolean);
  const doneAt = c.done && c.doneAt ? new Date(c.doneAt) : null, doneStamp = doneAt && !isNaN(doneAt) ? `${String(doneAt.getDate()).padStart(2, '0')}.${String(doneAt.getMonth() + 1).padStart(2, '0')}.${String(doneAt.getFullYear()).slice(2)}` : '';
  return h('div', { class: `card p${level}` + (c.done ? ' done' : '') + (doneStamp ? ' stamped' : ''), draggable: reorder, tabIndex: 0, onclick: () => openCard(c.id),
    onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) openCard(c.id); },
    ondragstart: reorder && (e => { e.dataTransfer.setData('text/card', c.id); e.currentTarget.classList.add('dragging'); }),
    ondragend: reorder && (e => { e.currentTarget.classList.remove('dragging'); clearDrop(); }),
    ondragover: reorder && (e => { if (!e.dataTransfer.types.includes('text/card')) return; e.preventDefault(); const after = lowerHalf(e); clearDrop(); if (!sorted) e.currentTarget.classList.add(after ? 'drop-after' : 'drop-before'); }),
    ondrop: reorder && (e => { const id = e.dataTransfer.getData('text/card'); if (!id) return; e.preventDefault(); e.stopPropagation(); const after = lowerHalf(e); clearDrop();
      e.currentTarget.closest('.list')?.classList.remove('over'); if (id !== c.id) dropBeside(id, c, listId, after); }) },
    doneButton(c),
    doneStamp ? h('time', { class: 'donedate', datetime: c.doneAt, title: 'Bitiş tarihi' }, doneStamp) : null,
    h('div', { class: 'body' }, tags.length ? h('div', { class: 'labels' }, tags.map(l => h('span', { class: 'lab', style: labelStyle(l.color) }, l.name))) : null,
      h('div', { class: 'title' }, c.title),
      h('div', { class: 'meta' }, dueTag(c),
        c.customerId ? h('span', { class: 'tag' }, nameOf('customers', c.customerId)) : null,
        c.checklist.length ? h('span', null, `${done}/${c.checklist.length} adım`) : null,
        showBoard ? h('span', null, nameOf('boards', S.lists.find(l => l.id === listId).boardId)) : null,
        h('span', { class: 'end' }, stars(level, n => act('card.update', { id: c.id, stars: n })),
          c.assigneeId ? h('span', { class: 'avatar', title: nameOf('people', c.assigneeId) }, initials(nameOf('people', c.assigneeId))) : null))));
}
const initials = name => String(name || '?').split(/\s+/).slice(0, 2).map(w => [...w][0]).join('').toLocaleUpperCase('tr');

// Label text turns dark or light depending on how bright the chosen color is.
function labelStyle(color) {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(color.slice(i, i + 2), 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return `--tone:${color};color:${.2126 * r + .7152 * g + .0722 * b > .22 ? '#14161f' : '#fff'}`;
}
function editLabel(label, cardId) {
  const used = new Set(S.labels.map(l => l.color));
  nameDialog({ heading: label ? 'Etiketi düzenle' : 'Yeni etiket', value: label?.name, color: label?.color || SWATCHES.find(c => !used.has(c)) || SWATCHES[1],
    save: async (name, color) => {
      if (label) return act('label.update', { id: label.id, name, color });
      const made = await act('label.add', { name, color }); if (made === false) return false;
      const card = S.cards.find(x => x.id === cardId);
      if (card) await act('card.update', { id: cardId, labels: [...(card.labels || []), made] });
    },
    remove: label ? () => act('label.delete', { id: label.id }) : null, removeText: `"${label?.name}" etiketi silinsin mi? Tüm kartlardan kalkar.` });
}

const views = {
  pano() {
    if (!S.boards.some(b => b.id === boardId)) boardId = S.boards[0].id;
    const columns = listsOf(boardId).map(l => {
      const cards = sortCards(S.cards.filter(c => c.listId === l.id && !c.archived), l.sort);
      const quick = l.id === doneList(boardId).id ? null : h('input', { class: 'quick', placeholder: '+ İş ekle', 'aria-label': `${l.name} listesine iş ekle`, 'data-list': l.id, onkeydown: async e => {
        if (e.key !== 'Enter' || !quick.value.trim()) return;
        const title = quick.value; quick.value = ''; quick.blur();
        if (!await act('card.create', { title, listId: l.id })) quick.value = title;
        document.querySelector(`[data-list="${l.id}"]`)?.focus();
      } });
      return h('section', { class: 'list', style: tone(l.color),
        ondragover: e => { if (['text/card', 'text/list'].some(t => e.dataTransfer.types.includes(t))) { e.preventDefault(); e.currentTarget.classList.add('over'); } },
        ondragleave: e => e.currentTarget.classList.remove('over'),
        ondrop: e => { e.preventDefault(); e.currentTarget.classList.remove('over'); const id = e.dataTransfer.getData('text/card'), from = e.dataTransfer.getData('text/list');
          if (id) (l.sort ? dropInto : moveTo)(id, l.id); else if (from && from !== l.id) act('list.move', { id: from, toId: l.id }); } },
        h('h2', { class: 'grip', draggable: true, title: 'Yerini değiştirmek için sürükle', ondragstart: e => e.dataTransfer.setData('text/list', l.id) }, l.name, h('span', null, cards.length),
          l.sort ? h('button', { type: 'button', class: 'sorted', title: 'Sıralamayı değiştir', onclick: () => editList(l) }, SORT_SHORT[l.sort]) : null, h('button', { type: 'button', class: 'icon', title: 'Alanı düzenle', 'aria-label': `${l.name} alanını düzenle`, onclick: () => editList(l) }, '✎')),
        h('div', { class: 'cards' }, cards.map(c => cardEl(c, l.id))), quick);
    });
    const board = S.boards.find(b => b.id === boardId);
    const notes = mnView();
    return [h('div', { class: 'board-head' }, h('h1', null, board.name)),
      h('div', { class: 'board' + (notes ? ' short' : '') }, columns, button('+ Alan ekle', () => editList(), 'add-list')), ...(notes ? [notes] : [])];
  },
  bugun() {
    const open = S.cards.filter(c => !c.done && !c.archived && c.due).sort((a, b) => (b.stars || 0) - (a.stars || 0) || a.due.localeCompare(b.due));
    const now = new Date(), today = dayFrom(0), week = dayFrom(7);
    const groups = [
      ['Gecikenler', 'late', c => new Date(c.due) <= now],
      ['Bugün', 'today', c => c.due.startsWith(today)],
      ['Bu hafta', '', c => c.due.slice(0, 10) <= week]
    ];
    const seen = new Set();
    const out = groups.map(([name, cls, test]) => {
      const items = open.filter(c => !seen.has(c.id) && test(c)); items.forEach(c => seen.add(c.id));
      return items.length ? h('section', { class: 'group ' + cls }, h('h2', null, name, h('span', null, items.length)), items.map(c => cardEl(c, c.listId, true))) : null;
    });
    return [h('div', { class: 'column' }, seen.size ? out : h('p', { class: 'empty' }, 'Bu hafta için tarihli işin yok. Bir karta tarih verince burada görünür.'))];
  },
  yapayzeka() { return [aiView()]; },
  isgelistirme() { return [h('h1', null, 'İş Geliştirme'), h('p', { class: 'dim' }, 'Sağ üstte not panoların, sağ altta yapay zeka ile fikir sohbetin var. Müşterilerini (Müşteriler bölümü) konu olarak seçebilirsin.')]; },
  performans() { return [owner ? ownerView() : overview()]; },
  ayarlar() {
    const d = S.desktop;
    const desk = d.app
      ? [h('p', null, d.notifications === 'granted' ? 'Bildirimler açık.' : 'Tarihi yaklaşan işler için bildirim al.'),
         button(d.notifications === 'granted' ? 'Deneme bildirimi gönder' : 'Bildirimleri aç', () => call('enableDesktop'), 'primary')]
      : [h('p', null, d.install === 'installed' ? 'Uygulama kurulu. Bildirimler için masaüstündeki kısayoldan aç.' : 'Masaüstüne eklemek için sayfa menüsünden "Install as app" seç.'),
         d.install === 'available' ? button('Masaüstüne ekle', () => call('install'), 'primary') : null];
    const file = h('input', { type: 'file', accept: '.json', hidden: true, onchange: () => { const f = file.files[0]; file.value = ''; if (f) confirmBox('Şimdiki işler silinip yedektekiler yüklensin mi?', 'Yedeği yükle', async () => { if (await call('importData', f) === true) toast('Yedek yüklendi'); }); } });
    return [h('div', { class: 'column' },
      h('section', { class: 'panel' }, h('h2', null, 'Bildirimler'), desk, h('p', { class: 'dim' }, 'Bildirimler yalnızca uygulama açıkken gelir.')),
      h('section', { class: 'panel' }, h('h2', null, 'Yapay Zeka'),
        h('p', null, 'Durum: ' + (aiOff ? 'Pasif' : aiStatus === 'ready' ? 'Açık' : aiStatus === 'loading' ? 'Hazırlanıyor' : 'Bağlı değil')),
        h('div', { class: 'row' }, button('Bağla', aiConnect, 'primary'), aiOff ? null : button('Pasif et', aiDisable)),
        aiNote ? h('p', { class: 'dim', role: 'status' }, aiNote) : null),
      h('section', { class: 'panel' }, h('h2', null, 'Maskot ve notlar'),
        h('div', { class: 'row' }, button(pufOff ? 'Maskotu göster' : 'Maskotu gizle', pufToggle), button(pufAssist ? 'Asistan modunu kapat' : 'Asistan modunu aç', pufAssistToggle, pufAssist ? '' : 'primary'), button(`Sohbet geçmişini temizle (${(S.aiChats || []).reduce((n, c) => n + c.msgs.length, 0)})`, () => confirmBox('Tüm İş Geliştirme sohbet geçmişi silinsin mi? Geri alınamaz.', 'Evet, sil', () => { devChatClearAll(); toast('Sohbet geçmişi silindi'); render(); }), 'danger-text'), button(`Yapay zeka notlarını temizle (${(S.aiNotes || []).length})`, () => confirmBox('Tüm yapay zeka notları silinsin mi? Geri alınamaz.', 'Evet, sil', () => { devNotesClear(); toast('Notlar silindi'); render(); }), 'danger-text')),
        h('p', { class: 'dim' }, 'Asistan modu açıkken Puf zaman zaman bugünün ve geciken işleri hatırlatır; ona ilk dokunuşta "Bugün neler var?" diye sorar.'),
        h('p', { class: 'dim' }, 'Notlar İş Geliştirme sohbetinden çıkan kısa marka notlarıdır. Tek tek silmek için sohbetteki Notlar’ı aç.')),
      agSettings(), // [agents]
      archivePanel(),
      h('section', { class: 'panel' }, h('h2', null, 'Yedek'), h('div', { class: 'row' },
        button('Yedeği indir', async () => { if (await call('exportData') === true) toast('Yedek indirildi'); }), button('Yedekten yükle', () => file.click()), file)))];
  }
};

function archivePanel() {
  const gone = S.cards.filter(c => c.archived);
  return h('section', { class: 'panel stretch' }, h('h2', null, 'Arşiv', h('span', null, gone.length)),
    gone.length ? h('div', { class: 'jobs' }, gone.map(c => h('div', { class: 'row spread archived' }, h('span', { class: 'grow' }, c.title),
      button('Geri getir', () => act('card.archive', { id: c.id, archived: false })),
      button('Kalıcı sil', () => confirmBox(`"${c.title}" kalıcı silinsin mi? Geri alınamaz.`, 'Evet, sil', () => act('card.delete', { id: c.id })), 'link danger-text'))))
      : h('p', { class: 'dim' }, 'Arşive kaldırdığın işler burada durur; istediğin zaman geri getirirsin.'));
}

function modal(build, onClose) {
  const d = h('dialog');
  const close = () => d.close();
  d.addEventListener('close', async () => { if (onClose) await onClose(); d.remove(); render(); });
  d.append(build(close));
  document.body.append(d); d.showModal();
  return d;
}
function confirmBox(message, yesText, yes, kind = 'danger') {
  const d = modal(close => h('div', { class: 'confirm' }, h('p', null, message),
    h('div', { class: 'row end' }, button('Vazgeç', close), button(yesText, async () => { await yes(); close(); }, kind))));
  d.className = 'small';
}

function colorPicker(value) {
  let color = value;
  const custom = h('input', { type: 'color', value, 'aria-label': 'Başka renk', oninput: () => { color = custom.value; paint(); } });
  const row = h('div', { class: 'swatches' });
  const paint = () => row.replaceChildren(...SWATCHES.map(c => h('button', { type: 'button', class: 'swatch' + (c === color ? ' on' : ''), style: tone(c), 'aria-label': 'Renk ' + c, 'aria-pressed': String(c === color), onclick: () => { color = c; custom.value = c; paint(); } })), custom);
  paint();
  return { el: row, get value() { return color; } };
}
// One small dialog for naming things: sections, columns, people and customers.
function nameDialog({ heading, value = '', color, extra, save, remove, removeText }) {
  const input = h('input', { value, 'aria-label': heading, placeholder: 'Ad' });
  const colors = color ? colorPicker(color) : null;
  let busy = false;
  const d = modal(close => {
    const ok = async () => { if (busy) return; busy = true; if (await save(input.value, colors?.value) !== false) close(); busy = false; };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
    return h('div', { class: 'confirm form' }, h('h2', null, heading), input, colors?.el, extra,
      h('div', { class: 'row spread' }, remove ? button('Sil', () => confirmBox(removeText, 'Evet, sil', async () => { if (await remove() !== false) close(); }), 'link danger-text') : h('span'),
        h('div', { class: 'row' }, button('Vazgeç', close), button('Kaydet', ok, 'primary'))));
  });
  d.className = 'small'; input.focus(); input.select();
}
function editList(l) {
  // Buttons do the same as dragging, for touch screens and the keyboard.
  const shift = step => () => { const all = listsOf(l.boardId), to = all[all.findIndex(x => x.id === l.id) + step]; if (to) act('list.move', { id: l.id, toId: to.id }); };
  const order = h('select', { 'aria-label': 'Sıralama' }, Object.entries(SORTS).map(([v, t]) => h('option', { value: v }, t)));
  order.value = l?.sort || '';
  nameDialog({ extra: [h('label', { class: 'field' }, h('span', { class: 'dim' }, 'Sıralama'), order),
    l ? h('div', { class: 'row' }, h('span', { class: 'dim' }, 'Yeri'), button('← Sola', shift(-1)), button('Sağa →', shift(1))) : null], heading: l ? 'Alanı düzenle' : 'Yeni alan', value: l?.name, color: l?.color || '#2457e6',
    save: (name, color) => act(l ? 'list.update' : 'list.create', { id: l?.id, boardId, name, color, sort: order.value }),
    remove: l && !l.done ? () => act('list.delete', { id: l.id }) : null, removeText: `"${l?.name}" alanı silinsin mi?` });
}
function editBoard(b) {
  const shift = step => () => { const to = S.boards[S.boards.findIndex(x => x.id === b.id) + step]; if (to) act('board.move', { id: b.id, toId: to.id }); };
  nameDialog({ heading: b ? 'Bölümü düzenle' : 'Yeni bölüm', value: b?.name,
    extra: b && S.boards.length > 1 ? h('div', { class: 'row' }, h('span', { class: 'dim' }, 'Yeri'), button('← Sola', shift(-1)), button('Sağa →', shift(1))) : null,
    save: async name => {
      if (b) return act('board.rename', { id: b.id, name });
      const id = await act('board.create', { name }); if (id) { boardId = id; page = 'pano'; render(); } return id;
    },
    remove: b && S.boards.length > 1 ? async () => { const ok = await act('board.delete', { id: b.id }); if (ok === false) toast('Önce bölümdeki işleri taşı ya da Ayarlar → Arşiv bölümünden kalıcı sil.'); return ok; } : null,
    removeText: `"${b?.name}" bölümü silinsin mi?` });
}
function removeClient(cu, after) {
  const d = modal(close => h('div', { class: 'confirm' }, h('p', null, `"${cu.name}" için ne yapılsın?`),
    h('p', { class: 'dim' }, 'Arşivle: listelerden kalkar, işlem geçmişi ve notlar saklanır; Performans → Arşivlenen müşteriler’den geri getirilir. Kalıcı sil: notlar ve işlem kayıtları da gider. Kartlar hiçbir durumda silinmez.'),
    h('div', { class: 'row end' }, button('Vazgeç', close),
      button('Arşivle', async () => { if (await act('customer.archive', { id: cu.id, on: true }) !== false) { close(); after?.(); } }, 'primary'),
      button('Kalıcı sil', () => confirmBox(`"${cu.name}" ve tüm geçmişi kalıcı silinsin mi? Geri alınamaz.`, 'Evet, kalıcı sil', async () => { if (await act('customer.delete', { id: cu.id }) !== false) { close(); after?.(); } }), 'danger'))));
  d.className = 'small';
}
function editOwner(type, o) {
  const person = type === 'team';
  nameDialog({ heading: o ? (person ? 'Kişiyi düzenle' : 'Müşteriyi düzenle') : (person ? 'Yeni kişi' : 'Yeni müşteri'), value: o?.name,
    save: async name => {
      if (person) return act(o ? 'person.rename' : 'person.add', { id: o?.id, name });
      return act('customer.save', { id: o?.id, name, notes: o?.notes || '' });
    },
    extra: !person && o ? button('Sil / arşivle', () => removeClient(o, () => { owner = null; render(); }), 'link danger-text') : undefined,
    remove: o && person && S.people.length > 1 ? async () => { const ok = await act(person ? 'person.delete' : 'customer.delete', { id: o.id }); if (ok !== false) { owner = null; render(); } return ok; } : null,
    removeText: `"${o?.name}" ve notları silinsin mi? İşleri silinmez.` });
}

/* ---------- performance ---------- */
const itemsOf = id => S.journals.find(j => j.id === id)?.items || [];
const daysBetween = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 86400000));
function stats(type, id, days = period) {
  const since = days === 'all' ? '' : dayFrom(-Number(days));
  const cards = S.cards.filter(c => !c.archived && (type === 'team' ? c.assigneeId : c.customerId) === id);
  const open = cards.filter(c => !c.done);
  const done = cards.filter(c => c.done && c.doneAt && stamp(new Date(c.doneAt)).slice(0, 10) >= since);
  const dated = done.filter(c => c.due);
  const items = itemsOf(id), recent = items.filter(i => i.date >= since);
  const waiting = items.filter(i => i.kind === 'ask' && !i.received);
  const answered = items.filter(i => i.kind === 'ask' && i.received && i.received >= since);
  return {
    cards, open: open.length, late: open.filter(c => c.due && new Date(c.due) <= new Date()).length, done: done.length,
    onTime: dated.length ? Math.round(100 * dated.filter(c => new Date(c.doneAt) <= new Date(c.due)).length / dated.length) : null,
    good: recent.filter(i => i.tone === 'good').length, bad: recent.filter(i => i.tone === 'bad').length,
    sent: recent.filter(i => i.kind === 'sent').length, waiting: waiting.length,
    oldest: waiting.length ? Math.max(...waiting.map(i => daysBetween(i.date, dayFrom(0)))) : null,
    reply: answered.length ? (answered.reduce((n, i) => n + daysBetween(i.date, i.received), 0) / answered.length).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) : null
  };
}
const percent = v => v === null ? '—' : `%${v}`;
const dayText = v => v === null ? '—' : `${v} gün`;
const COLUMNS = {
  team: [['Açık', s => s.open], ['Geciken', s => s.late, 'bad'], ['Biten', s => s.done], ['Zamanında', s => percent(s.onTime)], ['Olumlu not', s => s.good, 'good'], ['Olumsuz not', s => s.bad, 'bad']],
  clients: [['Açık iş', s => s.open], ['Biten iş', s => s.done], ['Gönderdiği', s => s.sent], ['Beklenen', s => s.waiting, 'bad'], ['En uzun bekleme', s => dayText(s.oldest)], ['Ort. dönüş', s => dayText(s.reply)], ['Olumlu', s => s.good, 'good'], ['Olumsuz', s => s.bad, 'bad']]
};
const ownersOf = type => type === 'team' ? S.people : [...S.customers].filter(c => !c.archived).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
const openOwner = (type, id) => { owner = { type, id }; perfTab = type; page = 'performans'; render(); document.getElementById('main').scrollTop = 0; };
const choices = (label, value, options, pick) => h('div', { class: 'choices', role: 'group', 'aria-label': label },
  options.map(([v, t]) => h('button', { type: 'button', class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => pick(v) }, t)));
const periodPicker = () => choices('Dönem', period, [['7', 'Son 7 gün'], ['30', 'Son 30 gün'], ['all', 'Tümü']], v => { period = v; render(); });

function overview() {
  const list = ownersOf(perfTab), cols = COLUMNS[perfTab];
  return h('div', { class: 'perf' },
    h('div', { class: 'row spread' }, choices('Kimin performansı', perfTab, [['team', 'Ekip'], ['clients', 'Müşteriler']], v => { perfTab = v; render(); }), periodPicker()),
    list.length ? h('div', { class: 'table' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, perfTab === 'team' ? 'Kişi' : 'Müşteri'), cols.map(([n]) => h('th', null, n)))),
      h('tbody', null, list.map(o => {
        const s = stats(perfTab, o.id);
        return h('tr', { onclick: () => openOwner(perfTab, o.id) }, h('th', null, h('button', { type: 'button', class: 'link name' }, o.name)),
          cols.map(([, get, cls]) => { const v = get(s); return h('td', { class: cls && v ? cls : '' }, v); }));
      }))))
      : h('p', { class: 'empty' }, 'Henüz müşteri yok. Soldaki "Müşteriler" başlığının yanındaki + ile ekle.'),
    perfTab === 'clients' && S.customers.some(x => x.archived) ? h('section', { class: 'panel' }, h('h2', null, 'Arşivlenen müşteriler', h('span', null, S.customers.filter(x => x.archived).length)),
      S.customers.filter(x => x.archived).map(o => h('div', { class: 'row spread' }, button(o.name, () => openOwner('clients', o.id), 'link name'), button('Geri getir', () => act('customer.archive', { id: o.id, on: false }), 'soft')))) : null,
    h('p', { class: 'dim' }, 'Sayılar karttaki sorumlu, müşteri ve tarih ile eklediğin notlardan hesaplanır. Açık, geciken ve beklenen her zaman bugünü gösterir.'));
}

function ownerView() {
  const { type, id } = owner;
  const o = S[type === 'team' ? 'people' : 'customers'].find(x => x.id === id);
  if (!o) { owner = null; return overview(); }
  const client = type === 'clients', s = stats(type, id);
  const d = drafts[id] || (drafts[id] = { kind: client ? 'done' : 'note', tone: '', date: dayFrom(0), text: '', file: null, busy: false });
  const set = (k, v) => { d[k] = v; render(); };
  const add = async () => {
    if (d.busy) return; d.busy = true;
    try {
      let file = null;
      if (d.file && client) { file = await call('upload', d.file); if (file === false) return; }
      if (await act('journal.add', { ownerId: id, kind: d.kind, tone: d.tone, date: d.date, text: d.text, file, fileName: d.file?.name }) !== false) { delete drafts[id]; document.activeElement.blur(); render(); }
    } finally { d.busy = false; }
  };
  const fileInput = h('input', { type: 'file', hidden: true, onchange: () => set('file', fileInput.files[0] || null) });
  const items = [...itemsOf(id)].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const waiting = items.filter(i => i.kind === 'ask' && !i.received).reverse();
  const shortDate = v => new Date(v + 'T12:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  const kinds = { note: 'Not', sent: 'Gönderdi', ask: 'İstedik', done: 'Yapılan işlem' };
  const entry = i => h('div', { class: 'entry ' + i.tone },
    h('div', { class: 'grow' },
      h('div', { class: 'meta' }, h('strong', null, kinds[i.kind]), h('span', null, shortDate(i.date)),
        i.tone ? h('span', { class: 'mood' }, i.tone === 'good' ? 'Olumlu' : 'Olumsuz') : null,
        i.kind === 'ask' ? h('span', null, i.received ? `${shortDate(i.received)} geldi (${daysBetween(i.date, i.received)} gün)` : `${daysBetween(i.date, dayFrom(0))} gündür bekleniyor`) : null),
      i.text ? h('div', { class: 'note' }, i.text) : null,
      i.file ? h('a', { href: '/_blob/' + i.file, target: '_blank', rel: 'noopener' }, i.fileName) : null),
    i.kind === 'ask' ? button(i.received ? 'Geri al' : 'Geldi', () => act('journal.received', { ownerId: id, id: i.id, date: i.received ? null : dayFrom(0) })) : null,
    h('button', { type: 'button', class: 'remove', title: 'Notu sil', 'aria-label': 'Notu sil', onclick: () => confirmBox('Bu not silinsin mi?', 'Evet, sil', () => act('journal.remove', { ownerId: id, id: i.id })) }, '×'));
  const notes = items.filter(i => i.kind !== 'done');
  const fullDate = v => new Date(v + 'T12:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  const hist = client ? [
    ...S.cards.filter(c => c.customerId === id && (c.done || c.archived)).map(c => ({ date: c.doneAt ? stamp(new Date(c.doneAt)).slice(0, 10) : String(c.createdAt).slice(0, 10), card: c })),
    ...items.filter(i => i.kind === 'done').map(i => ({ date: i.date, item: i }))
  ].sort((a, b) => b.date.localeCompare(a.date)) : [];
  const groups = [];
  hist.forEach(e => { const m = new Date(e.date + 'T12:00').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }); let g = groups.at(-1); if (!g || g.m !== m) groups.push(g = { m, list: [] }); g.list.push(e); });
  const histEntry = e => {
    const c = e.card, labels = c ? c.labels.map(l => nameOf('labels', l)).filter(Boolean).join(', ') : '';
    const el = h('div', { class: 'entry' },
      h('div', { class: 'grow' }, h('div', { class: 'meta' }, h('strong', null, c ? (c.archived ? 'Arşivlenen iş' : 'Biten iş') : 'Yapılan işlem'), h('span', null, fullDate(e.date))),
        c ? h('div', { class: 'note' }, h('button', { type: 'button', class: 'link name', onclick: () => openCard(c.id) }, c.title), labels ? h('small', { class: 'dim' }, ' · ' + labels) : null) : h('div', { class: 'note' }, e.item.text)),
      e.item ? h('button', { type: 'button', class: 'remove', title: 'Kaydı sil', 'aria-label': 'Kaydı sil', onclick: () => confirmBox('Bu kayıt silinsin mi?', 'Evet, sil', () => act('journal.remove', { ownerId: id, id: e.item.id })) }, '×') : null);
    el.dataset.q = (c ? c.title + ' ' + labels : e.item.text).toLocaleLowerCase('tr');
    return el;
  };
  const histBox = h('div', null, groups.map(g => h('div', { class: 'hist-month' }, h('h3', null, g.m), g.list.map(histEntry))));
  const histSearch = h('input', { type: 'search', class: 'hist-search', placeholder: 'Geçmişte ara (ör. reklam, story, görsel)', 'aria-label': 'Geçmişte ara', oninput: e => {
    const q = e.target.value.trim().toLocaleLowerCase('tr');
    histBox.querySelectorAll('.entry').forEach(x => { x.hidden = !!q && !x.dataset.q.includes(q); });
    histBox.querySelectorAll('.hist-month').forEach(m => { m.hidden = ![...m.querySelectorAll('.entry')].some(x => !x.hidden); }); } });
  const jobs = [...s.cards].sort((a, b) => a.done - b.done || (a.due || '9').localeCompare(b.due || '9'));
  return h('div', { class: 'perf' },
    h('div', { class: 'row spread' }, h('div', { class: 'row' }, button('‹ Performans', () => { owner = null; render(); }, 'link'), h('h2', { class: 'who' }, o.name), o.archived ? h('span', { class: 'tag' }, 'Arşivlendi') : null, o.archived ? button('Geri getir', () => act('customer.archive', { id: o.id, on: false }), 'soft') : null, button('Düzenle', () => editOwner(type, o), 'link')), periodPicker()),
    h('div', { class: 'stats' }, COLUMNS[type].map(([name, get, cls]) => { const v = get(s); return h('div', { class: 'stat ' + (cls && v ? cls : '') }, h('strong', null, v), h('span', null, name)); })),
    h('div', { class: 'two' },
      h('section', { class: 'panel stretch' }, h('h2', null, 'Not ekle'),
        client ? choices('Kayıt türü', d.kind, [['done', 'Yapılan işlem'], ['sent', 'Müşteri gönderdi'], ['ask', 'Müşteriden istedik'], ['note', 'Not']], v => set('kind', v)) : null,
        h('textarea', { rows: 3, value: d.text, 'aria-label': 'Not metni', oninput: e => { d.text = e.target.value; },
          placeholder: d.kind === 'done' ? 'Ne yapıldı? (ör. Aralık içerik planı hazırlandı)' : d.kind === 'sent' ? 'Ne gönderdi? Notun ne?' : d.kind === 'ask' ? 'Ne istedik?' : 'Gözlemini yaz' }),
        d.kind === 'ask' || d.kind === 'done' ? null : choices('Değerlendirme', d.tone, [['good', 'Olumlu'], ['', 'Nötr'], ['bad', 'Olumsuz']], v => set('tone', v)),
        h('div', { class: 'row spread' }, h('div', { class: 'row' }, h('input', { type: 'date', value: d.date, 'aria-label': 'Not tarihi', onchange: e => { d.date = e.target.value; } }),
          client ? button(d.file ? d.file.name : 'Dosya ekle', () => fileInput.click(), 'link') : null, fileInput), button('Ekle', add, 'primary'))),
      h('section', { class: 'panel stretch' }, h('h2', null, 'İşleri', h('span', null, jobs.length)),
        jobs.length ? h('div', { class: 'jobs' }, jobs.map(c => cardEl(c, c.listId, true))) : h('p', { class: 'dim' }, client ? 'Bir kartta bu müşteriyi seçince burada görünür.' : 'Bir kartta bu kişiyi sorumlu seçince burada görünür.'))),
    client ? h('section', { class: 'panel stretch' }, h('h2', null, 'Geçmiş', h('span', null, hist.length)), h('p', { class: 'dim' }, 'Biten ve arşivlenen kartlar ile elle eklediğin yapılan işlemler.'), hist.length ? [histSearch, histBox] : h('p', { class: 'dim' }, 'Henüz kayıt yok. Soldan "Yapılan işlem" ekleyebilir ya da bu müşterinin bir kartını bitirebilirsin.')) : null,
    waiting.length ? h('section', { class: 'panel stretch' }, h('h2', null, 'Müşteriden beklenenler', h('span', null, waiting.length)), waiting.map(entry)) : null,
    h('section', { class: 'panel stretch' }, h('h2', null, 'Notlar', h('span', null, notes.length)),
      notes.length ? notes.map(entry) : h('p', { class: 'dim' }, 'Henüz not yok.')));
}

function side() {
  const group = (title, type, addLabel) => h('section', null,
    h('h2', null, title, h('button', { type: 'button', class: 'icon', title: addLabel, 'aria-label': addLabel, onclick: () => editOwner(type) }, '+')),
    ownersOf(type).map(o => {
      const s = stats(type, o.id);
      const count = type === 'clients' && s.waiting ? s.waiting : 0;
      return h('button', { type: 'button', class: 'owner' + (page === 'performans' && owner?.id === o.id ? ' on' : ''), onclick: () => openOwner(type, o.id) },
        h('span', { class: 'avatar' + (type === 'clients' ? ' square' : '') }, initials(o.name)), h('span', { class: 'grow' }, o.name),
        s.late ? h('span', { class: 'count', title: 'Geciken iş' }, s.late) : null,
        count ? h('span', { class: 'count wait', title: 'Beklenen' }, count) : null,
        h('span', { class: 'dim', title: 'Açık iş' }, s.open));
    }),
    ownersOf(type).length ? null : h('p', { class: 'dim' }, 'Henüz yok'));
  const agents = agSide(); // [agents]
  document.getElementById('side').replaceChildren(group('Ekip', 'team', 'Kişi ekle'), ...(agents ? [agents] : []), group('Müşteriler', 'clients', 'Müşteri ekle'));
}

function openCard(cardId) {
  const original = S.cards.find(x => x.id === cardId);
  if (!original || document.querySelector('dialog[data-card]')) return;
  const c = () => S.cards.find(x => x.id === cardId);
  const title = h('input', { class: 'card-title', value: original.title, 'aria-label': 'İşin adı' });
  const desc = h('textarea', { rows: 4, value: original.desc, placeholder: 'Detay veya not yaz', 'aria-label': 'Not' });
  const pick = (field, coll, empty, label) => {
    const el = h('select', { 'aria-label': label, onchange: () => act('card.update', { id: cardId, [field]: el.value || null }) }, h('option', { value: '' }, empty), S[coll].filter(x => !x.archived || x.id === original[field]).map(x => h('option', { value: x.id }, x.name + (x.archived ? ' (arşiv)' : ''))));
    el.value = original[field] || ''; return el;
  };
  const who = pick('assigneeId', 'people', 'Seçilmedi', 'Sorumlu'), client = pick('customerId', 'customers', 'Seçilmedi', 'Müşteri');
  const dropClient = button('Sil / arşivle', () => { const cu = S.customers.find(x => x.id === c()?.customerId); if (cu) removeClient(cu, fillClient); }, 'link danger-text');
  const fillClient = () => {
    const cur = c()?.customerId || '';
    client.replaceChildren(h('option', { value: '' }, 'Seçilmedi'), ...S.customers.filter(x => !x.archived || x.id === cur).map(x => h('option', { value: x.id }, x.name + (x.archived ? ' (arşiv)' : ''))));
    client.value = cur; dropClient.hidden = !client.value;
  };
  client.addEventListener('change', () => { dropClient.hidden = !client.value; });
  dropClient.hidden = !client.value;
  const newClient = button('+ Yeni müşteri', () => nameDialog({ heading: 'Yeni müşteri', save: async name => {
    const cu = await act('customer.save', { name, notes: '' }); if (cu === false) return false;
    await act('card.update', { id: cardId, customerId: cu.id }); fillClient(); return cu; } }), 'link');
  const due = h('input', { type: 'datetime-local', value: original.due || '', 'aria-label': 'Tarih', onchange: () => save() });
  let base = { title: title.value, desc: desc.value, due: due.value }, deleted = false;
  // Send only fields edited here, so changes made meanwhile in another window are not overwritten.
  const save = async () => {
    if (deleted || !c()) return true;
    const now = { title: title.value, desc: desc.value, due: due.value };
    const diff = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== base[k]));
    if (!Object.keys(diff).length) return true;
    if (await act('card.update', { id: cardId, ...diff }) === false) return false;
    base = now; return true;
  };
  const setDue = value => () => { due.value = value; save(); };
  const status = h('div', { class: 'status', role: 'group', 'aria-label': 'Durum' });
  const steps = h('div', { class: 'steps' });
  const newStep = h('input', { class: 'quick', placeholder: '+ Adım ekle', 'aria-label': 'Adım ekle', onkeydown: async e => {
    if (e.key !== 'Enter' || !newStep.value.trim()) return;
    e.preventDefault(); if (await act('check.add', { cardId, text: newStep.value })) newStep.value = '';
  } });
  const priority = h('div'), labels = h('div', { class: 'row labels-pick' });
  function sections() {
    const k = c(); if (!k) return;
    const mine = k.labels || [];
    labels.replaceChildren(...S.labels.map(l => {
      const on = mine.includes(l.id);
      return h('span', { class: 'lab-pick' + (on ? ' on' : ''), style: labelStyle(l.color) },
        h('button', { type: 'button', class: 'name-btn', 'aria-pressed': String(on), onclick: () => { const now = c().labels || []; act('card.update', { id: cardId, labels: now.includes(l.id) ? now.filter(x => x !== l.id) : [...now, l.id] }); } }, (on ? '✓ ' : '') + l.name),
        h('button', { type: 'button', class: 'edit-btn', title: 'Etiketi düzenle', 'aria-label': `${l.name} etiketini düzenle`, onclick: () => editLabel(l, cardId) }, '✎'));
    }), button('+ Yeni etiket', () => editLabel(null, cardId), 'soft new-label'));
    priority.replaceChildren(stars(k.stars || 0, n => act('card.update', { id: cardId, stars: n })));
    const board = S.lists.find(l => l.id === k.listId).boardId;
    status.replaceChildren(...listsOf(board).map(l => h('button', { type: 'button', style: tone(l.color), class: l.id === k.listId ? 'on' : '', 'aria-pressed': String(l.id === k.listId),
      onclick: async () => { if (await save()) moveTo(cardId, l.id); } }, l.name)));
    steps.replaceChildren(...k.checklist.map(i => h('div', { class: 'step' + (i.done ? ' done' : '') },
      h('label', null, h('input', { type: 'checkbox', checked: i.done, onchange: () => act('check.toggle', { cardId, id: i.id }) }), h('span', null, i.text)),
      h('button', { type: 'button', class: 'remove', title: 'Adımı kaldır', 'aria-label': 'Adımı kaldır', onclick: () => act('check.remove', { cardId, id: i.id }) }, '×'))));
  }
  const d = modal(close => h('div', { class: 'sheet', tabIndex: -1, autofocus: true },
    title, status,
    h('div', { class: 'block priority' }, h('h3', null, 'Öncelik'), priority),
    h('div', { class: 'block' }, h('h3', null, 'Etiketler'), labels),
    h('div', { class: 'pair' }, h('div', { class: 'block' }, h('h3', null, 'Sorumlu'), who), h('div', { class: 'block' }, h('h3', null, 'Müşteri'), client, h('div', { class: 'row' }, newClient, dropClient))),
    h('div', { class: 'block' }, h('h3', null, 'Tarih'), h('div', { class: 'row' }, due,
      button('Bugün', setDue(dayFrom(0) + 'T18:00'), 'soft'), button('Yarın', setDue(dayFrom(1) + 'T10:00'), 'soft'), button('Tarihi sil', setDue(''), 'link'))),
    h('div', { class: 'block' }, h('h3', null, 'Not'), desc),
    h('div', { class: 'block' }, h('h3', null, 'Adımlar'), steps, newStep),
    h('footer', null,
      button('Arşive kaldır', async () => { if (!await save()) return; deleted = true; if (await act('card.archive', { id: cardId, archived: true }) !== false) { close(); toast('Arşive kaldırıldı. Ayarlar → Arşiv bölümünden geri getirebilirsin.'); } }, 'link danger-text'),
      button('Tamam', async () => { if (await save()) close(); }, 'primary'))), save);
  d.dataset.card = cardId; d.refresh = sections;
  sections();
}

const AI_EXAMPLES = ['Bugünümü önceliklere göre planla', 'Geciken işleri özetle', 'Yarın 14:00 için "teklif hazırla" işi ekle, 3 yıldız ver', 'Bu hafta kim ne kadar iş bitirdi?', 'Bir müşteri için 5 içerik fikri yaz'];
function aiView() {
  const busy = aiTesting || aiLog.some(e => e.running), off = aiOff || aiStatus !== 'ready';
  const input = h('textarea', { rows: 2, value: aiDraft, disabled: off || busy, 'aria-label': 'Komut', placeholder: aiStatus === 'loading' ? 'Hazırlanıyor…' : busy ? 'Çalışıyor…' : 'Ne yapayım? Komut ver ya da soru sor', oninput: () => { aiDraft = input.value; },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } } });
  const send = () => {
    const text = aiDraft; if (!text.trim() || off || busy) return;
    aiDraft = ''; input.value = ''; input.blur(); aiSend(text, boardId);
  };
  const confirmRow = q => h('div', { class: 'ask-confirm' }, h('span', { class: 'grow' }, q.label),
    q.state === 'wait' ? [button('Onayla', () => aiAnswer(q, true), 'primary'), button('Vazgeç', () => aiAnswer(q, false))] : h('span', { class: 'dim' }, q.state));
  const entry = e => h('article', { class: 'turn' },
    h('div', { class: 'ask' }, e.ask),
    h('div', { class: 'answer' + (e.running ? ' live' : '') },
      e.done.length ? h('ul', { class: 'did' }, e.done.map(t => h('li', null, t))) : null,
      h('div', { class: 'note stream' }, e.reply),
      e.confirms.map(confirmRow),
      e.running ? h('div', { class: 'thinking', role: 'status' }, h('i'), h('i'), h('i'), h('span', { class: 'elapsed' }, aiWait(e))) : null,
      e.error ? h('div', { class: 'ai-error' }, e.error, e.running ? null : button('Tekrar dene', () => aiSend(e.ask, boardId), 'link')) : null));
  return h('div', { class: 'column ai' },
    aiLog.length ? h('div', { class: 'turns' }, aiLog.map(entry))
      : h('div', { class: 'ai-intro' }, h('h2', null, 'Ne yapayım?'),
          h('p', null, 'İş ekler, günceller, sıralar, not yazar, durumu özetler; metin ve fikir de yazar.'),
          h('div', { class: 'examples' }, AI_EXAMPLES.map(t => h('button', { type: 'button', disabled: off, onclick: () => { aiDraft = t; render(); document.querySelector('.composer textarea').focus(); } }, t)))),
    aiOff ? h('div', { class: 'row' }, h('span', { class: 'dim' }, 'Yapay zeka pasif.'), button('Bağla', aiConnect, 'primary'))
      : aiStatus === 'off' ? h('p', { class: 'ai-error' }, aiNote || 'Yapay zeka bu görünümde kapalı. Uygulamayı Claude üzerinden kapatıp aç.') : null,
    aiTestLines.length || aiTesting ? h('div', { class: 'ai-test', role: 'status' }, h('strong', null, 'Bağlantı testi'),
      h('ul', null, aiTestLines.map(l => h('li', { class: l.ok ? '' : 'ai-error' }, (l.ok ? '✓ ' : '✗ ') + l.text))), aiTesting ? h('span', { class: 'dim' }, 'Test sürüyor…') : null) : null,
    h('div', { class: 'composer' }, input, busy ? button('Durdur', aiStop) : h('button', { type: 'button', class: 'primary', disabled: off, onclick: send }, 'Gönder')),
    h('div', { class: 'row spread ai-foot' }, choices('Yanıt türü', aiMode, [['quick', 'Hızlı'], ['default', 'Detaylı']], v => { aiSetMode(v); render(); }),
      h('button', { type: 'button', class: 'link', disabled: busy || aiOff || !aiSample, onclick: () => aiTest(boardId) }, 'Bağlantıyı test et'),
      h('span', { class: 'dim' }, 'Claude kullanım hakkından harcar. Konuşma sayfa kapanınca silinir.')));
}

// A single row that scrolls sideways: mouse wheel, touch, or the arrow buttons that show only when something is cut off.
function strip(row) {
  const arrow = (dir, text, name) => h('button', { type: 'button', class: 'arrow', hidden: true, 'aria-label': name, onclick: () => row.scrollBy({ left: dir * Math.max(160, row.clientWidth * .7), behavior: 'smooth' }) }, text);
  const left = arrow(-1, '‹', 'Sola kaydır'), right = arrow(1, '›', 'Sağa kaydır');
  row.fit = () => {
    const over = row.scrollWidth > row.parentElement.clientWidth + 1;
    left.hidden = right.hidden = !over;
    left.disabled = row.scrollLeft < 2; right.disabled = row.scrollLeft > row.scrollWidth - row.clientWidth - 2;
  };
  row.addEventListener('scroll', () => row.fit());
  row.addEventListener('wheel', e => { if (row.scrollWidth > row.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); row.scrollLeft += e.deltaY; } }, { passive: false });
  return h('div', { class: 'strip' }, left, row, right);
}
addEventListener('resize', () => document.querySelectorAll('nav .sections,nav .pages').forEach(r => r.fit?.()));
let shownTab = '';
const PAGES = [['yapayzeka', 'Yapay Zeka'], ['isgelistirme', 'İş Geliştirme'], ['bugun', 'Bugün'], ['performans', 'Performans'], ['ayarlar', 'Ayarlar']];
function render() {
  if (!S) return;
  const main = document.getElementById('main'), el = document.activeElement;
  // Do not rebuild while the user is typing in the page; catch up when focus leaves.
  if (el && el.closest('#main') && (el.matches('input:not([type=checkbox]),textarea') || el.isContentEditable) && !(el.dataset.list && !el.value)) { pending = true; return; }
  if (mn.drag) { pending = true; return; }
  pending = false;
  if (!S.boards.some(b => b.id === boardId)) boardId = S.boards[0].id;
  const late = S.cards.filter(c => !c.done && !c.archived && c.due && new Date(c.due) <= new Date()).length;
  const go = id => () => { page = id; if (id === 'performans') owner = null; render(); };
  const nav = document.getElementById('nav');
  const kept = ['.sections', '.pages'].map(q => nav.querySelector(q)?.scrollLeft || 0);
  const sections = h('div', { class: 'sections' }, S.boards.map(b => {
    const on = page === 'pano' && b.id === boardId;
    return h('div', { class: 'section-tab' + (on ? ' on' : ''), draggable: S.boards.length > 1, title: S.boards.length > 1 ? 'Yerini değiştirmek için sürükle' : null,
      ondragstart: e => { e.dataTransfer.setData('text/board', b.id); e.dataTransfer.effectAllowed = 'move'; },
      ondragover: e => { if (!e.dataTransfer.types.includes('text/board')) return; e.preventDefault(); e.currentTarget.classList.add('over'); },
      ondragleave: e => e.currentTarget.classList.remove('over'),
      ondrop: e => { const id = e.dataTransfer.getData('text/board'); e.currentTarget.classList.remove('over'); if (!id) return; e.preventDefault(); if (id !== b.id) act('board.move', { id, toId: b.id }); } }, h('button', { type: 'button', onclick: () => { boardId = b.id; page = 'pano'; render(); } }, b.name),
      on ? h('button', { type: 'button', class: 'icon', title: 'Bölümü düzenle', 'aria-label': 'Bölümü düzenle', onclick: () => editBoard(b) }, '✎') : null);
  }), button('+ Yeni bölüm', () => editBoard(), 'new-section'));
  const pages = h('div', { class: 'pages' }, S.desktop.app || S.desktop.install === 'installed' ? null : button('Masaüstüne kur', () => call('install'), 'primary install'), PAGES.map(([id, name]) => h('button', { type: 'button', class: page === id ? 'on' : '', onclick: go(id) }, name, id === 'bugun' && late ? h('span', { class: 'count' }, late) : null)));
  nav.replaceChildren(strip(sections), strip(pages));
  // Arrows take room, so measure twice; then bring a newly chosen tab into view.
  const tab = page === 'pano' ? boardId : page;
  [sections, pages].forEach((row, i) => { row.fit(); row.scrollLeft = kept[i]; });
  if (tab !== shownTab) {
    shownTab = tab;
    const on = nav.querySelector(page === 'pano' ? '.section-tab.on' : '.pages button.on'), row = on?.parentElement;
    if (row) { const a = on.getBoundingClientRect(), r = row.getBoundingClientRect(); if (a.left < r.left) row.scrollLeft -= r.left - a.left; else if (a.right > r.right) row.scrollLeft += a.right - r.right; }
  }
  [sections, pages].forEach(row => row.fit());
  side();
  const scroll = [main.scrollTop, main.querySelector('.board')?.scrollLeft || 0, ...[...main.querySelectorAll('.cards')].map(x => x.scrollTop)];
  const quickList = el?.dataset?.list;
  main.replaceChildren(...views[page]().filter(Boolean));
  main.scrollTop = page === 'yapayzeka' && aiLog.length ? main.scrollHeight : scroll[0];
  const board = main.querySelector('.board'); if (board) board.scrollLeft = scroll[1];
  main.querySelectorAll('.cards').forEach((x, i) => { x.scrollTop = scroll[i + 2] || 0; });
  if (quickList) document.querySelector(`[data-list="${quickList}"]`)?.focus();
  devSync();
}
function refresh() {
  clearTimeout(timer);
  S = api.state();
  render();
  document.querySelector('dialog[data-card]')?.refresh();
}
document.addEventListener('focusout', () => setTimeout(() => { if (pending) render(); }, 150));
let timer, warned = false;
api.onChanged(() => { clearTimeout(timer); timer = setTimeout(refresh, 0); });
api.onToast(toast);
api.onChanged(async () => { if (!warned) { warned = true; const w = await api.warning(); if (w) toast(w); } });
setInterval(render, 60000);
connect();
