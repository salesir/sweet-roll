/* Vectors, quaternions and 4x4 matrices. No dependencies, because the whole
   point is that you can double-click index.html and it runs. */
(function (global) {
  'use strict';

  var M = {};
  M.TAU = Math.PI * 2;
  M.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  M.lerp = function (a, b, t) { return a + (b - a) * t; };

  /* ---------- vec3, as three loose numbers or a 3-array ---------- */

  M.v3 = function (x, y, z) { return new Float64Array([x || 0, y || 0, z || 0]); };
  M.set3 = function (o, x, y, z) { o[0] = x; o[1] = y; o[2] = z; return o; };
  M.add3 = function (o, a, b) { o[0] = a[0] + b[0]; o[1] = a[1] + b[1]; o[2] = a[2] + b[2]; return o; };
  M.sub3 = function (o, a, b) { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; };
  M.scale3 = function (o, a, s) { o[0] = a[0] * s; o[1] = a[1] * s; o[2] = a[2] * s; return o; };
  M.dot3 = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
  M.len3 = function (a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); };
  M.cross3 = function (o, a, b) {
    var x = a[1] * b[2] - a[2] * b[1];
    var y = a[2] * b[0] - a[0] * b[2];
    var z = a[0] * b[1] - a[1] * b[0];
    o[0] = x; o[1] = y; o[2] = z; return o;
  };
  M.norm3 = function (o, a) {
    var l = M.len3(a);
    if (l < 1e-12) { o[0] = 0; o[1] = 0; o[2] = 0; return o; }
    return M.scale3(o, a, 1 / l);
  };

  /* ---------- quaternion, stored xyzw ---------- */

  M.quat = function () { return new Float64Array([0, 0, 0, 1]); };

  M.qmul = function (o, a, b) {
    var ax = a[0], ay = a[1], az = a[2], aw = a[3];
    var bx = b[0], by = b[1], bz = b[2], bw = b[3];
    o[0] = aw * bx + ax * bw + ay * bz - az * by;
    o[1] = aw * by - ax * bz + ay * bw + az * bx;
    o[2] = aw * bz + ax * by - ay * bx + az * bw;
    o[3] = aw * bw - ax * bx - ay * by - az * bz;
    return o;
  };

  M.qnorm = function (q) {
    var l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    if (l < 1e-12) { q[0] = 0; q[1] = 0; q[2] = 0; q[3] = 1; return q; }
    q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
    return q;
  };

  M.qAxisAngle = function (o, ax, ay, az, ang) {
    var l = Math.sqrt(ax * ax + ay * ay + az * az);
    if (l < 1e-12) { o[0] = 0; o[1] = 0; o[2] = 0; o[3] = 1; return o; }
    var h = ang * 0.5, s = Math.sin(h) / l;
    o[0] = ax * s; o[1] = ay * s; o[2] = az * s; o[3] = Math.cos(h);
    return o;
  };

  /* Advance an orientation by an angular velocity. dq/dt = 0.5 * w * q, with
     the angular velocity read as a pure quaternion. Renormalised every step,
     because the first-order step drifts off the unit sphere otherwise. */
  var _dq = new Float64Array(4);
  /* The shortest turn that takes +X onto the unit vector d. Used to lay a
     straight piece of tube along a piece of a curve. */
  M.qToX = function (o, dx, dy, dz) {
    var c = dx;                       /* dot(+X, d) */
    if (c > 0.999999) { o[0] = 0; o[1] = 0; o[2] = 0; o[3] = 1; return o; }
    if (c < -0.999999) { o[0] = 0; o[1] = 1; o[2] = 0; o[3] = 0; return o; }
    /* axis = +X cross d, which is (0, -dz, dy) */
    var ax = 0, ay = -dz, az = dy;
    var L = Math.sqrt(ay * ay + az * az) || 1;
    return M.qAxisAngle(o, ax / L, ay / L, az / L, Math.acos(c));
  };

  M.qIntegrate = function (q, w, dt) {
    var hx = w[0] * dt * 0.5, hy = w[1] * dt * 0.5, hz = w[2] * dt * 0.5;
    _dq[0] = hx; _dq[1] = hy; _dq[2] = hz; _dq[3] = 0;
    var ax = _dq[0], ay = _dq[1], az = _dq[2];
    var bx = q[0], by = q[1], bz = q[2], bw = q[3];
    q[0] += ay * bz - az * by + ax * bw;
    q[1] += az * bx - ax * bz + ay * bw;
    q[2] += ax * by - ay * bx + az * bw;
    q[3] += -(ax * bx + ay * by + az * bz);
    return M.qnorm(q);
  };

  /* Rotate a vector by a quaternion: v + 2w(q x v) + 2(q x (q x v)) */
  M.qRot = function (o, q, v) {
    var qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    var vx = v[0], vy = v[1], vz = v[2];
    var tx = 2 * (qy * vz - qz * vy);
    var ty = 2 * (qz * vx - qx * vz);
    var tz = 2 * (qx * vy - qy * vx);
    o[0] = vx + qw * tx + qy * tz - qz * ty;
    o[1] = vy + qw * ty + qz * tx - qx * tz;
    o[2] = vz + qw * tz + qx * ty - qy * tx;
    return o;
  };

  M.qConjRot = function (o, q, v) {
    var qx = -q[0], qy = -q[1], qz = -q[2], qw = q[3];
    var vx = v[0], vy = v[1], vz = v[2];
    var tx = 2 * (qy * vz - qz * vy);
    var ty = 2 * (qz * vx - qx * vz);
    var tz = 2 * (qx * vy - qy * vx);
    o[0] = vx + qw * tx + qy * tz - qz * ty;
    o[1] = vy + qw * ty + qz * tx - qx * tz;
    o[2] = vz + qw * tz + qx * ty - qy * tx;
    return o;
  };

  /* ---------- mat4, column-major to match WebGL ---------- */

  M.mat4 = function () {
    var m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  };

  M.mIdent = function (m) {
    m[0] = 1; m[1] = 0; m[2] = 0; m[3] = 0;
    m[4] = 0; m[5] = 1; m[6] = 0; m[7] = 0;
    m[8] = 0; m[9] = 0; m[10] = 1; m[11] = 0;
    m[12] = 0; m[13] = 0; m[14] = 0; m[15] = 1;
    return m;
  };

  M.mMul = function (o, a, b) {
    var a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    var a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    var a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    var a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    for (var i = 0; i < 4; i++) {
      var b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
      o[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      o[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      o[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      o[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
    return o;
  };

  M.mPerspective = function (o, fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    o[0] = f / aspect; o[1] = 0; o[2] = 0; o[3] = 0;
    o[4] = 0; o[5] = f; o[6] = 0; o[7] = 0;
    o[8] = 0; o[9] = 0; o[10] = (far + near) * nf; o[11] = -1;
    o[12] = 0; o[13] = 0; o[14] = 2 * far * near * nf; o[15] = 0;
    return o;
  };

  M.mLookAt = function (o, eye, at, up) {
    var zx = eye[0] - at[0], zy = eye[1] - at[1], zz = eye[2] - at[2];
    var zl = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    var xx = up[1] * zz - up[2] * zy;
    var xy = up[2] * zx - up[0] * zz;
    var xz = up[0] * zy - up[1] * zx;
    var xl = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    var yx = zy * xz - zz * xy;
    var yy = zz * xx - zx * xz;
    var yz = zx * xy - zy * xx;
    o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
    o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
    o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
    o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    o[15] = 1;
    return o;
  };

  /* A model matrix from an orientation, a position and per-axis half-sizes.
     Written straight into a Float32Array at an offset, because these go to
     the GPU as instance data and copying them twice is wasteful. */
  M.mCompose = function (out, off, q, p, sx, sy, sz) {
    var x = q[0], y = q[1], z = q[2], w = q[3];
    var x2 = x + x, y2 = y + y, z2 = z + z;
    var xx = x * x2, xy = x * y2, xz = x * z2;
    var yy = y * y2, yz = y * z2, zz = z * z2;
    var wx = w * x2, wy = w * y2, wz = w * z2;
    out[off] = (1 - (yy + zz)) * sx;
    out[off + 1] = (xy + wz) * sx;
    out[off + 2] = (xz - wy) * sx;
    out[off + 3] = 0;
    out[off + 4] = (xy - wz) * sy;
    out[off + 5] = (1 - (xx + zz)) * sy;
    out[off + 6] = (yz + wx) * sy;
    out[off + 7] = 0;
    out[off + 8] = (xz + wy) * sz;
    out[off + 9] = (yz - wx) * sz;
    out[off + 10] = (1 - (xx + yy)) * sz;
    out[off + 11] = 0;
    out[off + 12] = p[0];
    out[off + 13] = p[1];
    out[off + 14] = p[2];
    out[off + 15] = 1;
    return out;
  };

  /* mulberry32: a seeded generator, so a run can be replayed exactly */
  M.Rng = function (seed) { this.s = (seed >>> 0) || 1; };
  M.Rng.prototype.next = function () {
    this.s = (this.s + 0x6D2B79F5) >>> 0;
    var t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  M.Rng.prototype.range = function (a, b) { return a + this.next() * (b - a); };
  M.Rng.prototype.int = function (n) { return Math.floor(this.next() * n) % n; };

  global.RM = M;
})(typeof window !== 'undefined' ? window : globalThis);
