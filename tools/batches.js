/* How many instances the renderer actually has to hold, per batch.
     node tools/batches.js

   The batch capacities in render.js are fixed arrays. If one fills, the
   bodies that did not fit simply are not drawn - no error, no warning, just
   sweets missing from the far half of the screen. Pushing the draw radius
   out nearly doubled what falls inside it, so the caps have to be set from
   a measurement rather than from a guess. This counts, every frame, what
   build() would put in each batch, and reports the worst frame. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var W = globalThis.RW;
var DT = 1 / 60;

var SHAPES = ['box', 'orb', 'ring', 'worm', 'star'];
var ZONES = ['spill', 'sticky', 'slide', 'tube'];
var peak = [0, 0, 0, 0, 0], peakZ = [0, 0, 0, 0];
var peakAt = [0, 0, 0, 0, 0];
var sumBodies = 0, peakBodies = 0, frames = 0, peakStuck = 0;

var SEEDS = [11, 2027, 90125, 4242];
var SECS = 240;

SEEDS.forEach(function (seed) {
  var w = new W.World(seed);
  var dir = 0;
  for (var f = 0; f < SECS * 60; f++) {
    dir += Math.sin(f * 0.0137 + seed) * DT * 2.6;
    if (w.time - w.blockAt < 0.5) dir = Math.atan2(w.blockZ, w.blockX);
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });

    var b = w.ball, view = w.viewR() * W.drawPad(), v2 = view * view;
    var n = [0, 0, 0, 0, 0], z = [0, 0, 0, 0];
    for (var i = 0; i < w.bodies.length; i++) {
      var o = w.bodies[i];
      var dx = o.p[0] - b.p[0], dz = o.p[2] - b.p[2];
      if (dx * dx + dz * dz > v2) continue;
      n[W.tierDef(o.tier).s || 0]++;
    }
    for (i = 0; i < w.zones.length; i++) {
      var q = w.zones[i];
      dx = q.x - b.p[0]; dz = q.z - b.p[2];
      if (dx * dx + dz * dz > v2) continue;
      z[q.k]++;
    }
    for (i = 0; i < 5; i++) if (n[i] > peak[i]) { peak[i] = n[i]; peakAt[i] = b.r; }
    for (i = 0; i < 4; i++) if (z[i] > peakZ[i]) peakZ[i] = z[i];
    if (w.bodies.length > peakBodies) peakBodies = w.bodies.length;
    if (b.stuck.length > peakStuck) peakStuck = b.stuck.length;
    sumBodies += w.bodies.length;
    frames++;
  }
  process.stdout.write('.');
});
console.log('');
console.log('  ' + SEEDS.length + ' runs x ' + SECS + 's');
console.log('  bodies alive   mean ' + Math.round(sumBodies / frames) +
            '   peak ' + peakBodies);
console.log('  stuck on ball  peak ' + peakStuck);
console.log('');
console.log('  batch      peak drawn   at ball r');
for (var i = 0; i < 5; i++) {
  console.log('  ' + SHAPES[i].padEnd(10) + String(peak[i]).padStart(10) +
              '   ' + peakAt[i].toFixed(2) + 'm');
}
for (i = 0; i < 4; i++) {
  console.log('  ' + ZONES[i].padEnd(10) + String(peakZ[i]).padStart(10));
}
