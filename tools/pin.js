/* One seed, one window, the game's own overlap test.  node tools/pin.js */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, P = globalThis.RP, W = globalThis.RW;
var DT = 1 / 60;
var hit = { n: [0, 0, 0], point: [0, 0, 0], depth: 0 };
var seed = +(process.argv[2] || 93758), from = +(process.argv[3] || 80);
var SECS = from + 12;

var w = new W.World(seed);
var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
var dir = rng.range(0, M.TAU);
var names = {}, abs = {}, frames = 0, sumIn = 0, sumMove = 0;
var zone = {}, state = {}, stick = 0, accel = 0, bog = 0;
var b0 = 0, e0 = 0, t0 = 0, c0 = 0, n0 = 0;
var ZN = { '-1': 'nowhere', 0: 'waste goo', 1: 'syrup', 2: 'ramp', 3: 'tube' };
var px = 0, pz = 0, started = false;

for (var i = 0; i < Math.round(SECS / DT); i++) {
  dir += rng.range(-1, 1) * DT * 2.6;
  if (w.time - w.blockAt < 0.5) {              // the same driver as tools/audit.js
    var wa = Math.atan2(w.blockZ, w.blockX);
    var tn = ((wa - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    dir += (tn < 0 ? -1 : 1) * Math.min(Math.abs(tn), DT * 4.0);
  }
  w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
  if (w.time < from || w.time > from + 10) continue;
  var b = w.ball;
  if (!started) {
    px = b.p[0]; pz = b.p[2]; started = true;
    b0 = w.blocked; e0 = w.eaten; t0 = w.toppled; c0 = w.crunched; n0 = w.bounced;
  }
  frames++;
  var n = 0;
  for (var j = 0; j < w.bodies.length; j++) {
    var o = w.bodies[j];
    var dx = o.p[0] - b.p[0], dz = o.p[2] - b.p[2];
    var far = b.r + o.rad + Math.max(o.h[0], o.h[1], o.h[2]);
    if (dx * dx + dz * dz > far * far) continue;
    if (!P.ballBox(o, b.p, b.r, hit)) continue;       // the game's own test
    n++;
    var sz = (2 * Math.max(o.h[0], o.h[1], o.h[2]) / (2 * b.r)).toFixed(1);
    var k = W.tierName(o.tier) + ' ' + sz + 'x' + (w.canAbsorb(o) ? ' EDIBLE' : '');
    names[k] = (names[k] || 0) + 1;
    if (w.canAbsorb(o)) abs[k] = (abs[k] || 0) + 1;
  }
  sumIn += n;
  if (frames % 60 === 1) {
    console.log('   t=' + w.time.toFixed(1) + '  v ' +
      (Math.sqrt(b.v[0] * b.v[0] + b.v[2] * b.v[2]) / b.r).toFixed(2) + ' r/s  top ' +
      (w.topSpeed() * w.zoneTop / b.r).toFixed(2) + '  h ' + b.h.toFixed(3) +
      '  charge ' + b.charge.toFixed(2) + '  r ' + b.r.toFixed(3) +
      '  stuck ' + b.stuck.length + '  bodies ' + w.bodies.length +
      '  live ' + w.live);
  }
  var z = -1;
  for (var q = 0; q < w.zones.length; q++) {
    var zq = w.zones[q];
    var zx = zq.x - b.p[0], zz = zq.z - b.p[2];
    if (zx * zx + zz * zz < (zq.reach || 0) * (zq.reach || 0)) { z = zq.kind; break; }
  }
  zone[z] = (zone[z] || 0) + 1;
  var st = w.onRamp >= 0 ? 'ramp' : w.inTube >= 0 ? 'tube'
    : w.ball.h > 0.001 ? 'air' : 'free';
  state[st] = (state[st] || 0) + 1;
  /* and what the steering is actually achieving */
  accel += Math.sqrt(b.v[0] * b.v[0] + b.v[2] * b.v[2]) / b.r;
  bog += w.zoneTop;
  var zk = w.inZone === undefined ? 'n/a' : w.inZone;
  zone[zk] = (zone[zk] || 0) + 1;
  stick += (b.stick || 0);
  sumMove += Math.sqrt(b.v[0] * b.v[0] + b.v[2] * b.v[2]) / b.r;
}
var b = w.ball;
console.log('seed ' + seed + ', the 10s from ' + from + 's:  r ' + b.r.toFixed(2) +
  'm  mean speed ' + (sumMove / frames).toFixed(2) + ' r/s  net travel ' +
  (Math.sqrt(Math.pow(b.p[0] - px, 2) + Math.pow(b.p[2] - pz, 2)) / b.r).toFixed(1) +
  ' radii  real overlaps ' + (sumIn / frames).toFixed(2) + '/frame');
console.log('  in the window: refused ' + (w.blocked - b0) + '   eaten ' +
  (w.eaten - e0) + '   toppled ' + (w.toppled - t0) + '   cracked ' +
  (w.crunched - c0) + '   shoved off a wall ' + (w.bounced - n0) +
  '   bodies on the ground ' + w.bodies.length + ' (want ' + w.want + ')');
console.log('  where it was: ' + Object.keys(state).map(function (k) {
  return k + ' ' + (100 * state[k] / frames).toFixed(0) + '%'; }).join('  ') +
  '   mean zoneTop ' + (bog / frames).toFixed(3));
console.log('  zone: ' + Object.keys(zone).map(function (k) {
  return (ZN[k] || k) + ' ' + (100 * zone[k] / frames).toFixed(0) + '%'; }).join('  '));
console.log('  what the ball was really touching (frames of ' + frames + '):');
Object.keys(names).sort(function (a, c) { return names[c] - names[a]; })
  .slice(0, 8).forEach(function (k) {
    console.log('   ' + String(names[k]).padStart(5) + '  ' + k);
  });
