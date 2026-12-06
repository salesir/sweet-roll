/* Momentum, and what a bad smash costs.
     node tools/smash.js

   Two things to pin down with numbers:

     the wind-up   how long to earn it, how fast it goes, and what it buys -
                   it has to buy something or it is just a speed slider
     the smash     ramming something immovable flat out is supposed to put
                   you back "at least two stages". A stage is a rung of the
                   ladder you can actually SWALLOW, and those are much
                   further apart than the twenty rungs suggest, so this
                   measures the real drop rather than assuming. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, P = globalThis.RP, W = globalThis.RW;
var DT = 1 / 60;
var MIX = 430;

function bare(seed) {
  var w = new W.World(seed || 1);
  w.bodies.length = 0;
  w.replenish = function () {};
  return w;
}
function setBall(w, R) {
  var b = w.ball;
  b.r = R; b.vol = (4 / 3) * Math.PI * R * R * R; b.mass = b.vol * MIX;
  b.charge = 0;
  M.set3(b.p, 0, R * 0.95, 0); M.set3(b.v, 0, 0, 0);
  b.stuck.length = 0;
  /* a plausible coat of sweets, so there is something to knock off */
  for (var i = 0; i < 90; i++) {
    b.stuck.push({ dx: 0, dy: 1, dz: 0, hx: R * 0.1, hy: R * 0.1, hz: R * 0.1,
      qx: 0, qy: 0, qz: 0, qw: 1, tier: 4 + (i % 8), pop: 1, order: i });
  }
  return b;
}

/* ---------- the wind-up ---------- */

console.log('THE WIND-UP');
console.log('');
var w = bare(7), b = setBall(w, 1.0);
var inp = { x: 1, z: 0 }, marks = [];
for (var i = 0; i <= 60 * 8; i++) {
  if (i % 60 === 0) marks.push([i / 60, b.charge, Math.hypot(b.v[0], b.v[2])]);
  w.step(DT, inp);
}
console.log('  rolling dead straight:');
console.log('    second   charge   speed');
marks.slice(0, 7).forEach(function (m) {
  console.log('      ' + m[0].toFixed(0) + '      ' + m[1].toFixed(2) +
    '    ' + m[2].toFixed(2) + ' m/s');
});
var fullSpeed = Math.hypot(b.v[0], b.v[2]);
var baseSpeed = w.baseTop();
console.log('    top speed wound up: ' + fullSpeed.toFixed(2) + ' m/s vs ' +
  baseSpeed.toFixed(2) + ' flat  (x' + (fullSpeed / baseSpeed).toFixed(2) + ')');

/* What a turn costs. A straight reversal is the wrong question - the ball
   swings round in a third of a second and starts winding up the other way -
   so the number that matters in play is how much you can hold while
   cornering continuously. */
console.log('');
console.log('  what cornering costs (steady turn, held until it levels off):');
console.log('    turn rate      charge held   speed');
[0, 30, 60, 90, 150, 240].forEach(function (degPerSec) {
  var wt = bare(7), bt = setBall(wt, 1.0);
  var ang = 0;
  for (var n = 0; n < 60 * 12; n++) {
    ang += degPerSec * Math.PI / 180 * DT;
    wt.step(DT, { x: Math.cos(ang), z: Math.sin(ang) });
  }
  console.log('    ' + (degPerSec + '°/s').padEnd(14) +
    bt.charge.toFixed(2).padStart(9) + '   ' +
    Math.hypot(bt.v[0], bt.v[2]).toFixed(2) + ' m/s');
});

