# Task Tracker — a Trello-style task manager that runs as a Claude artifact

**Task Tracker is a free, open-source (MIT), single-file kanban task tracker built to run inside Claude as an artifact.** It gives you Trello-style boards and cards, due dates and reminders, an AI assistant that edits your board from plain-language commands, an idea chat, note boards and a small cloud mascot named Puf. No server, no sign-up: one HTML file.

![Task Tracker board with sample data](assets/screenshot-board.png)

> The interface is in Turkish. Arayüz Türkçedir — Türkçe açıklama aşağıda.

**Author:** [Yılmaz Kavakçıoğlu](https://github.com/yilmazkavakcioglu) · **License:** MIT · **Version:** 1.1.0

## Features
- **Kanban boards and cards:** several boards, columns, drag and drop, due dates, priority stars, colored labels, checklists, comments, archive, recurring tasks. A card moved to Done gets a completion date stamp.
- **Today and performance views:** daily and weekly view, summaries per person and per client.
- **Reminders:** notifications based on a card's due date (while the app is open; desktop notifications in the Claude desktop app).
- **AI assistant:** commands like "star this card" or "sort this column by date"; asks for confirmation before critical changes. There is no delete tool.
- **Clients and journal:** link cards to clients and keep a journal per client.
- **Business development page:** note boards and a per-client idea chat with saved history; the chat uses that client's cards as context.
- **Client notes:** free-form notes board with formatting, colors, full-screen mode and history.
- **Agents:** ready-made helpers (Follow-up, Researcher, Reporter) plus your own custom agents. They can be removed completely in Settings.
- **Backup:** one-click JSON export and import.

## How it works
Task Tracker is a single HTML file with no backend. Storage, AI and notifications come from the Claude artifact runtime, so it is meant to be **published as an artifact on claude.ai**. Opening the file directly in a browser has not been tested; storage and AI may not work there. AI features use your own Claude plan's usage.

## Quick start
1. Download `dist/index.html` from this repository (or the latest [release](https://github.com/yilmazkavakcioglu/claude-task-tracker/releases)).
2. Open a new chat in Claude, attach the file and write:
   > Publish the attached `index.html` as an artifact exactly as it is. Title it "Task Tracker".
3. To try it with sample data: **Ayarlar → Yedek → Yedeği yükle** (Settings → Backup → Load backup) and choose `examples/ornek-veri.json`.

## Customize
Source lives in `src/`; rebuild `dist/index.html` with `python3 build.py`.

| What | Where |
|---|---|
| Role and tone of the idea chat | `src/devchat.js` (system prompt) |
| Default labels, columns and agents | `src/store.js` → `defaults()` |
| Colors and sizes | `src/style.css` |
| Mascot lines and look | `src/mascot.js` |
| Board types | `src/boards.js`, `src/canvas.js` |
| Agents | `src/agents.js` |
| AI commands (tools) | `src/ai.js` (max 16 tools per request) |

Easiest way to change it: give the repository to Claude and say "change X, then build and publish it as an artifact".

## FAQ
**What is Task Tracker?**
A Trello-style kanban task tracker that runs as a Claude artifact, in one HTML file, with an AI assistant built in.

**Is it free?**
Yes. It is open source under the MIT license. AI features count against your own Claude usage.

**Do I need a server or an account?**
No server. You need a Claude account to run it as an artifact.

**Where is my data stored?**
In your own artifact's storage on Claude. This repository contains no personal data; `examples/ornek-veri.json` is made-up sample data.

**Can I use it in English?**
The interface is Turkish today. Text lives in the `src/` files, so it can be translated.

**How is it different from Trello?**
It lives inside Claude, needs no separate app or account, and its AI assistant can rearrange your board from plain-language commands.

## Safety
Before updating, download a JSON backup (**Ayarlar → Yedek**). If a change breaks your data, load the backup to go back.

---

## Türkçe
**Task Tracker, Claude'da artifact olarak çalışan, tek HTML dosyalık, ücretsiz ve açık kaynak (MIT) bir iş takip uygulamasıdır.** Trello benzeri panolar ve kartlar, tarih ve hatırlatmalar, panoyu düz komutlarla düzenleyen yapay zeka asistanı, fikir sohbeti, not panoları ve Puf adında küçük bir bulut maskotu içerir.

- **Kurulum:** `dist/index.html` dosyasını indir, Claude'da yeni sohbete ekle ve "Ekteki `index.html` dosyasını olduğu gibi bir artifact olarak yayınla. Başlığı "Task Tracker" olsun." yaz.
- **Örnek veri:** Ayarlar → Yedek → Yedeği yükle → `examples/ornek-veri.json`.
- **Kendine uyarlama:** kaynak `src/` klasöründe, `python3 build.py` ile yeniden üretilir.
- **Veri:** yalnızca kendi artifact'ında saklanır. Güncellemeden önce JSON yedeği al.

## Author
Made by **Yılmaz Kavakçıoğlu** — designer and digital marketer working on brand identity, advertising and AI workflows.
- GitHub: https://github.com/yilmazkavakcioglu
- LinkedIn: https://www.linkedin.com/in/yilmazkavakcioglu/
- Instagram: https://www.instagram.com/yilmazcreativee/

If this helps you, a ⭐ on the repo helps others find it.

## License
MIT — see [`LICENSE`](LICENSE).
