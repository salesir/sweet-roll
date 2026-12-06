/* The red button: what it gives you, and what it takes.
     node tools/push.js

   "Add a simple boost mechanic where you sacrifice a very low amount of
   mass to gain a sort of boosted speed - it should just be a simple red
   button that you can tap and hold."

   So both halves have to be measured: how much faster you actually go
   while it is down, and how much of you it costs per second of holding
   it. The sugar it burns leaves the ball as real sweets on the floor, so
   that is counted too - if it is not out there, it did not happen. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;

/* Clear ground, so what is measured is the button and not the traffic. */
function clear(seed) {
  var w = new W.World(seed);
  w.replenish = function () {};
  w.bodies.length = 0;
  w.zones.length = 0;
  return w;
}

/* flat out, then hold it */
function burst(seed, secs) {
  var w = clear(seed), ball = w.ball;
  for (var i = 0; i < 900; i++) w.step(DT, { x: 1, z: 0 });
  var sp0 = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
  var r0 = ball.r, v0 = ball.vol, n0 = w.bodies.length;
  var peak = sp0;
  for (i = 0; i < secs * 60; i++) {
    w.step(DT, { x: 1, z: 0, push: true });
    var sp = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
    if (sp > peak) peak = sp;
  }
  var dropped = w.bodies.length - n0;
  var lost = v0 - ball.vol;
  /* the volume that is now lying on the floor behind you */
  var out = 0;
  for (i = 0; i < w.bodies.length; i++) {
    var b = w.bodies[i];
    out += 8 * b.h[0] * b.h[1] * b.h[2];
  }
  return { gain: peak / sp0, r: 1 - ball.r / r0, vol: lost / v0,
           bits: dropped, back: out / Math.max(lost, 1e-12) };
}

console.log('THE RED BUTTON, held from a settled straight run');
console.log('');
console.log('  held for   top speed   you lost     ...of your   sweets   of that');
console.log('             becomes     this much    volume       dropped  volume,');
console.log('                         of your R                          on the floor');
[1, 2, 4, 8].forEach(function (secs) {
  var g = 0, r = 0, v = 0, b = 0, k = 0, n = 0;
  [11, 222, 3333, 44444].forEach(function (seed) {
    var o = burst(seed, secs);
    g += o.gain; r += o.r; v += o.vol; b += o.bits; k += o.back; n++;
  });
  console.log('  ' + (secs + 's').padEnd(11) +
    (g / n).toFixed(2).padEnd(12) + 'x' +
    (100 * r / n).toFixed(1).padStart(10) + '%' +
    (100 * v / n).toFixed(1).padStart(12) + '%' +
    (b / n).toFixed(0).padStart(9) +
    (100 * k / n).toFixed(0).padStart(9) + '%');
});

/* and the floor it will not burn you through */
var w = clear(5150), ball = w.ball;
var start = ball.vol;
for (var i = 0; i < 60 * 120; i++) w.step(DT, { x: 1, z: 0, push: true });
console.log('');
console.log('  two minutes of holding it with nothing to eat:');
console.log('    volume left ' + (100 * ball.vol / start).toFixed(0) +
  '% of where it started,  radius ' + (100 * ball.r / Math.pow(start * 3 / (4 * Math.PI), 1 / 3)).toFixed(0) + '%');
console.log('    the button says it is spent: ' + (w.canPush() ? 'no' : 'yes'));

/* a tap is a tap */
var w2 = clear(99), b2 = w2.ball;
for (i = 0; i < 900; i++) w2.step(DT, { x: 1, z: 0 });
var before = Math.sqrt(b2.v[0] * b2.v[0] + b2.v[2] * b2.v[2]);
for (i = 0; i < 30; i++) w2.step(DT, { x: 1, z: 0, push: true });
var mid = Math.sqrt(b2.v[0] * b2.v[0] + b2.v[2] * b2.v[2]);
for (i = 0; i < 120; i++) w2.step(DT, { x: 1, z: 0 });
var after = Math.sqrt(b2.v[0] * b2.v[0] + b2.v[2] * b2.v[2]);
console.log('');
console.log('  half a second of it:  ' + (mid / before).toFixed(2) +
  'x while held, back to ' + (after / before).toFixed(2) + 'x two seconds later');

var ok = true, why = [];
var one = burst(11, 1);
if (one.gain < 1.2) { ok = false; why.push('holding it barely goes faster'); }
if (one.r > 0.02) { ok = false; why.push('a second of it costs more than 2% of your radius'); }
if (one.bits < 1) { ok = false; why.push('the sugar it burns never reaches the floor'); }
console.log('');
console.log('  ' + (ok ? 'PASS' : 'FAIL   ' + why.join('; ')));
