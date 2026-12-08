// Ajanlar: role-based assistants (art director, videographer, ...) that read the jobs and customer notes
// and suggest what to ask each business for. Kept apart from everything else on purpose:
//  - own data key `ajd` (agents, memory, feedback, suggestions) that nothing else reads,
//  - own panel (sidebar block + one Settings block).
// To remove it: drop agents.js from build.py and the two lines marked [agents] in ui.js. Nothing else depends on it.
const AG_OFF_KEY = 'istakip-ajd-off', AG_MEM_CAP = 2500, AG_SUG_CAP = 60, AG_FB_CAP = 40;
let agHidden = false;
try { agHidden = localStorage.getItem(AG_OFF_KEY) === '1'; } catch {}
const ag = { run: null, openId: null, scope: '', error: '', redraw: null };
const AG_ROLES = {
  art: ['Art Director', 'Yalnızca TASARIM konusunda düşün: görsel dil, marka tutarlılığı, post/story/kampanya görselleri, menü ve ambalaj gibi basılı işler, eskiyen ya da eksik tasarım ihtiyaçları, görsel kimlik. Video önerme. Kapsamlı, gerekçeli yorum yap.'],
  video: ['Videographer', 'Yalnızca VİDEO konusunda düşün: hangi işletme uzun süredir video göndermedi ya da hiç göndermedi, hangi tür video istenmeli (reels, tanıtım, işlem çekimi, referans), çekim fikri ve istenecek materyal. Statik görsel ya da reklam bütçesi önerme.'],
  dijital: ['Dijital Pazarlama Uzmanı', 'Yalnızca DİJİTAL PAZARLAMA açısından düşün: Meta ve Google reklam fırsatları, kampanya zamanlaması, hedef kitle, dönüşüm, e-posta/SMS, açılış sayfası. Tasarım ya da çekim detayına girme.'],
  sosyal: ['Sosyal Medya Uzmanı', 'Yalnızca SOSYAL MEDYA içeriği açısından düşün: paylaşım sıklığı, içerik takvimi boşlukları, format dengesi (post/story/reels), etkileşim ve hashtag. Reklam bütçesi ya da tasarım detayına girme.'],
  kreatif: ['Kreatif Director', 'Bütüne bak: işletme başına büyük fikir ya da kampanya konsepti öner, diğer ajanların son önerilerini (verilmişse) birleştir, çelişenleri ayıkla ve öncelik sırası ver.']
};
function agData() { const d = store.data; if (!d.ajd) d.ajd = { agents: [], sug: [] }; if (!Array.isArray(d.ajd.agents)) d.ajd.agents = []; if (!Array.isArray(d.ajd.sug)) d.ajd.sug = []; return d.ajd; }
const agNewId = () => Math.random().toString(16).slice(2, 14);
const agMemSize = a => a.mem.reduce((n, m) => n + m.t.length, 0);
const agById = id => agData().agents.find(a => a.id === id);
function agAdd(role, name, prompt) {
  const d = agData(); if (d.agents.length >= 10) throw new Error('En fazla 10 ajan eklenebilir.');
  const a = { id: agNewId(), role, name: String(name).slice(0, 40), prompt: String(prompt || '').slice(0, 1200), mem: [], fb: [], at: new Date().toISOString() };
  d.agents.push(a); store.touch(); return a;
}
function agPreset() { const have = new Set(agData().agents.map(a => a.role)); Object.entries(AG_ROLES).forEach(([k, [n]]) => { if (!have.has(k)) agAdd(k, n); }); }
const agBrief = a => AG_ROLES[a.role]?.[1] || a.prompt || 'Verilen veriye kendi uzmanlık alanından bak.';
function agBusinesses() {
  const names = new Set();
  (store.data.mnNotes || []).forEach(n => n.title.trim() && names.add(n.title.trim()));
  store.data.customers.forEach(c => names.add(c.name));
  return [...names].sort((a, b) => a.localeCompare(b, 'tr'));
}
function agContext(a, scope) {
  const d = store.data, lists = new Map(d.lists.map(l => [l.id, l.name])), keep = s => !scope || String(s).toLocaleLowerCase('tr').includes(scope.toLocaleLowerCase('tr'));
  const open = d.cards.filter(c => !c.done && !c.archived && keep(c.title + ' ' + c.desc)).slice(-80).map(c => ({ ad: aiClip(c.title, 100), durum: lists.get(c.listId), tarih: c.due ? c.due.slice(0, 10) : undefined, not: aiClip(c.desc, 140) || undefined }));
  const done = d.cards.filter(c => c.done && keep(c.title + ' ' + c.desc)).sort((x, y) => String(y.doneAt).localeCompare(String(x.doneAt))).slice(0, 40).map(c => ({ ad: aiClip(c.title, 100), bitis: c.doneAt ? c.doneAt.slice(0, 10) : undefined }));
  const notes = (d.mnNotes || []).filter(n => keep(n.title + ' ' + n.text)).map(n => ({ isletme: n.title, metin: aiClip(n.text, 1500) }));
  const customers = d.customers.filter(c => keep(c.name)).map(c => ({ ad: c.name, kayitlar: (d.journals.find(j => j.id === c.id)?.items || []).slice(-10).map(i => `${i.date} ${i.kind}: ${aiClip(i.text, 120)}`) }));
  const others = a.role === 'kreatif' ? agData().sug.filter(s => s.agent !== a.id && s.state === 'new').slice(-12).map(s => `${s.agentName}: ${s.biz} – ${s.title}`) : undefined;
  return JSON.stringify({ simdi: localStamp(new Date()), kapsam: scope || 'tüm işletmeler', acikIsler: open, bitenIsler: done, musteriNotlari: notes, musteriler: customers, digerAjanOnerileri: others,
    hafiza: a.mem.map(m => m.t), sonGeriBildirim: a.fb.slice(-12).map(f => ({ oneri: f.t, isletme: f.biz, sonuc: f.ok ? 'işe yaradı' : 'yaramadı' })) });
}
function agPrompt(a, scope) {
  return `Sen "${a.name}" rolündeki uzman ajansın. Kullanıcı kendi işlerini ve müşterilerini bu uygulamada takip ediyor.
ROLÜN: ${agBrief(a)}
Kurallar: Türkçe, kısa, net yaz. Övgü ve gereksiz giriş yok. Yalnızca rolünün alanında öner. Her öneri verideki somut bir şeye dayansın (hangi işletme, hangi kart, not ya da tarih); veri yoksa "veri yok" de, uydurma. HAFIZA ve SON GERİ BİLDİRİM'e uy: yaramayan türü tekrar etme, işe yarayana yönel. Ne istenmesi/yapılması gerektiğini somut yaz.
Önerileri oneri_ver aracıyla ver (en fazla 6, en önemlisi önce). Kalıcı ve işe yarar bir şey öğrendiysen hafiza_oner ile bir satır öner (kullanıcı onaylarsa kaydolur). En sonda 1-2 cümlelik düz metin özet yaz.
Kapsam: ${scope || 'tüm işletmeler'}.
Güncel veri (JSON):\n${agContext(a, scope)}`;
}
function agTools(a, got, askUser) {
  const tool = (name, description, properties, required, work) => ({ name, description, inputSchema: { type: 'object', properties, required },
    execute(input, context) { if (context?.signal?.aborted) throw new Error('Durduruldu'); return work(input || {}); } });
  return [
    tool('oneri_ver', 'Kullanıcıya bir öneri kartı gösterir. Veriye dayanmalı.', { isletme: aiStr('İşletme/marka adı'), baslik: aiStr('Kısa, eylem odaklı öneri'), neden: aiStr('Veriden dayanak: hangi kart/not/tarih'), }, ['isletme', 'baslik', 'neden'], p => {
      if (got.length >= 6) throw new Error('En fazla 6 öneri');
      const s = { id: agNewId(), agent: a.id, agentName: a.name, biz: aiClip(p.isletme, 60), title: aiClip(p.baslik, 160), why: aiClip(p.neden, 400), state: 'new', at: new Date().toISOString() };
      if (!s.title.trim()) throw new Error('Başlık boş'); got.push(s); return { durum: 'Öneri eklendi' };
    }),
    tool('hafiza_oner', 'Hafızaya kalıcı bir satır önerir. Kullanıcı onaylarsa kaydolur.', { metin: aiStr('Kısa bilgi, en çok 200 karakter') }, ['metin'], p => {
      const t = aiClip(p.metin, 200).trim(); if (!t) throw new Error('Boş');
      askUser(`Hafızaya eklensin: ${t}`, () => { if (agMemSize(a) + t.length > AG_MEM_CAP) throw new Error('Hafıza doldu, eski satırları sil.'); a.mem.push({ id: agNewId(), t, at: new Date().toISOString() }); store.touch(); });
      return { durum: 'Kullanıcı onayı bekleniyor' };
    })
  ];
}
async function agRun(a, scope) {
  if (ag.run) return;
  if (aiOff || aiStatus !== 'ready' || !aiSample) { ag.error = aiOff ? 'Yapay zeka Ayarlar’dan pasif edilmiş.' : 'Yapay zeka şu an kullanılamıyor. Uygulamayı Claude üzerinden aç.'; return ag.redraw?.(); }
  const got = [], confirms = [], ctl = new AbortController(); ag.error = ''; ag.run = { id: a.id, ctl, summary: '', confirms };
  ag.redraw?.();
  try {
    const res = await aiSample([{ role: 'user', content: agPrompt(a, scope) }], { tools: agTools(a, got, (label, run) => confirms.push({ label, run, state: 'wait' })), modelTier: aiMode, signal: ctl.signal, cache: false });
    ag.run.summary = String(res.text || '').trim();
  } catch (e) {
    ag.error = e.code === 'cancelled' ? 'Durduruldu.' : `${AI_ERRORS[e.code] || 'Bağlantı sorunu oldu. Tekrar dene.'} (${aiWhy(e)})`;
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled'].includes(e.code)) aiStatus = 'off';
  }
  const d = agData(); d.sug.push(...got);
  while (d.sug.length > AG_SUG_CAP) { const i = d.sug.findIndex(s => s.state === 'new' || s.state === 'drop'); d.sug.splice(i < 0 ? 0 : i, 1); }
  const sum = ag.run?.summary; ag.last = { id: a.id, summary: sum, confirms, n: got.length };
  ag.run = null; store.touch(); ag.redraw?.();
}
function agFeedback(s, ok) {
  const a = agById(s.agent); if (a) { a.fb.push({ t: s.title.slice(0, 120), biz: s.biz, ok, at: new Date().toISOString() }); if (a.fb.length > AG_FB_CAP) a.fb.splice(0, a.fb.length - AG_FB_CAP); }
  s.state = ok ? 'good' : 'bad'; store.touch();
}
async function agToCard(s) {
  const board = store.data.boards[0], list = store.data.lists.filter(l => l.boardId === board.id && !l.done).sort((x, y) => x.order - y.order)[0];
  if (!list) throw new Error('Kart açılacak alan yok');
  if (await act('card.create', { title: `${s.biz}: ${s.title}`.slice(0, 200), desc: `${s.agentName} önerisi.\n${s.why}`, listId: list.id }) === false) return;
  s.state = 'card'; store.touch();
}

