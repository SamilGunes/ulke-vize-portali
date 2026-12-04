const {Pool,types} = require('pg');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const config = path.resolve(__dirname,'../../.portal-app.env');
if (fs.existsSync(config)) process.loadEnvFile(config);
types.setTypeParser(1082,value=>value);
const pool = process.env.PORTAL_DATABASE_URL ? new Pool({
  connectionString:process.env.PORTAL_DATABASE_URL, options:'-c search_path=portal,pg_catalog',
  connectionTimeoutMillis:5000
}) : null;
pool?.on('error',error=>console.error('PostgreSQL:',error.message));

async function country(code) {
  const {rows} = await pool.query('SELECT ad AS name,resmi_ad AS official,baskent AS capital,para_birimi AS currency,bolge AS region,bayrak AS flag FROM v_ulke_rehberi WHERE kod=$1',[code]);
  if (!rows.length) throw Object.assign(new Error('Ülke bulunamadı.'),{status:404});
  return {...rows[0],source:'PostgreSQL'};
}

async function guides() {
  const results = await Promise.all([
    pool.query('SELECT * FROM gezilecek_yer ORDER BY ulke_kodu,sira'),
    pool.query('SELECT * FROM v_ulke_yemekleri ORDER BY ulke_kodu,sira'),
    pool.query('SELECT * FROM v_etkinlik_takvimi ORDER BY ulke_kodu,sira,baslangic'),
  ]);
  const catalog = {};
  function add(code,key,row) {
    const guide = catalog[code] ||= {};
    (guide[key] ||= []).push(row);
  }
  for (const r of results[0].rows) add(r.ulke_kodu,'places',[r.ad,r.sehir,r.aciklama,r.makale]);
  for (const r of results[1].rows) add(r.ulke_kodu,'dishes',[r.ad,r.yore,r.aciklama]);
  for (const r of results[2].rows) {
    if (r.tur === 'Tarihi bekleniyor') add(r.ulke_kodu,'festivalPreviews',[r.ad,r.sehir,r.sezon,r.aciklama,r.kaynak]);
    else if (r.tur === 'Millî bayram') add(r.ulke_kodu,'holidays',[r.ad,r.baslangic.slice(5),r.aciklama,r.kaynak,r.sehir,r.bitis.slice(5)]);
    else add(r.ulke_kodu,r.yillik?'recurringFestivals':'events',[r.ad,r.sehir,r.yillik?r.baslangic.slice(5):r.baslangic,r.yillik?r.bitis.slice(5):r.bitis,r.aciklama,r.kaynak]);
  }
  return catalog;
}

function invalid(message,status=400) { throw Object.assign(new Error(message),{status}); }
async function syncPlan(token,body) {
  if (!/^[a-f0-9]{64}$/.test(token || '')) invalid('Plan anahtarı geçersiz.',401);
  const key = createHash('sha256').update(token).digest('hex');
  const items = body.items;
  if (!Array.isArray(items) || items.length>2000) invalid('Plan en fazla 2000 durak içerebilir.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO gezi_plani(anahtar) VALUES($1) ON CONFLICT DO NOTHING',[key]);
    const {surum,aktarildi} = (await client.query('SELECT surum,aktarildi FROM gezi_plani WHERE anahtar=$1 FOR UPDATE',[key])).rows[0];
    const current = async()=> (await client.query('SELECT id,country,title,date,detail FROM v_plan_duraklari WHERE plan=$1 ORDER BY sira',[key])).rows;
    const existing = new Map((await current()).map(row=>[row.id,row]));
    const imported = body.action === 'import';
    if (!imported && body.version !== surum) invalid('Plan başka bir sekmede değişti. Sayfayı yenileyin.',409);
    let version = surum;
    if (!imported || !aktarildi) {
      const ids = new Set();
      for (const item of items) {
        if (!item || !['id','country','title','detail','date'].every(k=>typeof item[k]==='string') ||
          !item.id || !item.title || ids.has(item.id) || (item.date && !/^\d{4}-\d{2}-\d{2}$/.test(item.date))) invalid('Durak bilgilerini kontrol edin.');
        ids.add(item.id);
        const old = existing.get(item.id);
        if (old) {
          if (!imported && old.date!==item.date) await client.query('CALL sp_durak_tarihini_degistir($1,$2,$3)',[key,item.id,item.date || null]);
          continue;
        }
        const place = (await client.query('SELECT makale FROM gezilecek_yer WHERE ulke_kodu=$1 AND ad=$2 ORDER BY sira LIMIT 1',[item.country,item.title])).rows[0];
        const event = item.id.startsWith('event:') && (await client.query('SELECT ad FROM v_etkinlik_takvimi WHERE ulke_kodu=$1 AND ad=$2 LIMIT 1',[item.country,item.title])).rows[0];
        const article = !event && place ? place.makale : null;
        await client.query('CALL sp_plana_durak_ekle($1,$2,$3,$4,$5,$6,$7,$8)',[key,item.id,item.country,article,event?.ad || null,article || event ? null : item.title,item.detail,item.date || null]);
      }
      if (!imported) {
        for (const id of existing.keys()) if (!ids.has(id)) await client.query('DELETE FROM plan_duragi WHERE plan=$1 AND kayit=$2',[key,id]);
      }
      version++;
      await client.query('UPDATE gezi_plani SET aktarildi=true,surum=$2 WHERE anahtar=$1',[key,version]);
    }
    const result = {items:await current(),version};
    await client.query('COMMIT');
    return result;
  } catch(error) {
    await client.query('ROLLBACK');
    if (['23502','23503','23514','22007','22008'].includes(error.code)) invalid('Ülke veya durak tarihi geçersiz.');
    throw error;
  } finally { client.release(); }
}
module.exports = {pool,country,guides,syncPlan};
