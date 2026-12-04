const EarthGlobe = {
  props: { selected: String, places: Array },
  emits: ['select'],
  template: `
    <div class="earth">
      <canvas ref="canvas" width="600" height="600" aria-label="Dünya küresi. Sürükleyin veya yön düğmelerini kullanın."
        @pointerdown="start" @pointermove="move" @pointerup="end" @pointercancel="cancel"></canvas>
      <div class="earth-controls" aria-label="Küre kontrolleri">
        <button type="button" @click="turn(-25,0)" aria-label="Sola döndür">←</button>
        <button type="button" @click="turn(0,-15)" aria-label="Yukarı döndür">↑</button>
        <button type="button" @click="turn(0,15)" aria-label="Aşağı döndür">↓</button>
        <button type="button" @click="turn(25,0)" aria-label="Sağa döndür">→</button>
        <button type="button" @click="spinning = !spinning">{{ spinning ? 'Durdur' : 'Döndür' }}</button>
      </div>
      <p v-if="error" class="err">{{ error }}</p>
    </div>`,
  data: () => ({ spinning: !matchMedia('(prefers-reduced-motion: reduce)').matches, error: '' }),
  async mounted() {
    const canvas = this.$refs.canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.error = 'Küre çizilemedi. Aşağıdaki haritadan ülke seçebilirsiniz.';
      return;
    }
    const projection = d3.geoOrthographic().translate([300, 300]).scale(260).rotate([-18, -12]);
    const scene = this.scene = Vue.markRaw({ projection, ctx, path: d3.geoPath(projection, ctx), features: [], sphere: { type: 'Sphere' }, grid: d3.geoGraticule10() });
    try {
      const [world, lookup] = await Promise.all([request('/assets/globe.json'), request('/assets/globe-codes.json')]);
      if (this.scene !== scene) return;
      scene.features = topojson.feature(world, world.objects.countries).features;
      scene.codes = lookup;
      this.draw();
      const frame = now => {
        if (this.scene !== scene) return;
        if (!scene.last || now - scene.last >= 32) {
          if (this.spinning && !scene.pointer && scene.last) this.turn(Math.min(now - scene.last, 50) * .012, 0, false);
          scene.last = now;
        }
        scene.frame = requestAnimationFrame(frame);
      };
      scene.frame = requestAnimationFrame(frame);
    } catch {
      this.error = 'Küre yüklenemedi. Aşağıdaki haritadan ülke seçebilirsiniz.';
    }
  },
  beforeUnmount() {
    cancelAnimationFrame(this.scene?.frame);
    this.scene = null;
  },
  watch: { selected() { this.draw(); } },
  methods: {
    draw() {
      if (!this.scene) return;
      const { ctx, path, sphere, grid, features, codes } = this.scene;
      ctx.clearRect(0, 0, 600, 600);
      const ocean = ctx.createRadialGradient(200, 155, 0, 300, 300, 275);
      ocean.addColorStop(0, '#15466b');
      ocean.addColorStop(1, '#0c1232');
      ctx.beginPath(); path(sphere); ctx.fillStyle = ocean; ctx.fill();
      ctx.strokeStyle = '#4effdc'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); path(grid); ctx.strokeStyle = '#43628c'; ctx.lineWidth = .65; ctx.stroke();
      for (const feature of features) {
        const active = this.selected && codes[feature.id] === this.selected;
        ctx.beginPath(); path(feature);
        ctx.fillStyle = active ? '#fa7bff' : '#235b6a'; ctx.fill();
        ctx.strokeStyle = active ? '#ffe4ff' : '#6ee5d1'; ctx.lineWidth = active ? 1.7 : .55; ctx.stroke();
      }
    },
    turn(lon, lat, pause = true) {
      if (!this.scene) return;
      if (pause) this.spinning = false;
      const projection = this.scene.projection;
      const [a,b] = projection.rotate();
      projection.rotate([a + lon, Math.max(-85, Math.min(85, b + lat))]);
      this.draw();
    },
    start(event) {
      if (!this.scene || this.scene.pointer || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      this.scene.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    },
    move(event) {
      const p = this.scene?.pointer;
      if (p?.id !== event.pointerId) return;
      const dx = event.clientX - p.x, dy = event.clientY - p.y;
      p.distance += Math.hypot(dx, dy);
      if (p.distance > 4) this.turn(dx * .45, -dy * .45);
      p.x = event.clientX; p.y = event.clientY;
    },
    cancel(event) {
      if (this.scene?.pointer?.id === event.pointerId) this.scene.pointer = null;
    },
    end(event) {
      const scene = this.scene;
      if (scene?.pointer?.id !== event.pointerId) return;
      const { distance } = scene.pointer;
      scene.pointer = null;
      if (distance > 4) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const position = [(event.clientX - rect.left) * 600 / rect.width, (event.clientY - rect.top) * 600 / rect.height];
      if (Math.hypot(position[0] - 300, position[1] - 300) > 260) return;
      const point = scene.projection.invert(position);
      const feature = scene.features.find(f => scene.codes[f.id] && d3.geoContains(f, point));
      if (feature) {
        this.spinning = false;
        this.$emit('select', scene.codes[feature.id]);
      }
    },
  },
};
