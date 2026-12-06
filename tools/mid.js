/* Is there anything of a MIDDLING size to charge into?

   The thing you are meant to want: a sweet too big to swallow and not so
   big it is scenery, hard enough to crack, standing where you can get a run
   at it. "Medium" is a size RELATIVE TO THE BALL, so it is measured that
   way - the body's longest dimension over the ball's own diameter - and the
   bands are the ones the game itself uses:

     food      you roll over it
     0.5-1x    an obstacle, but barely
     1-3x      a charge: the gear ladder's whole range
     3x+       scenery

   And of those, how many are BRITTLE, because a soft one tips over and a
   hard one bursts, and bursting is what was asked about.

     node tools/mid.js [runs] [seconds]                                  */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;

var RUNS = parseInt(process.argv[2], 10) || 6;
var SECS = parseInt(process.argv[3], 10) || 180;

var BANDS = ['food', '0.5-1x', '1-3x  ', '3x+   '];
var inView = [0, 0, 0, 0], brittle = [0, 0, 0, 0];
var samples = 0;
var hit = { eat: 0, crunch: 0, topple: 0, block: 0 };
var crunchBy = [0, 0, 0, 0];

for (var run = 0; run < RUNS; run++) {
  var w = new W.World((5500 + run * 883) >>> 0);
  var rng = new M.Rng((run * 101 + 17) >>> 0), dir = 0;
  w.onEvent = function (type, d) {
    if (type === 'eat') hit.eat++;
    else if (type === 'crunch') { hit.crunch++; if (d.band !== undefined) crunchBy[d.band]++; }
    else if (type === 'topple') hit.topple++;
    else if (type === 'blocked') hit.block++;
  };
  for (var i = 0; i < SECS * 60; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    /* sample the view twice a second; every frame is the same disc */
    if (i % 30) continue;
    samples++;
    var ball = w.ball, view = w.viewR() * 2.3, v2 = view * view;
    for (var j = 0; j < w.bodies.length; j++) {
      var o = w.bodies[j];
      var dx = o.p[0] - ball.p[0], dz = o.p[2] - ball.p[2];
      if (dx * dx + dz * dz > v2) continue;
      var size = 2 * Math.max(o.h[0], o.h[1], o.h[2]) / (2 * ball.r);
      var b = w.canAbsorb(o) ? 0 : (size < 1 ? 1 : (size < 3 ? 2 : 3));
      inView[b]++;
      if (W.tierTough(o.tier) > 0) brittle[b]++;
    }
  }
}

console.log('roll-3d middle ground   ' + RUNS + ' runs x ' + SECS + 's');
console.log('');
console.log('  in view, by size against your own diameter');
var total = inView[0] + inView[1] + inView[2] + inView[3];
for (var b = 0; b < 4; b++) {
  console.log('    ' + BANDS[b] +
    '  ' + (100 * inView[b] / total).toFixed(1).padStart(5) + '%' +
    '   ' + (inView[b] / samples).toFixed(1).padStart(6) + ' on screen' +
    '   brittle ' + (inView[b] ? (100 * brittle[b] / inView[b]).toFixed(0) : '0').padStart(3) + '%');
}
var ev = hit.eat + hit.crunch + hit.topple + hit.block;
console.log('');
console.log('  what happened on contact: ' +
  'ate ' + (100 * hit.eat / ev).toFixed(1) + '%   ' +
  'cracked ' + (100 * hit.crunch / ev).toFixed(1) + '%   ' +
  'toppled ' + (100 * hit.topple / ev).toFixed(1) + '%   ' +
  'refused ' + (100 * hit.block / ev).toFixed(1) + '%');
console.log('  charge targets on screen (1-3x your size): ' +
  (inView[2] / samples).toFixed(2) + ', of which ' +
  (inView[2] ? (100 * brittle[2] / inView[2]).toFixed(0) : 0) + '% crack');
