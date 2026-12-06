/* Do the ground features work when you actually USE them?

   A random walker is the wrong instrument for these. A slide at a random
   yaw is takeable from about a third of the compass and there are two in
   sight, so a wanderer meets a usable one about once a minute - which tells
   you about the odds of stumbling into one and nothing whatever about
   whether a slide launches you when you take it. A player AIMS at the big
   candy slide.

   So this does not wait for one to turn up. It asks the world for a zone of
   each kind, puts it squarely in front of the ball, and drives through it
   flat out. What is being tested is the mechanic, not the dice.

     node tools/zones.js [trials]                                        */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;
var NAME = ['toxic spill', 'sticky pool', 'slide', 'tube'];
var AHEAD = 11;     // ball radii in front of it, so there is room to wind up

/* Grow the ball for a while so the sizes on offer are the mid-game ones,
   then hand back a world whose only zone of interest is dead ahead. */
function setup(seed, kind) {
  var w = new W.World(seed);
  var rng = new M.Rng((seed * 7 + 3) >>> 0), dir = 0;
  for (var i = 0; i < 900; i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
  }
  /* ask for one of this kind until the generator hands one over */
  var q = null, reach = w.viewR() * 2.6;
  for (i = 0; i < 900 && !q; i++) {
    var n = w.zones.length;
    if (w.zones.length > 3) w.zones.length = 0;   /* they were blocking each other */
    /* The normal spawn ring, not `anywhere`. `anywhere` drops it three ball
       radii out, where the ground is thickest and a tube - which needs the
       most room of the four - was refused every single time. The game never
       places one there, so neither should this. */
    if (w.placeZone(kind, reach, false) && w.zones.length > n) {
      q = w.zones[w.zones.length - 1];
      if (kind === 3 && q.bore <= w.ball.r * 1.05) { w.zones.pop(); q = null; }
    }
  }
  if (!q) return null;
  /* move it in front: axis along +X, mouth nearest the ball */
  q.gone = false;
  q.a = 0; q.ca = 1; q.sa = 0;
  q.x = w.ball.p[0] + w.ball.r * AHEAD + q.len;
  q.z = w.ball.p[2];
  /* Nothing else on the ground: every OTHER zone goes, so a syrup pool left
     over from the growth phase cannot be credited to the waste patch, and a
     corridor is cleared, so what is measured is the feature and not a
     chocolate block parked in front of it. */
  w.zones = [q];
  var z0 = w.ball.p[2], x0 = w.ball.p[0];
  var lane = Math.max(q.wid, q.reach) + w.ball.r * 2.5;
  var keep = 0;
  for (i = 0; i < w.bodies.length; i++) {
    var o = w.bodies[i];
    if (o.p[0] > x0 - o.rad && o.p[0] < q.x + q.len * 2 + o.rad &&
        Math.abs(o.p[2] - z0) < lane + o.rad) continue;
    w.bodies[keep++] = o;
  }
  w.bodies.length = keep;
  w.rebuildGrid();
  /* and start from rest, pointing at it. Left with the sideways velocity
     the growth phase ended on, the ball coasted 1.4 radii across while that
     decayed - which is most of the distance to the thing, so a third of the
     trials sailed past the edge of it and were scored as never reaching it. */
  M.set3(w.ball.v, 0, 0, 0);
  w.ball.charge = 0;
  w.ball.h = 0; w.ball.vy = 0;
  /* and keep the generator from refilling it under us */
  w.replenish = function () {};
  return { w: w, q: q, x0: w.ball.p[0], z0: w.ball.p[2] };
}

