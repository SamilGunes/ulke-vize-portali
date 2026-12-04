# Ülke Rehberi ve Sembolik Vize Sorgulama Portalı

YZM 3219 Servis Odaklı Mimari – Proje

## Windows’ta ders sürümünü çalıştırma

Node.js 24 veya üzerini ve Docker Desktop’ı aç. ZIP’i yeni bir klasöre çıkar. VS Code’da `package.json` ile `compose.yaml` dosyalarının birlikte göründüğü klasörü aç. Terminalde çalıştır:

```powershell
npm install
npm run db:setup
npm start
```

Tarayıcıda http://localhost:3000 adresini aç. Kurulum PostgreSQL 17’yi yerel 55432 portunda başlatır, veriyi içeri aktarır ve uygulamanın kısıtlı rol ile bağlanmasını sağlar. Bir sonraki oturumda aynı klasörde `npm run db:setup` ve `npm start` yeterlidir. Kayıtlar Docker biriminde saklanır. PostgreSQL kurulumunu yapmadan açılan yerel modda önceki JSON rehberi ve tarayıcı planı kullanılır.

Aynı tarayıcı ve aynı site adresindeki eski gezi planı, PostgreSQL modunda ilk açılışta aktarılır. Her tarayıcı profilinin ayrı bir plan anahtarı vardır. Site verilerini temizlemek bu anahtarı siler. SQLite, SOA işlem günlüğü ve eski ülke adı sorgularının önbelleği için kullanılmaya devam eder.

Ayrı bir PowerShell terminalinde `npm run db:demo` komutu tarih sorgusunu, indeks karşılaştırmasını ve raporlama rolünün yetkilerini gösterir. [ER diyagramı, puan tablosu ve canlı sunum akışı](database/DERS.md).

Mevcut PostgreSQL sunucusuyla çalışmak için yalnız bu projeye ayrılmış boş bir veritabanı kullan. Rol oluşturabilecek sahibiyle bağlantı adresini `PORTAL_ADMIN_URL` ortam değişkenine tanımladıktan sonra aynı kurulum komutunu çalıştır. Kurulum `portal_app` ve `portal_rapor` rollerini oluşturur. Kurulumun ürettiği `.portal-db.env` ve `.portal-app.env` dosyaları yerel parolalar içerir ve Git dışında tutulur.

## Ekranlar

- `/#kesfet` — Dönen küreyi fare, dokunmatik ekran veya yön düğmeleriyle çevir. Küreye tıklayarak, düz haritayı kullanarak ya da listeden 249 ülke ve bölgeyi keşfet.
- 22 pilot ülke için üçer fotoğraflı gezi kartı ve ikişer yerel yemek kartı var. Fotoğraflar Wikimedia üzerinden yüklenir ve her gezi kartı görselin kaynak sayfasına bağlanır.
- Ziyaret tarihleri başlangıç ve bitiş dahil kontrol edilir. Tarihi belirli festivaller, sabit günlü geleneksel kutlamalar ve millî bayramlar filtrelenebilir. Kesin tarihi doğrulanmayan festivaller ayrı gösterilir. Ülke takvimini tarih girmeden de açabilirsin.
- `/#plan` — gezi kartlarını, etkinlikleri ve altı hazır rotayı plana ekle. Durak tarihlerini değiştir veya durakları çıkar. PostgreSQL modunda plan sunucuya kaydedilir. Gün seçicisinden tarihli ve tarihsiz duraklara geçilir. Numaralı işaretler yaklaşık ziyaret noktalarını, şehir etkinlikleri ise şehir merkezini gösterir. Kesikli çizgi ziyaret sırasını belirtir. Sokak haritası OpenStreetMap üzerinden yüklenir. “Tüm planı PDF indir” seçili gün dahil tüm grupları Türkçe karakter destekli tek bir PDF’ye kaydeder.
- `/#vize` — “Hazırlık raporu oluştur” ile pasaport, tarihler, konaklama, bütçe ve sigorta hazırlığını kontrol et. Eksik bir satırda “Düzenle” ilgili alana götürür. Vatandaşlık, hedef ülke ve seyahat amacı seçildiğinde doğrulanacak belgeler ayrıca gösterilir. Kayıtlı plandan ülke seçerek ilk ve son tarihli durağı forma aktarabilirsin. Form bilgileri yeterliyse aynı ekranda eğitim amaçlı SOAP simülasyonu da çalışır.
- `/#istatistik` — gRPC istatistiklerini ve son işlem kayıtlarını incele.

