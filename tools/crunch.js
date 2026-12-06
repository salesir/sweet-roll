/* Does breaking something leave you anything to eat?
     node tools/crunch.js

   A crunch that scatters shards you still cannot swallow is a dead move with
   a sound effect, so the thing to measure is not whether the gate fires. It
   is what is lying on the floor six seconds later.

   Two halves:
     the gate      is it monotonic in the three things it claims to depend
                   on - ball size, object size, toughness?
     the shards    at the smallest ball that can break each sweet, do the
                   pieces settle, and can that same ball then eat them? */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, P = globalThis.RP, W = globalThis.RW;
var DT = 1 / 60;
var MIX = 430;          // density of a ball fed an average mix of the shop

function ballOf(w, R) {
  var b = w.ball;
  b.r = R;
  b.vol = (4 / 3) * Math.PI * R * R * R;
  b.mass = b.vol * MIX;
  M.set3(b.p, 0, R * 0.95, 0);
  M.set3(b.v, 0, 0, 0);
  return b;
}

function probe(tier) {
  var t = W.TIERS[tier];
  var b = new P.Body();
  b.setBox(t.h[0], t.h[1], t.h[2], t.d);
  M.set3(b.p, 0, t.h[1], 0);
  M.qAxisAngle(b.q, 0, 1, 0, 0);
  return b;
}

var cr = {};
function ratioAt(tier, R) {
  var mass = (4 / 3) * Math.PI * R * R * R * MIX;
  P.crunch(cr, probe(tier), R * W.get().speed, mass, R * W.get().absorbSize * 0.95,
    W.TIERS[tier].t);
  return cr.ratio;
}

/* The smallest ball that can break it.

   This cannot be bisected. Crunching only applies in a WINDOW of ball sizes:
   too small and there is not the energy, too big and the thing goes down
   whole so there is nothing to cut and the gate reports nothing at all. A
   bisection from a huge upper bound lands in that second case and concludes
   the sweet can never be broken, which is how this tool first reported
   "never" for all nineteen brittle rungs. So: scan upwards. */
function threshold(tier) {
  for (var R = 0.1; R < 60; R *= 1.02) {
    if (ratioAt(tier, R) >= 1) return R;
  }
  return null;
}

/* ---------- is the gate monotonic? ---------- */

console.log('THE GATE: does it depend on what it says it depends on?');
console.log('');
var fail = 0;

console.log('  Bigger ball, same sweet (candy glass) - must only get easier:');
var prev = -1, mono = true;
[0.4, 0.5, 0.6, 0.8, 1.0, 1.3].forEach(function (R) {
  var r = ratioAt(14, R);
  if (r < prev - 1e-9) mono = false;
  prev = r;
  console.log('    R=' + R.toFixed(1) + '   ratio ' + r.toFixed(2));
});
if (!mono) { fail++; console.log('    NOT MONOTONIC'); }

console.log('');
console.log('  Same stuff and ball, bigger slab - must only get harder:');
prev = 1e18; mono = true;
[0.4, 0.8, 1.2, 1.8, 2.6].forEach(function (half) {
  var b = new P.Body();
  b.setBox(half, half * 0.5, half * 0.5, 1600);
  M.set3(b.p, 0, half * 0.5, 0);
  var R = 2.0, mass = (4 / 3) * Math.PI * 8 * MIX;
  P.crunch(cr, b, R * 5, mass, R * 0.95 * 0.95, 2100);
  console.log('    ' + (2 * half).toFixed(1) + 'm across   cuts ' + cr.nx + 'x' + cr.ny +
    'x' + cr.nz + '   area ' + cr.area.toFixed(2) + 'm2   ratio ' + cr.ratio.toFixed(1));
  /* only compare slabs that actually need cutting: a slab small enough to
     swallow whole reports no ratio at all, which is not "easier" */
  if (cr.area > 0) {
    if (cr.ratio > prev + 1e-9) mono = false;
    prev = cr.ratio;
  }
});
if (!mono) { fail++; console.log('    NOT MONOTONIC'); }

console.log('');
console.log('  Same sweet, tougher stuff (R=1.0, candy glass shape):');
prev = 1e18; mono = true;
[240, 520, 1200, 2100, 2600].forEach(function (tough) {
  var b = probe(14);
  var R = 1.0, mass = (4 / 3) * Math.PI * MIX;
  P.crunch(cr, b, R * 5, mass, R * 0.95 * 0.95, tough);
  console.log('    toughness ' + String(tough).padStart(4) + ' J/m2   ratio ' +
    cr.ratio.toFixed(2));
  if (cr.ratio > prev + 1e-9) mono = false;
  prev = cr.ratio;
});
if (!mono) { fail++; console.log('    NOT MONOTONIC'); }

