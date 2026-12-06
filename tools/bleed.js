/* Do you ever actually lose any mass, and does it stop you growing?
     node tools/bleed.js            the shape that is in the game
     node tools/bleed.js sweep      the shapes it was picked from

   A whole five-minute game was played without shedding a single crumb,
   because the floor sat at 140% of flat top speed - a speed only a full
   wind-up reaches. The floor is at a quarter now, which is what was asked
   for, and the question this answers is what that costs: how many knocks
   take something off you over a real-length run, and how far below your own
   best you end up.

   OFF PEAK is the number that matters. 0% means you never lost anything you
   did not win back, which is the complaint. 75% means three quarters of the
   biggest you ever were is lying on the floor behind you, which is worse.

   A caution that belongs on every line of this: the walker is not a player.
   It drives flat out in a slowly turning line and charges whatever is in
   front of it, so it is refused far more often than a person who can see.
   Read the columns against each other, never on their own. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;
var SECS = Number(process.argv[3] || 180);
var SEEDS = [11, 2027, 90125, 4242, 777];

function run(seed, cfg) {
  W.tune('shedFloor', cfg.floor);
  W.tune('shedMin', cfg.min);
  W.tune('shedPow', cfg.pow);
  W.tune('shedGrace', cfg.grace);
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
  var dir = rng.range(0, M.TAU);
  var sheds = 0, worst = 0, volPeak = w.ball.vol;
  w.onEvent = function (type) { if (type === 'shed') sheds++; };
  for (var i = 0; i < Math.round(SECS / DT); i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    if (w.time - w.blockAt < 0.5) {
      var want = Math.atan2(w.blockZ, w.blockX);
      var turn = ((want - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (turn < 0 ? -1 : 1) * Math.min(Math.abs(turn), DT * 4.0);
    }
    var before = w.ball.vol;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    var drop = before - w.ball.vol;
    if (drop > 0 && drop / before > worst) worst = drop / before;
    if (w.ball.vol > volPeak) volPeak = w.ball.vol;
  }
  return { sheds: sheds, worst: worst, blocked: w.blocked,
           r: w.ball.r, off: 1 - w.ball.vol / volPeak };
}

function band(cfg) {
  var tS = 0, tB = 0, tW = 0, tOff = 0, tR = 0;
  SEEDS.forEach(function (seed) {
    var s = run(seed, cfg);
    tS += s.sheds; tB += s.blocked; tOff += s.off; tR += Math.log(s.r);
    if (s.worst > tW) tW = s.worst;
  });
  var n = SEEDS.length;
  console.log('  ' + cfg.name.padEnd(26) +
    String(tB).padStart(8) + String(tS).padStart(8) +
    (tW * 100).toFixed(0).padStart(9) + '%' +
    (tOff / n * 100).toFixed(1).padStart(10) + '%' +
    (Math.exp(tR / n) * 200).toFixed(0).padStart(12) + 'cm');
}

console.log(SEEDS.length + ' runs of ' + SECS + 's each');
console.log('');
console.log('  shape                       knocks   sheds  worst one   off peak      grew to');
if (process.argv[2] === 'sweep') {
  band({ name: 'old floor 1.40 (control)', floor: 1.40, min: 0.012, pow: 2, grace: 3 });
  [2, 3, 4, 6].forEach(function (p) {
    band({ name: 'floor .25  pow ' + p, floor: 0.25, min: 0.006, pow: p, grace: 3 });
  });
  band({ name: 'floor .25  pow 4  grace 6s', floor: 0.25, min: 0.006, pow: 4, grace: 6 });
} else {
  band({ name: 'old floor 1.40 (control)', floor: 1.40, min: 0.012, pow: 2, grace: 3 });
  band({ name: 'in the game now', floor: 0.25, min: 0.006, pow: 4, grace: 3 });
}
