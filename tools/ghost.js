/* Is anything you can STAND ON not being drawn?   node tools/ghost.js

   "The ball is floating, that is because the ramp is actually underneath
   it right now - but the visual does not match it."

   A zone is a solid in the physics and an instance in a draw batch, and
   the batch has a fixed number of slots. render.js asks for one with
   slot(), and when the batch is full slot() returns -1 and the zone is
   quietly skipped - it still holds the ball up, it just is not there to
   look at. So this counts, per drawn frame, the zones that pass the
   renderer's own view test and the ones that would get a slot, in the
   renderer's own order, and it reports the ones that miss out: by kind,
   and - the one that matters - whether the ball was standing on one. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;

/* the capacities render.js hands to G.Batch, read from render.js itself so
   this cannot drift away from the thing it is measuring */
var src = require('fs').readFileSync(cwd + '/js/render.js', 'utf8');
function capOf(name) {
  var at = src.indexOf('this.' + name + ' = new G.Batch(');
  if (at < 0) { console.log('  no ' + name + ' batch in render.js'); process.exit(2); }
  /* to the end of the STATEMENT, not the first ')': the mesh call in the
     middle of it has one of its own, and stopping there read the mesh */
  var line = src.slice(at, src.indexOf(';', at));
  var bits = line.split(',');
  var n = parseInt(bits[bits.length - 1].replace(/[^0-9]/g, ''), 10);
  if (!(n > 0)) { console.log('  no capacity on ' + name); process.exit(2); }
  return n;
}
var CAP = { puddles: capOf('puddles'), ramps: capOf('ramps'), pipes: capOf('pipes') };
var DRAW = W.drawPad();
var DT = 1 / 60, SECS = 150, RUNS = 8;

var frames = 0, over = { puddles: 0, ramps: 0, pipes: 0 };
var mostSeen = { puddles: 0, ramps: 0, pipes: 0 };
var dropped = { puddles: 0, ramps: 0, pipes: 0 };
var ridden = 0, ghostRide = 0, worstLift = 0, ghostSeed = 0, ghostAt = 0;

function kindOf(q) {
  return q.k === W.ZONE_RAMP ? 'ramps' : q.k === W.ZONE_TUBE ? 'pipes' : 'puddles';
}

for (var r = 0; r < RUNS; r++) {
  var seed = (31337 + r * 6271) >>> 0;
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x51ed270b) >>> 0);
  var dir = rng.range(0, M.TAU);
  for (var i = 0; i < Math.round(SECS / DT); i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    if (w.time - w.blockAt < 0.5) {
      var wa = Math.atan2(w.blockZ, w.blockX);
      var tn = ((wa - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (tn < 0 ? -1 : 1) * Math.min(Math.abs(tn), DT * 4.0);
    }
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    if (i % 5) continue;
    frames++;
    var b = w.ball, view = w.viewR() * DRAW;
    var used = { puddles: 0, ramps: 0, pipes: 0 };
    var seen = { puddles: 0, ramps: 0, pipes: 0 };
    var standingOn = -1, standDrawn = false;
    /* exactly render.js's loop: same order, same test, same slot rule */
    for (var j = 0; j < w.zones.length; j++) {
      var q = w.zones[j];
      var qdx = q.x - b.p[0], qdz = q.z - b.p[2];
      if (qdx * qdx + qdz * qdz > (view + q.reach) * (view + q.reach)) continue;
      var kn = kindOf(q);
      seen[kn]++;
      var got = used[kn] < CAP[kn];
      if (got) used[kn]++; else dropped[kn]++;
      /* is this the thing holding the ball up? */
      if (b.h > 1e-6 && (q.k === W.ZONE_RAMP || q.k === W.ZONE_TUBE)) {
        var dx = b.p[0] - q.x, dz = b.p[2] - q.z;
        var lx = dx * q.ca + dz * q.sa, lz = -dx * q.sa + dz * q.ca;
        if (Math.abs(lx) < q.len + b.r && Math.abs(lz) < q.wid + b.r) {
          standingOn = j; standDrawn = got;
        }
      }
    }
    ['puddles', 'ramps', 'pipes'].forEach(function (kn) {
      if (seen[kn] > mostSeen[kn]) mostSeen[kn] = seen[kn];
      if (seen[kn] > CAP[kn]) over[kn]++;
    });
    if (standingOn >= 0) {
      ridden++;
      if (!standDrawn) {
        ghostRide++;
        if (b.h > worstLift) { worstLift = b.h; ghostSeed = seed; ghostAt = w.time; }
      }
    }
  }
}

console.log('zones in view against the slots the renderer has   ' +
            RUNS + ' runs x ' + SECS + 's');
console.log('');
console.log('  kind      slots   most ever in view   frames over   instances dropped');
['puddles', 'ramps', 'pipes'].forEach(function (kn) {
  console.log('  ' + kn.padEnd(10) + String(CAP[kn]).padEnd(8) +
    String(mostSeen[kn]).padStart(10) + '   ' +
    (over[kn] / frames * 100).toFixed(2).padStart(10) + '%   ' +
    String(dropped[kn]).padStart(10));
});
console.log('');
console.log('  frames riding a solid zone      ' + ridden);
console.log('  of those, riding an UNDRAWN one ' + ghostRide +
            '  (' + (ridden ? (ghostRide / ridden * 100).toFixed(2) : '0.00') + '%)');
if (ghostRide) {
  console.log('  worst: lifted ' + worstLift.toFixed(3) +
              'm with nothing drawn under it, seed ' + ghostSeed +
              ' at ' + ghostAt.toFixed(1) + 's');
}
console.log('');
var ok = ghostRide === 0 && dropped.ramps === 0 && dropped.pipes === 0;
console.log(ok ? '  PASS  everything solid is drawn'
                : '  FAIL  solid ground is being skipped by the renderer');
process.exit(ok ? 0 : 1);
