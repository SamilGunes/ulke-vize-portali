const countries = require('../data/countries.json');
const stays = ['Otel', 'Davet eden kişinin evi', 'Kiralık konut', 'Henüz belli değil'];

function badRequest(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function passportDigits(value) {
  const digits = String(value ?? '').trim();
  return /^\d{7}$/.test(digits) ? digits : null;
}

function validatePassport(value) {
  const digits = passportDigits(value);
  if (!digits) badRequest('Pasaport numarası tam 7 haneli rakamlardan oluşmalıdır.');
  return digits;
}

function validStay(purpose, stay) {
  return stays.includes(stay) || (purpose === 'Transit' && stay === 'Geceleme yok');
}

function isCountry(code) {
  return typeof code === 'string' && Object.hasOwn(countries, code);
}

function dateValue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : null;
}

function readDate(value) {
  const timestamp = dateValue(value);
  if (timestamp === null) badRequest('Geçerli bir tarih girin.');
  return timestamp;
}

function travelDays(arrival, departure) {
  return (departure - arrival) / 86400000 + 1;
}

function reviewApplication(form) {
  if (!form || !isCountry(form.nationality) ||
      !purposeChecks.has(form.purpose) || !validStay(form.purpose, form.stay) ||
      typeof form.funds !== 'boolean' || typeof form.insurance !== 'boolean') {
    badRequest('Vatandaşlık, seyahat amacı, konaklama ve hazırlık bilgilerini kontrol edin.');
  }
  const arrival = readDate(form.arrival);
  const departure = readDate(form.departure);
  const expiry = readDate(form.expiry);
  if (departure < arrival) badRequest('Dönüş tarihi varış tarihinden önce olamaz.');
  if (expiry < departure) badRequest('Simülasyonda pasaport dönüş gününe kadar geçerli olmalı.');
  const notes = [];
  if (form.stay === 'Henüz belli değil') notes.push('Konaklama planını netleştirin.');
  if (!form.funds) notes.push('Seyahat bütçenizi gözden geçirin.');
  if (!form.insurance) notes.push('Seyahat sağlık sigortası seçeneklerini inceleyin.');
  return { days: travelDays(arrival, departure), notes };
}

const purposeChecks = new Map([
  ['Turizm', ['Turistik gezi belgeleri', 'Gezi programı veya rezervasyon belgesi istenip istenmediğini kontrol edin.']],
  ['İş seyahati', ['İş ziyareti belgeleri', 'Şirket daveti veya toplantı bilgisi istenip istenmediğini kontrol edin.']],
  ['Aile veya arkadaş ziyareti', ['Ziyaret ve davet belgeleri', 'Ev sahibinden davet mektubu veya adres bilgisi istenip istenmediğini kontrol edin.']],
  ['Eğitim', ['Eğitim belgeleri', 'Okul kabul belgesi ve eğitim süresine göre hangi başvuru türünün geçerli olduğunu kontrol edin.']],
  ['Transit', ['Aktarma koşulları', 'Aktarma noktası, terminal değişikliği ve sonraki uçuşunuz için geçerli koşulları kontrol edin.']],
]);

function officialSource(country, nationality) {
  if (country === 'GB') return { label: 'GOV.UK vize sorgulama', url: 'https://www.gov.uk/check-uk-visa' };
  if (country === 'FR') return { label: 'France-Visas rehberi', url: 'https://www.france-visas.gouv.fr/en/faq' };
  if (nationality === 'TR' && country !== 'TR') return { label: 'T.C. Dışişleri Bakanlığı vize rehberi', url: 'https://www.mfa.gov.tr/turk-vatandaslarinin-tabi-oldugu-vize-uygulamalari.tr.mfa' };
  return null;
}

