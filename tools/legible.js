/* Can you SEE the ground features?   node tools/legible.js

   A slide you cannot pick out from the floor is a slide that is not there
   as far as the player is concerned: the ball climbs it and appears to
   float, and the bare patch it keeps sweets out of has no visible cause.
   Both of those were reported as bugs in the physics. Neither was.

   The floor is two pastel tiles painted in GROUND_FS, and they are read
   out of render.js here rather than written down, so this cannot drift
   away from the floor it is measuring. Every ground feature's colour has
   to stand off both of them by the usual 3:1 asked of a graphic that has
   to be made out. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var W = globalThis.RW;

var src = require('fs').readFileSync(cwd + '/js/render.js', 'utf8');
function floorColour(name) {
  var at = src.indexOf('vec3 ' + name);
  if (at < 0) return null;
  var open = src.indexOf('vec3(', at), close = src.indexOf(')', open);
  return src.slice(open + 5, close).split(',').map(function (v) { return parseFloat(v); });
}
var ICING = floorColour('icing'), MINT = floorColour('mint');
if (!ICING || !MINT || ICING.length !== 3 || MINT.length !== 3) {
  console.log('  could not read the floor colours out of render.js');
  process.exit(2);
}

function lum(c) {
  function f(v) { return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
function ratio(a, b) {
  var L1 = lum(a), L2 = lum(b);
  if (L1 < L2) { var t = L1; L1 = L2; L2 = t; }
  return (L1 + 0.05) / (L2 + 0.05);
}

var NEED = 3.0;
var kinds = [['spill', 0], ['pool', 1], ['slide', 2], ['straw', 3]];
var bad = 0, n = 0;
console.log('ground features against the floor they lie on');
console.log('  floor: icing [' + ICING.join(', ') + ']  mint [' + MINT.join(', ') + ']');
console.log('');
console.log('  feature  skin   colour                 vs icing  vs mint   worst');
kinds.forEach(function (k) {
  var first = W.zoneSkin({ k: k[1], skin: 0 });
  for (var i = 0; i < 16; i++) {
    var c = W.zoneSkin({ k: k[1], skin: i });
    if (i > 0 && c === first) break;
    n++;
    var a = ratio(c, ICING), b = ratio(c, MINT), w = a < b ? a : b;
    if (w < NEED) bad++;
    console.log('  ' + k[0].padEnd(9) + String(i).padEnd(6) +
      ('[' + c[0].toFixed(2) + ', ' + c[1].toFixed(2) + ', ' + c[2].toFixed(2) + ']').padEnd(22) +
      a.toFixed(2).padStart(6) + '  ' + b.toFixed(2).padStart(7) + '  ' +
      w.toFixed(2).padStart(6) + (w < NEED ? '   <-- reads as floor' : ''));
  }
});
console.log('');
console.log('  ' + n + ' colours, ' + bad + ' below ' + NEED.toFixed(1) + ':1');
console.log(bad ? '  FAIL  something on the ground cannot be made out'
                : '  PASS  every ground feature stands off the floor');
process.exit(bad ? 1 : 0);
