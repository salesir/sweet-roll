/* Why does a ten-second window go quiet?  node tools/quiet.js */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60, SECS = 180;

function run(seed) {
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
  var dir = rng.range(0, M.TAU);
  var steps = Math.round(SECS / DT);
  var log = [];                    // per frame: events so far, r, contact name
  var freedAt = [];
  var lastFreed = 0;
  for (var i = 0; i < steps; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    if (w.freed !== lastFreed) { freedAt.push(w.time.toFixed(1)); lastFreed = w.freed; }
    /* biggest thing overlapping the ball right now */
    var b = w.ball, big = null, bigs = 0;
    for (var j = 0; j < w.bodies.length; j++) {
      var o = w.bodies[j];
      if (o.live) continue;
      var dx = o.p[0] - b.p[0], dz = o.p[2] - b.p[2];
      var rr = o.rad + b.r;
      if (dx * dx + dz * dz > rr * rr) continue;
      var sz = 2 * Math.max(o.h[0], o.h[1], o.h[2]) / (2 * b.r);
      if (sz > bigs) { bigs = sz; big = o; }
    }
    /* how far to the nearest thing you could actually eat, and to the
       nearest surface you cannot (real surface, not bounding circle) */
    var near = 1e9, wall = 1e9, ncontact = 0, nlive = 0, ncool = 0, skipped = 0;
    for (j = 0; j < w.bodies.length; j++) {
      o = w.bodies[j];
      var ex = o.p[0] - b.p[0], ez = o.p[2] - b.p[2];
      var d = Math.sqrt(ex * ex + ez * ez);
      if (w.canAbsorb(o)) {
        if (d < near) near = d;
        if (d < b.r + o.rad) {
          ncontact++; if (o.live) nlive++; if (o.cool > 0) ncool++;
          /* would the collide loop's floor test throw this away? */
          if (b.h > 0.001 && o.p[1] + o.h[1] < b.h) skipped++;
        }
      }
      else {
        var sd = d - o.rad - b.r;
        if (sd < wall) wall = sd;
      }
    }
    log.push({
      near: near / b.r, wall: wall / b.r, blocked: w.blocked, bounced: w.bounced,
      ncontact: ncontact, nlive: nlive, ncool: ncool, h: b.p[1] / b.r,
      bh: b.h / b.r, air: w.onRamp >= 0 || w.inTube >= 0 ? 1 : 0,
      skip: skipped,
      ev: w.eaten + w.toppled + w.crunched, r: b.r,
      sp: Math.sqrt(b.v[0] * b.v[0] + b.v[2] * b.v[2]) / b.r,
      top: w.topSpeed() / b.r, gear: w.gear(), brk: w.breakSize() / (2 * b.r),
      touch: big ? W.tierName(big.tier) : '-', tsz: bigs,
      grind: big ? big.grind : 0, bodies: w.bodies.length
    });
  }
  return { w: w, log: log, freedAt: freedAt };
}

[70001, 77920, 85839, 93758].forEach(function (seed) {
  var o = run(seed), log = o.log;
  var win = Math.round(10 / DT), worst = 1e9, at = 0;
  for (var i = 0; i + win < log.length; i += win) {
    var n = log[i + win].ev - log[i].ev;
    if (n < worst) { worst = n; at = i; }
  }
  console.log('seed ' + seed + '  worst 10s window: ' + worst +
    ' events, starting at ' + (at * DT).toFixed(0) + 's   final r ' +
    o.w.ball.r.toFixed(2) + 'm   freed ' + o.w.freed + ' times' +
    (o.freedAt.length ? ' (' + o.freedAt.slice(0, 8).join(', ') + 's)' : ''));
  if (worst > 2) return;
  /* what was going on */
  var names = {}, sp = 0, gmax = 0, brk = 0, gear = [0, 0, 0, 0];
  for (var k = at; k < at + win; k++) {
    var f = log[k];
    names[f.touch + (f.tsz ? ' (' + f.tsz.toFixed(1) + 'x)' : '')] =
      (names[f.touch + (f.tsz ? ' (' + f.tsz.toFixed(1) + 'x)' : '')] || 0) + 1;
    sp += f.sp; if (f.grind > gmax) gmax = f.grind; brk += f.brk; gear[f.gear]++;
  }
  var nr = [], bl = log[at + win].blocked - log[at].blocked,
      bo = log[at + win].bounced - log[at].bounced;
  for (var q = at; q < at + win; q++) nr.push(log[q].near);
  nr.sort(function (a, b) { return a - b; });
  var cc = 0, cl = 0, co = 0, hh = 0;
  for (var z = at; z < at + win; z++) {
    cc += log[z].ncontact; cl += log[z].nlive; co += log[z].ncool; hh += log[z].h;
  }
  var bh = 0, sk = 0, ai = 0;
  for (var y = at; y < at + win; y++) { bh += log[y].bh; sk += log[y].skip; ai += log[y].air; }
  console.log('    ball.h (the collide floor) ' + (bh / win).toFixed(3) +
    ' radii   on a ramp/tube ' + (100 * ai / win).toFixed(0) + '% of frames' +
    '   edible things thrown away by the floor test: ' + (sk / win).toFixed(2) + '/frame');
  console.log('    edible things overlapping you, mean per frame: ' +
    (cc / win).toFixed(2) + '   of those airborne ' + (cl / win).toFixed(2) +
    '   on cooldown ' + (co / win).toFixed(2) + '   your height ' +
    (hh / win).toFixed(2) + ' radii');
  console.log('    nearest edible thing, radii: best ' + nr[0].toFixed(1) +
    '  median ' + nr[win >> 1].toFixed(1) + '  worst ' + nr[win - 1].toFixed(1) +
    '   refusals ' + bl + '   bounces ' + bo);
  console.log('    r ' + log[at].r.toFixed(2) + 'm  mean speed ' +
    (sp / win).toFixed(2) + ' r/s of top ' + log[at].top.toFixed(1) +
    '  gears ' + gear.map(function (g) { return (100 * g / win).toFixed(0) + '%'; }).join('/') +
    '  break ceiling ' + (brk / win).toFixed(2) + 'x  peak grind ' + gmax);
  Object.keys(names).sort(function (a, b) { return names[b] - names[a]; })
    .slice(0, 5).forEach(function (n) {
      console.log('      ' + String(names[n]).padStart(4) + '  ' + n);
    });
});
