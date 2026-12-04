// SERVIS KATMANI (Service Layer) - Vue.js'in konustugu merkez Node.js REST API
const express = require('express');
const path = require('path');
const { countryInfoProcess, visaProcess } = require('../business/rules');
const { getStats } = require('../integration/grpcClient');
const { SUPPORTED } = require('../integration/restCountriesClient');
const db = require('../data/db');
const { getAdvisory } = require('../business/advisory');
const { reviewApplication, assessApplication } = require('../business/application');

const app = express();
app.use(express.json({limit:'2mb'}));
app.use(express.static(path.join(__dirname, '..', '..', 'public')));

const wrap = (fn) => (req, res) => fn(req, res).catch((err) => {
  const status = err.status || 502;
  res.status(status).json({ error: err.message });
});

const pg = require('../data/postgres');
require('./portalDbRoutes')(app,wrap);

app.get('/api/countries', (_req, res) => res.json(SUPPORTED));

app.get('/api/country/:name', wrap(async (req, res) => {
  res.json(await countryInfoProcess(req.params.name));
}));

app.get('/api/advisories/:code', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await getAdvisory(req.params.code));
}));

app.post('/api/visa', wrap(async (req, res) => {
  const { country, passportNo, application } = req.body || {};
  const review = application === undefined ? undefined : reviewApplication(application);
  res.json({ ...(await visaProcess(country, passportNo)), review });
}));

app.post('/api/visa/assessment', wrap(async (req, res) => {
  const { country, passportNo, application } = req.body || {};
  const report = assessApplication(country, passportNo, application);
  if (pg.pool && report.days !== null) {
    report.days = (await pg.pool.query('SELECT fn_seyahat_gunu($1,$2) AS days',[application.arrival,application.departure])).rows[0].days;
  }
  res.set('Cache-Control', 'no-store');
  if (!report.canSimulate) return res.json({ report, simulation: null });
  try {
    const simulation = await visaProcess(country, passportNo);
    res.json({ report, simulation });
  } catch (error) {
    if (error.status === 400) throw error;
    res.json({ report, simulation: null, simulationError: 'Simülasyon servisine ulaşılamadı. Yeniden deneyebilirsiniz.' });
  }
}));

app.get('/api/stats', wrap(async (_req, res) => {
  const stats = await getStats();
  if (pg.pool) stats.months = (await pg.pool.query('SELECT * FROM v_aylik_vize ORDER BY ay DESC')).rows;
  res.json(stats);
}));
app.get('/api/logs', (_req, res) => res.json(db.recentLogs(15)));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`[REST] Ana API: http://localhost:${PORT}`));