/* ---------- do the shards settle, and can you eat them? ---------- */

console.log('');
console.log('THE SHARDS: at the smallest ball that can break each sweet,');
console.log('what is on the floor six seconds later?');
console.log('');
console.log('  sweet              breaks at   shards   settled    edible   again   worst shard   at rest');

for (var tier = 0; tier < W.TIERS.length; tier++) {
  var t = W.TIERS[tier];
  if (!t.t) continue;
  var R = threshold(tier);
  if (R === null) {
    /* nothing wrong: it is edible before it is ever worth breaking */
    console.log('  ' + t.name.padEnd(18) + '  eaten whole before it needs breaking');
    continue;
  }

  var w = new W.World(90001 + tier);
  w.bodies.length = 0;
  w.replenish = function () {};
  var ball = ballOf(w, R);

  var parent = probe(tier);
  var gap = R + t.h[0] + 0.02;
  M.set3(parent.p, gap, t.h[1], 0);
  parent.tier = tier;
  parent.rad = Math.sqrt(t.h[0] * t.h[0] + t.h[2] * t.h[2]);
  parent.x0 = parent.p[0]; parent.z0 = 0;

  var vn = R * W.get().speed;
  M.set3(ball.v, vn, 0, 0);
  P.crunch(cr, parent, vn, ball.mass, w.pieceTarget(), t.t);
  var made = w.shatter(parent, 1, 0, cr, vn);

  /* let them fall and settle, without letting the ball eat them: this is
     about what the break leaves behind, not about the pick-up */
  /* 12s was not long enough for the top of the ladder, and that was the
     WINDOW being short rather than the physics being wrong: the biggest
     shard of a chocolate block is a 7x9x7m slab thrown at about 36 m/s,
     and it tumbles for some fourteen seconds before it stops. It does
     stop. How long it takes is now reported rather than hidden behind a
     pass, so a shard that really never settles still shows up. */
  var SETTLE = 24;
  var restAt = 0;
  for (var i = 0; i < SETTLE / DT; i++) {
    var anyLive = false;
    for (var k = 0; k < w.bodies.length; k++) {
      if (w.bodies[k].live) {
        P.stepBody(w.bodies[k], DT);
        if (w.bodies[k].asleep) w.bodies[k].live = false;
        else anyLive = true;
      }
    }
    if (anyLive) restAt = (i + 1) * DT;
  }

  var settled = 0, edible = 0, worst = 0, sunk = 0, breakable = 0, c2 = {};
  for (k = 0; k < w.bodies.length; k++) {
    var sh = w.bodies[k];
    if (!sh.live) settled++;
    if (w.canAbsorb(sh)) edible++;
    /* can this same ball break the shard again? a chunk too big to eat is
       not a dead end so long as the chain can carry on */
    P.crunch(c2, sh, vn, ball.mass, w.pieceTarget(), t.t);
    if (c2.ratio >= 1) breakable++;
    var size = 2 * Math.max(sh.h[0], sh.h[1], sh.h[2]) / R;
    if (size > worst) worst = size;
    if (sh.p[1] < -0.05) sunk++;
  }

  console.log('  ' + t.name.padEnd(18) +
    (R.toFixed(2) + 'm').padStart(9) +
    String(made).padStart(9) +
    (settled + '/' + made).padStart(10) +
    (edible + '/' + made).padStart(10) +
    (breakable + '/' + made).padStart(8) +
    ('  ' + worst.toFixed(2) + ' r').padStart(14) +
    (restAt.toFixed(1) + 's').padStart(10) +
    (sunk ? '   ' + sunk + ' SANK' : ''));

  if (settled < made) { fail++; console.log('    ^ did not all settle'); }
  if (sunk) fail++;
  /* A break has to leave something to DO, or it is a dead move with a sound
     effect: either shards you can swallow, or shards you can break again. */
  if (edible === 0 && breakable === 0) {
    fail++;
    console.log('    ^ dead end: nothing edible and nothing breakable');
  }
}

console.log('');
console.log('  "worst shard" is the biggest piece as a share of the ball radius;');
console.log('  under ' + W.get().absorbSize + ' r it goes straight down, over that it has to be');
console.log('  broken again or grown into.');
console.log('');
console.log('  ' + (fail ? 'FAIL on ' + fail + ' check(s)' : 'PASS'));
process.exit(fail ? 1 : 0);
