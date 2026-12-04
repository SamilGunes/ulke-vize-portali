// IS SURECLERI KATMANI (Business Process Layer)
// Dogrulama kurallari + hangi servise gidilecegine karar veren orkestrasyon.
const { getCountry } = require('../integration/restCountriesClient');
const { checkVisa } = require('../integration/soapClient');
const { writeLog } = require('../integration/grpcClient');

const { validatePassport } = require('./application');

function validateCountry(country) {
  const c = String(country || '').trim();
  if (c.length < 2) {
    const e = new Error('Geçerli bir ülke seçmelisiniz.');
    e.status = 400;
    throw e;
  }
  return c;
}

/** Surec 1: Ulke bilgisi sorgusu  ->  REST API (+cache)  ->  gRPC log */
async function countryInfoProcess(country) {
  const c = validateCountry(country);
  const info = await getCountry(c);
  await writeLog('COUNTRY_QUERY', `${info.name} (${info.source})`);
  return info;
}

/** Surec 2: Vize sorgusu  ->  dogrulama  ->  ulke bilgisi  ->  SOAP  ->  gRPC log */
async function visaProcess(country, passportNo) {
  const c = validateCountry(country);
  const p = validatePassport(passportNo);
  const info = await getCountry(c);
  const visa = await checkVisa(p, info.name);
  // Pasaport numarasi loga maskelenerek yazilir
  const masked = p.slice(0, 2) + '*****';
  const pg = require('../data/postgres');
  if (pg.pool) {
    const code = /^[a-z]{2}$/i.test(c) ? c.toUpperCase() : null;
    await pg.pool.query('INSERT INTO vize_sorgusu(ulke_kodu,maske,sonuc) VALUES($1,$2,$3)',[code,masked,visa.status]);
  }
  await writeLog('VISA_QUERY', `${info.name} / ${masked} / ${visa.status}`);
  return { country: info, visa: { status: visa.status, message: visa.message }, xml: { request: visa.xmlRequest, response: visa.xmlResponse } };
}

module.exports = { countryInfoProcess, visaProcess, validatePassport };
