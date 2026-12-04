const pg = require('../data/postgres');
module.exports = function register(app, wrap) {
  app.get('/api/storage',(_req,res)=>res.json({postgres:!!pg.pool}));
  if (!pg.pool) return;
  app.get('/api/guides',wrap(async (_req,res)=>res.json(await pg.guides())));
  app.get('/api/events/:code',wrap(async (req,res)=>{
    const {start,end} = req.query;
    if (![start,end].every(s=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s)) || start>end)
      return res.status(400).json({error:'Geçerli bir ziyaret aralığı seçin.'});
    const r = await pg.pool.query({text:'SELECT ad,sehir,bas,son_gun,aciklama,kaynak,tur FROM fn_etkinlikler($1,$2,$3)',values:[req.params.code,start,end],rowMode:'array'});
    res.json(r.rows);
  }));
  app.post('/api/plan',wrap(async (req,res)=>{
    res.set('Cache-Control','no-store');
    res.json(await pg.syncPlan(req.get('X-Plan-Key'),req.body || {}));
  }));
};
