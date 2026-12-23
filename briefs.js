// Peel — briefs and scoring. Shared by browser and node solver.
(function (root) {
  const PROJ = typeof module !== 'undefined' && module.exports ? require('./proj.js') : root.PROJ;
  const D2R = Math.PI / 180;

  // need: list of requirement ids. cost: kind. cut: whether splitting the region on the map's seam is penalised.
  const BRIEFS = [
    { id: 'skipper', title: 'The Skipper’s Chart', client: 'Harbour Master, Falmouth',
      text: 'Our yachts cross the North Atlantic steering by compass. The navigator wants to draw one straight line between ports and sail along it without ever changing heading. Give her a chart where that works.',
      region: { cap: [-35, 40, 45] }, need: ['rhumb', 'visible'], cost: 'dist', cut: false,
      tip: 'Which property keeps compass bearings true everywhere? Only one projection family draws a constant bearing as a straight line.' },
    { id: 'dispatch', title: 'Great-Circle Dispatcher', client: 'Northern Air Cargo',
      text: 'Route planners must be able to lay a ruler between any two airports in the North Atlantic and read off the shortest path. Whatever you choose, a straight edge has to be the shortest route.',
      region: { cap: [-30, 52, 40] }, need: ['gnomonic', 'visible'], cost: 'dist', cut: false,
      tip: 'Shortest routes on a sphere are great circles. Only one projection makes every one of them straight. Centre it on the region.' },
    { id: 'africa', title: 'Census of Africa', client: 'Statistical Office',
      text: 'Dot-density maps of population only work if equal areas on the paper are equal areas on the ground. Show all of Africa, equal-area, with the least shape distortion you can manage.',
      region: { continent: 'Africa' }, need: ['equalArea', 'visible'], cost: 'shape', cut: true,
      tip: 'Several equal-area projections exist. The best centre for each is not at 0°, 0° by accident — try the middle of the continent. Azimuthal ones love a round region.' },
    { id: 'chile', title: 'Survey of Chile', client: 'Ministerio de Bienes Nacionales',
      text: 'Surveyors lay out parcels by angle, so shapes must be exact at every point. Chile runs almost pole to pole: 4,300 km long and 180 km wide. Keep scale as even as you can along the whole length.',
      region: { countries: ['CHL'] }, need: ['conformal', 'visible'], cost: 'dist', cut: true,
      tip: 'Conformal gives you Mercator, stereographic and Lambert conic. A cylinder can be turned on its side (the roll and centre controls) so it touches along a meridian instead of the equator.' },
    { id: 'russia', title: 'Atlas of Russia', client: 'Geographic Society',
      text: 'The country spans eleven time zones and a quarter of the northern hemisphere. School atlases need to show its real size next to its neighbours, in a compact map.',
      region: { countries: ['RUS'] }, need: ['equalArea', 'visible'], cost: 'shape', cut: true,
      tip: 'Russia sits across the 180° meridian. The seam is where the map is cut; move the centre so it does not run through the country. A cone fits a wide mid-latitude band well.' },
    { id: 'usgs', title: 'The Forty-Eight', client: 'Geological Survey',
      text: 'The contiguous United States for a national resource map. Areas of forests, farms and lakes will be measured off the sheet, so it must be equal-area, and the coasts should not look sheared.',
      region: { countries: ['USA'], box: [-125, 24, -66, 50] }, need: ['equalArea', 'visible'], cost: 'shape', cut: true,
      tip: 'The official answer has two standard parallels near 29.5° and 45.5°. Can you do better by sliding them?' },
    { id: 'indo', title: 'Spice Islands', client: 'Archipelago Shipping',
      text: 'Indonesia, Malaysia, the Philippines and Papua New Guinea straddle the equator. The harbour pilots want bearings to be exact, and the map to hold scale across 5,000 km of east–west islands.',
      region: { countries: ['IDN', 'MYS', 'PHL', 'PNG', 'BRN', 'TLS'] }, need: ['conformal', 'visible'], cost: 'dist', cut: true,
      tip: 'Near the equator the famous cylinder has almost no stretching. Where is the cylinder’s equator in your current setup?' },
    { id: 'arctic', title: 'Arctic Council', client: 'Council Secretariat',
      text: 'Eight nations share the high north. The map must show everything above 55°N as one piece, equal-area so that ice-sheet and territorial claims can be compared fairly.',
      region: { cap: [0, 90, 35] }, need: ['equalArea', 'visible'], cost: 'shape', cut: false,
      tip: 'A map centred on the Pole turns the cut seam into a harmless radius. Which equal-area families can sit on a pole?' },
    { id: 'antarctic', title: 'Antarctic Logistics', client: 'Research Station Network',
      text: 'Field teams radio positions as bearings. The map of the ice continent and its surrounding seas (south of 55°S) must preserve angles, and the scale should not run away at the edge.',
      region: { cap: [0, -90, 35] }, need: ['conformal', 'visible'], cost: 'dist', cut: false,
      tip: 'Mercator cannot even reach the pole. What does a conformal disc look like from above?' },
    { id: 'radio', title: 'Pacific Radio Net', client: 'Honolulu Amateur Radio League',
      text: 'The station at Honolulu wants a map where the ruler distance to any other point is the true distance, and the compass bearing from the station is the true bearing, so antenna beams can be aimed by eye. Centre the map exactly on the station.',
      region: { cap: [-157.9, 21.3, 70] }, need: ['aeqdAt', 'visible'], at: [-157.9, 21.3], cost: 'dist', cut: false,
      tip: 'Honolulu is at about 157.9\u00b0W, 21.3\u00b0N. Only one projection keeps distances true from the centre. The centre has to be within 1.5\u00b0.' },
    { id: 'japan', title: 'Archipelago of the Rising Sun', client: 'Geospatial Information Authority',
      text: 'Japan stretches 3,000 km from north-east to south-west. Surveyors want a map whose angles are exact, laid so that scale errors across the archipelago stay as small as possible.',
      region: { countries: ['JPN'] }, need: ['conformal', 'visible'], cost: 'dist', cut: true,
      tip: 'Official Japanese survey grids are a set of transverse Mercator zones. A conic that is tilted a bit toward the island chain can do almost as well.' },
    { id: 'oceania', title: 'Down Under', client: 'Pacific Islands Forum',
      text: 'Australia, New Zealand, Papua New Guinea and the island nations between: a general reference map with no hard rules except the least combined distortion of area, angle and distance across the region.',
      region: { countries: ['AUS', 'NZL', 'PNG', 'FJI', 'SLB', 'VUT', 'NCL'] }, need: ['visible'], cost: 'mix', cut: true,
      tip: 'Without a requirement every projection is on the table. A cone or an azimuthal map centred on the region often wins for compact areas.' },
    { id: 'classroom', title: 'The Classroom Map', client: 'Primary School Board',
      text: 'A pull-down wall map for children: every continent the right size relative to the others (equal-area), and as little shape-warping as possible. Antarctica is not required.',
      region: { land: true }, need: ['equalArea', 'visible'], cost: 'shape', cut: true,
      tip: 'The seam matters here: you want a whole continent on each side of it. Compare how the equal-area family handles shear at the high latitudes.' },
    { id: 'wall', title: 'The Wall Chart', client: 'The Geographical Magazine',
      text: 'A full-page world map for the magazine, poles included, no cuts through ocean required. There are no hard rules — just the least combined distortion of area, angle and distance. It has to look right on a living-room wall.',
      region: { world: true }, need: ['visible'], cost: 'mix', cut: false,
      tip: 'Nothing can be exact, so a compromise is the aim. Trying the family of “designed” projections is a good start; you can also tilt and recentre them.' },
    { id: 'pacific', title: 'The Pacific Century', client: 'Trans-Pacific Trade Forum',
      text: 'A world map for a Sydney boardroom. The Pacific must not be cut in half, and Australia, Japan and the Americas must all appear whole. Combined distortion over the whole globe matters, and the seam must fall through a quiet ocean, not through land.',
      region: { world: true }, cutSet: { land: true }, need: ['visible'], cost: 'mix', cut: true,
      tip: 'Move the centre longitude until the seam runs down the middle of the Atlantic. Then look for a compromise projection that wears it well.' }
  ];

  function reqLabel(r) {
    if (r === 'aeqdAt') return 'Distances true from the station';
    return { conformal: 'Conformal (angles exact)', equalArea: 'Equal-area', rhumb: 'Compass bearings are straight lines', gnomonic: 'Great circles are straight lines', aeqd: 'Distances from centre true', visible: 'Whole region on the map' }[r] || r;
  }
  function angDist(a, b) { return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))); }

  // returns { reqs:[{id,ok,label}], cost, parts, bad, cutFrac, ok }
  function evalBrief(b, cfg, samples, cutSamples) {
    const M = PROJ.make(cfg), t = M.t, fl = t.flags;
    const m = PROJ.measure(M, samples);
    const reqs = [];
    const bad = m.bad ? (m.wbad || m.bad) / samples.reduce((s, x) => s + x.w, 0) : 0;
    for (const r of b.need) {
      let ok = false;
      if (r === 'conformal') ok = !!fl.conformal;
      else if (r === 'equalArea') ok = !!fl.equalArea;
      else if (r === 'rhumb') ok = !!fl.rhumb && Math.abs(cfg.lat) < 0.5 && (Math.abs(((cfg.roll % 360) + 360) % 360) < 0.5 || Math.abs(((cfg.roll % 360) + 360) % 360 - 360) < 0.5);
      else if (r === 'gnomonic') ok = !!fl.gnomonic;
      else if (r === 'aeqd') ok = !!fl.aeqd;
      else if (r === 'aeqdAt') ok = !!fl.aeqd && angDist(PROJ.toVec(cfg.lon, cfg.lat), PROJ.toVec(b.at[0], b.at[1])) < 1.5 * D2R;
      else if (r === 'visible') ok = bad < 0.0005;
      reqs.push({ id: r, ok, label: reqLabel(r) });
    }
    // seam
    let cutFrac = 0;
    if (b.cut && t.fam !== 'az') {
      let w = 0, tot = 0;
      for (const s of (cutSamples || samples)) { const q = M.rot(s.v[0], s.v[1], s.v[2]); const l = Math.abs(Math.atan2(q[1], q[0])); tot += s.w; if (l > 172 * D2R) w += s.w; }
      cutFrac = w / tot;
    }
    let cost = Infinity, parts = null;
    if (m.valid) {
      parts = { area: m.rmsA * 100, shape: m.rmsW / D2R, dist: m.rmsS * 100, maxA: m.maxA * 100, maxW: m.maxW / D2R, maxS: m.maxS * 100 };
      const k = b.cost;
      if (k === 'shape') cost = parts.shape + 0.2 * parts.maxW;
      else if (k === 'area') cost = parts.area;
      else if (k === 'dist') cost = parts.dist;
      else cost = 100 * Math.sqrt((m.rmsA * m.rmsA + m.rmsW * m.rmsW + m.rmsS * m.rmsS) / 3) + 12 * m.maxW + 12 * m.maxS;
      cost += 60 * cutFrac * (k === 'shape' ? 1 : 1);
      if (k === 'shape') cost += 0; // degrees
    }
    const ok = reqs.every((r) => r.ok);
    return { reqs, cost, parts, bad, cutFrac, ok, sigma: m.sigma };
  }
  const costUnit = (b) => (b.cost === 'shape' ? '°' : ' pts');

  const API = { BRIEFS, evalBrief, reqLabel, costUnit };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.BRIEFS_API = API;
})(typeof window !== 'undefined' ? window : globalThis);
