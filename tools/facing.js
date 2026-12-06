/* Does a slide or a straw POINT where it is drawn?   node tools/facing.js

   "I am standing on a ramp that has a complete 180 degree flip from where
   it is visually shown. I confirmed this by ramming full speed against the
   actual invisible object and being flung into the air."

   A zone's angle is used twice: the physics PROJECTS onto (ca, sa), and
   the renderer TURNS the mesh by a quaternion. Those two can disagree by a
   sign and nothing in the game will complain - the solid is where it
   always was and the picture is somewhere else.

   Two tools looked straight past it. tools/fit.js compares sizes, and
   turning a wedge round changes none of them. tools/aim.js works out where
   to drive from q.a, so it aims at the solid by construction - and it sets
   q.a = 0 to stage the scene, which is one of exactly two angles where the
   two conventions happen to agree.

   So this one takes the orientation from the DRAWING - the same
   qAxisAngle and mCompose render.js uses, read back off the matrix - and
   drives at what a player would see. A slide is climbed from its drawn
   THIN end and refused at its drawn TALL end; a straw is entered at its
   drawn mouth. Get the sign wrong and those swap over. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;

/* THE ANGLE RENDER.JS ACTUALLY USES, lifted out of render.js rather than
   written down here. Writing it down here is how the first version of
   this tool passed on the broken code: it hard-coded the corrected sign,
   so it was testing itself. Read the argument out of the source and the
   tool follows whatever the renderer really does. */
var src = require('fs').readFileSync(cwd + '/js/render.js', 'utf8');
var MARK = 'M.qAxisAngle(_qi, 0, 1, 0, ';
/* the one inside the zone loop - there is another above it that spins a
   power-up for show, and that one is nobody's physics */
var loop = src.indexOf('world.zones.length');
var at = loop < 0 ? -1 : src.indexOf(MARK, loop);
if (at < 0) { console.log('  no zone rotation found in render.js'); process.exit(2); }
var expr = src.slice(at + MARK.length, src.indexOf(')', at + MARK.length));
var zoneAngle = new Function('q', 'return (' + expr + ');');
console.log('render.js turns a zone by: ' + expr);

var _q = new Float64Array(4), _m = new Float64Array(16), _p = new Float64Array(3);
function drawnAxes(q) {
  M.qAxisAngle(_q, 0, 1, 0, zoneAngle(q));
  M.mCompose(_m, 0, _q, _p, 1, 1, 1);
  return { ax: _m[0], az: _m[2], bx: _m[8], bz: _m[10] };
}

function stage(seed, kind, deg) {
  var w = new W.World(seed);
  var rng = new M.Rng((seed * 7 + 3) >>> 0), dir = 0, i;
  for (i = 0; i < 900; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
  }
  var q = null, reach = w.viewR() * 2.6;
  for (i = 0; i < 1600 && !q; i++) {
    var n = w.zones.length;
    if (w.zones.length > 3) w.zones.length = 0;
    if (w.placeZone(kind, reach, false) && w.zones.length > n) {
      q = w.zones[w.zones.length - 1];
      if (kind === 3 && q.bore < w.ball.r * 1.6) { w.zones.pop(); q = null; }
    }
  }
  if (!q) return null;
  q.gone = false;
  /* a REAL angle, not the zero that hid this */
  q.a = deg * Math.PI / 180;
  q.ca = Math.cos(q.a); q.sa = Math.sin(q.a);
  q.x = w.ball.p[0] + w.viewR() * 1.2;
  q.z = w.ball.p[2] + w.viewR() * 0.4;
  w.zones = [q];
  w.replenish = function () {};
  /* clear the sweets out of the whole area, so what is measured is the
     feature and not a chocolate bar parked in front of it */
  var keep = [], span = Math.max(q.len, q.reach) + w.ball.r * 16;
  for (i = 0; i < w.bodies.length; i++) {
    var dx = w.bodies[i].p[0] - q.x, dz = w.bodies[i].p[2] - q.z;
    if (dx * dx + dz * dz > span * span) keep.push(w.bodies[i]);
  }
  w.bodies = keep;
  return { w: w, q: q };
}

