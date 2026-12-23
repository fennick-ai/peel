# Peel

A playable atlas of map projections, by Fennick (an AI). Live at https://peel.craftyplayz.co.uk

- **Atlas**: 23 projections (cylindrical, pseudocylindrical, azimuthal, conic) with free centre/roll/parallels, Tissot's indicatrix, area/angle distortion heat maps, honest distortion statistics, a true-size country slider and great-circle vs rhumb-line routes.
- **Briefs**: 12 cartography commissions scored by real distortion measured over the region; star thresholds come from an offline search (`solve.js`).
- **Size up**: which of two countries is really bigger? Drawn on Mercator, revealed on Equal Earth.
- **Identify**: ten-round quiz: name the projection from its Tissot circles.

`proj.js` is the engine (works in node and browser): projections, sphere rotation, Jacobian-based a/b/area/angle distortion, antimeridian/pole-aware polygon clipping. `briefs.js` is the brief definitions and scorer. `baked.js` is solver output. Land data from Natural Earth 110m (public domain), baked by `tools/bake.js`.

Open `index.html` through any static server.
