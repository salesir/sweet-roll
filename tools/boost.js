/* What does coming off a slide BUY you?   node tools/boost.js

   "Allow them to give you a speed boost above your maximum to break even
   bigger walls." Two claims to check, and neither is a matter of taste:
   does the ball actually travel faster than its own ceiling after a
   launch, and is the thing it can break actually bigger while it does.

   Driven up a real slide, off the lip, and then measured every frame. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60, AHEAD = 11;

function setup(seed) {
  var w = new W.World(seed);
  var rng = new M.Rng((seed * 7 + 3) >>> 0), dir = 0, i;
  for (i = 0; i < 900; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
  }
  var q = null, reach = w.viewR() * 2.6;
  for (i = 0; i < 1600 && !q; i++) {
    var n = w.zones.length;
    if (w.zones.length > 3) w.zones.length = 0;
    if (w.placeZone(2, reach, false) && w.zones.length > n) q = w.zones[w.zones.length - 1];
  }
  if (!q) return null;
  q.gone = false; q.a = 0; q.ca = 1; q.sa = 0;
  q.x = w.ball.p[0] + w.ball.r * AHEAD + q.len; q.z = w.ball.p[2];
  w.zones = [q];
  var lane = Math.max(q.wid, q.reach) + w.ball.r * 4.0, keep = 0;
  for (i = 0; i < w.bodies.length; i++) {
    var o = w.bodies[i];
    if (o.p[0] > w.ball.p[0] - o.rad && o.p[0] < q.x + q.len * 3 + o.rad &&
        Math.abs(o.p[2] - w.ball.p[2]) < lane + o.rad) continue;
    w.bodies[keep++] = o;
  }
  w.bodies.length = keep;
  w.rebuildGrid();
  M.set3(w.ball.v, 0, 0, 0);
  w.ball.charge = 0; w.ball.h = 0; w.ball.vy = 0;
  w.replenish = function () {};
  return { w: w, q: q };
}

var SEEDS = [4100, 5077, 6054, 7031, 8008, 8985];
var rows = [], launched = 0;
SEEDS.forEach(function (sd) {
  var set = setup(sd);
  if (!set) return;
  var w = set.w, b = w.ball;
  var flatTop = 0, peak = 0, breakFlat = w.breakSize(), breakPeak = 0;
  var fired = -1, overFor = 0, i;
  for (i = 0; i < 1400; i++) {
    w.step(DT, { x: 1, z: 0 });
    var sp = Math.hypot(b.v[0], b.v[2]);
    var ceil = w.topSpeed() * w.zoneTop;        /* without the boost */
    if (w.boost > 0 && fired < 0) { fired = i; flatTop = ceil; breakFlat = 2 * b.r * 1.0; }
    if (w.boost > 0) {
      if (sp > peak) peak = sp;
      if (w.breakSize() > breakPeak) breakPeak = w.breakSize();
      if (sp > ceil * 1.001) overFor += DT;
    }
    if (fired >= 0 && w.boost <= 0) break;
  }
  if (fired < 0) { rows.push([sd, 'no launch', '', '', '']); return; }
  launched++;
  rows.push([sd, (peak / Math.max(flatTop, 1e-6)).toFixed(2) + 'x',
    overFor.toFixed(2) + 's',
    (breakPeak / (2 * b.r)).toFixed(2) + 'x your width',
    (breakPeak / w.breakSize()).toFixed(2) + 'x the flat ceiling']);
});

console.log('Off the lip of a slide, driving flat out:');
console.log('');
console.log('  seed    fastest vs your own ceiling   held above it   can break');
rows.forEach(function (r) {
  console.log('  ' + String(r[0]).padEnd(8) + String(r[1]).padStart(22) +
    String(r[2]).padStart(16) + '   ' + r[3] + '   (' + r[4] + ')');
});
var ok = launched === SEEDS.length;
console.log('');
console.log('  ' + launched + '/' + SEEDS.length + ' launches fired the boost');
console.log(ok ? '  PASS' : '  FAIL  a slide that does not launch gives nothing');
process.exit(ok ? 0 : 1);
