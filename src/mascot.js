// Puf: a small original cloud mascot that wanders along the bottom of the page. Tap it and it says something.
// Self-contained; drop this file from build.py and the pufSync() call in ui.js to remove it.
const PUF_KEY = 'istakip-puf-off';
let pufOff = false;
try { pufOff = localStorage.getItem(PUF_KEY) === '1'; } catch {}
const puf = { el: null, bubble: null, x: 24, y: 0, dir: 1, move: 0, hide: 0, drop: 0, last: -1, calm: false, drag: null, moved: false };
const PUF_SVG = `<svg viewBox="0 0 88 78" width="66" height="58" aria-hidden="true" focusable="false">
<defs><linearGradient id="pufg" gradientUnits="userSpaceOnUse" x1="0" y1="12" x2="0" y2="66"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cdd4ff"/></linearGradient>
<g id="pufshape"><circle cx="24" cy="49" r="15"/><circle cx="35" cy="33" r="14"/><circle cx="54" cy="30" r="17"/><circle cx="65" cy="48" r="15"/><rect x="24" y="36" width="42" height="28" rx="12"/></g></defs>
<ellipse class="p-shadow" cx="44" cy="73" rx="22" ry="3.2"/>
<g class="p-body">
<ellipse class="p-foot" cx="34" cy="65.500" rx="6" ry="3.600"/><ellipse class="p-foot" cx="54" cy="65.500" rx="6" ry="3.600"/>
<use href="#pufshape" class="p-puff-s"/><use href="#pufshape" class="p-puff-f"/>
<path class="p-curl" d="M44 14c-1-4 2-6.500 5-5.500 2.800 1 2.600 4.500-.2 5"/>
<ellipse class="p-arm l" cx="9" cy="54" rx="4.800" ry="3.400" transform="rotate(-30 9 54)"/><ellipse class="p-arm r" cx="80" cy="53" rx="4.800" ry="3.400" transform="rotate(30 80 53)"/>
<g class="p-eyes"><ellipse cx="33" cy="45" rx="4.400" ry="5.600"/><ellipse cx="55" cy="45" rx="4.400" ry="5.600"/><circle class="gl" cx="34.600" cy="42.800" r="1.600"/><circle class="gl" cx="56.600" cy="42.800" r="1.600"/></g>
<ellipse class="p-cheek" cx="25" cy="53" rx="4.200" ry="2.600"/><ellipse class="p-cheek" cx="63" cy="53" rx="4.200" ry="2.600"/>
<path class="p-mouth" d="M40.500 52.500q3.500 3.800 7 0"/>
</g></svg>`;
const PUF_COMMON = [
  'Pof! Ben Puf.', 'Bir işi bitirip Bitti’ye taşımak ister misin?', 'Bir kart bitince hemen taşımak, kontrolün yığılmasını önler.',
  'Su içtin mi?', 'Yedek almak güzeldir: Ayarlar’dan indirebilirsin.', 'Fikir lazımsa sağ alttaki sohbeti aç, birlikte bakarız.',
  'Hmm, bugün hangi işi öne alsak?', 'Ben bulut olabilirim ama listeni takip ediyorum.', 'Brief ne kadar net, revize o kadar az.'
];
function pufLines() {
  const now = new Date(), hour = now.getHours(), out = [...PUF_COMMON];
  out.push(hour < 11 ? 'Günaydın!' : hour < 18 ? 'İyi çalışmalar!' : 'Akşam oldu, yarına bir iş bırakma.');
  if (now.getDay() === 5) out.push('Cuma! Haftalık görünümde haftanın teslim sayısına bakabilirsin.');
  if (now.getDay() === 1) out.push('Pazartesi yığılması olmasın; iş bitince taşı.');
  const late = (S?.cards || []).filter(c => !c.done && !c.archived && c.due && new Date(c.due) <= now).length;
  if (late) out.push(`Tarihi geçen ${late} iş var. Bugün sayfasında hepsi bir arada.`, `Bekleyen ${late} geç iş var, birini seçip bitirelim mi?`);
  if (page === 'isgelistirme') out.push('Müşteri seçip sohbette fikir isteyebilirsin.');
  if (page === 'yapayzeka') out.push('Komut yazman yeter, kartı ben değil asistan açar.');
  return out;
}
function pufSay(withTalk = true) {
  const b = puf.bubble; if (!b) return;
  const lines = pufLines(); let i; do { i = Math.floor(Math.random() * lines.length); } while (lines.length > 1 && i === puf.last); puf.last = i;
  b.replaceChildren(h('span', null, lines[i]), withTalk && aiStatus !== 'off' ? h('button', { type: 'button', class: 'link', onclick: e => { e.stopPropagation(); pufShut(); devOpen(); } }, 'Konuşalım') : null);
  b.hidden = false; b.classList.remove('below'); b.style.setProperty('--sx', '0px');
  const r = b.getBoundingClientRect(), pad = 8;
  if (r.top < pad) b.classList.add('below');
  if (r.left < pad) b.style.setProperty('--sx', (pad - r.left) + 'px'); else if (r.right > innerWidth - pad) b.style.setProperty('--sx', (innerWidth - pad - r.right) + 'px');
  puf.el.classList.add('hop'); setTimeout(() => puf.el?.classList.remove('hop'), 600);
  clearTimeout(puf.hide); puf.hide = setTimeout(pufShut, 6500);
}
// ---- Assistant mode: Puf reminds now and then; first tap asks whether to list today's jobs. Remove this block and the hooks marked [assist] to drop it.
const PUF_ASSIST_KEY = 'istakip-puf-assist';
let pufAssist = false;
try { pufAssist = localStorage.getItem(PUF_ASSIST_KEY) === '1'; } catch {}
const pufA = { asked: false, remindTimer: 0, last: 0, panel: null };
function pufTodayItems() {
  const end = new Date(); end.setHours(23, 59, 59, 999); const start = new Date(); start.setHours(0, 0, 0, 0);
  const open = (S?.cards || []).filter(c => !c.done && !c.archived && c.due && new Date(c.due) <= end);
  const late = open.filter(c => new Date(c.due) < start).sort((a, b) => a.due.localeCompare(b.due)), today = open.filter(c => new Date(c.due) >= start).sort((a, b) => a.due.localeCompare(b.due));
  return { late, today, all: [...late, ...today] };
}
function pufShow(nodes, ms) {
  const b = puf.bubble; if (!b) return;
  b.replaceChildren(...nodes); b.hidden = false; b.classList.remove('below'); b.style.setProperty('--sx', '0px');
  const r = b.getBoundingClientRect(), pad = 8;
  if (r.top < pad) b.classList.add('below');
  if (r.left < pad) b.style.setProperty('--sx', (pad - r.left) + 'px'); else if (r.right > innerWidth - pad) b.style.setProperty('--sx', (innerWidth - pad - r.right) + 'px');
  puf.el.classList.add('hop'); setTimeout(() => puf.el?.classList.remove('hop'), 600);
  clearTimeout(puf.hide); puf.hide = setTimeout(pufShut, ms);
}
function pufPanelClose() { pufA.panel?.remove(); pufA.panel = null; }
function pufPanelOpen() {
  pufShut(); pufPanelClose();
  const { late, today, all } = pufTodayItems(), shown = all.slice(0, 8);
  const when = c => { const d = new Date(c.due); return late.includes(c) ? `Gecikti: ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}` : c.due.length > 10 ? c.due.slice(11, 16) : 'Bugün'; };
  const box = c => h('button', { type: 'button', class: 'puf-box' + (late.includes(c) ? ' late' : ''), onclick: () => { pufPanelClose(); openCard(c.id); } }, h('span', { class: 'when' }, when(c)), h('span', { class: 'what' }, c.title));
  const r = puf.el.getBoundingClientRect();
  const p = h('div', { class: 'puf-panel', role: 'dialog', 'aria-label': 'Bugünün işleri', style: `left:${Math.max(8, Math.min(innerWidth - 320, r.left - 120))}px;bottom:${Math.max(8, innerHeight - r.top + 8)}px` },
    h('div', { class: 'puf-panel-head' }, h('strong', null, all.length ? `Bugün: ${today.length} iş, ${late.length} gecikmiş` : 'Bugün için işin yok'),
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Kapat', onclick: pufPanelClose }, '×')),
    all.length ? shown.map(box) : h('p', { class: 'dim' }, 'Tarihi bugün olan ya da geçen açık iş görünmüyor.'),
    all.length > shown.length ? button(`+${all.length - shown.length} iş daha, Bugün sayfasında`, () => { pufPanelClose(); page = 'bugun'; render(); }, 'link') : null);
  document.body.append(p); pufA.panel = p;
}
function pufAskToday() {
  pufA.asked = true;
  pufShow([h('span', null, 'Bugün neler var, hatırlatayım mı?'),
    h('span', { class: 'puf-ask' }, button('Evet', e => { e.stopPropagation(); pufPanelOpen(); }, 'primary'), button('Hayır', e => { e.stopPropagation(); pufShut(); }))], 15000);
}
function pufRemind() {
  if (!pufAssist || pufOff || document.hidden || puf.drag || !S || (puf.bubble && !puf.bubble.hidden) || pufA.panel) return;
  const { late, today } = pufTodayItems(); if (!late.length && !today.length) return;
  pufA.last = Date.now();
  const parts = [today.length ? `bugün ${today.length} iş` : '', late.length ? `${late.length} gecikmiş iş` : ''].filter(Boolean).join(', ');
  pufShow([h('span', null, `Hatırlatma: ${parts} var.`), h('span', { class: 'puf-ask' }, button('Göster', e => { e.stopPropagation(); pufPanelOpen(); }, 'primary'), button('Sonra', e => { e.stopPropagation(); pufShut(); }))], 15000);
}
function pufAssistSync() {
  clearInterval(pufA.remindTimer); pufA.remindTimer = 0;
  if (!pufAssist) { pufPanelClose(); return; }
  pufA.remindTimer = setInterval(() => { if (Date.now() - pufA.last > 45 * 60000) pufRemind(); }, 60000);
  if (!pufA.last) setTimeout(pufRemind, 12000);
}
function pufAssistToggle() {
  pufAssist = !pufAssist; try { localStorage.setItem(PUF_ASSIST_KEY, pufAssist ? '1' : ''); } catch {}
  if (pufAssist && pufOff) { pufOff = false; try { localStorage.setItem(PUF_KEY, ''); } catch {} }
  pufA.asked = false; pufA.last = 0; pufSync(); pufAssistSync(); render();
}
function pufShut() { clearTimeout(puf.hide); if (puf.bubble) puf.bubble.hidden = true; }
function pufPlace(x, y, secs, ease) {
  const e = puf.el; e.style.transitionDuration = secs + 's'; e.style.transitionTimingFunction = ease || '';
  e.style.transform = `translate(${x}px,${-y}px)`; puf.x = x; puf.y = y;
}
// Pick Puf up and move it anywhere; let go in the air and it drifts down slowly, like a cloud.
function pufDown(e) {
  if (e.button > 0) return;
  const r = puf.el.getBoundingClientRect();
  puf.drag = { px: e.clientX, py: e.clientY, x0: r.left, y0: Math.max(0, innerHeight - 6 - r.bottom), on: false };
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
}
function pufDrag(e) {
  const d = puf.drag; if (!d) return;
  const dx = e.clientX - d.px, dy = e.clientY - d.py;
  if (!d.on) {
    if (Math.hypot(dx, dy) < 6) return;
    d.on = true; pufShut(); clearTimeout(puf.drop); puf.el.classList.remove('walk', 'drift', 'hop'); puf.el.classList.add('held');
  }
  pufPlace(Math.min(innerWidth - 66, Math.max(0, d.x0 + dx)), Math.min(innerHeight - 90, Math.max(0, d.y0 - dy)), 0);
}
function pufDrop() {
  const d = puf.drag; puf.drag = null;
  if (!d?.on) return;
  puf.moved = true; setTimeout(() => { puf.moved = false; }, 60);
  const e = puf.el; e.classList.remove('held');
  if (puf.y > 1) {
    const secs = Math.min(12, 2 + puf.y / 45);
    e.classList.add('drift'); pufPlace(puf.x, 0, secs, 'cubic-bezier(.3,.05,.55,1)');
    puf.drop = setTimeout(() => { e.classList.remove('drift'); e.classList.add('hop'); e.style.transitionTimingFunction = ''; setTimeout(() => e.classList.remove('hop'), 600); }, secs * 1000);
  }
}
function pufWalk() {
  clearTimeout(puf.move);
  const e = puf.el; if (!e || pufOff) return;
  const idle = document.hidden || (puf.bubble && !puf.bubble.hidden) || puf.calm || puf.drag || puf.y > 1;
  if (!idle) {
    const max = Math.max(60, innerWidth - 180), nx = 16 + Math.random() * (max - 16), dist = Math.abs(nx - puf.x), secs = Math.min(9, Math.max(2.5, dist / 55));
    puf.dir = nx >= puf.x ? 1 : -1; e.querySelector('.p-flip').style.transform = `scaleX(${puf.dir})`;
    pufPlace(nx, 0, secs); e.classList.add('walk');
    setTimeout(() => e.classList.remove('walk'), secs * 1000);
  }
  puf.move = setTimeout(pufWalk, 7000 + Math.random() * 9000);
}
function pufSync() {
  if (!puf.el) {
    puf.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    puf.bubble = h('div', { class: 'puf-bubble', role: 'status', hidden: 'hidden' });
    const btn = h('button', { type: 'button', class: 'puf-btn', title: 'Puf', 'aria-label': 'Puf maskotu. Dokun, bir şey söylesin.', onclick: () => { if (puf.moved) return; if (pufAssist && !pufA.asked) return pufAskToday(); pufSay(); }, onpointerdown: pufDown, onpointermove: pufDrag, onpointerup: pufDrop, onpointercancel: pufDrop }, h('span', { class: 'p-flip' }));
    btn.firstChild.innerHTML = PUF_SVG;
    puf.el = h('div', { class: 'puf', style: `transform:translate(${puf.x}px,0px)` }, puf.bubble, btn);
    document.body.append(puf.el);
    addEventListener('resize', () => { const x = Math.min(puf.x, Math.max(0, innerWidth - 66)), y = Math.min(puf.y, Math.max(0, innerHeight - 90)); if (x !== puf.x || y !== puf.y) pufPlace(x, y, .4); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { pufShut(); pufPanelClose(); } });
    puf.move = setTimeout(pufWalk, 4000);
    pufAssistSync();
  }
  puf.el.hidden = pufOff;
  if (pufOff) pufShut();
}
function pufToggle() { pufOff = !pufOff; try { localStorage.setItem(PUF_KEY, pufOff ? '1' : ''); } catch {} pufSync(); render(); }
