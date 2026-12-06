globalThis.window = globalThis; var c = process.cwd();
require(c+'/js/vmath.js'); require(c+'/js/phys.js'); require(c+'/js/world.js');
var M = globalThis.RM, W = globalThis.RW, DT = 1/60;
var SECS = parseInt(process.argv[2],10) || 300;
var vals = (process.argv[3] || '0.55,0.8,1.1,1.5').split(',').map(parseFloat);
console.log('density sweep   ' + SECS + 's x 3 runs');
console.log(' density  objects  events/s  first/last  eaten  toppled  blocked  final r   top rung    p99');
vals.forEach(function (d) {
  W.tune('density', d);
  var rate=0, ev0=0, ev1=0, eat=0, tip=0, blk=0, fr=0, costs=[], mx=0, rung='-', dn=0;
  for (var run = 0; run < 3; run++) {
    var w = new W.World((555+run*7919)>>>0), rng = new M.Rng(99+run), dir = 0;
    var wins=[], we=0, wt=0, le=0;
    for (var i = 0; i < Math.round(SECS/DT); i++) {
      dir += rng.range(-1,1)*DT*2.6;
      var t0 = process.hrtime.bigint();
      w.step(DT, {x:Math.cos(dir), z:Math.sin(dir)});
      if (i > 120) costs.push(Number(process.hrtime.bigint()-t0)/1e6);
      var e = w.eaten + w.toppled; wt += DT; we += e - le; le = e;
      if (wt >= 10) { wins.push(we/wt); we = 0; wt = 0; }
      if (w.bodies.length > mx) mx = w.bodies.length;
    }
    var s = w.stats();
    rate += (s.eaten+s.toppled)/SECS; ev0 += wins[0]; ev1 += wins[wins.length-1];
    eat += s.eaten; tip += s.toppled; blk += s.blocked; fr += s.r;
    if (run === 0) { rung = s.bestTier >= 0 ? W.tierName(s.bestTier) : '-'; }
    if (s.done) dn++;
  }
  costs.sort(function(a,b){return a-b;});
  console.log('  ' + d.toFixed(2).padStart(6) + String(mx).padStart(9) +
    (rate/3).toFixed(2).padStart(10) + ((ev0/3).toFixed(1)+'/'+(ev1/3).toFixed(1)).padStart(12) +
    (eat/3).toFixed(0).padStart(7) + (tip/3).toFixed(0).padStart(9) + (blk/3).toFixed(0).padStart(9) +
    ((fr/3).toFixed(1)+'m').padStart(9) + ('  '+rung).padStart(11) +
    (costs[Math.floor(costs.length*0.99)].toFixed(2)+'ms').padStart(9));
});
