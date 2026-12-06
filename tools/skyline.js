/* Is there anything to LOOK at?  node tools/skyline.js
   The complaint was that the top of the map is empty: you see ground and
   then nothing. So count, per frame of ordinary play, how much of what is
   drawn stands tall enough to break the horizon. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60, SECS = 150, RUNS = 4;
/* THE RADIUS THE RENDERER ACTUALLY DRAWS TO, read from the world rather
   than written down here. It said 2.3 while the renderer drew to 3.2 and,
   since the far scatter, well past that - so "nothing in view" was being
   decided inside a circle half the area of the one on screen. */
var DRAW = W.drawPad();
var FAR = W.farPad(), FAR_ANG = 0.012;

var tall = 0, big = 0, huge = 0, frames = 0, drawn = 0, none = 0, empty = 0, skins = {};
/* HOW FULL THE GROUND IS AT EACH RANGE, counted as the renderer counts it.
   "A big span of empty near a very large item" is a thing a total cannot
   see: the disc can hold two thousand bodies and still be bare from the
   cull edge out, because that is a quarter of the radius and most of the
   area. So the drawn count is split by how far out it is. */
var BANDS = [[0, 3.2], [3.2, 4.2], [4.2, 5.5], [5.5, 7.0]];
var bandN = [0, 0, 0, 0], bandA = [0, 0, 0, 0];
var band = [0, 1, 2, 3].map(function () { return { f: 0, t: 0, none: 0, n: 0 }; });
var BN = ['under 80cm', '0.8 - 2m', '2 - 6m', 'over 6m'];
for (var r = 0; r < RUNS; r++) {
  var seed = (5150 + r * 7919) >>> 0;
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
  var dir = rng.range(0, M.TAU);
  for (var i = 0; i < Math.round(SECS / DT); i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    if (w.time - w.blockAt < 0.5) {
      var wa = Math.atan2(w.blockZ, w.blockX);
      var tn = ((wa - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (tn < 0 ? -1 : 1) * Math.min(Math.abs(tn), DT * 4.0);
    }
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    if (i % 15) continue;
    frames++;
    var b = w.ball, view = b.r * 6 * DRAW, v2 = view * view, n = 0, t = 0;
    for (var j = 0; j < w.bodies.length; j++) {
      var o = w.bodies[j];
      var dx = o.p[0] - b.p[0], dz = o.p[2] - b.p[2];
      var d2 = dx * dx + dz * dz;
      if (d2 > v2) {
        /* past the full-density disc the renderer keeps whatever still
           subtends a pixel or so - the same FAR_ANG test, so this counts
           what is on the screen and not what is near */
        if (d2 > view * view * (FAR / DRAW) * (FAR / DRAW)) continue;
        var fsz = 2 * Math.max(o.h[0], o.h[1], o.h[2]);
        if (fsz * fsz < d2 * FAR_ANG * FAR_ANG) continue;
      }
      n++;
      var dd = Math.sqrt(d2) / (b.r * 6);
      for (var bk = 0; bk < 4; bk++) {
        if (dd >= BANDS[bk][0] && dd < BANDS[bk][1]) bandN[bk]++;
      }
      /* taller than the ball is wide = it shows above the skyline */
      var h = o.h[1] * 2 / (b.r * 2);
      if (h >= 1) t++;
      if (h >= 3) big++;
      if (h >= 6) huge++;
      skins[W.tierName(o.tier)] = skins[W.tierName(o.tier)] || {};
      skins[W.tierName(o.tier)][o.skin % 8] = 1;
    }
    drawn += n; tall += t;
    if (t === 0) none++;
    if (n === 0) empty++;
    /* by how big YOU are, because once you are twenty metres across
       nothing in a sweet shop is taller than you and nothing should be */
    for (var ak = 0; ak < 4; ak++) {
      bandA[ak] += Math.PI * 36 * (BANDS[ak][1] * BANDS[ak][1] -
                                   BANDS[ak][0] * BANDS[ak][0]);
    }
    var bnd = b.r < 0.8 ? 0 : b.r < 2 ? 1 : b.r < 6 ? 2 : 3;
    band[bnd].f++; band[bnd].t += t; if (t === 0) band[bnd].none++;
    band[bnd].n += n;
  }
}
console.log('In ordinary play, per drawn frame, within the draw radius:');
console.log('  bodies in view            ' + (drawn / frames).toFixed(0));
console.log('  of them taller than you   ' + (tall / frames).toFixed(1) +
  '   (3x your size ' + (big / frames).toFixed(1) +
  ', 6x ' + (huge / frames).toFixed(1) + ')');
console.log('  frames with NOTHING tall in view: ' +
  (100 * none / frames).toFixed(1) + '%');
var names = Object.keys(skins);
var vn = 0;
names.forEach(function (k) { vn += Object.keys(skins[k]).length; });
console.log('  recognisable items seen   ' + names.length +
  ', in ' + vn + ' different get-ups (' + (vn / names.length).toFixed(1) + ' each)');
console.log('');
console.log('  drawn per square ball-radius, by how far out it is:');
var thin = 0;
for (var bq = 0; bq < 4; bq++) {
  var dens = bandN[bq] / Math.max(bandA[bq], 1);
  /* AN ABSOLUTE FLOOR, not a share of the near field. Drawn density MUST
     fall with distance - anything under about 0.43 ball radii stops
     subtending FAR_ANG out there - so demanding the far bands keep up
     with the near one is demanding something untrue, and a gate that
     cannot pass is worse than no gate.

     0.10 is where the measurement actually separated the two states: with
     the far pass broken the outermost band drew 0.055 per square ball
     radius, and with it working, 0.120. */
  if (bq >= 2 && dens < 0.10) thin++;
  console.log('    ' + (BANDS[bq][0] + ' - ' + BANDS[bq][1] + ' view radii').padEnd(22) +
    dens.toFixed(3));
}
console.log('');
console.log('  by how big you are:');
band.forEach(function (d, k) {
  if (!d.f) return;
  console.log('    ' + BN[k].padEnd(11) + ' ' + String(d.f).padStart(5) +
    ' frames   ' + (d.n / d.f).toFixed(0) + ' in view   ' +
    (d.t / d.f).toFixed(1) + ' taller than you   bare horizon ' +
    (100 * d.none / d.f).toFixed(1) + '%');
});
/* THERE IS NO BACKDROP ANY MORE, so there is nothing to read out of
   render.js and nothing to take on trust. What used to stand on the
   horizon was a ring of tall shapes the renderer placed at the draw edge
   at every size, which this tool could only confirm existed; the test for
   "is there anything to look at" was therefore partly a test of a constant.

   Now the horizon is made of the same bodies as the ground under you, so
   the question is answerable here in full: with the ring gone, does the
   WORLD put something in view by itself, at every size, every time? */
var view = 0, farN = 0, farF = 0;
for (var r2 = 0; r2 < 2; r2++) {
  var w2 = new W.World((9001 + r2 * 4441) >>> 0);
  var rng2 = new M.Rng((77 + r2) >>> 0), d2 = 0;
  for (var k2 = 0; k2 < Math.round(90 / DT); k2++) {
    d2 += rng2.range(-1, 1) * DT * 2.6;
    w2.step(DT, { x: Math.cos(d2), z: Math.sin(d2) });
  }
  var bb = w2.ball, vr = w2.viewR(), edge = vr * W.drawPad();
  for (var j2 = 0; j2 < w2.bodies.length; j2++) {
    var o2 = w2.bodies[j2];
    var dd = Math.hypot(o2.p[0] - bb.p[0], o2.p[2] - bb.p[2]);
    if (dd > edge) farN++;
    if (dd > vr * W.farPad()) farF++;
  }
  view += w2.bodies.length;
}
console.log('');
console.log('  past the old draw edge (' + W.drawPad() + ' view radii): ' +
  (farN / 2).toFixed(0) + ' bodies a frame, of ' + (view / 2).toFixed(0) + ' in all');
console.log('  past the far edge (' + W.farPad() + '): ' + (farF / 2).toFixed(0) +
  '  - should be near nothing, since that is where the cull is');
console.log('');

/* The test that matters is the one the complaint was about: a SMALL ball
   looking out at a bare horizon. A big one has earned its empty skyline.
   Nothing is painted on now, so this is the whole of the answer. */
var small = band[0].f + band[1].f;
var smallBare = band[0].none + band[1].none;
var bare = 100 * smallBare / Math.max(small, 1);
console.log('  a small ball saw a bare horizon in ' + bare.toFixed(1) +
  '% of frames, from the world alone and with nothing painted on.');
console.log('  frames with NOTHING AT ALL in view: ' + empty +
  ' of ' + frames + '  (this is the one that must be zero)');

/* WHAT THE THRESHOLD IS FOR. The first version of this test demanded a
   bare horizon under 1% of frames, which was not a measurement of
   anything: with the painted ring in place the answer was 0% by
   construction, so the number was chosen to match a constant rather than
   to describe a world worth looking at.

   "Nothing TALLER than the ball" is not "nothing to look at". At the
   opening size the ball is seven millimetres and most of a sweet shop is
   about that big, so a frame where nothing towers over you is a frame full
   of sweets your own size - which is the game. What would be wrong is a
   frame with nothing in it, so that is what is held to zero. The horizon
   figure is reported, and held somewhere it can still catch a regression:
   measured now, a small ball sees a bare one 3.3% of the time. */
/* ...and the distance has to be ground, not a plain with the odd thing on
   it. Under a third of the density in close is where it starts reading as
   empty; measured at the time of writing, the outer bands were at an
   EIGHTH and the near field had no idea, because the far pass was counting
   the near field's own bodies against its quota. */
var ok = (tall / frames) >= 2 && empty === 0 && bare < 10 &&
         farN / 2 >= 200 && vn / names.length >= 3 && thin === 0;
console.log('');
console.log(ok ? '  PASS' : '  FAIL  the view is empty too often');
process.exit(ok ? 0 : 1);
