/* Does the ground you can SEE match the ground you can FEEL?
   node tools/fit.js

   "You spawn them in and change their looks - the ball is floating because
   the ramp is actually underneath it, but the visual does not match it."

   A ground feature is two things: a mesh that render.js scales, and a set
   of numbers that world.js collides against. Nothing holds them together,
   so a change to one is free to drift away from the other - and that is
   exactly what happened to the spill, whose mesh became a wide flat disc
   while the circle that slows you stayed sized for the blob it used to be.

   This takes the real meshes out of gl.js, scales them the way render.js
   does, and measures what is on the screen. Then it asks the world for the
   same numbers. They have to agree. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/gl.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW, G = globalThis.RG;

/* the extents of a mesh, in mesh units */
function span(mesh) {
  var p = mesh.pos, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], rad = 0, k;
  for (var i = 0; i < p.length; i += 3) {
    for (k = 0; k < 3; k++) {
      if (p[i + k] < lo[k]) lo[k] = p[i + k];
      if (p[i + k] > hi[k]) hi[k] = p[i + k];
    }
    var rr = Math.sqrt(p[i + 1] * p[i + 1] + p[i + 2] * p[i + 2]);
    if (rr > rad) rad = rr;          /* about the X axis, for the pipe */
    var rz = Math.sqrt(p[i] * p[i] + p[i + 2] * p[i + 2]);
    if (rz > (mesh._rz || 0)) mesh._rz = rz;   /* about Y, for the spill */
  }
  return { lo: lo, hi: hi, rad: rad, rz: mesh._rz || 0 };
}
var RAMP = span(G.rampMesh()), PIPE = span(G.pipeMesh()), SPILL = span(G.spillMesh());
/* the inner wall of the pipe: the smallest radius any vertex sits at */
(function () {
  var p = G.pipeMesh().pos, min = 1e9;
  for (var i = 0; i < p.length; i += 3) {
    var rr = Math.sqrt(p[i + 1] * p[i + 1] + p[i + 2] * p[i + 2]);
    if (rr > 1e-4 && rr < min) min = rr;
  }
  PIPE.bore = min;
})();

var rows = [], bad = 0;
/* `scale` is what the error is big or small COMPARED TO - the feature's
   own size. Dividing by the expected value instead reports any miss on a
   quantity that should be zero, like the floor of a bore, as 100% off. */
function check(what, drawn, felt, scale) {
  var off = Math.abs(drawn - felt);
  var rel = off / (scale > 1e-9 ? scale : 1);
  if (rel > 0.005) bad++;
  rows.push([what, drawn, felt, rel]);
}

/* Collect one of each kind out of a real world, so these are the numbers
   the game actually plays with and not ones written down here. */
var found = {};
for (var s = 0; s < 400 && Object.keys(found).length < 4; s++) {
  var w = new W.World((9001 + s * 131) >>> 0);
  for (var i = 0; i < 1800; i++) w.step(1 / 60, { x: 1, z: 0 });
  for (var j = 0; j < w.zones.length; j++) {
    var q = w.zones[j];
    if (!found[q.k]) found[q.k] = q;
  }
}

var ramp = found[W.ZONE_RAMP], tube = found[W.ZONE_TUBE];
var pool = found[0] || found[1];

if (ramp) {
  /* render.js: sx = q.len, sy = q.hi * 0.5, sz = q.wid, y = q.hi * 0.5 */
  check('slide  half-length', RAMP.hi[0] * ramp.len, ramp.len, ramp.len);
  check('slide  half-width', RAMP.hi[2] * ramp.wid, ramp.wid, ramp.wid);
  check('slide  tall end', ramp.hi * 0.5 + RAMP.hi[1] * ramp.hi * 0.5, ramp.hi, ramp.hi);
  check('slide  thin end', ramp.hi * 0.5 + RAMP.lo[1] * ramp.hi * 0.5, 0, ramp.hi);
}
if (tube) {
  /* render.js: sx = q.len, sy = sz = q.r, y = q.bore */
  check('tube   half-length', PIPE.hi[0] * tube.len, tube.len, tube.len);
  check('tube   outer wall', PIPE.rad * tube.r, tube.r, tube.r);
  check('tube   bore', PIPE.bore * tube.r, tube.bore, tube.r);
  check('tube   floor of the bore', tube.bore - PIPE.bore * tube.r, 0, tube.r);
}
if (pool) {
  /* render.js: sx = sz = q.pool, sy = q.r * spillT / 1.9 */
  check('spill  rim', SPILL.rz * pool.pool, pool.pool, pool.pool);
  check('spill  reach', SPILL.rz * pool.pool, pool.reach, pool.reach);
  var sy = pool.r * W.spillT() / 1.9;
  check('spill  depth', (SPILL.hi[1] - SPILL.lo[1]) * sy, pool.r * W.spillT(),
        pool.r * W.spillT());
}

console.log('what you see against what you hit');
console.log('');
console.log('  feature                 drawn      collides     off by');
rows.forEach(function (r) {
  console.log('  ' + r[0].padEnd(22) +
    r[1].toFixed(4).padStart(8) + '  ' + r[2].toFixed(4).padStart(10) + '  ' +
    (r[3] * 100).toFixed(2).padStart(8) + '%' +
    (r[3] > 0.005 ? '   <-- does not match' : ''));
});
console.log('');
var missing = !ramp || !tube || !pool;
if (missing) console.log('  (could not find one of each kind to measure)');
console.log(!bad && !missing ? '  PASS  every ground feature is the size it looks'
                             : '  FAIL  something is not the size it looks');
process.exit(!bad && !missing ? 0 : 1);
