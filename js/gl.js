/* WebGL2 odds and ends: shaders, geometry, instancing. Raw GL, no library,
   so index.html still works from a double-click. */
(function (global) {
  'use strict';

  var G = {};

  G.shader = function (gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
    }
    return s;
  };

  G.program = function (gl, vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, G.shader(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, G.shader(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p));
    }
    p.u = {};
    var n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var info = gl.getActiveUniform(p, i);
      p.u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return p;
  };

  /* A unit cube, -1..1, with flat normals: 24 vertices so each face keeps
     its own normal and the edges stay crisp. */
  G.boxMesh = function () {
    var f = [
      [[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
      [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
      [[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]],
      [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
      [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
      [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]
    ];
    var pos = [], nrm = [], idx = [];
    for (var i = 0; i < 6; i++) {
      var base = i * 4, n = f[i][0], v = f[i][1];
      for (var k = 0; k < 4; k++) {
        pos.push(v[k][0], v[k][1], v[k][2]);
        nrm.push(n[0], n[1], n[2]);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm),
             idx: new Uint16Array(idx) };
  };

  /* A rounded box: a cube grid pulled part of the way towards its own
     sphere. Face centres do not move at all, edges come in about 7% and
     corners about 11%, so the drawn shape is strictly INSIDE the box the
     physics collides with - it never claims more room than it has - and
     every sweet gets the soft bevel that makes it read as confectionery
     rather than as a crate.

     Normals are welded by position afterwards. Computing them per face
     leaves each face with its own idea of the normal along a shared edge,
     and the bevel shows a hard seam exactly where it is supposed to be
     smooth; welding makes flat faces stay flat (their triangles really are
     coplanar) and rounds only the edges. */
  G.roundedBoxMesh = function (seg, k) {
    seg = seg || 5;
    if (k === undefined) k = 0.25;
    var AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    var pos = [], idx = [];

    for (var a = 0; a < 3; a++) {
      for (var sgn = -1; sgn <= 1; sgn += 2) {
        var n = [AX[a][0] * sgn, AX[a][1] * sgn, AX[a][2] * sgn];
        var b1 = AX[(a + 1) % 3], b2 = AX[(a + 2) % 3];
        /* cross(b1,b2) is +AX[a], so swap them on the far face to keep the
           winding outward */
        var u = sgn > 0 ? b1 : b2, v = sgn > 0 ? b2 : b1;
        var base = pos.length / 3;
        for (var i = 0; i <= seg; i++) {
          for (var j = 0; j <= seg; j++) {
            var sx = -1 + 2 * i / seg, tx = -1 + 2 * j / seg;
            var c0 = n[0] + u[0] * sx + v[0] * tx;
            var c1 = n[1] + u[1] * sx + v[1] * tx;
            var c2 = n[2] + u[2] * sx + v[2] * tx;
            var L = Math.sqrt(c0 * c0 + c1 * c1 + c2 * c2) || 1;
            pos.push(c0 * (1 - k) + (c0 / L) * k,
                     c1 * (1 - k) + (c1 / L) * k,
                     c2 * (1 - k) + (c2 / L) * k);
          }
        }
        for (i = 0; i < seg; i++) {
          for (j = 0; j < seg; j++) {
            var p0 = base + i * (seg + 1) + j;
            var p1 = p0 + (seg + 1);
            idx.push(p0, p1, p1 + 1, p0, p1 + 1, p0 + 1);
          }
        }
      }
    }

    var nrm = new Float32Array(pos.length);
    var weld = {}, map = new Int32Array(pos.length / 3);
    for (i = 0; i < pos.length / 3; i++) {
      var key = pos[i*3].toFixed(4) + ',' + pos[i*3+1].toFixed(4) + ',' + pos[i*3+2].toFixed(4);
      if (weld[key] === undefined) weld[key] = i;
      map[i] = weld[key];
    }
    var accum = new Float32Array(pos.length);
    for (i = 0; i < idx.length; i += 3) {
      var A = idx[i], B = idx[i+1], C = idx[i+2];
      var ux = pos[B*3]-pos[A*3], uy = pos[B*3+1]-pos[A*3+1], uz = pos[B*3+2]-pos[A*3+2];
      var vx = pos[C*3]-pos[A*3], vy = pos[C*3+1]-pos[A*3+1], vz = pos[C*3+2]-pos[A*3+2];
      var nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
      [A, B, C].forEach(function (t) {
        var m = map[t];
        accum[m*3] += nx; accum[m*3+1] += ny; accum[m*3+2] += nz;
      });
    }
    for (i = 0; i < pos.length / 3; i++) {
      var m2 = map[i];
      var ax = accum[m2*3], ay = accum[m2*3+1], az = accum[m2*3+2];
      var al = Math.sqrt(ax*ax + ay*ay + az*az) || 1;
      nrm[i*3] = ax/al; nrm[i*3+1] = ay/al; nrm[i*3+2] = az/al;
    }
    return { pos: new Float32Array(pos), nrm: nrm, idx: new Uint16Array(idx) };
  };

  /* An icosahedron subdivided and pushed out to the unit sphere. Two levels
     gives 320 triangles, which is plenty for a ball this size on screen. */
  G.sphereMesh = function (level) {
    var t = (1 + Math.sqrt(5)) / 2;
    var v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
             [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
             [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    var f = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
             [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
             [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
             [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
    function norm(a) {
      var l = Math.sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2]);
      return [a[0]/l, a[1]/l, a[2]/l];
    }
    v = v.map(norm);
    for (var s = 0; s < (level || 2); s++) {
      var nf = [], mid = {};
      function midpoint(a, b) {
        var key = a < b ? a + '_' + b : b + '_' + a;
        if (mid[key] !== undefined) return mid[key];
        var m = norm([(v[a][0]+v[b][0])/2, (v[a][1]+v[b][1])/2, (v[a][2]+v[b][2])/2]);
        v.push(m);
        mid[key] = v.length - 1;
        return mid[key];
      }
      for (var i = 0; i < f.length; i++) {
        var a = f[i][0], b = f[i][1], c = f[i][2];
        var ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
        nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
      }
      f = nf;
    }
    var pos = new Float32Array(v.length * 3);
    for (i = 0; i < v.length; i++) {
      pos[i*3] = v[i][0]; pos[i*3+1] = v[i][1]; pos[i*3+2] = v[i][2];
    }
    var idx = new Uint16Array(f.length * 3);
    for (i = 0; i < f.length; i++) {
      idx[i*3] = f[i][0]; idx[i*3+1] = f[i][1]; idx[i*3+2] = f[i][2];
    }
    return { pos: pos, nrm: pos, idx: idx };
  };

  /* ---------- the two shapes a box cannot fake ----------

     Both are normalised to fill [-1,1] on every axis, for the same reason
     the rounded box is: the instance matrix scales by the body's own half
     extents, so a mesh that fills the unit box draws exactly the volume the
     physics collides with and never claims room it does not have.

     Normals come from the real surface derivatives rather than from face
     cross products, so a ring reads as a smooth ring at any size. */

  /* A doughnut. R + r = 1 across, and the tube is stretched to fill the box
     in Y, which after the instance scale lands a cross-section very close to
     round for the half extents the glazed doughnut actually uses. */
  G.torusMesh = function (nu, nv, r) {
    nu = nu || 28; nv = nv || 12; if (r === undefined) r = 0.42;
    var R = 1 - r;
    var pos = [], nrm = [], idx = [];
    for (var i = 0; i <= nu; i++) {
      var u = i / nu * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
      for (var j = 0; j <= nv; j++) {
        var v = j / nv * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
        var ring = R + r * cv;
        pos.push(ring * cu, sv, ring * su);
        /* dP/du and dP/dv, crossed the way round that faces outward */
        var ux = -ring * su, uy = 0, uz = ring * cu;
        var vx = -r * sv * cu, vy = cv, vz = -r * sv * su;
        var nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
        var L = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nrm.push(nx / L, ny / L, nz / L);
      }
    }
    for (i = 0; i < nu; i++) {
      for (j = 0; j < nv; j++) {
        var p0 = i * (nv + 1) + j, p1 = p0 + (nv + 1);
        idx.push(p0, p1 + 1, p1, p0, p0 + 1, p1 + 1);
      }
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm),
             idx: new Uint16Array(idx) };
  };

  /* A gummy worm: a tube swept along a bent centre line, tapering to a
     rounded point at each end so it needs no caps. */
  G.wormMesh = function (nt, nr, bend, thick) {
    nt = nt || 26; nr = nr || 10;
    /* The tube radius must stay under the centre line's radius of
       curvature or the surface folds through itself - which is a real
       geometric limit, not a winding slip: the sharpest curvature here is
       bend*pi^2, so thick < 1/(bend*pi^2). At bend 0.52 / thick 0.30 the
       limit is 0.195 and twenty triangles came out inside out, in the
       middle of the bend rather than at the ends. These values leave room. */
    if (bend === undefined) bend = 0.30;
    if (thick === undefined) thick = 0.26;
    var pos = [], nrm = [], idx = [], i, j;
    for (i = 0; i <= nt; i++) {
      var t = -1 + 2 * i / nt;
      var cz = bend * Math.sin(Math.PI * t);
      /* tangent of the centre line, which stays in the xz plane, so +Y is
         already perpendicular to it and the frame needs no parallel transport */
      var tx = 1, tz = bend * Math.PI * Math.cos(Math.PI * t);
      var tl = Math.sqrt(tx * tx + tz * tz) || 1;
      tx /= tl; tz /= tl;
      var sx = -tz, sz = tx;              /* cross((0,1,0), T) */
      var rad = thick * Math.pow(Math.max(0, 1 - Math.pow(t, 6)), 0.5);
      /* At the very tip the ring collapses to a point, and there the
         radial normal points sideways along a surface that faces along the
         worm - which showed up as twenty triangles lit as though they were
         inside out. A collapsed ring takes the TANGENT as its normal. */
      var tip = rad < 1e-6, sgn = t < 0 ? -1 : 1;
      for (j = 0; j <= nr; j++) {
        var a = j / nr * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        pos.push(t + rad * ca * sx, rad * sa, cz + rad * ca * sz);
        if (tip) nrm.push(tx * sgn, 0, tz * sgn);
        else nrm.push(ca * sx, sa, ca * sz);
      }
    }
    for (i = 0; i < nt; i++) {
      for (j = 0; j < nr; j++) {
        var p0 = i * (nr + 1) + j, p1 = p0 + (nr + 1);
        idx.push(p0, p1, p1 + 1, p0, p1 + 1, p0 + 1);
      }
    }
    /* fill the box on every axis, and carry the same squash into the
       normals the inverse way round so the shading stays correct */
    var ext = [0, 0, 0], k;
    for (i = 0; i < pos.length; i += 3) {
      for (k = 0; k < 3; k++) ext[k] = Math.max(ext[k], Math.abs(pos[i + k]));
    }
    for (k = 0; k < 3; k++) if (ext[k] < 1e-6) ext[k] = 1;
    for (i = 0; i < pos.length; i += 3) {
      for (k = 0; k < 3; k++) pos[i + k] /= ext[k];
      var ax = nrm[i] / ext[0], ay = nrm[i + 1] / ext[1], az = nrm[i + 2] / ext[2];
      var al = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      nrm[i] = ax / al; nrm[i + 1] = ay / al; nrm[i + 2] = az / al;
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm),
             idx: new Uint16Array(idx) };
  };

  /* Wind every triangle so it faces AWAY from the middle of the mesh, and
     set its normals to match. Backface culling is on, so a triangle wound
     the other way is an invisible hole.

     The first try at this made the winding agree with the mesh's own
     normals, which sounds equivalent and is not: for a mesh whose normals
     were computed FROM its winding it is a no-op that reports success, and
     for the puddle and the pipe it preserved exactly the mistakes it was
     meant to find. Where "out" is, is a fact about the shape, not about
     what the arithmetic that built it happened to believe.

     `flipFrom` is for the one case the rule does not fit: the inside of a
     pipe, whose surface genuinely faces inward because that is the side
     you look at it from. Triangles from that index on are turned back
     round once everything else has been settled. */
  G.faceOut = function (mesh, flipFrom) {
    var P = mesh.pos, N = mesh.nrm, I = mesh.idx;
    var V = P.length / 3, i, cx = 0, cy = 0, cz = 0;
    for (i = 0; i < V; i++) { cx += P[i*3]; cy += P[i*3+1]; cz += P[i*3+2]; }
    cx /= V; cy /= V; cz /= V;
    if (flipFrom === undefined) flipFrom = I.length;
    for (i = 0; i < I.length; i += 3) {
      var A = I[i], B = I[i+1], C = I[i+2];
      var mx = (P[A*3] + P[B*3] + P[C*3]) / 3 - cx;
      var my = (P[A*3+1] + P[B*3+1] + P[C*3+1]) / 3 - cy;
      var mz = (P[A*3+2] + P[B*3+2] + P[C*3+2]) / 3 - cz;
      var ux = P[B*3]-P[A*3], uy = P[B*3+1]-P[A*3+1], uz = P[B*3+2]-P[A*3+2];
      var vx = P[C*3]-P[A*3], vy = P[C*3+1]-P[A*3+1], vz = P[C*3+2]-P[A*3+2];
      var nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
      var out = nx*mx + ny*my + nz*mz;
      var want = i >= flipFrom ? -1 : 1;
      if (out * want < 0) { I[i+1] = C; I[i+2] = B; nx = -nx; ny = -ny; nz = -nz; }
      /* and the shading normals follow the surface, not the other way */
      var L = Math.sqrt(nx*nx + ny*ny + nz*nz) || 1;
      var k;
      for (k = 0; k < 3; k++) {
        var vi = I[i+k] * 3;
        if (N[vi]*nx + N[vi+1]*ny + N[vi+2]*nz < 0) {
          N[vi] = -N[vi]; N[vi+1] = -N[vi+1]; N[vi+2] = -N[vi+2];
        }
      }
    }
    return mesh;
  };

  /* ---------- the things that are not sweets ----------

     A spill of chemical waste, a slide, and a pipe. All three are built the
     same way as everything else - normalised into [-1,1] so the instance
     matrix scales them - and all three are flat-ish or hollow, which the
     rounded box cannot be. */

  /* A STAR SWEET. This used to be the puddle, and it was the right shape
     for the wrong job: nine arms reaching out along the ground with a dome
     in the middle is a star-shaped boiled sweet, which is what it read as,
     and a spill of something you should not drive into has to read as the
     opposite of a sweet. So it has been given a bottom and put on the
     ladder as food, and the hazard is built fresh below.

     Closed now - a lens, domed above and below - because a sweet is seen
     from every side and because the mass of an open shell is not a number
     the divergence theorem can be trusted with. */
  G.starMesh = function (arms, seg, rings) {
    arms = arms || 9; seg = seg || 72; rings = rings || 4;
    var pos = [], nrm = [], idx = [], i, j, side;
    function reach(a) {
      var lobe = 0.5 + 0.5 * Math.cos(arms * a);
      return 0.52 + 0.44 * Math.pow(lobe, 2.4) + 0.04 * Math.sin(3 * arms * a + 1.1);
    }
    for (side = 0; side < 2; side++) {
      var sgn = side ? -1 : 1;
      var base = pos.length / 3;
      pos.push(0, sgn, 0); nrm.push(0, sgn, 0);
      for (j = 1; j <= rings; j++) {
        var f = j / rings;
        for (i = 0; i < seg; i++) {
          var a = i / seg * Math.PI * 2;
          var R = reach(a) * f;
          pos.push(Math.cos(a) * R, sgn * Math.cos(f * Math.PI * 0.5), Math.sin(a) * R);
          var slope = 0.9 * f;
          var nx = Math.cos(a) * slope, nz = Math.sin(a) * slope;
          var nl = Math.sqrt(nx * nx + nz * nz + 1) || 1;
          nrm.push(nx / nl, sgn / nl, nz / nl);
        }
      }
      for (i = 0; i < seg; i++) {
        var i2 = (i + 1) % seg;
        idx.push(base, base + 1 + i, base + 1 + i2);
      }
      for (j = 0; j < rings - 1; j++) {
        var b0 = base + 1 + j * seg, b1 = b0 + seg;
        for (i = 0; i < seg; i++) {
          var k2 = (i + 1) % seg;
          idx.push(b0 + i, b1 + i, b1 + k2, b0 + i, b1 + k2, b0 + k2);
        }
      }
    }
    return G.faceOut({ pos: new Float32Array(pos), nrm: new Float32Array(nrm),
                       idx: new Uint16Array(idx) });
  };

  /* ---------- a spill ----------

     FLAT, and the same mesh every time. A disc lying on the floor with a
     barely-there meniscus, drawn a hundred-odd segments round so that the
     shader can CUT ITS OUTLINE: the lobes are a function of the angle and
     of one random number carried per instance, so one mesh gives a
     different splat for every puddle in the shop instead of nine identical
     arms on all of them. See material 10 in render.js.

     The disc runs out to 1.15 so the widest lobe still has mesh under it;
     anything the outline does not claim is discarded. */
  G.spillMesh = function (seg, rings) {
    seg = seg || 128; rings = rings || 6;
    var pos = [], nrm = [], idx = [], i, j;
    pos.push(0, 1, 0); nrm.push(0, 1, 0);
    for (j = 1; j <= rings; j++) {
      var f = j / rings;
      for (i = 0; i < seg; i++) {
        var a = i / seg * Math.PI * 2;
        /* flat on top and tapering away only at the very rim, which is
           what a liquid standing on a flat floor does */
        var y = 1.0 - 1.9 * Math.pow(f, 6.0);
        /* RIM AT ONE, so render.js can scale it by the radius that
           actually slows you and the two cannot drift apart. It reached
           1.15 and was scaled by q.r, which drew a puddle half as big
           again as the one the physics knew about. */
        pos.push(Math.cos(a) * f, y, Math.sin(a) * f);
        var slope = 11.4 * Math.pow(f, 5.0);
        var nx = Math.cos(a) * slope, nz = Math.sin(a) * slope;
        var nl = Math.sqrt(nx * nx + nz * nz + 1) || 1;
        nrm.push(nx / nl, 1 / nl, nz / nl);
      }
    }
    for (i = 0; i < seg; i++) idx.push(0, 1 + i, 1 + (i + 1) % seg);
    for (j = 0; j < rings - 1; j++) {
      var b0 = 1 + j * seg, b1 = b0 + seg;
      for (i = 0; i < seg; i++) {
        var i2 = (i + 1) % seg;
        idx.push(b0 + i, b1 + i, b1 + i2, b0 + i, b1 + i2, b0 + i2);
      }
    }
    return G.faceOut({ pos: new Float32Array(pos), nrm: new Float32Array(nrm),
                       idx: new Uint16Array(idx) });
  };

  /* A slide: a wedge rising along +X, flat across Z. Roll up it and off the
     top. Solid, so it has a back wall and two sides as well as the ramp. */
  G.rampMesh = function () {
    var v = [
      [-1,-1,-1],[-1,-1, 1],[ 1,-1, 1],[ 1,-1,-1],   /* floor   0..3 */
      [ 1, 1, 1],[ 1, 1,-1]                           /* top lip 4,5  */
    ];
    var faces = [
      [0,2,1],[0,3,2],          /* bottom, seen from below */
      [0,1,4],[0,4,5],          /* the slope, from -1 up to the lip */
      [3,5,4],[3,4,2],          /* the tall back face at +X */
      [1,2,4],                  /* side at +Z */
      [0,5,3]                   /* side at -Z */
    ];
    var pos = [], nrm = [], idx = [];
    for (var f = 0; f < faces.length; f++) {
      var a = v[faces[f][0]], b = v[faces[f][1]], c = v[faces[f][2]];
      var ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
      var vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
      var nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
      var L = Math.sqrt(nx*nx+ny*ny+nz*nz) || 1;
      var base = pos.length / 3;
      [a,b,c].forEach(function (q) {
        pos.push(q[0], q[1], q[2]);
        nrm.push(nx/L, ny/L, nz/L);
      });
      idx.push(base, base+1, base+2);
    }
    return G.faceOut({ pos: new Float32Array(pos), nrm: new Float32Array(nrm),
                       idx: new Uint16Array(idx) });
  };

  /* A pipe you roll through: a thick-walled tube along X, open at both
     ends. Inner and outer walls both carry triangles, with the inner ones
     wound the other way round, so it is lit correctly from inside - which
     is where you will be looking at it from. */
  G.pipeMesh = function (seg, wall) {
    seg = seg || 30; if (wall === undefined) wall = 0.76;
    var pos = [], nrm = [], idx = [], i, k;
    function ring(r, x, sign) {
      var base = pos.length / 3;
      for (i = 0; i <= seg; i++) {
        var a = i / seg * Math.PI * 2;
        var cy = Math.cos(a), sz = Math.sin(a);
        pos.push(x, cy * r, sz * r);
        nrm.push(0, cy * sign, sz * sign);
      }
      return base;
    }
    var o0 = ring(1, -1, 1), o1 = ring(1, 1, 1);
    var i0 = ring(wall, -1, -1), i1 = ring(wall, 1, -1);
    /* outside, then both rims: everything that faces away from the axis */
    for (i = 0; i < seg; i++) {
      idx.push(o0+i, o1+i, o1+i+1, o0+i, o1+i+1, o0+i+1);
    }
    for (k = 0; k < 2; k++) {
      var xo = k ? o1 : o0, xi = k ? i1 : i0;
      for (i = 0; i < seg; i++) {
        idx.push(xo+i, xi+i, xi+i+1, xo+i, xi+i+1, xo+i+1);
      }
    }
    /* and the bore last, so it can be turned back round in one go */
    var bore0 = idx.length;
    for (i = 0; i < seg; i++) {
      idx.push(i0+i, i1+i+1, i1+i, i0+i, i0+i+1, i1+i+1);
    }
    return G.faceOut({ pos: new Float32Array(pos), nrm: new Float32Array(nrm),
                       idx: new Uint16Array(idx) }, bore0);
  };

  /* A mesh plus an instance buffer: one model matrix and one colour each. */
  /* The volume a mesh actually encloses, as a fraction of the 2x2x2 box it
     is normalised into. The divergence theorem over the triangles: one
     tetrahedron per face from the origin, signed. Used to turn a sweet's
     bounding box into the amount of sweet actually there - a sphere is
     only 52% of its box and a doughnut barely a fifth of its, and pricing
     either as a solid block made it several times heavier than the real
     confection weighs. */
  G.meshVolume = function (mesh) {
    var P = mesh.pos, I = mesh.idx, v = 0;
    for (var i = 0; i < I.length; i += 3) {
      var a = I[i] * 3, b = I[i+1] * 3, c = I[i+2] * 3;
      v += (P[a] * (P[b+1] * P[c+2] - P[b+2] * P[c+1]) -
            P[a+1] * (P[b] * P[c+2] - P[b+2] * P[c]) +
            P[a+2] * (P[b] * P[c+1] - P[b+1] * P[c])) / 6;
    }
    return Math.abs(v) / 8;        /* the box is 2 x 2 x 2 */
  };

  G.Batch = function (gl, mesh, capacity) {
    this.gl = gl;
    this.count = mesh.idx.length;
    this.cap = capacity;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    var pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    var nb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.nrm, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    /* 16 floats of matrix, 4 of colour, then 4 of style: gloss, what kind of
       thing it is, how freshly broken it is, and how much light bleeds
       through it. Candy needs all four. */
    this.stride = 24;
    this.data = new Float32Array(capacity * this.stride);
    this.ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    var bytes = this.stride * 4;
    for (var i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, bytes, i * 16);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 4, gl.FLOAT, false, bytes, 64);
    gl.vertexAttribDivisor(6, 1);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 4, gl.FLOAT, false, bytes, 80);
    gl.vertexAttribDivisor(7, 1);

    var eb = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    this.n = 0;
  };

  G.Batch.prototype.reset = function () { this.n = 0; };

  G.Batch.prototype.slot = function () {
    if (this.n >= this.cap) return -1;
    return (this.n++) * this.stride;
  };

  G.Batch.prototype.draw = function () {
    if (!this.n) return;
    var gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * this.stride);
    gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, this.n);
    gl.bindVertexArray(null);
  };

  global.RG = G;
})(typeof window !== 'undefined' ? window : globalThis);
