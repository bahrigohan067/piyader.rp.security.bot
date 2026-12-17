# Piyade Güvenlik Botu (v2.0.0)

Çok sunuculu, gerçek zamanlı denetim kaydı (`GuildAuditLogEntryCreate`) tabanlı Discord güvenlik botu.

## Özellikler

- **Gerçek zamanlı denetim koruması:** Kanal/rol silme, yetkisiz kritik rol verme, rol gaspı (saldırgan cezalandırılır, mağdurun rolleri geri verilir), toplu kanal/rol açma, kanal izin değişikliği, toplu ban/kick, prune, izinsiz bot, izinsiz webhook, sunucu ayarı değişikliği ve emoji/çıkartma silme.
- **Sohbet koruması:** Oltalama bağlantıları, spam, toplu etiket (`@everyone` / 5+ etiket) ve davet bağlantıları (düzenlenen mesajlar ve webhook/bot mesajları dahil).
- **Raid koruması:** Kısa sürede toplu girişte otomatik koruma (5 dakika) ve yeni hesap (< 3 gün) bildirimi.
- **Otomatik yedekleme:** Her 30 dakikada bir ve muaf yetkili değişikliklerinden sonra SQLite (`node:sqlite`) veritabanına rol/kanal/izin yedeği alır (sunucu başına son 48 yedek).
- **Çok sunuculu yapı:** Her sunucunun ayarları, koruma durumu, olayları ve yedekleri ayrı tutulur. Yeni eklenen sunucular otomatik olarak **gözlem modunda** başlar.
- **Tek sahip kontrolü:** `/guvenlik` komutunu yalnızca `sunucular.js` içindeki `SAHIP_ID` kullanabilir.

## Gereksinimler

- Node.js `>= 22.13.0` (`node:sqlite` desteği için)
- Discord Developer Portal > Bot altında **Server Members Intent** ve **Message Content Intent** açık olmalıdır.

## Dosya Yapısı

- `sunucular.js` — Genel ayarlar (`SAHIP_ID`, log sunucusu/kanalı, ceza türü) ve ilk kurulum sunucu varsayılanları.
- `src/index.js` — Bot giriş noktası, yeni sunucu kaydı ve periyodik yedekleme.
- `src/db.js` — Kalıcı SQLite veritabanı (`guvenlik.db`).
- `src/ortak.js` — Sunucu ayarları, muafiyet, sayaçlar, log gönderimi ve ceza/olay yönetimi.
- `src/yedek.js` — Rol/kanal yedekleme ve geri yükleme.
- `src/denetim.js` — Denetim kaydı tabanlı koruma kuralları.
- `src/sohbet.js` — Mesaj ve düzenleme denetimi.
- `src/raid.js` — Toplu giriş (raid) koruması.
- `src/komutlar.js` — `/guvenlik` slash komutları.

## Ortam Değişkenleri

`.env.example` dosyasındaki gibi:

```env
BOT_TOKEN=
DATA_DIR=/app/data
```

> Railway üzerinde ayarların ve yedeklerin güncellemelerde silinmemesi için mount path'i `/app/data` olan bir **Volume** bağlanması zorunludur.

## Kurulum

```bash
npm install
npm start
```

## Komutlar (Sadece Sahip)

- `/guvenlik kur` — İzinleri kontrol eder ve ilk yedeği alır.
- `/guvenlik ac` / `/guvenlik kapat` — Korumayı açar veya gözlem moduna alır.
- `/guvenlik durum` — Koruma durumunu ve son 10 olayı gösterir.
- `/guvenlik yedek` — Anında yedek alır.
- `/guvenlik test` — Log kanalına test mesajı gönderir.
- `/guvenlik liste` — Sunucunun muaf listelerini ve karantina rolünü gösterir.
- `/guvenlik rol-ekle` / `rol-cikar` — Muaf rol ekler/çıkarır.
- `/guvenlik uye-ekle` / `uye-cikar` — Muaf üye ekler/çıkarır.
- `/guvenlik bot-ekle` / `bot-cikar` — Güvenli bot ekler/çıkarır.
- `/guvenlik kategori-ekle` / `kategori-cikar` — Ticket gibi muaf kategori ekler/çıkarır.
- `/guvenlik karantina` — Karantina rolünü ayarlar.

## Yeni Sunucu Ekleme

Kod değiştirmeye gerek yoktur. Botu sunucuya ekledikten sonra rolünü **en üste** taşıyıp Discord üzerinden sırayla çalıştırın:

1. `/guvenlik rol-ekle` (her muaf rol için)
2. `/guvenlik bot-ekle` (güvenli botlar için)
3. `/guvenlik kategori-ekle` (gerekirse) ve `/guvenlik karantina`
4. `/guvenlik liste` ile kontrol edin
5. `/guvenlik kur`, ardından gözlem sonrası `/guvenlik ac`
