/* Can the street always be refilled?

   This exists because of a bug that was silent and total. The ladder has no
   top any more, and the landmark picker reaches four rungs past what you can
   already break, each rung 1.37 times the last. At a 9m ball that put a
   "giant biscuit hut" 1.7km wide on the map: circumscribed radius 1389m,
   standing 1146m away. Every spawn point in the world sat inside its
   keep-clear ring, so nothing could ever be placed again - food and
   obstacles alike failed 200 attempts out of 200 against a world holding
   that one object. Nothing crashed and nothing logged; the street simply
   emptied and stayed empty.

   So the invariant is not "the street is full", which depends on how long
   the generator has had. It is "the street is never STUCK": from any state,
   at any size, giving it more time must put more things on the ground. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var W = globalThis.RW;
var DT = 1 / 60;

var SIZES = [0.35, 1, 3, 9, 30, 100, 400, 1500];
var fail = 0;

console.log('roll-3d fill check');
console.log('  the ball is jumped straight to each size, which play never does,');
console.log('  because that is the harshest way to invalidate every body at once');
console.log('');
console.log('  ball R      want   fewest   @4s   @12s   @30s   biggest rad   rad/R   can place?');

for (var s = 0; s < SIZES.length; s++) {
  var R = SIZES[s];
  var w = new W.World(31337 + s);
  var i;
  for (i = 0; i < 120; i++) w.step(DT, { x: 1, z: 0 });

  w.ball.vol = 4 / 3 * Math.PI * R * R * R;
  w.ball.r = R;
  w.ball.mass = w.ball.vol * 430;

  var at4 = 0, at12 = 0, low = 1e9;
  for (i = 0; i < 60 * 30; i++) {
    w.step(DT, { x: Math.cos(i * 0.004), z: Math.sin(i * 0.004) });
    if (i === 60 * 4 - 1) at4 = w.bodies.length;
    if (i === 60 * 12 - 1) at12 = w.bodies.length;
    /* after a second of grace, so the first refill is not counted */
    if (i > 60 && w.bodies.length < low) low = w.bodies.length;
  }
  var at30 = w.bodies.length;

  var maxRad = 0;
  for (i = 0; i < w.bodies.length; i++) {
    if (w.bodies[i].rad > maxRad) maxRad = w.bodies[i].rad;
  }

  /* The real invariant, and the one that actually broke: from wherever the
     world has got to, can the generator still put ANYTHING down? That is
     what went to zero - 0 successes in 200 attempts - while a body count
     alone would only have shown a street that looked thin. A count is a
     symptom and depends on how long the generator has had; this is the
     disease. */
  var band = w.bands();
  var probes = 200, got = 0;
  var view = w.viewR(), reach = view * 1.5;
  for (i = 0; i < probes; i++) {
    var tier = band.lo + Math.floor(Math.random() * (band.eat - band.lo + 1));
    if (w.place(tier, false, reach, band)) got++;
  }
  /* and the street must never EMPTY on the way, even for a moment it
     recovers from. With the cap taken off, a 9m ball sat in a world of one
     body - the probe above still passed, because the offending giant was
     eventually culled and placement came back. The collapse is the fault,
     not whether it is permanent. */
  var sterile = got === 0;
  var emptied = low < 25;
  if (sterile || emptied) fail++;

  console.log('  ' + (R + 'm').padStart(7) +
    String(w.want).padStart(10) +
    String(low).padStart(9) +
    String(at4).padStart(6) +
    String(at12).padStart(7) +
    String(at30).padStart(7) +
    (maxRad.toFixed(0) + 'm').padStart(14) +
    (maxRad / R).toFixed(1).padStart(8) +
    (sterile ? '   STERILE 0/200'
             : (emptied ? '   EMPTIED to ' + low : '   ' + got + '/200')));
}

console.log('');
console.log('  rad/R is what to watch: one body whose keep-clear ring reaches');
console.log('  further than the spawn ring is enough to sterilise the map, and');
console.log('  the cap on placeable size is what keeps that ratio small.');
console.log('');
console.log('  A thin street after a jump is not a fault: play never changes size');
console.log('  that way, and measured through a real run the count never fell');
console.log('  below 250 bodies at any size.');
console.log('');
console.log('  ' + (fail ? 'FAIL on ' + fail + ' size(s)' : 'PASS - the street refills at every size'));
process.exit(fail ? 1 : 0);