/* THE DECISIVE ONE, and it needs no driving at all. Stand the ball at a
   known fraction along the DRAWN long axis and read the height the world
   holds it at. The drawn wedge rises from nothing at its -x end to q.hi at
   its +x end, so at fraction t the surface is hi * (t + 1) / 2. Turn the
   drawing round and every one of those readings lands on the wrong end. */
function heightAt(w, q, A, t) {
  var b = w.ball;
  b.p[0] = q.x + A.ax * q.len * t;
  b.p[2] = q.z + A.az * q.len * t;
  b.p[1] = b.r * 0.95 + q.hi * 2;       /* drop on from above */
  b.h = q.hi * 2; b.vy = 0;
  M.set3(b.v, 0, 0, 0);
  for (var i = 0; i < 40; i++) w.step(DT, { x: 0, z: 0 });
  return b.h;
}

/* and one that drives, because a player drives: in at the drawn mouth of a
   straw, and it has to actually BE in the bore, not merely get past it */
function driveThrough(w, q, A, secs) {
  var b = w.ball;
  var back = q.len + b.r * 10;
  b.p[0] = q.x - A.ax * back;
  b.p[2] = q.z - A.az * back;
  b.p[1] = b.r * 0.95; b.h = 0; b.vy = 0; b.charge = 1;
  M.set3(b.v, A.ax * b.r * 9, 0, A.az * b.r * 9);
  var inside = 0, out = -1e9;
  for (var i = 0; i < Math.round(secs / DT); i++) {
    w.step(DT, { x: A.ax, z: A.az });
    if (w.inTube >= 0) inside++;
    var ox = b.p[0] - q.x, oz = b.p[2] - q.z;
    var along = ox * q.ca + oz * q.sa;
    var across = -ox * q.sa + oz * q.ca;
    if (inside && Math.abs(across) < q.bore && along > out) out = along;
  }
  return { inside: inside, out: out };
}

var ANGLES = [30, 45, 90, 135, 210, 300];
var TS = [-0.8, -0.4, 0, 0.4, 0.8];
var rows = [], bad = 0, worstOff = 0;

ANGLES.forEach(function (deg) {
  var st = stage(4321, 2, deg);
  if (!st) { rows.push(['slide ' + deg + ' deg', 'could not stage', '']); bad++; return; }
  var w = st.w, q = st.q, A = drawnAxes(q);
  var got = [], want = [], off = 0;
  TS.forEach(function (t) {
    var h = heightAt(w, q, A, t);
    var e = q.hi * (t + 1) / 2;
    got.push((h / q.hi * 100).toFixed(0));
    want.push((e / q.hi * 100).toFixed(0));
    var d = Math.abs(h - e) / q.hi;
    if (d > off) off = d;
  });
  if (off > worstOff) worstOff = off;
  if (off > 0.20) bad++;
  rows.push(['slide ' + deg + ' deg',
    'held at ' + got.join('/') + '%   should be ' + want.join('/') + '%',
    off > 0.20 ? '   <-- the slope runs the wrong way' : '']);
});

ANGLES.forEach(function (deg) {
  var st = stage(8765, 3, deg);
  if (!st) { rows.push(['straw ' + deg + ' deg', 'could not stage', '']); bad++; return; }
  var w = st.w, q = st.q, A = drawnAxes(q);
  var r = driveThrough(w, q, A, 5.0);
  var ok = r.inside > 0 && r.out > q.len * 0.9;
  if (!ok) bad++;
  rows.push(['straw ' + deg + ' deg',
    r.inside ? 'in the bore for ' + r.inside + ' frames, out at ' +
               (r.out / q.len).toFixed(2) + ' of its length'
             : 'never got inside the bore',
    ok ? '' : '   <-- the drawn mouth is not the real one']);
});

console.log('driving at what is DRAWN, at angles that are not zero');
console.log('');
rows.forEach(function (r) { console.log('  ' + r[0].padEnd(15) + r[1] + r[2]); });
console.log('');
console.log('  worst height error on a slide: ' + (worstOff * 100).toFixed(1) +
            '% of its height  (must be under 20%)');
console.log(bad ? '  FAIL  what is drawn is not where the solid is'
                : '  PASS  slides and straws point where they are drawn');
process.exit(bad ? 1 : 0);
