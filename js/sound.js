/* Roll 3D - noises, synthesised. No files, so index.html still works from a
   double-click and the whole thing stays four hundred kilobytes of text.

   A crunch is a burst of band-passed noise with a very fast attack and a
   short decay, plus a low thump underneath for weight. Bigger things crack
   lower and ring longer, which is one subtraction in one place.

   Nothing can sound until the player touches the page - browsers will not
   allow it - so the context is built on the first drag or key press. */
(function (global) {
  'use strict';

  var S = { on: true, ready: false };
  var ctx = null, master = null, noise = null;
  var last = Object.create(null);

  function gate(kind, ms) {
    var t = global.performance ? performance.now() : Date.now();
    if (last[kind] && t - last[kind] < ms) return false;
    last[kind] = t;
    return true;
  }

  S.start = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    var n = Math.floor(ctx.sampleRate * 0.5);
    noise = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = noise.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    S.ready = true;
  };

  S.mute = function (yes) {
    S.on = !yes;
    if (master) master.gain.value = S.on ? 0.55 : 0;
    return S.on;
  };

  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function burst(t, freq, q, peak, decay) {
    var src = ctx.createBufferSource();
    src.buffer = noise;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = q;
    var g = ctx.createGain();
    env(g, t, peak, 0.005, decay);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t);
    src.stop(t + 0.005 + decay + 0.05);
  }

  function tone(t, type, f0, f1, peak, attack, decay) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + attack + decay);
    var g = ctx.createGain();
    env(g, t, peak, attack, decay);
    o.connect(g); g.connect(master);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  /* big: 0 for a meringue, 1 for a tower */
  S.crunch = function (big) {
    if (!S.on || !S.ready || !gate('crunch', 45)) return;
    var t = ctx.currentTime;
    burst(t, 3000 - big * 2200, 0.7, 0.85, 0.14 + big * 0.26);
    burst(t + 0.02, 1500 - big * 1100, 1.4, 0.45, 0.10 + big * 0.18);
    tone(t, 'sine', 180 - big * 110, 60 - big * 30, 0.5, 0.004, 0.16 + big * 0.2);
  };

  S.pop = function (big) {
    if (!S.on || !S.ready || !gate('pop', 28)) return;
    var t = ctx.currentTime;
    var f = 340 + (1 - big) * 620;
    tone(t, 'triangle', f, f * 1.7, 0.1, 0.004, 0.07);
  };

  S.thud = function (big) {
    if (!S.on || !S.ready || !gate('thud', 70)) return;
    var t = ctx.currentTime;
    tone(t, 'sine', 150 - big * 90, 48, 0.55, 0.006, 0.26 + big * 0.2);
    burst(t, 420, 0.5, 0.2, 0.12);
  };

  S.bonk = function () {
    if (!S.on || !S.ready || !gate('bonk', 180)) return;
    var t = ctx.currentTime;
    tone(t, 'sine', 118, 92, 0.3, 0.005, 0.1);
  };

  /* Coming apart: a downward scrape, the opposite shape to the chime. */
  S.scatter = function (big) {
    if (!S.on || !S.ready || !gate('scatter', 200)) return;
    var t = ctx.currentTime;
    burst(t, 1700, 0.5, 0.6, 0.30);
    tone(t, 'sawtooth', 300 - big * 120, 70, 0.30, 0.01, 0.42);
    tone(t + 0.06, 'triangle', 220, 90, 0.16, 0.01, 0.3);
  };

  S.chime = function (step) {
    if (!S.on || !S.ready || !gate('chime', 400)) return;
    var t = ctx.currentTime;
    /* a major triad walking up, a semitone higher each rung */
    var root = 392 * Math.pow(2, (step % 12) / 12);
    [0, 4, 7].forEach(function (semi, k) {
      tone(t + k * 0.075, 'triangle', root * Math.pow(2, semi / 12),
        root * Math.pow(2, semi / 12), 0.17, 0.008, 0.3);
    });
  };

  global.RS = S;
})(typeof window !== 'undefined' ? window : globalThis);
