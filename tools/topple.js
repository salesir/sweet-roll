/* Is the topple rule sound, and does the response honour it?

   Two separate questions, and they need separate tests.

   THE GATE is topple(): an energy comparison that decides whether the ball's
   momentum, delivered at the height it touches, can lift the box's centre of
   mass over its bottom edge. What matters is that it depends on the right
   things in the right direction - heavier, denser, taller, wider all make it
   harder; a bigger ball makes it easier - and that the speeds it asks for are
   speeds a player will actually be travelling at.

   THE RESPONSE is applyTopple(): once the gate says yes, the box has to
   visibly go over and then come to rest. */
require(process.cwd() + '/js/vmath.js');
require(process.cwd() + '/js/phys.js');
var M = globalThis.RM, P = globalThis.RP;
var DT = 1 / 120;
var up = M.v3(), REF = M.v3(0, 1, 0), t = {};
var fails = 0;

function mk(hx, hy, hz, d) {
  var b = new P.Body();
  b.setBox(hx, hy, hz, d);
  M.set3(b.p, 0, hy, 0); M.set3(b.lastP, 0, hy, 0);
  return b;
}
function ballMass(R, density) { return density * (4 / 3) * Math.PI * R * R * R; }

/* the slowest the ball can be going and still put this box over */
function minSpeed(box, R, bdens) {
  var m = ballMass(R, bdens);
  var lo = 0, hi = 2000;
  for (var i = 0; i < 50; i++) {
    var mid = (lo + hi) / 2;
    P.topple(t, box, 1, 0, mid, R, m);
    if (t.ratio >= 1) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

var OBJ = [
  ['cardboard box', 0.30, 0.30, 0.30, 90],
  ['wooden crate ', 0.35, 0.35, 0.35, 500],
  ['steel safe   ', 0.30, 0.30, 0.30, 7800],
  ['tall cabinet ', 0.30, 1.00, 0.25, 450],
  ['concrete bloc', 0.45, 0.45, 0.45, 2400],
  ['parked car   ', 2.10, 0.70, 0.85, 320],
  ['brick wall   ', 2.00, 1.20, 0.18, 1900]
];

console.log('THE GATE: slowest ball speed that puts each object over, m/s');
console.log('');
var hdr = '  object           mass   ';
var RADII = [0.4, 0.8, 1.6, 3.2, 6.4];
RADII.forEach(function (R) { hdr += ('R=' + R.toFixed(1)).padStart(9); });
console.log(hdr);
for (var i = 0; i < OBJ.length; i++) {
  var o = OBJ[i];
  var b = mk(o[1], o[2], o[3], o[4]);
  var line = '  ' + o[0] + b.mass.toFixed(0).padStart(7) + '   ';
  var prev = -1, mono = true;
  for (var k = 0; k < RADII.length; k++) {
    var v = minSpeed(b, RADII[k], 1400);
    line += (v > 999 ? '  -' : v.toFixed(1)).padStart(9);
    if (prev >= 0 && v > prev) mono = false;
    prev = v;
  }
  if (!mono) { line += '  <- NOT monotonic in ball size'; fails++; }
  console.log(line);
}

console.log('');
console.log('  Two objects the same size, different stuff (0.6m cube, ball R=1.6):');
var sizes = [['cardboard', 90], ['wood', 500], ['concrete', 2400], ['steel', 7800]];
var last = 0, densOk = true;
for (i = 0; i < sizes.length; i++) {
  var bb = mk(0.3, 0.3, 0.3, sizes[i][1]);
  var v = minSpeed(bb, 1.6, 1400);
  console.log('    ' + sizes[i][0].padEnd(11) + 'density ' + String(sizes[i][1]).padStart(5) +
    '   needs ' + v.toFixed(2) + ' m/s');
  if (v <= last) densOk = false;
  last = v;
}
if (!densOk) { console.log('    <- density does not make it harder'); fails++; }

console.log('');
console.log('  Same mass, different shape (ball R=1.6) - leverage, not weight:');
[['squat 1.2 x 0.3', 0.60, 0.15, 0.60], ['cube  0.6 x 0.6', 0.30, 0.30, 0.30],
 ['tall  0.3 x 2.4', 0.15, 1.20, 0.15]].forEach(function (c) {
  var bb = mk(c[1], c[2], c[3], 500);
  console.log('    ' + c[0] + '   mass ' + bb.mass.toFixed(0).padStart(5) +
    '   needs ' + minSpeed(bb, 1.6, 1400).toFixed(2) + ' m/s');
});

/* ---------- the response ---------- */

console.log('');
console.log('THE RESPONSE: once the gate says yes, does it go over and settle?');
console.log('');
console.log('  object          over-ratio   max tilt   settled   time');
var respFail = 0;
for (i = 0; i < OBJ.length; i++) {
  for (var r = 0; r < 3; r++) {
    /* just over the gate, not exactly on it: the gate is >= 1, and asking
       for precisely 1.0 lands at 0.9997 as often as not */
    var ratio = [1.02, 2.5, 9.0][r];
    var bx = mk(OBJ[i][1], OBJ[i][2], OBJ[i][3], OBJ[i][4]);
    var m = ballMass(1.6, 1400);
    /* The ratio goes as the square of the closing speed, so solve for the
       speed that lands on the ratio wanted. Bisecting for it instead gave
       essentially zero for anything that topples at any speed at all, and
       the gate then quite rightly refused a hit at nought metres a second -
       which the test counted as a failure of the physics. It was a failure
       of the test. */
    P.topple(t, bx, 1, 0, 1, 1.6, m);
    if (!t.ratio) { console.log('  ' + OBJ[i][0] + ' cannot be reached at all'); respFail++; continue; }
    var v0 = Math.sqrt(ratio / t.ratio);
    P.topple(t, bx, 1, 0, v0, 1.6, m);
    if (t.ratio < 1) { console.log('  gate refused at ratio ' + ratio); respFail++; continue; }
    P.applyTopple(bx, 1, 0, t);
    var mx = 0, step = 0;
    for (var s = 0; s < 3600; s++) {
      P.stepBody(bx, DT);
      if (!isFinite(bx.p[1]) || !isFinite(bx.q[3])) { mx = -1; break; }
      M.set3(up, 0, 1, 0); M.qRot(up, bx.q, up);
      var tl = Math.acos(M.clamp(M.dot3(up, REF), -1, 1)) * 180 / Math.PI;
      if (tl > mx) mx = tl;
      step = s;
      if (bx.asleep && s > 150) break;
    }
    var ok = mx > 45 && bx.asleep;
    if (!ok) respFail++;
    if (r === 0 || !ok) {
      console.log('  ' + OBJ[i][0] + ratio.toFixed(1).padStart(9) +
        mx.toFixed(0).padStart(11) + String(bx.asleep ? 'yes' : 'NO').padStart(10) +
        (step / 120).toFixed(1).padStart(7) + 's' + (ok ? '' : '   <- FAIL'));
    }
  }
}
fails += respFail;
console.log('  (only the marginal hit is listed per object unless something failed)');
console.log('');
console.log('  ' + (fails === 0 ? 'PASS' : 'FAIL - ' + fails + ' problems'));
process.exit(fails === 0 ? 0 : 1);
