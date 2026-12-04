const countries = require('../data/countries.json');
const { getSources } = require('../integration/advisorySources');

function canonicalAdvisory(code, sources, checkedAt = new Date().toISOString()) {
  const flags = sources.map(source => source.safety?.level);
  let level = 'unknown';
  if (flags.includes('orange')) level = 'orange';
  else if (flags.includes('yellow') || sources.some(source => source.safety?.scope === 'mixed')) level = 'yellow';
  else if (flags.length && flags.every(flag => flag === 'green')) level = 'green';

  const guidance = sources.find(source => source.health)?.health || null;
  return {
    countryCode: code,
    checkedAt,
    coverage: !sources.length ? 'unsupported' : flags.every(Boolean) ? 'complete' : sources.some(source => source.available) ? 'partial' : 'unavailable',
    safety: { level },
    border: { status: 'unverified', guidance: guidance?.crossingLinks || [], entryUrl: guidance?.entryUrl || null },
    health: { status: guidance ? 'guidance' : 'unverified', summary: guidance?.summary || '',
      entryUrl: guidance?.entryUrl || null, healthUrl: guidance?.healthUrl || null },
    sources: sources.map(({ health, ...source }) => source),
  };
}

async function getAdvisory(code) {
  const normalized = code.toUpperCase();
  if (!Object.hasOwn(countries, normalized)) throw Object.assign(new Error('Ülke kodu geçersiz.'), { status: 404 });
  return canonicalAdvisory(normalized, await getSources(normalized));
}

module.exports = { getAdvisory, canonicalAdvisory };
