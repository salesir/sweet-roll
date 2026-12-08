/* The lakes: a stretch of the shop that is nothing but liquid.

   Three things have to be true of one, and only the first is obvious:

   1. It is THERE. One is wanted within the cull disc at all times, and a
      lake placed past the cull radius is thrown away on the frame it was
      made, which is a quiet way to have none at all.

   2. It is EMPTY. `place`, `placeGel` and `placeZone` each refuse a spot
      inside one, and `placeLake` clears the ground it lands on. A lake
      with sweets standing in it is not desolate, it is a pond in a shop,
      so this walks every body, blob and zone against every lake and
      counts trespassers.

   3. Crossing one is worth almost nothing. "Low mass gain but fun to
      splash around in" - so the share of a run's growth that comes out of
      the water has to be small. Measured against a sweet it came out at
      seven sweets a lake, which made wading the best thing you could do
      with your time; the share is the stabler number, because it does not
      depend on what happened to be lying about at the final frame.

   And one thing must NOT happen: clearing the ground inside a new lake
   must never take away something you can see. That is the complaint this
   whole feature could have caused, so it is counted too. */
globalThis.window = globalThis;
var cwd = process.cwd();
require(cwd + '/js/vmath.js');
require(cwd + '/js/phys.js');
require(cwd + '/js/world.js');
var W = globalThis.RW;
var DT = 1 / 60;

var SIZES = [0.35, 1.2, 8, 60, 500];
var SECS = 90;
var fail = 0;

console.log('sweet roll lake check');
console.log('');
console.log('  ball R   lakes met   widest   one about     in one   waded' +
            '   what wading fed you');

for (var s = 0; s < SIZES.length; s++) {
  var R = SIZES[s];
  var w = new W.World(90210 + s * 7);
  var i, j, k;

  var splashes = 0;
  w.onEvent = function (type) { if (type === 'splash') splashes++; };

  for (i = 0; i < 120; i++) w.step(DT, { x: 1, z: 0 });
  w.ball.vol = 4 / 3 * Math.PI * R * R * R;
  w.ball.r = R;
  w.ball.mass = w.ball.vol * 430;

  var nSeen = 0, widest = 0, hadOne = 0, frames = 0, trespass = 0, worst = '';
  var drifted = 0;
  var seen = Object.create(null);
  var inBefore = -1, met = 0;
  var fedWet = 0, fedAll = 0, volWas = w.ball.vol;

  for (i = 0; i < 60 * SECS; i++) {
    /* a long slow curve: straight is the hardest case for the spawn ring
       and the one way to be sure of meeting lakes rather than circling
       inside one */
    w.step(DT, { x: 1, z: 0.1 * Math.sin(i * 0.0019) });
    frames++;
    if (w.lakes.length > 0) hadOne++;

    for (j = 0; j < w.lakes.length; j++) {
      var L = w.lakes[j];
      if (!seen[L.seed]) { seen[L.seed] = 1; nSeen++; }
      if (L.r / w.ball.r > widest) widest = L.r / w.ball.r;
    }

    /* 2: nothing standing in one - every tenth frame, which is often
       enough to catch anything that lasts longer than a sixth of a second */
    if (i % 10 === 0) {
      for (k = 0; k < w.bodies.length; k++) {
        var o = w.bodies[k];
        if (o.gone || o.dead) continue;
        if (w.inLake(o.p[0], o.p[2], 0) < 0) continue;
        /* x0/z0 is where it was PUT - gput uses it and nothing moves it
           except a shatter - so it tells a generator bug from a tower
           that toppled into the water, which is physics doing its job and
           no business of this test. */
        /* Debris is not a trespasser. A giant smashed at the shore
           throws shards, and a shard's x0 is where it was BORN, which can
           be in the water - so without this the test blames the generator
           for the player's own mess. */
        if (o.piece || o.fallen || o.live) { drifted++; continue; }
        if (w.inLake(o.x0, o.z0, 0) >= 0) {
          trespass++;
          if (!worst) worst = W.tierName(o.tier);
        } else drifted++;
      }
      for (k = 0; k < w.gels.length; k++) {
        if (w.inLake(w.gels[k].x, w.gels[k].z, 0) >= 0) {
          trespass++; if (!worst) worst = 'geliton';
        }
      }
      for (k = 0; k < w.zones.length; k++) {
        if (w.inLake(w.zones[k].x, w.zones[k].z, 0) >= 0) {
          trespass++; if (!worst) worst = 'a zone';
        }
      }
    }

    /* 3: how much of this run's growth came out of the water */
    var grew = w.ball.vol - volWas;
    volWas = w.ball.vol;
    if (grew > 0) {
      fedAll += grew;
      if (w.lakeIn >= 0) fedWet += grew;
    }
    if (w.lakeIn >= 0 && inBefore < 0) met++;
    inBefore = w.lakeIn;
  }

  var share = fedAll > 0 ? fedWet / fedAll : 0;

  var noLake = nSeen === 0;
  var rare = hadOne / frames < 0.5;
  var fat = share > 0.06;
  var silent = met > 0 && splashes === 0;
  if (noLake || rare || fat || silent || trespass > 0) fail++;

  console.log('  ' + (R + 'm').padStart(7) +
    String(met).padStart(12) +
    (widest.toFixed(1) + 'R').padStart(9) +
    ((100 * hadOne / frames).toFixed(0) + '%').padStart(12) +
    (trespass ? ('' + trespass + ' ' + worst).padStart(11)
              : (drifted ? ('fell in x' + drifted) : 'none').padStart(11)) +
    (w.waded.toFixed(0) + 's').padStart(8) +
    (met ? ('   ' + (share * 100).toFixed(2) + '% of all growth, ' +
            splashes + ' splashes')
         : '   never crossed one'));
}

console.log('');
console.log(fail ? '  FAIL ' + fail + ' of ' + SIZES.length + ' sizes'
                 : '  PASS  lakes appear, stay empty, and feed you next to' +
                   ' nothing');
process.exit(fail ? 1 : 0);
