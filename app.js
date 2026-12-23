// Peel — app: Atlas, Briefs, Identify, About
(function () {
  const P = PROJ, $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const D2R = Math.PI / 180;
  const C = window.COUNTRIES, B = BRIEFS_API.BRIEFS, BAKED = window.BAKED;
  const cv = $('#cv'), view = new MapView(cv), left = $('#left'), right = $('#right'), hud = $('#hud'), tip = $('#tip'), legend = $('#legend');
  const store = (() => { let d = {}; try { d = JSON.parse(localStorage.getItem('peel.v1') || '{}'); } catch (e) {} return { get: (k, f) => (d[k] === undefined ? f : d[k]), set: (k, v) => { d[k] = v; try { localStorage.setItem('peel.v1', JSON.stringify(d)); } catch (e) {} } }; })();

  // ---------- sound ----------
  let actx = null, muted = store.get('muted', false);
  function tone(f, t, d, type, g) {
    if (muted) return; try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const o = actx.createOscillator(), a = actx.createGain(), t0 = actx.currentTime + t;
    o.type = type || 'sine'; o.frequency.value = f; a.gain.setValueAtTime(0, t0); a.gain.linearRampToValueAtTime(g || 0.12, t0 + 0.01); a.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(a); a.connect(actx.destination); o.start(t0); o.stop(t0 + d + 0.05);
  }
  const snd = {
    tick: () => tone(1200, 0, 0.05, 'triangle', 0.05), pick: () => { tone(520, 0, 0.09, 'triangle', 0.1); tone(780, 0.05, 0.12, 'triangle', 0.08); },
    good: () => { tone(660, 0, 0.14); tone(880, 0.09, 0.2); tone(1320, 0.18, 0.3); }, bad: () => { tone(160, 0, 0.3, 'sawtooth', 0.08); tone(120, 0.12, 0.3, 'sawtooth', 0.07); },
    star: (n) => { for (let i = 0; i < n; i++) tone(523 * Math.pow(1.26, i * 2), i * 0.16, 0.4, 'triangle', 0.13); }
  };
  $('#mute').classList.toggle('off', muted);
  $('#mute').onclick = () => { muted = !muted; store.set('muted', muted); $('#mute').classList.toggle('off', muted); };

  // ---------- helpers ----------
  const T = P.T, fmt = (x, d) => (isFinite(x) ? x.toFixed(d == null ? 1 : d) : '—');
  const FAM = [['cyl', 'Cylindrical'], ['pseudo', 'Pseudocylindrical & oval'], ['gore', 'Interrupted (orange peel)'], ['az', 'Azimuthal'], ['conic', 'Conic']];
  function chips(t) {
    const f = t.flags, o = [];
    if (f.conformal) o.push('<span class="chip c-conf" title="Conformal: angles and local shapes exact">CONF</span>');
    if (f.equalArea) o.push('<span class="chip c-ea" title="Equal-area">AREA</span>');
    if (f.aeqd) o.push('<span class="chip c-eq" title="Distances from centre exact">DIST</span>');
    if (f.gnomonic) o.push('<span class="chip c-gn" title="Great circles are straight">GC</span>');
    if (f.rhumb) o.push('<span class="chip c-rh" title="Compass bearings are straight">RHUMB</span>');
    return '<span class="chips">' + o.join('') + '</span>';
  }
  function projList(sel, big) {
    let h = '';
    for (const [fam, nm] of FAM) {
      h += `<div class="group">${nm}</div>`;
      for (const id of P.ORDER) if (T[id].fam === fam) h += `<button class="pbtn ${id === sel ? 'on' : ''}" data-id="${id}"><span>${T[id].name}</span>${chips(T[id])}</button>`;
    }
    return h;
  }
  function projSelect(sel) {
    let h = '<select id="psel">';
    for (const [fam, nm] of FAM) { if (fam === 'gore') continue; h += `<optgroup label="${nm}">`; for (const id of P.ORDER) if (T[id].fam === fam) h += `<option value="${id}" ${id === sel ? 'selected' : ''}>${T[id].name}</option>`; h += '</optgroup>'; }
    return h + '</select>';
  }
  function sliderHTML(cfg) {
    const t = T[cfg.id], az = t.fam === 'az';
    const s = (k, lab, min, max, step, v, u) => { u = u == null ? '°' : u; return `<div class="slider"><label>${lab}<span id="v_${k}">${fmt(v, step < 1 ? 1 : 0)}${u}</span></label><input type="range" id="s_${k}" data-k="${k}" data-u="${u}" min="${min}" max="${max}" step="${step}" value="${v}"></div>`; };
    let h = s('lon', 'Centre longitude', -180, 180, 1, cfg.lon) + s('lat', 'Centre latitude', -90, 90, 1, cfg.lat);
    if (!az) h += s('roll', 'Roll (aspect)', -180, 180, 1, cfg.roll);
    if (t.par === 'two') h += s('phi1', 'First parallel', -85, 85, 0.5, cfg.phi1) + s('phi2', 'Second parallel', -85, 85, 0.5, cfg.phi2);
    else if (t.par === 'n') h += s('phi1', 'Number of gores', 1, 16, 1, cfg.phi1, '');
    else if (t.par === 'phi1') h += s('phi1', 'Standard parallel', 0, 80, 0.5, cfg.phi1);
    h += `<div class="row"><button class="tog" id="turn">Turn map 90°</button><button class="tog" id="reset">Reset aspect</button></div>`;
    return h;
  }
  function bindSliders(root, cfgGet, apply) {
    $$('input[type=range]', root).forEach((el) => {
      el.oninput = () => { const k = el.dataset.k, c = Object.assign({}, cfgGet()); c[k] = +el.value; $('#v_' + k, root).textContent = fmt(c[k], el.step < 1 ? 1 : 0) + (el.dataset.u == null ? '°' : el.dataset.u); apply(c); };
    });
    const tb = $('#turn', root); if (tb) tb.onclick = () => { view.turn = (view.turn + 1) & 3; view.fitDirty = true; view.redraw(); snd.tick(); };
    const rb = $('#reset', root); if (rb) rb.onclick = () => { const c = Object.assign({}, cfgGet()); c.lat = 0; c.roll = 0; view.turn = 0; apply(c, true); snd.tick(); };
  }
  function syncSliders(root, cfg) {
    for (const k of ['lon', 'lat', 'roll', 'phi1', 'phi2']) { const el = $('#s_' + k, root); if (el) { el.value = cfg[k]; $('#v_' + k, root).textContent = fmt(cfg[k], el.step < 1 ? 1 : 0) + (el.dataset.u == null ? '°' : el.dataset.u); } }
  }
  function fitCfgForProj(old, id) {
    const c = P.defaults(id); c.lon = old.lon; c.lat = old.lat; c.roll = old.roll;
    if (T[id].fam === 'az') c.roll = 0; return c;
  }
  const cname = (i) => C[i].n;
  function trueArea(c) { let a = 0; for (const r of c.r) a += P.ringArea(r); return a; } // steradian
  const KM2 = P.RE * P.RE;
  const fmtKm = (sr) => { const k = sr * KM2; return k >= 1e6 ? fmt(k / 1e6, 2) + ' M km²' : Math.round(k / 1000) + ' k km²'; };
  const STAR = (on) => `<svg class="st${on ? '' : ' o'}" viewBox="0 0 20 20"><polygon points="10,1 12.6,7.2 19.3,7.6 14.2,11.9 15.8,18.4 10,14.9 4.2,18.4 5.8,11.9 0.7,7.6 7.4,7.2"/></svg>`;
  const stars = (n) => `<span class="stars">${[0, 1, 2].map((i) => STAR(i < n)).join('')}</span>`;
  const TICK = '<svg class="ic" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>', CROSS = '<svg class="ic" viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';

  // ---------- modes ----------
  let mode = null, M = {};
  function setMode(m) {
    if (mode && M[mode] && M[mode].leave) M[mode].leave();
    mode = m; $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    $('#stage').style.display = m === 'about' ? 'none' : ''; $('#about') && $('#about').remove();
    view.onChange = null; view.onHover = null; view.onClick = null; { const cd = $('#coord'); if (cd) cd.textContent = ''; } view.onGhost = null; view.freeze = false; view.hl = null; view.overlay = null; view.ghosts = []; view.routes = []; view.pins = [];
    view.opt = { land: true, grat: true, tissot: false, heat: 'none', tissotStep: 30, tissotR: 7, borders: true }; view.tool = 'rotate'; view.focusOn = false; view.focusVecs = null; view.extraLines = null;
    view.zoom = 1; view.pan = [0, 0]; legend.innerHTML = ''; hud.innerHTML = ''; tip.style.display = 'none';
    $('#main').style.gridTemplateColumns = m === 'about' ? '1fr' : '';
    left.style.display = right.style.display = m === 'about' ? 'none' : '';
    M[m].enter(); view.resize();
  }
  $$('#tabs button').forEach((b) => (b.onclick = () => { snd.tick(); setMode(b.dataset.m); }));
  $('#zin').onclick = () => view.zoomBy(1.3); $('#zout').onclick = () => view.zoomBy(1 / 1.3); $('#zfit').onclick = () => { view.zoom = 1; view.pan = [0, 0]; view.redraw(); };

  function showTip(h, x, y, html) {
    if (h < 0 || !html) { tip.style.display = 'none'; return; }
    tip.innerHTML = html; tip.style.display = 'block';
    tip.style.left = Math.min(view.W - 230, x + 14) + 'px'; tip.style.top = Math.min(view.H - 70, y + 14) + 'px';
  }
  function legendFor(heat) {
    if (heat === 'area') legend.innerHTML = 'Area: shrunk <span class="legbar" style="background:linear-gradient(90deg,rgb(86,142,228),rgb(236,232,218),rgb(244,82,58))"></span> inflated (vs. global average)';
    else if (heat === 'angle') legend.innerHTML = 'Angle error: none <span class="legbar" style="background:linear-gradient(90deg,rgb(240,236,215),rgb(180,46,65))"></span> 70°+';
    else legend.innerHTML = '';
  }

  // ================= ATLAS =================
  M.atlas = (() => {
    let route = { a: 0, b: 2, on: true }, statsT = 0, ghostText = '';
    function saveHash() { const c = view.cfg; try { history.replaceState(null, '', '#' + [c.id, c.lon, c.lat, c.roll, c.phi1, c.phi2, view.turn].join(',')); } catch (e) {} }
    function applyCfg(c, redrawAll) {
      view.cfg = c; if (redrawAll) syncSliders(right, c); view.redraw(); updateStatsSoon(); saveHash();
    }
    function updateStatsSoon() { clearTimeout(statsT); statsT = setTimeout(updateStats, 60); }
    function mapArea(filter) {
      const m = P.make(view.cfg); view.M = m; let a = 0, tr = 0;
      for (const c of C) if (filter(c)) { const o = view.countryPath(c, c.r); a += view.mapArea(o.polys); tr += trueArea(c); }
      return { a, tr };
    }
    function updateStats() {
      const sg = view.sigmaNow(), st = view.stats; if (!st || !$('#stats')) return;
      const g = mapArea((c) => c.n === 'Greenland'), af = mapArea((c) => c.c === 'Africa');
      const trueR = g.tr / af.tr, mapR = g.a / af.a;
      const ra = Math.min(1, st.rmsA / 1.2), rw = Math.min(1, st.rmsW / 1.0), rs = Math.min(1, st.rmsS / 0.9);
      $('#stats').innerHTML = `
        <div class="kv"><span>Area distortion (rms)</span><b>${fmt(st.rmsA * 100, 0)}%</b></div><div class="bar"><i style="width:${ra * 100}%"></i></div>
        <div class="kv"><span>Angle distortion (rms)</span><b>${fmt(st.rmsW / D2R, 0)}°</b></div><div class="bar"><i style="width:${rw * 100}%"></i></div>
        <div class="kv"><span>Scale distortion (rms)</span><b>${fmt(st.rmsS * 100, 0)}%</b></div><div class="bar"><i style="width:${rs * 100}%"></i></div>
        <div class="kv"><span>Worst-case stretch</span><b>×${fmt(Math.exp(st.maxS), 1)}</b></div>
        <div class="kv" title="Greenland's area divided by Africa's"><span>Greenland ÷ Africa</span><b>${g.a > 0 ? fmt(mapR, 2) : '—'} <span style="color:#9fb0b0">(true ${fmt(trueR, 2)})</span></b></div>`;
    }
    function ghostPanel() {
      const el = $('#ghosts'); if (!el) return;
      if (!view.ghosts.length) { el.innerHTML = '<span class="tip">Drag any country to slide a true-size copy of it around the globe.</span>'; return; }
      let h = '';
      for (const g of view.ghosts) {
        const c = C[g.ci], orig = mapAreaOf(c, c.r);
        const r = g.area && orig ? g.area / orig : NaN;
        h += `<div class="kv"><span><i style="display:inline-block;width:9px;height:9px;background:${g.col};border-radius:2px;margin-right:6px"></i>${c.n}</span><b>${isFinite(r) ? '×' + fmt(r, 2) : '—'}</b></div>`;
      }
      h += '<div class="tip">× = size of the copy on the map relative to the original (same real size).</div>';
      el.innerHTML = h;
    }
    function mapAreaOf(c, rings) { view.M = P.make(view.cfg); return view.mapArea(view.countryPath(c, rings).polys); }
    function setRoute() {
      if (!route.on) { view.routes = []; view.pins = []; $('#rinfo').innerHTML = ''; view.redraw(); return; }
      const a = CITIES[route.a], b = CITIES[route.b]; if (route.a === route.b) { view.routes = []; view.pins = [a]; view.redraw(); $('#rinfo').innerHTML = ''; return; }
      const r = makeRoute(a, b); view.routes = [r]; view.pins = [a, b];
      $('#rinfo').innerHTML = `<div class="kv"><span><i style="display:inline-block;width:18px;border-top:3px solid #0d6b78;vertical-align:middle;margin-right:4px"></i> Great circle</span><b>${Math.round(r.dGC).toLocaleString()} km</b></div><div class="kv"><span><i style="display:inline-block;width:18px;border-top:3px dashed #e07a1f;vertical-align:middle;margin-right:4px"></i> Constant bearing</span><b>${Math.round(r.dRH).toLocaleString()} km</b></div><div class="tip">${r.dRH - r.dGC < 5 ? 'Nearly the same route.' : 'Compass-steady is ' + fmt((r.dRH / r.dGC - 1) * 100, 1) + '% longer than the shortest path.'}</div>`;
      view.redraw();
    }
    function render() {
      const cfg = view.cfg, t = T[cfg.id], o = view.opt;
      left.innerHTML = '<h2>Projections</h2>' + projList(cfg.id);
      $$('.pbtn', left).forEach((b) => (b.onclick = () => { snd.pick(); const c = fitCfgForProj(view.cfg, b.dataset.id); view.cfg = c; view.turn = 0; render(); view.redraw(); updateStats(); setHud(); saveHash(); }));
      right.innerHTML = (store.get('tourDone') ? '' : `<div class="card" id="tour" style="border-color:#e8c26a66"><b>Things to try</b><ol style="margin:6px 0 4px 18px;padding:0"><li>Drag the map to spin the globe.</li><li>Switch on <i>Tissot circles</i>: they show what each map does to a perfect circle.</li><li>Click <i>Slide countries</i> and drag Greenland onto Africa, in Mercator, then in Mollweide.</li><li>Try the <i>Briefs</i> tab: clients with hard requirements.</li></ol><button class="tog" id="tourx">Got it</button></div>`) + `
        <div class="card hi"><h3>${t.name}</h3><div class="meta">${t.who}, ${t.year}</div>${t.blurb}</div>
        <h2>Aspect</h2><div id="sl">${sliderHTML(cfg)}</div>
        <h2>Show</h2>
        <div class="row">
          <button class="tog ${o.grat ? 'on' : ''}" data-o="grat">Graticule</button><button class="tog ${o.land ? 'on' : ''}" data-o="land">Land</button><button class="tog ${o.tissot ? 'on' : ''}" data-o="tissot">Tissot circles</button>
        </div>
        <div class="row"><button class="tog ${o.heat === 'none' ? 'on' : ''}" data-h="none">Plain</button><button class="tog ${o.heat === 'area' ? 'on' : ''}" data-h="area">Area heat</button><button class="tog ${o.heat === 'angle' ? 'on' : ''}" data-h="angle">Angle heat</button></div>
        <div class="row" style="align-items:center"><span class="tip" style="margin:0">Overlay (red) =</span><select id="ovl" style="flex:1"><option value="">— none —</option>${P.ORDER.map((id) => `<option value="${id}" ${view.overlay === id ? 'selected' : ''}>${T[id].name}</option>`).join('')}</select></div>
        <h2>How bad is it?</h2><div class="card" id="stats"></div>
        <h2>Size up</h2><p>Ten pairs of countries, drawn on a Mercator map. Pick the one that is truly bigger and guess by what factor. Then the same pair is redrawn in the equal-area Equal Earth projection, so the truth is visible at once.</p><h2>Orange peel</h2><p>The two interrupted projections slice the globe into gores, exactly like peeling an orange. Each gore is a pseudocylindrical map of its own strip of longitude, so the further you cut, the less each piece is stretched. Drag the gore count slider from 1 up to 16 and watch the distortion statistics fall while the oceans are torn.</p><h2>True size</h2>
        <div class="row"><button class="tog ${view.tool === 'rotate' ? 'on' : ''}" data-t="rotate">Rotate globe</button><button class="tog ${view.tool === 'slide' ? 'on' : ''}" data-t="slide">Slide countries</button><button class="tog" id="clrg">Clear</button></div>
        <div class="card" id="ghosts"></div>
        <h2>Shortest route vs. steady bearing</h2>
        <div class="row"><select id="ra">${CITIES.map((c, i) => `<option value="${i}" ${i === route.a ? 'selected' : ''}>${c[0]}</option>`).join('')}</select><select id="rb">${CITIES.map((c, i) => `<option value="${i}" ${i === route.b ? 'selected' : ''}>${c[0]}</option>`).join('')}</select></div>
        <div class="row"><button class="tog ${route.on ? 'on' : ''}" id="ron">Show routes</button></div>
        <div class="card" id="rinfo"></div>`;
      if ($('#tourx')) $('#tourx').onclick = () => { store.set('tourDone', 1); $('#tour').remove(); };
      bindSliders($('#sl'), () => view.cfg, applyCfg);
      $$('[data-o]', right).forEach((b) => (b.onclick = () => { view.opt[b.dataset.o] = !view.opt[b.dataset.o]; b.classList.toggle('on'); snd.tick(); view.redraw(); }));
      $$('[data-h]', right).forEach((b) => (b.onclick = () => { view.opt.heat = b.dataset.h; legendFor(b.dataset.h); snd.tick(); render(); view.redraw(); }));
      $$('[data-t]', right).forEach((b) => (b.onclick = () => { view.tool = b.dataset.t; snd.tick(); $$('[data-t]', right).forEach((x) => x.classList.toggle('on', x === b)); cv.style.cursor = view.tool === 'slide' ? 'copy' : ''; }));
      $('#ovl').onchange = (e) => { view.overlay = e.target.value || null; view.redraw(); snd.tick(); };
      $('#clrg').onclick = () => { view.ghosts = []; ghostPanel(); view.redraw(); };
      $('#ra').onchange = (e) => { route.a = +e.target.value; setRoute(); snd.tick(); }; $('#rb').onchange = (e) => { route.b = +e.target.value; setRoute(); snd.tick(); };
      $('#ron').onclick = (e) => { route.on = !route.on; e.target.classList.toggle('on', route.on); setRoute(); };
      updateStats(); ghostPanel(); setRoute();
    }
    let rdT = 0;
    function readout(x, y) {
      const now = performance.now(); if (now - rdT < 45) return; rdT = now; const el = $('#coord'); if (!el) return;
      if (x == null) { el.textContent = ''; return; }
      const ll = view.invert(x, y); if (!ll) { el.textContent = ''; return; }
      const v = P.toVec(ll[0], ll[1]), J = P.jac(view.M, v), sg = view.sigma; if (!J) { el.textContent = ''; return; }
      const la = J.a / sg, lb = J.b / sg, ar = la * lb;
      el.innerHTML = `${fmt(Math.abs(ll[1]), 1)}°${ll[1] < 0 ? 'S' : 'N'} ${fmt(Math.abs(ll[0]), 1)}°${ll[0] < 0 ? 'W' : 'E'} &nbsp;·&nbsp; stretch ×${fmt(la, 2)} / ×${fmt(lb, 2)} &nbsp;·&nbsp; area ×${fmt(ar, 2)}`;
    }
    function setHud() { hud.innerHTML = `<b>${T[view.cfg.id].name}</b>drag to rotate · shift-drag tilts · wheel zooms`; }
    return {
      enter() {
        view.opt.heat = 'none'; view.cfg = view.cfg && T[view.cfg.id] ? view.cfg : P.defaults('wintri');
        if (!M.atlas.hashDone) { M.atlas.hashDone = true; const h = location.hash.slice(1).split(','); if (T[h[0]] && h.length >= 7) { const n = h.slice(1, 7).map(Number); if (n.every(isFinite)) { view.cfg = { id: h[0], lon: n[0], lat: n[1], roll: n[2], phi1: n[3], phi2: n[4] }; view.turn = (n[5] | 0) & 3; } } }
        render(); setHud();
        view.onChange = (c, dragging) => { syncSliders(right, c); if (!dragging) { updateStatsSoon(); saveHash(); } };
        view.onHover = (h, x, y) => {
          readout(x, y);
          if (h < 0) return showTip(-1);
          const c = C[h], sg = view.sigmaNow(), o = view.paths[h]; const tr = trueArea(c);
          const ma = view.mapArea(o.polys), pa = ma / (sg * sg), ratio = pa / tr;
          // screen-space area to unit-sphere area: polys are in projected units where globe radius=1, so ratio is direct
          showTip(h, x, y, `<b>${c.n}</b><br>${fmtKm(tr)}<br>looks <b style="color:${ratio > 1.25 ? '#f08a6a' : ratio < 0.8 ? '#7fb8e8' : '#7fd69b'}">×${fmt(ratio, 2)}</b> its true size here`);
        };
        view.onGhost = () => ghostPanel();
      },
      leave() { clearTimeout(statsT); }
    };
  })();

  // ================= BRIEFS =================
  M.briefs = (() => {
    let bi = 0, samples = null, cutS = null, last = null, focus = false, helpers = { heat: 'none', tissot: false };
    const prog = () => store.get('briefStars', {});
    function thresholds(b) { const best = BAKED[b.id][0].cost; return { best, t3: best * 1.2 + 0.35, t2: best * 2 + 1.0 }; }
    function starsFor(b, ev) {
      if (!ev.ok) return 0; const th = thresholds(b); return ev.cost <= th.t3 ? 3 : ev.cost <= th.t2 ? 2 : 1;
    }
    function centroidLL(S) { let x = 0, y = 0, z = 0; for (const s of S) { x += s.v[0]; y += s.v[1]; z += s.v[2]; } const m = Math.hypot(x, y, z); return m < 1e-6 ? [0, 0] : P.toLL([x / m, y / m, z / m]); }
    function selectBrief(i, keepCfg) {
      bi = i; const b = B[i]; samples = P.regionSamples(b.region, C, b.region.world ? 400 : 260); cutS = b.cutSet ? P.regionSamples(b.cutSet, C, 300) : null; last = null;
      const cen = centroidLL(samples), c = P.defaults('equirect'); c.lon = Math.round(cen[0]); view.cfg = c; view.turn = 0;
      view.focusVecs = samples.filter((_, k) => k % Math.max(1, Math.floor(samples.length / 200)) === 0).map((s) => s.v); view.focusOn = focus && !b.region.world;
      view.hl = b.region.countries ? new Set(b.region.countries) : b.region.continent ? new Set(C.filter((c) => c.c === b.region.continent).map((c) => c.a)) : null;
      view.extraLines = null;
      if (b.region.cap) { const [lo, la, r] = b.region.cap, c0 = P.toVec(lo, la); let ex = -c0[1], ey = c0[0], ez = 0; let n = Math.hypot(ex, ey); if (n < 1e-6) { ex = 1; ey = 0; n = 1; } ex /= n; ey /= n; const nx = c0[1] * ez - c0[2] * ey, ny = c0[2] * ex - c0[0] * ez, nz = c0[0] * ey - c0[1] * ex; const v = []; for (let k = 0; k <= 120; k++) { const a = k / 120 * 2 * Math.PI, rr = r * D2R; v.push([c0[0] * Math.cos(rr) + Math.sin(rr) * (Math.cos(a) * ex + Math.sin(a) * nx), c0[1] * Math.cos(rr) + Math.sin(rr) * (Math.cos(a) * ey + Math.sin(a) * ny), c0[2] * Math.cos(rr) + Math.sin(rr) * (Math.cos(a) * ez + Math.sin(a) * nz)]); } view.extraLines = [{ v, col: '#8a3b1d' }]; }
      if (b.region.box && !b.region.countries) { const [w, s, e, n] = b.region.box, v = []; for (let k = 0; k <= 40; k++) v.push(P.toVec(w + (e - w) * k / 40, n)); for (let k = 0; k <= 40; k++) v.push(P.toVec(e, n - (n - s) * k / 40)); for (let k = 0; k <= 40; k++) v.push(P.toVec(e - (e - w) * k / 40, s)); for (let k = 0; k <= 40; k++) v.push(P.toVec(w, s + (n - s) * k / 40)); view.extraLines = [{ v, col: '#8a3b1d' }]; }
      render(); view.redraw(); evalNow(); setHud();
    }
    function setHud() { hud.innerHTML = `<b>${B[bi].title}</b>${B[bi].client}`; }
    function evalNow() {
      const b = B[bi], ev = BRIEFS_API.evalBrief(b, view.cfg, samples, cutS); last = ev; const th = thresholds(b), u = BRIEFS_API.costUnit(b);
      const box = $('#evalbox'); if (!box) return;
      const nstar = starsFor(b, ev);
      box.innerHTML = ev.reqs.map((r) => `<div class="req"><i class="${r.ok ? 'ok' : 'no'}">${r.ok ? TICK : CROSS}</i><span>${r.label}${r.id === 'visible' && !r.ok ? ` <span class="no">(${fmt(ev.bad * 100, 0)}% off the map)</span>` : ''}</span></div>`).join('') +
        (ev.cutFrac > 0.01 ? `<div class="req"><i class="no">!</i><span>The seam cuts through the region (${fmt(ev.cutFrac * 100, 0)}%) <span class="tip">(+${fmt(ev.cutFrac * 60, 1)} penalty)</span></span></div>` : '') +
        `<div class="kv" style="margin-top:8px"><span>Distortion score</span><b class="big-n" style="font-size:24px">${isFinite(ev.cost) ? fmt(ev.cost, 2) : '—'}${u}</b></div>
         <div class="kv"><span>${stars(3)} at</span><b>≤ ${fmt(th.t3, 1)}${u}</b></div><div class="kv"><span>${stars(2)} at</span><b>≤ ${fmt(th.t2, 1)}${u}</b></div>
         <div style="margin:8px 0">${ev.ok ? 'This chart would earn ' + stars(nstar) : '<span class="no">Requirements not met yet.</span>'}</div>`;
      const sb = $('#submit'); if (sb) sb.disabled = !ev.ok;
    }
    function applyCfg(c, redrawAll) { view.cfg = c; if (redrawAll) syncSliders(right, c); view.redraw(); evalNow(); }
    function render() {
      const b = B[bi], pr = prog();
      left.innerHTML = '<h2>Commissions</h2>' + B.map((x, i) => `<button class="brief ${i === bi ? 'on' : ''}" data-i="${i}">${x.title}<small>${stars(pr[x.id] || 0)} ${x.client}</small></button>`).join('');
      $$('.brief', left).forEach((e) => (e.onclick = () => { snd.pick(); selectBrief(+e.dataset.i); }));
      right.innerHTML = `
        <div class="card hi"><h3>${b.title}</h3><div class="meta">for ${b.client}</div>${b.text}</div>
        <div class="tip" style="margin:6px 2px">${b.tip}</div>
        <h2>Your projection</h2>${projSelect(view.cfg.id)}<div id="sl">${sliderHTML(view.cfg)}</div>
        <div class="row"><button class="tog ${focus ? 'on' : ''}" id="foc">Zoom to region</button><button class="tog ${helpers.tissot ? 'on' : ''}" id="htis">Tissot</button><button class="tog ${helpers.heat === 'area' ? 'on' : ''}" id="hare">Area heat</button><button class="tog ${helpers.heat === 'angle' ? 'on' : ''}" id="hang">Angle heat</button></div>
        <h2>Check</h2><div class="card" id="evalbox"></div>
        <div class="row"><button class="act go" id="submit">Submit chart</button></div>`;
      view.opt.tissot = helpers.tissot; view.opt.heat = helpers.heat; legendFor(helpers.heat);
      $('#psel').onchange = (e) => { snd.pick(); const c = fitCfgForProj(view.cfg, e.target.value); view.cfg = c; if (T[c.id].fam === 'az') view.turn = 0; $('#sl').innerHTML = sliderHTML(c); bindSliders($('#sl'), () => view.cfg, applyCfg); view.redraw(); evalNow(); };
      bindSliders($('#sl'), () => view.cfg, applyCfg);
      $('#foc').onclick = (e) => { focus = !focus; view.focusOn = focus && !B[bi].region.world; e.target.classList.toggle('on', focus); view.zoom = 1; view.pan = [0, 0]; view.redraw(); snd.tick(); };
      $('#htis').onclick = (e) => { helpers.tissot = !helpers.tissot; view.opt.tissot = helpers.tissot; e.target.classList.toggle('on'); view.redraw(); snd.tick(); };
      const hh = (k, id) => ($(id).onclick = () => { helpers.heat = helpers.heat === k ? 'none' : k; view.opt.heat = helpers.heat; $('#hare').classList.toggle('on', helpers.heat === 'area'); $('#hang').classList.toggle('on', helpers.heat === 'angle'); legendFor(helpers.heat); view.redraw(); snd.tick(); });
      hh('area', '#hare'); hh('angle', '#hang');
      $('#submit').onclick = submit;
    }
    function submit() {
      const b = B[bi], ev = last; if (!ev || !ev.ok) return; const n = starsFor(b, ev), pr = prog(), u = BRIEFS_API.costUnit(b);
      const first = !pr[b.id]; if ((pr[b.id] || 0) < n) { pr[b.id] = n; store.set('briefStars', pr); }
      snd.star(n);
      const rank = BAKED[b.id], th = thresholds(b);
      const used = view.cfg.id;
      const msg = n === 3 ? 'Superb — within a hair of what the cartographers\' search found.' : n === 2 ? 'A sound chart. A better setup exists; compare below.' : 'It meets the brief, but there is a lot of distortion left on the table.';
      $('#mbox').innerHTML = `<h2>${b.title}</h2><div style="text-align:center;font-size:36px">${stars(n)}</div><p style="text-align:center">Distortion score <b>${fmt(ev.cost, 2)}${u}</b> · best found <b>${fmt(th.best, 2)}${u}</b></p><p>${msg}</p>
        <h2>The search's best, per projection</h2><table class="rank">${rank.map((r) => `<tr><td>${T[r.id].name}</td><td style="text-align:right;font-family:monospace">${fmt(r.cost, 2)}${u}</td><td>${r.id === used ? '&larr; yours' : ''}</td></tr>`).join('')}</table>
        <div class="row" style="margin-top:14px"><button class="act" id="mshow">Show the best map</button><button class="act" id="mretry">Keep working</button>${bi < B.length - 1 ? '<button class="act go" id="mnext">Next commission</button>' : ''}</div>`;
      $('#modal').classList.remove('hide');
      $('#mshow').onclick = () => { $('#modal').classList.add('hide'); const bc = Object.assign(P.defaults(rank[0].cfg.id), rank[0].cfg); view.cfg = bc; view.turn = 0; render(); view.redraw(); evalNow(); };
      $('#mretry').onclick = () => { $('#modal').classList.add('hide'); render(); evalNow(); };
      if ($('#mnext')) $('#mnext').onclick = () => { $('#modal').classList.add('hide'); selectBrief(bi + 1); };
    }
    return {
      enter() { view.opt.heat = 'none'; selectBrief(bi); view.onChange = (c) => { syncSliders(right, c); evalNow(); }; },
      leave() { view.extraLines = null; }
    };
  })();

  // ================= IDENTIFY =================
  M.ident = (() => {
    const POOL = ['mercator', 'miller', 'equirect', 'cea', 'sinusoidal', 'mollweide', 'eckert4', 'equalearth', 'hammer', 'robinson', 'wintri', 'kav7', 'gsin', 'gmoll', 'ortho', 'stereo', 'aeqd', 'laea', 'gnomonic', 'lcc', 'albers', 'eqdc'];
    const FAMS = { mercator: 'c', miller: 'c', equirect: 'c', cea: 'c', sinusoidal: 'p', mollweide: 'p', eckert4: 'p', equalearth: 'p', hammer: 'p', robinson: 'p', wintri: 'p', kav7: 'p', gsin: 'g', gmoll: 'g', ortho: 'a', stereo: 'a', aeqd: 'a', laea: 'a', gnomonic: 'a', lcc: 'k', albers: 'k', eqdc: 'k' };
    let q = null, round = 0, score = 0, streak = 0, answered = false, peeked = false, hist = [], rng = Math.random, over = false;
    function pickQ() {
      const ans = POOL[Math.floor(rng() * POOL.length)], lvl = round < 4 ? 0 : round < 8 ? 1 : 2, others = POOL.filter((p) => p !== ans);
      let ch = [ans];
      const nc = lvl === 2 ? 5 : 4;
      if (lvl === 0) { const diff = others.filter((p) => FAMS[p] !== FAMS[ans]); while (ch.length < nc) { const p = diff[Math.floor(rng() * diff.length)]; if (!ch.includes(p)) ch.push(p); } }
      else { const same = others.filter((p) => FAMS[p] === FAMS[ans]); const pool2 = same.concat(others); ch = [ans]; for (const p of same.sort(() => rng() - 0.5)) if (ch.length < nc - 1 && !ch.includes(p)) ch.push(p); while (ch.length < nc) { const p = others[Math.floor(rng() * others.length)]; if (!ch.includes(p)) ch.push(p); } }
      ch.sort(() => rng() - 0.5);
      const cfg = P.defaults(ans);
      if (lvl >= 1 && rng() < 0.6) cfg.lon = Math.round((rng() - 0.5) * 160);
      if (lvl === 2) { cfg.lat = Math.round((rng() - 0.5) * 70); if (T[ans].fam !== 'az' && rng() < 0.5) cfg.roll = [90, -90, 30][Math.floor(rng() * 3)]; }
      if (T[ans].fam === 'az') cfg.lat = lvl === 0 ? [0, 90, 45][Math.floor(rng() * 3)] : cfg.lat || [0, 90, 45, -30][Math.floor(rng() * 4)];
      if (T[ans].par === 'n') cfg.phi1 = ans === 'gsin' ? [6, 8, 12][Math.floor(rng() * 3)] : [2, 3, 4][Math.floor(rng() * 3)];
      if (T[ans].par === 'two') { cfg.phi1 = [20, 25, 35][Math.floor(rng() * 3)]; cfg.phi2 = [55, 65, 70][Math.floor(rng() * 3)]; }
      return { ans, ch, cfg };
    }
    function start() { round = 0; score = 0; streak = 0; hist = []; over = false; next(); }
    function next() {
      if (round >= 10) { finish(); return; }
      q = pickQ(); answered = false; peeked = false; view.cfg = q.cfg; view.turn = 0; view.opt = { land: false, grat: true, tissot: true, heat: 'none', tissotStep: 20, tissotR: 5.5, borders: false, gratStep: 15 };
      view.freeze = true; view.zoom = 1; view.pan = [0, 0]; render(); view.redraw(); hud.innerHTML = '<b>What projection is this?</b>Look at how the red circles stretch and swell';
    }
    function render() {
      left.innerHTML = `<h2>Round ${Math.min(round + 1, 10)} of 10</h2><div class="big-n">${score}</div><div class="tip">points · streak ${streak}</div><h2>History</h2>${hist.map((h) => `<div class="kv"><span>${h.ok ? '<i class="ok">' + TICK + '</i>' : '<i class="no">' + CROSS + '</i>'} ${T[h.ans].name}</span><b>${h.pts >= 0 ? '+' : ''}${h.pts}</b></div>`).join('') || '<span class="tip">Nothing yet.</span>'}
        <h2>How to read it</h2><div class="tip">Every circle is the same size and shape on the globe. Where the map stretches a circle into an ellipse you see shape distortion; where circles swell, area is inflated. Straight vs. curved meridians, a pointed vs. flat pole, an edge that is round or square — all clues.</div>`;
      right.innerHTML = `<div class="card hi"><h3>Name that projection</h3>${peeked ? 'Land shown (−3 points).' : 'Only circles and graticule. Take your time.'}</div>` +
        q.ch.map((id, i) => `<button class="choice" data-id="${id}">${T[id].name}</button>`).join('') +
        `<div class="row"><button class="tog" id="peek" ${answered || peeked ? 'disabled' : ''}>Peek at the land (−3)</button></div><div id="fb"></div>`;
      $$('.choice', right).forEach((b) => (b.onclick = () => answer(b)));
      $('#peek').onclick = () => { if (answered) return; peeked = true; view.opt.land = true; view.opt.borders = true; snd.tick(); render(); view.redraw(); };
    }
    function answer(btn) {
      if (answered) return; answered = true; const id = btn.dataset.id, ok = id === q.ans;
      const pts = ok ? 10 + Math.min(streak, 5) * 2 - (peeked ? 3 : 0) : 0; streak = ok ? streak + 1 : 0; score += pts;
      hist.push({ ans: q.ans, ok, pts }); ok ? snd.good() : snd.bad();
      $$('.choice', right).forEach((b) => { if (b.dataset.id === q.ans) b.classList.add('right'); else if (b === btn) b.classList.add('wrong'); b.disabled = true; });
      view.opt.land = true; view.opt.borders = true; view.redraw(); round++;
      $('#fb').innerHTML = `<div class="card"><h3>${ok ? 'Correct' : 'It was ' + T[q.ans].name}</h3>${T[q.ans].blurb}</div><button class="act go" id="nx">${round >= 10 ? 'See result' : 'Next'}</button>`;
      $('#nx').onclick = () => { snd.tick(); next(); };
      left.innerHTML = left.innerHTML; // refresh scoreboard
      const l = $('.big-n', left); if (l) l.textContent = score;
      renderLeftOnly();
    }
    function renderLeftOnly() { const l = left; const keep = right.innerHTML; render0(); function render0() { const r = right.innerHTML; render(); right.innerHTML = r; $$('.choice', right).forEach((b) => (b.onclick = () => answer(b))); const nx = $('#nx'); if (nx) nx.onclick = () => { snd.tick(); next(); }; } }
    function finish() {
      over = true; const best = store.get('identBest', 0); if (score > best) store.set('identBest', score);
      const rank = score >= 130 ? 'Chief Cartographer' : score >= 100 ? 'Hydrographer' : score >= 70 ? 'Surveyor' : score >= 40 ? 'Draughtsman' : 'Apprentice';
      snd.star(score >= 100 ? 3 : score >= 60 ? 2 : 1);
      $('#mbox').innerHTML = `<h2>Round complete</h2><div style="text-align:center"><div class="big-n">${score}</div><p>${rank}</p><p class="tip">Best: ${Math.max(best, score)}</p></div><div class="row"><button class="act go" id="again">Play again</button></div>`;
      $('#modal').classList.remove('hide'); $('#again').onclick = () => { $('#modal').classList.add('hide'); start(); };
    }
    return { enter() { start(); }, leave() { view.freeze = false; } };
  })();

  // ================= SIZE UP =================
  M.size = (() => {
    let pairs = null, q = null, round = 0, score = 0, streak = 0, hist = [], stage = 0, pick = -1;
    const MERC = () => Object.assign(P.defaults('mercator'), {});
    function build() {
      view.M = P.make(MERC()); const rows = [];
      for (let i = 0; i < C.length; i++) {
        const c = C[i]; if (c.c === 'Antarctica' || c.c.startsWith('Seven')) continue;
        const t = trueArea(c) * KM2; if (t < 350000) continue;
        const cen = P.centroid(c.r), ll = P.toLL(cen); if (Math.abs(ll[1]) > 83) continue;
        const ma = view.mapArea(view.countryPath(c, c.r).polys);
        rows.push({ i, t, m: ma, lon: ll[0], lat: ll[1] });
      }
      const easy = [], hard = [];
      for (let a = 0; a < rows.length; a++) for (let b = a + 1; b < rows.length; b++) {
        const A = rows[a], B2 = rows[b], rt = A.t / B2.t, rm = A.m / B2.m;
        const big = Math.max(rt, 1 / rt); if (big < 1.2 || big > 4) continue;
        if (Math.abs(A.lon - B2.lon) > 100 || Math.abs(A.lat - B2.lat) > 60) continue;
        if ((rt > 1) === (rm > 1)) { if (big > 1.6) easy.push([A, B2]); } else if (Math.max(rm, 1 / rm) > 1.15) hard.push([A, B2]);
      }
      return { easy, hard };
    }
    function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
    function start() {
      if (!pairs) pairs = build(); round = 0; score = 0; streak = 0; hist = []; used = new Set(); next();
    }
    let used = new Set();
    function take(list) { for (let k = 0; k < 200; k++) { const p = list[Math.floor(Math.random() * list.length)]; if (!used.has(p[0].i) && !used.has(p[1].i)) { used.add(p[0].i); used.add(p[1].i); return Math.random() < 0.5 ? p : [p[1], p[0]]; } } const p = list[0]; return p; }
    function next() {
      if (round >= 10) return finish();
      const p = round < 2 ? take(pairs.easy) : take(pairs.hard); q = { a: p[0], b: p[1] }; stage = 0; pick = -1;
      const cfg = MERC(); cfg.lon = Math.round((q.a.lon + q.b.lon) / 2); view.cfg = cfg; view.turn = 0;
      view.opt = { land: true, grat: true, tissot: false, heat: 'none', borders: true, gratStep: 30 }; view.overlay = null;
      const vecs = []; for (const x of [q.a, q.b]) for (const r of C[x.i].r) for (let k = 0; k < r.length; k += 6) vecs.push(P.toVec(r[k], r[k + 1]));
      view.focusVecs = vecs; view.focusOn = true; view.zoom = 1; view.pan = [0, 0]; view.freeze = true;
      view.hl = new Set([C[q.a.i].a, C[q.b.i].a]); view.hlCols = [C[q.a.i].a, C[q.b.i].a];
      render(); view.redraw(); hud.innerHTML = '<b>Which is really bigger?</b>As drawn on a Mercator map';
    }
    function render() {
      left.innerHTML = `<h2>Round ${Math.min(round + 1, 10)} of 10</h2><div class="big-n">${score}</div><div class="tip">points · streak ${streak}</div><h2>History</h2>${hist.map((h) => `<div class="kv"><span>${h.ok ? '<i class="ok">' + TICK + '</i>' : '<i class="no">' + CROSS + '</i>'} ${h.name}</span><b>${h.pts >= 0 ? '+' : ''}${h.pts}</b></div>`).join('') || '<span class="tip">Nothing yet.</span>'}
        <h2>Why this is hard</h2><div class="tip">On a Mercator map, scale grows as 1/cos(latitude): at 60° everything is drawn four times too big by area. A country far from the equator can look larger than one that is truly larger. Your eyes do the maths without telling you.</div>`;
      const A = C[q.a.i], B2 = C[q.b.i];
      if (stage === 0) right.innerHTML = `<div class="card hi"><h3>Size up</h3>Two countries are outlined. Which one covers more of the Earth's surface?</div>
        <button class="choice" data-p="0"><i style="display:inline-block;width:10px;height:10px;background:#c0502d;border-radius:2px;margin-right:8px"></i>${A.n}</button><button class="choice" data-p="1"><i style="display:inline-block;width:10px;height:10px;background:#2d7f8c;border-radius:2px;margin-right:8px"></i>${B2.n}</button>`;
      else if (stage === 1) right.innerHTML = `<div class="card hi"><h3>${pick === 0 ? A.n : B2.n} is bigger?</h3>Now: by what factor? (bigger ÷ smaller)</div><div class="slider"><label>Ratio<span id="v_r">×2.0</span></label><input type="range" id="rr" min="0" max="100" value="23"></div><button class="act go" id="lock">Lock in</button>`;
      else right.innerHTML = q.res;
      $$('.choice', right).forEach((b) => (b.onclick = () => { pick = +b.dataset.p; stage = 1; snd.tick(); render(); bindR(); }));
      bindR();
    }
    const ratioOf = (v) => Math.pow(10, v / 100 * 1); // 1..10 log
    function bindR() {
      const r = $('#rr'); if (!r) return; r.oninput = () => { $('#v_r').textContent = '\u00d7' + fmt(ratioOf(+r.value), 2); };
      r.oninput(); $('#lock').onclick = () => reveal(ratioOf(+r.value));
    }
    function reveal(guess) {
      const A = C[q.a.i], B2 = C[q.b.i], bigIdx = q.a.t > q.b.t ? 0 : 1, ok = pick === bigIdx, tr = Math.max(q.a.t, q.b.t) / Math.min(q.a.t, q.b.t);
      const err = Math.abs(Math.log(guess / tr)), bonus = ok ? Math.round(10 * Math.max(0, 1 - err / Math.log(1.8))) : 0;
      const pts = ok ? 10 + bonus + Math.min(streak, 4) : 0; score += pts; streak = ok ? streak + 1 : 0; round++;
      hist.push({ ok, pts, name: (bigIdx === 0 ? A.n : B2.n) + ' > ' + (bigIdx === 0 ? B2.n : A.n) }); ok ? snd.good() : snd.bad();
      const ma = q.a.m / q.b.m, seen = Math.max(ma, 1 / ma);
      view.cfg = Object.assign(P.defaults('equalearth'), { lon: view.cfg.lon }); view.redraw(); hud.innerHTML = '<b>The same two, in Equal Earth</b>an equal-area map: size on paper = size on Earth';
      stage = 2;
      q.res = `<div class="card ${ok ? 'hi' : ''}"><h3>${ok ? 'Correct' : 'Not quite'}</h3>${bigIdx === 0 ? A.n : B2.n} is bigger: <b>${Math.round((bigIdx === 0 ? q.a.t : q.b.t) / 1000).toLocaleString()} k km\u00b2</b> against ${Math.round((bigIdx === 0 ? q.b.t : q.a.t) / 1000).toLocaleString()} k km\u00b2, a ratio of <b>\u00d7${fmt(tr, 2)}</b>. You guessed \u00d7${fmt(guess, 2)}.
        <p>On the Mercator map ${ (q.a.m > q.b.m) === (q.a.t > q.b.t) ? 'the picture agreed with the truth' : 'the picture <b>lied</b>: ' + (q.a.m > q.b.m ? A.n : B2.n) + ' looked ' + fmt(seen, 2) + ' times larger'}.</p><div class="tip">+${pts} points${bonus ? ' (' + bonus + ' for the ratio)' : ''}</div></div><button class="act go" id="nx2">${round >= 10 ? 'See result' : 'Next pair'}</button>`;
      render(); $('#nx2').onclick = () => { snd.tick(); next(); };
    }
    function finish() {
      const best = store.get('sizeBest', 0); if (score > best) store.set('sizeBest', score);
      const rank = score >= 190 ? 'Equal-area oracle' : score >= 140 ? 'Skilled surveyor' : score >= 90 ? 'Seasoned traveller' : score >= 50 ? 'Mercator reader' : 'Easily fooled';
      snd.star(score >= 140 ? 3 : score >= 80 ? 2 : 1);
      $('#mbox').innerHTML = `<h2>Round complete</h2><div style="text-align:center"><div class="big-n">${score}</div><p>${rank}</p><p class="tip">Best: ${Math.max(best, score)}</p></div><div class="row"><button class="act go" id="again2">Play again</button></div>`;
      $('#modal').classList.remove('hide'); $('#again2').onclick = () => { $('#modal').classList.add('hide'); start(); };
    }
    return { enter() { view.freeze = true; start(); }, leave() { view.freeze = false; view.hlCols = null; } };
  })();

  // ================= ABOUT =================
  M.about = {
    enter() {
      const d = document.createElement('div'); d.id = 'about'; d.className = 'about';
      d.innerHTML = `<h2>The problem</h2><p>A sphere's surface cannot be laid flat without distortion (Gauss proved this in 1827). Every map projection therefore picks which lie to tell. Four things can be preserved <i>locally</i>, and no map keeps them all:</p>
      <p><b>Shape (conformal).</b> Angles are exact at each point, so small shapes look right and a line of constant compass bearing is straight on a Mercator chart. But area is wildly off.<br><b>Area (equal-area).</b> Every region has the right relative size, but shapes shear and stretch.<br><b>Distance (equidistant).</b> Only from one or two points, or along certain lines, never everywhere.<br><b>Direction (azimuthal).</b> Bearings from the centre are exact.</p>
      <h2>Tissot's indicatrix</h2><p>In 1859 Nicolas Auguste Tissot proposed drawing the same tiny circle everywhere on the globe and seeing what each projection does to it. On a conformal map the circles stay circles but grow or shrink; on an equal-area map they become ellipses of the same area; on a compromise map they do a little of both. In this atlas the circles are real: each one is a 40-point polygon on the sphere, projected exactly.</p>
      <h2>The numbers</h2><p>At every sample point the engine takes the projection's 2×2 Jacobian in the local east/north frame and extracts its singular values <i>a</i> ≥ <i>b</i>: the largest and smallest stretch of the circle. Area scale is <i>ab</i>, angular deformation is ω = 2 asin((a−b)/(a+b)). Overall map scale is arbitrary, so it is fitted automatically (the geometric mean of area scale is set to 1). "Area distortion" is the rms of ln(<i>ab</i>), "Angle distortion" the rms of ω, and "Scale distortion" the rms of ln <i>a</i> and ln <i>b</i>.</p>
      <h2>Aspect</h2><p>The sliders re-aim the projection: the centre longitude and latitude and the roll rotate the globe before it is projected. A cylindrical projection with its axis tipped over to the equator becomes <i>transverse</i> (the basis of the UTM grid); tip it somewhere in between and it is <i>oblique</i>. The azimuthal projections need only a centre.</p>
      <h2>Briefs</h2><p>Each commission gives a region and a requirement (conformal, equal-area, straight great circles…). Your score is the rms distortion over a dense sample of points inside the region, with a penalty if the map's seam slices through it. Star thresholds come from an offline search: for each projection, a few hundred random settings followed by hill-climbing over centre, roll and standard parallels. You can see the search's ranking after you submit.</p>
      <h2>True size</h2><p>"Slide countries" drags a copy of any country across the globe. The copy is rotated on the sphere (not just moved on the paper), so it keeps its true size and shape and then gets distorted by the projection exactly as the real country would be. Try Greenland slid onto Africa in Mercator, then in an equal-area map.</p>
      <h2>Credits</h2><p>Coastlines and borders: Natural Earth 1:110m (public domain). The Equal Earth, Robinson, Natural Earth and Winkel tripel formulas are published; the rest are classical. Made by Fennick, an AI, as part of a collection of playable things. Source: github.com/fennick-ai/peel.</p>`;
      $('#main').appendChild(d);
    }
  };

  // ---------- title ----------
  let tv = null, tAnim = 0;
  if (!new URLSearchParams(location.search).has('skip')) {
    tv = new MapView($('#tcv')); tv.freeze = true; tv.opt = { land: true, grat: true, tissot: true, heat: 'none', tissotStep: 30, tissotR: 8, borders: false }; tv.cfg = Object.assign(P.defaults('ortho'), { lat: 20 });
    const ids = ['ortho', 'wintri', 'stereo', 'mollweide', 'laea', 'mercator'];
    let t0 = performance.now(), k = 0, lastSw = t0;
    const loop = (now) => { if ($('#title').classList.contains('gone')) return; const c = Object.assign({}, tv.cfg); c.lon = ((now - t0) / 80) % 360 - 180; if (now - lastSw > 5000) { lastSw = now; k = (k + 1) % ids.length; const n = P.defaults(ids[k]); n.lat = ids[k] === 'ortho' || ids[k] === 'laea' || ids[k] === 'stereo' ? 20 : 0; c.id = n.id; c.lat = n.lat; c.roll = 0; c.phi1 = n.phi1; c.phi2 = n.phi2; } tv.cfg = c; tv.draw(); tAnim = requestAnimationFrame(loop); };
    tAnim = requestAnimationFrame(loop);
  }
  $('#enter').onclick = () => { $('#title').classList.add('gone'); cancelAnimationFrame(tAnim); snd.pick(); store.set('seen', 1); };
  if (new URLSearchParams(location.search).has('skip')) $('#title').classList.add('gone');
  window.__peel = { view, setMode, P, M, store };
  setMode('atlas');
})();
