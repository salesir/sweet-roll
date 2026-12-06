/* The three rare sweets: do they turn up, can they be found, do they do
   what they say, and do they leave anything behind?   node tools/power.js */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60, SECS = 300, RUNS = 8;

console.log('Sugar high, sugar crush and sugar swell   ' + RUNS +
  ' runs of ' + SECS + 's\n');

/* ---- 1. how often do they turn up, and are they found? ---- */
var placed = 0, got = [0, 0, 0], onGround = 0, leftover = 0, bad = 0;
for (var r = 0; r < RUNS; r++) {
  var seed = (31337 + r * 7919) >>> 0;
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
  var dir = rng.range(0, M.TAU), seenMax = 0, lastN = 0;
  w.onEvent = function (t, d) { if (t === 'power') got[d.kind]++; };
  for (var i = 0; i < Math.round(SECS / DT); i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    if (w.time - w.blockAt < 0.5) {
      var wa = Math.atan2(w.blockZ, w.blockX);
      var tn = ((wa - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (tn < 0 ? -1 : 1) * Math.min(Math.abs(tn), DT * 4.0);
    }
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    if (w.powers.length > lastN) placed += w.powers.length - lastN;
    lastN = w.powers.length;
    if (w.powers.length > seenMax) seenMax = w.powers.length;
    if (!isFinite(w.ball.r) || w.ball.r <= 0 || !isFinite(w.ball.mass)) bad++;
  }
  onGround += seenMax;
  leftover += w.swellVol;
}
var tot = got[0] + got[1] + got[2];
console.log('  turned up ' + (placed / RUNS).toFixed(1) + ' times per 5 minutes' +
  '   found ' + (tot / RUNS).toFixed(1) + ' of them' +
  '   most on the ground at once ' + (onGround / RUNS).toFixed(1));
console.log('  by kind:  sugar high ' + got[0] + '   sugar crush ' + got[1] +
  '   sugar swell ' + got[2]);
console.log('  swell left un-returned afterwards: ' + leftover.toFixed(6) +
  '   bad numbers: ' + bad);

/* ---- 1b. and can a player who STEERS FOR ONE actually get it? ----
   The walk above is the same blind-ish wander the audit uses, and it finds
   about a quarter of what is laid out. That measures the wander, not the
   prize: a player sees a glowing hoop and goes and gets it. So the same
   runs again, steering at whichever one is on the ground. */
var seek = 0, laid = 0, dist = [];
for (r = 0; r < RUNS; r++) {
  var sd = (31337 + r * 7919) >>> 0;
  var w3 = new W.World(sd);
  var rg = new M.Rng((sd ^ 0x9e3779b9) >>> 0);
  var dr = rg.range(0, M.TAU), ln = 0;
  w3.onEvent = function (t) { if (t === 'power') seek++; };
  for (var q = 0; q < Math.round(SECS / DT); q++) {
    dr += rg.range(-1, 1) * DT * 2.6;
    if (w3.powers.length) {
      var pu = w3.powers[0];
      var want = Math.atan2(pu.z - w3.ball.p[2], pu.x - w3.ball.p[0]);
      var tn2 = ((want - dr + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dr += (tn2 < 0 ? -1 : 1) * Math.min(Math.abs(tn2), DT * 3.0);
    } else if (w3.time - w3.blockAt < 0.5) {
      var wa2 = Math.atan2(w3.blockZ, w3.blockX);
      var tn3 = ((wa2 - dr + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dr += (tn3 < 0 ? -1 : 1) * Math.min(Math.abs(tn3), DT * 4.0);
    }
    w3.step(DT, { x: Math.cos(dr), z: Math.sin(dr) });
    if (w3.powers.length > ln) laid += w3.powers.length - ln;
    ln = w3.powers.length;
  }
}
console.log('  a player who steers at them gets ' + seek + ' of ' + laid +
  ' laid out (' + (100 * seek / Math.max(laid, 1)).toFixed(0) + '%), ' +
  (seek / RUNS).toFixed(1) + ' per 5 minutes');

/* ---- 2. does each one actually do its job? ---- */
function rig(kind, secs) {
  var w = new W.World(4242);
  for (var i = 0; i < 180; i++) w.step(DT, { x: 1, z: 0 });   // settle, get rolling
  var before = {
    top: w.topSpeed() / w.ball.r, brk: w.breakSize() / (2 * w.ball.r),
    r: w.ball.r, crunched: w.crunched, charge: w.ball.charge
  };
  w.takePower(kind);
  var during = {
    top: w.topSpeed() / w.ball.r, brk: w.breakSize() / (2 * w.ball.r),
    r: w.ball.r
  };
  for (i = 0; i < Math.round(secs / DT); i++) w.step(DT, { x: 1, z: 0 });
  var after = {
    top: w.topSpeed() / w.ball.r, brk: w.breakSize() / (2 * w.ball.r),
    r: w.ball.r, crunched: w.crunched
  };
  return { before: before, during: during, after: after, w: w };
}
console.log('');
var a = rig(0, 11);
console.log('  sugar high   top speed ' + a.before.top.toFixed(2) + ' -> ' +
  a.during.top.toFixed(2) + ' r/s while it lasts, ' + a.after.top.toFixed(2) +
  ' after    ' + (a.during.top > a.before.top * 1.3 ? 'WORKS' : 'NO EFFECT'));
var b = rig(1, 11);
console.log('  sugar crush  break ceiling ' + b.before.brk.toFixed(2) + 'x -> ' +
  (b.during.brk === Infinity ? 'anything' : b.during.brk.toFixed(2) + 'x') +
  ', back to ' + b.after.brk.toFixed(2) + 'x    ' +
  (b.during.brk === Infinity && isFinite(b.after.brk) ? 'WORKS' : 'BROKEN'));
var c = rig(2, 11);
console.log('  sugar swell  radius ' + c.before.r.toFixed(3) + 'm -> ' +
  c.during.r.toFixed(3) + 'm (x' + (c.during.r / c.before.r).toFixed(2) +
  '), ' + c.after.r.toFixed(3) + 'm after    ' +
  (c.during.r > c.before.r * 1.5 ? 'WORKS' : 'NO EFFECT'));
console.log('    and it kept what it ate while big: ' +
  (c.after.r >= c.before.r ? 'yes, ' + c.after.r.toFixed(3) + 'm >= ' +
    c.before.r.toFixed(3) + 'm' : 'NO - it went backwards'));

/* ---- 3. ten seconds, measured ---- */
var w2 = new W.World(777), ends = [];
w2.onEvent = function (t, d) { if (t === 'powerEnd') ends.push(w2.time); };
for (var i = 0; i < 180; i++) w2.step(DT, { x: 1, z: 0 });
var t0 = w2.time;
w2.takePower(0);
for (i = 0; i < Math.round(14 / DT); i++) w2.step(DT, { x: 1, z: 0 });
console.log('');
console.log('  it lasted ' + (ends.length ? (ends[0] - t0).toFixed(2) + 's' : 'never ended') +
  '   (asked for ' + W.POWERS[0].secs + 's)');

var ok = tot > 0 && seek >= laid * 0.5 && leftover < 1e-9 && bad === 0 &&
  a.during.top > a.before.top * 1.3 && b.during.brk === Infinity &&
  isFinite(b.after.brk) && c.during.r > c.before.r * 1.5 &&
  c.after.r >= c.before.r && ends.length > 0 &&
  Math.abs((ends[0] - t0) - W.POWERS[0].secs) < 0.2;
console.log('');
console.log(ok ? '  PASS' : '  FAIL');
process.exit(ok ? 0 : 1);
