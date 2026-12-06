/* What each kind of contact costs you in speed.
     node tools/slow.js

   "Right now collisions reduce speed way too much. If you collide and
   break something smaller than you, it shouldn't slow you down at all;
   keep the current collision slowing for only items bigger than you;
   items that you can't break or absorb of course slow you to a halt."

   So: the speed before the frame against the speed after it, for frames
   in which exactly one thing happened, split by what that thing was and
   by whether it was bigger or smaller than the ball. Steering is running,
   so a frame with nothing in it is the baseline to read the rest against. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;
var SEEDS = [2201, 6611, 9066, 1234, 5150];
var SECS = 120;

var KINDS = ['quiet', 'ate it', 'broke it, smaller', 'broke it, bigger',
             'knocked it over', 'it refused you'];
/* MEAN AND MEDIAN BOTH, and the median is the one to read.

   A frame is attributed to the single event in it, but "the single event"
   only means no OTHER kind of event - the ball can be entering syrup, or
   scraping the flank of a tube, or coming off a slide, in the same
   sixtieth of a second, and none of those is an event at all. Those
   frames are rare and they are large, so they drag a mean around while
   saying nothing about what breaking a sweet costs. The median is what
   happens when you break a sweet. */
var all = [];
for (var i = 0; i < KINDS.length; i++) all[i] = [];

SEEDS.forEach(function (seed) {
  var w = new W.World(seed);
  var rng = new M.Rng((seed * 13 + 5) >>> 0), dir = 0;
  var kind = -1, many = false;
  w.onEvent = function (type, data) {
    var k = -1;
    if (type === 'eat') k = 1;
    else if (type === 'crunch') k = data.sz > 1 ? 3 : 2;
    else if (type === 'topple') k = 4;
    else if (type === 'blocked') k = 5;
    else return;
    if (kind >= 0 && kind !== k) many = true;
    kind = k;
  };
  for (var i = 0; i < SECS * 60; i++) {
    var ball = w.ball;
    var before = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
    var r0 = ball.r;
    kind = -1; many = false;
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    if (many || before < r0 * 1.0) continue;         /* only a running start */
    var after = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
    var k = kind < 0 ? 0 : kind;
    all[k].push(1 - after / before);
  }
});

console.log('WHAT A CONTACT COSTS YOU, as a share of the speed you had');
console.log('  ' + SEEDS.length + ' runs x ' + SECS + 's, one event in the frame, moving at the time');
console.log('');
function mid(a) { return a.length ? a.slice().sort(function (x, y) {
  return x - y; })[a.length >> 1] : 0; }
function mean(a) {
  var t = 0; for (var j = 0; j < a.length; j++) t += a[j];
  return a.length ? t / a.length : 0;
}
function top(a) {
  var m = 0; for (var j = 0; j < a.length; j++) if (a[j] > m) m = a[j];
  return m;
}
console.log('  what happened            frames    typical     mean    worst');
for (i = 0; i < KINDS.length; i++) {
  var a = all[i];
  console.log('  ' + KINDS[i].padEnd(24) + String(a.length).padStart(7) +
    (a.length ? (100 * mid(a)).toFixed(1) + '%' : '-').padStart(11) +
    (a.length ? (100 * mean(a)).toFixed(1) + '%' : '-').padStart(9) +
    (a.length ? (100 * top(a)).toFixed(0) + '%' : '-').padStart(9));
}
console.log('');
var small = mid(all[2]);
var refuse = mid(all[5]);
var ok = small < 0.005 && refuse > 0.05;
console.log('  ' + (ok ? 'PASS' : 'FAIL'));
console.log('    breaking something smaller than you: ' +
  (100 * small).toFixed(2) + '%  (must be under 0.5%)');
console.log('    being refused: ' + (100 * refuse).toFixed(1) +
  '%  (must be over 5% - a thing you cannot shift has to stop you)');
