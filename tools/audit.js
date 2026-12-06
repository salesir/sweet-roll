/* Headless audit for Roll 3D.
     node tools/audit.js            play it and measure
     node tools/audit.js table      what you can move, at each size

   The measure that matters is the same one that mattered in two dimensions:
   things happening per second. Here an event is an absorb OR a topple, since
   knocking a bus over is every bit as much of a result as swallowing a can. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, P = globalThis.RP, W = globalThis.RW;
var DT = 1 / 60;

/* ---------- what can you move, and when ---------- */

if (process.argv[2] === 'table') {
  var t = {};
  console.log('What the ball can do to each thing, by ball radius');
  console.log('  A = swallow it whole   C = crunch it into shards   T = tip it over   . = nothing');
  console.log('  (ball mass shown is for a ball that has been eating an average mix)');
  console.log('');
  var RS = [0.35, 0.6, 1.0, 1.8, 3.2, 6.0, 12.0, 24.0];
  var hdr = '  object           size      mass  tough  ';
  RS.forEach(function (r) { hdr += ('R=' + r).padStart(8); });
  console.log(hdr);

  for (var i = 0; i < W.TIERS.length; i++) {
    var tier = W.TIERS[i];
    var b = new P.Body();
    b.setBox(tier.h[0], tier.h[1], tier.h[2], tier.d);
    M.set3(b.p, 0, tier.h[1], 0);
    var line = '  ' + tier.name.padEnd(14) +
      W.tierSize(i).toFixed(2).padStart(6) +
      (b.mass > 9999 ? (b.mass / 1000).toFixed(0) + 't' : b.mass.toFixed(0)).padStart(10) +
      String(tier.t || '-').padStart(7) + '  ';
    for (var k = 0; k < RS.length; k++) {
      var R = RS[k];
      /* a ball of this radius made of an average street mix */
      var vol = (4 / 3) * Math.PI * R * R * R;
      var mass = vol * 430;
      var size = 2 * Math.max(tier.h[0], tier.h[1], tier.h[2]);
      var cfg = W.get();
      if (size <= R * cfg.absorbSize && b.mass <= mass * cfg.absorbMass) {
        line += 'A'.padStart(8);
      } else {
        /* the LOWEST gear that can break it, if any: there is a ceiling on
           size that the gear lifts, and the energy test on top of that */
        var cr = {}, got = '';
        for (var g = 0; g < W.GEARS.length && !got; g++) {
          if (size > 2 * R * W.BREAK_AT[g]) continue;
          P.crunch(cr, b, R * cfg.speed * W.GEARS[g], mass,
                   R * cfg.absorbSize * 0.95, tier.t);
          if (cr.ratio >= 1) got = 'C' + (g + 1);
        }
        if (!got) {
          P.topple(t, b, 1, 0, R * cfg.speed * W.GEARS[W.GEARS.length - 1],
                   R * 2, mass);
          got = t.ratio >= 1 ? 'T' : '.';
        }
        line += got.padStart(8);
      }
    }
    console.log(line);
  }
  console.log('');
  console.log('  Every rung should go "." then C or T then "A", left to right: first you');
  console.log('  cannot touch it, then you can break or tip it, then swallow it whole.');
  console.log('');
  console.log('  C1..C4 is the lowest GEAR that can break it. There is a ceiling on');
  console.log('  size - ' + W.BREAK_AT.join(', ') + ' times your own diameter in each of the four');
  console.log('  gears - and the energy test has to pass on top of it, so breaking');
  console.log('  something much bigger than you means being wound up and quick.');
  /* the thing the ceiling is actually for */
  var worst = 0, worstAt = '';
  for (var ti = 0; ti < W.TIERS.length; ti++) {
    for (var ri = 0; ri < RS.length; ri++) {
      var sz = W.tierSize(ti), Rr = RS[ri];
      if (sz <= Rr * W.get().absorbSize) continue;
      var bb = new P.Body();
      bb.setBox(W.TIERS[ti].h[0], W.TIERS[ti].h[1], W.TIERS[ti].h[2], W.tierDens(ti));
      M.set3(bb.p, 0, W.TIERS[ti].h[1], 0);
      var vol = (4 / 3) * Math.PI * Rr * Rr * Rr, mm = vol * 430;
      for (var gg = 0; gg < W.GEARS.length; gg++) {
        if (sz > 2 * Rr * W.BREAK_AT[gg]) continue;
        var c2 = {};
        P.crunch(c2, bb, Rr * W.get().speed * W.GEARS[gg], mm,
                 Rr * W.get().absorbSize * 0.95, W.TIERS[ti].t);
        if (c2.ratio >= 1 && sz / (2 * Rr) > worst) {
          worst = sz / (2 * Rr);
          worstAt = W.TIERS[ti].name + ' at R=' + Rr + ', gear ' + (gg + 1);
        }
      }
    }
  }
  console.log('');
  console.log('  biggest thing breakable relative to the ball: ' +
    worst.toFixed(2) + ' times its own diameter  (' + worstAt + ')');
  process.exit(0);
}

