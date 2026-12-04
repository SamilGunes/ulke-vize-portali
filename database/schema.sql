CREATE SCHEMA portal;
SET LOCAL search_path = portal, pg_catalog;

CREATE TABLE ulke (
 kod text PRIMARY KEY CHECK (kod ~ '^[A-Z]{2}$'), ad text NOT NULL UNIQUE,
 resmi_ad text, baskent text, para_birimi text, bolge text, bayrak text
);
CREATE TABLE gezilecek_yer (
 ulke_kodu text REFERENCES ulke, makale text, ad text NOT NULL, sehir text, aciklama text,
 sira integer NOT NULL, PRIMARY KEY(ulke_kodu, makale)
);
CREATE TABLE yemek (
 ulke_kodu text REFERENCES ulke, ad text, yore text, aciklama text, sira integer NOT NULL,
 PRIMARY KEY(ulke_kodu, ad)
);
CREATE TABLE etkinlik (
 ulke_kodu text REFERENCES ulke, ad text, sehir text NOT NULL, tur text NOT NULL
 CHECK (tur IN ('Festival','Millî bayram','Her yıl','Tarihi bekleniyor')), aciklama text,
 kaynak text, sezon text, sira integer NOT NULL, PRIMARY KEY(ulke_kodu,ad)
);
-- Tekrarlı dönemlerde ay ve gün, 2000 referans yılıyla tutulur.
CREATE TABLE etkinlik_donemi (
 ulke_kodu text, etkinlik_adi text, baslangic date, bitis date NOT NULL,
 yillik boolean NOT NULL, CHECK (bitis >= baslangic),
 PRIMARY KEY(ulke_kodu,etkinlik_adi,baslangic),
 FOREIGN KEY(ulke_kodu,etkinlik_adi) REFERENCES etkinlik ON DELETE CASCADE,
 CHECK (NOT yillik OR (extract(year FROM baslangic)=2000 AND extract(year FROM bitis) IN (2000,2001)))
);
CREATE TABLE gezi_plani (
 anahtar text PRIMARY KEY CHECK (anahtar ~ '^[0-9a-f]{64}$'),
 surum integer NOT NULL DEFAULT 0, aktarildi boolean NOT NULL DEFAULT false
);
CREATE TABLE plan_duragi (
 plan text REFERENCES gezi_plani ON DELETE CASCADE, kayit text, ulke_kodu text NOT NULL REFERENCES ulke,
 makale text, etkinlik_adi text, serbest_baslik text, detay text NOT NULL, tarih date,
 sira bigint GENERATED ALWAYS AS IDENTITY, PRIMARY KEY(plan,kayit),
 FOREIGN KEY(ulke_kodu,makale) REFERENCES gezilecek_yer,
 FOREIGN KEY(ulke_kodu,etkinlik_adi) REFERENCES etkinlik,
 CHECK (num_nonnulls(makale,etkinlik_adi,serbest_baslik)=1)
);
CREATE TABLE vize_sorgusu (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ulke_kodu text REFERENCES ulke,
 maske text NOT NULL CHECK (maske ~ '^[0-9]{2}[*]{5}$'),
 sonuc text NOT NULL CHECK (sonuc IN ('ONAYLANDI','REDDEDILDI')),
 zaman timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_etkinlik_tarih ON etkinlik_donemi(ulke_kodu,baslangic,bitis);
CREATE INDEX ix_plan_sira ON plan_duragi(plan,tarih,sira);
CREATE INDEX ix_vize_zaman ON vize_sorgusu(zaman);

CREATE VIEW v_ulke_rehberi AS SELECT u.*, (SELECT count(*) FROM gezilecek_yer y WHERE y.ulke_kodu=u.kod) AS yer_sayisi FROM ulke u;
CREATE VIEW v_etkinlik_takvimi AS SELECT e.*,d.baslangic,d.bitis,d.yillik FROM etkinlik e LEFT JOIN etkinlik_donemi d ON (d.ulke_kodu,d.etkinlik_adi)=(e.ulke_kodu,e.ad);
CREATE VIEW v_ulke_yemekleri AS SELECT y.*,u.ad AS ulke_adi FROM yemek y JOIN ulke u ON u.kod=y.ulke_kodu;
CREATE VIEW v_plan_duraklari AS SELECT d.plan,d.kayit AS id,d.ulke_kodu AS country,
 coalesce(y.ad,e.ad,d.serbest_baslik) AS title,d.detay AS detail,coalesce(to_char(d.tarih,'YYYY-MM-DD'),'') AS date,d.sira
 FROM plan_duragi d LEFT JOIN gezilecek_yer y ON (y.ulke_kodu,y.makale)=(d.ulke_kodu,d.makale)
 LEFT JOIN etkinlik e ON (e.ulke_kodu,e.ad)=(d.ulke_kodu,d.etkinlik_adi);
CREATE VIEW v_aylik_vize AS SELECT to_char(zaman AT TIME ZONE 'UTC','YYYY-MM') AS ay,
 count(*)::integer AS toplam,count(*) FILTER(WHERE sonuc='ONAYLANDI')::integer AS onay FROM vize_sorgusu GROUP BY 1;

CREATE FUNCTION fn_seyahat_gunu(varis date, donus date) RETURNS integer LANGUAGE sql IMMUTABLE STRICT
 AS $$ SELECT CASE WHEN donus >= varis THEN donus-varis+1 END $$;
CREATE FUNCTION fn_etkinlikler(kod text, ilk date, son date)
RETURNS TABLE(ad text,sehir text,bas date,son_gun date,aciklama text,kaynak text,tur text)
LANGUAGE sql STABLE SET search_path=portal,pg_catalog AS $$
 WITH takvim AS (SELECT * FROM v_etkinlik_takvimi WHERE ulke_kodu=kod),
 donem AS (
 SELECT t.*,baslangic AS b,bitis AS s FROM takvim t WHERE NOT yillik AND baslangic<=son AND bitis>=ilk
 UNION ALL
 SELECT t.*, (baslangic+make_interval(years=>y-2000))::date,(bitis+make_interval(years=>y-2000))::date
 FROM takvim t CROSS JOIN generate_series(extract(year FROM ilk)::int-1,extract(year FROM son)::int) y WHERE yillik)
 SELECT ad,sehir,b,s,aciklama,kaynak,tur FROM donem WHERE b<=son AND s>=ilk ORDER BY b,ad
$$;
CREATE PROCEDURE sp_plana_durak_ekle(p text,k text,u text,m text,e text,b text,d text,t date)
LANGUAGE sql SECURITY DEFINER SET search_path=portal,pg_catalog AS $$
 INSERT INTO plan_duragi(plan,kayit,ulke_kodu,makale,etkinlik_adi,serbest_baslik,detay,tarih)
 VALUES(p,k,u,m,e,b,d,t) ON CONFLICT(plan,kayit) DO NOTHING
$$;
CREATE PROCEDURE sp_durak_tarihini_degistir(p text,k text,t date)
LANGUAGE sql SECURITY DEFINER SET search_path=portal,pg_catalog AS $$
 UPDATE plan_duragi SET tarih=t WHERE plan=p AND kayit=k
$$;

REVOKE ALL ON ALL ROUTINES IN SCHEMA portal FROM PUBLIC;
GRANT USAGE ON SCHEMA portal TO portal_app,portal_rapor;
GRANT SELECT ON v_ulke_rehberi,v_etkinlik_takvimi,v_ulke_yemekleri,v_aylik_vize TO portal_app,portal_rapor;
GRANT SELECT ON gezilecek_yer,v_plan_duraklari TO portal_app;
GRANT SELECT,INSERT,UPDATE ON gezi_plani TO portal_app;
GRANT DELETE ON plan_duragi TO portal_app;
GRANT SELECT(plan,kayit) ON plan_duragi TO portal_app;
GRANT INSERT(ulke_kodu,maske,sonuc) ON vize_sorgusu TO portal_app;
GRANT EXECUTE ON ALL ROUTINES IN SCHEMA portal TO portal_app;
