/* A BIG STRAW, APPROACHED THE WAY IT LOOKS.   node tools/wall.js

   "There is a tube right in front of me but I cannot enter - I'm hitting a
   collision wall despite nothing being there. I managed to enter the same
   tube by going almost 90 degrees to the side."

   Two things no other tool here does.

   First it feels for the solid instead of asking about it: the ball is
   stood on a grid of points around the straw and stepped one frame, and
   wherever the world shoves it, there is something. That map is then laid
   against the DRAWN straw, whose orientation is read out of render.js
   rather than written down here - so a straw built at an angle to its own
   picture shows up as an angle, and an invisible wall shows up as solid
   ground where the drawing is empty.

   Second it uses a straw far bigger than the ball, which is the case in
   the complaint and the one the shop almost never lays down: 2500 tries
   never found a bore even 2.2 times the ball, so the straw is sized here
   on purpose. tools/aim.js only ever measured the narrow ones. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;
var TUBE_LEN = 1.9, TUBE_BORE = 0.76;

var src = require('fs').readFileSync(cwd + '/js/render.js', 'utf8');
var MARK = 'M.qAxisAngle(_qi, 0, 1, 0, ';
var loop = src.indexOf('world.zones.length');
var at = loop < 0 ? -1 : src.indexOf(MARK, loop);
if (at < 0) { console.log('  no zone rotation in render.js'); process.exit(2); }
var expr = src.slice(at + MARK.length, src.indexOf(')', at + MARK.length));
var zoneAngle = new Function('q', 'return (' + expr + ');');

var _q = new Float64Array(4), _m = new Float64Array(16), _p = new Float64Array(3);
function drawnAxes(q) {
  M.qAxisAngle(_q, 0, 1, 0, zoneAngle(q));
  M.mCompose(_m, 0, _q, _p, 1, 1, 1);
  return { ax: _m[0], az: _m[2], bx: _m[8], bz: _m[10] };
}

/* a straw of a chosen size, at a chosen angle, on empty ground */
function stage(seed, deg, times) {
  var w = new W.World(seed);
  var rng = new M.Rng((seed * 7 + 3) >>> 0), dir = 0, i;
  for (i = 0; i < 600; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
  }
  var b = w.ball;
  var r = b.r * times;
  var q = { k: W.ZONE_TUBE, r: r, x: 0, z: 0, a: 0, ca: 1, sa: 0,
            len: r * TUBE_LEN, wid: r, bore: r * TUBE_BORE, pool: 0,
            reach: 0, left: 0, skin: 1, seed: 0.5, gone: false };
  q.reach = Math.sqrt(q.len * q.len + q.wid * q.wid);
  q.a = deg * Math.PI / 180;
  q.ca = Math.cos(q.a); q.sa = Math.sin(q.a);
  q.x = b.p[0] + w.viewR() * 1.5;
  q.z = b.p[2] + w.viewR() * 0.5;
  w.zones = [q];
  w.bodies = [];
  w.replenish = function () {};
  return { w: w, q: q };
}

function shoved(w, x, z) {
  var b = w.ball;
  b.p[0] = x; b.p[2] = z; b.p[1] = b.r * 0.95;
  b.h = 0; b.vy = 0; b.charge = 0;
  M.set3(b.v, 0, 0, 0);
  w.step(DT, { x: 0, z: 0 });
  var dx = b.p[0] - x, dz = b.p[2] - z;
  return Math.sqrt(dx * dx + dz * dz) > b.r * 0.01;
}

/* drive in at the drawn mouth, off to one side by `off` of the bore and
   off angle by `skew` degrees */
function enter(st, off, skew) {
  var w = st.w, q = st.q, b = w.ball, A = drawnAxes(q);
  var th = skew * Math.PI / 180;
  var dx = A.ax * Math.cos(th) - A.az * Math.sin(th);
  var dz = A.ax * Math.sin(th) + A.az * Math.cos(th);
  var back = q.len + b.r * 9;
  var sx = q.x - A.ax * back + A.bx * off, sz = q.z - A.az * back + A.bz * off;
  b.p[0] = sx; b.p[2] = sz; b.p[1] = b.r * 0.95;
  b.h = 0; b.vy = 0; b.charge = 1;
  M.set3(b.v, dx * b.r * 9, 0, dz * b.r * 9);
  var inside = 0;
  for (var i = 0; i < Math.round(4.5 / DT); i++) {
    w.step(DT, { x: dx, z: dz });
    if (w.inTube >= 0) inside++;
  }
  return inside > 0;
}

