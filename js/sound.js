/* Sweet Roll - noises, synthesised. No files, so index.html still works from
   a double-click and the whole thing stays a folder of text.

   WHAT CHANGED, AND WHY IT IS BUILT THIS WAY

   Every noise here used to be one envelope: a single band-passed burst of
   noise with a fast attack and a short decay. That is a THUMP, and a thump
   is what a crunch is not. Something brittle coming apart is twenty or
   thirty tiny impulses scattered over a fifth of a second, each with its
   own pitch and its own little ring, tapering away as the pieces settle.
   One envelope cannot be that no matter how it is tuned, and the ear knows
   at once: one envelope reads as a hit on a drum, a cloud of impulses
   reads as something breaking.

   So the crunches are GRAIN CLOUDS. `cloud` is the whole of it.

   The cheap way to make thirty grains is thirty filters, and that is six
   hundred nodes a second at this gate. The way it is done instead is three
   chains - one per frequency band - with the grains written into each
   chain's gain as automation points. Three sources, three filters, three
   gains, and a cloud of as many grains as you like for the price of nine
   nodes.

   Two other things do most of the close-miked, head-in-the-room quality:

   - A plate reverb, from an impulse response of decaying noise built at
     startup. No file, a tenth of a second of arithmetic, and it is the
     difference between a sound effect and a recording of something.
   - Stereo. Each cloud is panned, a little differently every time, so a
     shop coming apart around you happens in a space rather than in the
     middle of your head.

   Nothing can sound until the player touches the page - browsers will not
   allow it - so the context is built on the first drag or key press. */