/* what it buys: the gates both run on the square of closing speed */
console.log('');
console.log('  what it buys (R=1.0 ball, what it can crack):');
var cr = {};
[0, 1].forEach(function (ch) {
  var w2 = bare(7), b2 = setBall(w2, 1.0);
  b2.charge = ch;
  var sp = w2.topSpeed();
  var got = [];
  for (var t = 0; t < W.TIERS.length; t++) {
    var probe = new P.Body();
    var tt = W.TIERS[t];
    probe.setBox(tt.h[0], tt.h[1], tt.h[2], tt.d);
    M.set3(probe.p, 0, tt.h[1], 0);
    P.crunch(cr, probe, sp, b2.mass, w2.pieceTarget(), tt.t);
    if (cr.ratio >= 1) got.push(tt.name);
  }
  console.log('    charge ' + ch.toFixed(0) + '  (' + sp.toFixed(2) + ' m/s): ' +
    (got.length ? got.join(', ') : 'nothing'));
});

/* ---------- the stages ---------- */

var probeW = bare(2);
function eatAt(R) { setBall(probeW, R); return probeW.bands().eat; }
var stages = [], seen = {};
for (var R = 0.3; R < 40; R *= 1.01) {
  var e = eatAt(R);
  if (!seen[e]) { seen[e] = true; stages.push({ tier: e, R: R }); }
}
function stageOf(R) {
  var k = 0;
  for (var j = 0; j < stages.length; j++) if (R >= stages[j].R) k = j;
  return k;
}

console.log('');
console.log('THE SMASH: flat out, fully wound up, into whatever will not move');
console.log('');
console.log('  There are only ' + stages.length + ' rungs you can actually swallow, not ' +
  W.TIERS.length + ':');
console.log('  ' + stages.map(function (s) { return W.TIERS[s.tier].name; }).join(' / '));
console.log('');
console.log('  from stage        rammed             lost  bits    -> R   landed on          drop  recovers');

/* The thing to ram is whatever genuinely REFUSES you: not absorbable, not
   crackable and not tippable, even wound up to the limit. Assuming the
   jawbreaker would do it was wrong - at full charge a jawbreaker shatters,
   and the ball ate the shards and came out of the "smash" bigger. */
/* Build the probe the way the WORLD builds a body, not from the raw tier
   numbers: with its scale and with the density the fill factor gives it.
   Built the old way it was a different object from the thing in the shop,
   and canAbsorb disagreed with the game about it - which is how this tool
   came to ram a sponge cake that the ball then ate, and report the gain as
   a loss of -6113% of its mass. */
function probe(t) {
  var tt = W.TIERS[t], k = W.tierScale(t);
  var pr = new P.Body();
  pr.setBox(tt.h[0] * k, tt.h[1] * k, tt.h[2] * k, W.tierDens(t));
  M.set3(pr.p, 0, tt.h[1] * k, 0);
  M.qAxisAngle(pr.q, 0, 1, 0, 0);
  pr.tier = t;
  return pr;
}

function refuser(w2, R) {
  var ball = w2.ball, sp = w2.topSpeed(), t1 = {}, c1 = {};
  for (var t = 0; t < W.TIERS.length; t++) {
    var tt = W.TIERS[t];
    var pr = probe(t);
    if (w2.canAbsorb(pr)) continue;
    /* and the game's size ceiling, which is the whole point of the gears:
       without it this asked only whether the ENERGY was there. */
    var bsz = 2 * Math.max(pr.h[0], pr.h[1], pr.h[2]);
    if (bsz <= w2.breakSize()) {
      P.crunch(c1, pr, sp, ball.mass, w2.pieceTarget(), tt.t);
      if (c1.ratio >= 1) continue;
    }
    P.topple(t1, pr, 1, 0, sp, R * 2, ball.mass);
    if (t1.ratio >= 1) continue;
    return t;
  }
  return -1;
}

