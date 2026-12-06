/* When is the ball off the ground, and is anything under it?
   node tools/air.js

   "The ball is floating - that is because the ramp is actually underneath
   it right now, but the visual does not match it."

   So: every stretch the ball spends with h > 0, how long it lasts, how
   high it gets, and - the question - whether a solid zone was under the
   ball's own footprint at the time. A stretch spent over bare floor is a
   ball hanging in the air with nothing to explain it; a stretch over a
   ramp is a ball on a ramp, which is only a problem if the ramp is not
   being drawn, and tools/ghost.js asks that separately. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;

var DT = 1 / 60, SECS = 150, RUNS = 8;
var steps = 0, airSteps = 0;
var runs = [];              /* one entry per airborne stretch */

function underBall(w) {
  /* is any solid zone directly beneath the ball's centre? */
  var b = w.ball;
  for (var j = 0; j < w.zones.length; j++) {
    var q = w.zones[j];
    if (q.k !== W.ZONE_RAMP && q.k !== W.ZONE_TUBE) continue;
    var dx = b.p[0] - q.x, dz = b.p[2] - q.z;
    var lx = dx * q.ca + dz * q.sa, lz = -dx * q.sa + dz * q.ca;
    if (Math.abs(lx) <= q.len && Math.abs(lz) <= (q.k === W.ZONE_RAMP ? q.wid : q.r)) {
      return q.k === W.ZONE_RAMP ? 'ramp' : 'tube';
    }
  }
  return '';
}

for (var r = 0; r < RUNS; r++) {
  var seed = (4242 + r * 5003) >>> 0;
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x2545f491) >>> 0);
  var dir = rng.range(0, M.TAU);
  var cur = null;
  for (var i = 0; i < Math.round(SECS / DT); i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    if (w.time - w.blockAt < 0.5) {
      var wa = Math.atan2(w.blockZ, w.blockX);
      var tn = ((wa - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (tn < 0 ? -1 : 1) * Math.min(Math.abs(tn), DT * 4.0);
    }
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    steps++;
    var b = w.ball;
    if (b.h > b.r * 0.02) {
      airSteps++;
      var on = underBall(w);
      if (!cur) cur = { t: 0, peak: 0, held: 0, over: {}, seed: seed, at: w.time };
      cur.t += DT;
      if (b.h / b.r > cur.peak) cur.peak = b.h / b.r;
      if (on) cur.held++; else cur.over.bare = (cur.over.bare || 0) + 1;
      if (on) cur.over[on] = (cur.over[on] || 0) + 1;
    } else if (cur) { runs.push(cur); cur = null; }
  }
  if (cur) runs.push(cur);
}

runs.sort(function (a, b) { return b.t - a.t; });
var bare = runs.filter(function (x) { return !x.held; });
var mixed = runs.filter(function (x) { return x.held; });
function med(a) { return a.length ? a[Math.floor(a.length / 2)] : 0; }
var bt = bare.map(function (x) { return x.t; }).sort(function (a, b) { return a - b; });
var bp = bare.map(function (x) { return x.peak; }).sort(function (a, b) { return a - b; });

console.log('time off the ground   ' + RUNS + ' runs x ' + SECS + 's');
console.log('');
console.log('  frames with the ball off the floor  ' +
            (airSteps / steps * 100).toFixed(2) + '%  of ' + steps);
console.log('  separate stretches                  ' + runs.length);
console.log('    ...with a ramp or tube under it   ' + mixed.length);
console.log('    ...over bare floor the whole time ' + bare.length);
console.log('');
if (bare.length) {
  console.log('  over bare floor:   typical ' + med(bt).toFixed(2) + 's, ' +
              'longest ' + bt[bt.length - 1].toFixed(2) + 's');
  console.log('                     typical peak ' + med(bp).toFixed(2) +
              ' radii, highest ' + bp[bp.length - 1].toFixed(2));
}
console.log('');
console.log('  the five longest stretches:');
runs.slice(0, 5).forEach(function (x) {
  console.log('    ' + x.t.toFixed(2) + 's  peak ' + x.peak.toFixed(2) +
    ' radii  ' + (x.held ? 'held up ' + Math.round(x.held / (x.t / DT) * 100) +
    '% of it' : 'nothing underneath') + '   seed ' + x.seed +
    ' at ' + x.at.toFixed(1) + 's');
});