function assessApplication(country, passportNo, form = {}) {
  form = form || {};
  const items = [];
  function check(field, title, ok, yes, no) {
    items.push({ field, title, status: ok ? 'ready' : 'missing', reason: ok ? yes : no });
  }

  const destination = isCountry(country) && countries[country].name;
  const nationality = isCountry(form.nationality) && countries[form.nationality].name;
  const purpose = purposeChecks.get(form.purpose);
  const arrival = dateValue(form.arrival);
  const departure = dateValue(form.departure);
  const expiry = dateValue(form.expiry);
  const validDates = arrival !== null && departure !== null && departure >= arrival;
  const days = validDates ? travelDays(arrival, departure) : null;
  const displayDate = value => new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', dateStyle: 'medium' }).format(value);

  check('visa-country', 'Hedef ülke', destination, destination, 'Gideceğiniz ülkeyi seçin.');
  check('nationality', 'Vatandaşlık', nationality, nationality, 'Seyahatte kullanacağınız pasaportun ülkesini seçin.');
  check('purpose', 'Seyahat amacı', purpose, form.purpose, 'Ziyaretinize uygun belge kontrolünü görmek için seyahat amacını seçin.');
  const validPassport = passportDigits(passportNo) !== null;
  check('passport', 'Hayalî pasaport numarası', validPassport, 'Girdiğiniz numara 7 haneli.', 'Simülasyon için 7 rakamdan oluşan hayalî bir numara girin.');
  const dateField = arrival === null ? 'arrival' : 'departure';
  const dateIssue = arrival === null || departure === null ? 'Varış ve dönüş tarihlerini doldurun.' : 'Dönüş tarihi varıştan önce. Tarihleri kontrol edin.';
  check(dateField, 'Seyahat tarihleri', validDates, 'Varış ve dönüş günleri dahil ' + days + ' gün.', dateIssue);
  let expiryIssue = 'Pasaportun geçerlilik tarihini girin.';
  let expiryField = 'expiry';
  if (expiry !== null && !validDates) {
    expiryIssue = 'Pasaport süresini karşılaştırmak için önce seyahat tarihlerini tamamlayın.';
    expiryField = dateField;
  } else if (expiry !== null && expiry < departure) {
    expiryIssue = 'Pasaport ' + displayDate(expiry) + ' tarihinde sona eriyor. Dönüşünüz ' + displayDate(departure) + ' tarihinde.';
  }
  check(expiryField, 'Pasaport geçerliliği', expiry !== null && validDates && expiry >= departure,
    'Girdiğiniz geçerlilik tarihi dönüş gününü kapsıyor. Hedef ülkenin isteyebileceği ek geçerlilik süresini de doğrulayın.', expiryIssue);
  const staySelected = validStay(form.purpose, form.stay);
  const stayPlanned = staySelected && form.stay !== 'Henüz belli değil';
  check('stay', 'Konaklama', stayPlanned, 'Seçtiğiniz konaklama türü: ' + form.stay + '.',
    form.stay === 'Henüz belli değil' ? 'Nerede kalacağınız henüz belli değil. Planınız netleşince konaklama türünü seçin.' : 'Konaklama planınızı seçin.');
  check('funds', 'Seyahat bütçesi', form.funds === true, 'Seyahat masraflarını karşılayabileceğinizi belirttiniz.', 'Bütçe hazırlığını işaretlemediniz. Ulaşım, konaklama ve günlük masrafları gözden geçirin.');
  check('insurance', 'Sağlık sigortası', form.insurance === true, 'Seyahat sağlık sigortasını planladığınızı belirttiniz.', 'Sigorta hazırlığını işaretlemediniz. Seyahat tarihlerinize uygun seçenekleri inceleyin.');

  if (destination && nationality && purpose) {
    const [title, detail] = purpose;
    items.push({ title, status: 'verify',
      reason: nationality + ' pasaportuyla ' + destination + ' seyahatiniz için güncel koşulları hedef ülkenin konsolosluğundan doğrulayın. ' + detail,
      source: officialSource(country, form.nationality) });
  }
  const canSimulate = Boolean(destination && nationality && purpose && validPassport && validDates &&
    expiry !== null && expiry >= departure && staySelected && typeof form.funds === 'boolean' && typeof form.insurance === 'boolean');
  return { items, days, canSimulate };
}

module.exports = { reviewApplication, assessApplication, validatePassport };
