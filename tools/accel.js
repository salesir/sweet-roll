/* How fast does the ball get up to speed on EMPTY ground?  node tools/accel.js */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var M = globalThis.RM, W = globalThis.RW;
var DT = 1 / 60;
var BARE = process.argv[2] === 'bare';
console.log(BARE ? '  no zones, no straw' : '  zones and straw as generated');

[0.35, 0.41, 0.6, 1.0, 2.0, 4.0].forEach(function (r) {
  var w = new W.World(12345);
  w.bodies.length = 0;                 // nothing to hit, nothing to eat
  w.want = 0;
  w.ball.r = r;
  w.ball.p[1] = r * 0.95;
  M.set3(w.ball.v, 0, 0, 0);
  w.ball.charge = 0;
  var hit = { t: 0, v: 0 }, marks = {};
  for (var i = 0; i < Math.round(30 / DT); i++) {
    w.bodies.length = 0;               // replenish keeps trying; keep it bare
    if (BARE) { w.zones.length = 0; }
    w.step(DT, { x: 1, z: 0 });
    var v = Math.sqrt(w.ball.v[0] * w.ball.v[0] + w.ball.v[2] * w.ball.v[2]) / w.ball.r;
    [1, 2, 3, 4, 5].forEach(function (m) {
      if (marks[m] === undefined && v >= m) marks[m] = w.time;
    });
    hit.v = v;
  }
  console.log('  r ' + String(r).padEnd(5) + ' top ' +
    (w.topSpeed() / w.ball.r).toFixed(2) + ' r/s   reached 1 r/s at ' +
    (marks[1] === undefined ? 'never' : marks[1].toFixed(1) + 's') +
    '   3 r/s at ' + (marks[3] === undefined ? 'never' : marks[3].toFixed(1) + 's') +
    '   5 r/s at ' + (marks[5] === undefined ? 'never' : marks[5].toFixed(1) + 's') +
    '   after 30s: ' + hit.v.toFixed(2) + ' r/s  charge ' + w.ball.charge.toFixed(2));
});
