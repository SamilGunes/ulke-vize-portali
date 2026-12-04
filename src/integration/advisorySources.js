const govUK = 'https://www.gov.uk/foreign-travel-advice';
const canadaIndex = 'https://travel.gc.ca/travelling/advisories';
const canadaTravel = 'https://travel.gc.ca/destinations';

const destinations = {
  AE: 'united-arab-emirates', BR: 'brazil', CN: 'china', DE: 'germany', EG: 'egypt',
  ES: 'spain', FR: 'france', GB: 'united-kingdom', GR: 'greece', IR: 'iran',
  IT: 'italy', JP: 'japan', MX: 'mexico', RU: 'russia', TR: 'turkey', US: 'usa',
  AR: 'argentina', KR: 'south-korea', KZ: 'kazakhstan', NO: 'norway', RS: 'serbia', SA: 'saudi-arabia',
};

const ukLevels = {
  avoid_all_travel_to_whole_country: ['orange', 'country', 4],
  avoid_all_travel: ['orange', 'country', 4],
  avoid_all_travel_to_parts: ['orange', 'regional', 4],
  avoid_all_but_essential_travel_to_whole_country: ['orange', 'country', 3],
  avoid_all_but_essential_travel: ['orange', 'country', 3],
  avoid_all_but_essential_travel_to_parts: ['orange', 'regional', 3],
};

const canadaLevels = {
  'take normal security precautions': 'green',
  'exercise normal security precautions': 'green',
  'exercise a high degree of caution': 'yellow',
  'avoid non-essential travel': 'orange',
  'avoid all travel': 'orange',
};

function plain(html) {
  return html.replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|quot|apos|nbsp|#39|#160);/g, (_, name) => ({
      amp: '&', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#160': ' ',
    })[name]).replace(/\s+/g, ' ').trim();
}

function section(body, id) {
  return body.match(new RegExp('<h[23]\\b[^>]*\\bid="' + id + '"[^>]*>[\\s\\S]*?<\\/h[23]>([\\s\\S]*?)(?=<h[23]\\b|$)', 'i'))?.[1] || '';
}

function note(text) {
  const full = plain(text);
  if (full.length <= 240) return full;
  return full.slice(0, 237).replace(/\s+\S*$/, '') + '…';
}

function parseUK(document, code) {
  const slug = destinations[code];
  const details = document?.details;
  if (details?.country?.slug !== slug || !Array.isArray(details.alert_status) || !Array.isArray(details.parts)) {
    throw new Error('Unexpected FCDO format');
  }

  const url = govUK + '/' + slug;
  const updatedAt = details.updated_at || document.public_updated_at || null;
  const flags = details.alert_status;
  const levels = flags.map(flag => ukLevels[flag]).filter(Boolean).sort((a, b) => b[2] - a[2]);
  const strongest = levels[0];
  const safety = strongest ? {
    level: strongest[0],
    scope: levels.some(level => level[1] !== strongest[1]) ? 'mixed' : strongest[1],
    detail: strongest[2] === 4 ? 'Seyahat etmeyin uyarısı' : 'Zorunlu olmayan seyahatlerden kaçının uyarısı',
  } : flags.length ? null : { level: 'green', scope: 'country', detail: 'Bu kaynakta işaretlenmiş geniş kapsamlı seyahat kısıtlaması yok.' };

  const entry = details.parts.find(part => part.slug === 'entry-requirements')?.body || '';
  const health = details.parts.find(part => part.slug === 'health')?.body || '';
  const vaccines = section(entry, 'vaccine-requirements');
  const healthLink = (vaccines + health).match(/href="(https:\/\/travelhealthpro\.org\.uk\/country\/[0-9]+\/[a-z0-9-]+(?:#[A-Za-z_]+)?)"/i)?.[1];
  const firstParagraph = vaccines.match(/<p>([\s\S]*?)<\/p>/i)?.[1] || '';
  const crossings = [...entry.matchAll(/<h[23]\b[^>]*\bid="([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/h[23]>/gi)]
    .filter(([, , title]) => /\bborder\b|^entering .+ from /i.test(plain(title))).slice(0, 6)
    .map(([, id, title]) => ({
      name: plain(title), url: url + '/entry-requirements#' + id,
      summary: note(section(entry, id).match(/<p>([\s\S]*?)<\/p>/i)?.[1] || ''),
    }));

  return {
    id: 'fcdo', name: 'Birleşik Krallık FCDO', url, updatedAt, available: true, safety,
    health: {
      summary: note(firstParagraph),
      entryUrl: url + '/entry-requirements' + (vaccines ? '#vaccine-requirements' : ''),
      healthUrl: healthLink || url + '/health',
      crossingLinks: crossings,
    },
  };
}

function parseCanada(html, code) {
  const slug = ({ TR: 'turkiye', US: 'united-states' }[code] || destinations[code]);
  const url = canadaTravel + '/' + slug;
  const row = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(match => match[1]).find(value => value.includes('href="' + url + '"'));
  const cells = row && [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)];
  if (!cells || cells.length < 3) throw new Error('Unexpected Canadian advisory format');
  const detail = plain(cells[1][1]);
  const baseLevel = detail.toLowerCase().replace(/\s*\(with regional advisories\)$/, '');
  const level = Object.hasOwn(canadaLevels, baseLevel) ? canadaLevels[baseLevel] : null;
  const regional = /regional advisories/i.test(detail);
  return {
    id: 'gac', name: 'Kanada Global Affairs', url,
    updatedAt: plain(cells[2][1]).match(/^\d{4}-\d{2}-\d{2}/)?.[0] || null,
    available: true,
    safety: level ? { level, detail, scope: regional ? 'mixed' : 'country' } : null,
    health: null,
  };
}

// Keep the shared list in memory so different country lookups reuse a single request.
let canadaCache;
async function fetchCanada(fetch) {
  if (canadaCache && canadaCache.until > Date.now()) return canadaCache.promise;
  const current = { until: Date.now() + 15 * 60_000 };
  current.promise = fetch(canadaIndex, { signal: AbortSignal.timeout(5500) }).then(response => {
    if (!response.ok) throw new Error('Canadian advisory unavailable');
    return response.text();
  }).catch(error => {
    if (canadaCache === current) canadaCache = null;
    throw error;
  });
  canadaCache = current;
  return current.promise;
}

async function getSources(code, fetch = globalThis.fetch) {
  if (!Object.hasOwn(destinations, code)) return [];
  const slug = destinations[code];
  const providers = [
    { id: 'fcdo', name: 'Birleşik Krallık FCDO', url: govUK + '/' + slug, read: async () => {
      const response = await fetch('https://www.gov.uk/api/content/foreign-travel-advice/' + slug, { signal: AbortSignal.timeout(5500) });
      if (!response.ok) throw new Error('FCDO unavailable');
      return parseUK(await response.json(), code);
    } },
    { id: 'gac', name: 'Kanada Global Affairs', url: canadaIndex, read: async () => parseCanada(await fetchCanada(fetch), code) },
  ];
  if (code === 'GB') providers.shift();
  return Promise.all(providers.map(async ({ read, ...source }) => {
    try { return await read(); }
    catch { return { ...source, available: false, updatedAt: null, safety: null, health: null }; }
  }));
}

module.exports = { getSources, parseUK, parseCanada };
