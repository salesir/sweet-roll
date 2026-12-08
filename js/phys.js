/* Roll 3D - rigid bodies, and the rule that decides what happens when the
   ball meets something.

   THE TOPPLE TEST is the point of this file. When the ball strikes a standing
   box, the box either gets absorbed, gets knocked over, or stops the ball
   dead, and which one it is falls out of mechanics rather than a size table.

   A box of base half-width W and height H, mass m, is tipped about its far
   bottom edge. Its centre of mass sits at height H/2 and at horizontal
   distance W from that edge, so toppling has to raise it to the pivot
   distance d = sqrt(W^2 + (H/2)^2):

       energy needed    dE = m g (d - H/2)

   The ball arrives with momentum M*vn along the contact normal and delivers
   it at the height where it touches, z. A horizontal impulse J at height z
   about a ground-level edge is an angular impulse L = J z, and the box turns
   about that edge with moment of inertia I = m((2W)^2 + H^2)/12 + m d^2:

       energy given     E = L^2 / (2 I)

   Three things fall out of that, and all three are what the game needs:

   - Mass carries DENSITY, and E/dE goes as M^2/m^2, so a small steel safe is
     immovable while a crate the same size goes over. Exactly the thing that
     was asked for.
   - z is the height the ball touches at, which is its own radius. A small
     ball shoves a wardrobe at ankle height and gets nowhere no matter how
     fast it is going: terrible leverage, and true.
   - M goes as R^3, so E goes as R^6. Growing the ball does not nudge what you
     can topple, it transforms it. That is the whole power fantasy, and it is
     not a curve anybody tuned - it is what the arithmetic says. */