var fails = 0;
for (var si = 1; si < stages.length; si++) {
  var R0 = stages[si].R * 1.02;
  var ws = bare(500 + si);
  var bb = setBall(ws, R0);
  bb.charge = 1;
  var vn = ws.topSpeed();
  M.set3(bb.v, vn, 0, 0);

  var which = refuser(ws, R0);
  if (which < 0) { console.log('  ' + W.TIERS[stages[si].tier].name.padEnd(18) +
    '   nothing in the shop can refuse a ball this big'); continue; }

  var t = W.TIERS[which];
  var hard = ws.take();
  hard.setBox(t.h[0], t.h[1], t.h[2], t.d);
  M.set3(hard.p, R0 + t.h[0] + 0.01, t.h[1], 0);
  M.qAxisAngle(hard.q, 0, 1, 0, 0);
  hard.tier = which; hard.rad = Math.sqrt(t.h[0]*t.h[0] + t.h[2]*t.h[2]);
  hard.x0 = hard.p[0]; hard.z0 = 0; hard.live = false; hard.asleep = true;
  hard.bump = 0; hard.fallen = false; hard.mine = false; hard.cool = 0;
  ws.bodies.push(hard);

  var vol0 = bb.vol, st0 = stageOf(R0);
  var bits = 0;
  ws.onEvent = function (type, d) { if (type === 'shed') bits = d.bits; };
  for (i = 0; i < 12; i++) ws.step(DT, { x: 1, z: 0 });
  /* let the debris land, then check every bit of it can be picked up */
  for (i = 0; i < 60 * 13; i++) ws.step(DT, { x: 0, z: 0 });
  var bitsLeft = ws.bodies.filter(function (x) { return x.mine; });
  var gettable = bitsLeft.filter(function (x) { return ws.canAbsorb(x); }).length;

  var st1 = stageOf(bb.r);
  var drop = st0 - st1;
  console.log('  ' + W.TIERS[stages[si].tier].name.padEnd(18) +
    t.name.padEnd(17) +
    ((100 * (1 - bb.vol / vol0)).toFixed(0) + '%').padStart(7) +
    String(bits).padStart(6) +
    bb.r.toFixed(2).padStart(8) + '  ' +
    W.TIERS[stages[st1].tier].name.padEnd(19) +
    String(drop).padStart(4) +
    (gettable + '/' + bitsLeft.length).padStart(8) +
    (drop >= 2 ? '' : '   <- under 2'));
  if (drop < 2) fails++;
  if (bitsLeft.length && gettable < bitsLeft.length) {
    fails++;
    console.log('      ^ ' + (bitsLeft.length - gettable) + ' pieces cannot be picked back up');
  }
}

/* ---------- the one that was asked about ---------- */

/* "A full-speed smash onto a jawbreaker should put you back at least two
   stages." Those are the two dense sweets - the ones that are small for
   their weight - so this rams each of them at every size where it still
   refuses to move, which is the case the question is really about. */
console.log('');
console.log('  the dense pair, at every size where they still refuse:');
console.log('    sweet         ball R   closing   refused by   lost   -> stage drop');
var dense = [8, 10];
dense.forEach(function (which) {
  var t = W.TIERS[which];
  for (var R = 0.3; R < 6; R *= 1.17) {
    var ws = bare(900 + Math.round(R * 100));
    var bb = setBall(ws, R);
    bb.charge = 1;
    var sp = ws.topSpeed();
    var pr = probe(which);
    if (ws.canAbsorb(pr)) continue;
    var c1 = { ratio: 0 }, t1 = { ratio: 0 };
    var pbsz = 2 * Math.max(pr.h[0], pr.h[1], pr.h[2]);
    if (pbsz <= ws.breakSize()) {
      P.crunch(c1, pr, sp, bb.mass, ws.pieceTarget(), t.t);
    }
    P.topple(t1, pr, 1, 0, sp, R * 2, bb.mass);
    if (c1.ratio >= 1 || t1.ratio >= 1) continue;
    var near = Math.max(c1.ratio || 0, t1.ratio || 0);

    M.set3(bb.v, sp, 0, 0);
    var hk = W.tierScale(which);
    var hard = ws.take();
    hard.setBox(t.h[0] * hk, t.h[1] * hk, t.h[2] * hk, W.tierDens(which));
    M.set3(hard.p, R + t.h[0] * hk + 0.01, t.h[1] * hk, 0);
    M.qAxisAngle(hard.q, 0, 1, 0, 0);
    hard.tier = which;
    hard.rad = Math.sqrt(t.h[0] * t.h[0] + t.h[2] * t.h[2]) * hk;
    hard.x0 = hard.p[0]; hard.z0 = 0; hard.live = false; hard.asleep = true;
    hard.bump = 0; hard.fallen = false; hard.mine = false; hard.cool = 0;
    ws.bodies.push(hard);

    var vol0 = bb.vol, st0 = stageOf(R);
    for (var n = 0; n < 12; n++) ws.step(DT, { x: 1, z: 0 });
    var drop = st0 - stageOf(bb.r);
    console.log('    ' + t.name.padEnd(13) +
      R.toFixed(2).padStart(6) +
      (sp.toFixed(1) + ' m/s').padStart(10) +
      near.toFixed(2).padStart(13) +
      ((100 * (1 - bb.vol / vol0)).toFixed(0) + '%').padStart(7) +
      String(drop).padStart(14) + (drop >= 2 ? '' : '   <- under 2'));
  }
});

