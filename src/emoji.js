/* Emoji button: appears inside whichever text field is being typed in. */
const EMOJIS = ('✅ ❌ ⚠️ ❗ ❓ ⏳ 🔥 ⭐ 📌 📎 🔴 🟠 🟡 🟢 🔵 🟣 ' +
  '📅 ⏰ 🔔 📞 📧 💬 📝 📄 📁 📊 📈 📉 🎯 🚀 💡 🔧 ' +
  '📷 🎥 🎬 🎨 🖼️ ✂️ 📱 💻 🌐 🛒 💰 💳 🎁 🏷️ 📣 🔗 ' +
  '😀 😊 😂 😍 🤔 😎 😅 😢 😡 🙏 👍 👎 👏 💪 👀 🤝 🎉 ❤️ 👉 ✨').split(' ');
const emoji = { field: null, btn: null, panel: null };
const takesEmoji = el => !!el?.matches?.('textarea:not([readonly]), input:not([type]):not([readonly]), input[type=text]:not([readonly])');
// Fixed position, corrected once in case a dialog shifts the coordinates.
function emojiPlace(el, left, top) {
  el.style.left = left + 'px'; el.style.top = top + 'px';
  const r = el.getBoundingClientRect(), dx = r.left - left, dy = r.top - top;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) { el.style.left = left - dx + 'px'; el.style.top = top - dy + 'px'; }
}
function emojiFit() {
  const f = emoji.field; if (!f) return;
  if (!f.isConnected) return emojiHide();
  const r = f.getBoundingClientRect(), size = 30, tall = f.tagName === 'TEXTAREA';
  emoji.btn.style.visibility = r.bottom < 0 || r.top > innerHeight ? 'hidden' : '';
  emojiPlace(emoji.btn, r.right - size - 5, tall ? r.bottom - size - 5 : r.top + (r.height - size) / 2);
  if (!emoji.panel) return;
  const p = emoji.panel.getBoundingClientRect();
  const below = r.bottom + 6, top = below + p.height <= innerHeight - 8 ? below : Math.max(8, r.top - p.height - 6);
  emojiPlace(emoji.panel, Math.max(8, Math.min(innerWidth - p.width - 8, r.right - p.width)), top);
}
function emojiClose() { emoji.panel?.remove(); emoji.panel = null; emoji.btn?.setAttribute('aria-expanded', 'false'); }
function emojiHide() { emojiClose(); emoji.btn?.remove(); emoji.field?.classList.remove('has-emoji'); emoji.btn = emoji.field = null; }
function emojiInsert(mark) {
  const f = emoji.field; if (!f?.isConnected) return emojiHide();
  f.focus();
  const before = f.value;
  document.execCommand('insertText', false, mark);
  if (f.value === before) { f.setRangeText(mark, f.selectionStart, f.selectionEnd, 'end'); f.dispatchEvent(new Event('input', { bubbles: true })); f.addEventListener('blur', () => f.dispatchEvent(new Event('change', { bubbles: true })), { once: true }); }
  emojiClose();
}
function emojiOpen() {
  if (emoji.panel) return emojiClose();
  emoji.panel = h('div', { class: 'emoji-panel', role: 'group', 'aria-label': 'Emojiler', onmousedown: e => e.preventDefault() },
    EMOJIS.map(m => h('button', { type: 'button', onclick: () => emojiInsert(m) }, m)));
  emoji.btn.after(emoji.panel); emoji.btn.setAttribute('aria-expanded', 'true'); emojiFit();
}
function emojiShow(field) {
  if (emoji.field === field && emoji.btn?.isConnected) return emojiFit();
  emojiHide();
  emoji.field = field; field.classList.add('has-emoji');
  emoji.btn = h('button', { type: 'button', class: 'emoji-btn', title: 'Emoji ekle', 'aria-label': 'Emoji ekle', 'aria-expanded': 'false', onmousedown: e => e.preventDefault(), onclick: emojiOpen }, '🙂');
  (field.closest('dialog') || document.body).append(emoji.btn);
  emojiFit(); setTimeout(emojiFit, 200);
}
const emojiCheck = () => setTimeout(() => {
  const a = document.activeElement;
  if (takesEmoji(a)) emojiShow(a);
  else if (!(a && (a === emoji.btn || emoji.panel?.contains(a)))) emojiHide();
}, 0);
document.addEventListener('focusin', emojiCheck);
document.addEventListener('focusout', emojiCheck);
document.addEventListener('input', () => emojiFit());
document.addEventListener('scroll', () => emojiFit(), true);
addEventListener('resize', () => emojiFit());
document.addEventListener('keydown', e => { if (e.key === 'Escape' && emoji.panel) { e.preventDefault(); e.stopPropagation(); emojiClose(); emoji.field?.focus(); } }, true);
