// "Panolar": the user's own note boards in the top-right corner of the İş Geliştirme page.
// Three kinds: plain note, sticky notes, checklist. Saved as the user types (data key `aiBoards`, part of the backup).
// Claude sees a board only when it is picked in the idea chat.
const PB_KINDS = [['not', 'Not'], ['yapistir', 'Yapışkan notlar'], ['liste', 'Yapılacak listesi']];
const PB_COLORS = ['#fff3a8', '#ffd6e0', '#cfeeff', '#d7f5d0', '#e6dcff'];
const PB_TEXT = 20000, PB_CAP = 200000, PB_KEY = 'istakip-pb-open';
const pb = { open: null, cur: '', focus: '' };
let pbEl = null, pbTimer = 0;
const pbNewId = () => Math.random().toString(16).slice(2, 14);
function pbList() { const d = store.data; if (!Array.isArray(d.aiBoards)) d.aiBoards = []; return d.aiBoards; }
const pbById = id => pbList().find(b => b.id === id);
const pbSize = () => pbList().reduce((n, b) => n + (b.text || '').length + (b.notes || []).reduce((m, x) => m + x.t.length, 0) + (b.items || []).reduce((m, x) => m + x.t.length, 0), 0);
function pbSave() { clearTimeout(pbTimer); pbTimer = setTimeout(() => store.touch(), 500); }
function pbFlush() { if (pbTimer) { clearTimeout(pbTimer); pbTimer = 0; store.touch(); } }
function pbIsOpen() { if (pb.open === null) { let v = null; try { v = localStorage.getItem(PB_KEY); } catch {} pb.open = v === null ? innerWidth >= 1500 : v === '1'; } return pb.open; }
function pbSetOpen(v) { pbFlush(); pb.open = v; try { localStorage.setItem(PB_KEY, v ? '1' : '0'); } catch {} pbDraw(); }
// Plain text of a board, for the idea chat.
function pbText(b) {
  const body = b.kind === 'yapistir' ? (b.notes || []).map(n => '- ' + n.t.replace(/\s+/g, ' ')).join('\n')
    : b.kind === 'liste' ? (b.items || []).map(i => (i.done ? '[x] ' : '[ ] ') + i.t).join('\n') : b.text || '';
  return body.trim().slice(0, 6000);
}

function pbDialog(b) {
  let kind = b?.kind || 'not';
  const name = h('input', { type: 'text', maxlength: '60', value: b?.name || '', placeholder: 'Pano adı', 'aria-label': 'Pano adı' });
  const type = h('select', { 'aria-label': 'Pano türü', ...(b ? { disabled: 'disabled' } : {}), onchange: e => { kind = e.target.value; } },
    PB_KINDS.map(([v, t]) => h('option', { value: v, ...(v === kind ? { selected: 'selected' } : {}) }, t)));
  const d = modal(close => h('form', { class: 'confirm form', onsubmit: e => {
      e.preventDefault(); const n = name.value.trim(); if (!n) return name.focus();
      if (b) { b.name = n; store.touch(); } else {
        if (pbList().length >= 30) return toast('En fazla 30 pano açılabilir.');
        const nb = { id: pbNewId(), name: n, kind, text: '', notes: [], items: [], at: new Date().toISOString() }; pbList().push(nb); pb.cur = nb.id; pb.focus = nb.id; store.touch();
      }
      close(); pbDraw();
    } },
    h('h2', null, b ? 'Panoyu düzenle' : 'Yeni pano'), h('label', null, 'Ad', name), h('label', null, 'Tür', type),
    h('div', { class: 'row spread' },
      b ? button('Sil', () => confirmBox(`"${b.name}" panosu ve içindeki her şey silinsin mi? Geri alınamaz.`, 'Evet, sil', () => { store.data.aiBoards = pbList().filter(x => x !== b); if (pb.cur === b.id) pb.cur = ''; if (dev.board === b.id) dev.board = ''; store.touch(); close(); pbDraw(); }), 'link danger-text') : h('span'),
      h('div', { class: 'row' }, button('Vazgeç', close), h('button', { type: 'submit', class: 'primary' }, 'Kaydet')))));
  d.className = 'small'; name.focus();
}

