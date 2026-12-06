/* Does the liquorice actually leave a line, and does the line behave?

   trailStep touches nothing but its own bookkeeping and a batch, so it can
   be driven on its own with a stub batch standing in for the GPU - which
   means the thing most likely to be wrong about a trail (the ring buffer
   and the two fades) can be MEASURED rather than looked at.

   What is checked:
     a ball with no trail leaves nothing, whatever it does;
     marks go down a fixed DISTANCE apart, not a fixed time apart, so the
       spacing is the same crawling and flying;
     the line tapers: the mark under you is darker than the one at the end;
     stand still and it drains off the floor instead of hanging there;
     the buffer wraps without losing the line or doubling a mark;
     a new ball, or a new world, does not inherit the old mess.           */
'use strict';
global.window = global;
require('../js/vmath.js');
require('../js/phys.js');
require('../js/world.js');
require('../js/cam.js');

/* the one thing the GPU would have done: hand out slots and take floats */
function Stub(cap) {
  this.cap = cap; this.n = 0;
  this.stride = 24;
  this.data = new Float32Array(cap * 24);
}
Stub.prototype.reset = function () { this.n = 0; };
Stub.prototype.slot = function () {
  if (this.n >= this.cap) return -1;
  return (this.n++) * 24;
};

/* render.js wants a WebGL2 context at require time only inside Renderer,
   so the module loads fine; what we want is its prototype. */
require('../js/gl.js');
require('../js/render.js');
var R = global.RR.Renderer.prototype;
var BALLS = global.RR.BALLS;
var N = 110;                      /* must match TRAIL_N in render.js */

function rig(skin) {
  var r = Object.create(R);
  r.skin = skin;
  r.trail = new Stub(N);
  r.trailMark = new Float32Array(N * 4);
  r.trailHead = 0; r.trailN = 0; r.trailLive = 0;
  r.trailX = 0; r.trailZ = 0;
  r.trailPX = 0; r.trailPZ = 0; r.trailSp = 0;
  r.trailWas = -1; r.trailT = -1;
  return r;
}
/* the ball carries a velocity because the restart test asks it how fast it
   is going - see trailStep */
function ball(x, z, r) {
  return { ball: { p: [x, 0, z], r: r, v: [0, 0, 0], charge: 0 },
           time: 0, pushing: 0 };
}
/* roll it on by `step` over `dt`, keeping the velocity honest */
function roll(w, step, dt) {
  w.ball.p[0] += step;
  w.ball.v[0] = step / dt;
  w.time += dt;
}
/* alpha is written into the flash slot, which is 22 floats into an instance */
function alphaOf(stub, i) { return stub.data[i * 24 + 22]; }
function widthOf(stub, i) { return stub.data[i * 24]; }

var liq = -1, plain = -1, i;
for (i = 0; i < BALLS.length; i++) {
  if (BALLS[i].trail) liq = i;
  else if (plain < 0) plain = i;
}

var fails = [];
function ok(cond, what, got) {
  if (!cond) fails.push(what + (got === undefined ? '' : '   got ' + got));
  console.log('  ' + (cond ? 'ok  ' : 'FAIL') + '  ' + what +
              (got === undefined ? '' : '   ' + got));
}

console.log('\nthe liquorice line');
console.log('  the ball that trails is BALLS[' + liq + '] ' + BALLS[liq].id +
            ', and BALLS[' + plain + '] ' + BALLS[plain].id + ' does not');

/* ---- 1. a plain ball leaves nothing, however far it rolls */
var w = ball(0, 0, 1), r = rig(plain);
for (i = 0; i < 400; i++) { roll(w, 0.5, 1 / 60); r.trailStep(w); }
console.log('');
ok(r.trail.n === 0, 'a ball with no trail leaves nothing after 200 units',
   r.trail.n + ' marks');

/* ---- 2. the spacing is a distance, so speed does not change it */
function spacing(step, r0) {
  var ww = ball(0, 0, r0), rr = rig(liq), laid = [];
  for (var k = 0; k < 600; k++) {
    roll(ww, step, 1 / 60);
    rr.trailStep(ww);
    laid.push(rr.trailLive);
  }
  /* read the gap straight off the marks that are still alive */
  var xs = [];
  for (var m = 0; m < rr.trailN; m++) xs.push(rr.trailMark[m * 4]);
  xs.sort(function (a, b) { return a - b; });
  var gaps = [];
  for (m = 1; m < xs.length; m++) gaps.push(xs[m] - xs[m - 1]);
  gaps.sort(function (a, b) { return a - b; });
  return { gap: gaps[gaps.length >> 1], live: rr.trailLive, rig: rr };
}
var slow = spacing(0.01, 1);     /* a crawl: 0.6 units a second */
var fast = spacing(0.40, 1);     /* flying: 24 units a second */
console.log('');
ok(Math.abs(slow.gap - fast.gap) < 1e-4,
   'the gap between marks is the same at a crawl and at speed',
   'crawl ' + slow.gap.toFixed(3) + ', flying ' + fast.gap.toFixed(3));
ok(slow.gap > 0.05 && slow.gap < 0.6,
   'and it is a fraction of a ball radius', slow.gap.toFixed(3) + ' of 1.0');

/* the gap must scale with the ball, or a bus leaves a dotted line */
var big = spacing(4.0, 12);
ok(Math.abs(big.gap / 12 - slow.gap / 1) < 1e-3,
   'the gap scales with the ball, so a big ball still leaves a line',
   '7mm: ' + slow.gap.toFixed(3) + ' per radius, 12m: ' +
   (big.gap / 12).toFixed(3) + ' per radius');