/* ---------- can you get it back? ---------- */

console.log('');
console.log('RECOVERY: are the pieces eatable again, and is nothing lost?');
console.log('');
var wr = bare(99), br = setBall(wr, 1.45);
br.charge = 1;
var vn2 = wr.topSpeed();
M.set3(br.v, vn2, 0, 0);
var JAW = refuser(wr, 1.45);
var tj = W.TIERS[JAW];
console.log('  (ramming a ' + tj.name + ' at ' + vn2.toFixed(1) + ' m/s)');
var hard2 = wr.take();
hard2.setBox(tj.h[0], tj.h[1], tj.h[2], tj.d);
M.set3(hard2.p, 1.45 + tj.h[0] + 0.01, tj.h[1], 0);
M.qAxisAngle(hard2.q, 0, 1, 0, 0);
hard2.tier = JAW; hard2.rad = Math.sqrt(tj.h[0]*tj.h[0]+tj.h[2]*tj.h[2]);
hard2.bump = 0; hard2.live = false; hard2.asleep = true; hard2.fallen = false; hard2.x0 = hard2.p[0]; hard2.z0 = 0;
wr.bodies.push(hard2);
var volBefore = br.vol;
for (i = 0; i < 12; i++) wr.step(DT, { x: 1, z: 0 });
var mine = wr.bodies.filter(function (x) { return x.mine; });
var shedVol = mine.reduce(function (a, x) { return a + 8 * x.h[0] * x.h[1] * x.h[2]; }, 0);
console.log('  volume off the ball   ' + (volBefore - br.vol).toFixed(3) + ' m3');
console.log('  volume now on floor   ' + shedVol.toFixed(3) + ' m3   (' +
  mine.length + ' pieces)');
console.log('  conserved             ' +
  (Math.abs(shedVol - (volBefore - br.vol)) < 1e-6 ? 'yes' : 'NO'));

var eatableAt = -1, settledAt = -1;
for (i = 0; i < 60 * 14; i++) {
  wr.step(DT, { x: 0, z: 0 });
  var t2 = (i + 1) * DT;
  var live = 0, ok = 0;
  for (var m = 0; m < mine.length; m++) {
    if (mine[m].live) live++;
    if (mine[m].cool <= 0 && wr.canAbsorb(mine[m])) ok++;
  }
  if (settledAt < 0 && live === 0) settledAt = t2;
  if (eatableAt < 0 && ok === mine.length) eatableAt = t2;
}
console.log('  all settled after     ' + (settledAt < 0 ? 'never' : settledAt.toFixed(1) + 's'));
console.log('  all eatable again     ' + (eatableAt < 0 ? 'NEVER' : eatableAt.toFixed(1) + 's') +
  '   (cooldown is ' + 5 + 's)');
if (eatableAt < 0) fails++;
if (Math.abs(shedVol - (volBefore - br.vol)) > 1e-6) fails++;

console.log('');
console.log('  ' + (fails ? 'NOTE: ' + fails + ' check(s) under target' : 'PASS'));
