'use strict';
const { localStamp } = require('./store');

// Returns notifications that should fire now and marks them on the cards so they fire once.
function collectReminders(data, now = new Date()) {
  const out = [], today = localStamp(now).slice(0, 10), clock = localStamp(now).slice(11);
  for (const c of data.cards) {
    if (c.done || c.archived || !c.due) continue;
    const due = new Date(c.due), n = c.notified || (c.notified = {});
    const when = c.due.replace('T', ' ');
    if (now >= due) {
      if (!n.due) { n.due = true; n.soon = true; n.ask = today; out.push({ cardId: c.id, title: 'Süresi geldi — yaptın mı?', body: `${c.title} (${when})` }); }
      else if (n.ask !== today && clock >= data.settings.followUpTime) { n.ask = today; out.push({ cardId: c.id, title: 'Gecikti — yaptın mı?', body: `${c.title} (${when})` }); }
    } else if (!n.soon && c.remindBefore > 0 && now >= due - c.remindBefore * 60000) {
      n.soon = true; out.push({ cardId: c.id, title: 'Tarihi yaklaşıyor', body: `${c.title} (${when})` });
    }
  }
  return out;
}

function dueAgents(data, now = new Date()) {
  const stamp = localStamp(now);
  return data.agents.filter(a => {
    const s = a.schedule, last = a.lastRun ? new Date(a.lastRun) : null;
    if (s.type === 'hours') return !last || now - last >= s.hours * 3600000;
    if (s.type === 'daily') {
      const slot = new Date(`${stamp.slice(0, 10)}T${s.time}`);
      return now >= slot && (!last || last < slot);
    }
    return false;
  });
}

module.exports = { collectReminders, dueAgents };
