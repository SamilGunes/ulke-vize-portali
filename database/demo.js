const {Client} = require('pg');
const assert = require('node:assert/strict');
process.loadEnvFile('.portal-app.env');
process.loadEnvFile('.portal-db.env');

async function demo() {
  const app = new Client({connectionString:process.env.PORTAL_DATABASE_URL,options:'-c search_path=portal,pg_catalog'});
  await app.connect();
  try {
    const objects = await app.query(`SELECT CASE relkind WHEN 'r' THEN 'Temel tablo' ELSE 'Görünüm' END AS tur,count(*)::int AS adet FROM pg_class WHERE relnamespace='portal'::regnamespace AND relkind IN ('r','v') GROUP BY relkind`);
    console.log('Portal şemasındaki tablolar ve görünümler'); console.table(objects.rows);
    const events = await app.query("SELECT ad,bas::text,son_gun::text FROM fn_etkinlikler('TR','2027-10-28','2027-10-30')");
    assert(events.rows.some(r=>r.ad==='Cumhuriyet Bayramı'));
    console.table(events.rows);
    assert.equal((await app.query("SELECT fn_seyahat_gunu('2027-10-28','2027-10-30') AS gun")).rows[0].gun,3);
    await app.query('BEGIN');
    // Ölçüm için aynı sütunları taşıyan geçici tablo. Her çalıştırmada aynı örnek veri üretilir.
    await app.query(`CREATE TEMP TABLE olcum ON COMMIT DROP AS
      SELECT (ARRAY['TR','ES','JP','GB','IR','DE','GR'])[1+(n%7)] AS ulke_kodu,
      date '2026-01-01'+(n%2000) AS baslangic,date '2026-01-01'+(n%2000)+3 AS bitis
      FROM generate_series(1,120000) n`);
    await app.query('ANALYZE olcum');
    const explain = `EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM olcum WHERE ulke_kodu='TR'
      AND baslangic <= date '2026-01-20' AND bitis >= date '2026-01-15'`;
    for (const indexed of [false,true]) {
      if (indexed) await app.query('CREATE INDEX ON olcum(ulke_kodu,baslangic,bitis)');
      console.log(indexed?'İndeksli ölçüm':'İndekssiz ölçüm');
      console.log((await app.query(explain)).rows.map(row=>row['QUERY PLAN']).join('\n'));
    }
    await app.query('ROLLBACK');
  } finally { await app.end(); }
  const url = new URL(process.env.PORTAL_DATABASE_URL);
  url.username = 'portal_rapor'; url.password = process.env.PORTAL_REPORT_PASSWORD;
  const report = new Client({connectionString:url.href});
  await report.connect();
  try {
    console.log('Raporlama rolü ile aylık görünüm');console.table((await report.query('SELECT * FROM portal.v_aylik_vize ORDER BY ay DESC')).rows);
    await assert.rejects(report.query('SELECT * FROM portal.vize_sorgusu'),e=>e.code==='42501');
    console.log('Tekil vize kayıtlarına erişim veritabanı tarafından reddedildi (42501).');
  } finally {await report.end();}
}
demo().catch(error=>{console.error(error.message);process.exitCode=1;});