Harita [Natural Earth](https://www.naturalearthdata.com/) verisinin [World Atlas](https://github.com/topojson/world-atlas) dağıtımından hazırlanmıştır. Ülke kataloğu [mledoze/countries](https://github.com/mledoze/countries) verisinden türetilmiştir (ODbL). Lisanslar `public/assets` klasöründedir. Katalog nüfus verisi içermez.

## Proje İsterlerinin Karşılığı

| İster | Karşılığı |
|---|---|
| 6 katmanlı SOA | Aşağıdaki tablo |
| SOAP iletişimi | `src/components/visaSoapService.js` (+ `visa.wsdl`), istemci: `src/integration/soapClient.js` |
| gRPC iletişimi | `proto/log.proto`, `src/components/logGrpcService.js`, istemci: `src/integration/grpcClient.js` |
| Node.js / Vue.js API | `src/service/server.js` (Express) + `public/index.html` (Vue 3) |
| Ülke verisi | Ülke koduyla yapılan sorgularda PostgreSQL görünümü veya yerel modda JSON katalog. Eski ülke adı sorguları için REST istemcisi ve yedek veri korunur. |

## Katmanlar

| Katman | Dosya | Görev |
|---|---|---|
| 1. Sunum | `public/index.html` | Vue.js arayüzü: ülke seçimi, pasaport girişi |
| 2. İş Süreçleri | `src/business/rules.js` | 7 haneli pasaport doğrulaması, süreç orkestrasyonu |
| 3. Servis | `src/service/server.js` | Vue'nun konuştuğu merkez REST API |
| 4. Bileşen | `src/components/` | SOAP vize servisi, gRPC log servisi |
| 5. Veri | `src/data/postgres.js`, `database/schema.sql`, `src/data/db.js` | PostgreSQL katalog, plan ve vize kayıtları. SQLite işlem günlüğü ve önbellek. |
| 6. Entegrasyon | `src/integration/` | REST, SOAP ve gRPC istemcileri |

## Akış (Vize sorgusu)

Vue → `POST /api/visa/assessment` → kişisel hazırlık raporu. Simülasyon için yeterli veri varsa iş katmanı etkin ülke kataloğunu, SOAP vize servisini ve gRPC kayıt servisini çağırır. Eksik form da rapor üretir. Önceki istemciler `POST /api/visa` ile sorgu yapabilir.

## Notlar

- REST Countries v3.1 kaldırıldığı için ülke koduyla sorgularda projeyle gelen katalog kullanılır.
- SOAP servisinin kararı hayalidir: pasaport rakamları toplamı çift ise ONAYLANDI, değilse REDDEDILDI.
- Pasaport numarası loga maskelenmiş yazılır (ör. `12*****`).
- Vue, harita ve ülke kataloğu projeyle birlikte sunulur.
- Örnek endpointler: `GET /api/country/Almanya`, `POST /api/visa`, `GET /api/stats`, `GET /api/logs`.


## Seyahat uyarıları ve ortak veri modeli

`GET /api/advisories/:code`, fotoğraflı rehberi olan 22 ülkenin kaynak kapsamını bildirir. Entegrasyon katmanı GOV.UK Content API yanıtını (JSON) ve Kanada Global Affairs seyahat uyarı tablosunu (HTML) kaynak başına ortak kayda dönüştürür. İş katmanı bu kayıtlardan aşağıdaki yanıtı üretir:

| Alan | İçerik |
|---|---|
| `countryCode`, `checkedAt`, `coverage` | Ülke kodu, sorgu zamanı ve kaynak kapsamı |
| `safety` | Kaynaklarda bulunan uyarılardan en ihtiyatlı ortak seviye |
| `border` | Yayımlanan giriş ve sınır geçişi notları; canlı kapı durumu doğrulanmaz |
| `health` | Kaynaktaki aşı koşulu özeti, sağlık rehberi ve giriş koşulu bağlantıları |
| `sources` | Kaynak, bağlantı, güncelleme tarihi, erişim durumu ve uyarının kapsamı |

Kaynaklar eksikse yeşil seviye üretilmez. Renk ölçeği uygulamanın eşlemesidir; kaynaklara göre bölgesel kapsam ayrı gösterilir. Kanada listesi 15 dakika bellekte tutulur, GOV.UK ülke seçildiğinde sorgulanır. Uyarılar ilgili yabancı kamu kuruluşlarının rehberidir; rota ve yolcuya özel giriş koşullarının teyidi ilgili konsolosluktan alınmalıdır.