(function (global) {
  'use strict';

  var M = global.RM;
  var P = {};

  P.GRAVITY = 18.0;        // a little above life, the way games always are
  P.RESTITUTION = 0.08;
  /* Below this closing speed a contact is not a bounce, it is just resting.
     Without the exception a box sitting on the floor micro-bounces for ever:
     gravity pulls it down a sliver each step, restitution throws it back up,
     and on the steps it is airborne there is no contact and therefore no
     friction at all. A crate crept two and a half metres across a flat floor
     in forty-five seconds and was still going. */
  P.REST_SLOP = 1.0;
  /* High, and deliberately so. At 0.42 a third of all knocked-over boxes
     were still sliding when the test gave up after thirty seconds; at 0.8
     every one of them comes to rest, half of them inside two seconds. Rubber
     on asphalt is around here in any case. */
  P.FRICTION = 0.8;
  /* Penetration is removed by biasing the contact impulse, not by moving the
     body. Teleporting it out of the floor each step leaves its velocity
     untouched, so it falls straight back in: the box hovers, bobbing a
     fraction of a millimetre, and spends half of every cycle airborne where
     there is no contact and so no friction to slow it down. */
  P.ANG_DAMP = 0.99;       // per second; tumbling loses almost nothing to air
  P.BAUMGARTE = 0.18;
  P.PEN_SLOP = 0.0010;
  /* The bias is a velocity invented to undo overlap, so it is energy from
     nowhere. A box that lands hard buries a corner deep in one step, and an
     unclamped bias then launches it back out with more than it arrived with.
     Capping it keeps the correction a correction. */
  P.MAX_BIAS = 1.6;
  P.SLEEP_DIST = 0.02;     // net travel over the window, as a fraction of size
  P.SLEEP_TURN = 0.05;     // net turn over the window, radians
  P.SLEEP_FRAMES = 26;     // the window
  P.MAX_BODIES = 160;

  /* ---------- a box ---------- */

  function Body() {
    this.p = M.v3(0, 0, 0);
    this.q = M.quat();
    this.v = M.v3(0, 0, 0);
    this.w = M.v3(0, 0, 0);
    this.h = M.v3(1, 1, 1);     // half extents
    this.density = 1;
    this.mass = 1;
    this.invMass = 1;
    this.ii = M.v3(1, 1, 1);    // inverse inertia, body axes, diagonal
    this.live = false;          // a free rigid body right now
    this.asleep = false;
    this.still = 0;
    this.lastP = M.v3(0, 0, 0);
    this.lastQ = M.quat();
    this.acc = new Float64Array(8);   // normal impulse per corner, this step
    this.tier = 0;
    this.kind = 0;
    this.bump = 0;              // one blocked hit per bump, not per frame
    this.grind = 0;             // separate refusals in a row, for the jam way out
    this.gt = 0;                // seconds left in which the next one still counts
    this.fallen = false;        // has been knocked over at least once
    this.piece = false;
    /* Gravity, as a multiple. Crumbs get more of it than the world does -
       see SHARD_G in world.js for why. Pooled, so World.take resets it. */
    this.gmul = 1;
    this.gone = false;   /* marked for eviction by the generator */
    this.gmark = 0;      /* placement-grid visit stamp */
    this.dead = false;   /* evicted, but still in the grid until rebuilt */
    this.skin = 0;
    /* how much of its bounding box the shape is; 1 for a shard */
    this.fill = 1;       /* which flavour of its rung this one wears */         // a shard off something bigger
    this.flash = 0;             // freshly broken, drawn bright for a moment
    this.mine = false;          // knocked off the ball: was yours, will be again
    this.cool = 0;              // seconds until it can be picked up
  }

  Body.prototype.setBox = function (hx, hy, hz, density) {
    this.h[0] = hx; this.h[1] = hy; this.h[2] = hz;
    this.density = density;
    var m = 8 * hx * hy * hz * density;
    this.mass = m;
    this.invMass = 1 / m;
    var a = 2 * hx, b = 2 * hy, c = 2 * hz;
    /* principal moments of a solid box */
    var ix = m * (b * b + c * c) / 12;
    var iy = m * (a * a + c * c) / 12;
    var iz = m * (a * a + b * b) / 12;
    this.ii[0] = 1 / ix; this.ii[1] = 1 / iy; this.ii[2] = 1 / iz;
    return this;
  };

  P.Body = Body;

  /* world-space inverse inertia applied to a vector, without ever forming the
     matrix: rotate into body axes, scale by the diagonal, rotate back */
  var _a = M.v3(), _b = M.v3();
  P.applyIinv = function (out, body, u) {
    M.qConjRot(_a, body.q, u);
    _a[0] *= body.ii[0]; _a[1] *= body.ii[1]; _a[2] *= body.ii[2];
    return M.qRot(out, body.q, _a);
  };

  /* ---------- the topple test ---------- */

  /* Fills `out` with the energy ratio and the quantities needed to act on it:
     1 or more means it goes over. nx,nz is the horizontal push direction, vn
     the closing speed along it, zContact the height the ball touches at. */
  P.topple = function (out, box, nx, nz, vn, zContact, ballMass) {
    out.ratio = 0;
    if (vn <= 0) return out;

    /* Half-width of the support along the push, summed over all three local
       axes so it stays right for a box that has already been knocked onto a
       side, and the vertical extent taken as twice the centre-of-mass height,
       which is exact for anything resting on a face however it is turned. */
    var q = box.q, W = 0, i;
    for (i = 0; i < 3; i++) {
      M.set3(_a, i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0);
      M.qRot(_b, q, _a);
      W += Math.abs(_b[0] * nx + _b[2] * nz) * box.h[i];
    }
    if (W < 1e-6) W = 1e-6;

    var H = 2 * box.p[1];
    var halfH = H * 0.5;
    var d = Math.sqrt(W * W + halfH * halfH);
    var m = box.mass;

    /* Something lying flat enough is already past its own balance point and
       needs no lifting at all. Give it a floor rather than an early exit:
       bailing out with a verdict but no numbers left applyTopple reading
       undefined fields, and the body's velocity went to NaN. */
    var rise = Math.max(d - halfH, d * 1e-4);
    var need = m * P.GRAVITY * rise;
    if (H < 1e-6) {
      out.ratio = 99; out.W = W; out.H = 1e-6;
      out.Ipivot = m * d * d + 1e-9; out.need = need; out.L = 0;
      return out;
    }

    var z = Math.min(zContact, H);
    var J = ballMass * vn;
    var L = J * z;
    var Icm = m * (4 * W * W + H * H) / 12;
    var Ipivot = Icm + m * d * d;

    out.ratio = (L * L) / (2 * Ipivot) / need;
    out.W = W; out.H = H; out.Ipivot = Ipivot; out.L = L; out.need = need;
    return out;
  };

  /* Act on that verdict.

     The decision rule and the response have to be the same piece of physics.
     Handing the box a plain linear impulse at the height of the contact does
     NOT reproduce it: a shove through a box's own centre of mass makes no
     torque at all about that centre, so the box slides away intact however
     hard it is hit - the first version of this file could not topple a cube
     at any impulse whatsoever, while the formula happily said it would.

     The formula's premise is that the far bottom edge stays put and the box
     turns about it, so that is what gets applied: the whole body is set
     rotating about that edge at the angular rate the energy accounting says.
     Gravity takes it from there, and decides on its own whether it carries
     over the balance point or rocks back. */
  /* The ideal pivot in the formula is frictionless and never sinks into the
     floor. A real one does both, and for a tall nearly-balanced object the
     margin it has to clear is so slender that the losses decide the outcome:
     measured against the integrator, a slim post needed about three and a
     half times the ideal energy before it actually went over, while a cube
     needed slightly less than one.

     Rather than pretend the formula is exact, the response spends at least
     enough to clear the balance point against those losses. A strike that
     carries more than that keeps all of it and the thing goes flying. So the
     gate decides IF, and what follows always matches the verdict. */
  P.TOPPLE_PUSH = 3.5;

  var _ax = M.v3(), _rp = M.v3(), _vc = M.v3();
  P.applyTopple = function (box, nx, nz, t) {
    var axx = nz, axz = -nx;              // horizontal, across the push
    var energy = Math.max(t.ratio * t.need, t.need * P.TOPPLE_PUSH);
    var om = Math.sqrt(2 * energy / t.Ipivot);
    _ax[0] = axx * om; _ax[1] = 0; _ax[2] = axz * om;

    /* centre of mass relative to the pivot edge at ground level */
    _rp[0] = -nx * t.W; _rp[1] = t.H * 0.5; _rp[2] = -nz * t.W;
    M.cross3(_vc, _ax, _rp);

    box.v[0] += _vc[0]; box.v[1] += _vc[1]; box.v[2] += _vc[2];
    box.w[0] += _ax[0]; box.w[1] += _ax[1]; box.w[2] += _ax[2];
    box.live = true; box.fallen = true;
    P.wake(box);
  };

  /* ---------- the crunch test ---------- */

  /* Hard candy does not tip over. It breaks.

     Breaking something costs energy in proportion to the NEW SURFACE it
     makes, at a toughness per square metre that is a property of the stuff
     itself - brittle honeycomb is cheap to shatter, a gobstopper is not.
     Cutting a box into nx*ny*nz pieces opens (nx-1) planes of area 4*hy*hz,
     and so on round the axes:

         A = 4[ (nx-1) hy hz + (ny-1) hx hz + (nz-1) hx hy ]
         energy needed   dE = toughness * A
         energy given    E  = 1/2 M vn^2

     Two things fall out of that, and both are worth having:

     - A big slab of the same candy takes more to break than a small one,
       because there is more area to open. Size resists directly, which is
       the one thing a flat "is it breakable" table could never say.
     - The pieces have to be small enough for the ball to swallow, so a SMALL
       ball has to cut the same object into MORE of them - more planes, more
       area, more energy. Growing does not merely let you break bigger
       things, it lets you break the same thing more cheaply. Nobody tuned
       that; it is what the area sum says.

     A toughness here is a few hundred to a few thousand J/m^2. Real food
     fracture energies sit in that band once the plastic work around the
     crack is counted, though the honest reason these are at the top of it is
     that the ball keeps most of its energy in a glancing hit. */

  P.PIECE_MIN = 0.20;      // do not cut below this share of the ball's radius
  P.PIECE_MAX = 8;         // pieces from one hit, at most

  /* How the box wants to be cut so the pieces can be eaten. Writes n[0..2]. */
  P.cuts = function (out, box, target) {
    var i, n = [1, 1, 1];
    if (!(target > 1e-6)) target = 1e-6;
    for (i = 0; i < 3; i++) {
      /* ceil, not round: anything wider than a mouthful has to be cut at
         all, or there is a band of sizes too big to swallow and too small to
         break where the ball can do nothing whatever */
      n[i] = Math.max(1, Math.min(3, Math.ceil(2 * box.h[i] / target - 1e-9)));
    }
    /* trim the finest axis back while there are too many pieces */
    while (n[0] * n[1] * n[2] > P.PIECE_MAX) {
      var worst = 0;
      for (i = 1; i < 3; i++) if (n[i] > n[worst]) worst = i;
      if (n[worst] <= 1) break;
      n[worst]--;
    }
    out[0] = n[0]; out[1] = n[1]; out[2] = n[2];
    return out;
  };

  var _cn = [1, 1, 1];
  P.crunch = function (out, box, vn, ballMass, target, toughness) {
    out.ratio = 0; out.area = 0; out.need = 0; out.have = 0;
    out.nx = 1; out.ny = 1; out.nz = 1;
    if (!(toughness > 0) || vn <= 0) return out;

    P.cuts(_cn, box, target);
    if (_cn[0] * _cn[1] * _cn[2] < 2) return out;

    /* Refuse to make crumbs smaller than the floor - but only on an axis
       actually being cut. Checking every axis meant one thin dimension
       vetoed the whole break: a pane of candy glass 2.4m across and 22cm
       thick could not be shattered at any size, because 22cm was under the
       floor for a ball big enough to be cutting it. */
    for (var i = 0; i < 3; i++) {
      if (_cn[i] > 1 && 2 * box.h[i] / _cn[i] < target * P.PIECE_MIN) return out;
    }

    var h = box.h;
    var area = 4 * ((_cn[0] - 1) * h[1] * h[2] +
                    (_cn[1] - 1) * h[0] * h[2] +
                    (_cn[2] - 1) * h[0] * h[1]);
    var need = toughness * area;
    var have = 0.5 * ballMass * vn * vn;
    out.area = area; out.need = need; out.have = have;
    out.ratio = need > 1e-9 ? have / need : 0;
    out.nx = _cn[0]; out.ny = _cn[1]; out.nz = _cn[2];
    return out;
  };

  /* ---------- ball against an oriented box ---------- */

  var _loc = M.v3(), _cl = M.v3(), _wd = M.v3(), _tmp = M.v3();

  /* Closest point on the box to the ball centre, and the separation. */
  P.ballBox = function (box, bp, R, out) {
    M.sub3(_tmp, bp, box.p);
    M.qConjRot(_loc, box.q, _tmp);
    var cx = M.clamp(_loc[0], -box.h[0], box.h[0]);
    var cy = M.clamp(_loc[1], -box.h[1], box.h[1]);
    var cz = M.clamp(_loc[2], -box.h[2], box.h[2]);
    M.set3(_cl, cx, cy, cz);
    M.sub3(_tmp, _loc, _cl);
    var d2 = M.dot3(_tmp, _tmp);
    if (d2 > R * R) return false;

    var d = Math.sqrt(d2);
    if (d < 1e-7) {
      /* centre inside the box: push out along the shallowest face */
      var px = box.h[0] - Math.abs(_loc[0]);
      var py = box.h[1] - Math.abs(_loc[1]);
      var pz = box.h[2] - Math.abs(_loc[2]);
      if (px <= py && px <= pz) M.set3(_tmp, _loc[0] < 0 ? -1 : 1, 0, 0);
      else if (py <= pz) M.set3(_tmp, 0, _loc[1] < 0 ? -1 : 1, 0);
      else M.set3(_tmp, 0, 0, _loc[2] < 0 ? -1 : 1);
      d = 0;
    } else {
      M.scale3(_tmp, _tmp, 1 / d);
    }
    M.qRot(out.n, box.q, _tmp);          // normal, box -> ball
    M.qRot(_wd, box.q, _cl);
    M.add3(out.point, box.p, _wd);       // contact point in the world
    out.depth = R - d;
    return true;
  };

  /* ---------- impulses ---------- */

  var _r = M.v3(), _rn = M.v3(), _t1 = M.v3(), _t2 = M.v3(), _vp = M.v3();

  P.applyImpulse = function (b, jx, jy, jz, px, py, pz) {
    b.v[0] += jx * b.invMass;
    b.v[1] += jy * b.invMass;
    b.v[2] += jz * b.invMass;
    _r[0] = px - b.p[0]; _r[1] = py - b.p[1]; _r[2] = pz - b.p[2];
    _t1[0] = _r[1] * jz - _r[2] * jy;
    _t1[1] = _r[2] * jx - _r[0] * jz;
    _t1[2] = _r[0] * jy - _r[1] * jx;
    P.applyIinv(_t2, b, _t1);
    b.w[0] += _t2[0]; b.w[1] += _t2[1]; b.w[2] += _t2[2];
  };

  /* Waking is deliberate, never a side effect of being pushed. The ground
     pushes back on a resting box every single step, and when applyImpulse
     cleared the settle counter that was enough to keep every body in the
     world awake for ever - the counter could not get past 1. */
  P.wake = function (b) {
    b.asleep = false;
    b.still = 0;
    M.set3(b.lastP, b.p[0], b.p[1], b.p[2]);
    b.lastQ[0] = b.q[0]; b.lastQ[1] = b.q[1];
    b.lastQ[2] = b.q[2]; b.lastQ[3] = b.q[3];
  };

  /* effective mass along a direction at a point: 1/m + n . ((Iinv (r x n)) x r) */
  function effMass(b, nx, ny, nz, rx, ry, rz) {
    _rn[0] = ry * nz - rz * ny;
    _rn[1] = rz * nx - rx * nz;
    _rn[2] = rx * ny - ry * nx;
    P.applyIinv(_t2, b, _rn);
    var cx = _t2[1] * rz - _t2[2] * ry;
    var cy = _t2[2] * rx - _t2[0] * rz;
    var cz = _t2[0] * ry - _t2[1] * rx;
    return b.invMass + (nx * cx + ny * cy + nz * cz);
  }
  P.effMass = effMass;

  /* ---------- the ground ---------- */

  var CORNER = [
    [-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]
  ];
  var _c = M.v3(), _cw = M.v3();

  /* A box landing flat rests on four corners at once, and they are not
     independent: an impulse at one changes the velocity at the other three.
     A single sweep leaves the manifold unsolved, so the box sags into the
     floor and the leftover error comes out as jitter. Several sweeps let the
     corners agree with each other.

     Friction is clamped against the normal impulse ACCUMULATED over all the
     sweeps, not against the increment from the current one. That distinction
     is the whole difference between a box that stops and a box that does not:
     after the first sweep the contact is nearly solved, so each later sweep
     contributes almost no normal impulse, and a friction cone built on that
     increment is a cone of almost zero width. Boxes slid across a flat floor
     for fifty seconds and were still going when the test gave up. */
  P.CONTACT_ITERS = 6;

  P.groundContacts = function (b, dt) {
    var k, hit = 0;
    for (k = 0; k < 8; k++) b.acc[k] = 0;

    for (var iter = 0; iter < P.CONTACT_ITERS; iter++) {
      hit = 0;
      for (k = 0; k < 8; k++) {
        var cc = CORNER[k];
        M.set3(_c, cc[0] * b.h[0], cc[1] * b.h[1], cc[2] * b.h[2]);
        M.qRot(_cw, b.q, _c);
        var wy = b.p[1] + _cw[1];
        if (wy > 0) continue;
        hit++;

        var rx = _cw[0], ry = _cw[1], rz = _cw[2];
        var vn = b.v[1] + b.w[2] * rx - b.w[0] * rz;

        var pen = -wy;
        var bias = pen > P.PEN_SLOP ? (P.BAUMGARTE / dt) * (pen - P.PEN_SLOP) : 0;
        if (bias > P.MAX_BIAS) bias = P.MAX_BIAS;
        if (vn >= 0 && bias <= 0) continue;

        var em = effMass(b, 0, 1, 0, rx, ry, rz);
        var e = (-vn > P.REST_SLOP) ? P.RESTITUTION : 0;
        var jRaw = -(1 + e) * vn / em;
        if (jRaw < 0) jRaw = 0;
        var j = jRaw + bias / em;
        b.acc[k] += jRaw;
        P.applyImpulse(b, 0, j, 0, b.p[0] + rx, b.p[1] + ry, b.p[2] + rz);
      }
      if (!hit) break;
    }

    /* How much normal force the body must be carrying if it is standing
       still: its own weight, shared over the corners that are touching.

       Friction is clamped to the normal impulse, and at rest the MEASURED
       normal impulse is zero. A resting body sinks until the penetration
       bias exactly cancels one step of gravity - six millimetres down, for
       the shard that found this - and at that depth the closing speed is
       nil, so jRaw is nil, so the cap is nil, and there is no friction
       whatsoever. The shard crept across the floor at a centimetre a second
       for ever and never got to sleep.
       
       The bias cannot be spent on friction: it is a velocity invented to
       undo overlap, and a body that lands hard would brake on energy it
       never had. The weight is the honest figure - it is the normal force
       Coulomb friction is about - so the cap is whichever is larger. */
    var nsup = 0;
    for (k = 0; k < 8; k++) {
      var c1 = CORNER[k];
      M.set3(_c, c1[0] * b.h[0], c1[1] * b.h[1], c1[2] * b.h[2]);
      M.qRot(_cw, b.q, _c);
      if (b.acc[k] > 0 || b.p[1] + _cw[1] <= 0) nsup++;
    }
    var support = nsup ? (b.mass * P.GRAVITY * dt) / nsup : 0;

    for (k = 0; k < 8; k++) {
      var c2 = CORNER[k];
      M.set3(_c, c2[0] * b.h[0], c2[1] * b.h[1], c2[2] * b.h[2]);
      M.qRot(_cw, b.q, _c);
      if (b.acc[k] <= 0 && b.p[1] + _cw[1] > 0) continue;
      var ax = _cw[0], ay = _cw[1], az = _cw[2];
      var vx = b.v[0] + b.w[1] * az - b.w[2] * ay;
      var vz = b.v[2] + b.w[0] * ay - b.w[1] * ax;
      var tl = Math.sqrt(vx * vx + vz * vz);
      if (tl < 1e-7) continue;
      var tx = -vx / tl, tz = -vz / tl;
      var emt = effMass(b, tx, 0, tz, ax, ay, az);
      var jt = tl / emt;
      var cap = P.FRICTION * Math.max(b.acc[k], support);
      if (jt > cap) jt = cap;
      P.applyImpulse(b, tx * jt, 0, tz * jt, b.p[0] + ax, b.p[1] + ay, b.p[2] + az);
    }
    return hit;
  };

  /* ---------- stepping ---------- */

  P.stepBody = function (b, dt) {
    if (b.asleep) { M.set3(b.v, 0, 0, 0); M.set3(b.w, 0, 0, 0); return; }

    b.v[1] -= P.GRAVITY * b.gmul * dt;
    var damp = Math.pow(P.ANG_DAMP, dt);
    b.w[0] *= damp; b.w[1] *= damp; b.w[2] *= damp;

    b.p[0] += b.v[0] * dt;
    b.p[1] += b.v[1] * dt;
    b.p[2] += b.v[2] * dt;
    M.qIntegrate(b.q, b.w, dt);

    P.groundContacts(b, dt);

    /* Settled is judged over a WINDOW, by how far the body actually got and
       how far round it actually turned - never by how slow it looks right
       now. A box resting on the floor is in a permanent argument with the
       contact solver: it sags under gravity, gets pushed back, and repeats,
       so its speed never reaches zero and a velocity test keeps it awake for
       ever. Over a fifth of a second it goes precisely nowhere, and that is
       the thing worth measuring. */
    if (++b.still >= P.SLEEP_FRAMES) {
      var dx = b.p[0] - b.lastP[0];
      var dy = b.p[1] - b.lastP[1];
      var dz = b.p[2] - b.lastP[2];
      var moved = Math.sqrt(dx * dx + dy * dy + dz * dz);
      var qd = Math.abs(b.q[0] * b.lastQ[0] + b.q[1] * b.lastQ[1] +
                        b.q[2] * b.lastQ[2] + b.q[3] * b.lastQ[3]);
      var turned = 2 * Math.acos(M.clamp(qd, -1, 1));
      var scale = Math.max(b.h[0], b.h[1], b.h[2]);
      if (moved < P.SLEEP_DIST * scale && turned < P.SLEEP_TURN) {
        b.asleep = true;
        M.set3(b.v, 0, 0, 0);
        M.set3(b.w, 0, 0, 0);
      }
      b.still = 0;
      M.set3(b.lastP, b.p[0], b.p[1], b.p[2]);
      b.lastQ[0] = b.q[0]; b.lastQ[1] = b.q[1];
      b.lastQ[2] = b.q[2]; b.lastQ[3] = b.q[3];
    }
  };

  global.RP = P;
})(typeof window !== 'undefined' ? window : globalThis);