(function (global) {
  'use strict';

  var S = { on: true, ready: false, asmr: false };

  /* REVERSIBLE TRANSFER FLAGS:
     Transferred ASMR water (`splash`, `wade`) and crushing big items (`crunch`)
     into Normal mode while leaving all other Normal-mode synth audio intact.
     Flip either flag to `false` to revert that category back to pure synth. */
  var NORMAL_USE_ASMR = {
    water: true,
    crunch: true
  };

  var ctx = null, master = null, mix = null, wetGain = null, noise = null;
  var bed = null, bedGain = null, bedBP = null, bedLP = null, bedAt = -1;
  var asmrBed = null, asmrBedGain = null, asmrBedLP = null, asmrBedAt = -1;
  var asmrBufs = Object.create(null), lastClip = Object.create(null);
  var previewPending = false, iceSoupAt = 0;
  var last = Object.create(null);

  function gate(kind, ms) {
    var t = global.performance ? performance.now() : Date.now();
    if (last[kind] && t - last[kind] < ms) return false;
    last[kind] = t;
    return true;
  }

  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* an impulse response of decaying noise: a dense plate, and the only
     thing in here that costs anything at startup */
  function plate(sec, pow) {
    var n = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      for (var i = 0; i < n; i++) {
        /* the first two milliseconds left quiet, so the reverb sits behind
           the transient instead of smearing it */
        var pre = i < ctx.sampleRate * 0.004 ? i / (ctx.sampleRate * 0.004) : 1;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, pow) * pre;
      }
    }
    return buf;
  }

  S.start = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }

    /* a little compression, because this is close-miked: the quiet tail of
       a crackle should be as audible as its first click */
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.20;
    comp.connect(ctx.destination);

    master = ctx.createGain();
    master.gain.value = S.on ? 0.55 : 0;
    master.connect(comp);

    mix = ctx.createGain();
    mix.connect(master);

    /* the room, darkened: a bright reverb tail on sugar sounds like a tiled
       bathroom, and this is meant to be a shop. In ASMR mode the room sits
       closer to the ear so tapping and crinkling stay intimate. */
    try {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      var conv = ctx.createConvolver();
      conv.buffer = plate(0.42, 2.6);
      wetGain = ctx.createGain();
      wetGain.gain.value = S.asmr ? 0.14 : 0.30;
      mix.connect(lp); lp.connect(conv); conv.connect(wetGain); wetGain.connect(master);
    } catch (e) { /* no convolver: the dry path still works */ }

    /* Two seconds of it, not a half. The bed loops this buffer, and half a
       second of noise played round and round is a 2 Hz pulse you can hear. */
    var n = Math.floor(ctx.sampleRate * 2);
    noise = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = noise.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    loadAsmrClips();
    S.ready = true;
  };

  function loadAsmrClips() {
    var raw = global.RS_ASMR_CLIPS;
    if (!raw || !ctx || !global.atob) return;
    Object.keys(raw).forEach(function (k) {
      try {
        var bin = global.atob(raw[k]), len = bin.length;
        var bytes = new Uint8Array(len);
        for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        ctx.decodeAudioData(bytes.buffer, function (buf) {
          asmrBufs[k] = buf;
          if (previewPending && k === 'tap1' && S.asmr && S.on) {
            previewPending = false;
            S.preview();
          }
        }, function () {});
      } catch (e) {}
    });
  }

  S.mute = function (yes) {
    S.on = !yes;
    if (master) master.gain.value = S.on ? 0.55 : 0;
    return S.on;
  };

  S.setAsmr = function (yes) {
    S.asmr = !!yes;
    bedAt = -1;
    asmrBedAt = -1;
    if (wetGain && ctx) {
      wetGain.gain.setTargetAtTime(S.asmr ? 0.14 : 0.30, ctx.currentTime, 0.04);
    }
    return S.asmr;
  };

  function at(x) {
    var p;
    if (ctx.createStereoPanner) {
      p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, x));
    } else {
      p = ctx.createGain();
    }
    p.connect(mix);
    return p;
  }

  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function burst(t, freq, q, peak, decay, x) {
    var src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = rnd(0.85, 1.15);
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = q;
    var g = ctx.createGain();
    env(g, t, peak, 0.005, decay);
    src.connect(bp); bp.connect(g); g.connect(at(x || 0));
    src.start(t, rnd(0, 1.5));
    src.stop(t + 0.005 + decay + 0.05);
  }

  function tone(t, type, f0, f1, peak, attack, decay, x) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1),
        t + attack + decay);
    }
    var g = ctx.createGain();
    env(g, t, peak, attack, decay);
    o.connect(g); g.connect(at(x || 0));
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  /* THE GRAIN CLOUD.

     n impulses scattered over `spread` seconds, between f0 and f1, each
     ringing for about `decay` and each a little quieter than the last, so
     the thing settles instead of stopping. Written as automation on three
     shared chains - see the note at the top. */
  function cloud(t, n, spread, f0, f1, q, peak, decay, x) {
    var bands = 3, k, i;
    for (k = 0; k < bands; k++) {
      var fr = f0 * Math.pow(f1 / f0, (k + rnd(0.2, 0.8)) / bands);
      var src = ctx.createBufferSource();
      src.buffer = noise;
      src.playbackRate.value = rnd(0.8, 1.3);
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = fr;
      bp.Q.value = q * rnd(0.8, 1.25);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);

      var per = Math.ceil(n / bands), when = [];
      for (i = 0; i < per; i++) {
        /* biased early: most of the breaking happens at the front */
        when.push(spread * Math.pow(Math.random(), 1.7));
      }
      when.sort(function (a, b) { return a - b; });

      var endAt = 0;
      for (i = 0; i < per; i++) {
        var ta = t + when[i];
        var dk = decay * rnd(0.55, 1.6);
        var lv = peak * (1 - when[i] / (spread * 1.4)) * rnd(0.35, 1.0);
        if (lv < 0.0025) lv = 0.0025;
        g.gain.setValueAtTime(0.0001, ta);
        g.gain.linearRampToValueAtTime(lv, ta + 0.0012);
        g.gain.exponentialRampToValueAtTime(0.0001, ta + 0.0012 + dk);
        if (when[i] + dk > endAt) endAt = when[i] + dk;
      }

      src.connect(bp); bp.connect(g);
      g.connect(at(x + rnd(-0.22, 0.22)));
      src.start(t, rnd(0, 1.5));
      src.stop(t + endAt + 0.12);
    }
  }

  /* Play a real recorded ASMR clip from `asmrBufs`, avoiding back-to-back
     repeats when a pool of variations is passed. Returns false if decoding
     has not finished yet. */
  function playClip(keys, opts) {
    if (!ctx) return false;
    opts = opts || {};
    var pool = [], i;
    for (i = 0; i < keys.length; i++) {
      if (asmrBufs[keys[i]]) pool.push(keys[i]);
    }
    if (!pool.length) return false;
    var tag = keys.join(',');
    var pick = pool[Math.floor(Math.random() * pool.length)];
    if (pool.length > 1 && pick === lastClip[tag]) {
      pick = pool[(pool.indexOf(pick) + 1) % pool.length];
    }
    lastClip[tag] = pick;

    var buf = asmrBufs[pick];
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var rate = opts.rate || 1;
    src.playbackRate.value = Math.max(0.45, Math.min(2.2, rate));

    var t = opts.t || ctx.currentTime;
    var g = ctx.createGain();
    var vol = opts.gain !== undefined ? opts.gain : 0.7;
    var dur = buf.duration / src.playbackRate.value;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t + 0.004);
    if (opts.hold && opts.hold < dur) {
      g.gain.setValueAtTime(Math.max(0.0002, vol), t + Math.max(0.01, opts.hold - 0.03));
      g.gain.exponentialRampToValueAtTime(0.0001, t + opts.hold);
    }

    var dest = at(opts.pan || 0);
    if (opts.lp) {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.lp;
      src.connect(lp); lp.connect(g);
    } else {
      src.connect(g);
    }
    g.connect(dest);
    src.start(t);
    src.stop(t + (opts.hold ? Math.min(dur, opts.hold + 0.02) : dur + 0.02));
    return true;
  }

  /* `big` is 0 for a meringue and 1 for a tower. `voice` is what it is made
     of, from W.tierVoice: 0 soft, 1 chewy, 2 crisp, 3 snap, 4 glassy. */
  S.crunch = function (big, voice) {
    var useAsmr = S.asmr || NORMAL_USE_ASMR.crunch;
    if (!S.on || !S.ready || !gate('crunch', useAsmr ? 48 : 40)) return;
    var t = ctx.currentTime + 0.001;
    var x = useAsmr ? rnd(-0.68, 0.68) : rnd(-0.45, 0.45);
    var lo = 1 - big;                 /* small things are bright */
    if (voice === undefined) voice = 2;

    if (useAsmr) {
      var rate = (1.06 - big * 0.20) * rnd(0.94, 1.06);
      if (voice === 0) {
        /* SOFT -> matte Play-Doh / putty squish */
        if (!playClip(['dough1', 'dough2'], { t: t, rate: rate, gain: 0.78, lp: 3400, pan: x })) {
          cloud(t, 12, 0.16, 260, 950, 0.9, 0.16, 0.030, x);
        }
      } else if (voice === 1) {
        /* CHEWY -> real gel / slime squish */
        if (!playClip(['slime1', 'slime2'], { t: t, rate: rate, gain: 0.72, lp: 5200, pan: x })) {
          cloud(t, 10, 0.18, 360, 1400, 1.8, 0.14, 0.026, x);
        }
      } else if (voice === 3) {
        /* SNAP -> real candy / chocolate wrapper crinkling */
        if (!playClip(['crinkle1', 'crinkle2'], { t: t, rate: rate, gain: 0.75, pan: x })) {
          cloud(t, 20, 0.24, 2100, 7200, 4.5, 0.18, 0.016, x);
        }
      } else if (voice === 4) {
        /* GLASSY -> real ice cubes clinking */
        if (!playClip(['ice1', 'ice2'], { t: t, rate: rate, gain: 0.72, pan: x })) {
          cloud(t, 20, 0.24, 2300, 7600, 15, 0.18, 0.036, x);
        }
      } else {
        /* CRISP -> soft honey / honeycomb crumbling (warmed with lowpass) */
        if (!playClip(['honey1', 'honey2'], { t: t, rate: rate, gain: 0.76, lp: 3800, pan: x })) {
          cloud(t, 24, 0.26, 900, 3800, 4.5, 0.18, 0.024, x);
        }
      }
      return;
    }

    if (voice === 0) {
      /* SOFT - candy floss, a marshmallow, a sugar puff. No high end at
         all: a muffled collapse and a pillow of a thump. */
      cloud(t, 14, 0.13 + big * 0.10, 260 * (0.6 + lo * 0.6),
            1100 * (0.5 + lo * 0.7), 0.8, 0.26, 0.030, x);
      tone(t, 'sine', 120 - big * 60, 44, 0.34, 0.012, 0.22 + big * 0.22, x);
    } else if (voice === 1) {
      /* CHEWY - a gummy worm, a jelly. It does not break, it gives: a
         rubbery pluck that bends down, and almost nothing else. */
      tone(t, 'triangle', 300 - big * 150, 90 - big * 40, 0.30, 0.006,
           0.17 + big * 0.15, x);
      cloud(t + 0.01, 6, 0.09, 400, 900, 1.6, 0.14, 0.022, x);
      tone(t + 0.02, 'sine', 150 - big * 70, 55, 0.26, 0.008,
           0.18 + big * 0.2, x);
    } else if (voice === 3) {
      /* SNAP - a chocolate bar. One clean crack and then a few crumbs:
         the transient is almost all of it, which is why it is one burst
         and a very short cloud rather than a long one. */
      burst(t, 3400 * (0.45 + lo * 0.6), 2.2, 0.80, 0.022, x);
      cloud(t + 0.012, 9, 0.075 + big * 0.05, 1200 * (0.5 + lo * 0.6),
            4200 * (0.4 + lo * 0.7), 5, 0.26, 0.012, x);
      tone(t, 'sine', 170 - big * 100, 58, 0.40, 0.004,
           0.14 + big * 0.2, x);
    } else if (voice === 4) {
      /* GLASSY - a gobstopper, a jawbreaker, a sugar star. Boiled sugar
         is glass: the grains ring, so the Q is high enough that each click
         has a tiny pitched tail, and there are a lot of them. */
      cloud(t, 30, 0.26 + big * 0.18, 2600 * (0.4 + lo * 0.7),
            9000 * (0.35 + lo * 0.75), 15, 0.34, 0.040, x);
      burst(t, 5200 * (0.4 + lo * 0.7), 1.1, 0.52, 0.030, x);
      tone(t + 0.004, 'sine', 210 - big * 130, 62, 0.42, 0.004,
           0.17 + big * 0.26, x);
    } else {
      /* CRISP - a meringue, a wafer, honeycomb, a macaron. The one that
         sounds most like the word: a dry crackle that runs on a little. */
      cloud(t, 24, 0.20 + big * 0.16, 1500 * (0.45 + lo * 0.7),
            5600 * (0.35 + lo * 0.75), 6, 0.32, 0.020, x);
      burst(t, 2800 * (0.45 + lo * 0.6), 0.9, 0.44, 0.035, x);
      tone(t, 'sine', 180 - big * 110, 58, 0.38, 0.004,
           0.15 + big * 0.22, x);
    }
  };

  /* rolled up whole: a small wet click, or ASMR fingernail/glass/wood tap */
  S.pop = function (big) {
    if (!S.on || !S.ready || !gate('pop', S.asmr ? 50 : 26)) return;
    var t = ctx.currentTime;
    if (S.asmr) {
      var x = rnd(-0.72, 0.72);
      var pool = big < 0.45 ? ['tap1', 'tap2', 'tap3'] : ['tap3', 'tap4'];
      var rate = (1.06 - big * 0.20) * rnd(0.93, 1.07);
      if (playClip(pool, { t: t, rate: rate, gain: 0.46, pan: x })) {
        if (big < 0.60 && Math.random() < 0.42) {
          playClip(pool, {
            t: t + rnd(0.068, 0.095),
            rate: rate * rnd(0.96, 1.05),
            gain: 0.30,
            pan: x
          });
        }
      }
      return;
    }
    var f = 340 + (1 - big) * 620;
    var x = rnd(-0.4, 0.4);
    tone(t, 'triangle', f, f * 1.7, 0.10, 0.004, 0.07, x);
    burst(t, f * 3.2, 3, 0.05, 0.016, x);
  };

  S.thud = function (big) {
    if (!S.on || !S.ready || !gate('thud', 70)) return;
    var t = ctx.currentTime;
    var x = S.asmr ? rnd(-0.6, 0.6) : rnd(-0.35, 0.35);
    if (S.asmr) {
      /* soft cork lid thump */
      if (!playClip(['thud1', 'thud2'], {
        t: t, rate: (1.02 - big * 0.18) * rnd(0.95, 1.05), gain: 0.58, lp: 2600, pan: x
      })) {
        cloud(t, 8, 0.14, 380, 1400, 1.2, 0.12, 0.03, x);
      }
      return;
    }
    tone(t, 'sine', 150 - big * 90, 48, 0.55, 0.006, 0.26 + big * 0.2, x);
    cloud(t + 0.008, 8, 0.11 + big * 0.1, 500, 2200, 1.4, 0.16, 0.025, x);
  };

  S.bonk = function () {
    if (!S.on || !S.ready || !gate('bonk', 180)) return;
    var t = ctx.currentTime;
    if (S.asmr) {
      /* soft wooden / ceramic bowl double-tap */
      var x = rnd(-0.55, 0.55);
      var pool = ['knock1', 'knock2'];
      if (playClip(pool, { t: t, rate: rnd(0.95, 1.05), gain: 0.48, lp: 2800, pan: x })) {
        playClip(pool, { t: t + 0.09, rate: rnd(0.98, 1.08), gain: 0.32, lp: 2800, pan: x });
      }
      return;
    }
    tone(t, 'sine', 118, 92, 0.3, 0.005, 0.1, rnd(-0.3, 0.3));
  };

  /* Coming apart: a downward scrape, the opposite shape to the chime, with
     the sweets you dropped bouncing off behind it. In ASMR mode: soft paper
     caress / brushing and stereo candy-wrapper crinkling. */
  S.scatter = function (big) {
    if (!S.on || !S.ready || !gate('scatter', 200)) return;
    var t = ctx.currentTime;
    if (S.asmr) {
      var ok1 = playClip(['brush1'], { t: t, rate: 1.0 - big * 0.12, gain: 0.55, lp: 4500, pan: -0.35 });
      var ok2 = playClip(['crinkle1', 'crinkle2'], { t: t + 0.04, rate: 0.96, gain: 0.62, pan: 0.45 });
      if (!ok1 && !ok2) {
        cloud(t, 20, 0.38, 1800, 6800, 4.0, 0.16, 0.018, 0);
      }
      return;
    }
    tone(t, 'sawtooth', 300 - big * 120, 70, 0.26, 0.01, 0.42, 0);
    cloud(t + 0.03, 20, 0.42, 900, 4200, 4, 0.22, 0.026, -0.3);
    cloud(t + 0.09, 16, 0.38, 700, 3400, 4, 0.18, 0.026, 0.35);
  };

  /* SMALL LIQUID: filled sweets and the puddles they spill. Keep this short
     and quiet; the full-size recorded splash belongs to lakeSplash below. */
  S.splash = function (big) {
    if (!S.on || !S.ready || !gate('splash', 70)) return;
    /* Small filled sweets and their puddles use a modest synthesized spill.
       The recorded, full-sized water splash is reserved for the lake. */
    var useAsmr = S.asmr;
    var t = ctx.currentTime;
    var x = useAsmr ? rnd(-0.55, 0.55) : rnd(-0.4, 0.4);
    if (useAsmr) {
      /* A cup spill is a small pour, never the lake's full-sized splash. */
      if (!playClip(['ice1', 'ice2'], {
        t: t, rate: (1.04 - big * 0.16) * rnd(0.95, 1.05),
        gain: 0.48, lp: 4200, pan: x
      })) {
        /* decoded clip not ready: keep going below with the small synth spill */
      } else {
        return;
      }
    }
    var src = ctx.createBufferSource();
    src.buffer = noise;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(2600 * (0.6 + (1 - big) * 0.6), t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.24 + big * 0.2);
    var g = ctx.createGain();
    env(g, t, 0.40 + big * 0.2, 0.012, 0.26 + big * 0.22);
    src.connect(bp); bp.connect(g); g.connect(at(x));
    src.start(t, rnd(0, 1.5));
    src.stop(t + 0.6 + big);
    var n = 2 + Math.round(big * 2);
    for (var i = 0; i < n; i++) {
      var ta = t + 0.02 + i * rnd(0.035, 0.09);
      var f = rnd(150, 420) * (1 - big * 0.4);
      tone(ta, 'sine', f, f * rnd(1.8, 3.2), 0.16, 0.006, 0.07,
           x + rnd(-0.2, 0.2));
    }
  };

  /* A lake is the only thing that gets the large recorded water splash.
     Separate method and gate make it impossible for teacups/spills to
     trigger the big-pool sound path. */
  S.lakeSplash = function (big) {
    if (!S.on || !S.ready || !gate('lakeSplash', 420)) return;
    var t = ctx.currentTime;
    var x = rnd(-0.35, 0.35);
    if (S.asmr || NORMAL_USE_ASMR.water) {
      if (playClip(['iceSplash'], {
        t: t, rate: (1.02 - big * 0.10) * rnd(0.97, 1.03),
        gain: 0.88, lp: 6200, pan: x
      })) return;
    }
    /* Broad, long cascade plus a low glug. Clearly larger than a small spill. */
    var src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.72;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.72;
    bp.frequency.setValueAtTime(1900, t);
    bp.frequency.exponentialRampToValueAtTime(240, t + 0.78);
    var g = ctx.createGain();
    env(g, t, 0.72, 0.025, 0.82);
    src.connect(bp); bp.connect(g); g.connect(at(x));
    src.start(t, rnd(0, 0.7));
    src.stop(t + 1.0);
    tone(t + 0.08, 'sine', 210, 65, 0.32, 0.012, 0.48, x);
    cloud(t + 0.16, 18, 0.42, 500, 2600, 1.5, 0.13, 0.08, x);
  };

  /* Standing in a lake. One looping bed, opened and closed by `level`:
     0 is out of the water and 1 is tearing across it. In ASMR mode it loops
     a real stirring-ice-in-water recording and adds occasional stereo ice clinks. */
  S.wade = function (level) {
    if (!S.ready || !S.on) return;
    var useAsmr = S.asmr || NORMAL_USE_ASMR.water;
    var normLevel = useAsmr ? 0 : level;
    var asmrLevel = useAsmr ? level : 0;

    if (normLevel > 0 && !bed) {
      bed = ctx.createBufferSource();
      bed.buffer = noise;
      bed.loop = true;
      bedBP = ctx.createBiquadFilter();
      bedBP.type = 'bandpass';
      bedBP.frequency.value = 620;
      bedBP.Q.value = 0.7;
      bedLP = ctx.createBiquadFilter();
      bedLP.type = 'lowpass';
      bedLP.frequency.value = 2000;
      bedGain = ctx.createGain();
      bedGain.gain.value = 0.0001;
      bed.connect(bedBP); bedBP.connect(bedLP); bedLP.connect(bedGain);
      bedGain.connect(mix);
      bed.start(ctx.currentTime);
    }

    if (asmrLevel > 0 && !asmrBed && asmrBufs.iceLoop) {
      asmrBed = ctx.createBufferSource();
      asmrBed.buffer = asmrBufs.iceLoop;
      asmrBed.loop = true;
      asmrBedLP = ctx.createBiquadFilter();
      asmrBedLP.type = 'lowpass';
      asmrBedLP.frequency.value = 3200;
      asmrBedGain = ctx.createGain();
      asmrBedGain.gain.value = 0.0001;
      asmrBed.connect(asmrBedLP); asmrBedLP.connect(asmrBedGain);
      asmrBedGain.connect(mix);
      asmrBed.start(ctx.currentTime);
    }

    if (asmrLevel > 0.25) {
      var now = global.performance ? performance.now() : Date.now();
      if (now >= iceSoupAt) {
        iceSoupAt = now + rnd(700, 1400) * (1.2 - 0.4 * asmrLevel);
        playClip(['ice1', 'ice2'], {
          t: ctx.currentTime + 0.01,
          rate: rnd(0.90, 1.10),
          gain: 0.22 + asmrLevel * 0.16,
          lp: 5400,
          pan: rnd(-0.68, 0.68)
        });
      }
    }

    var t = ctx.currentTime;
    if (bed && !(bedAt >= 0 && Math.abs(normLevel - bedAt) < 0.03 &&
                 (normLevel > 0) === (bedAt > 0))) {
      bedAt = normLevel;
      var want = normLevel <= 0 ? 0.0001 : 0.05 + normLevel * 0.22;
      bedGain.gain.cancelScheduledValues(t);
      bedGain.gain.setValueAtTime(Math.max(0.0001, bedGain.gain.value), t);
      bedGain.gain.linearRampToValueAtTime(want, t + 0.12);
      bedBP.frequency.setTargetAtTime(520 + normLevel * 900, t, 0.15);
      bedLP.frequency.setTargetAtTime(2000, t, 0.12);
    }

    if (asmrBed && !(asmrBedAt >= 0 && Math.abs(asmrLevel - asmrBedAt) < 0.03 &&
                     (asmrLevel > 0) === (asmrBedAt > 0))) {
      asmrBedAt = asmrLevel;
      var awant = asmrLevel <= 0 ? 0.0001 : 0.12 + asmrLevel * 0.42;
      asmrBedGain.gain.cancelScheduledValues(t);
      asmrBedGain.gain.setValueAtTime(Math.max(0.0001, asmrBedGain.gain.value), t);
      asmrBedGain.gain.linearRampToValueAtTime(awant, t + 0.14);
      asmrBedLP.frequency.setTargetAtTime(2200 + asmrLevel * 2800, t, 0.15);
    }
  };

  S.chime = function (step) {
    if (!S.on || !S.ready || !gate('chime', 400)) return;
    var t = ctx.currentTime;
    if (S.asmr) {
      /* acoustic kalimba triad in its natural warm register */
      var base = step % 12;
      if (base > 6) base -= 12;
      [0, 4, 7].forEach(function (semi, k) {
        playClip(['kalimba'], {
          t: t + k * 0.095,
          rate: Math.pow(2, (base + semi) / 12),
          gain: 0.48,
          pan: (k - 1) * 0.45
        });
      });
      return;
    }
    /* a major triad walking up, a semitone higher each rung */
    var root = 392 * Math.pow(2, (step % 12) / 12);
    [0, 4, 7].forEach(function (semi, k) {
      tone(t + k * 0.075, 'triangle', root * Math.pow(2, semi / 12),
        root * Math.pow(2, semi / 12), 0.17, 0.008, 0.3, (k - 1) * 0.3);
    });
  };

  /* Quick tactile sampler when ASMR mode is switched on in the balls menu. */
  S.preview = function () {
    if (!S.on || !S.ready || !S.asmr || !gate('preview', 140)) return;
    if (!asmrBufs.tap1) { previewPending = true; return; }
    var t = ctx.currentTime + 0.01;
    playClip(['tap1', 'tap2'], { t: t, rate: 1.0, gain: 0.46, pan: -0.55 });
    playClip(['tap2', 'tap3'], { t: t + 0.09, rate: 1.04, gain: 0.38, pan: 0.55 });
    playClip(['crinkle1'], { t: t + 0.18, rate: 1.0, gain: 0.42, hold: 0.32, pan: 0 });
  };

  global.RS = S;
})(typeof window !== 'undefined' ? window : globalThis);