/* ---- 3. the line tapers: nearest dark, far end faint */
var full = fast.rig;
console.log('');
/* one short is the oldest mark having faded past the cut, not a hole */
ok(full.trailLive >= N - 2, 'rolling on, the whole buffer is in use',
   full.trailLive + ' of ' + N);
var a0 = 0, aN = 1e9, w0 = 0, wN = 1e9;
for (i = 0; i < full.trail.n; i++) {
  var al = alphaOf(full.trail, i);
  if (al > a0) { a0 = al; w0 = widthOf(full.trail, i); }
  if (al < aN) { aN = al; wN = widthOf(full.trail, i); }
}
ok(a0 > aN * 4, 'the mark under you is far darker than the far end',
   'nearest ' + a0.toFixed(3) + ', far end ' + aN.toFixed(3));
ok(w0 > wN * 1.3, 'and wider, so the line tapers to a point',
   'nearest ' + w0.toFixed(3) + ' wide, far end ' + wN.toFixed(3));

/* ---- 4. stop, and it drains off the floor */
var ww = ball(0, 0, 1), rr = rig(liq);
for (i = 0; i < 400; i++) { roll(ww, 0.4, 1 / 60); rr.trailStep(ww); }
var rolling = rr.trailLive;
var drain = -1;
for (i = 0; i < 60 * 12; i++) {
  ww.time += 1 / 60;                 /* standing still, clock running */
  ww.ball.v[0] = 0;
  rr.trailStep(ww);
  if (rr.trailLive === 0 && drain < 0) drain = i / 60;
}
console.log('');
ok(rolling > 0 && drain > 0, 'standing still, the line drains away',
   'from ' + rolling + ' marks to none in ' + drain.toFixed(2) + 's');
ok(drain > 2 && drain < 8, 'and it takes a few seconds, not an instant',
   drain.toFixed(2) + 's');

/* ---- 5. the buffer wraps without a hole in the line */
ww = ball(0, 0, 1); rr = rig(liq);
var worst = 0, counted = 0;
for (i = 0; i < 2000; i++) {
  roll(ww, 0.4, 1 / 60);
  rr.trailStep(ww);
  if (i < 200) continue;             /* let it fill first */
  counted++;
  /* every live mark laid out along x: the biggest step between neighbours
     is the hole, if there is one */
  var xs = [];
  for (var m = 0; m < rr.trail.n; m++) {
    xs.push(rr.trail.data[m * 24 + 12]);
  }
  xs.sort(function (a, b) { return a - b; });
  for (m = 1; m < xs.length; m++) {
    var g = xs[m] - xs[m - 1];
    if (g > worst) worst = g;
  }
}
console.log('');
ok(worst < slow.gap * 1.6,
   'over ' + counted + ' frames of wrapping, no hole opens in the line',
   'worst neighbour gap ' + worst.toFixed(3) + ' against a laid gap of ' +
   slow.gap.toFixed(3));

/* ---- 6. a slow frame is not a teleport.

   This is the one that was actually broken, and only in the browser: with
   the pane throttled to about a frame a second a gentle roll covers more
   ground between two DRAWS than the old flat-distance test allowed, so the
   line wiped itself every frame. Three marks held after two and a half
   seconds of rolling, where there should have been fifty. */
console.log('');
var rates = [60, 30, 10, 4, 1];
for (var ri = 0; ri < rates.length; ri++) {
  var hz = rates[ri], dt = 1 / hz;
  ww = ball(0, 0, 0.35); rr = rig(liq);
  /* the first call is where the ball is FOUND, not where it moved to, so
     every rate gets the same three seconds of rolling after it */
  for (i = 0; i < 1 + Math.ceil(hz * 3); i++) {
    roll(ww, 2.1 * dt, dt);          /* 2.1 units a second, as measured */
    rr.trailStep(ww);
  }
  ok(rr.trailLive >= N - 1,
     'at ' + (hz + 'fps').padEnd(5) + ' three seconds of rolling fills the line',
     rr.trailLive + ' of ' + N + ' marks');
}

/* and a real teleport still does wipe it */
ww = ball(0, 0, 1); rr = rig(liq);
for (i = 0; i < 400; i++) { roll(ww, 0.4, 1 / 60); rr.trailStep(ww); }
var was = rr.trailLive;
ww.ball.p[0] += 500; ww.ball.v[0] = 24; ww.time += 1 / 60;
rr.trailStep(ww);
console.log('');
ok(rr.trail.n === 0, 'a ball that simply appears elsewhere wipes the line',
   'was ' + was + ' marks, now ' + rr.trail.n);

/* ---- 7. nothing is inherited */
ww = ball(0, 0, 1); rr = rig(liq);
for (i = 0; i < 400; i++) { roll(ww, 0.4, 1 / 60); rr.trailStep(ww); }
rr.skin = plain;
rr.trailStep(ww);
console.log('');
ok(rr.trail.n === 0, 'switch ball and the old line is gone at once',
   rr.trail.n + ' marks');
rr.skin = liq;
for (i = 0; i < 400; i++) { roll(ww, 0.4, 1 / 60); rr.trailStep(ww); }
var before = rr.trailLive;
ww.time = 0;                          /* a new world */
ww.ball.p[0] = 0; ww.ball.p[2] = 0;
rr.trailStep(ww);
ok(rr.trail.n === 0, 'and a new world starts on a clean floor',
   'was ' + before + ' marks, now ' + rr.trail.n);

console.log('');
if (fails.length) {
  console.log('  FAIL  ' + fails.length + ' of the checks above');
  process.exit(1);
}
console.log('  PASS  the line is laid by distance, tapers, drains and wraps');
