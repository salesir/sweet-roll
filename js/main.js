/* Roll 3D - the loop, the controls and the readouts. */
(function (global) {
  'use strict';

  var M = global.RM, W = global.RW, C = global.RC, S = global.RS;
  var FIXED_DT = 1 / 60;
  var MAX_SUBSTEPS = 3;

  var canvas = document.getElementById('scene');
  var el = {
    size: document.getElementById('vSize'),
    mass: document.getElementById('vMass'),
    count: document.getElementById('vCount'),
    say: document.getElementById('say'),
    debug: document.getElementById('debug'),
    oops: document.getElementById('oops'),
    mute: document.getElementById('mute'),
    charge: document.getElementById('charge'),
    chargeFill: document.getElementById('chargeFill'),
    menu: document.getElementById('menu'),
    fill: document.getElementById('fill'),
    fillBar: document.getElementById('fillBar'),
    play: document.getElementById('btnPlay'),
    balls: document.getElementById('btnBalls'),
    bay: document.getElementById('bay'),
    bayList: document.getElementById('bayList'),
    bayWhat: document.getElementById('bayWhat'),
    asmr: document.getElementById('btnAsmr'),
    back: document.getElementById('btnBack'),
    pad: document.getElementById('pad'),
    padKnob: document.getElementById('padKnob'),
    boost: document.getElementById('boost'),
    toMenu: document.getElementById('toMenu'),
    tell: document.getElementById('tell'),
    tellWhat: document.getElementById('tellWhat'),
    tellHow: document.getElementById('tellHow')
  };

  var renderer;
  try {
    renderer = new global.RR.Renderer(canvas);
  } catch (e) {
    canvas.hidden = true;
    el.oops.hidden = false;
    el.oops.textContent = 'This game needs WebGL2, which this browser has turned off ' +
      'or does not support. ' + e.message;
    return;
  }

  var world = new W.World((Date.now() & 0x7fffffff) >>> 0);

  var calmQ = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)');
  function calm() { return !!(calmQ && calmQ.matches); }

  /* ---------- what a world unit IS ----------

     A centimetre and a gram, not a metre and a kilogram. The physics never
     cared - every length in the game is a multiple of the ball's radius and
     every density is a ratio, so calling the unit something else changes no
     behaviour at all - but the LABEL was a hundred times too big, and at a
     hundred times too big a sweet shop reads as a quarry. The ball starts
     at seven millimetres and ends about a metre across; the biggest thing
     in it is a forty-centimetre candy cane tower, which is what a candy
     cane tower in a shop window is. */
  function metres(r) {
    var cm = r * 2;
    if (cm < 1) return Math.round(cm * 10) + 'mm';
    if (cm < 100) return cm.toFixed(cm < 10 ? 2 : 1) + 'cm';
    return (cm / 100).toFixed(cm < 1000 ? 2 : 1) + 'm';
  }
  function weight(g) {
    if (g < 1000) return Math.round(g) + 'g';
    if (g < 1e6) return (g / 1000).toFixed(g < 1e4 ? 1 : 0) + 'kg';
    return (g / 1e6).toFixed(g < 1e7 ? 1 : 0) + 't';
  }

  /* 0 for a meringue, 1 for the tower: how big a thing is on the ladder,
     which is what the sounds and the camera kick scale with. */
  function bigness(tier) { return Math.min(1, tier / (W.TIERS.length - 1)); }
  /* A slide or a tube is not on the ladder, so it carries its own size and
     its own name; everything else looks both up by rung. */
  function size(d) { return d.big === undefined ? bigness(d.tier) : d.big; }
  function name(d) {
    if (d.name !== undefined) return d.name;
    /* a filled one is called by what is in it: a teacup, not a hut */
    return W.bodyName(d.tier, d.skin);
  }

  /* The game says nothing.

     Every message that used to appear - what you had just grown into, why a
     thing would not shift, how many pieces came off - is gone. What is left
     is the sound and the shake, which were always doing the work anyway: you
     know you were refused because it went BONK and the screen jolted, not
     because a sentence told you so.

     `say` is the one exception and it is not on screen: a screen reader
     gets nothing at all from a thud, so the same events are written to a
     visually hidden live region. */
  /* ONE CALL, TWO AUDIENCES.

     `say` writes the live region for a screen reader and the box in the
     corner for everyone else. It used to write only the first, which is
     how a game with a 37-rung ladder, a weight gate and a win condition
     managed to tell a sighted player nothing whatsoever about any of them.

     `hold` is how long it stays up: a rung of the ladder is progress and
     waits longer than a thud does. `rank` keeps a smaller message from
     stamping on a bigger one that is still being read - a crunch two
     hundred milliseconds after "Now rolling up macarons" must not take
     the screen back. */
  /* SHORT. Three or four words, and no sentence that explains itself:
     "Lost 6 sweets" is a failure message, "6 sweets knocked loose because
     you were going too fast" is a lecture, and nobody reads a lecture at
     speed. The one exception is `how`, the second line a power-up gets,
     because what a prize DOES is the one thing that cannot be guessed. */
  var sayT = 0, sayRank = 0;
  function say(text, hold, rank, how) {
    rank = rank || 0;
    if (sayT > 0 && rank < sayRank) return;
    var full = how ? text + '. ' + how : text;
    if (el.say.textContent !== full) el.say.textContent = full;
    el.tellWhat.textContent = text;
    el.tellHow.textContent = how || '';
    el.tell.classList.add('up');
    el.tell.classList.toggle('big', rank >= 2);
    el.tell.classList.toggle('two', !!how);
    sayT = hold || 2;
    sayRank = rank;
  }

  world.onEvent = function (type, data) {
    if (type === 'tier') {
      S.chime(data.tier);
      say('Rolling up ' + W.tierName(data.tier) + 's', 3.4, 2);
    } else if (type === 'eat') {
      S.pop(size(data));
    } else if (type === 'crunch') {
      /* what it is made of, so a gobstopper and a marshmallow do not
         come apart with the same noise */
      S.crunch(size(data), W.tierVoice(data.tier));
      renderer.rig.shake(0.35 + 0.65 * size(data));
      say('Smashed a ' + name(data), 1.6, 0);
    } else if (type === 'launch') {
      S.chime(10);
    } else if (type === 'shed') {
      S.scatter(size(data));
      renderer.rig.shake(1);
      say('Lost ' + data.bits + (data.bits === 1 ? ' sweet' : ' sweets'), 2.2, 1);
    } else if (type === 'blocked') {
      S.bonk();
      /* The thing you hit no longer wobbles, so the thump is what says how
         hard you hit it. A graze gives nothing; a full-tilt crash into a
         landmark gives the lot. */
      if (data.sev > 0.25) {
        renderer.rig.shake(Math.min(1, (data.sev - 0.25) * 0.8));
      }
      say(name(data) + ' is too big', 2.0, 1);
    } else if (type === 'topple') {
      S.thud(size(data));
    } else if (type === 'power') {
      /* Its own note, so the three are told apart with the screen off as
         well as with the sound off. */
      S.chime(data.note);
      renderer.rig.shake(0.8);
      say(data.name, 3.2, 2, data.does);
    } else if (type === 'milestone') {
      /* a rung of the shop just turned into food */
      S.chime(Math.min(11, data.n));
      renderer.rig.shake(0.5);
      say('Heavy enough for ' + data.name, 3.0, 2);
    } else if (type === 'powerEnd') {
      S.thud(0.2);
      say(data.name + ' over', 1.8, 1);
    } else if (type === 'gel') {
      S.pop(0.8);
      /* the green stuff teaches the rule; a spill you tipped yourself
         does not need telling twice */
      if (!data.spill) say('Geliton, always food', 2.2, 1);
    } else if (type === 'spill') {
      S.splash(data.smashed ? 0.55 : 0.3);
      say((data.smashed ? 'Burst a ' : 'Tipped a ') + data.name, 2.0, 1);
    } else if (type === 'splash') {
      /* in or out of a lake: the same noise, quieter on the way out */
      S.lakeSplash(data.out ? 0.25 : 1);
      if (!data.out) say('Into the ' + data.name, 2.4, 1);
    } else if (type === 'bounce') {
      S.bonk();
    } else if (type === 'complete') {
      S.chime(11);
      say('You ate the whole shop', 9, 3);
    }
  };

  /* ---------- size ---------- */

  var cssW = 0, cssH = 0;
  function resize() {
    var w = Math.max(240, global.innerWidth);
    var h = Math.max(240, global.innerHeight);
    if (w === cssW && h === cssH) return;
    cssW = w; cssH = h;
    renderer.resize(w, h, Math.min(2, global.devicePixelRatio || 1));
  }
  global.addEventListener('resize', resize);
  resize();
  renderer.calm = calm();
  renderer.follow(world, 0, true);

  /* ---------- controls ---------- */

  var keys = Object.create(null);
  var drag = null;
  var input = { x: 0, z: 0, push: false };

  /* Take the press down BEFORE asking for the pointer capture. The capture
     is a convenience - it keeps a drag alive when the finger leaves the
     canvas - and a browser is allowed to refuse it. Refusing it must not
     cost you the steering, so it goes last and it goes in a try. */
  canvas.addEventListener('pointerdown', function (e) {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY,
             cx: e.clientX, cy: e.clientY, span: 78 };
    S.start();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (drag && e.pointerId === drag.id) { drag.cx = e.clientX; drag.cy = e.clientY; }
  });
  function endDrag(e) { if (drag && e.pointerId === drag.id) drag = null; }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  /* ---------- a stick, where there is a thumb ----------

     "I have yet to test this on phone... if it is not operational on phone
     right now, add a wheel for it to move (only on phones)."

     Dragging the canvas already steered, on a phone as much as anywhere
     else - but an invisible control is one nobody finds, so a touch device
     now gets a stick it can see. It feeds exactly the same drag the canvas
     does; the only difference is that its middle is the middle of the pad
     rather than wherever your finger landed, so it springs back.

     What counts as a phone is asked of the POINTER, not of the browser's
     name: a coarse pointer and a real touch point. A laptop with a
     touchscreen answers yes and gets a stick it can ignore; a desktop
     answers no and never sees one. */
  var touch = !!(global.matchMedia &&
                 global.matchMedia('(pointer: coarse)').matches &&
                 (navigator.maxTouchPoints || 0) > 0);
  if (touch) {
    document.body.classList.add('touch');
    el.pad.hidden = false;
  }

  function padAt(e) {
    var b = el.pad.getBoundingClientRect();
    var cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    var span = b.width / 2 - 14;          /* the knob's full throw */
    drag = { id: e.pointerId, x: cx, y: cy, cx: e.clientX, cy: e.clientY,
             span: span, pad: true };
    var dx = e.clientX - cx, dy = e.clientY - cy;
    var m = Math.sqrt(dx * dx + dy * dy);
    if (m > span) { dx *= span / m; dy *= span / m; }
    el.padKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' +
      dy.toFixed(1) + 'px)';
  }
  el.pad.addEventListener('pointerdown', function (e) {
    padAt(e);                    /* the thumb first, the capture after */
    S.start();
    try { el.pad.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  el.pad.addEventListener('pointermove', function (e) {
    if (drag && drag.pad && e.pointerId === drag.id) padAt(e);
  });
  function padUp(e) {
    if (drag && drag.pad && e.pointerId === drag.id) drag = null;
    el.padKnob.style.transform = '';
  }
  el.pad.addEventListener('pointerup', padUp);
  el.pad.addEventListener('pointercancel', padUp);

  /* ---------- the red button ----------

     Held, not toggled, so it is pointer-down to pointer-up and space-down
     to space-up. A plain click on it - which is what a screen reader or a
     keyboard Enter sends - is a tap, and a tap is worth a short burst
     rather than nothing at all. */
  var held = false, tapFor = 0, handAt = -1e9;
  function setPush(on) {
    if (held === on) return;
    held = on;
    el.boost.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  el.boost.addEventListener('pointerdown', function (e) {
    handAt = Date.now();
    setPush(true);               /* the press first, whatever else fails */
    S.start();
    /* Capture keeps the hold alive when the thumb slides off the button.
       Some browsers refuse it; refusing must not cost you the boost. */
    try { el.boost.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  function boostUp() { setPush(false); }
  el.boost.addEventListener('pointerup', boostUp);
  el.boost.addEventListener('pointercancel', boostUp);
  /* A thumb press fires click on the way up as well, and adding half a
     second to the end of every hold would make releasing it mean nothing.
     So the burst is only for a click that no pointer made: Enter on the
     keyboard, or a screen reader, where there is no holding to be done.

     Which one it is, asked by the clock rather than by a flag. A flag set
     on the way down has to be cleared by the click on the way up, and a
     press that never gets one - a thumb that slides off the button, a
     cancelled pointer - would leave it set and eat the NEXT person's
     Enter. A time cannot be left behind like that. */
  el.boost.addEventListener('click', function () {
    if (Date.now() - handAt < 700) return;
    tapFor = 0.5;
  });

  global.addEventListener('keydown', function (e) {
    if (e.key === '`') { el.debug.hidden = !el.debug.hidden; return; }
    S.start();
    if (e.key === 'm' || e.key === 'M') { setMute(S.on); return; }
    /* and the same button under a thumb is the space bar under a hand -
       except on the button itself, where space is how you press it */
    if (e.key === ' ' && state === 'play' && document.activeElement !== el.boost) {
      setPush(true);
      e.preventDefault();
      return;
    }
    keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = true;
    if (e.key.indexOf('Arrow') === 0 || 'wasdqe'.indexOf(e.key.toLowerCase()) >= 0) {
      e.preventDefault();
    }
  });
  global.addEventListener('keyup', function (e) {
    if (e.key === ' ') setPush(false);
    keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false;
  });
  global.addEventListener('blur', function () {
    keys = Object.create(null); drag = null; setPush(false);
  });

  function refreshMuteLabel() {
    el.mute.textContent = S.on ? (S.asmr ? 'ASMR on' : 'Sound on') : 'Sound off';
    el.mute.setAttribute('aria-pressed', S.on ? 'false' : 'true');
  }
  function setMute(off) {
    S.mute(off);
    refreshMuteLabel();
  }
  el.mute.addEventListener('click', function () { S.start(); setMute(S.on); });

  function setAsmr(yes, preview) {
    var on = S.setAsmr(yes);
    el.asmr.setAttribute('aria-checked', on ? 'true' : 'false');
    el.asmr.querySelector('.swState').textContent = on ? 'On' : 'Off';
    refreshMuteLabel();
    try {
      if (global.localStorage) global.localStorage.setItem('roll3.asmr', on ? '1' : '0');
    } catch (e) { /* a game that cannot remember ASMR still plays */ }
    if (preview && on) S.preview();
  }
  try {
    setAsmr(global.localStorage && global.localStorage.getItem('roll3.asmr') === '1', false);
  } catch (e) { setAsmr(false, false); }
  el.asmr.addEventListener('click', function () {
    S.start();
    setAsmr(!S.asmr, true);
  });

  /* Steering is read in the camera rig's CONTROL frame, which nothing the
     ball does can move. See the top of cam.js for the spiral that happens
     when it can. */
  function readInput(dt) {
    var fx = 0, fz = 0;
    if (keys.ArrowUp || keys.w) fz += 1;
    if (keys.ArrowDown || keys.s) fz -= 1;
    if (keys.ArrowLeft || keys.a) fx -= 1;
    if (keys.ArrowRight || keys.d) fx += 1;

    if (drag) {
      var dx = drag.cx - drag.x, dy = drag.cy - drag.y;
      var m = Math.sqrt(dx * dx + dy * dy);
      if (m > 1) {
        var k = Math.min(1, m / drag.span) / m;
        fx += dx * k;
        fz -= dy * k;
      }
    }

    /* Left and right were swapped, and it was a real handedness slip rather
       than a matter of taste. The camera looks along +Z, so the direction
       that is to the RIGHT on screen is cross(forward, up) = -X. Pressing
       right set fx = +1 and sent the ball to +X, which is screen left. */
    fx = -fx;

    var mag = Math.sqrt(fx * fx + fz * fz);
    if (mag > 1) { fx /= mag; fz /= mag; }

    /* turning the view is the player's to do, and only the player's */
    var turn = 0;
    if (keys.q || keys[',']) turn -= 1;
    if (keys.e || keys['.']) turn += 1;
    if (turn) renderer.rig.turn(turn * C.TURN * dt);

    renderer.rig.toWorld(input, fx, fz);
    if (tapFor > 0) tapFor -= dt;
    input.push = held || tapFor > 0;
    return input;
  }

  /* ---------- readouts ---------- */

  var lastCount = -1, lastSize = '', lastMass = '', lastCharge = -1;
  var lastSpent = null;
  function refresh() {
    var s = world.ball;
    /* burnt down to the button's floor: still there, plainly spent */
    var spent = !world.canPush();
    if (spent !== lastSpent) {
      el.boost.classList.toggle('spent', spent);
      el.boost.setAttribute('aria-disabled', spent ? 'true' : 'false');
      lastSpent = spent;
    }
    var ch = Math.round(s.charge * 50) / 50;
    if (ch !== lastCharge) {
      el.chargeFill.style.width = (ch * 100).toFixed(0) + '%';
      el.charge.classList.toggle('full', ch >= 0.995);
      el.charge.setAttribute('aria-label',
        'Momentum ' + Math.round(ch * 100) + ' per cent');
      lastCharge = ch;
    }
    var sz = metres(s.r), ms = weight(s.mass);
    if (sz !== lastSize) { el.size.textContent = sz; lastSize = sz; }
    if (ms !== lastMass) { el.mass.textContent = ms; lastMass = ms; }
    if (world.eaten !== lastCount) {
      el.count.textContent = world.eaten;
      lastCount = world.eaten;
    }
  }

  /* ---------- the way in ----------

     Three states and one loop. The world STEPS in all three - that is the
     whole point of the menu - but it is only driven in one of them.

     "Create a menu option to stop the players from diving right in and
      give a buffer to load all the items in."

     The buffer is real and it is measurable. From a standing start the
     generator puts down about 1060 sweets on the first frame and then
     keeps going: 1460 after two seconds, and it plateaus around 1510 after
     six (measured over three seeds, standing still at the opening size).
     Diving straight in means driving into the thin part of that curve and
     watching the shop stock itself around you. So the bar counts bodies
     against the settled figure, and it is honest about starting most of
     the way along - the shop is two thirds stocked the moment you see it.

     Play is never disabled. The bar is there to tell you it is worth
     waiting a moment, not to make you. */
  var STOCKED = 1500;        /* measured: where the idle fill plateaus */
  var state = 'menu';        /* 'menu' | 'bay' | 'play' */
  var bayT = 0;

  function setState(next) {
    state = next;
    el.menu.hidden = (next === 'play');
    el.bay.hidden = (next !== 'bay');
    el.menu.classList.toggle('open', next === 'bay');
    document.body.classList.toggle('menu', next !== 'play');
    el.balls.setAttribute('aria-expanded', next === 'bay' ? 'true' : 'false');
    /* the keys you were holding are not instructions for the next screen */
    keys = Object.create(null); drag = null;
    setPush(false); tapFor = 0;
    el.padKnob.style.transform = '';
  }

  var stocked = false;
  function stock() {
    if (stocked) return;
    var n = world.bodies.length;
    var p = n / STOCKED;
    if (p > 1) p = 1;
    el.fillBar.style.width = (p * 100).toFixed(0) + '%';
    if (p >= 0.995) {
      stocked = true;
      el.fill.textContent = 'Shop stocked, ' + n + ' sweets out there';
    }
  }

  /* ---------- the balls ---------- */

  var BALLS = global.RR.BALLS;
  var chosen = 0;
  try {
    var saved = global.localStorage && global.localStorage.getItem('roll3.ball');
    for (var bi = 0; bi < BALLS.length; bi++) {
      if (BALLS[bi].id === saved) chosen = bi;
    }
  } catch (e) { /* a game that cannot remember your ball still plays */ }

  function pick(i, tell) {
    chosen = i;
    renderer.skin = i;
    var kids = el.bayList.children;
    for (var k = 0; k < kids.length; k++) {
      kids[k].setAttribute('aria-checked', k === i ? 'true' : 'false');
      kids[k].tabIndex = k === i ? 0 : -1;
    }
    el.bayWhat.textContent = BALLS[i].name + ' \u2014 ' + BALLS[i].say;
    try {
      if (global.localStorage) global.localStorage.setItem('roll3.ball', BALLS[i].id);
    } catch (e2) { /* as above */ }
    if (tell) kids[i].focus();
  }

  (function buildBay() {
    for (var i = 0; i < BALLS.length; i++) {
      var d = BALLS[i];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ball';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', 'false');
      /* the swatch is the SECOND way of telling them apart, never the
         only one - the name is right beside it */
      var sw = document.createElement('i');
      sw.style.background = d.swatch || ('rgb(' + Math.round(d.col[0] * 255) + ',' +
        Math.round(d.col[1] * 255) + ',' + Math.round(d.col[2] * 255) + ')');
      b.appendChild(sw);
      b.appendChild(document.createTextNode(d.name));
      b.addEventListener('click', (function (n) {
        return function () { pick(n, false); S.start(); };
      })(i));
      el.bayList.appendChild(b);
    }
    /* one stop on the way in, and the arrows move within it: what a radio
       group is, and what a row of six buttons is not */
    el.bayList.addEventListener('keydown', function (ev) {
      var d = 0;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') d = 1;
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') d = -1;
      else return;
      ev.preventDefault();
      pick((chosen + d + BALLS.length) % BALLS.length, true);
    });
  })();

  pick(chosen, false);

  el.play.addEventListener('click', function () { S.start(); setState('play'); });
  el.balls.addEventListener('click', function () {
    setState('bay');
    el.bayList.children[chosen].focus();
  });
  el.back.addEventListener('click', function () {
    setState('menu');
    el.balls.focus();
  });
  /* Out of the game and back to the front. Play picks the roll up again
     where it was - nothing is thrown away by looking at the menu. */
  el.toMenu.addEventListener('click', function () {
    setState('menu');
    el.play.focus();
  });
  global.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    if (state === 'bay') {
      ev.preventDefault();
      setState('menu');
      el.balls.focus();
    } else if (state === 'play') {
      /* the same door as the button, for anyone not using a thumb */
      ev.preventDefault();
      setState('menu');
      el.play.focus();
    }
  });

  setState('menu');
  el.play.focus();

  /* ---------- loop ---------- */

  var last = 0, acc = 0, warm = 0;
  var stats = { frame: 0, sim: 0, worst: 0, fps: 60, substeps: 0, drawn: 0 };
  var fpsAcc = 0, fpsN = 0;

  function frame(now) {
    global.requestAnimationFrame(frame);
    if (!last) { last = now; return; }
    var wall = (now - last) / 1000;
    last = now;
    if (wall > 0.25) wall = 0.25;
    fpsAcc += wall; fpsN++;
    if (fpsAcc >= 0.5) { stats.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }

    var t0 = performance.now();
    resize();
    renderer.calm = calm();

    /* driven in play, left alone otherwise - but stepped either way, which
       is what makes the wait worth anything */
    var inp = state === 'play' ? readInput(wall)
            : (input.x = 0, input.z = 0, input.push = false, input);
    acc += wall;
    var steps = 0;
    var s0 = performance.now();
    while (acc >= FIXED_DT && steps < MAX_SUBSTEPS) {
      world.step(FIXED_DT, inp);
      if (sayT > 0) {
        sayT -= FIXED_DT;
        if (sayT <= 0) {
          el.say.textContent = '';
          el.tell.classList.remove('up');
          sayRank = 0;
        }
      }
      acc -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_SUBSTEPS) acc = 0;

    /* The water you are standing in. Not an event: it is a sound that is
       either happening or not, and how loud it is depends on how fast you
       are stirring it. */
    if (state === 'play' && world.lakeIn >= 0) {
      var bv = world.ball.v;
      var wsp = Math.sqrt(bv[0] * bv[0] + bv[2] * bv[2]);
      S.wade(Math.min(1, 0.2 + wsp / (world.ball.r * 9)));
    } else {
      S.wade(0);
    }
    stats.sim = performance.now() - s0;
    stats.substeps = steps;

    if (state === 'bay') {
      bayT += wall;
      renderer.drawBay(bayT, calm());
      stats.drawn = 1;
    } else {
      renderer.follow(world, wall, state === 'menu');
      renderer.build(world);
      renderer.draw(world);
      stats.drawn = renderer.shapes.reduce(function (a, s) { return a + s.n; }, 0) +
        renderer.stuckShapes.reduce(function (a, s) { return a + s.n; }, 0);
    }
    if (state === 'play') refresh(); else stock();

    stats.frame = performance.now() - t0;
    warm++;
    if (warm > 90 && stats.frame > stats.worst) stats.worst = stats.frame;

    if (!el.debug.hidden) {
      var st = world.stats();
      el.debug.textContent = [
        'across    ' + metres(st.r) + '   mass ' + weight(st.mass),
        'eaten     ' + st.eaten + '   toppled ' + st.toppled + '   blocked ' + st.blocked,
        'crunched  ' + st.crunched + '   shards ' + st.shards,
        'charge    ' + st.charge.toFixed(2) + '   top ' + world.topSpeed().toFixed(1) +
          ' (flat ' + world.baseTop().toFixed(1) + ')',
        'shed      ' + st.shedCount + ' times   ' + st.shedVol.toFixed(2) + ' m3',
        'view      ' + (renderer.rig.ctrlYaw * 180 / Math.PI).toFixed(0) + '\u00b0 + ' +
          (renderer.rig.sway * 180 / Math.PI).toFixed(1) + '\u00b0 lean',
        'bodies    ' + st.bodies + '   live ' + st.live + '   stuck ' + st.stuck,
        'drawn     ' + stats.drawn + ' instances',
        'speed     ' + st.speed.toFixed(1) + ' / ' + st.topSpeed.toFixed(1) + ' m/s',
        'events/s  ' + ((st.eaten + st.toppled + st.crunched) / Math.max(0.5, st.time)).toFixed(2),
        'sim       ' + stats.sim.toFixed(2) + 'ms   frame ' + stats.frame.toFixed(2) + 'ms',
        'worst     ' + stats.worst.toFixed(2) + 'ms   fps ' + stats.fps.toFixed(0)
      ].join('\n');
    }
  }

  global.requestAnimationFrame(frame);
  refresh();
  global.ROLL3 = { world: world, renderer: renderer, stats: stats };
})(window);
