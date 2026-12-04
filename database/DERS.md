# Ülke ve Vize Portalı · PostgreSQL sunum notları

## Canlı gösterim

1. Ülke keşfinde Türkiye’yi seç. Varış gününü 28 Ekim 2027, dönüş gününü 30 Ekim 2027 yap. 29 Ekim Cumhuriyet Bayramı görünür. Etkinliği ve Ayasofya’yı plana ekle.
2. Gezi planım ekranında bir durağın tarihini değiştir. Sayfayı yenile. Seçili tarih ve iki durak PostgreSQL’den geri gelir. Durak çıkarma ve PDF indirme de aynı listeyi kullanır.
3. Vize ekranında plandan Türkiye’yi aktar. Örnek vatandaşlık ve seyahat amacını seç. Hayalî numara olarak 1234567 gir. Dönüşten ileri bir geçerlilik tarihi ve konaklama türü seçerek raporu oluştur. İstatistiklerde aylık sorgu adedi artar.
4. İkinci terminalde `npm run db:demo` çalıştır. Tarih fonksiyonunu, performans ölçümünü ve raporlama rolünün izin sınırını göster. Veritabanı yöneticisi aşağıdaki SQL örneklerini pgAdmin’da çalıştırabilir.

## Varlık ilişki diyagramı

```mermaid
erDiagram
 ULKE ||--o{ GEZILECEK_YER : barindirir
 ULKE ||--o{ YEMEK : tanitir
 ULKE ||--o{ ETKINLIK : duzenler
 ETKINLIK ||--o{ ETKINLIK_DONEMI : planlanir
 GEZI_PLANI ||--o{ PLAN_DURAGI : icerir
 ULKE ||--o{ PLAN_DURAGI : konumlandirir
 GEZILECEK_YER o|--o{ PLAN_DURAGI : ziyaret
 ETKINLIK o|--o{ PLAN_DURAGI : katilim
 ULKE o|--o{ VIZE_SORGUSU : hedef
 ULKE { text kod PK }
 GEZILECEK_YER { text ulke_kodu PK,FK "bilesik anahtar" 
 text makale PK }
 YEMEK { text ulke_kodu PK,FK
 text ad PK }
 ETKINLIK { text ulke_kodu PK,FK
 text ad PK }
 ETKINLIK_DONEMI { text ulke_kodu PK,FK
 text etkinlik_adi PK,FK
 date baslangic PK
 date bitis }
 GEZI_PLANI { text anahtar PK
 integer surum }
 PLAN_DURAGI { text plan PK,FK
 text kayit PK
 text ulke_kodu FK
 text makale FK
 text etkinlik_adi FK
 date tarih }
 VIZE_SORGUSU { bigint id PK
 text ulke_kodu FK
 text maske }
```

Ülkenin adı ve başkenti ülke koduna bağlıdır. Yemek ve yer açıklamaları ülke tablosunda tekrarlanmaz. Etkinliğin adı, kaynağı ve açıklaması etkinlikte tutulur. Tarihler ayrı bir ilişkide olduğundan aynı etkinlik birden çok dönemde gösterilebilir. Durak ya bir yeri ya bir etkinliği işaret eder. Serbest başlık şehirler arası geçiş ve eski kayıtlardaki özel durakları korur. Yer ve etkinlik bağlantıları ülke kodunu da içerdiğinden başka bir ülkeye yanlışlıkla bağlanamaz.

| Ders ölçütü | Projede gösterilecek kanıt |
|---|---|
| En az 6 varlık | portal şemasındaki 8 temel tablo |
| Normalizasyon ve ilişkiler | ER diyagramı, etkinlik ve dönem ayrımı, durakların katalog kayıtlarına bağlanması |
| Anahtar ve bütünlük | Ülke kodu, bileşik anahtarlar, dış anahtarlar, plan silindiğinde bağlı durakların silinmesi |
| En az 5 kısıt ve 3 tür | PRIMARY KEY, FOREIGN KEY, NOT NULL, UNIQUE, CHECK. Ülke adı benzersizdir. Örnekler: tarih sırası, tek durak türü, pasaport maskesi, ülke kodu biçimi ve izinli simülasyon sonuçları. Birincil anahtarlar tekrarı önler. |
| Performans | Ülke ve tarih indeksi, plan ve tarih indeksi, zaman indeksi. Demo aynı tarih filtresini 120.000 geçici satır üzerinde iki kez ölçer. Çıktıdaki tarama türü, satır sayısı, tampon erişimi ve süreyi karşılaştır. Küçük gerçek katalogda sorgu planlayıcı sıralı tarama seçebilir. |
| 2 stored procedure | sp_plana_durak_ekle ve sp_durak_tarihini_degistir. Plan yazımı tek işlemde gerçekleşir. Sürüm kontrolü iki sekmenin birbirinin değişikliğini ezmesini önler. |
| 5 view | v_ulke_rehberi (ülke kartı), v_etkinlik_takvimi (takvim), v_ulke_yemekleri (mutfak), v_plan_duraklari (plan), v_aylik_vize (istatistikler) |
| 2 kullanıcı tanımlı fonksiyon | fn_etkinlikler ve fn_seyahat_gunu. İkisi de portalın HTTP uçlarından çağrılır. |
| Yetkilendirme ve maskeleme | Kurulum sahibi, sınırlı uygulama rolü ve yalnızca rapor görünümlerini okuyabilen rol. PostgreSQL yalnızca maskeli numarayı kabul eder. |
| Ön yüz | Vue ülke keşfi, kayıtlı plan, vize raporu ve aylık istatistikler |

```sql
SELECT table_type, count(*) FROM information_schema.tables
WHERE table_schema='portal' GROUP BY table_type;
SELECT * FROM portal.fn_etkinlikler('TR','2027-10-28','2027-10-30');
SELECT portal.fn_seyahat_gunu('2027-10-28','2027-10-30');
SELECT maske, sonuc FROM portal.vize_sorgusu ORDER BY id DESC LIMIT 5;
SELECT conrelid::regclass AS tablo, conname, pg_get_constraintdef(oid)
FROM pg_constraint WHERE connamespace='portal'::regnamespace ORDER BY 1,2;
```

## Kısıt gösterimi

Aşağıdaki komutları veritabanı sahibi olarak çalıştır. Son INSERT, bitiş başlangıçtan önce olduğu için CHECK hatası verir. Ardından ROLLBACK çalıştır.

```sql
BEGIN;
INSERT INTO portal.etkinlik_donemi(ulke_kodu,etkinlik_adi,baslangic,bitis,yillik)
VALUES ('TR','Cumhuriyet Bayramı','2028-10-29','2028-10-28',false);
ROLLBACK;
```

## Sunum şablonuna aktarılacak içerik

Problem ve kullanıcı akışı, ER diyagramı, çalışan ekranlar, SQL örnekleri, ölçüm sonucu ve rol testi. Son slayta gerçek herkese açık GitHub deposu ve kullanılan proje panosunun bağlantıları eklenir. Bağlantıları oturum kapalıyken açarak görünürlüğünü kontrol et.