function trial(kind, seed) {
  var set = setup(seed, kind);
  if (!set) return null;
  var w = set.w, q = set.q, ball = w.ball;
  var R0 = ball.r;
  var minTop = 1, inIt = 0, maxH = 0, stick0 = w.sticking;
  var air = 0, airRun = 0, bestAir = 0, launched = 0, thru = 0;
  var past = 0, pastAt = 0;
  var endX = q.x + q.len * 1.3;

  for (var i = 0; i < 1400; i++) {
    w.step(DT, { x: 1, z: 0 });
    var s = w.stats();
    if (s.zoneTop < minTop) minTop = s.zoneTop;
    if (s.onRamp >= 0 || s.inTube >= 0) inIt++;
    if (s.onRamp < 0 && s.inTube < 0 && s.height / ball.r > maxH) {
      maxH = s.height / ball.r;      /* in flight, not riding */
    }
    /* airborne means off the ground, not riding something */
    if (s.height > 0.001 && s.onRamp < 0 && s.inTube < 0) {
      airRun += DT; if (airRun > bestAir) bestAir = airRun;
    } else airRun = 0;
    if (bestAir > 0.08) launched = 1;
    /* Past the far end - but DO NOT stop here. The launch happens on the
       frame the ball runs off the lip, which is one frame after it passes
       this line, so breaking here measured every slide as a 0.08s hop: the
       trace showed the ball leaving at 9.7 radii a second and climbing,
       two frames after the test had stopped watching. */
    if (ball.p[0] > endX) {
      if (!past) { past = 1; thru = inIt > 0 ? 1 : 0; }
      if (ball.h <= 0.001 && i > pastAt + 6) break;
      if (past === 1) { past = 2; pastAt = i; }
    }
    if (q.gone) break;
  }
  return {
    dx: (ball.p[0] - set.x0) / ball.r, dz: (ball.p[2] - set.z0) / ball.r,
    need: (endX - set.x0) / ball.r, frames: i,
    reached: (inIt > 0 || minTop < 0.995 || q.gone) ? 1 : 0,
    eaten: q.gone ? 1 : 0,
    minTop: minTop, maxH: maxH, air: bestAir,
    launched: launched, thru: thru,
    stick: (w.sticking - stick0) / ((4 / 3) * Math.PI * R0 * R0 * R0)
  };
}

function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
function med(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); return b[b.length >> 1]; }

var N = parseInt(process.argv[2], 10) || 40;
console.log('roll-3d ground features   ' + N + ' trials each, driven straight through');
console.log('');
var fail = [];
for (var k = 0; k < 4; k++) {
  var got = [];
  for (var t = 0; t < N; t++) {
    var o = trial(k, (4100 + t * 977) >>> 0);
    if (o) got.push(o);
  }
  if (!got.length) { fail.push('could not place a ' + NAME[k] + ' at all'); continue; }
  var reached = got.filter(function (o) { return o.reached; }).length;
  var ate = got.filter(function (o) { return o.eaten; }).length;
  var line = '  ' + NAME[k].padEnd(16) +
    'met ' + (reached + '/' + got.length).padStart(7) +
    '   swallowed ' + String(ate).padStart(3);
  if (k === 2) {
    /* the ones that were features rather than a mouthful */
    var rode = got.filter(function (o) { return !o.eaten; });
    var fly = rode.filter(function (o) { return o.launched; });
    line += '   launched ' + (fly.length + '/' + rode.length).padStart(7) +
      '   peak ' + med(fly.map(function (o) { return o.maxH; })).toFixed(2) + 'r' +
      '   airtime ' + med(fly.map(function (o) { return o.air; })).toFixed(2) + 's';
    if (fly.length < rode.length * 0.75) fail.push('a slide you drive at does not launch you');
    if (med(fly.map(function (o) { return o.maxH; })) < 0.45) fail.push('the launch is too low to notice');
  } else if (k === 3) {
    var rode3 = got.filter(function (o) { return !o.eaten; });
    var th = rode3.filter(function (o) { return o.thru; }).length;
    line += '   out the far end ' + (th + '/' + rode3.length).padStart(7);
    if (th < rode3.length * 0.7) fail.push('you cannot get through a tube');
  } else {
    var wade = got.filter(function (o) { return !o.eaten; });
    var slowed = mean(wade.map(function (o) { return o.minTop; }));
    var took = mean(wade.map(function (o) { return o.stick; }));
    line += '   slowed to ' + (100 * slowed).toFixed(0) + '%' +
      '   stuck to you +' + (100 * took).toFixed(1) + '% vol';
    if (slowed > 0.70) fail.push(NAME[k] + ' barely slows you');
    if (k === 1 && took < 0.005) fail.push('syrup gives you nothing');
    if (k === 0 && took > 0) fail.push('waste feeds you');
  }
  if (reached < got.length * 0.9) {
    var miss = got.filter(function (o) { return !o.reached; });
    console.log('      ' + miss.length + ' never engaged: travelled ' +
      med(miss.map(function (o) { return o.dx; })).toFixed(1) + ' of the ' +
      med(miss.map(function (o) { return o.need; })).toFixed(1) +
      ' radii needed, drifting ' +
      med(miss.map(function (o) { return Math.abs(o.dz); })).toFixed(1) +
      ' across, in ' + med(miss.map(function (o) { return o.frames; })) + ' frames');
    fail.push('cannot reliably reach ' + NAME[k]);
  }
  if (ate > got.length * 0.35) fail.push('most ' + NAME[k] + ' is swallowed before you can use it');
  console.log(line);
}

console.log('');
console.log('  ' + (fail.length ? 'FAIL  ' + fail.join('; ') : 'PASS'));
process.exit(fail.length ? 1 : 0);