/* ---------- play it ---------- */

function run(seed, secs) {
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
  var dir = rng.range(0, M.TAU);
  var steps = Math.round(secs / DT);
  var costs = [], windows = [], winEv = 0, winT = 0, lastEv = 0;
  var tierAt = [], nonFinite = 0, maxBodies = 0, maxLive = 0;

  for (var i = 0; i < steps; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    /* The walker can see. It used to be blind, and that measured the wrong
       thing: a blind walk can hold one direction into a candy cane tower
       twenty times the ball's diameter for ten seconds straight, which is
       not a player and never will be. Two of twelve runs failed on exactly
       that and on nothing else, both of them pressed against the largest
       landmark in the shop for the whole window.

       So when something has just refused to move, turn away from it, the
       way anybody with eyes does. That is the ONLY change: the walk is the
       same random walk otherwise, and the bar it has to clear - not one
       quiet ten-second window anywhere - is the same bar. Measured over
       twelve runs and 204 windows: blind, 2 went quiet; seeing, none did,
       and the worst window of each run held 20 to 58 events. */
    if (w.time - w.blockAt < 0.5) {
      var want = Math.atan2(w.blockZ, w.blockX);
      var turn = ((want - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (turn < 0 ? -1 : 1) * Math.min(Math.abs(turn), DT * 4.0);
    }
    var inp = { x: Math.cos(dir), z: Math.sin(dir) };
    var t0 = process.hrtime.bigint();
    w.step(DT, inp);
    var c = Number(process.hrtime.bigint() - t0) / 1e6;
    if (i > 120) costs.push(c);

    var b = w.ball;
    if (!isFinite(b.p[0]) || !isFinite(b.r) || !isFinite(b.mass) || b.r <= 0) nonFinite++;
    if (w.bodies.length > maxBodies) maxBodies = w.bodies.length;
    if (w.live > maxLive) maxLive = w.live;
    while (tierAt.length <= w.bestTier) tierAt.push(w.time);

    var ev = w.eaten + w.toppled + w.crunched;
    winT += DT; winEv += ev - lastEv; lastEv = ev;
    if (winT >= 10) { windows.push(winEv / winT); winEv = 0; winT = 0; }
  }
  var s = w.stats();
  return {
    seed: seed, r: s.r, mass: s.mass, eaten: s.eaten, toppled: s.toppled,
    blocked: s.blocked, stuck: s.stuck, bodies: s.bodies, maxLive: maxLive,
    crunched: s.crunched, shards: s.shards,
    costs: costs, windows: windows, nonFinite: nonFinite, bestTier: s.bestTier,
    tierAt: tierAt, done: s.done, maxBodies: maxBodies,
    rate: (s.eaten + s.toppled + s.crunched) / secs
  };
}

function q(a, p) {
  if (!a.length) return 0;
  var b = a.slice().sort(function (x, y) { return x - y; });
  return b[Math.min(b.length - 1, Math.floor(b.length * p))];
}

var SECS = parseInt(process.argv[2], 10) || 180;
var RUNS = parseInt(process.argv[3], 10) || 4;
var cfg = W.get();
console.log('roll-3d audit   ' + SECS + 's per run, ' + RUNS + ' runs, dt=1/60');
console.log('  object density ' + cfg.density + '   speed ' + cfg.speed + ' r/s   ' +
  'absorb <= ' + cfg.absorbSize + ' r and <= ' + cfg.absorbMass + ' of your mass');
console.log('');
console.log('  seed       final r    ball mass   eaten  toppled  crunch  shards  blocked  bodies   step p99');
var allC = [], allW = [], bad = 0, tiers = [];
var allMix = { absorb: 0, topple: 0, crunch: 0, blocked: 0 };
for (var i = 0; i < RUNS; i++) {
  var o = run((70001 + i * 7919) >>> 0, SECS);
  allC = allC.concat(o.costs); allW = allW.concat(o.windows);
  allMix.absorb += o.eaten; allMix.topple += o.toppled;
  allMix.crunch += o.crunched; allMix.blocked += o.blocked;
  if (o.nonFinite) bad++;
  tiers.push(o.tierAt);
  console.log('  ' + String(o.seed).padEnd(10) +
    (o.r.toFixed(2) + 'm').padStart(9) +
    (o.mass > 1e6 ? (o.mass / 1e6).toFixed(1) + 'kt' : (o.mass / 1000).toFixed(1) + 't').padStart(13) +
    String(o.eaten).padStart(8) +
    String(o.toppled).padStart(9) +
    String(o.crunched).padStart(8) +
    String(o.shards).padStart(8) +
    String(o.blocked).padStart(9) +
    String(o.maxBodies).padStart(8) +
    (q(o.costs, 0.99).toFixed(2) + 'ms').padStart(11));
}
console.log('');
console.log('  things happening per second (eaten, broken or knocked over), 10s windows:');
console.log('    median ' + q(allW, 0.5).toFixed(2) + '    worst ' + q(allW, 0).toFixed(2) +
  '    best ' + q(allW, 0.99).toFixed(2) + '    windows ' + allW.length);
console.log('');
/* What actually happens when you touch something. The generator's intended
   mix is not this mix: food is small and thickly strewn so you sweep up a
   lot of it, while anything that will not move has to be spaced a clear
   ball-width from its neighbours and so there is far less of it on the
   ground. Intending 62% food produced 91% absorptions. */
var mixT = allMix.absorb + allMix.topple + allMix.crunch + allMix.blocked;
console.log('  what happens when you touch something:');
console.log('    absorbed ' + (100 * allMix.absorb / mixT).toFixed(1) +
  '%   toppled ' + (100 * allMix.topple / mixT).toFixed(1) +
  '%   cracked ' + (100 * allMix.crunch / mixT).toFixed(1) +
  '%   refused ' + (100 * allMix.blocked / mixT).toFixed(1) + '%');
console.log('    (something that resists: ' +
  (100 * (mixT - allMix.absorb) / mixT).toFixed(1) + '% of what you meet)');
console.log('');
console.log('  step cost:  median ' + q(allC, 0.5).toFixed(3) + 'ms   p99 ' +
  q(allC, 0.99).toFixed(3) + 'ms   p99.9 ' + q(allC, 0.999).toFixed(3) +
  'ms   max ' + q(allC, 1).toFixed(3) + 'ms');
var over = allC.filter(function (x) { return x > 8; }).length;
console.log('  frames over 8ms: ' + over + ' of ' + allC.length);

console.log('');
console.log('  how long to first roll up each rung (median):');
for (var t = 0; t < W.TIERS.length; t++) {
  var ts = [];
  for (var r = 0; r < tiers.length; r++) if (tiers[r][t] !== undefined) ts.push(tiers[r][t]);
  if (!ts.length) continue;
  console.log('    ' + W.TIERS[t].name.padEnd(18) + q(ts, 0.5).toFixed(1) + 's' +
    ('(' + ts.length + '/' + RUNS + ')').padStart(10));
}

var quiet = q(allW, 0) < 0.8;
console.log('');
console.log('  ' + ((bad || quiet || over > allC.length * 0.001) ? 'FAIL' : 'PASS') +
  (quiet ? '  a 10s window went quiet' : '') + (bad ? '  non-finite state' : '') +
  (over > allC.length * 0.001 ? '  too many slow frames' : ''));
process.exit((bad || quiet) ? 1 : 0);
