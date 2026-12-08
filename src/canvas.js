// "Müşteri notları": free-form note windows under the columns of the "Müşteri Performans Takip" section,
// with an assistant panel on the right. Notes are saved as the user types (data key `mnNotes`, part of the backup).
// The assistant reads the notes and the jobs; every change it proposes waits for a click, and every change
// (its own and the user's note deletions) is kept in `mnLog` so it can be undone.
const MN_BOARD = 'müşteri performans takip', MN_CAP = 150000, MN_TEXT = 20000, MN_HTML = 60000, MN_LOG = 30, MN_LOG_CAP = 80000;
const mn = { full: null, z: 10, drag: false, ctl: null, log: [], error: '', sx: 0, sy: 0, ax: 0, input: null, undoOpen: false };
let mnEl = null, mnTimer = 0, mnCanvas = null, mnStage = null, mnMsgs = null, mnHistEl = null;
const mnNewId = () => Math.random().toString(16).slice(2, 14);
function mnNotes() { const d = store.data; if (!Array.isArray(d.mnNotes)) d.mnNotes = []; return d.mnNotes; }
function mnHist() { const d = store.data; if (!Array.isArray(d.mnLog)) d.mnLog = []; return d.mnLog; }
const mnEsc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mnHtmlOf = n => n.html ?? mnEsc(n.text).replace(/\n/g, '<br>');
const MN_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'HR', 'UL', 'OL', 'LI', 'DIV', 'P']);
// Only simple formatting survives; anything else (scripts, styles, links, images) is flattened to its text.
function mnClean(html) {
  const doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html'), out = [];
  const walk = (node) => {
    for (const k of node.childNodes) {
      if (k.nodeType === 3) out.push(mnEsc(k.nodeValue));
      else if (k.nodeType === 1) {
        const t = k.tagName === 'STRONG' ? 'B' : k.tagName === 'EM' ? 'I' : k.tagName;
        if (!MN_TAGS.has(k.tagName)) { if (!['SCRIPT', 'STYLE'].includes(k.tagName)) walk(k); continue; }
        const tag = t.toLowerCase();
        if (tag === 'br' || tag === 'hr') out.push(`<${tag}>`); else { out.push(`<${tag}>`); walk(k); out.push(`</${tag}>`); }
      }
    }
  };
  walk(doc.body); return out.join('');
}
const mnById = id => mnNotes().find(n => n.id === id);
const mnSize = () => mnNotes().reduce((s, n) => s + (n.title || '').length + (n.text || '').length, 0);
function mnBoardId() { return store.data.boards.find(b => b.name.trim().toLocaleLowerCase('tr') === MN_BOARD)?.id || ''; }
function mnSave() { clearTimeout(mnTimer); mnTimer = setTimeout(() => { mnTimer = 0; store.touch(); }, 500); }
function mnFlush() { if (mnTimer) { clearTimeout(mnTimer); mnTimer = 0; store.touch(); } }
const mnClock = at => { const d = new Date(at); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

function mnLogAdd(entry) {
  const list = mnHist(); list.unshift({ id: mnNewId(), at: new Date().toISOString(), ...entry });
  if (list.length > MN_LOG) list.length = MN_LOG;
  const size = () => list.reduce((s, x) => s + JSON.stringify(x.before || '').length, 0);
  while (list.length > 1 && size() > MN_LOG_CAP) list.pop();
}
function mnMake(title, text, at) {
  const i = mnNotes().length;
  return { id: mnNewId(), title: String(title || '').slice(0, 80), text: String(text || '').slice(0, MN_TEXT), color: PB_COLORS[i % PB_COLORS.length], x: 24 + (i * 30) % 270, y: 24 + (i * 30) % 210, w: 270, h: 210, min: false, at: at || new Date().toISOString() };
}
function mnAdd(title, text, who) {
  if (mnNotes().length >= 60) throw new Error('En fazla 60 not açılabilir.');
  if (mnSize() + String(title).length + String(text).length > MN_CAP) throw new Error('Not alanı doldu, eski notları sil.');
  const n = mnMake(title, text); mnNotes().push(n);
  mnLogAdd({ kind: 'add', noteId: n.id, who, label: `Not eklendi: ${n.title || '(başlıksız)'}`, before: null });
  store.touch(); return n;
}
function mnEdit(n, patch, who, label) {
  const next = { title: patch.title ?? n.title, text: patch.text ?? n.text };
  if (mnSize() - n.title.length - n.text.length + next.title.length + next.text.length > MN_CAP) throw new Error('Not alanı doldu, eski notları sil.');
  mnLogAdd({ kind: 'edit', noteId: n.id, who, label, before: { title: n.title, text: n.text, html: n.html } });
  n.title = next.title.slice(0, 80); n.text = next.text.slice(0, MN_TEXT);
  if (patch.html !== undefined) n.html = patch.html.slice(0, MN_HTML); else delete n.html;
  store.touch();
}
function mnRemove(n) {
  mnLogAdd({ kind: 'delete', noteId: n.id, who: 'Ben', label: `Not silindi: ${n.title || '(başlıksız)'}`, before: { ...n } });
  store.data.mnNotes = mnNotes().filter(x => x !== n); store.touch();
}
function mnUndo(e) {
  const list = mnHist(), n = mnById(e.noteId);
  if (e.kind === 'add') { if (n) store.data.mnNotes = mnNotes().filter(x => x !== n); }
  else if (e.kind === 'edit') { if (!n) return toast('Bu not artık yok.'); n.title = e.before.title; n.text = e.before.text; if (e.before.html === undefined) delete n.html; else n.html = e.before.html; }
  else if (e.kind === 'delete') { if (!n) mnNotes().push({ ...e.before }); }
  store.data.mnLog = list.filter(x => x !== e); store.touch();
}

// Keeps the scrolling area large enough for every window.
function mnFit() {
  if (!mnStage) return;
  const ns = mnNotes();
  mnStage.style.width = Math.max(600, ...ns.map(n => n.x + n.w + 60)) + 'px';
  mnStage.style.height = Math.max(420, ...ns.map(n => n.y + (n.min ? 40 : n.h) + 60)) + 'px';
}

const MN_TOOLS = [['B', 'Kalın', 'bold'], ['―', 'Yatay çizgi', 'insertHorizontalRule'], ['•', 'Madde işaretli liste', 'insertUnorderedList'], ['1.', 'Numaralı liste', 'insertOrderedList']];
function mnFullFit(el) {
  const r = document.getElementById('main')?.getBoundingClientRect(); if (!r) return;
  Object.assign(el.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
}
function mnNoteEl(n, i) {
  const full = mn.full === n.id;
  const title = h('input', { type: 'text', class: 'mn-title', maxlength: '80', placeholder: 'Başlık (ör. Örnek Müşteri)', 'aria-label': 'Not başlığı', oninput: () => { n.title = title.value; mnSave(); }, onblur: mnFlush });
  title.value = n.title;
  const text = h('div', { class: 'mn-text', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': (n.title || 'Not') + ' metni', 'data-ph': 'Takip notlarını buraya yaz…',
    oninput: () => { const html = mnClean(text.innerHTML); if (html.length > MN_HTML) return toast('Bu not en uzun boyuta ulaştı.'); n.html = html; n.text = text.innerText.replace(/ /g, ' ').slice(0, MN_TEXT); mnSave(); },
    onblur: mnFlush,
    ondrop: e => { e.preventDefault(); const t = (e.dataTransfer?.getData('text/plain') || '').slice(0, MN_TEXT); if (t) document.execCommand('insertText', false, t); },
    onpaste: e => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData?.getData('text/plain') || '').slice(0, MN_TEXT)); } });
  text.innerHTML = mnClean(mnHtmlOf(n));
  const tools = h('div', { class: 'mn-fmt', role: 'toolbar', 'aria-label': 'Biçimlendirme' },
    MN_TOOLS.map(([label, name, cmd]) => h('button', { type: 'button', class: 'mn-btn' + (cmd === 'bold' ? ' b' : ''), title: name, 'aria-label': name,
      onmousedown: e => e.preventDefault(), onclick: () => { text.focus(); if (cmd === 'insertHorizontalRule') { const sel = getSelection(); if (sel && !sel.isCollapsed) sel.collapseToEnd(); } document.execCommand(cmd); text.dispatchEvent(new Event('input')); } }, label)),
    h('span', { class: 'mn-sep' }),
    PB_COLORS.map(c => h('button', { type: 'button', class: 'mn-dot' + (c === n.color ? ' on' : ''), style: `background:${c}`, title: 'Renk', 'aria-label': 'Renk seç', 'aria-pressed': String(c === n.color),
      onclick: () => { n.color = c; el.style.background = c; el.querySelectorAll('.mn-dot').forEach(d => { const on = d.style.background === el.style.background; d.classList.toggle('on', on); d.setAttribute('aria-pressed', String(on)); }); store.touch(); } })));
  const el = h('div', { class: 'mn-note' + (n.min ? ' min' : '') + (full ? ' full' : ''), style: `left:${n.x}px;top:${n.y}px;width:${n.w}px;${n.min ? '' : `height:${n.h}px;`}background:${n.color};z-index:${i + 1}`, 'data-mn': n.id });
  const bar = h('div', { class: 'mn-bar', title: 'Taşımak için sürükle' }, title,
    h('button', { type: 'button', class: 'mn-btn', title: full ? 'Tam ekrandan çık' : 'Tam ekran', 'aria-label': full ? 'Tam ekrandan çık' : 'Notu tam ekran yap', onclick: () => { mn.full = full ? null : n.id; mnDrawNotes(); } }, full ? '⤡' : '⤢'),
    full ? null : h('button', { type: 'button', class: 'mn-btn', title: n.min ? 'Büyüt' : 'Küçült', 'aria-label': n.min ? 'Notu büyüt' : 'Notu küçült', onclick: () => { n.min = !n.min; store.touch(); mnDrawNotes(); } }, n.min ? '▢' : '–'),
    h('button', { type: 'button', class: 'mn-btn', title: 'Notu sil', 'aria-label': 'Notu sil', onclick: () => { const go = () => { if (mn.full === n.id) mn.full = null; mnRemove(n); mnDrawNotes(); }; (n.text.trim() || n.title.trim()) ? confirmBox(`"${n.title || 'Başlıksız not'}" silinsin mi? Değişiklikler bölümünden geri alabilirsin.`, 'Evet, sil', go) : go(); } }, '×'));
  bar.addEventListener('pointerdown', e => {
    if (full || e.button > 0 || e.target.closest('input,button')) return;
    e.preventDefault(); mn.drag = true; el.style.zIndex = ++mn.z;
    const sx = e.clientX, sy = e.clientY, ox = n.x, oy = n.y;
    const move = ev => { n.x = Math.max(0, Math.round(ox + ev.clientX - sx)); n.y = Math.max(0, Math.round(oy + ev.clientY - sy)); el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; mnFit(); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); mn.drag = false; store.touch(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  const grip = h('div', { class: 'mn-grip', title: 'Boyutlandırmak için sürükle', 'aria-hidden': 'true' });
  grip.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    e.preventDefault(); mn.drag = true; el.style.zIndex = ++mn.z;
    const sx = e.clientX, sy = e.clientY, ow = n.w, oh = n.h;
    const move = ev => { n.w = Math.max(180, Math.round(ow + ev.clientX - sx)); n.h = Math.max(110, Math.round(oh + ev.clientY - sy)); el.style.width = n.w + 'px'; el.style.height = n.h + 'px'; mnFit(); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); mn.drag = false; store.touch(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  el.addEventListener('pointerdown', () => { if (!full) el.style.zIndex = ++mn.z; });
  el.append(bar, n.min && !full ? '' : tools, n.min && !full ? '' : text, n.min || full ? '' : grip);
  if (full) { mnFullFit(el); el.style.zIndex = 60; }
  return el;
}
addEventListener('resize', () => { const el = document.querySelector('.mn-note.full'); if (el) mnFullFit(el); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && mn.full && !document.querySelector('dialog[open]')) { mn.full = null; if (mnStage) mnDrawNotes(); } });
function mnDrawNotes() {
  const ns = mnNotes();
  mnStage.replaceChildren(...ns.map(mnNoteEl), ...(ns.length ? [] : [h('p', { class: 'mn-empty' }, 'Henüz not yok. “+ Not” ile bir pencere aç; müşterinin adını yaz, notlarını altına ekle. Pencereleri sürükleyip köşesinden büyütebilirsin.')]));
  mn.z = Math.max(mn.z, ns.length + 10); mnFit();
}

function mnHistDraw() {
  const list = mnHist();
  mnHistEl.replaceChildren(h('details', { class: 'mn-hist', ...(mn.undoOpen ? { open: 'open' } : {}), ontoggle: e => { mn.undoOpen = e.target.open; } },
    h('summary', null, `Değişiklikler (${list.length})`),
    list.length ? h('div', { class: 'mn-hist-list' }, list.slice(0, 10).map(e => h('div', { class: 'mn-hist-row' },
        h('div', { class: 'grow' }, h('div', null, e.label), h('small', { class: 'dim' }, `${e.who} · ${mnClock(e.at)}`)),
        button('Geri al', () => confirmBox(`"${e.label}" geri alınsın mı?`, 'Geri al', () => { mnUndo(e); mnDrawNotes(); mnHistDraw(); }), 'soft'))))
      : h('p', { class: 'dim' }, 'Yapay zekanın yaptığı ve senin sildiğin notlar burada durur; buradan geri alırsın.')));
}

// ---- assistant ----
const MN_RULES = `Sen "İş Takip" uygulamasındaki müşteri notları alanının asistanısın. 
Alanda müşteri başına not pencereleri var (baslik, metin) ve işler listesi (ad, durum, tarih). Müşteri takibini bu notlardan ve işlerden yaparsın.
Kurallar: Türkçe, kısa, net yaz. Övgü ve gereksiz giriş yok. Düz metin kullan, markdown ve tablo kullanma. Bilmediğini uydurma; notlarda olmayan bilgiyi varsayma, "notta yok" de.
Notlara yazma işi: yalnızca not_ekle ve not_guncelle araçlarıyla ve yalnızca kullanıcı isterse yap. Araç yalnızca öneri açar; kullanıcı onaylayınca uygulanır. Uygulandı deme, "onayına sundum" de. Silme aracın yok.
Yeni satır eklerken notun mevcut biçimini koru (ör. "konu – gg.aa" satırları). Güncel veri JSON olarak her mesajla gelir; ayrıntı için not_oku kullan.`;
function mnData() {
  const d = store.data, lists = new Map(d.lists.map(l => [l.id, l]));
  let clip = 3000, out;
  do {
    out = JSON.stringify({ simdi: localStamp(new Date()), notlar: mnNotes().map(n => ({ id: n.id, baslik: n.title, metin: aiClip(n.text, clip) })),
      isler: d.cards.slice(-150).map(c => ({ ad: aiClip(c.title, 100), durum: c.archived ? 'arşiv' : c.done ? 'bitti' : lists.get(c.listId)?.name || '', tarih: c.due ? c.due.slice(0, 10) : undefined, musteri: aiName('customers', c.customerId) || undefined })) });
    clip = Math.floor(clip / 2);
  } while (out.length > 60000 && clip > 100);
  return out;
}
function mnTools(entry) {
  const tool = (name, description, properties, required, work) => ({ name, description, inputSchema: { type: 'object', properties, required },
    execute(input, context) { if (context?.signal?.aborted) throw new Error('Durduruldu'); return work(input || {}); } });
  const propose = (label, detail, apply) => { entry.confirms.push({ label, detail, apply, state: 'wait' }); mnDrawMsgs(); return { durum: 'Kullanıcı onayı bekleniyor. Onaylarsa uygulanır; uygulandı deme.' }; };
  const find = id => { const n = mnById(id); if (!n) throw new Error('Not bulunamadı'); return n; };
  return [
    tool('not_oku', 'Bir notun tam metnini döndürür.', { id: aiStr('Not kimliği') }, ['id'], p => { const n = find(p.id); return { id: n.id, baslik: n.title, metin: n.text }; }),
    tool('not_ekle', 'Yeni bir not penceresi önerir. Kullanıcı onaylayınca açılır.', { baslik: aiStr('Başlık, genelde müşteri adı'), metin: aiStr('Notun metni') }, ['baslik'], p => {
      const title = aiClip(p.baslik, 80).trim(), text = aiClip(p.metin, MN_TEXT);
      if (!title) throw new Error('Başlık boş');
      return propose(`Yeni not: ${title}`, aiClip(text, 400), () => mnAdd(title, text, 'Yapay Zeka'));
    }),
    tool('not_guncelle', 'Var olan notu değiştirmeyi önerir. metinEkle mevcut metnin sonuna yeni satır olarak eklenir; metin verilirse tüm metin değişir. Yalnızca değişecek alanları gönder.', { id: aiStr('Not kimliği'), baslik: aiStr('Yeni başlık'), metinEkle: aiStr('Sona eklenecek metin'), metin: aiStr('Yeni tam metin') }, ['id'], p => {
      const n = find(p.id), id = n.id, patch = {}, said = [];
      if (p.baslik !== undefined && p.baslik !== n.title) { patch.title = aiClip(p.baslik, 80); said.push(`Başlık: ${patch.title}`); }
      if (p.metin !== undefined) { patch.text = aiClip(p.metin, MN_TEXT); said.push(`Yeni metin: ${aiClip(patch.text, 300)}`); }
      else if (p.metinEkle) { const add = String(p.metinEkle).trim(); patch.add = add; said.push(`Eklenecek: ${aiClip(add, 400)}`); }
      if (!said.length) return { degisiklik: 'yok' };
      return propose(`Not güncellensin: ${n.title || '(başlıksız)'}`, said.join('\n'), () => {
        const cur = find(id), next = { ...patch };
        if (next.add) { next.html = mnClean(mnHtmlOf(cur) + '<div>' + mnEsc(next.add) + '</div>'); next.text = [cur.text.trimEnd(), next.add].filter(Boolean).join('\n'); delete next.add; }
        mnEdit(cur, next, 'Yapay Zeka', `Not güncellendi: ${(next.title ?? cur.title) || '(başlıksız)'}`);
      });
    })
  ];
}
function mnDrawMsgs() {
  if (!mnMsgs) return;
  const keep = mnMsgs.scrollTop, atEnd = mnMsgs.scrollHeight - mnMsgs.scrollTop - mnMsgs.clientHeight < 40;
  const rows = mn.log.flatMap(e => [
    h('div', { class: 'mn-ask' }, e.ask),
    e.reply || e.running ? h('div', { class: 'mn-reply' + (e.running ? ' live' : ''), 'data-live': e.running ? '1' : null }, e.reply || 'Düşünüyor…') : null,
    ...e.confirms.map(q => h('div', { class: 'mn-confirm ' + q.state },
      h('strong', null, q.label), q.detail ? h('div', { class: 'mn-detail' }, q.detail) : null,
      q.state === 'wait' ? h('div', { class: 'row' }, button('Onayla', () => { try { q.apply(); q.state = 'done'; } catch (err) { q.state = 'error'; q.err = err.message; } mnDrawNotes(); mnHistDraw(); mnDrawMsgs(); }, 'primary'), button('Reddet', () => { q.state = 'no'; mnDrawMsgs(); }))
        : h('small', { class: 'dim' }, { done: 'Uygulandı. Geri almak için Değişiklikler bölümüne bak.', no: 'Reddedildi.', error: 'Uygulanamadı: ' + (q.err || '') }[q.state]))),
    e.error ? h('div', { class: 'mn-error', role: 'alert' }, e.error) : null
  ]).filter(Boolean);
  mnMsgs.replaceChildren(...(rows.length || mn.error ? rows : [h('p', { class: 'dim' }, 'Notlarını ve işlerini okuyabilirim. Örnek: “Örnek Müşteri için neler iletildi, bu hafta ne isteyelim?” ya da “Örnek Müşteri notuna yeni satır ekle: …”. Yazmadan önce onayını isterim.')]),
    ...(mn.error ? [h('div', { class: 'mn-error', role: 'alert' }, mn.error)] : []));
  mnMsgs.scrollTop = atEnd ? mnMsgs.scrollHeight : keep;
}
function mnStream(entry) {
  const i = mn.log.indexOf(entry), el = mnMsgs?.querySelectorAll('.mn-reply.live')[0];
  if (el && i === mn.log.length - 1) { el.textContent = entry.reply; mnMsgs.scrollTop = mnMsgs.scrollHeight; } else mnDrawMsgs();
}
async function mnSend() {
  const text = mn.input.value.trim().slice(0, 4000);
  if (!text || mn.ctl) return;
  if (aiOff || aiStatus !== 'ready' || !aiSample) { mn.error = aiOff ? 'Yapay zeka Ayarlar’dan pasif edilmiş.' : 'Yapay zeka şu an kullanılamıyor. Uygulamayı Claude üzerinden aç; Ayarlar → Yapay Zeka → Bağla.'; return mnDrawMsgs(); }
  mn.error = ''; mn.input.value = '';
  const entry = { ask: text, reply: '', confirms: [], error: '', running: true };
  const history = mn.log.slice(-6).flatMap(e => [{ role: 'user', content: e.ask }, { role: 'assistant', content: [e.reply, ...e.confirms.map(q => `${q.label} (${{ wait: 'onay bekliyor', done: 'uygulandı', no: 'reddedildi', error: 'uygulanamadı' }[q.state]})`)].filter(Boolean).join('\n').slice(0, 2500) || '-' }]);
  mn.log.push(entry); const ctl = mn.ctl = new AbortController(); mnDrawMsgs(); mnSendState();
  try {
    const res = await aiSample([{ role: 'user', content: MN_RULES }, ...history, { role: 'user', content: `Güncel veri (JSON):\n${mnData()}\n\nMesaj: ${text}` }],
      { tools: mnTools(entry), modelTier: aiMode, signal: ctl.signal, cache: false, onText: ({ text: t }) => { entry.reply = t; mnStream(entry); } });
    entry.reply = res.text.trim() + (res.truncated ? '\n(yanıt yarıda kesildi)' : '');
  } catch (e) {
    entry.reply = e.code === 'refused' ? '' : e.text || entry.reply;
    entry.error = e.code === 'cancelled' ? 'Durduruldu.' : `${AI_ERRORS[e.code] || 'Bağlantı sorunu oldu. Tekrar dene.'} (${aiWhy(e)})`;
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled'].includes(e.code)) aiStatus = 'off';
  } finally { entry.running = false; mn.ctl = null; if (mn.log.length > 30) mn.log.splice(0, mn.log.length - 30); mnDrawMsgs(); mnSendState(); }
}
function mnSendState() { const b = mnEl?.querySelector('.mn-send'); if (b) { b.textContent = mn.ctl ? 'Durdur' : 'Gönder'; b.classList.toggle('primary', !mn.ctl); } }

function mnBuild() {
  mnStage = h('div', { class: 'mn-stage' });
  mnCanvas = h('div', { class: 'mn-canvas' }, mnStage);
  mnCanvas.addEventListener('scroll', () => { mn.sx = mnCanvas.scrollLeft; mn.sy = mnCanvas.scrollTop; });
  mnMsgs = h('div', { class: 'mn-msgs', role: 'log', 'aria-live': 'polite' });
  mnMsgs.addEventListener('scroll', () => { mn.ax = mnMsgs.scrollTop; });
  mnHistEl = h('div', { class: 'mn-histbox' });
  mn.input = h('textarea', { class: 'mn-input', rows: '2', maxlength: '4000', placeholder: 'Yapay zekaya yaz… (Enter gönderir)', 'aria-label': 'Yapay zekaya mesaj',
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); mnSend(); } } });
  mnEl = h('section', { class: 'mn', 'aria-label': 'Müşteri notları' },
    h('div', { class: 'mn-main' },
      h('div', { class: 'mn-tools' }, h('strong', null, 'Müşteri notları'),
        button('+ Not', () => { try { const n = mnMake('', ''); if (mnNotes().length >= 60) return toast('En fazla 60 not açılabilir.'); mnNotes().push(n); store.touch(); mnDrawNotes(); mnStage.querySelector(`[data-mn="${n.id}"] .mn-title`)?.focus(); } catch (e) { toast(e.message); } }),
        h('small', { class: 'dim' }, 'Yazdıkça kaydolur, yedeğe dahildir.')),
      mnCanvas),
    h('aside', { class: 'mn-ai', 'aria-label': 'Yapay Zeka' },
      h('div', { class: 'mn-aihead' }, h('strong', null, 'Yapay Zeka'), h('small', { class: 'dim' }, 'Notları okur; yazmadan önce onay ister')),
      mnMsgs,
      h('div', { class: 'mn-form' }, mn.input, h('button', { type: 'button', class: 'mn-send primary', onclick: () => { if (mn.ctl) mn.ctl.abort(); else mnSend(); } }, 'Gönder')),
      mnHistEl));
}
// Called by the section view; the same element is reused so a render never loses the scroll position or the chat.
function mnView() {
  const id = mnBoardId();
  if (!id || boardId !== id) return null;
  if (!mnEl) mnBuild();
  mnDrawNotes(); mnHistDraw(); mnDrawMsgs(); mnSendState();
  queueMicrotask(() => { mnCanvas.scrollLeft = mn.sx; mnCanvas.scrollTop = mn.sy; });
  return mnEl;
}
