# Task Tracker — Claude artifact task tracker / kişisel iş takip uygulaması

**TR:** Tek dosyalık (tek HTML) iş takip uygulaması. Trello benzeri panolar, kartlar, tarih ve hatırlatmalar, yapay zeka asistanı, fikir sohbeti, not panoları ve küçük bir bulut maskotu (Puf) içerir. Claude'un artifact özelliğinde çalışacak şekilde yazıldı.
**EN:** A single-file (one HTML) task tracker: Trello-style boards, cards, due dates and reminders, an AI assistant, an idea chat, note boards and a small cloud mascot (Puf). It is written to run as a Claude artifact.

> Arayüz Türkçedir. / The interface is in Turkish.

## Özellikler / Features
- **Panolar ve kartlar:** sütunlar, sürükle-bırak, tarih, öncelik yıldızı, renkli etiketler, kontrol listesi, yorum, arşiv, tekrar eden işler.
- **Bugün / Performans:** günlük-haftalık görünüm, kişi ve müşteri bazlı özet.
- **Hatırlatmalar:** kartın tarihine göre bildirim (uygulama açıkken).
- **Yapay Zeka sekmesi:** "şu kartı yıldızla", "sütunu tarihe göre sırala" gibi komutlarla işleri düzenler; kritik işlemlerde onay ister.
- **İş Geliştirme sayfası:** sağ üstte not panoları (Not / Yapışkan notlar / Yapılacak listesi), sağ altta müşteri bazlı fikir sohbeti (geçmiş saklanır).
- **Ajanlar:** Takipçi, Araştırmacı, Raporcu gibi hazır yardımcılar.
- **Yedek:** tek tıkla JSON yedeği indir / yükle.

## Nasıl çalışır / How it runs
Uygulama kendi sunucusu olmayan tek bir HTML dosyasıdır; veri saklama, yapay zeka ve bildirim özelliklerini Claude artifact çalışma ortamından alır (`db`, `sample`, `user`, `desktop`, `downloads`, `assets` yetenekleri).

- Bu yüzden **claude.ai üzerinde artifact olarak yayınlanarak** kullanılması hedeflenir. Dosyayı tarayıcıda doğrudan açmak denenmedi; veri saklama ve yapay zeka çalışmayabilir.
- **EN:** Data storage, AI and notifications come from the Claude artifact runtime. Publish `dist/index.html` as an artifact on claude.ai. Opening it directly as a local file has not been tested and storage/AI may not work.

## Kurulum / Setup
1. Bu depoyu indir (veya `dist/index.html` dosyasını al).
2. Claude'da yeni bir sohbet aç ve şunu yaz:
   > Ekteki `index.html` dosyasını olduğu gibi bir artifact olarak yayınla. Başlığı "Task Tracker" olsun.
   Dosyayı sohbete ekle.
3. Örnek veriyle denemek için uygulamada **Ayarlar → Yedek → Yedeği yükle** ile `examples/ornek-veri.json` dosyasını seç.

## Kendine uyarlama / Make it yours
Kaynak `src/` klasöründe; `python3 build.py` ile `dist/index.html` yeniden üretilir.

| Ne | Nerede |
|---|---|
| Fikir sohbetinde Claude'un seni tanıması | `src/devchat.js` → `DEV_ABOUT` metni |
| Etiket, sütun ve ajan varsayılanları | `src/store.js` → `defaults()` |
| Renkler, boyutlar | `src/style.css` |
| Maskot sözleri ve görünümü | `src/mascot.js` |
| Pano türleri | `src/boards.js` |
| Yapay zeka komutları (araçlar) | `src/ai.js` (istek başına en fazla 16 araç) |

Değişiklik için kolay yol: depoyu Claude'a verip "şunu şöyle değiştir, sonra build et ve artifact olarak yayınla" demek.

## Güvenlik ve veri / Safety
- Verin yalnızca kendi artifact'ında saklanır; bu depoda kişisel veri yoktur (`examples/ornek-veri.json` uydurma veridir).
- Güncelleme yaparken önce **Ayarlar → Yedek** ile JSON yedeği indir. Bir değişiklik veriyi bozarsa yedeği yükleyerek dönebilirsin.
- Yapay zeka özellikleri Claude kullanım hakkından harcar.

## Lisans / License
MIT — bkz. `LICENSE`.
