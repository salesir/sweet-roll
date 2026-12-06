/* Can the ball be made to vanish?   node tools/shrink.js

   Three things take volume off it: shedding when something refuses you,
   holding the red button, and Swell wearing off. The first two are meant
   to cost you a slice; the third is meant to cost you exactly what Swell
   lent you and not a crumb more.

   It could cost everything. The loan was banked as a QUANTITY at pickup,
   so shedding while swollen left a bank bigger than the whole ball, and
   the moment Swell expired the ball went to the 1e-6 floor - a radius of
   six millimetres, too small to touch anything, for the rest of the game.
   This is the gate that says it cannot happen again: the unswollen part
   of the ball is never negative, and no run ends smaller than it began. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;

var DT = 1 / 60, SECS = 180, RUNS = 14;
var worstBase = 1e9, worstBaseSeed = 0;
var worstEnd = 1e9, worstEndSeed = 0;
var worstDrop = 0, worstDropSeed = 0, worstDropAt = 0;
var rows = [];

for (var r = 0; r < RUNS; r++) {
  var seed = (70001 + r * 7919) >>> 0;
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
  var dir = rng.range(0, M.TAU);
  var r0 = w.ball.r, prev = w.ball.vol, minR = r0, base = 1e9;
  /* hold the red button a quarter of the time, so the boost is in the mix */
  for (var i = 0; i < Math.round(SECS / DT); i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    if (w.time - w.blockAt < 0.5) {
      var want = Math.atan2(w.blockZ, w.blockX);
      var turn = ((want - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (turn < 0 ? -1 : 1) * Math.min(Math.abs(turn), DT * 4.0);
    }
    var push = (i % 600) < 150;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir), push: push });
    var b = w.ball;
    var bs = b.vol - (w.swellVol || 0);
    if (bs < base) base = bs;
    if (b.r < minR) minR = b.r;
    var lost = prev > 0 ? (prev - b.vol) / prev : 0;
    if (lost > worstDrop) { worstDrop = lost; worstDropSeed = seed; worstDropAt = w.time; }
    prev = b.vol;
  }
  if (base < worstBase) { worstBase = base; worstBaseSeed = seed; }
  var endRel = w.ball.r / r0;
  if (endRel < worstEnd) { worstEnd = endRel; worstEndSeed = seed; }
  rows.push([seed, r0, minR, w.ball.r, base]);
}

console.log('can the ball be made to vanish?   ' + RUNS + ' runs x ' + SECS +
            's, red button held a quarter of the time');
console.log('');
console.log('  seed      started   smallest it got   ended    least unswollen volume');
rows.forEach(function (x) {
  console.log('  ' + String(x[0]).padEnd(10) + x[1].toFixed(3).padStart(7) +
    x[2].toFixed(3).padStart(18) + x[3].toFixed(3).padStart(9) +
    '    ' + x[4].toExponential(2).padStart(10) + (x[4] < 0 ? '  <-- negative' : ''));
});
console.log('');
console.log('  least unswollen volume anywhere   ' + worstBase.toExponential(2) +
            '  (seed ' + worstBaseSeed + ', must be >= 0)');
console.log('  smallest finish, against its start ' +
            (worstEnd * 100).toFixed(1) + '%  (seed ' + worstEndSeed + ')');
console.log('  worst volume lost in one frame     ' + (worstDrop * 100).toFixed(1) +
            '%  (seed ' + worstDropSeed + ' at ' + worstDropAt.toFixed(1) + 's)');
console.log('');
/* a Swell wearing off is a real one-frame loss of 1 - 1/SWELL^3, so the
   frame gate has to sit above that and below a collapse */
var ok = worstBase >= 0 && worstEnd >= 0.5 && worstDrop < 0.80;
console.log(ok ? '  PASS  the ball cannot be emptied'
                : '  FAIL  the ball can be emptied');
process.exit(ok ? 0 : 1);
