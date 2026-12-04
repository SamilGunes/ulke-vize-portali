const { Client } = require('pg');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const countries = require('../src/data/countries.json');
const guides = require('../public/assets/travel.json');

async function seed(db) {
  for (const [code,c] of Object.entries(countries)) {
    await db.query('INSERT INTO ulke VALUES($1,$2,$3,$4,$5,$6,$7)',[code,c.name,c.official,c.capital,c.currency,c.region,c.flag]);
  }
  for (const [code,g] of Object.entries(guides)) {
    for (const [i,[name,city,description,article]] of g.places.entries()) {
      await db.query('INSERT INTO gezilecek_yer VALUES($1,$2,$3,$4,$5,$6)',[code,article,name,city,description,i]);
    }
    for (const [i,[name,region,description]] of g.dishes.entries()) {
      await db.query('INSERT INTO yemek VALUES($1,$2,$3,$4,$5)',[code,name,region,description,i]);
    }
    const rows = [
      ...(g.events || []).map(row=>['Festival',...row]),
      ...(g.recurringFestivals || []).map(row=>['Her yıl',...row]),
      ...g.holidays.map(([name,start,description,source,city,end])=>['Millî bayram',name,city || 'Ülke geneli',start,end || start,description,source]),
      ...(g.festivalPreviews || []).map(([name,city,season,description,source])=>['Tarihi bekleniyor',name,city,null,null,description,source,season]),
    ];
    for (const [i,[kind,name,city,start,end,description,source,season]] of rows.entries()) {
      await db.query('INSERT INTO etkinlik VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',[code,name,city,kind,description,source,season,i]);
      if (!start) continue;
      const annual = start.length === 5;
      const first = annual ? '2000-'+start : start;
      const last = annual ? (end < start ? '2001-' : '2000-') + end : end;
      await db.query('INSERT INTO etkinlik_donemi VALUES($1,$2,$3,$4,$5)',[code,name,first,last,annual]);
    }
  }
}

async function setup() {
  const local = '.portal-db.env';
  if (!fs.existsSync(local)) {
    const secret = () => randomBytes(24).toString('hex');
    fs.writeFileSync(local, ['PORTAL_OWNER_PASSWORD','PORTAL_APP_PASSWORD','PORTAL_REPORT_PASSWORD'].map(k=>k+'='+secret()).join('\n')+'\n',{mode:0o600,flag:'wx'});
  }
  process.loadEnvFile(local);
  const external = process.env.PORTAL_ADMIN_URL;
  if (!external) execFileSync('docker',['compose','--env-file',local,'up','-d','--wait'],{stdio:'inherit'});
  const admin = external || 'postgresql://portal_owner:'+process.env.PORTAL_OWNER_PASSWORD+'@127.0.0.1:55432/portal';
  const db = new Client({connectionString:admin});
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(734812901)');
    if (!(await db.query("SELECT to_regclass('portal.ulke') AS tablo")).rows[0].tablo) {
      for (const [role,secret] of [['portal_app',process.env.PORTAL_APP_PASSWORD],['portal_rapor',process.env.PORTAL_REPORT_PASSWORD]]) {
        const sql = (await db.query("SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', $1::text, $2::text) AS sql",[role,secret])).rows[0].sql;
        await db.query(sql);
      }
      await db.query(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
      await seed(db);
    }
    await db.query('COMMIT');
    const appUrl = new URL(admin);
    appUrl.username = 'portal_app';
    appUrl.password = process.env.PORTAL_APP_PASSWORD;
    const app = new Client({connectionString:appUrl.href});
    await app.connect();
    try { await app.query('SELECT count(*) FROM portal.v_ulke_rehberi'); } finally { await app.end(); }
    fs.writeFileSync('.portal-app.env','PORTAL_DATABASE_URL='+appUrl.href+'\n',{mode:0o600});
    console.log('PostgreSQL hazır. Portalı npm start ile açın.');
  } catch(error) { await db.query('ROLLBACK'); throw error; }
  finally { await db.end(); }
}
setup().catch(error=>{ console.error(error.message); process.exitCode=1; });