// ---- panel ----
function agDialog(id) {
  ag.openId = id; ag.scope = ''; ag.error = ''; ag.last = null;
  const d = modal(close => {
    const body = h('div', { class: 'ag-body' });
    const draw = () => {
      const a = agById(id); if (!a) return close();
      const running = ag.run?.id === id, mine = agData().sug.filter(s => s.agent === id).slice().reverse();
      const biz = agBusinesses(), scope = h('select', { 'aria-label': 'Kapsam', onchange: e => { ag.scope = e.target.value; } }, h('option', { value: '' }, 'Tüm işletmeler'), biz.map(b => h('option', { value: b }, b)));
      scope.value = ag.scope;
      const memInput = h('input', { type: 'text', maxlength: '200', placeholder: 'Hafızaya kendin de ekleyebilirsin', 'aria-label': 'Hafızaya satır ekle', onkeydown: e => { if (e.key === 'Enter') addMem(); } });
      const addMem = () => { const t = memInput.value.trim(); if (!t) return; if (agMemSize(a) + t.length > AG_MEM_CAP) return toast('Hafıza doldu, eski satırları sil.'); a.mem.push({ id: agNewId(), t, at: new Date().toISOString() }); store.touch(); draw(); };
      const conf = (ag.run?.id === id ? ag.run.confirms : ag.last?.id === id ? ag.last.confirms : []) || [];
      body.replaceChildren(...[
        h('div', { class: 'row spread' }, h('h2', null, a.name), h('small', { class: 'dim' }, `Hafıza ${agMemSize(a)}/${AG_MEM_CAP}`)),
        h('p', { class: 'dim' }, agBrief(a)),
        h('div', { class: 'row' }, scope, running ? button('Durdur', () => ag.run.ctl.abort()) : button('Öner', () => agRun(a, ag.scope), 'primary')),
        running ? h('p', { role: 'status' }, 'Düşünüyor…') : null,
        ag.error ? h('p', { class: 'ag-error', role: 'alert' }, ag.error) : null,
        ag.last?.id === id && ag.last.summary ? h('p', { class: 'ag-sum' }, ag.last.summary) : null,
        conf.map(q => h('div', { class: 'ag-conf ' + q.state }, h('div', null, q.label),
          q.state === 'wait' ? h('div', { class: 'row' }, button('Onayla', () => { try { q.run(); q.state = 'done'; } catch (e) { q.state = 'error'; q.err = e.message; } draw(); }, 'primary'), button('Reddet', () => { q.state = 'no'; draw(); }))
            : h('small', { class: 'dim' }, { done: 'Kaydedildi.', no: 'Reddedildi.', error: 'Kaydedilemedi: ' + (q.err || '') }[q.state]))),
        h('h3', null, 'Öneriler'),
        mine.length ? mine.slice(0, 12).map(s => h('div', { class: 'ag-sug ' + s.state },
          h('div', null, h('strong', null, s.biz), ' · ', s.title), h('div', { class: 'dim' }, s.why),
          s.state === 'new' ? h('div', { class: 'row' }, button('Karta çevir', async () => { try { await agToCard(s); } catch (e) { toast(e.message); } draw(); }, 'primary'), button('İşe yaradı', () => { agFeedback(s, true); draw(); }), button('Yaramadı', () => { agFeedback(s, false); draw(); }), button('Yok say', () => { s.state = 'drop'; store.touch(); draw(); }, 'link'))
            : h('small', { class: 'dim' }, { card: 'Karta çevrildi.', good: 'İşe yaradı olarak işaretlendi.', bad: 'Yaramadı olarak işaretlendi.', drop: 'Yok sayıldı.' }[s.state]),
          s.state === 'card' ? h('div', { class: 'row' }, button('İşe yaradı', () => { agFeedback(s, true); draw(); }), button('Yaramadı', () => { agFeedback(s, false); draw(); })) : null))
          : h('p', { class: 'dim' }, 'Henüz öneri yok. "Öner"e basınca veriye bakıp işletme bazlı öneri çıkarır.'),
        h('h3', null, 'Hafıza'),
        a.mem.length ? a.mem.map(m => h('div', { class: 'row spread ag-mem' }, h('span', null, m.t), button('Sil', () => { a.mem = a.mem.filter(x => x !== m); store.touch(); draw(); }, 'link danger-text'))) : h('p', { class: 'dim' }, 'Hafıza boş. Ajan öğrendiği kalıcı şeyleri önerir, sen onaylarsın.'),
        h('div', { class: 'row' }, memInput, button('Ekle', addMem)),
        h('div', { class: 'row end' }, a.mem.length ? button('Hafızayı temizle', () => confirmBox(`${a.name} hafızası ve geri bildirimleri silinsin mi?`, 'Temizle', () => { a.mem = []; a.fb = []; store.touch(); draw(); })) : null,
          button('Ajanı sil', () => confirmBox(`${a.name} silinsin mi? Hafızası ve önerileri de gider.`, 'Sil', () => { const dd = agData(); dd.agents = dd.agents.filter(x => x !== a); dd.sug = dd.sug.filter(s => s.agent !== a.id); store.touch(); close(); }), 'link danger-text'), button('Kapat', close))].flat(3).filter(k => k !== null && k !== undefined && k !== false));
    };
    ag.redraw = () => { if (document.body.contains(body)) draw(); };
    draw(); return body;
  }, () => { ag.redraw = null; ag.openId = null; });
  d.className = 'wide ag-dialog';
}
function agAddDialog() {
  modal(close => {
    const name = h('input', { type: 'text', maxlength: '40', placeholder: 'Ajan adı (ör. E-ticaret Uzmanı)', 'aria-label': 'Ajan adı' });
    const prompt = h('textarea', { rows: '4', maxlength: '1200', placeholder: 'Bu ajan neye bakacak? Yalnızca kendi alanında düşünsün diye yaz.', 'aria-label': 'Ajanın görevi' });
    const have = new Set(agData().agents.map(a => a.role));
    return h('div', { class: 'ag-add' }, h('h2', null, 'Ajan ekle'),
      h('p', { class: 'dim' }, 'Hazır roller:'),
      h('div', { class: 'row' }, Object.entries(AG_ROLES).map(([k, [n]]) => have.has(k) ? null : button(n, () => { try { agAdd(k, n); close(); } catch (e) { toast(e.message); } }))),
      h('p', { class: 'dim' }, 'Ya da kendin tanımla:'), name, prompt,
      h('div', { class: 'row end' }, button('Vazgeç', close), button('Ekle', () => { if (!name.value.trim() || !prompt.value.trim()) return toast('Ad ve görev yaz.'); try { agAdd('ozel', name.value.trim(), prompt.value.trim()); close(); } catch (e) { toast(e.message); } }, 'primary')));
  }).className = 'small';
}
function agSide() {
  if (agHidden) return null;
  const d = store.data.ajd, list = d?.agents || [];
  return h('section', { class: 'ag-side' },
    h('h2', null, 'Ajanlar', h('button', { type: 'button', class: 'icon', title: 'Ajan ekle', 'aria-label': 'Ajan ekle', onclick: agAddDialog }, '+')),
    list.length ? list.map(a => h('button', { type: 'button', class: 'link name ag-name', onclick: () => agDialog(a.id) }, a.name, h('span', { class: 'dim' }, (d.sug.filter(s => s.agent === a.id && s.state === 'new').length || '') + '')))
      : h('p', { class: 'dim' }, 'Henüz yok.'),
    list.length ? null : button('Hazır ekibi ekle', () => { agPreset(); render(); }, 'link'));
}
function agSettings() {
  const d = store.data.ajd, n = d?.agents?.length || 0, size = d ? JSON.stringify(d).length : 0;
  const backup = async () => { try { await downloads.save({ filename: `istakip-ajanlar-yedek-${new Date().toISOString().slice(0, 10)}.json`, data: JSON.stringify(d || {}, null, 2) }); toast('Ajan yedeği indirildi'); } catch { toast('Yedek indirilemedi'); } };
  return h('section', { class: 'panel' }, h('h2', null, 'Ajanlar'),
    h('p', { class: 'dim' }, `${n} ajan · ${Math.round(size / 1024)} KB. Ajan verisi (hafıza, geri bildirim, öneriler) diğer işlerden ayrı tutulur.`),
    h('div', { class: 'row' },
      button(agHidden ? 'Ajan panelini göster' : 'Ajan panelini gizle', () => { agHidden = !agHidden; try { localStorage.setItem(AG_OFF_KEY, agHidden ? '1' : ''); } catch {} render(); }),
      button('Ajan yedeğini indir', backup),
      button('Hafıza ve önerileri temizle', () => confirmBox('Tüm ajanların hafızası, geri bildirimi ve önerileri silinsin mi? Ajanlar kalır.', 'Temizle', () => { agData().agents.forEach(a => { a.mem = []; a.fb = []; }); agData().sug = []; store.touch(); })),
      button('Ajan sistemini sil', () => { const dlg = modal(close => h('div', { class: 'confirm' }, h('p', null, 'Tüm ajanlar, hafıza, geri bildirim ve öneriler silinsin mi? İşler, kartlar ve notlar etkilenmez. Önce yedeği indirmeni öneririm.'),
        h('div', { class: 'row end' }, button('Vazgeç', close), button('Yedeği indir', backup), button('Sil', () => { store.data.ajd = null; store.touch(); agHidden = true; try { localStorage.setItem(AG_OFF_KEY, '1'); } catch {} close(); }, 'danger')))); dlg.className = 'small'; }, 'link danger-text')));
}
