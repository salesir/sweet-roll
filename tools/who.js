/* Who is taking the ball's speed?  node tools/who.js [seed] [from] */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;
var seed = +(process.argv[2] || 85839), from = +(process.argv[3] || 20);

var w = new W.World(seed);
var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
var dir = rng.range(0, M.TAU);
var lost = { collide: 0, rest: 0 }, gained = 0, n = 0, rawIn = 0;
var sp = function () {
  var b = w.ball;
  return Math.sqrt(b.v[0] * b.v[0] + b.v[2] * b.v[2]) / b.r;
};
lost.zoneStep = 0; lost.absorb = 0;
var inWin = function () { return w.time >= from && w.time <= from + 10; };
['collide', 'zoneStep', 'absorb'].forEach(function (name) {
  var real = W.World.prototype[name];
  w[name] = function () {
    var b4 = sp();
    var out = real.apply(w, arguments);
    if (inWin()) lost[name] += Math.max(0, b4 - sp());
    return out;
  };
});
var realStep = W.World.prototype.step;
w.step = function (dt, input) {
  var b4 = sp();
  realStep.call(w, dt, input);
  if (inWin()) { n++; rawIn += Math.abs(input.x) + Math.abs(input.z); }
};

for (var i = 0; i < Math.round((from + 12) / DT); i++) {
  dir += rng.range(-1, 1) * DT * 2.6;
  if (w.time - w.blockAt < 0.5) {
    var wa = Math.atan2(w.blockZ, w.blockX);
    var tn = ((wa - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    dir += (tn < 0 ? -1 : 1) * Math.min(Math.abs(tn), DT * 4.0);
  }
  var s0 = sp();
  w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
  var s1 = sp();
  if (w.time >= from && w.time <= from + 10) {
    if (s1 > s0) gained += s1 - s0;
    else lost.rest += (s0 - s1);
  }
}
console.log('seed ' + seed + ', the 10s from ' + from + 's, over ' + n + ' frames:');
console.log('  speed GAINED by steering: ' + gained.toFixed(1) + ' r/s total');
console.log('  speed LOST inside collide(): ' + lost.collide.toFixed(1) + ' r/s total');
console.log('  net loss per frame elsewhere: ' + (lost.rest / n).toFixed(4) + ' r/s');
Object.keys(lost).forEach(function (k) {
  if (k !== 'rest' && k !== 'collide') {
    console.log('  speed LOST inside ' + k + '(): ' + lost[k].toFixed(1) + ' r/s total');
  }
});
console.log('  mean |input| per frame: ' + (rawIn / n).toFixed(2));
console.log('  (collide takes ' + (100 * lost.collide / Math.max(gained, 1e-9)).toFixed(0) +
  '% of everything the steering builds)');
