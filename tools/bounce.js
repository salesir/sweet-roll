/* What being refused does to you, and to the thing that refused you.
     node tools/bounce.js

   The old answer was: your inward speed is deleted, and the sweet vibrates
   for a third of a second. Neither half had any physics in it. The new one
   is a two-body impulse shared by mass, so this checks the two things that
   have to be true of one.

   1. THE LADDER. Drive head-on into bodies of known weight and watch both
      halves move: you come back off a boulder and barely dent it, you stop
      dead against something your own weight and shove it along the floor.
      One impulse, one mass ratio, no size table.

   2. IT CANNOT PAY YOU. A wall that gives back more than it took is a free
      engine, and an earlier version of the skid was exactly that - 6.1
      radii a second against a top speed of 5.0. Over a long run no contact
      may leave the ball faster than it arrived. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, P = globalThis.RP, W = globalThis.RW;
var DT = 1 / 60;
var fail = 0;

/* ---------- 1. the ladder ---------- */

console.log('Driving head-on at flat top speed into something that will not move.');
console.log('"it moved" is how far the blow shoved it, in ball radii.');
console.log('');
console.log('  its weight     you hit at   you leave at   direction   it moved');

var w = new W.World(99);
var ball = w.ball;
var top = w.baseTop();
var R = ball.r;

[0.5, 1, 2, 5, 20, 100, 1000].forEach(function (ratio) {
  /* a fresh body of exactly this mass, planted dead ahead and immovable
     by the topple test (it is as wide as it is tall, and dense) */
  var b = new P.Body();
  var h = R * 1.6;
  b.setBox(h, h, h, ball.mass * ratio / (8 * h * h * h));
  M.set3(b.p, ball.p[0] + R + h - 0.004, h, ball.p[2]);
  M.set3(b.lastP, b.p[0], b.p[1], b.p[2]);
  M.qAxisAngle(b.q, 0, 1, 0, 0);
  b.lastQ[0] = b.q[0]; b.lastQ[1] = b.q[1]; b.lastQ[2] = b.q[2]; b.lastQ[3] = b.q[3];
  b.tier = W.RUNGS - 1;      /* far too big to swallow or crack */
  b.live = false;
  b.rad = h * Math.SQRT2;
  b.x0 = b.p[0]; b.z0 = b.p[2];
  b.fill = 1;

  var keep = w.bodies;
  w.bodies = [b];
  M.set3(ball.v, top, 0, 0);
  var vIn = top;
  var x0 = b.p[0];
  w.collide(DT);
  var vOut = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
  var dir = ball.v[0] < 0 ? 'back at you' : (Math.abs(ball.v[0]) < vOut * 0.3 ? 'sideways' : 'onward');
  w.bodies = keep;

  console.log('  ' + (ratio + 'x yours').padEnd(14) +
    (vIn / R).toFixed(2).padStart(9) + ' r/s' +
    (vOut / R).toFixed(2).padStart(12) + ' r/s' +
    dir.padStart(14) +
    ((b.p[0] - x0) / R).toFixed(4).padStart(11));
  if (vOut > vIn + 1e-9) { console.log('      ^ FAULT: it gave you speed'); fail++; }
});

/* ---------- 2. no contact may pay you ---------- */

console.log('');
console.log('Over four 180s runs, does any contact ever leave the ball faster?');
var worstGain = 0, contacts = 0, bounces = 0, slid = 0, slidMax = 0;
[3, 55, 404, 9001].forEach(function (seed) {
  var w2 = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x51ed2701) >>> 0);
  var dir = rng.range(0, M.TAU);
  var realCollide = W.World.prototype.collide;
  for (var i = 0; i < 180 * 60; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    if (w2.time - w2.blockAt < 0.5) {
      var want = Math.atan2(w2.blockZ, w2.blockX);
      var turn = ((want - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (turn < 0 ? -1 : 1) * Math.min(Math.abs(turn), DT * 4.0);
    }
    var bb = w2.ball;
    /* snapshot every body that is close enough to be hit this frame */
    var near = [], j;
    for (j = 0; j < w2.bodies.length; j++) {
      var o = w2.bodies[j];
      var ddx = o.p[0] - bb.p[0], ddz = o.p[2] - bb.p[2];
      var reach = bb.r * 3 + o.rad;
      /* The pool RECYCLES Body objects, so a reference held across a step
         can come back as an entirely different sweet somewhere else - which
         is what a "25 ball radii" shove turned out to be. Carry enough of
         its identity to notice. */
      if (ddx * ddx + ddz * ddz < reach * reach) {
        near.push([o, o.p[0], o.p[2], o.live, o.tier, o.skin, o.h[0], o.h[1], o.h[2]]);
      }
    }
    var sp0 = Math.sqrt(bb.v[0] * bb.v[0] + bb.v[2] * bb.v[2]);
    var blocked0 = w2.blocked;
    w2.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    if (w2.blocked > blocked0) {
      contacts += w2.blocked - blocked0;
      var sp1 = Math.sqrt(bb.v[0] * bb.v[0] + bb.v[2] * bb.v[2]);
      /* the step also accelerates you, so allow one frame of engine */
      var allow = sp0 + w2.baseTop() * DT * 8;
      if (sp1 - allow > worstGain) worstGain = sp1 - allow;
      for (j = 0; j < near.length; j++) {
        var n0 = near[j], nb = n0[0];
        if (n0[3] || nb.live) continue;       /* only still-resting bodies */
        if (nb.tier !== n0[4] || nb.skin !== n0[5] ||
            nb.h[0] !== n0[6] || nb.h[1] !== n0[7] || nb.h[2] !== n0[8]) continue;
        if (w2.bodies.indexOf(nb) < 0) continue;   /* eaten, not shoved */
        var mx = nb.p[0] - n0[1], mz = nb.p[2] - n0[2];
        var d = Math.sqrt(mx * mx + mz * mz) / bb.r;
        if (d > 1e-5) { slid++; if (d > slidMax) slidMax = d; }
      }
    }
  }
  process.stdout.write('.');
});
console.log('');
console.log('  refusals        ' + contacts);
console.log('  sweets shoved   ' + slid + '   worst shove ' + slidMax.toFixed(3) + ' ball radii');
console.log('  worst speed gained beyond one frame of engine: ' +
  worstGain.toFixed(4) + ' (must be 0)');
if (worstGain > 1e-6) { console.log('  FAULT: a refusal paid the ball'); fail++; }

console.log('');
console.log(fail ? '  FAIL (' + fail + ')' : '  PASS');
process.exit(fail ? 1 : 0);