function pbBody(b) {
  const grow = t => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 320) + 'px'; };
  if (b.kind === 'not') {
    const t = h('textarea', { class: 'pb-note', 'aria-label': b.name, placeholder: 'Notlarını buraya yaz…', 'data-pb': b.id, oninput: () => { b.text = t.value.slice(0, PB_TEXT); pbSave(); }, onblur: pbFlush });
    t.value = b.text || ''; return h('div', { class: 'pb-body' }, t);
  }
  if (b.kind === 'yapistir') {
    const cards = (b.notes || []).map(n => {
      const t = h('textarea', { rows: '3', 'aria-label': 'Not', 'data-pb': n.id, placeholder: 'Not…', oninput: () => { n.t = t.value.slice(0, 2000); grow(t); pbSave(); }, onblur: pbFlush });
      t.value = n.t; setTimeout(() => grow(t));
      return h('div', { class: 'pb-sticky', style: `background:${n.c}` }, t,
        h('div', { class: 'pb-sticky-bar' },
          h('button', { type: 'button', class: 'link', title: 'Rengi değiştir', 'aria-label': 'Rengi değiştir', onclick: () => { n.c = PB_COLORS[(PB_COLORS.indexOf(n.c) + 1) % PB_COLORS.length]; store.touch(); pbDraw(); } }, '●'),
          h('button', { type: 'button', class: 'link', title: 'Notu sil', 'aria-label': 'Notu sil', onclick: () => { const go = () => { b.notes = b.notes.filter(x => x !== n); store.touch(); pbDraw(); }; n.t.trim() ? confirmBox('Bu not silinsin mi?', 'Evet, sil', go) : go(); } }, '×')));
    });
    return h('div', { class: 'pb-body' }, h('div', { class: 'row' }, button('+ Not', () => {
        if (pbSize() > PB_CAP) return toast('Pano alanı doldu, eski notları sil.');
        const n = { id: pbNewId(), t: '', c: PB_COLORS[(b.notes || []).length % PB_COLORS.length] }; (b.notes ||= []).unshift(n); pb.focus = n.id; store.touch(); pbDraw();
      }), h('small', { class: 'dim' }, `${(b.notes || []).length} not`)),
      cards.length ? h('div', { class: 'pb-stickies' }, cards) : h('p', { class: 'empty' }, 'Henüz not yok.'));
  }
  const done = (b.items || []).filter(i => i.done).length;
  const add = (after) => {
    if (pbSize() > PB_CAP) return toast('Pano alanı doldu, eski maddeleri sil.');
    const it = { id: pbNewId(), t: '', done: false }, list = b.items ||= [], i = after ? list.indexOf(after) + 1 : list.length; list.splice(i, 0, it); pb.focus = it.id; store.touch(); pbDraw();
  };
  const rows = (b.items || []).map(it => {
    const t = h('input', { type: 'text', maxlength: '300', 'aria-label': 'Madde', 'data-pb': it.id, placeholder: 'Madde…', class: it.done ? 'done' : '', oninput: () => { it.t = t.value; pbSave(); }, onblur: pbFlush,
      onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); it.t = t.value; add(it); } else if (e.key === 'Backspace' && !t.value) { e.preventDefault(); b.items = b.items.filter(x => x !== it); store.touch(); pbDraw(); } } });
    t.value = it.t;
    return h('div', { class: 'pb-item' }, h('input', { type: 'checkbox', 'aria-label': 'Tamamlandı', ...(it.done ? { checked: 'checked' } : {}), onchange: e => { it.done = e.target.checked; store.touch(); pbDraw(); } }), t,
      h('button', { type: 'button', class: 'link', 'aria-label': 'Maddeyi sil', onclick: () => { b.items = b.items.filter(x => x !== it); store.touch(); pbDraw(); } }, '×'));
  });
  return h('div', { class: 'pb-body' }, h('div', { class: 'row' }, button('+ Madde', () => add()), h('small', { class: 'dim' }, `${done}/${(b.items || []).length} tamam`),
      done ? button('Tamamlananları sil', () => confirmBox(`${done} tamamlanan madde silinsin mi?`, 'Evet, sil', () => { b.items = b.items.filter(i => !i.done); store.touch(); pbDraw(); }), 'link') : null),
    rows.length ? h('div', { class: 'pb-items' }, rows) : h('p', { class: 'empty' }, 'Henüz madde yok.'));
}

function pbDraw() {
  if (!pbEl) return;
  const list = pbList();
  if (!pbById(pb.cur)) pb.cur = list[0]?.id || '';
  pbEl.className = 'pb' + (pbIsOpen() ? '' : ' shut');
  if (!pbIsOpen()) { pbEl.replaceChildren(h('button', { type: 'button', class: 'pb-pill', onclick: () => pbSetOpen(true) }, list.length ? `Panolar (${list.length})` : 'Panolar')); return; }
  const cur = pbById(pb.cur);
  const tabs = h('div', { class: 'pb-tabs', role: 'tablist' }, list.map(b => h('div', { class: 'pb-tab' + (b.id === pb.cur ? ' on' : '') },
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(b.id === pb.cur), onclick: () => { pbFlush(); pb.cur = b.id; pbDraw(); } }, b.name),
      b.id === pb.cur ? h('button', { type: 'button', class: 'icon', title: 'Panoyu düzenle', 'aria-label': 'Panoyu düzenle', onclick: () => pbDialog(b) }, '✎') : null)),
    button('+ Yeni pano', () => pbDialog(), 'pb-new'));
  pbEl.replaceChildren(
    h('div', { class: 'pb-head' }, h('strong', null, 'Panolar'), h('span', { class: 'grow' }), h('button', { type: 'button', class: 'link', 'aria-label': 'Küçült', title: 'Küçült', onclick: () => pbSetOpen(false) }, '–')),
    tabs,
    cur ? pbBody(cur) : h('div', { class: 'pb-body' }, h('p', { class: 'empty' }, 'Henüz pano yok. “+ Yeni pano” ile not, yapışkan not ya da yapılacak listesi aç.')),
    h('small', { class: 'dim pb-foot' }, 'Yazdıkça kaydolur, yedeğe dahildir. Sohbette pano seçersen Claude da görür.'));
  tabs.querySelector('.pb-tab.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  if (pb.focus) { const f = pbEl.querySelector(`[data-pb="${pb.focus}"]`); if (f) f.focus(); pb.focus = ''; }
}
let pbShown = false;
function pbSync() {
  if (!pbEl) { pbEl = h('div', { class: 'pb', role: 'complementary', 'aria-label': 'Panolar', hidden: 'hidden' }); document.body.append(pbEl); }
  const here = page === 'isgelistirme';
  pbEl.hidden = !here;
  if (here && !pbShown) pbDraw();
  pbShown = here;
}
