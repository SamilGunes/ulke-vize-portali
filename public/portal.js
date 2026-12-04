const tabs = [
  { id: 'kesfet', label: 'Ülke keşfi' },
  { id: 'vize', label: 'Vize sorgulama' },
  { id: 'plan', label: 'Gezi planım' },
  { id: 'istatistik', label: 'İstatistikler' },
];

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'İstek tamamlanamadı.');
  return data;
}

function searchKey(value) {
  return value.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}

Vue.createApp({
  components: { EarthGlobe, RouteMap },
  data: () => ({
    advisory: null, advisoryLoading: false, advisoryError: '',
    safetyLabels: { green: 'Yeşil · Olağan tedbir', yellow: 'Sarı · Dikkat', orange: 'Turuncu · Ciddi uyarı', unknown: 'Seviye belirlenemedi' },
    scopeLabels: { country: 'Ülke geneli', regional: 'Belirli bölgeler', mixed: 'Ülke geneli ve bölgesel uyarılar' },
    planner: readPlan(), pgMode: null, planBusy: true, planVersion: null, planToken: '',
    dbEvents: [], eventNotice: '', eventSeq: 0, guideError: '', routes: [], planNotice: '',
    locations: {}, locationStatus: 'loading', activePlanDay: '', pdfBusy: false, pdfError: '',
    guides: {}, photos: {}, failedPhotos: {}, visitStart: '', visitEnd: '',
    purposes: ['Turizm', 'İş seyahati', 'Aile veya arkadaş ziyareti', 'Eğitim', 'Transit'],
    stays: ['Otel', 'Davet eden kişinin evi', 'Kiralık konut', 'Henüz belli değil'],
    application: { nationality:'', purpose:'', expiry:'', arrival:'', departure:'', stay:'', funds:false, insurance:false },
    tabs, page: 'kesfet', places: [], background: [], catalogError: '',
    query: '', selected: '', info: null, countryLoading: false, countryError: '', selectionRequest: 0,
    visaCountry: '', passport: '', visa: null, visaLoading: false, visaError: '', visaRequest: 0,
    planCountryChoice: '', visaImportNotice: '',
    readinessLabels: { ready: 'Hazır', missing: 'Eksik', verify: 'Resmî kaynaktan doğrula' },
    stats: null, logs: [], statsError: '',
  }),
  computed: {
    planCountries() {
      const saved = new Set(this.planner.items.map(item => item.country));
      return this.places.filter(place => saved.has(place.code));
    },
    importCountry() {
      const has = code => this.planCountries.some(place => place.code === code);
      if (has(this.planCountryChoice)) return this.planCountryChoice;
      if (has(this.visaCountry)) return this.visaCountry;
      return this.planCountries.length === 1 ? this.planCountries[0].code : '';
    },
    visaPayload() {
      return JSON.stringify({ country: this.visaCountry, passportNo: this.passport, application: this.application });
    },
    orderedPlan() {
      return [...this.planner.items].sort((a,b) => (a.date || '9999').localeCompare(b.date || '9999'));
    },
    planDays() {
      const days = new Map();
      for (const item of this.orderedPlan) {
        const routeDay = !item.date && !/^(place|event):/.test(item.id) &&
          item.detail?.match(/^(.+) · (\d+)\. gün$/);
        const label = item.date ? this.formatDate(item.date) : routeDay ? item.detail : 'Tarih atanmamış';
        const key = item.date || (routeDay ? 'route:' + item.detail : 'undated');
        if (!days.has(key)) days.set(key, { key, label, items: [] });
        days.get(key).items.push({
          ...item, countryName: this.countryName(item.country), spot: locatePlanItem(item, this.locations),
        });
      }
      return [...days.values()];
    },
    currentPlanDay() {
      return this.planDays.find(day => day.key === this.activePlanDay) || this.planDays[0];
    },
    hasDayLocations() {
      return this.currentPlanDay?.items.some(item => item.spot);
    },
    guide() { return this.guides[this.selected] || {}; },
    dateError() {
      return this.visitStart && this.visitEnd && this.visitEnd < this.visitStart ? 'Dönüş tarihi varış tarihinden önce olamaz.' : '';
    },
    annualHolidays() {
      return (this.guide.holidays || []).map(([name, day, description, source, city, endDay]) =>
        [name, city || 'Ülke geneli', day, endDay || day, description, source]);
    },
    eventQuery() {
      if (!this.pgMode || !this.selected || !this.visitStart || !this.visitEnd || this.dateError) return '';
      return '/api/events/'+this.selected+'?start='+encodeURIComponent(this.visitStart)+'&end='+encodeURIComponent(this.visitEnd);
    },
    matchedEvents() {
      if (this.pgMode) return this.dbEvents;
      if (!this.visitStart || !this.visitEnd || this.dateError) return [];
      const festivals = (this.guide.events || []).filter(event => event[2] <= this.visitEnd && event[3] >= this.visitStart);
      return [
        ...festivals,
        ...recurringEvents(this.annualHolidays, this.visitStart, this.visitEnd, 'Millî bayram'),
        ...recurringEvents(this.guide.recurringFestivals || [], this.visitStart, this.visitEnd, 'Her yıl'),
      ]
        .sort((a, b) => a[2].localeCompare(b[2]));
    },
    filteredPlaces() {
      const query = searchKey(this.query.trim());
      return this.places.filter(place => searchKey(place.name).includes(query) || searchKey(place.code).includes(query));
    },
    mappedPlaces() {
      return [...this.places.filter(place => place.d), ...this.places.filter(place => !place.d)];
    },
  },
  watch: {
    async eventQuery(url) {
      const seq = ++this.eventSeq;
      this.dbEvents = [];
      this.eventNotice = url ? 'Etkinlikler yükleniyor…' : '';
      if (!url) return;
      try {
        const rows = await request(url);
        if (seq === this.eventSeq) { this.dbEvents = rows; this.eventNotice = ''; }
      } catch {
        if (seq === this.eventSeq) this.eventNotice = 'Etkinlik sorgusu tamamlanamadı. Tarihleri kontrol edip tekrar deneyin.';
      }
    },
    'application.purpose'(purpose) {
      if (purpose !== 'Transit' && this.application.stay === 'Geceleme yok') this.application.stay = '';
    },
    visaPayload() {
      this.visaRequest++;
      this.visa = null;
      this.visaLoading = false;
      this.visaError = '';
    },
  },
  mounted() {
    window.addEventListener('hashchange', this.route);
    this.route();
    this.loadCatalog();
    request('/assets/plan-locations.json').then(data => {
      this.locations = data;
      this.locationStatus = 'ready';
    }).catch(() => { this.locationStatus = 'error'; });
    request('/assets/routes.json').then(data => { this.routes = data; }).catch(() => {});
    this.loadStorage();
    request('/assets/travel-photos.json').then(data => { this.photos = data; }).catch(() => {});
  },
  beforeUnmount() {
    window.removeEventListener('hashchange', this.route);
  },
  methods: {
    async loadStorage() {
      try {
        this.pgMode = (await request('/api/storage')).postgres;
        this.guides = await request(this.pgMode ? '/api/guides' : '/assets/travel.json');
      } catch {
        this.guideError = 'Rehber yüklenemedi. Bağlantıyı kontrol edip sayfayı yenileyin.';
        this.planner.error = this.guideError;
        return;
      }
      if (this.pgMode) {
        try {
          const key = 'dunya-rehberi.plan-token.v1';
          let token = localStorage.getItem(key);
          if (!token) {
            token = Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
            localStorage.setItem(key,token);
          }
          this.planToken = token;
          if (this.planner.error) throw new Error(this.planner.error);
          await this.writePlan('import',this.planner.items);
        } catch (error) {
          this.planner.error = error.message || 'Plan alınamadı. Sayfayı yenileyin.';
          return;
        }
      }
      this.planBusy = false;
    },
    async writePlan(action,items) {
      const plan = await request('/api/plan',{
        method:'POST',headers:{'Content-Type':'application/json','X-Plan-Key':this.planToken},
        body:JSON.stringify({action,version:this.planVersion,items}),
      });
      this.planVersion = plan.version;
      this.planner = {items:plan.items,error:''};
    },
    route() {
      const hash = location.hash.slice(1);
      this.page = tabs.some(tab => tab.id === hash) ? hash : 'kesfet';
      if (this.page === 'istatistik') this.loadStats();
    },
    async loadCatalog() {
      try {
        const data = await request('/assets/world.json');
        this.places = data.countries.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
        this.background = data.background;
      } catch {
        this.catalogError = 'Ülke listesi yüklenemedi. Sayfayı yenileyip tekrar deneyin.';
      }
    },
    countryName(code) {
      return this.places.find(place => place.code === code)?.name || code;
    },
    placeTitle(code, article) {
      return this.guides[code]?.places?.find(place => place[3] === article)?.[0] || article;
    },
    async commitPlan(items, message) {
      if (this.planBusy) return;
      this.planBusy = true;
      try {
        if (this.pgMode) await this.writePlan('save',items);
        else {
          savePlan(items);
          this.planner = { items, error: '' };
        }
        this.planNotice = message;
      } catch (error) {
        this.planner.error = error.message || 'Plan kaydedilemedi. Sayfayı yenileyin.';
        this.planNotice = '';
      } finally { this.planBusy = false; }
    },
    appendPlan(entries) {
      const known = new Set(this.planner.items.map(item => item.id));
      const additions = entries.filter(item => !known.has(item.id));
      if (!additions.length) {
        this.planNotice = 'Bu kayıt zaten planında.';
        return;
      }
      this.commitPlan([...this.planner.items, ...additions], 'Gezi planına eklendi.');
    },
    savePlace(title, article) {
      const legacyId = 'place:' + article;
      const id = this.planner.items.some(item => item.id === legacyId && item.country === this.selected)
        ? legacyId : 'place:' + this.selected + ':' + article;
      this.appendPlan([{ id, title, country: this.selected, date: this.visitStart || '', detail: 'Gezilecek yer' }]);
    },
    saveEvent(title, city, start) {
      const date = start < this.visitStart ? this.visitStart : start;
      this.appendPlan([{ id: 'event:' + this.selected + ':' + title + ':' + start, title, country: this.selected, date, detail: city }]);
    },
    addRoute(route) {
      const start = this.selected === route.country && !this.dateError ? this.visitStart : '';
      const entries = route.days.flatMap((stops,index) => {
        const date = start ? offsetDate(start,index) : '';
        if (!stops.length) return [{ id: route.id + ':' + index + ':' + start, title: 'Şehirler arası geçiş', country: route.country, date, detail: route.title + ' · ' + (index + 1) + '. gün' }];
        return stops.map(article => ({ id: route.id + ':' + article + ':' + start, title: this.placeTitle(route.country,article), country: route.country, date, detail: route.title + ' · ' + (index + 1) + '. gün' }));
      });
      if (start && this.visitEnd && entries.some(item => item.date > this.visitEnd)) {
        this.planNotice = 'Seçilen tarih aralığı bu rotaya yetmiyor.';
        return;
      }
      this.appendPlan(entries);
    },
    async downloadPlanPdf() {
      if (this.pdfBusy || !this.planDays.length) return;
      const days = this.planDays;
      this.pdfBusy = true;
      this.pdfError = '';
      try {
        const assets = await loadPdfAssets();
        buildPlanPdf(assets, days).save('gezi-planim.pdf');
      } catch {
        this.pdfError = 'PDF oluşturulamadı. Sayfayı yenileyip yeniden deneyin.';
      } finally {
        this.pdfBusy = false;
      }
    },
    removePlanItem(id) {
      this.commitPlan(this.planner.items.filter(item => item.id !== id), 'Kayıt plandan çıkarıldı.');
    },
    changePlanDate(id, date) {
      this.commitPlan(this.planner.items.map(item => item.id === id ? { ...item, date } : item), 'Tarih güncellendi.');
    },
    formatMonthDay(value) {
      return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' })
        .format(new Date('2000-' + value + 'T00:00:00Z'));
    },
    formatDate(value) {
      return new Intl.DateTimeFormat('tr-TR', { dateStyle:'medium', timeZone:'UTC' }).format(new Date(value));
    },
    async select(code, jump = false) {
      const id = ++this.selectionRequest;
      this.selected = code;
      if (!this.filteredPlaces.some(place => place.code === code)) this.query = '';
      this.info = null;
      this.countryError = '';
      this.countryLoading = true;
      this.loadAdvisory(code, id);
      try {
        const info = await request('/api/country/' + encodeURIComponent(code));
        if (id === this.selectionRequest) {
          this.info = info;
          if (jump) this.$nextTick(() => this.$refs.explorer?.scrollIntoView());
        }
      } catch (error) {
        if (id === this.selectionRequest) this.countryError = error.message;
      } finally {
        if (id === this.selectionRequest) this.countryLoading = false;
      }
    },
    async loadAdvisory(code, id) {
      this.advisory = null;
      this.advisoryError = '';
      this.advisoryLoading = true;
      try {
        const advisory = await request('/api/advisories/' + encodeURIComponent(code));
        if (id === this.selectionRequest) this.advisory = advisory;
      } catch {
        if (id === this.selectionRequest) this.advisoryError = 'Seyahat uyarıları yüklenemedi.';
      } finally {
        if (id === this.selectionRequest) this.advisoryLoading = false;
      }
    },
    importPlan() {
      const country = this.importCountry;
      if (!country) return;
      const dates = this.planner.items.filter(item => item.country === country && item.date).map(item => item.date).sort();
      this.visaCountry = country;
      this.application.arrival = dates[0] || '';
      this.application.departure = dates[dates.length - 1] || '';
      this.visaImportNotice = dates.length
        ? this.countryName(country) + ' için ilk ve son tarihli durağı forma aktardık. Varış ve dönüş günlerini değiştirebilirsiniz.'
        : this.countryName(country) + ' aktarıldı. Kayıtlı durakların tarihi yok. Varış ve dönüş günlerini girin.';
    },
    focusVisaField(field) {
      document.getElementById(field)?.focus();
    },
    async checkVisa() {
      const id = ++this.visaRequest;
      this.visa = null;
      this.visaError = '';
      this.visaLoading = true;
      try {
        const result = await request('/api/visa/assessment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: this.visaPayload,
        });
        if (id === this.visaRequest) {
          this.visa = result;
          await this.$nextTick();
          this.$refs.reportTitle?.focus();
        }
      } catch (error) {
        if (id === this.visaRequest) this.visaError = error.message;
      } finally {
        if (id === this.visaRequest) this.visaLoading = false;
      }
    },
    async loadStats() {
      this.statsError = '';
      try {
        [this.stats, this.logs] = await Promise.all([request('/api/stats'), request('/api/logs')]);
      } catch {
        this.statsError = 'İşlem kayıtları yüklenemedi.';
      }
    },
  },
}).mount('#app');
