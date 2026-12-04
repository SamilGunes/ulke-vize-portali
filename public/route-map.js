function locatePlanItem(item, catalog) {
  const country = catalog[item.country];
  if (!country) return null;
  if (item.id.startsWith('event:')) {
    const coordinates = country.cities[item.detail];
    return Array.isArray(coordinates) ? { coordinates, label: item.detail + ' · şehir merkezi' } : null;
  }
  // Both old place IDs and ready-made route IDs contain the catalog article key.
  const article = item.id.split(':').find(part => Object.hasOwn(country.places, part));
  return article ? { coordinates: country.places[article], label: 'Yaklaşık konum' } : null;
}

const RouteMap = {
  props: { stops: Array, dated: Boolean },
  template: '<div class="route-map" ref="container" role="region" aria-label="Gezi durakları haritası"></div>',
  mounted() {
    const map = L.map(this.$refs.container, { scrollWheelZoom: false, maxZoom: 18 });
    this.mapInstance = Vue.markRaw(map);
    map.createPane('routeLand').style.zIndex = 190;
    request('/assets/globe.json').then(world => {
      if (this.mapInstance !== map) return;
      L.geoJSON(topojson.feature(world, world.objects.countries), {
        pane: 'routeLand', interactive: false, style: { color: '#547886', weight: 1, fillColor: '#264553', fillOpacity: 1 },
      }).addTo(map);
    }).catch(() => {});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    this.layer = Vue.markRaw(L.layerGroup().addTo(map));
    this.draw();
    this.observer = new ResizeObserver(() => map.invalidateSize());
    this.observer.observe(this.$refs.container);
  },
  beforeUnmount() {
    this.observer?.disconnect();
    this.mapInstance?.remove();
    this.mapInstance = null;
  },
  watch: { stops() { this.draw(); } },
  methods: {
    draw() {
      if (!this.layer) return;
      this.layer.clearLayers();
      const pins = new Map();
      let previous = null;
      this.stops.forEach((stop, index) => {
        if (!stop.spot) { previous = null; return; }
        const [latitude, longitude] = stop.spot.coordinates;
        const position = [latitude, longitude];
        if (this.dated && previous) {
          L.polyline([previous, position], { color: '#8424ca', weight: 3, dashArray: '6 7', interactive: false }).addTo(this.layer);
        }
        previous = position;
        const key = position.join(',');
        if (!pins.has(key)) pins.set(key, { position, entries: [] });
        pins.get(key).entries.push({ stop, number: index + 1 });
      });
      for (const { position, entries } of pins.values()) {
        const numbers = entries.map(entry => entry.number).join(', ');
        const popup = document.createElement('div');
        for (const { stop, number } of entries) {
          const row = document.createElement('p');
          row.textContent = number + '. ' + stop.title + ' · ' + stop.spot.label;
          popup.append(row);
        }
        const icon = L.divIcon({ className: 'route-pin', html: String(entries[0].number) + (entries.length > 1 ? '+' : ''), iconSize: [32,32], iconAnchor: [16,16] });
        L.marker(position, { icon, title: numbers + ' · ' + entries.map(e => e.stop.title).join(', ') })
          .bindPopup(popup).addTo(this.layer);
      }
      const points = [...pins.values()].map(pin => pin.position);
      if (points.length) this.mapInstance.fitBounds(L.latLngBounds(points), { padding:[35,35], maxZoom: 13, animate:false });
    },
  },
};
