/* Every near-silent 10s window, and what the ball was doing.  node tools/dead.js [runs] */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, P = globalThis.RP, W = globalThis.RW;
var DT = 1 / 60, SECS = 180, WIN = Math.round(10 / DT);
var hit = { n: [0, 0, 0], point: [0, 0, 0], depth: 0 };
var RUNS = +(process.argv[2] || 12);
var EYES = process.argv[3] !== 'blind';
var TURN = +(process.argv[4] || 4.0);

var bad = [], tot = 0, allMin = [];
for (var r = 0; r < RUNS; r++) {
  var seed = (70001 + r * 7919) >>> 0;
  var w = new W.World(seed);
  var rng = new M.Rng((seed ^ 0x9e3779b9) >>> 0);
  var dir = rng.range(0, M.TAU), log = [];
  var scrape = 0, away = 0;
  for (var i = 0; i < Math.round(SECS / DT); i++) {
    dir += rng.range(-1, 1) * DT * 2.6;
    /* EYES, optionally. A blind walker can hold a direction into a candy
       cane tower twenty times its diameter for ten seconds, which no player
       who can see the tower would ever do. With eyes on, having scraped the
       same wall for half a second it turns away from it, and nothing else
       about the walk changes. */
    if (EYES && w.time - w.blockAt < 0.5) {       // exactly tools/audit.js
      var want = Math.atan2(w.blockZ, w.blockX);
      var turn = ((want - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      dir += (turn < 0 ? -1 : 1) * Math.min(Math.abs(turn), DT * TURN);
    }
    w.step(DT, { x: Math.cos(dir), z: Math.sin(dir) });
    var b = w.ball, big = '-', bs = 0;
    for (var j = 0; j < w.bodies.length; j++) {
      var o = w.bodies[j];
      var dx = o.p[0] - b.p[0], dz = o.p[2] - b.p[2];
      var far = b.r + o.rad + Math.max(o.h[0], o.h[1], o.h[2]);
      if (dx * dx + dz * dz > far * far) continue;
      if (!P.ballBox(o, b.p, b.r, hit)) continue;
      var sz = 2 * Math.max(o.h[0], o.h[1], o.h[2]) / (2 * b.r);
      if (sz > bs) {
        bs = sz; big = W.tierName(o.tier);
        away = Math.atan2(b.p[2] - o.p[2], b.p[0] - o.p[0]);   // out from its middle
      }
    }
    if (bs > 2) scrape++; else scrape = 0;
    log.push({ ev: w.eaten + w.toppled + w.crunched, x: b.p[0], z: b.p[2], r: b.r,
      sp: Math.sqrt(b.v[0] * b.v[0] + b.v[2] * b.v[2]) / b.r, big: big, bs: bs });
  }
  var mn = 1e9;
  for (i = 0; i + WIN < log.length; i += WIN) {
    tot++;
    var n = log[i + WIN].ev - log[i].ev;
    if (n < mn) mn = n;
    if (n / 10 > 0.2) continue;
    var sp = 0, names = {};
    for (var k = i; k < i + WIN; k++) {
      sp += log[k].sp;
      if (log[k].bs > 0) names[log[k].big + ' ' + log[k].bs.toFixed(1) + 'x'] =
        (names[log[k].big + ' ' + log[k].bs.toFixed(1) + 'x'] || 0) + 1;
    }
    var top = Object.keys(names).sort(function (a, c) { return names[c] - names[a]; })[0];
    bad.push({ seed: seed, at: (i * DT).toFixed(0), n: n, r: log[i].r,
      sp: sp / WIN,
      travel: Math.sqrt(Math.pow(log[i + WIN].x - log[i].x, 2) +
        Math.pow(log[i + WIN].z - log[i].z, 2)) / log[i].r,
      on: top ? top + ' x' + names[top] : 'nothing' });
  }
  allMin.push(mn);
}
console.log('driver: ' + (EYES ? 'turns away from a wall it has scraped' : 'blind random walk'));
console.log('turn rate ' + TURN + ' rad/s');
console.log('windows at or under 0.2 events a second: ' + bad.length + ' of ' + tot +
  '  (' + (100 * bad.length / tot).toFixed(1) + '%)   over ' + RUNS + ' runs');
console.log('worst window of each run: ' + allMin.join(' '));
console.log('');
bad.forEach(function (d) {
  console.log('  seed ' + d.seed + ' at ' + String(d.at).padStart(3) + 's  ' + d.n +
    ' events  r ' + d.r.toFixed(2) + 'm  speed ' + d.sp.toFixed(2) +
    ' r/s  travel ' + d.travel.toFixed(0) + ' radii  mostly ' + d.on);
});
