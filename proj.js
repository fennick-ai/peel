// Peel — projection engine. Works in browser (window.PROJ) and node (module.exports).
(function (root) {
  const D2R = Math.PI / 180, R2D = 180 / Math.PI, PI = Math.PI, H = PI / 2;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  // ---------- Robinson table (Catmull-Rom between 5° rows) ----------
  const RPL = [1.0, 0.9986, 0.9954, 0.99, 0.9822, 0.973, 0.96, 0.9427, 0.9216, 0.8962, 0.8679, 0.835, 0.7986, 0.7597, 0.7186, 0.6732, 0.6213, 0.5722, 0.5322];
  const RPD = [0.0, 0.062, 0.124, 0.186, 0.248, 0.31, 0.372, 0.434, 0.4958, 0.5571, 0.6176, 0.6769, 0.7346, 0.7903, 0.8435, 0.8936, 0.9394, 0.9761, 1.0];
  function cr(t, p0, p1, p2, p3) {
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  }
  function robTab(tab, a) { // a in degrees >=0
    let i = Math.min(17, Math.floor(a / 5)), t = a / 5 - i;
    const g = (k) => tab[clamp(k, 0, 18)];
    // mirror at the equator for the lower neighbour so the curve is even
    const lo = i === 0 ? (tab === RPL ? tab[1] : -tab[1]) : g(i - 1);
    return cr(t, lo, g(i), g(i + 1), g(i + 2 > 18 ? 18 : i + 2));
  }

  // ---------- helpers ----------
  function solveMoll(phi) {
    if (Math.abs(phi) >= H - 1e-9) return phi > 0 ? H : -H;
    let th = phi;
    for (let i = 0; i < 30; i++) {
      const d = (2 * th + Math.sin(2 * th) - PI * Math.sin(phi)) / (2 + 2 * Math.cos(2 * th));
      th -= d; if (Math.abs(d) < 1e-12) break;
    }
    return th;
  }
  function solveEck4(phi) {
    let th = phi / 2; const tgt = (2 + H) * Math.sin(phi);
    for (let i = 0; i < 30; i++) {
      const f = th + Math.sin(th) * Math.cos(th) + 2 * Math.sin(th) - tgt;
      const fp = 1 + Math.cos(2 * th) + 2 * Math.cos(th);
      const d = f / (fp || 1e-9); th -= d; if (Math.abs(d) < 1e-12) break;
    }
    return th;
  }
  const sinc = (a) => (a < 1e-9 ? 1 : Math.sin(a) / a);

  // ---------- projection table ----------
  // mk(p) -> f(lam,phi) in radians (base frame, centre at 0,0) returning [x,y] | null
  const T = {};
  function add(id, o) { o.id = id; T[id] = o; }

  add('equirect', {
    name: 'Equirectangular', fam: 'cyl', year: 'c. 100 AD', who: 'Marinus of Tyre',
    flags: {}, par: 'phi1', parDef: 0, parName: 'Standard parallel',
    blurb: 'Longitude and latitude used directly as x and y. Trivial to compute, so GIS software defaults to it. Distances along every meridian are true; everything else is stretched sideways towards the poles.',
    mk: (c) => { const k = Math.cos(c.phi1 * D2R); return (l, p) => [l * k, p]; }
  });
  add('cea', {
    name: 'Cylindrical equal-area', fam: 'cyl', year: '1772', who: 'Lambert; Gall–Peters at 45°',
    flags: { equalArea: true }, par: 'phi1', parDef: 45, parName: 'Standard parallel',
    blurb: 'Wrap a cylinder round the globe and project horizontally. Area is exact everywhere, at the price of shapes squashed flat near the equator and stretched tall at the poles. The standard parallel slides the damage around: 0° is Lambert, 30° Behrmann, 37.5° Hobo–Dyer, 45° Gall–Peters.',
    mk: (c) => { const k = Math.cos(c.phi1 * D2R); return (l, p) => [l * k, Math.sin(p) / k]; }
  });
  add('mercator', {
    name: 'Mercator', fam: 'cyl', year: '1569', who: 'Gerardus Mercator',
    flags: { conformal: true, rhumb: true }, latLim: 85 * D2R,
    blurb: 'Angles are exact everywhere, so a line of constant compass bearing is a straight line. That made it the sailor’s chart for four centuries. The cost: scale blows up towards the poles (it cannot show them at all), so Greenland looks as big as Africa.',
    mk: () => (l, p) => [l, Math.log(Math.tan(PI / 4 + p / 2))]
  });
  add('miller', {
    name: 'Miller cylindrical', fam: 'cyl', year: '1942', who: 'Osborn Maitland Miller',
    flags: {}, latLim: 88 * D2R,
    blurb: 'A Mercator that has been tamed: latitudes are squeezed by 0.8 before the Mercator formula, so the poles fit on the page. Neither conformal nor equal-area, but pleasant for a wall map.',
    mk: () => (l, p) => [l, 1.25 * Math.log(Math.tan(PI / 4 + 0.4 * p))]
  });
  add('sinusoidal', {
    name: 'Sinusoidal', fam: 'pseudo', year: '1570s', who: 'Sanson, Flamsteed',
    flags: { equalArea: true },
    blurb: 'Every parallel is true to scale and every meridian a sine curve. Equal-area and wonderfully easy to draw by hand, but the edges are badly sheared. It looks like a leaf.',
    mk: () => (l, p) => [l * Math.cos(p), p]
  });
  add('mollweide', {
    name: 'Mollweide', fam: 'pseudo', year: '1805', who: 'Karl Mollweide',
    flags: { equalArea: true },
    blurb: 'An equal-area ellipse twice as wide as it is tall. Needs an iteration to place each latitude. A fine choice when you want to show distributions without cutting continents.',
    mk: () => (l, p) => { const t = solveMoll(p); return [(2 * Math.SQRT2 / PI) * l * Math.cos(t), Math.SQRT2 * Math.sin(t)]; }
  });
  add('eckert4', {
    name: 'Eckert IV', fam: 'pseudo', year: '1906', who: 'Max Eckert-Greifendorff',
    flags: { equalArea: true },
    blurb: 'Equal-area, with poles drawn as lines half the equator’s length so the high latitudes are less squashed than in Mollweide.',
    mk: () => { const cx = 2 / Math.sqrt(PI * (4 + PI)), cy = 2 * Math.sqrt(PI / (4 + PI)); return (l, p) => { const t = solveEck4(p); return [cx * l * (1 + Math.cos(t)), cy * Math.sin(t)]; }; }
  });
  add('equalearth', {
    name: 'Equal Earth', fam: 'pseudo', year: '2018', who: 'Šavrič, Patterson, Jenny',
    flags: { equalArea: true },
    blurb: 'A very recent equal-area map built as an answer to Gall–Peters: the curved sides look natural, and the shapes are friendlier than Mollweide’s at the poles.',
    mk: () => { const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2; return (l, p) => { const t = Math.asin(M * Math.sin(p)), t2 = t * t, t6 = t2 * t2 * t2; return [(2 * Math.sqrt(3) * l * Math.cos(t)) / (3 * (9 * A4 * t6 * t2 + 7 * A3 * t6 + 3 * A2 * t2 + A1)), t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))]; }; }
  });
  add('hammer', {
    name: 'Hammer', fam: 'pseudo', year: '1892', who: 'Ernst von Hammer',
    flags: { equalArea: true },
    blurb: 'The equal-area ellipse that treats the whole globe as one lens: meridians and parallels both curve. Less shear at the edge than sinusoidal, and the oval is a pleasure to look at.',
    mk: () => (l, p) => { const z = Math.sqrt(1 + Math.cos(p) * Math.cos(l / 2)); return [2 * Math.SQRT2 * Math.cos(p) * Math.sin(l / 2) / z, Math.SQRT2 * Math.sin(p) / z]; }
  });
  add('robinson', {
    name: 'Robinson', fam: 'pseudo', year: '1963', who: 'Arthur H. Robinson',
    flags: {}, blurb: 'Not defined by a formula but by a table of numbers chosen by eye so the world “looked right”. National Geographic used it for decades. Nothing is exact but nothing is awful.',
    mk: () => (l, p) => { const a = Math.abs(p) * R2D, s = p < 0 ? -1 : 1; return [0.8487 * robTab(RPL, a) * l, 1.3523 * robTab(RPD, a) * s]; }
  });
  add('naturalearth', {
    name: 'Natural Earth', fam: 'pseudo', year: '2007', who: 'Tom Patterson, Savric',
    flags: {}, blurb: 'A polynomial compromise designed for beautiful small-scale maps: slightly flattened poles, gently curving meridians.',
    mk: () => (l, p) => { const p2 = p * p, p4 = p2 * p2; return [l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))), p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)))]; }
  });
  add('kav7', {
    name: 'Kavrayskiy VII', fam: 'pseudo', year: '1939', who: 'Vladimir Kavrayskiy',
    flags: {}, blurb: 'A Soviet-era compromise that kept parallels evenly spaced. Standard in Russian atlases; it keeps the north looking fat enough to be proud of.',
    mk: () => (l, p) => [1.5 * l * Math.sqrt(1 / 3 - (p / PI) * (p / PI)), p]
  });
  add('wintri', {
    name: 'Winkel tripel', fam: 'pseudo', year: '1921', who: 'Oswald Winkel',
    flags: {}, blurb: '“Triple” because it minimises three kinds of error — area, angle and distance — at once. National Geographic switched to it in 1998 and it is hard to beat as a general world map.',
    mk: () => { const k = 2 / PI; return (l, p) => { const a = Math.acos(clamp(Math.cos(p) * Math.cos(l / 2), -1, 1)), s = sinc(a); return [(l * k + 2 * Math.cos(p) * Math.sin(l / 2) / s) / 2, (p + Math.sin(p) / s) / 2]; }; }
  });
  // interrupted gores: n lobes, each a pseudocylindrical map with its own central meridian
  function goreMk(basef) {
    return (c) => {
      const n = Math.max(1, Math.round(c.phi1 || 1)), w = 2 * PI / n, gw = 2 * basef(w / 2, 0)[0];
      const baseK = (k, l, p) => { const r = basef(l - (-PI + (k + 0.5) * w), p); return [r[0] + (k - (n - 1) / 2) * gw, r[1]]; };
      const kOf = (l) => Math.max(0, Math.min(n - 1, Math.floor((l + PI) / w)));
      const f = (l, p) => baseK(kOf(l), l, p);
      f.gore = { n, w, gw, basef, baseK, kOf };
      return f;
    };
  }
  add('gsin', {
    name: 'Interrupted sinusoidal (gores)', fam: 'gore', year: '1570s', who: 'Cossin; Flamsteed',
    flags: { equalArea: true }, par: 'n', parDef: 12,
    blurb: 'Cut the globe along meridians into gores, like the peel of an orange, and lay each flat on its own. Slice into more gores and the distortion melts away — at the cost of tearing the oceans. Twelve gores is a classic globe-maker\u2019s sheet; one gore is the ordinary sinusoidal.',
    mk: goreMk((l, p) => [l * Math.cos(p), p])
  });
  add('gmoll', {
    name: 'Interrupted Mollweide (gores)', fam: 'gore', year: '1923', who: 'after Goode',
    flags: { equalArea: true }, par: 'n', parDef: 3,
    blurb: 'The Mollweide ellipse cut into lobes, each with its own central meridian. Three lobes keep the Atlantic or the Pacific whole while untwisting the continents; the Goode homolosine family builds on exactly this idea.',
    mk: goreMk((l, p) => { const t = solveMoll(p); return [(2 * Math.SQRT2 / PI) * l * Math.cos(t), Math.SQRT2 * Math.sin(t)]; })
  });
  // azimuthal: rho(c)
  const AZ = (id, name, year, who, flags, blurb, rho, cmaxDeg) => add(id, {
    name, fam: 'az', year, who, flags, blurb, rho, cmax: cmaxDeg * D2R,
    mk: () => (l, p) => {
      const cc = Math.cos(p) * Math.cos(l), c = Math.acos(clamp(cc, -1, 1));
      if (c > cmaxDeg * D2R + 1e-9) return null;
      const s = Math.sin(c), r = rho(c), k = s < 1e-9 ? 1 : r / s;
      return [k * Math.cos(p) * Math.sin(l), k * Math.sin(p)];
    }
  });
  AZ('ortho', 'Orthographic', 'c. 150 BC', 'Hipparchus', {}, 'The globe as seen from infinitely far away. Only one hemisphere is visible and the edges crush together, but it looks exactly like a photograph of Earth.', (c) => Math.sin(c), 90);
  AZ('stereo', 'Stereographic', 'c. 150 BC', 'Hipparchus', { conformal: true }, 'Project from the antipode onto a plane. Conformal, and every circle on the globe stays a circle on the map. Areas blow up away from the centre — the far side would be infinite.', (c) => 2 * Math.tan(c / 2), 150);
  AZ('aeqd', 'Azimuthal equidistant', 'c. 1500', 'Guillaume Postel', { aeqd: true }, 'Distances and bearings from the centre are exact. The UN flag shows the world this way, centred on the North Pole. Radio operators use it centred on their own station.', (c) => c, 180);
  AZ('laea', 'Lambert azimuthal equal-area', '1772', 'Johann Lambert', { equalArea: true }, 'Equal-area and centred wherever you like, with the whole sphere fitting in a disc. The European Union uses it (EPSG:3035) for its statistics.', (c) => 2 * Math.sin(c / 2), 180);
  AZ('gnomonic', 'Gnomonic', 'c. 600 BC', 'Thales', { gnomonic: true }, 'Every great circle — the shortest route between two points — is a straight line. Pilots use it to plan; then they transfer the route to a Mercator chart. Only part of a hemisphere fits, and the edges are wildly stretched.', (c) => Math.tan(c), 80);
  // conic family
  function conicN(c) {
    return null;
  }
  add('lcc', {
    name: 'Lambert conformal conic', fam: 'conic', year: '1772', who: 'Johann Lambert',
    flags: { conformal: true }, par: 'two', latLim: [-80, 85],
    blurb: 'A cone laid over the globe, cutting it along two standard parallels. Conformal, with little distortion along the band between them — which is why it is the standard for aeronautical charts and for mid-latitude countries.',
    mk: (c) => {
      let f1 = c.phi1 * D2R, f2 = c.phi2 * D2R; const tn = (f) => Math.tan(PI / 4 + f / 2);
      let n = Math.abs(f1 - f2) < 1e-6 ? Math.sin(f1) : Math.log(Math.cos(f1) / Math.cos(f2)) / Math.log(tn(f2) / tn(f1));
      if (Math.abs(n) < 0.03) n = n < 0 ? -0.03 : 0.03;
      const F = Math.cos(f1) * Math.pow(tn(f1), n) / n;
      const rho = (f) => F / Math.pow(tn(f), n), r0 = rho((f1 + f2) / 2);
      return (l, p) => { const r = rho(p); if (!isFinite(r)) return null; return [r * Math.sin(n * l), r0 - r * Math.cos(n * l)]; };
    }
  });
  add('albers', {
    name: 'Albers equal-area conic', fam: 'conic', year: '1805', who: 'Heinrich Albers',
    flags: { equalArea: true }, par: 'two', latLim: [-90, 90],
    blurb: 'The equal-area cousin of the conic family. The U.S. Geological Survey and the Census Bureau use it for the contiguous United States, with parallels at 29.5° and 45.5°.',
    mk: (c) => {
      const f1 = c.phi1 * D2R, f2 = c.phi2 * D2R; let n = (Math.sin(f1) + Math.sin(f2)) / 2;
      if (Math.abs(n) < 0.03) n = n < 0 ? -0.03 : 0.03;
      const C = Math.cos(f1) ** 2 + 2 * n * Math.sin(f1);
      const rho = (f) => Math.sqrt(Math.max(0, C - 2 * n * Math.sin(f))) / n, r0 = rho((f1 + f2) / 2);
      return (l, p) => { const r = rho(p); return [r * Math.sin(n * l), r0 - r * Math.cos(n * l)]; };
    }
  });
  add('eqdc', {
    name: 'Equidistant conic', fam: 'conic', year: 'c. 150', who: 'Ptolemy; de l’Isle',
    flags: {}, par: 'two', latLim: [-90, 90],
    blurb: 'A cone with parallels evenly spaced, so every meridian is true to scale, and so are the two standard parallels. A gentle, well-behaved compromise for mid-latitude regions.',
    mk: (c) => {
      const f1 = c.phi1 * D2R, f2 = c.phi2 * D2R; let n = Math.abs(f1 - f2) < 1e-6 ? Math.sin(f1) : (Math.cos(f1) - Math.cos(f2)) / (f2 - f1);
      if (Math.abs(n) < 0.03) n = n < 0 ? -0.03 : 0.03;
      const G = Math.cos(f1) / n + f1, rho = (f) => G - f, r0 = rho((f1 + f2) / 2);
      return (l, p) => { const r = rho(p); return [r * Math.sin(n * l), r0 - r * Math.cos(n * l)]; };
    }
  });

  const ORDER = ['mercator', 'miller', 'equirect', 'cea', 'sinusoidal', 'mollweide', 'eckert4', 'equalearth', 'hammer', 'robinson', 'naturalearth', 'kav7', 'wintri', 'gsin', 'gmoll', 'ortho', 'stereo', 'aeqd', 'laea', 'gnomonic', 'lcc', 'albers', 'eqdc'];

  function defaults(id) {
    const t = T[id];
    return { id, lon: 0, lat: 0, roll: 0, phi1: t.par === 'two' ? 30 : (t.parDef || 0), phi2: 60 };
  }

  // ---------- model: rotation + projection ----------
  function make(cfg) {
    const t = T[cfg.id], base = t.mk(cfg);
    const lc = cfg.lon * D2R, pc = cfg.lat * D2R, g = (cfg.roll || 0) * D2R;
    const cz = Math.cos(-lc), sz = Math.sin(-lc), cy = Math.cos(pc), sy = Math.sin(pc), cx = Math.cos(g), sx = Math.sin(g);
    // v' = Rx(g) Ry(pc) Rz(-lc) v
    function rot(x, y, z) {
      let x1 = x * cz - y * sz, y1 = x * sz + y * cz, z1 = z;
      let x2 = x1 * cy + z1 * sy, z2 = -x1 * sy + z1 * cy, y2 = y1;
      return [x2, y2 * cx - z2 * sx, y2 * sx + z2 * cx];
    }
    const lim = t.latLim == null ? null : Array.isArray(t.latLim) ? [t.latLim[0] * D2R, t.latLim[1] * D2R] : [-t.latLim, t.latLim];
    const M = { cfg, t, rot, base, lim };
    // lonlat in degrees -> projected
    M.vec = (x, y, z, doClamp) => {
      const q = rot(x, y, z);
      if (t.fam === 'az') {
        const c = Math.acos(clamp(q[0], -1, 1));
        if (c > t.cmax) { if (!doClamp) return null; const s = Math.hypot(q[1], q[2]) || 1; const cm = t.cmax, r = t.rho(cm); return [r * q[1] / s, r * q[2] / s]; }
        const s = Math.sin(c), r = t.rho(c), k = s < 1e-9 ? 1 : r / s;
        return [k * q[1], k * q[2]];
      }
      let l = Math.atan2(q[1], q[0]), p = Math.asin(clamp(q[2], -1, 1));
      if (lim) { if (p < lim[0] || p > lim[1]) { if (!doClamp) return null; p = clamp(p, lim[0], lim[1]); } }
      return base(l, p);
    };
    if (base.gore) M.vecK = (x, y, z, k) => { const q = rot(x, y, z); return base.gore.baseK(k, Math.atan2(q[1], q[0]), Math.asin(clamp(q[2], -1, 1))); };
    M.gk = (x, y, z) => { const g = base.gore; if (!g) return 0; const q = rot(x, y, z); return g.kOf(Math.atan2(q[1], q[0])); };
    M.ll = (lon, lat, doClamp) => { const a = lon * D2R, b = lat * D2R, cb = Math.cos(b); return M.vec(cb * Math.cos(a), cb * Math.sin(a), Math.sin(b), doClamp); };
    return M;
  }

  const toVec = (lon, lat) => { const a = lon * D2R, b = lat * D2R, cb = Math.cos(b); return [cb * Math.cos(a), cb * Math.sin(a), Math.sin(b)]; };
  const toLL = (v) => [Math.atan2(v[1], v[0]) * R2D, Math.asin(clamp(v[2], -1, 1)) * R2D];

  // ---------- local distortion ----------
  function jac(M, v, eps) {
    eps = eps || 4e-4;
    const x = v[0], y = v[1], z = v[2];
    let ex = -y, ey = x, ez = 0; let n = Math.hypot(ex, ey);
    if (n < 1e-9) { ex = 0; ey = 1; ez = 0; n = 1; } else { ex /= n; ey /= n; }
    const nx = y * ez - z * ey, ny = z * ex - x * ez, nz = x * ey - y * ex; // p x e1 = north
    const kk = M.vecK ? M.gk(x, y, z) : 0;
    const P = (sx, sy, sz, s) => { const a = x + s * eps * sx, b = y + s * eps * sy, c = z + s * eps * sz, m = Math.hypot(a, b, c); return M.vecK ? M.vecK(a / m, b / m, c / m, kk) : M.vec(a / m, b / m, c / m, false); };
    const e1p = P(ex, ey, ez, 1), e1m = P(ex, ey, ez, -1), e2p = P(nx, ny, nz, 1), e2m = P(nx, ny, nz, -1);
    if (!e1p || !e1m || !e2p || !e2m) return null;
    const ux = (e1p[0] - e1m[0]) / (2 * eps), uy = (e1p[1] - e1m[1]) / (2 * eps), vx = (e2p[0] - e2m[0]) / (2 * eps), vy = (e2p[1] - e2m[1]) / (2 * eps);
    const S = ux * ux + uy * uy + vx * vx + vy * vy, Dt = Math.abs(ux * vy - uy * vx);
    const disc = Math.sqrt(Math.max(0, S * S - 4 * Dt * Dt));
    const a = Math.sqrt((S + disc) / 2), b = Math.sqrt(Math.max(0, (S - disc) / 2));
    return { a, b, area: Dt };
  }

  // fibonacci sphere
  function fib(n) {
    const out = [], ga = PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) { const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = ga * i; out.push([r * Math.cos(a), r * Math.sin(a), z]); }
    return out;
  }

  // samples: [{v:[x,y,z], w}] ; returns summary of distortion with free scale sigma
  function measure(M, samples, keep) {
    const rows = []; let sw = 0, sl = 0, bad = 0, wbad = 0;
    for (const s of samples) {
      const J = jac(M, s.v);
      if (!J || J.b < 1e-9 || !isFinite(J.a)) { bad++; wbad += s.w; rows.push(null); continue; }
      rows.push(J); sl += s.w * 0.5 * Math.log(J.a * J.b); sw += s.w;
    }
    if (sw === 0) return { valid: 0, bad, n: samples.length };
    const lsig = sl / sw; let eA = 0, eW = 0, eS = 0, maxA = 0, maxW = 0, maxS = 0;
    const lnr = keep ? [] : null;
    for (let i = 0; i < rows.length; i++) {
      const J = rows[i], w = samples[i].w; if (!J) { if (keep) lnr.push(null); continue; }
      const la = Math.log(J.a) - lsig, lb = Math.log(J.b) - lsig, lA = la + lb;
      const om = 2 * Math.asin(clamp((J.a - J.b) / (J.a + J.b), 0, 1));
      eA += w * lA * lA; eW += w * om * om; eS += w * (la * la + lb * lb) / 2;
      maxA = Math.max(maxA, Math.abs(lA)); maxW = Math.max(maxW, om); maxS = Math.max(maxS, Math.abs(la), Math.abs(lb));
      if (keep) lnr.push({ lA, om, la, lb });
    }
    return { valid: sw, bad, wbad, n: samples.length, sigma: Math.exp(lsig), rmsA: Math.sqrt(eA / sw), rmsW: Math.sqrt(eW / sw), rmsS: Math.sqrt(eS / sw), maxA, maxW, maxS, rows: lnr };
  }

  // ---------- sample sets ----------
  function pip(ring, x, y) { // ring flat [lon,lat,...]
    let ins = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  }
  // equal-area-ish lat/lon grid over a bbox with ~target points
  function gridSamples(inside, box, target) {
    let step = 8, out = [];
    for (let it = 0; it < 12; it++) {
      out = [];
      for (let lat = box[1] + step / 2; lat < box[3]; lat += step) {
        const cl = Math.cos(lat * D2R); if (cl < 0.02) continue;
        const ds = step / cl;
        for (let lon = box[0] + ds / 2; lon < box[2]; lon += ds) if (inside(lon, lat)) out.push({ v: toVec(lon, lat), w: step * step, lon, lat });
      }
      if (out.length >= target * 0.8 || step < 0.3) break;
      step *= Math.sqrt(Math.max(0.2, Math.min(0.8, (out.length + 1) / target)));
    }
    // weights are equal-area: each cell covers step*step*... use cos weighting folded into spacing => uniform
    const w = 1; out.forEach((s) => (s.w = w));
    return out;
  }
  function regionSamples(region, countries, target) {
    target = target || 260;
    if (region.world) return fib(target * 2).map((v) => ({ v, w: 1 }));
    if (region.cap) {
      const c = toVec(region.cap[0], region.cap[1]), cr = Math.cos(region.cap[2] * D2R);
      return fib(Math.round(target * 2 * 2 / (1 - cr))).filter((v) => v[0] * c[0] + v[1] * c[1] + v[2] * c[2] >= cr).map((v) => ({ v, w: 1 }));
    }
    if (region.box && !region.countries) {
      const b = region.box; return gridSamples((lo, la) => true, b, target);
    }
    const sel = countries.filter((c) => (region.countries && (region.countries.includes(c.a) || region.countries.includes(c.n))) || (region.continent && c.c === region.continent) || (region.land && c.c !== 'Antarctica' && c.c !== 'Seven seas (open ocean)'));
    const rings = []; let bx = [1e9, 1e9, -1e9, -1e9];
    for (const c of sel) for (const r of c.r) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
      rings.push({ r, b: [x0, y0, x1, y1] });
      bx = [Math.min(bx[0], x0), Math.min(bx[1], y0), Math.max(bx[2], x1), Math.max(bx[3], y1)];
    }
    const bb = region.box;
    if (bb) bx = [Math.max(bx[0], bb[0]), Math.max(bx[1], bb[1]), Math.min(bx[2], bb[2]), Math.min(bx[3], bb[3])];
    return gridSamples((lo, la) => { if (bb && (lo < bb[0] || lo > bb[2] || la < bb[1] || la > bb[3])) return false; for (const g of rings) if (lo >= g.b[0] && lo <= g.b[2] && la >= g.b[1] && la <= g.b[3] && pip(g.r, lo, la)) return true; return false; }, bx, target);
  }

  // ---------- geometry: rings -> projected polygons ----------
  const slerpCache = new WeakMap();
  function slerpRing(flat, maxStep) {
    const hit = slerpCache.get(flat); if (hit && hit.s === maxStep) return hit.p;
    const pts = slerpRing0(flat, maxStep); slerpCache.set(flat, { s: maxStep, p: pts }); return pts;
  }
  function slerpRing0(flat, maxStep) {
    const pts = []; const n = flat.length / 2;
    let prev = toVec(flat[0], flat[1]);
    pts.push(prev);
    for (let i = 1; i <= n; i++) {
      const k = i % n, cur = toVec(flat[2 * k], flat[2 * k + 1]);
      const d = Math.acos(clamp(prev[0] * cur[0] + prev[1] * cur[1] + prev[2] * cur[2], -1, 1));
      const m = Math.max(1, Math.ceil(d / maxStep));
      if (d > 1e-9) {
        const sd = Math.sin(d);
        for (let j = 1; j < m; j++) { const a = Math.sin((1 - j / m) * d) / sd, b = Math.sin((j / m) * d) / sd; pts.push([a * prev[0] + b * cur[0], a * prev[1] + b * cur[1], a * prev[2] + b * cur[2]]); }
      }
      if (i < n) pts.push(cur);
      prev = cur;
    }
    return pts;
  }
  function clipX(poly, xv, keepGreater) { // Sutherland–Hodgman against vertical line in (lam,phi)
    const out = []; const n = poly.length; if (!n) return out;
    const inside = (p) => (keepGreater ? p[0] >= xv : p[0] <= xv);
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n], ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) { const t = (xv - a[0]) / (b[0] - a[0]); out.push([xv, a[1] + t * (b[1] - a[1])]); }
    }
    return out;
  }
  function densLL(poly, step) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], m = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / step));
      for (let j = 0; j < m; j++) out.push([a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m]);
    }
    return out;
  }
  // returns { polys:[[x,y]...], rim:bool }
  function ringPaths(M, flat, opt) {
    const t = M.t; opt = opt || {};
    const pts = slerpRing(flat, 2.2 * D2R);
    if (t.fam === 'az') {
      const q = pts.map((v) => M.rot(v[0], v[1], v[2]));
      let cmin = 9, cmax = -9, over = 0; const cs = q.map((u) => Math.acos(clamp(u[0], -1, 1)));
      for (const c of cs) { cmin = Math.min(cmin, c); cmax = Math.max(cmax, c); if (c > t.cmax) over++; }
      if (cmin > t.cmax) return { polys: [], rim: false };
      let wind = 0, pa = null;
      for (let i = 0; i < q.length; i++) { if (cs[i] < 1e-9) continue; const a = Math.atan2(q[i][2], q[i][1]); if (pa != null) { let d = a - pa; while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI; wind += d; } pa = a; }
      const poly = [];
      for (const v of pts) { const p = M.vec(v[0], v[1], v[2], true); if (p) poly.push(p); }
      const encl = Math.abs(wind) > PI;
      return { polys: [poly], rim: encl && (cmin + cmax) / 2 > H };
    }
    // lon-lat strip handling
    const ll = pts.map((v) => { const q = M.rot(v[0], v[1], v[2]); let p = Math.asin(clamp(q[2], -1, 1)); if (M.lim) p = clamp(p, M.lim[0], M.lim[1]); return [Math.atan2(q[1], q[0]), p]; });
    const unwrap = (arr) => { for (let i = 1; i < arr.length; i++) { let d = arr[i][0] - arr[i - 1][0]; while (d > PI) { arr[i][0] -= 2 * PI; d -= 2 * PI; } while (d < -PI) { arr[i][0] += 2 * PI; d += 2 * PI; } } };
    const orig = ll.map((p) => [p[0], p[1]]);
    unwrap(ll);
    let dl = ll[0][0] - ll[ll.length - 1][0]; while (dl > PI) dl -= 2 * PI; while (dl < -PI) dl += 2 * PI;
    const net = (ll[ll.length - 1][0] - ll[0][0]) + dl;
    let poly = ll;
    if (Math.abs(net) > PI) {
      // ring encloses a pole: start exactly on the seam so the slit coincides with the map edge
      const n = orig.length; let ci = -1;
      for (let i = 0; i < n; i++) { const a = orig[i], b2 = orig[(i + 1) % n]; if (Math.abs(b2[0] - a[0]) > PI) { ci = i; break; } }
      let mean = 0; for (const p of ll) mean += p[1]; mean /= ll.length;
      const pole = mean < 0 ? (M.lim ? M.lim[0] : -H) : (M.lim ? M.lim[1] : H);
      if (ci >= 0) {
        const a = orig[ci], b2 = orig[(ci + 1) % n], east = a[0] > 0;
        const t = east ? (PI - a[0]) / ((PI - a[0]) + (b2[0] + PI)) : (a[0] + PI) / ((a[0] + PI) + (PI - b2[0])), pc = a[1] + t * (b2[1] - a[1]);
        const seq = [[east ? -PI : PI, pc]];
        for (let k = 1; k <= n; k++) seq.push(orig[(ci + k) % n].slice());
        seq.push([east ? PI : -PI, pc]);
        unwrap(seq); // last point is rewrapped near +/-PI consistently
        seq[seq.length - 1][0] = seq[0][0] + (east ? 2 * PI : -2 * PI);
        poly = seq.concat([[seq[seq.length - 1][0], pole], [seq[0][0], pole]]);
      } else {
        poly = ll.concat([[ll[ll.length - 1][0] + dl, ll[0][1]], [ll[ll.length - 1][0] + dl, pole], [ll[0][0], pole]]);
      }
    }
    let x0 = 1e9, x1 = -1e9; for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
    const out = [];
    const k0 = Math.floor((x0 + PI) / (2 * PI)), k1 = Math.floor((x1 + PI) / (2 * PI));
    for (let k = k0; k <= k1; k++) {
      let sh = poly.map((p) => [p[0] - 2 * PI * k, p[1]]);
      sh = clipX(sh, -PI, true); sh = clipX(sh, PI, false);
      if (sh.length < 3) continue;
      const g = M.base.gore;
      if (g) {
        for (let b = 0; b < g.n; b++) {
          let q = clipX(sh, -PI + b * g.w, true); q = clipX(q, -PI + (b + 1) * g.w, false);
          if (q.length < 3) continue;
          q = densLL(q, 2.5 * D2R);
          const pp = []; for (const p of q) { const l = Math.min(Math.max(p[0], -PI + b * g.w + 1e-9), -PI + (b + 1) * g.w - 1e-9); const r = M.base(l, p[1]); if (r) pp.push(r); }
          if (pp.length > 2) out.push(pp);
        }
        continue;
      }
      sh = densLL(sh, 2.5 * D2R);
      const pp = []; for (const p of sh) { const r = M.base(p[0], p[1]); if (r) pp.push(r); }
      if (pp.length > 2) out.push(pp);
    }
    return { polys: out, rim: false };
  }

  // outline polygon of the map in projected coordinates
  function outline(M) {
    const t = M.t, out = [];
    if (t.fam === 'az') { const r = t.rho(t.cmax); for (let i = 0; i < 180; i++) out.push([r * Math.cos(i / 180 * 2 * PI), r * Math.sin(i / 180 * 2 * PI)]); return out; }
    const lo = M.lim ? M.lim[0] : -H, hi = M.lim ? M.lim[1] : H;
    const push = (l, p) => { const r = M.base(l, p); if (r) out.push(r); };
    const g = M.base.gore;
    if (g) {
      const N = 40, ed = (b, side, p) => M.base(-PI + b * g.w + (side ? g.w - 1e-9 : 1e-9), p);
      for (let b = 0; b < g.n; b++) {
        for (let i = 0; i <= N; i++) out.push(ed(b, 0, i / N * H));
        for (let i = N; i >= 0; i--) out.push(ed(b, 1, i / N * H));
      }
      for (let b = g.n - 1; b >= 0; b--) {
        for (let i = 0; i <= N; i++) out.push(ed(b, 1, -i / N * H));
        for (let i = N; i >= 0; i--) out.push(ed(b, 0, -i / N * H));
      }
      return out;
    }
    const N = 90;
    for (let i = 0; i <= N; i++) push(-PI + 1e-9, lo + (hi - lo) * i / N);
    for (let i = 0; i <= N; i++) push(-PI + 2 * PI * i / N, hi);
    for (let i = 0; i <= N; i++) push(PI - 1e-9, hi - (hi - lo) * i / N);
    for (let i = 0; i <= N; i++) push(PI - 2 * PI * i / N, lo);
    return out;
  }
  // polyline of a geographic curve (list of unit vectors) -> list of projected segments (broken at cuts)
  function linePaths(M, vecs) {
    const segs = []; let cur = []; let pl = null, pg = -1;
    for (const v of vecs) {
      const q = M.rot(v[0], v[1], v[2]); const p = M.vec(v[0], v[1], v[2], false);
      let l = M.t.fam === 'az' ? 0 : Math.atan2(q[1], q[0]);
      const gk = M.base.gore ? M.base.gore.kOf(l) : 0;
      if (!p || (pl != null && M.t.fam !== 'az' && Math.abs(l - pl) > PI) || (M.base.gore && gk !== pg)) { if (cur.length > 1) segs.push(cur); cur = []; }
      pg = gk;
      if (p) { cur.push(p); pl = l; } else pl = null;
    }
    if (cur.length > 1) segs.push(cur);
    return segs;
  }
  function gc(a, b, n) { // slerp between unit vectors
    const d = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)), out = [];
    if (d < 1e-9) return [a, b];
    const sd = Math.sin(d);
    for (let i = 0; i <= n; i++) { const t = i / n, x = Math.sin((1 - t) * d) / sd, y = Math.sin(t * d) / sd; out.push([x * a[0] + y * b[0], x * a[1] + y * b[1], x * a[2] + y * b[2]]); }
    return out;
  }
  function rhumb(lon1, lat1, lon2, lat2, n) {
    let dl = lon2 - lon1; while (dl > 180) dl -= 360; while (dl < -180) dl += 360;
    const psi = (f) => Math.log(Math.tan(PI / 4 + clamp(f, -89.9 * D2R, 89.9 * D2R) / 2));
    const out = [], p1 = psi(lat1 * D2R), p2 = psi(lat2 * D2R);
    for (let i = 0; i <= n; i++) { const t = i / n, ps = p1 + (p2 - p1) * t; out.push(toVec(lon1 + dl * t, (2 * Math.atan(Math.exp(ps)) - H) * R2D)); }
    return out;
  }
  const RE = 6371.0088;
  function gcDist(a, b) { return RE * Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)); }
  function rhumbDist(lon1, lat1, lon2, lat2) {
    let dl = (lon2 - lon1) * D2R; while (dl > PI) dl -= 2 * PI; while (dl < -PI) dl += 2 * PI;
    const f1 = lat1 * D2R, f2 = lat2 * D2R, df = f2 - f1;
    const dpsi = Math.log(Math.tan(PI / 4 + f2 / 2) / Math.tan(PI / 4 + f1 / 2));
    const q = Math.abs(dpsi) > 1e-10 ? df / dpsi : Math.cos(f1);
    return RE * Math.sqrt(df * df + q * q * dl * dl);
  }
  // rotate polygon so its centroid moves to the given vector (true-size tool)
  function centroid(rings) {
    let x = 0, y = 0, z = 0;
    for (const r of rings) for (let i = 0; i < r.length; i += 2) { const v = toVec(r[i], r[i + 1]); x += v[0]; y += v[1]; z += v[2]; }
    const m = Math.hypot(x, y, z); return [x / m, y / m, z / m];
  }
  function rotateTo(flat, from, to) {
    // rotation taking `from` to `to` about axis from x to
    const ax = [from[1] * to[2] - from[2] * to[1], from[2] * to[0] - from[0] * to[2], from[0] * to[1] - from[1] * to[0]];
    const s = Math.hypot(ax[0], ax[1], ax[2]), c = from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
    const out = new Array(flat.length);
    let k = [0, 0, 1]; if (s > 1e-12) k = [ax[0] / s, ax[1] / s, ax[2] / s];
    for (let i = 0; i < flat.length; i += 2) {
      const v = toVec(flat[i], flat[i + 1]);
      const kv = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
      const kxv = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
      const r = [0, 1, 2].map((j) => v[j] * c + kxv[j] * s + k[j] * kv * (1 - c));
      const l = toLL(r); out[i] = l[0]; out[i + 1] = l[1];
    }
    return out;
  }
  // spherical polygon area on unit sphere (steradians) of a lon/lat ring (small signed excess)
  function ringArea(flat) {
    let a = 0; const n = flat.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, l1 = flat[2 * i] * D2R, p1 = flat[2 * i + 1] * D2R, l2 = flat[2 * j] * D2R, p2 = flat[2 * j + 1] * D2R;
      let dl = l2 - l1; while (dl > PI) dl -= 2 * PI; while (dl < -PI) dl += 2 * PI;
      a += dl * (2 + Math.sin(p1) + Math.sin(p2));
    }
    return Math.abs(a / 2);
  }

  const API = { T, ORDER, defaults, make, toVec, toLL, jac, fib, measure, regionSamples, ringPaths, outline, linePaths, gc, rhumb, gcDist, rhumbDist, centroid, rotateTo, ringArea, D2R, R2D, RE, pip };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.PROJ = API;
})(typeof window !== 'undefined' ? window : globalThis);