var ANGLES = [0, 30, 45, 90, 135, 210, 300];
var SIZES = [2, 4, 6];
var bad = 0, worstAng = 0, rows = [];

console.log('a straw far bigger than the ball, approached the way it looks');
console.log('  render.js turns a zone by: ' + expr);
console.log('');
console.log('  size  angle   solid vs drawing      reaches along / across');
ANGLES.forEach(function (deg) {
  SIZES.forEach(function (times) {
    var st = stage(4242, deg, times), w = st.w, q = st.q, b = w.ball;
    var A = drawnAxes(q);
    var span = q.reach + b.r * 2, step = b.r * 0.4;
    var pts = [], sx = 0, sz = 0;
    for (var u = -span; u <= span; u += step) {
      for (var v = -span; v <= span; v += step) {
        if (!shoved(w, q.x + u, q.z + v)) continue;
        pts.push([u, v]); sx += u; sz += v;
      }
    }
    if (pts.length < 12) { rows.push(['  ' + times + 'x   ' + deg + ' deg   nothing solid found']); bad++; return; }
    var n = pts.length, mx = sx / n, mz = sz / n, cxx = 0, cxz = 0, czz = 0, al = 0, ac = 0;
    for (var i = 0; i < n; i++) {
      var du = pts[i][0] - mx, dv = pts[i][1] - mz;
      cxx += du * du; cxz += du * dv; czz += dv * dv;
      var a1 = Math.abs(pts[i][0] * A.ax + pts[i][1] * A.az);
      var a2 = Math.abs(pts[i][0] * A.bx + pts[i][1] * A.bz);
      if (a1 > al) al = a1;
      if (a2 > ac) ac = a2;
    }
    var th = 0.5 * Math.atan2(2 * cxz, cxx - czz);
    var dot = Math.abs(Math.cos(th) * A.ax + Math.sin(th) * A.az);
    if (dot > 1) dot = 1;
    var off = Math.acos(dot) * 180 / Math.PI;
    if (off > worstAng) worstAng = off;
    var eAl = q.len + b.r, eAc = q.r + b.r;
    var wrong = off > 8 || Math.abs(al - eAl) / eAl > 0.2 || Math.abs(ac - eAc) / eAc > 0.2;
    if (wrong) bad++;
    rows.push(['  ' + times + 'x   ' + String(deg).padStart(3) + ' deg   ' +
      off.toFixed(1).padStart(5) + ' deg apart      ' +
      al.toFixed(2) + ' / ' + ac.toFixed(2) +
      '  (want ' + eAl.toFixed(2) + ' / ' + eAc.toFixed(2) + ')' +
      (wrong ? '   <-- not where it is drawn' : '')]);
  });
});
rows.forEach(function (r) { console.log(r[0]); });

console.log('');
console.log('  getting IN at the drawn mouth, 4x the ball:');
console.log('    offset across the bore' + 'head-on'.padStart(11) +
            '15 deg'.padStart(8) + '30 deg'.padStart(8) + '45 deg'.padStart(8));
var gotAll = 0, tryAll = 0;
[0, 0.3, 0.6].forEach(function (f) {
  var cells = [];
  [0, 15, 30, 45].forEach(function (skew) {
    var got = 0;
    ANGLES.forEach(function (deg) {
      var st = stage(4242, deg, 4);
      if (enter(st, f * st.q.bore, skew)) got++;
      tryAll++;
    });
    gotAll += got;
    cells.push((got + '/' + ANGLES.length).padStart(8));
  });
  console.log('    ' +
    (f === 0 ? 'dead centre' : (f * 100) + '% of the bore').padEnd(21) +
    cells.join(''));
});
console.log('');
console.log('  worst angle between the solid and its drawing: ' + worstAng.toFixed(1) + ' deg');
console.log('  got in: ' + gotAll + ' of ' + tryAll);
var ok = !bad && gotAll >= tryAll * 0.9;
console.log(ok ? '  PASS  the straw is where it is drawn, and you can get in'
                : '  FAIL  the straw is not where it is drawn, or you cannot get in');
process.exit(ok ? 0 : 1);
