// VERI KATMANI (Data Layer)
// Log kayitlari ve onbellege alinmis ulke verileri SQLite'ta tutulur.
const { DatabaseSync: Database } = require('node:sqlite');
const path = require('path');

const directory = path.join(__dirname, '..', '..', 'data');
require('node:fs').mkdirSync(directory,{recursive:true});
const db = new Database(path.join(directory,'portal.db'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA busy_timeout = 3000');

db.exec(`
  CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS country_cache (
    name TEXT PRIMARY KEY,
    json TEXT NOT NULL,
    cached_at TEXT NOT NULL
  );
`);

const insertLog = db.prepare('INSERT INTO logs (action, detail, created_at) VALUES (?, ?, ?)');
const selectLogs = db.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?');
const countByAction = db.prepare('SELECT action, COUNT(*) AS c FROM logs GROUP BY action');
const countVisaResult = db.prepare("SELECT COUNT(*) AS c FROM logs WHERE action = 'VISA_QUERY' AND detail LIKE ?");
const getCache = db.prepare('SELECT * FROM country_cache WHERE name = ?');
const putCache = db.prepare('INSERT OR REPLACE INTO country_cache (name, json, cached_at) VALUES (?, ?, ?)');

module.exports = {
  addLog(action, detail, timestamp) {
    const r = insertLog.run(action, detail || '', timestamp || new Date().toISOString());
    return Number(r.lastInsertRowid);
  },
  recentLogs(limit = 20) {
    return selectLogs.all(limit);
  },
  stats() {
    const by = Object.fromEntries(countByAction.all().map((r) => [r.action, r.c]));
    return {
      total: Object.values(by).reduce((a, b) => a + b, 0),
      country_queries: by.COUNTRY_QUERY || 0,
      visa_queries: by.VISA_QUERY || 0,
      visa_approved: countVisaResult.get('%ONAYLANDI%').c,
      visa_rejected: countVisaResult.get('%REDDEDILDI%').c,
    };
  },
  getCachedCountry(name) {
    const row = getCache.get(name.toLowerCase());
    return row ? JSON.parse(row.json) : null;
  },
  cacheCountry(name, data) {
    putCache.run(name.toLowerCase(), JSON.stringify(data), new Date().toISOString());
  },
};
