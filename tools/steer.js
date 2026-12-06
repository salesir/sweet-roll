/* Does holding one direction send the ball in one direction?
     node tools/steer.js

   Two numbers, both well defined for either camera:

     view travel   how far the camera's yaw moves while you hold a single
                   steady push, in degrees. A camera that chases the ball
                   never stops; one with a bounded lean stops at the bound.
     straightness  |net displacement| / path length. 1.00 is a straight line.
                   A ball circling instead of going where it was pointed
                   drops well under that, and 0.00 is a closed loop.

   `legacy` models the camera this game shipped with - yaw chasing the
   velocity while the steering is read in that same yaw - so the fix has a
   before to be measured against. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
require(cwd + '/js/cam.js');
var M = globalThis.RM, W = globalThis.RW, C = globalThis.RC;
var DT = 1 / 60;
var TAU = Math.PI * 2;

function wrap(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

/* hold (fx, fz) on the screen for `secs` and watch what happens */
function hold(mode, fx, fz, secs) {
  var w = new W.World(4242);
  /* an empty street: this is about the control loop, not about bumping into
     things, and a collision would muddle both numbers */
  w.bodies.length = 0;
  w.replenish = function () {};

  var b = w.ball;
  var rig = new C.Rig();
  var legacyYaw = 0;
  var inp = { x: 0, z: 0 };
  var steps = Math.round(secs / DT);
  var travel = 0, path = 0, firstSec = 0;
  var px = b.p[0], pz = b.p[2];
  var x0 = b.p[0], z0 = b.p[2];
  var maxOff = 0;

  for (var i = 0; i < steps; i++) {
    var top = b.r * W.get().speed;
    var before;

    if (mode === 'legacy') {
      before = legacyYaw;
      var sp = Math.hypot(b.v[0], b.v[2]);
      if (sp > b.r * 0.35) {
        legacyYaw += wrap(Math.atan2(b.v[0], b.v[2]) - legacyYaw) * Math.min(1, DT * 2.0);
      }
      var s = Math.sin(legacyYaw), c = Math.cos(legacyYaw);
      inp.x = fx * c + fz * s;
      inp.z = -fx * s + fz * c;
      travel += Math.abs(wrap(legacyYaw - before));
      if (i * DT < 1) firstSec = travel;
    } else {
      before = rig.camYaw;
      rig.update(b, top, DT, false);
      rig.toWorld(inp, fx, fz);
      travel += Math.abs(wrap(rig.camYaw - before));
      if (i * DT < 1) firstSec = travel;
    }

    w.step(DT, inp);
    path += Math.hypot(b.p[0] - px, b.p[2] - pz);
    px = b.p[0]; pz = b.p[2];

    /* how far the ball strays from the line it was pointed down */
    var want = { x: 0, z: 0 };
    (mode === 'legacy' ? { toWorld: function (o) { o.x = fx; o.z = fz; return o; } } : rig)
      .toWorld(want, fx, fz);
    var wl = Math.hypot(want.x, want.z) || 1;
    var dx = b.p[0] - x0, dz = b.p[2] - z0;
    var across = Math.abs(dx * (-want.z / wl) + dz * (want.x / wl));
    if (across > maxOff) maxOff = across;
  }

  var net = Math.hypot(b.p[0] - x0, b.p[2] - z0);
  return {
    travel: travel * 180 / Math.PI,
    firstSec: firstSec * 180 / Math.PI,
    straight: path > 1e-6 ? net / path : 1,
    across: maxOff,
    net: net
  };
}

var CASES = [
  ['straight away from the camera', 0, 1],
  ['half left', -0.7071, 0.7071],
  ['hard left', -1, 0],
  ['straight back towards the camera', 0, -1]
];

console.log('roll-3d steering   3s from rest, one steady push, empty street');
console.log('');
var fail = 0;
['legacy', 'rig'].forEach(function (mode) {
  console.log('  ' + (mode === 'legacy' ? 'camera chasing the velocity (what shipped)'
                                        : 'rigid control frame + bounded lean (now)'));
  console.log('    push                               view travel   in 1st sec   straightness   drift');
  CASES.forEach(function (c) {
    var o = hold(mode, c[1], c[2], 3);
    console.log('    ' + c[0].padEnd(34) +
      (o.travel.toFixed(1) + '°').padStart(10) +
      (o.firstSec.toFixed(1) + '°').padStart(13) +
      o.straight.toFixed(3).padStart(15) +
      (o.across.toFixed(2) + 'm').padStart(8));
    if (mode === 'rig' && (o.travel > 12 || o.straight < 0.97)) fail++;
  });
  console.log('');
});

console.log('  the fixed camera must travel under 12° in total (the lean is capped');
console.log('  at ' + (C.SWAY_MAX * 180 / Math.PI).toFixed(1) + '°) and hold straightness over 0.97 on every push.');
console.log('');
console.log('  ' + (fail ? 'FAIL on ' + fail + ' push(es)' : 'PASS'));
process.exit(fail ? 1 : 0);
