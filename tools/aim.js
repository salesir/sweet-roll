/* Can you actually GET INTO one, coming at it the way a player does?
     node tools/aim.js

   tools/zones.js drives dead at the middle of a feature from eleven radii
   out, which proves the mechanic works and nothing about whether a person
   can find it. The complaints are about the approach: "you can't even go
   through the tubes at all", "I can't even go through a tube this big",
   and the same for climbing a slide.

   So this comes at the same feature OFF CENTRE and OFF ANGLE, and reports
   the share of approaches that get in. Entered, bounced off it, or - the
   other half of the complaint - ate it just by leaning on it. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;
var AHEAD = 11;

function setup(seed, kind, wantBore, maxBore) {
  var w = new W.World(seed);
  var rng = new M.Rng((seed * 7 + 3) >>> 0), dir = 0;
  for (var i = 0; i < 900; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
  }
  var q = null, reach = w.viewR() * 2.6;
  for (i = 0; i < 1600 && !q; i++) {
    var n = w.zones.length;
    if (w.zones.length > 3) w.zones.length = 0;
    if (w.placeZone(kind, reach, false) && w.zones.length > n) {
      q = w.zones[w.zones.length - 1];
      if (kind === 3 && (q.bore < w.ball.r * wantBore ||
                         q.bore > w.ball.r * (maxBore || 99))) {
        w.zones.pop(); q = null;
      }
    }
  }
  if (!q) return null;
  q.gone = false;
  q.a = 0; q.ca = 1; q.sa = 0;
  q.x = w.ball.p[0] + w.ball.r * AHEAD + q.len;
  q.z = w.ball.p[2];
  w.zones = [q];
  M.set3(w.ball.v, 0, 0, 0);
  w.ball.charge = 0;
  w.ball.h = 0; w.ball.vy = 0;
  w.replenish = function () {};
  return { w: w, q: q, z0: w.ball.p[2] };
}

/* Clear the sweets off the line the ball is about to drive, so that what
   the run measures is the FEATURE and not whatever happened to be parked in
   front of it. Called once the start point is known, because the start
   point moves with the angle. */
function clearPath(w, q, sx, sz) {
  var lane = Math.max(q.wid, q.reach) + w.ball.r * 4.0;
  var ex = q.x + q.len * 2, ez = q.z;
  var dx = ex - sx, dz = ez - sz;
  var dd = dx * dx + dz * dz, keep = 0;
  for (var i = 0; i < w.bodies.length; i++) {
    var o = w.bodies[i];
    var t = dd > 1e-9 ? ((o.p[0] - sx) * dx + (o.p[2] - sz) * dz) / dd : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    var px = o.p[0] - (sx + dx * t), pz = o.p[2] - (sz + dz * t);
    var r = lane + o.rad;
    if (px * px + pz * pz < r * r) continue;
    w.bodies[keep++] = o;
  }
  w.bodies.length = keep;
  w.rebuildGrid();
}

/* AIMED AT THE THING, from `deg` off its line, arriving `off` of the way
   out from its middle. A player holds a direction; so does this.

   The first version of this started the ball on the feature's own line and
   then drove it off at an angle, which for anything past ten degrees meant
   the ball MISSED - eleven radii of run-up at twenty degrees is four radii
   of sideways drift, and a slide is a radius and a half wide. Traced frame
   by frame, the ball never came within the plank's own box: "0/6" was
   measuring an approach that never arrived. So the aim point is worked out
   first and the ball is put behind it. */
function run(kind, seed, off, deg, wantBore, maxBore) {
  var set = setup(seed, kind, wantBore || 1.05, maxBore);
  if (!set) return null;
  var w = set.w, q = set.q, ball = w.ball;
  var room = kind === 3 ? Math.max(q.bore - ball.r, 0) : q.wid;
  var a = deg * Math.PI / 180;
  /* the near end of it, which for a tube is the mouth and for a slide is
     the thin end you climb */
  var tx = q.x - q.len, tz = q.z + room * off;
  ball.p[0] = tx - Math.cos(a) * ball.r * AHEAD;
  ball.p[2] = tz - Math.sin(a) * ball.r * AHEAD;
  set.z0 = ball.p[2];
  clearPath(w, q, ball.p[0], ball.p[2]);
  var inIt = 0, maxAir = 0, airRun = 0, endX = q.x + q.len * 1.3;
  for (var i = 0; i < 1600; i++) {
    w.step(DT, { x: Math.cos(a), z: Math.sin(a) });
    var s = w.stats();
    if (s.onRamp >= 0 || s.inTube >= 0) inIt++;
    if (s.height > 0.001 && s.onRamp < 0 && s.inTube < 0) {
      airRun += DT; if (airRun > maxAir) maxAir = airRun;
    } else airRun = 0;
    if (q.gone) break;
    if (ball.p[0] > endX && ball.h <= 0.001) break;
    if (Math.abs(ball.p[2] - set.z0) > (q.wid + q.reach + ball.r) * 6) break;
  }
  return { got: inIt > 4 ? 1 : 0, ate: q.gone ? 1 : 0, air: maxAir,
           frames: inIt };
}

var SEEDS = [4100, 5077, 6054, 7031, 8008, 8985];

/* TWO TABLES, and the second one is the complaint.

   A tube whose bore is 1.6 times your radius is a tube anybody can see
   they fit through, and that is the easy half. The hard half is the
   NARROWEST tube the generator will lay down - which is what "I can't
   even go through a tube this big, and if it doesn't fit it'll never fit"
   was about, because at the old lo of 1.45 the narrowest bore born was
   1.10 radii and could not be entered at all. The band here is read off
   the generator, so if that lower bound ever moves this follows it. */
function tubes(title, lo, hi) {
  console.log(title);
  console.log('');
  console.log('  offset across the mouth      head-on    10 deg     20 deg     30 deg');
  [0, 0.35, 0.7, 1.0].forEach(function (off) {
    var row = '  ' + (off === 0 ? 'dead centre' :
      (off * 100).toFixed(0) + '% of the room').padEnd(26);
    [0, 10, 20, 30].forEach(function (deg) {
      var got = 0, ate = 0, n = 0;
      SEEDS.forEach(function (s) {
        var r = run(3, s, off, deg, lo, hi);
        if (!r) return;
        n++; got += r.got; ate += r.ate;
      });
      row += (n ? (got + '/' + n + (ate ? ' ate' + ate : '')) : '-').padStart(11);
    });
    console.log(row);
  });
  console.log('');
}
tubes('TUBES - can you get in, off centre and off angle?' +
      '\n  a wide one: the bore is at least 1.6x your radius', 1.6);
tubes('  THE NARROWEST ONE THE SHOP LAYS DOWN: bore 1.37 to 1.45x your' +
      '\n  radius, so there is about a third of a radius of room either side',
      1.37, 1.45);

console.log('SLIDES - can you get on, and what does it give you?');
console.log('');
console.log('  approach                     got on    best airtime');
[0, 10, 20, 30, 45, 60].forEach(function (deg) {
  var got = 0, ate = 0, n = 0, air = 0;
  SEEDS.forEach(function (s) {
    var r = run(2, s, 0, deg, 0);
    if (!r) return;
    n++; got += r.got; ate += r.ate; air += r.air;
  });
  console.log('  ' + (deg + ' degrees off its line').padEnd(29) +
    (n ? got + '/' + n + (ate ? ' ate' + ate : '') : '-').padStart(8) +
    (n ? (air / n).toFixed(2) + 's' : '-').padStart(16));
});
