// Peel — map canvas renderer + interaction
(function () {
  const P = PROJ, D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const CONT = { Africa: '#dcb673', Asia: '#d39f7a', Europe: '#c9b88d', 'North America': '#b5c488', 'South America': '#8fbb9b', Oceania: '#cfa9a2', Antarctica: '#e8e4da', 'Seven seas (open ocean)': '#e8e4da' };
  const SHADE = [0, -7, 6, -3, 9];
  function shade(hex, d) { const n = parseInt(hex.slice(1), 16); const c = (k) => Math.max(0, Math.min(255, ((n >> k) & 255) + d)); return `rgb(${c(16)},${c(8)},${c(0)})`; }
  const shoelace = (poly) => { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]); return a / 2; };

  const CITIES = [
    ['London', -0.13, 51.5], ['New York', -74, 40.7], ['Tokyo', 139.7, 35.7], ['Sydney', 151.2, -33.9], ['Cape Town', 18.4, -33.9], ['Rio', -43.2, -22.9],
    ['Reykjavik', -21.9, 64.1], ['Moscow', 37.6, 55.8], ['Beijing', 116.4, 39.9], ['Delhi', 77.2, 28.6], ['Nairobi', 36.8, -1.3], ['Lima', -77, -12],
    ['Los Angeles', -118.2, 34], ['Honolulu', -157.9, 21.3], ['Anchorage', -149.9, 61.2], ['Singapore', 103.8, 1.35], ['Cairo', 31.2, 30], ['Mexico City', -99.1, 19.4],
    ['Buenos Aires', -58.4, -34.6], ['Auckland', 174.8, -36.9], ['Dubai', 55.3, 25.2], ['Lagos', 3.4, 6.5], ['Santiago', -70.7, -33.4], ['Perth', 115.9, -32]
  ];

  class MapView {
    constructor(cv) {
      this.cv = cv; this.ctx = cv.getContext('2d');
      this.cfg = P.defaults('wintri'); this.turn = 0; this.zoom = 1; this.pan = [0, 0];
      this.opt = { land: true, grat: true, tissot: false, heat: 'none', tissotStep: 30, tissotR: 7, borders: true, labels: false, oceanTint: true };
      this.hl = null; this.dim = null; this.focusVecs = null; this.routes = []; this.ghosts = []; this.hover = -1; this.pins = [];
      this.tool = 'rotate'; this.onChange = null; this.onHover = null; this.onClick = null; this.onGhost = null;
      this.countries = window.COUNTRIES; this._sigmaKey = ''; this.sigma = 1; this.paths = [];
      this.rafPending = false;
      this.cache = new Map();
      this.bind();
      new ResizeObserver(() => this.resize()).observe(cv.parentElement);
      this.resize();
    }
    resize() {
      const r = this.cv.parentElement.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      this.W = Math.max(100, r.width); this.H = Math.max(100, r.height);
      this.cv.width = this.W * dpr; this.cv.height = this.H * dpr; this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
      this.dpr = dpr; this.draw();
    }
    redraw() { if (this.rafPending) return; this.rafPending = true; requestAnimationFrame(() => { this.rafPending = false; this.draw(); }); }
    setCfg(c) { this.cfg = Object.assign({}, c); this.redraw(); }

    // ---- geometry ----
    tr(p) { const k = this.turn & 3; let x = p[0], y = p[1]; for (let i = 0; i < k; i++) { const t = x; x = -y; y = t; } return [x, y]; }
    itr(x, y) { const k = this.turn & 3; for (let i = 0; i < k; i++) { const t = y; y = -x; x = t; } return [x, y]; }
    scr(p) { const q = this.tr(p); return [this.cx + (q[0] - this.bx) * this.sc, this.cy - (q[1] - this.by) * this.sc]; }
    layout(M) {
      this.M = M; const out = P.outline(M).map((p) => this.tr(p));
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const feed = (pts) => { for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } };
      this.outPts = out;
      if (this.focusVecs && this.focusOn) {
        const pts = []; for (const v of this.focusVecs) { const p = M.vec(v[0], v[1], v[2], false); if (p) pts.push(this.tr(p)); }
        if (pts.length) { feed(pts); const mx = (x1 - x0) * 0.12 + 1e-6, my = (y1 - y0) * 0.12 + 1e-6; x0 -= mx; x1 += mx; y0 -= my; y1 += my; } else feed(out);
      } else feed(out);
      const m = 18, bw = Math.max(1e-6, x1 - x0), bh = Math.max(1e-6, y1 - y0);
      this.sc0 = Math.min((this.W - 2 * m) / bw, (this.H - 2 * m) / bh);
      this.sc = this.sc0 * this.zoom; this.bx = (x0 + x1) / 2 - this.pan[0] / this.sc; this.by = (y0 + y1) / 2 + this.pan[1] / this.sc;
      this.cx = this.W / 2; this.cy = this.H / 2;
    }
    pathOf(polys, rim) {
      const p = new Path2D();
      if (rim) { const r = P.outline(this.M); this.polyTo(p, r.map((q) => this.scr(q))); }
      for (const poly of polys) this.polyTo(p, poly.map((q) => this.scr(q)));
      return p;
    }
    polyTo(p, pts) { if (!pts.length) return; p.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]); p.closePath(); }
    countryPath(c, rings, MM) {
      const polys = []; let rim = false;
      for (const r of rings) { const o = P.ringPaths(MM || this.M, r); for (const q of o.polys) polys.push(q); if (o.rim) rim = true; }
      return { polys, rim };
    }
    mapArea(polys) { let a = 0; for (const p of polys) a += Math.abs(shoelace(p)) * (p.length ? 1 : 0); return a; }
    sigmaNow() {
      const k = JSON.stringify(this.cfg); if (k === this._sigmaKey) return this.sigma;
      const S = this.sphereSamples || (this.sphereSamples = P.fib(500).map((v) => ({ v, w: 1 })));
      const m = P.measure(P.make(this.cfg), S); this.sigma = m.sigma || 1; this._sigmaKey = k; this.stats = m; return this.sigma;
    }

    // ---- draw ----
    draw() {
      const ctx = this.ctx; if (!this.W) return;
      const M = P.make(this.cfg); this.layout(M); this.sigmaNow();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.W, this.H);
      // paper outside
      const outS = this.outPts.map((p) => [this.cx + (p[0] - this.bx) * this.sc, this.cy - (p[1] - this.by) * this.sc]);
      const op = new Path2D(); this.polyTo(op, outS);
      ctx.save(); ctx.fillStyle = '#d9e6e3'; ctx.fill(op); ctx.clip(op);
      if (this.opt.heat !== 'none') this.drawHeat(M);
      if (this.opt.grat) this.drawGrat(M);
      if (this.opt.land) this.drawLand(M);
      if (this.overlay) this.drawOverlay(M);
      if (this.opt.grat && this.opt.gratTop) this.drawGrat(M);
      if (this.opt.tissot) this.drawTissot(M);
      this.drawGhosts(M);
      this.drawRoutes(M);
      ctx.restore();
      ctx.lineWidth = 2; ctx.strokeStyle = '#2c3d44'; ctx.stroke(op);
      this.drawPins(M);
    }
    drawHeat(M) {
      const ctx = this.ctx, st = this.dragging ? 6 : 3, sg = this.sigma, mode = this.opt.heat;
      const cell = (la, lo) => P.toVec(lo, la);
      for (let la = -90; la < 90; la += st) {
        for (let lo = -180; lo < 180; lo += st) {
          const c = P.toVec(lo + st / 2, la + st / 2), J = P.jac(M, c); if (!J) continue;
          const q = [[lo, la], [lo + st, la], [lo + st, la + st], [lo, la + st]].map((p) => { const v = P.toVec(p[0], p[1]); const r = M.vec(v[0], v[1], v[2], false); return r && this.scr(r); });
          if (q.some((x) => !x)) continue;
          if (M.base.gore) { const ks = [[lo, la], [lo + st, la], [lo + st, la + st], [lo, la + st]].map((p) => { const w = P.toVec(p[0] + (p[0] === lo ? 0.01 : -0.01), p[1]); return M.gk(w[0], w[1], w[2]); }); if (ks.some((k) => k !== ks[0])) continue; }
          const lim = Math.max(8, 0.06 * this.W); let bad = false; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > lim * st / 3) bad = true; }
          if (bad) continue;
          ctx.fillStyle = this.heatColor(J, sg, mode);
          ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.6; ctx.stroke();
        }
      }
    }
    heatColor(J, sg, mode) {
      if (mode === 'area') {
        const l = Math.log(J.a * J.b / (sg * sg)), t = Math.max(-1, Math.min(1, l / 1.4));
        if (t < 0) { const k = -t; return `rgb(${Math.round(236 - 150 * k)},${Math.round(232 - 90 * k)},${Math.round(218 + 10 * k)})`; }
        return `rgb(${Math.round(236 + 8 * t)},${Math.round(232 - 150 * t)},${Math.round(218 - 160 * t)})`;
      }
      if (mode === 'angle') {
        const om = 2 * Math.asin(Math.min(1, Math.max(0, (J.a - J.b) / (J.a + J.b)))) * R2D, t = Math.min(1, om / 70);
        return `rgb(${Math.round(240 - 60 * t)},${Math.round(236 - 190 * t)},${Math.round(215 - 150 * t)})`;
      }
      const l = Math.log(J.a / sg), t = Math.max(0, Math.min(1, l / 1.5)); // max-scale
      return `rgb(${Math.round(240 - 100 * t)},${Math.round(236 - 160 * t)},${Math.round(215 - 100 * t)})`;
    }
    drawGrat(M) {
      const ctx = this.ctx, lines = [];
      const step = this.opt.gratStep || 15;
      for (let lon = -180; lon < 180; lon += step) { const v = []; for (let la = -90; la <= 90; la += 1.5) v.push(P.toVec(lon, la)); lines.push({ v, major: lon === 0 }); }
      for (let la = -90 + step; la < 90; la += step) { const v = []; for (let lo = -180; lo <= 180; lo += 1.5) v.push(P.toVec(lo, la)); lines.push({ v, major: la === 0 }); }
      ctx.lineJoin = 'round';
      for (const l of lines) {
        const segs = P.linePaths(M, l.v);
        ctx.beginPath();
        for (const s of segs) { const p0 = this.scr(s[0]); ctx.moveTo(p0[0], p0[1]); for (let i = 1; i < s.length; i++) { const p = this.scr(s[i]); ctx.lineTo(p[0], p[1]); } }
        ctx.strokeStyle = l.major ? 'rgba(52,70,78,.55)' : 'rgba(52,70,78,.25)'; ctx.lineWidth = l.major ? 1.1 : 0.7; ctx.stroke();
      }
    }
    drawLand(M) {
      const ctx = this.ctx; this.paths = [];
      const hl = this.hl, dim = this.dim;
      const heat = this.opt.heat !== 'none';
      for (let i = 0; i < this.countries.length; i++) {
        const c = this.countries[i], o = this.countryPath(c, c.r), path = this.pathOf(o.polys, o.rim);
        this.paths.push({ path, rim: o.rim, polys: o.polys });
        const isHl = hl && (hl.has(c.a) || hl.has(c.n)), faded = hl && !isHl;
        let col = CONT[c.c] || '#d6c9a8';
        if (this.hlCols && isHl) col = this.hlCols[0] === c.a ? '#d0653c' : '#3a96a5';
        if (heat) ctx.globalAlpha = 0.42; else ctx.globalAlpha = faded ? 0.38 : 1;
        ctx.fillStyle = shade(col, SHADE[i % 5]); ctx.fill(path, o.rim ? 'evenodd' : 'nonzero');
        ctx.globalAlpha = 1;
        if (this.opt.borders) { ctx.strokeStyle = isHl ? '#8a3b1d' : 'rgba(80,60,36,.55)'; ctx.lineWidth = isHl ? 1.6 : 0.6; ctx.stroke(path); }
        if (i === this.hover) { ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fill(path, o.rim ? 'evenodd' : 'nonzero'); ctx.strokeStyle = '#2c3d44'; ctx.lineWidth = 1.6; ctx.stroke(path); }
      }
    }
    drawOverlay(M) {
      const ctx = this.ctx, c2 = Object.assign(P.defaults(this.overlay), { lon: this.cfg.lon, lat: this.cfg.lat, roll: this.cfg.roll });
      if (P.T[this.overlay].fam === 'az') c2.roll = 0;
      const M2 = P.make(c2), S = this.sphereSamples || (this.sphereSamples = P.fib(500).map((v) => ({ v, w: 1 })));
      const k2 = this._ovKey !== JSON.stringify(c2) ? (this._ovKey = JSON.stringify(c2), this._ovSig = P.measure(M2, S).sigma || 1) : this._ovSig;
      const f = this.sigma / k2, save = this.scr;
      ctx.save(); ctx.fillStyle = 'rgba(190,35,15,.34)'; ctx.strokeStyle = 'rgba(120,20,8,.8)'; ctx.lineWidth = 0.8;
      for (const c of this.countries) {
        const o = this.countryPath(c, c.r, M2), p = new Path2D();
        for (const poly of o.polys) this.polyTo(p, poly.map((q) => this.scr([q[0] * f, q[1] * f])));
        ctx.fill(p, o.rim ? 'evenodd' : 'nonzero'); ctx.stroke(p);
      }
      ctx.restore();
    }
    drawTissot(M) {
      const ctx = this.ctx, st = this.opt.tissotStep, r = this.opt.tissotR * D2R;
      const lim = 0.3 * this.W;
      for (let la = -90 + st / 2 * (90 % st === 0 ? 0 : 1); la <= 90; la += st) {
        const la0 = Math.max(-84, Math.min(84, la));
        const dl = st / Math.max(0.3, Math.cos(la0 * D2R)) > 100 ? 360 : st;
        const g = M.base.gore, los = [];
        if (g) { const wd = g.w * R2D, m = Math.max(1, Math.round(wd / st)); for (let k = 0; k < g.n; k++) for (let j = 0; j < m; j++) los.push(-180 + k * wd + wd / 2 + (j - (m - 1) / 2) * (wd / m) * 0.9 + this.cfg.lon); }
        else for (let lo = -180; lo < 180; lo += (Math.abs(la0) > 70 ? st * 2 : st)) los.push(lo);
        for (const lo of los) {
          const c = P.toVec(lo, la0); let ex = -c[1], ey = c[0], ez = 0; const n = Math.hypot(ex, ey) || 1; ex /= n; ey /= n;
          const nx = c[1] * ez - c[2] * ey, ny = c[2] * ex - c[0] * ez, nz = c[0] * ey - c[1] * ex;
          const pts = []; let ok = true;
          for (let k = 0; k < 40; k++) {
            const a = k / 40 * 2 * Math.PI, ca = Math.cos(a) * Math.sin(r), sa = Math.sin(a) * Math.sin(r), cr = Math.cos(r);
            const x = c[0] * cr + ca * ex + sa * nx, y = c[1] * cr + ca * ey + sa * ny, z = c[2] * cr + ca * ez + sa * nz;
            const p = M.vec(x, y, z, false); if (!p) { ok = false; break; } pts.push(this.scr(p));
          }
          if (!ok) continue;
          if (M.base.gore) { const g0 = M.gk(c[0], c[1], c[2]); let diff = false; for (let k = 0; k < 40; k++) { const a = k / 40 * 2 * Math.PI, ca = Math.cos(a) * Math.sin(r), sa = Math.sin(a) * Math.sin(r), cr = Math.cos(r); if (M.gk(c[0] * cr + ca * ex + sa * nx, c[1] * cr + ca * ey + sa * ny, c[2] * cr + ca * ez + sa * nz) !== g0) { diff = true; break; } } if (diff) continue; }
          const cc = M.vec(c[0], c[1], c[2], false); if (!cc) continue; const cs = this.scr(cc);
          let mx = 0; for (const p of pts) mx = Math.max(mx, Math.hypot(p[0] - cs[0], p[1] - cs[1])); if (mx > lim * 0.4) continue;
          ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath();
          ctx.fillStyle = 'rgba(200,60,34,.38)'; ctx.fill(); ctx.strokeStyle = 'rgba(150,35,18,.9)'; ctx.lineWidth = 1; ctx.stroke();
        }
      }
    }
    drawGhosts(M) {
      const ctx = this.ctx;
      for (const g of this.ghosts) {
        const rings = g.rings, o = this.countryPath(null, rings), path = this.pathOf(o.polys, o.rim);
        g.path = path; g.area = this.mapArea(o.polys); g.rim = o.rim;
        ctx.globalAlpha = 0.78; ctx.fillStyle = g.col || '#d8553a'; ctx.fill(path, o.rim ? 'evenodd' : 'nonzero'); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#6a1f10'; ctx.lineWidth = 1.4; ctx.stroke(path);
      }
    }
    drawRoutes(M) {
      const ctx = this.ctx;
      for (const l of this.extraLines || []) {
        const segs = P.linePaths(M, l.v); ctx.beginPath();
        for (const s of segs) { const p0 = this.scr(s[0]); ctx.moveTo(p0[0], p0[1]); for (let i = 1; i < s.length; i++) { const p = this.scr(s[i]); ctx.lineTo(p[0], p[1]); } }
        ctx.setLineDash([6, 4]); ctx.strokeStyle = l.col; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      }
      for (const r of this.routes) {
        const drawLine = (vecs, col, dash) => {
          const segs = P.linePaths(M, vecs); ctx.beginPath();
          for (const s of segs) { const p0 = this.scr(s[0]); ctx.moveTo(p0[0], p0[1]); for (let i = 1; i < s.length; i++) { const p = this.scr(s[i]); ctx.lineTo(p[0], p[1]); } }
          ctx.setLineDash(dash); ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.stroke(); ctx.setLineDash([]);
        };
        drawLine(r.rhumb, '#e07a1f', [7, 5]); drawLine(r.gc, '#0d6b78', []);
      }
    }
    drawPins(M) {
      const ctx = this.ctx; ctx.font = '600 12px Georgia, serif'; ctx.textBaseline = 'middle';
      for (const p of this.pins) {
        const v = P.toVec(p[1], p[2]), xy = M.vec(v[0], v[1], v[2], false); if (!xy) continue; const s = this.scr(xy);
        ctx.beginPath(); ctx.arc(s[0], s[1], 4.5, 0, 7); ctx.fillStyle = '#1b2b33'; ctx.fill(); ctx.strokeStyle = '#f6efd9'; ctx.lineWidth = 1.5; ctx.stroke();
        const tw = ctx.measureText(p[0]).width, W = this.W, left = s[0] + 8 + tw > W - 4; ctx.textAlign = left ? 'right' : 'left'; const lx = left ? s[0] - 8 : s[0] + 8;
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(246,239,217,.9)'; ctx.strokeText(p[0], lx, s[1]); ctx.fillStyle = '#1b2b33'; ctx.fillText(p[0], lx, s[1]); ctx.textAlign = 'left';
      }
    }

    // ---- inversion ----
    invert(sx, sy) {
      const M = this.M; let best = null, bd = 1e18;
      for (let la = -87; la <= 87; la += 3) for (let lo = -180; lo < 180; lo += 3) {
        const p = M.ll(lo, la, false); if (!p) continue; const s = this.scr(p), d = (s[0] - sx) ** 2 + (s[1] - sy) ** 2; if (d < bd) { bd = d; best = [lo, la]; }
      }
      if (!best) return null; let [lo, la] = best;
      for (let it = 0; it < 6; it++) {
        const f = (a, b) => { const p = M.ll(a, b, false); return p && this.scr(p); };
        const s0 = f(lo, la), sa = f(lo + 0.05, la), sb = f(lo, la + 0.05); if (!s0 || !sa || !sb) break;
        const j11 = (sa[0] - s0[0]) / 0.05, j21 = (sa[1] - s0[1]) / 0.05, j12 = (sb[0] - s0[0]) / 0.05, j22 = (sb[1] - s0[1]) / 0.05;
        const det = j11 * j22 - j12 * j21; if (Math.abs(det) < 1e-9) break;
        const ex = sx - s0[0], ey = sy - s0[1];
        lo += (j22 * ex - j12 * ey) / det; la += (-j21 * ex + j11 * ey) / det; la = Math.max(-89.9, Math.min(89.9, la));
        while (lo > 180) lo -= 360; while (lo < -180) lo += 360;
      }
      const fin = M.ll(lo, la, false); if (!fin) return null; const fs = this.scr(fin);
      if (Math.hypot(fs[0] - sx, fs[1] - sy) > 8) return null;
      return [lo, la];
    }
    countryAt(sx, sy) {
      const ctx = this.ctx;
      for (let i = this.paths.length - 1; i >= 0; i--) { const p = this.paths[i]; if (ctx.isPointInPath(p.path, sx * this.dpr, sy * this.dpr, p.rim ? 'evenodd' : 'nonzero')) return i; }
      return -1;
    }
    ghostAt(sx, sy) {
      for (let i = this.ghosts.length - 1; i >= 0; i--) { const g = this.ghosts[i]; if (g.path && this.ctx.isPointInPath(g.path, sx * this.dpr, sy * this.dpr, g.rim ? 'evenodd' : 'nonzero')) return i; }
      return -1;
    }
    addGhost(ci) {
      const c = this.countries[ci], cen = P.centroid(c.r);
      const g = { ci, from: cen, target: cen, rings: c.r, col: ['#d8553a', '#2d7f8c', '#8a5bb0', '#c79a1e'][this.ghosts.length % 4] };
      this.ghosts.push(g); return g;
    }
    moveGhost(g, ll) {
      const to = P.toVec(ll[0], ll[1]); g.target = to; const c = this.countries[g.ci];
      g.rings = c.r.map((r) => P.rotateTo(r, g.from, to));
    }

    // ---- input ----
    bind() {
      const cv = this.cv; let st = null;
      cv.style.touchAction = 'none';
      cv.addEventListener('pointerdown', (e) => {
        cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        st = { x, y, x0: x, y0: y, moved: false, ghost: null, shift: e.shiftKey };
        if (this.tool === 'slide') {
          let gi = this.ghostAt(x, y);
          if (gi >= 0) st.ghost = this.ghosts[gi];
          else { const ci = this.countryAt(x, y); if (ci >= 0) { if (this.ghosts.length >= 4) this.ghosts.shift(); st.ghost = this.addGhost(ci); st.fresh = true; } }
        }
      });
      cv.addEventListener('pointermove', (e) => {
        const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (!st) { const h = this.countryAt(x, y); if (h !== this.hover) { this.hover = h; this.redraw(); } if (this.onHover) this.onHover(h, x, y); return; }
        const dx = x - st.x, dy = y - st.y; if (Math.hypot(x - st.x0, y - st.y0) > 3) st.moved = true;
        if (!st.moved) return;
        if (st.ghost) { const ll = this.invert(x, y); if (ll) { this.moveGhost(st.ghost, ll); this.redraw(); if (this.onGhost) this.onGhost(); } }
        else if (this.tool === 'pan' || e.buttons === 2) { this.pan[0] += dx; this.pan[1] += dy; this.redraw(); }
        else if (this.freeze) { /* no rotate */ } else {
          this.dragging = true; const m = this.itr(dx, -dy); const k = R2D / this.sc;
          const c = Object.assign({}, this.cfg), az = this.M.t.fam === 'az';
          c.lon -= m[0] * k / (az ? 1 : 1); while (c.lon > 180) c.lon -= 360; while (c.lon < -180) c.lon += 360;
          if (az || e.shiftKey) c.lat = Math.max(-90, Math.min(90, c.lat - m[1] * k * (az ? 1 : 0.7)));
          this.cfg = c; this.redraw(); if (this.onChange) this.onChange(c, true);
        }
        st.x = x; st.y = y;
      });
      const up = (e) => {
        if (!st) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (!st.moved) { if (st.fresh && st.ghost) { this.ghosts.pop(); } const ci = this.countryAt(x, y); if (this.onClick) this.onClick(ci, x, y); }
        this.dragging = false; st = null; this.redraw(); if (this.onChange) this.onChange(this.cfg, false);
      };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('pointerleave', () => { if (this.hover !== -1 && !st) { this.hover = -1; this.redraw(); if (this.onHover) this.onHover(-1); } });
      cv.addEventListener('contextmenu', (e) => e.preventDefault());
      cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
      cv.addEventListener('dblclick', () => { this.zoom = 1; this.pan = [0, 0]; this.redraw(); });
    }
    zoomBy(f) { this.zoom = Math.max(0.6, Math.min(12, this.zoom * f)); if (this.zoom < 1.02 && this.zoom > 0.98) { this.zoom = 1; } this.redraw(); }
  }

  // great-circle & rhumb route
  function makeRoute(a, b) {
    const va = P.toVec(a[1], a[2]), vb = P.toVec(b[1], b[2]);
    return { a, b, gc: P.gc(va, vb, 120), rhumb: P.rhumb(a[1], a[2], b[1], b[2], 120), dGC: P.gcDist(va, vb), dRH: P.rhumbDist(a[1], a[2], b[1], b[2]) };
  }
  window.MapView = MapView; window.CITIES = CITIES; window.makeRoute = makeRoute; window.shoelace = shoelace; window.CONTCOL = CONT;
})();
