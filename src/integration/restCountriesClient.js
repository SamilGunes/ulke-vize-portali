// ENTEGRASYON KATMANI - REST: hazir API (REST Countries)
const db = require('../data/db');
const catalog = require('../data/countries.json');

// API'ye ulasilamazsa kullanilacak kucuk yedek veri seti
const FALLBACK = {
  almanya: { name: 'Almanya', official: 'Federal Republic of Germany', capital: 'Berlin', currency: 'Euro (EUR)', region: 'Europe', population: 83240525, flag: '🇩🇪' },
  fransa: { name: 'Fransa', official: 'French Republic', capital: 'Paris', currency: 'Euro (EUR)', region: 'Europe', population: 67391582, flag: '🇫🇷' },
  japonya: { name: 'Japonya', official: 'Japan', capital: 'Tokyo', currency: 'Japon Yeni (JPY)', region: 'Asia', population: 125836021, flag: '🇯🇵' },
  ingiltere: { name: 'İngiltere', official: 'United Kingdom of Great Britain and Northern Ireland', capital: 'Londra', currency: 'Sterlin (GBP)', region: 'Europe', population: 67215293, flag: '🇬🇧' },
  abd: { name: 'ABD', official: 'United States of America', capital: 'Washington, D.C.', currency: 'ABD Doları (USD)', region: 'Americas', population: 329484123, flag: '🇺🇸' },
};

// Arayuzde sunulan ulkelerin Ingilizce arama karsiliklari
const SEARCH_NAME = {
  almanya: 'germany', fransa: 'france', japonya: 'japan', ingiltere: 'united kingdom', abd: 'united states of america',
};

async function fetchFromApi(key) {
  const q = encodeURIComponent(SEARCH_NAME[key] || key);
  const url = `https://restcountries.com/v3.1/name/${q}?fullText=false&fields=name,capital,currencies,region,population,flag`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const [c] = await res.json();
    const cur = Object.values(c.currencies || {})[0];
    const currencyCode = Object.keys(c.currencies || {})[0];
    return {
      name: FALLBACK[key]?.name || c.name.common,
      official: c.name.official,
      capital: (c.capital || [])[0] || '-',
      currency: cur ? `${cur.name} (${currencyCode})` : '-',
      region: c.region,
      population: c.population,
      flag: c.flag || '',
    };
  } finally {
    clearTimeout(t);
  }
}

/** Ulke bilgisi: once onbellek (veri katmani), sonra REST API, en son yedek veri. */
async function getCountry(name) {
  const key = name.trim().toLowerCase().replace('İ', 'i').replace(/i̇/g, 'i');
  const code = key.toUpperCase();
  const pg = require('../data/postgres');
  if (pg.pool && Object.hasOwn(catalog,code)) return pg.country(code);
  if (Object.hasOwn(catalog, code)) return { ...catalog[code], source: 'local-catalog' };

  const cached = db.getCachedCountry(key);
  if (cached) return { ...cached, source: 'cache' };

  try {
    const data = await fetchFromApi(key);
    db.cacheCountry(key, data);
    return { ...data, source: 'restcountries-api' };
  } catch (err) {
    if (FALLBACK[key]) return { ...FALLBACK[key], source: 'fallback' };
    const e = new Error(`Ülke bulunamadı veya API'ye ulaşılamadı: ${name}`);
    e.status = 404;
    throw e;
  }
}

module.exports = { getCountry, SUPPORTED: Object.values(FALLBACK).map((c) => c.name) };
