/* Can you stand where there is something?

   The complaint was "the tube only checks collision at the center, I can
   phase through it", and that is a question a tool can answer exactly: at
   every frame of a long drive, how deep is the BALL - the whole sphere, not
   its centre - inside the solid part of a slide or a tube?

   Solid means: for a slide, under its sloping surface and inside its
   footprint; for a tube, inside the shell, which is the ring between the
   bore and the outside, and not inside the bore itself. Overlap is reported
   as a share of the ball's radius, so 1.00 is the ball buried to its middle
   and 0.00 is clean. A few hundredths is the one frame between touching and
   being pushed off, and is what a push-out looks like; a third of a radius
   is half a ball standing in a wall.

     node tools/solid.js [runs] [seconds]                                */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;

/* how far the ball's surface is past the solid surface, in ball radii */
function dig(w, q) {
  var ball = w.ball, R = ball.r;
  var dx = ball.p[0] - q.x, dz = ball.p[2] - q.z;
  var lx = dx * q.ca + dz * q.sa;
  var lz = -dx * q.sa + dz * q.ca;
  if (q.k === W.ZONE_RAMP) {
    if (lx <= -q.len || lx >= q.len) return 0;
    if (lz <= -q.wid || lz >= q.wid) return 0;
    var hs = q.hi * (lx + q.len) / (2 * q.len);
    /* the ball's lowest point against the surface under it */
    var under = hs - ball.h;
    if (under <= 0) return 0;
    /* and how far in from the two ends and two sides, so a ball resting on
       the slope is not counted as being inside it */
    var inx = Math.min(q.len - lx, lx + q.len);
    var inz = Math.min(q.wid - lz, lz + q.wid);
    var side = Math.min(inx, inz);
    return Math.min(under, side) / R;
  }
  if (q.k === W.ZONE_TUBE) {
    if (lx <= -q.len || lx >= q.len) return 0;
    var cy = ball.h + R, ay = q.bore;
    var rad = Math.sqrt(lz * lz + (cy - ay) * (cy - ay));
    /* the shell is the ring from bore to r; outside it and inside the bore
       are both free space */
    var into = Math.min(rad - (q.bore - R), (q.r + R) - rad);
    return into > 0 ? into / R : 0;
  }
  return 0;
}

var RUNS = parseInt(process.argv[2], 10) || 10;
var SECS = parseInt(process.argv[3], 10) || 150;
var worst = { ramp: 0, tube: 0 };
var frames = { ramp: 0, tube: 0 };
var bad = { ramp: 0, tube: 0 };
var seen = { ramp: 0, tube: 0 };
var total = 0;

for (var run = 0; run < RUNS; run++) {
  var w = new W.World((3300 + run * 1021) >>> 0);
  var rng = new M.Rng((run * 37 + 9) >>> 0), dir = 0;
  for (var i = 0; i < SECS * 60; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    total++;
    for (var j = 0; j < w.zones.length; j++) {
      var q = w.zones[j];
      if (q.k < W.ZONE_RAMP) continue;
      var key = q.k === W.ZONE_RAMP ? 'ramp' : 'tube';
      var dd = dig(w, q);
      if (dd <= 0) continue;
      frames[key]++;
      if (dd > 0.12) bad[key]++;
      if (dd > worst[key]) worst[key] = dd;
    }
    if (w.onRamp >= 0) seen.ramp++;
    if (w.inTube >= 0) seen.tube++;
  }
}

console.log('roll-3d solid ground   ' + RUNS + ' runs x ' + SECS + 's   ' +
            total + ' frames');
console.log('');
var fail = [];
['ramp', 'tube'].forEach(function (k) {
  console.log('  ' + k.padEnd(6) +
    'ridden ' + String(seen[k]).padStart(7) + ' frames' +
    '   inside the solid ' + String(frames[k]).padStart(6) +
    '   deeper than 0.12r ' + String(bad[k]).padStart(5) +
    '   worst ' + worst[k].toFixed(3) + 'r');
  /* A frame of contact is fine - that IS the push-out. Being a tenth of
     your own radius into a wall for a run of frames is not. */
  if (bad[k] > total * 0.0015) fail.push('the ball stands inside a ' + k);
  if (worst[k] > 0.45) fail.push('half a ball fits inside a ' + k);
});
if (!seen.tube) fail.push('never went through a tube at all');
console.log('');
console.log('  ' + (fail.length ? 'FAIL  ' + fail.join('; ') : 'PASS'));
process.exit(fail.length ? 1 : 0);
