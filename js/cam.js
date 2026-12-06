/* Roll 3D - the camera rig, and why it is a file of its own.

   THE BUG THIS FILE EXISTS TO KILL. Steering used to be read in the camera's
   frame - push away from yourself and the ball goes away from you - while the
   camera's yaw chased the ball's direction of travel. That is a closed loop.
   Hold a direction that is not dead ahead and there is no equilibrium at all:
   the velocity turns towards camera+offset, the camera turns towards the
   velocity, and the pair rotate for ever at roughly offset/(tau_cam+tau_vel),
   which for a sideways push is about 110 degrees a second. It was worst in
   the first moment because the DIRECTION of a near-zero velocity vector slews
   fastest - a small push swings it right round - so starting to move spun the
   world, and once up to speed the same rotation read as ordinary cornering.

   The fix is to split the yaw in two:

     ctrlYaw   the frame input is read in. RIGID. Nothing the ball does moves
               it; only the player, with the turn keys.
     sway      a cosmetic lean into the corner, bounded to SWAY_MAX and
               reached by a smoothing filter, so it cannot wind up.

   The renderer looks along ctrlYaw + sway; steering uses ctrlYaw alone. With
   the control frame constant there is no loop to go round, so up the screen
   is the same world direction for ever, and the camera still leans into
   turns, which was the only part worth keeping. */
(function (global) {
  'use strict';

  var C = {};

  C.SWAY_MAX = 0.16;   // radians of lean, hard limit
  C.SWAY_RATE = 2.0;   // how fast the lean follows, per second
  C.DIST_R = 7.4;      // camera distance in ball radii -> constant on screen
  C.RISE = 0.56;       // and how high, as a share of that distance
  C.DIST_RATE = 3.0;
  C.TURN = 2.1;        // radians a second when the player turns the view
  C.KICK_FADE = 3.4;

  function Rig() {
    this.ctrlYaw = 0;
    this.sway = 0;
    this.camYaw = 0;
    this.dist = 1;
    this.kick = 0;      // a crunch shakes the camera for a moment
    this.calm = false;  // honour prefers-reduced-motion: no lean, no shake
  }

  Rig.prototype.turn = function (radians) {
    this.ctrlYaw += radians;
    return this;
  };

  Rig.prototype.shake = function (amount) {
    if (this.calm) return this;
    if (amount > this.kick) this.kick = Math.min(1, amount);
    return this;
  };

  /* How fast the ball is going sideways in the control frame, as a share of
     its top speed. This is the only thing the ball tells the camera, and it
     only ever moves a bounded lean. */
  Rig.prototype.lateral = function (ball, topSpeed) {
    if (!(topSpeed > 1e-6)) return 0;
    var c = Math.cos(this.ctrlYaw), s = Math.sin(this.ctrlYaw);
    var lat = (ball.v[0] * c - ball.v[2] * s) / topSpeed;
    return lat < -1 ? -1 : (lat > 1 ? 1 : lat);
  };

  Rig.prototype.update = function (ball, topSpeed, dt, snap) {
    var want = this.calm ? 0 : this.lateral(ball, topSpeed) * C.SWAY_MAX;
    /* a convex step towards a bounded target, so |sway| <= SWAY_MAX always -
       not by tuning, by construction */
    this.sway = snap ? want
      : this.sway + (want - this.sway) * Math.min(1, dt * C.SWAY_RATE);
    this.camYaw = this.ctrlYaw + this.sway;

    var d = ball.r * C.DIST_R;
    this.dist = snap ? d : this.dist + (d - this.dist) * Math.min(1, dt * C.DIST_RATE);

    if (this.kick > 0) this.kick = Math.max(0, this.kick - dt * C.KICK_FADE);
    return this;
  };

  /* Where the camera sits and what it looks at. Writes into the two vectors
     given so it allocates nothing per frame. */
  Rig.prototype.place = function (eye, at, ball) {
    var hx = -Math.sin(this.camYaw), hz = -Math.cos(this.camYaw);
    eye[0] = ball.p[0] + hx * this.dist;
    eye[1] = ball.p[1] + ball.r * 0.4 + this.dist * C.RISE;
    eye[2] = ball.p[2] + hz * this.dist;
    at[0] = ball.p[0];
    at[1] = ball.p[1] + ball.r * 0.15;
    at[2] = ball.p[2];
    return this;
  };

  /* A push on the screen - fx to the right, fz away from you - as a direction
     in the world. ctrlYaw, never camYaw: the lean must not steer. */
  Rig.prototype.toWorld = function (out, fx, fz) {
    var s = Math.sin(this.ctrlYaw), c = Math.cos(this.ctrlYaw);
    out.x = fx * c + fz * s;
    out.z = -fx * s + fz * c;
    return out;
  };

  C.Rig = Rig;
  global.RC = C;
})(typeof window !== 'undefined' ? window : globalThis);
