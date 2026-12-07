/* Roll 3D - drawing it.

   Everything is instanced: one draw call for every box in the street, one for
   everything stuck to the ball, one for the ball itself, and one more pass
   for shadows. The shadows are planar - the same boxes drawn again through a
   matrix that flattens them onto the ground along the light - which costs one
   extra instanced draw and is what keeps anything from looking as though it
   is hovering. */
(function (global) {
  'use strict';

  var M = global.RM, G = global.RG, W = global.RW, C = global.RC;

  var VS = [
    '#version 300 es',
    'layout(location=0) in vec3 aPos;',
    'layout(location=1) in vec3 aNrm;',
    'layout(location=2) in mat4 aModel;',
    'layout(location=6) in vec4 aCol;',
    'layout(location=7) in vec4 aStyle;',   /* gloss, kind, flash, bleed */
    'uniform mat4 uViewProj;',
    'out vec3 vNrm;',
    'out vec4 vCol;',
    'out vec4 vStyle;',
    'out vec3 vWorld;',
    'out vec3 vObj;',
    'void main() {',
    '  vec4 w = aModel * vec4(aPos, 1.0);',
    '  vWorld = w.xyz;',
    '  vNrm = mat3(aModel) * aNrm;',
    '  vCol = aCol;',
    '  vStyle = aStyle;',
    '  vObj = aPos;',
    '  gl_Position = uViewProj * w;',
    '}'
  ].join('\n');

  /* Candy is not a dull solid. Three things make it read as sweets rather
     than as painted boxes, and all three are a line or two each:

       a bright two-tone ambient, sky above and a warm bounce off the icing
       floor below, so nothing ever falls into a grey shadow;
       a rim term, because light goes THROUGH a jelly or a boiled sweet and
       comes out glowing at the edges;
       a tight white highlight, which is what a sugar shell looks like.

     The ball gets a gumball swirl in its own object frame. That is not only
     decoration: a plain sphere rolling looks completely static, and the
     stripes are what make the rolling legible at all. */
  var FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec3 vNrm;',
    'in vec4 vCol;',
    'in vec4 vStyle;',
    'in vec3 vWorld;',
    'in vec3 vObj;',
    'uniform vec3 uLight;',
    'uniform vec3 uEye;',
    'uniform vec3 uSky;',
    'uniform vec3 uBounce;',
    'uniform float uTime;',
    /* where the ball is, and how big: a lake needs it to put a wake round
       it, and there is only ever one ball, so it is a uniform and not a
       per-instance channel */
    'uniform vec2 uBall;',
    'uniform float uBallR;',
    'out vec4 frag;',
    'void main() {',
    '  vec3 n = normalize(vNrm);',
    '  vec3 v = normalize(uEye - vWorld);',
    '  vec3 base = vCol.rgb;',
    /* The patterns. Every one is drawn from vObj, the position in the
       object's OWN frame, so it turns with the sweet and needs no texture
       coordinates and no image files. Each is anti-aliased with fwidth -
       the screen-space rate of change of the pattern - because a hard step
       on a receding chocolate bar crawls with sparkle otherwise. */
    '  int mat = int(vStyle.y + 0.5);',
    '  vec3 icing = vec3(1.0, 0.99, 0.96);',
    /* 1: the gumball swirl on the ball, which is what makes rolling legible */
    '  if (mat == 1) {',
    '    float band = sin(atan(vObj.z, vObj.x) * 5.0 + vObj.y * 6.5);',
    '    float aa = max(fwidth(band), 0.02);',
    '    base = mix(base, icing, smoothstep(-aa, aa, band) * 0.88);',
    '  }',
    /* 15: ONE COLOUR, THE WHOLE WAY ROUND.

       "Clicking the icon representing a yellow ball instead gives you a
       white ball with yellow stripes... make them all fully represent
       their colour, so the blue ball is fully blue."  Dead right: the
       swirl and the barber stripe both mix most of the surface to icing,
       so the swatch said one colour and the ball showed two.

       A plain sphere, though, reads as a sphere sitting still - which is
       why those patterns were there. So this is the same swirl in the
       ball's OWN colour, a quarter darker: nothing white anywhere on it,
       one colour from any angle, and you can still see it rolling. */
    '  else if (mat == 15) {',
    '    float band = sin(atan(vObj.z, vObj.x) * 5.0 + vObj.y * 6.5);',
    '    float aa = max(fwidth(band), 0.02);',
    '    base *= 1.0 - smoothstep(-aa, aa, band) * 0.26;',
    '  }',
    /* 2: a chocolate bar - raised segments on the top, grooves between them,
       and the grooves darken the sides too so the slab reads as moulded */
    '  else if (mat == 2) {',
    '    vec2 g = abs(fract(vObj.xz * 2.0) - 0.5);',
    '    float gr = min(g.x, g.y);',
    '    float aa = max(fwidth(gr), 0.004);',
    '    float groove = 1.0 - smoothstep(0.06 - aa, 0.06 + aa, gr);',
    '    float top = smoothstep(0.55, 0.85, n.y);',
    '    base *= 1.0 - groove * (0.30 + 0.22 * top);',
    '    base += base * top * (1.0 - groove) * 0.30;',
    '  }',
    /* 3: a glazed doughnut - glaze poured over the top with a wavy edge,
       and sprinkles scattered on the glaze only */
    '  else if (mat == 3) {',
    '    float wob = 0.10 * sin(atan(vObj.z, vObj.x) * 7.0);',
    '    float edge = vObj.y - (0.08 + wob);',
    '    float aa = max(fwidth(edge), 0.01);',
    '    float on = smoothstep(-aa, aa, edge);',
    /* the tint picks the glaze, or leaves it off the plain ones */
    '    float gt = vCol.a;',
    '    vec3 glz = gt < 0.5 ? vec3(0.34, 0.19, 0.11)',
    '             : (gt < 0.75 ? vec3(0.98, 0.93, 0.80) : vec3(1.00, 0.62, 0.78));',
    '    if (gt < 0.25) on = 0.0;',
    '    base = mix(base, glz, on * 0.95);',
    '    vec2 q = floor(vObj.xz * 11.0 + vObj.y * 4.0);',
    '    float h = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.545);',
    '    if (on > 0.5 && h > 0.86) {',
    '      vec3 sp = h > 0.95 ? vec3(1.0, 0.95, 0.35)',
    '              : (h > 0.91 ? vec3(0.42, 0.86, 1.0) : icing);',
    '      base = mix(base, sp, 0.92);',
    '    }',
    '  }',
    /* 4: a gummy worm - bands of two sweet colours along its length */
    '  else if (mat == 4) {',
    '    float band = sin(vObj.x * 7.5);',
    '    float aa = max(fwidth(band), 0.02);',
    '    base = mix(base, vec3(1.00, 0.86, 0.26),',
    '               smoothstep(-aa, aa, band) * 0.80);',
    '  }',
    /* 5: a jawbreaker - the layers you get down to, as bands round it */
    '  else if (mat == 5) {',
    '    float band = sin(vObj.y * 9.0);',
    '    float aa = max(fwidth(band), 0.02);',
    '    float m = smoothstep(-aa, aa, band);',
    '    base = mix(base, mix(icing, base, 0.15), m * 0.70);',
    '  }',
    /* 6: a wafer - the lattice pressed into both faces */
    '  else if (mat == 6) {',
    '    vec2 g = abs(fract(vObj.xz * 3.0) - 0.5);',
    '    float gr = min(g.x, g.y);',
    '    float aa = max(fwidth(gr), 0.006);',
    '    float line = 1.0 - smoothstep(0.08 - aa, 0.08 + aa, gr);',
    '    base *= 1.0 - line * 0.28;',
    '  }',
    /* 7: a candy cane - the barber stripe, wound round the tower */
    '  else if (mat == 7) {',
    '    float band = sin(atan(vObj.z, vObj.x) * 3.0 + vObj.y * 9.0);',
    '    float aa = max(fwidth(band), 0.02);',
    '    base = mix(base, icing, smoothstep(-aa, aa, band) * 0.92);',
    '  }',
    /* 8: gingerbread - a piped line of icing round the top edge */
    '  else if (mat == 8) {',
    '    float e = vObj.y - 0.80;',
    '    float aa = max(fwidth(e), 0.02);',
    '    float on = smoothstep(-aa, aa, e);',
    '    float wig = 0.5 + 0.5 * sin(vObj.x * 9.0 + vObj.z * 7.0);',
    '    base = mix(base, icing, on * (0.35 + 0.45 * wig));',
    '  }',
    /* 9: honeycomb - the cells, offset row by row */
    /* ---------- 10 and 11: a spill, and 12 and 13 below ----------

       The OUTLINE IS CUT HERE, not in the mesh. One flat disc is drawn for
       every spill in the shop and each instance carries a random number in
       its tint, which picks how many lobes it has, how deep they run and
       where they sit - so they are all different splats off one mesh and
       one draw call, instead of nine identical arms on every one.

       `kill` is carried to the end of main rather than discarded on the
       spot: a derivative taken after a discard in non-uniform flow is
       undefined, and this shader is nothing but fwidth. */
    '  float kill = 0.0;',
    '  if (mat == 10 || mat == 11 || mat == 16) {',
    '    float sd = vCol.a;',
    '    float rr = length(vObj.xz);',
    '    float an = atan(vObj.z, vObj.x);',
    '    float n1 = floor(2.0 + sd * 4.0);',
    '    float n2 = floor(5.0 + fract(sd * 7.3) * 6.0);',
    /* 16 is the same pour landed on something ROUND - on you. A spill
       on the floor spreads into arms; a drop that hits a ball three
       times its width wraps and stays a drop, and at that size the arms
       read as a green star stuck on rather than as something wet. So 16
       keeps the wobble and loses most of its depth. */
    '    float lift16 = mat == 16 ? 1.0 : 0.0;',
    '    float lob = mix(1.0, 0.30, lift16);',
    '    float lim = 0.80',
    '              + 0.20 * lob * sin(an * n1 + sd * 37.0)',
    '              + 0.11 * lob * sin(an * n2 - sd * 53.0)',
    '              + 0.05 * lob * sin(an * 17.0 + sd * 71.0);',
    '    if (rr > lim) kill = 1.0;',
    /* a tide line where it has crept out and dried, and the darker,
       deeper middle - both polar, both from the same angle */
    '    float edge = smoothstep(lim - 0.26, lim, rr);',
    '    base = mix(base * mix(0.78, 0.92, lift16), base * mix(1.22, 1.08, lift16), edge);',
    /* The dried film is ARMS: a dark stripe every few degrees, running
       out from the middle. On a puddle you are rolling over it reads as
       a splat drying. Shrunk to a thumbnail on the ball it reads as a
       green pom-pom, which is what it looked like, so 16 does without
       it and spends the contrast on the wet edge instead. */
    '    float film = sin(an * (n2 + 3.0) + rr * 9.0 + sd * 19.0);',
    '    float af = max(fwidth(film), 0.04);',
    '    base *= 1.0 - smoothstep(-af, af, film - 0.3) * 0.30 * (1.0 - lift16);',
    '  }',
    /* 17: a LAKE.

       Not a puddle grown large. A puddle's outline is arms and its
       surface is a drying film, and both of those are features of
       something the size of a sweet; scaled up to twenty ball-widths
       they read as a painted star on the floor. A lake is read from its
       SURFACE: a coast that wanders a few per cent, rings running out
       across it, a cross swell, and a sheen that moves. Everything here
       is in vObj, so rr is 0..1 across the whole thing whatever its real
       size, and a lake looks like a lake however big you are.

       The ripple also tilts `n`, which is the part that matters: these
       meshes are flat on top, so without a bent normal the light is
       identical over the whole surface and no amount of tinting makes it
       wet. With it, the specular runs about as the swell moves.

       `fade` is the filter. The swell is 26 rings and 17 waves across a
       thing that can be at the horizon, so at a distance it crosses more
       than a pixel per step and would crawl with sparkle. fwidth says
       how fast it is moving on screen and the pattern flattens out where
       that gets close to one. */
    '  if (mat == 17) {',
    '    float sd = vCol.a;',
    '    float rr = length(vObj.xz);',
    '    float an = atan(vObj.z, vObj.x);',
    '    float lim = 0.94',
    '              + 0.045 * sin(an * 3.0 + sd * 31.0)',
    '              + 0.025 * sin(an * 5.0 - sd * 17.0)',
    '              + 0.012 * sin(an * 11.0 + sd * 53.0);',
    '    if (rr > lim) kill = 1.0;',
    '    float t = uTime;',
    '    float p1 = rr * 26.0 - t * 1.9 + sd * 7.0;',
    '    float p2 = vObj.x * 9.0 + vObj.z * 13.0 + t * 1.3;',
    '    float p3 = vObj.x * 17.0 - vObj.z * 7.0 - t * 2.4;',
    /* THE WAKE, and it is the thing that makes a lake worth being in.

       Rings running out from the ball, because the ball is the only thing
       in the shop that could have made them. Without it the surface moves
       on its own and you are a sticker on a picture of water; with it the
       water is doing something BECAUSE of you, which is the whole of
       "fun to splash around in". Measured in ball radii, so the rings are
       the same size relative to you at seven millimetres and at a
       hundred metres. */
    '    vec2 rel = (vWorld.xz - uBall) / max(uBallR, 0.0001);',
    '    float dw = length(rel);',
    '    float pw = dw * 2.4 - t * 5.5;',
    '    float ring = exp(-dw * 0.16);',
    '    float swell = sin(p1) * 0.38 + sin(p2) * 0.22 + sin(p3) * 0.20',
    '               + sin(pw) * ring * 1.70;',
    '    float fade = 1.0 - smoothstep(0.35, 1.20, fwidth(swell));',
    '    swell *= fade;',
    '    float ir = 1.0 / max(rr, 0.001);',
    '    vec2 rdir = rel * (1.0 / max(dw, 0.0001));',
    '    float gw = cos(pw) * ring * 16.0;',
    '    float gx = cos(p1) * 11.7 * vObj.x * ir + cos(p2) * 1.98',
    '             + cos(p3) * 3.40 + gw * rdir.x;',
    '    float gz = cos(p1) * 11.7 * vObj.z * ir + cos(p2) * 2.86',
    '             - cos(p3) * 1.40 + gw * rdir.y;',
    '    n = normalize(n + vec3(gx, 0.0, gz) * 0.022 * fade);',
    /* SHALLOW AT THE SHORE, and that is what stops it reading as a
       slab of jelly the size of a street. Drawn at full tint it was one:
       an opaque brown wall with a shine on it. A liquid lying on a white
       floor is the floor showing through it, most at the edge where there
       is least of it, so the tint is mixed INTO the icing rather than
       painted over it. There is no transparency here and there does not
       need to be - the floor under a lake is the same white everywhere,
       so mixing towards it is exactly what seeing through it would do. */
    '    float deep = 1.0 - rr / lim;',
    '    base = mix(icing, base, 0.30 + 0.62 * smoothstep(0.0, 0.42, deep));',
    '    base *= 1.0 + swell * 0.17;',
    '    base += vec3(smoothstep(0.68, 1.0, swell) * 0.32);',
    /* and a wide line of foam at the water's edge, which also hides the
       hard pixel edge the discard leaves behind */
    '    float foam = smoothstep(lim - 0.055, lim - 0.020, rr)',
    '               * (1.0 - smoothstep(lim - 0.012, lim, rr));',
    '    base = mix(base, vec3(1.0), foam * 0.80);',
    '  }',
    /* 10 on its own: something chemical. Bubbles sitting on the surface,
       and a cold sheen rather than a sugary one. */
    '  if (mat == 10) {',
    '    vec2 bq = floor(vObj.xz * 7.5);',
    '    float bh = fract(sin(dot(bq, vec2(12.9898, 78.233))) * 43758.545);',
    '    vec2 bf = fract(vObj.xz * 7.5) - 0.5;',
    '    float bd = length(bf) - (0.10 + 0.17 * bh);',
    '    float ab = max(fwidth(bd), 0.012);',
    '    float bub = (1.0 - smoothstep(-ab, ab, bd)) * step(0.62, bh);',
    '    base = mix(base, base * 0.55 + 0.10, bub * 0.85);',
    '  }',
    /* 11 on its own: something poured and still moving, with a skin */
    '  else if (mat == 11 || mat == 16) {',
    '    float sl = mat == 16 ? 1.0 : 0.0;',
    '    float rr2 = length(vObj.xz);',
    '    float sw = sin(rr2 * mix(15.0, 7.0, sl) - atan(vObj.z, vObj.x) * 2.0',
    '                   + vCol.a * 23.0);',
    '    float as = max(fwidth(sw), 0.04);',
    '    base *= 1.0 - smoothstep(-as, as, sw) * mix(0.22, 0.09, sl);',
    /* a wet highlight off the dome, which is most of what says LIQUID at
       the size one of these is on the ball */
    '    base += base * smoothstep(0.2, 1.0, vObj.y) * mix(0.22, 0.46, sl);',
    '  }',
    /* 12: a fruit strip laid down as a slide - segments across the way you
       travel. The tint says which sweet: a rainbow strip, a liquorice
       ribbon piped with icing, or a plain wafer plank. */
    '  else if (mat == 12) {',
    '    float st = vObj.x * 3.0;',
    '    float seg = floor(st);',
    '    float ed = abs(fract(st) - 0.5);',
    '    float ae = max(fwidth(ed), 0.01);',
    '    float groove = 1.0 - smoothstep(0.40 - ae, 0.40 + ae, ed);',
    '    float tt = vCol.a;',
    '    if (tt > 0.8) {',
    '      float hh = fract(seg * 0.2237);',
    '      vec3 band = hh < 0.25 ? vec3(1.00, 0.32, 0.40)',
    '                : hh < 0.50 ? vec3(1.00, 0.78, 0.22)',
    '                : hh < 0.75 ? vec3(0.42, 0.84, 0.38)',
    '                            : vec3(0.40, 0.62, 1.00);',
    '      base = mix(base, band, 0.88);',
    '    } else if (tt > 0.4) {',
    '      base = mix(base, vec3(1.00, 0.56, 0.74), groove * 0.85);',
    '    } else {',
    '      vec2 g6 = abs(fract(vObj.xz * 3.0) - 0.5);',
    '      float l6 = min(g6.x, g6.y);',
    '      base *= 1.0 - (1.0 - smoothstep(0.06, 0.10, l6)) * 0.26;',
    '    }',
    '    base *= 1.0 - groove * 0.18;',
    '    base *= 0.82 + 0.18 * smoothstep(0.2, 0.9, n.y);',
    '  }',
    /* 13: a straw you roll through, striped round it like liquorice. The
       bore is at 0.76 of the radius in the mesh, so anything inside that
       is the inner wall - which is darker, wet, and where the slush is. */
    '  else if (mat == 13) {',
    '    float ring = length(vObj.yz);',
    '    float ang = atan(vObj.z, vObj.y);',
    '    float sp = sin(ang * 2.0 + vObj.x * 6.5);',
    '    float ap = max(fwidth(sp), 0.03);',
    '    vec3 pale = vec3(1.00, 0.97, 0.94);',
    '    base = mix(base, pale, smoothstep(-ap, ap, sp) * 0.80);',
    '    if (ring < 0.88) {',
    '      base = mix(base * 0.55, vCol.rgb, 0.35);',
    '      base += base * (0.5 + 0.5 * sin(vObj.x * 22.0)) * 0.22;',
    '    }',
    '  }',
      /* 14: a star-shaped boiled sweet - rings of sugar worked out from the
       middle, which is what you see when you look down on one */
    '  else if (mat == 14) {',
    '    float sr = length(vObj.xz);',
    '    float sb = sin(sr * 7.5);',
    '    float sa2 = max(fwidth(sb), 0.02);',
    '    base = mix(base, icing, smoothstep(-sa2, sa2, sb) * 0.52);',
    '  }',
    '  else if (mat == 9) {',
    '    vec2 hp = vObj.xz * 3.2; hp.x *= 1.1547;',
    '    hp.x += 0.5 * mod(floor(hp.y), 2.0);',
    '    vec2 f = abs(fract(hp) - 0.5);',
    '    float cell = 0.5 - max(f.x, f.y);',
    '    float aa = max(fwidth(cell), 0.01);',
    '    base *= 1.0 - (1.0 - smoothstep(0.10 - aa, 0.10 + aa, cell)) * 0.42;',
    '  }',
    '  float d = max(dot(n, uLight), 0.0);',
    /* a soft wrap, so the terminator is candy-soft rather than a hard edge */
    '  float wrap = max((dot(n, uLight) + 0.45) / 1.45, 0.0);',
    '  float sky = 0.5 + 0.5 * n.y;',
    '  vec3 amb = mix(uBounce, uSky, sky);',
    '  vec3 col = base * (amb + wrap * 0.62 + d * 0.38);',
    /* light coming through the sweet */
    '  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.4);',
    '  col += base * rim * vStyle.w;',
    /* the sugar shell */
    '  vec3 h = normalize(v + uLight);',
    '  col += vec3(pow(max(dot(n, h), 0.0), 54.0) * 0.55 * vStyle.x);',
    /* freshly broken: a white pop that fades */
    '  col = mix(col, vec3(1.0), clamp(vStyle.z, 0.0, 1.0) * 0.72);',
    /* No distance fade. There were three goes at one and all three were
       worse than the edge they were hiding: it bleached the far half of the
       shop to paper, it turned the backdrop into a white bank across the
       sky, and even matched exactly to the horizon colour it still read as
       weather indoors. A sweet shop is lit, not misty. The edge is pushed
       out of the way instead - see DRAW_PAD in world.js. */
    '  if (kill > 0.5) discard;',
    '  frag = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var SHADOW_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec3 vNrm;',
    'in vec4 vCol;',
    'in vec4 vStyle;',
    'in vec3 vWorld;',
    'in vec3 vObj;',
    'out vec4 frag;',
    'void main() {',
    /* warm and light: a hard grey shadow drains the colour out of the floor */
    '  frag = vec4(0.46, 0.33, 0.50, 0.21);',
    '}'
  ].join('\n');

  /* THE LINE THE LIQUORICE LEAVES.

     Same vertex shader, same instance layout, same disc mesh the spills
     use - all that differs is that this one has an alpha and so can fade.
     The alpha rides in the flash slot of the style vector, which nothing
     flat on the floor was using.

     Two shapes make it read as syrup rather than as a row of coins: it is
     darkest in the middle, where more of it pooled, and it loses its edge
     over the outer half, so where two marks overlap there is no rim
     between them. */
  var TRAIL_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec3 vNrm;',
    'in vec4 vCol;',
    'in vec4 vStyle;',
    'in vec3 vWorld;',
    'in vec3 vObj;',
    'uniform float uTime;',
    'uniform float uGrain;',
    'out vec4 frag;',
    'float thash(vec2 p) {',
    '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);',
    '}',
    'void main() {',
    '  float rr = length(vObj.xz);',
    '  float soft = 1.0 - smoothstep(0.60, 1.0, rr);',
    '  vec3 col = vCol.rgb * (0.78 + 0.50 * rr);',
    /* one wet highlight, offset towards the light, so it looks like
       something still shining rather than something painted */
    '  float sheen = max(0.0, 1.0 - length(vObj.xz - vec2(-0.24, -0.24)) * 2.1);',
    '  col += vec3(0.30, 0.22, 0.30) * pow(sheen, 3.0);',
    '  float a = vStyle.z * soft;',
    /* THE SPARKLES ARE ON THE FLOOR, NOT ON THE MARK.

       Keyed to vWorld, which is where the fragment IS, rather than to
       vObj, which is where it is inside its own disc. Keyed to the disc
       they would be the same few dots on every mark and they would travel
       along with the ball - a texture, not a trail of glitter. Keyed to
       the world they stay where they were dropped and the ball rolls away
       from them.

       uGrain carries the ball's size, so a cell is always about a third of
       a radius: the same glitter at 7mm and at twelve metres. */
    '  vec2 g = vWorld.xz * uGrain;',
    '  vec2 cell = floor(g), f = fract(g) - 0.5;',
    '  float h = thash(cell);',
    '  vec2 at = (vec2(thash(cell + 3.1), thash(cell + 9.7)) - 0.5) * 0.62;',
    '  float dd = length(f - at);',
    /* each keeps its own beat, so they do not all blink together */
    '  float tw = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 3.4 + h * 41.0));',
    '  float spark = step(0.82, h) * (1.0 - smoothstep(0.04, 0.17, dd)) * tw;',
    '  spark *= soft * step(0.02, vStyle.z);',
    '  col = mix(col, vec3(1.00, 0.93, 0.99), spark * 0.92);',
    '  a = min(1.0, a + spark * 0.55);',
    '  frag = vec4(col, a);',
    '}'
  ].join('\n');

  /* ---------- the light around a power-up ----------

     A prize has to be seen from across the shop, and the sweet itself
     cannot do it: it is the same size and the same shading as the food.
     So it gets light, which nothing else in the game has.

     ADDITIVE LIGHT DOES NOT WORK HERE, and that is worth writing down:
     this shop is white icing under a white sky, so adding to it adds
     nothing - the first cut of this was invisible from four feet away.
     What reads on white is SATURATION. So the glow paints its own colour
     over the background instead of brightening it, and the brightness is
     spent on a small hot middle and on rays.

     Three pieces, one shader, chosen by vStyle.y:

       the HALO, a sphere with no surface, shaded by how much of it the
       eye looks through, so it has no edge to give it away;
       the RAYS, which are the same halo spiked in SCREEN space - the one
       thing in the game that is drawn flat to the camera, because a star
       of light is a thing that happens in your eye, not in the world;
       the POOL, a ring of colour on the floor beneath it, which is what
       tells you where a prize stands when a sweet is in the way.

     None of them writes depth: light hides nothing behind it. */
  var HALO_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec4 vCol;',
    'in vec4 vStyle;',          /* radius, pool?, strength, phase */
    'in vec3 vWorld;',
    'in vec3 vObj;',
    'uniform mat4 uViewProj;',
    'uniform vec3 uEye;',
    'uniform float uTime;',
    'uniform float uCalm;',
    'uniform float uAspect;',
    'out vec4 frag;',
    'void main() {',
    '  float R = max(vStyle.x, 1e-4);',
    '  float ph = vStyle.w * 6.2832;',
    '  float beat = 0.82 + 0.18 * sin(uTime * 3.1 + ph);',
    '  beat += 0.05 * sin(uTime * 11.0 + ph * 2.3);',
    '  beat = mix(1.0, beat, uCalm);',
    /* DEEPENED, and that is not a taste call: the prize colours are
       pastel, the shop is icing, and a pale glow on a pale floor is no
       glow. Dropped a fifth and pushed away from grey, gold stops being
       another marshmallow and becomes amber. */
    '  float lum = dot(vCol.rgb, vec3(0.299, 0.587, 0.114));',
    '  vec3 col = clamp(mix(vec3(lum), vCol.rgb, 1.45) * 0.80, 0.0, 1.0);',
    '  float a;',
    '  if (vStyle.y > 0.5) {',
    /* the pool: a ring, hollow in the middle so it rings the prize
       rather than washing it out */
    '    float rr = length(vObj.xz);',
    '    float ring = smoothstep(0.30, 0.74, rr) * (1.0 - smoothstep(0.80, 1.0, rr));',
    '    float fill = (1.0 - smoothstep(0.0, 0.86, rr)) * 0.30;',
    '    a = (ring * 0.78 + fill) * vStyle.z * beat;',
    '  } else {',
    /* how near the eye ray passes the middle of the glow: 1 dead on, 0
       at the rim, with no mesh edge anywhere in the answer */
    '    vec3 c = vWorld - vObj * R;',
    '    vec3 ray = normalize(vWorld - uEye);',
    '    vec3 ec = c - uEye;',
    '    float tc = dot(ec, ray);',
    '    float bb = sqrt(max(0.0, dot(ec, ec) - tc * tc));',
    '    float k = clamp(1.0 - bb / R, 0.0, 1.0);',
    '    if (k <= 0.002) discard;',
    '    float core = pow(k, 3.0);',
    '    float wide = pow(k, 0.75);',
    /* the star. Both points go through the same matrix, so this is the
       direction out from the prize ON SCREEN, aspect corrected. */
    '    vec4 cc = uViewProj * vec4(c, 1.0);',
    '    vec4 pc = uViewProj * vec4(vWorld, 1.0);',
    '    vec2 d2 = (pc.xy / pc.w - cc.xy / cc.w) * vec2(uAspect, 1.0);',
    '    float an = atan(d2.y, d2.x) + uTime * 0.35 * uCalm + ph;',
    '    float spike = pow(abs(sin(an * 3.0)), 9.0)',
    '                + pow(abs(sin(an * 3.0 + 1.5708)), 22.0) * 0.5;',
    '    float rays = spike * wide * (1.0 - core) * 0.95;',
    '    a = (core * 0.74 + wide * 0.38 + rays) * vStyle.z * beat;',
    /* only the very middle goes white: the rest keeps its colour, which
       is the only thing that shows against icing */
    '    col = mix(col, vec3(1.0), pow(k, 7.0) * 0.85);',
    '  }',
    '  frag = vec4(col, clamp(a, 0.0, 1.0));',
    '}'
  ].join('\n');

  /* THE AURA, AND THE REASON IT IS NOT A STICKER.

     A shell a third again the ball's size, drawn last, lit by nothing.
     Two things on it:

       the rim, which is 1 - |n.v| to a power, so the shell is invisible
       looked at straight on and only gathers where it turns away - which
       is the whole of why a glow reads as coming OFF something rather
       than as a ball inside a bubble;

       and the arcs, which are a contour band of smooth noise. Not lines
       drawn as lines: what is left of a smooth field between two nearby
       thresholds is thin, forked and closes on itself, and that is what
       an arc looks like. The field is sampled over the direction out
       from the centre and scrolled DOWNWARD in the sample, so the
       pattern climbs the shell.

     The shell is composed with no rotation, so this is all in a frame
     that does not spin with the ball: the arcs climb while the ball
     rolls underneath them.

     uPower is the wind-up, not the clock. Drifting, there is a faint
     edge and nothing else; wound right up or holding the boost, it
     crackles. That is the only reason it is worth having. */
  var AURA_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec3 vNrm;',
    'in vec4 vCol;',
    'in vec4 vStyle;',
    'in vec3 vWorld;',
    'in vec3 vObj;',
    'uniform vec3 uEye;',
    'uniform float uTime;',
    'uniform float uPower;',
    'uniform float uBolt;',
    'uniform float uMode;',          /* 0 a forcefield, 1 fog */
    'uniform vec3 uCentre;',         /* the fog's own geometry, so it can */
    'uniform float uFogR;',          /* be measured through rather than */
    'uniform float uBallR;',         /* painted on */
    'uniform vec3 uFog;',
    'uniform vec3 uSpark;',
    'out vec4 frag;',
    'float ahash(vec2 p) {',
    '  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);',
    '}',
    'float anoise(vec2 p) {',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = ahash(i), b = ahash(i + vec2(1.0, 0.0));',
    '  float c = ahash(i + vec2(0.0, 1.0)), d = ahash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'void main() {',
    '  vec3 n = normalize(vNrm);',
    '  vec3 v = normalize(uEye - vWorld);',
    '  float fres = 1.0 - abs(dot(n, v));',
    '  vec3 d = normalize(vObj);',
    /* A RING AND NOT A WASH. The fourth power keeps the haze at the
       shell's own edge, which is a third outside the ball, so almost all
       of it lands on the background rather than over the paint. A lower
       power put a blue film over the whole face of the ball and read as
       a dirty window, not as a glow. */
    '  float ring = pow(fres, 3.6);',
    /* and more of it above than below, because what comes off something
       winding up goes up */
    '  float up = 0.55 + 0.45 * clamp(d.y * 1.6 + 0.25, 0.0, 1.0);',
    /* no seam: the sample is a smooth function of the direction itself,
       not of an angle that has to wrap somewhere. High frequency, because
       a contour of a SLOW field is a broad swathe - at 2.3 cycles from
       pole to pole this drew three fat bands across the ball. */
    '  float climb = d.y * 7.0 - uTime * 2.2;',
    '  float round1 = d.x * 7.5 + d.z * 3.2;',
    '  float f = anoise(vec2(round1, climb));',
    '  f += 0.5 * anoise(vec2(d.z * 15.0 - d.x * 5.0, climb * 2.0 + 4.0));',
    '  f /= 1.5;',
    /* the contour band, and it is narrow: 0.08 of the field either side of
       nothing is a filament a few pixels wide */
    '  float arc = smoothstep(0.735, 0.775, f) * (1.0 - smoothstep(0.775, 0.815, f));',
    '  float flick = 0.45 + 0.55 * anoise(vec2(uTime * 8.0, 11.0));',
    '  float lift = 0.20 + 0.80 * clamp(uPower, 0.0, 1.0);',
    '  float glow = ring * up * 0.42 * (0.28 + 0.72 * lift);',
    /* the arcs keep to the edge too, where there is background behind
       them to be seen against */
    '  float bolt = arc * smoothstep(0.30, 0.95, fres) * flick * 0.62 * lift * uBolt;',
    /* The ball's own blue, pushed up towards the light. Painting the raw
       body colour over a dark floor makes a stain; this reads as a glow
       against the brown of the bay AND as a blue haze against the icing. */
    '  vec3 haze = mix(vCol.rgb, vec3(0.40, 0.80, 1.00), 0.55);',
    '  vec3 hot = vec3(0.78, 0.95, 1.00);',

    /* ---- AND THE OTHER KIND IS FOG, WHICH IS NOT A SHELL AT ALL.

       Everything above draws a SURFACE. The contour runs round the sphere
       and the fresnel rim closes it, and that is why it reads as a thing
       the ball is sitting inside - a shield. Licking flames up the same
       sphere was the same mistake in a different pattern: still a skin,
       still brightest where the skin turns away.

       Fog is the other way round. You see fog where you are looking
       through a LOT of it, so it is thickest flat on and thinnest at the
       edges, which is the exact opposite of a rim. So this works it out
       properly instead of faking it, which costs one square root:

         the ray from the eye through this fragment passes the ball's
         centre at a distance bb. The fog ball of radius R gives it a
         half-chord of sqrt(R*R - bb*bb); the sweet itself, radius rr,
         takes sqrt(rr*rr - bb*bb) of that back out. What is left is how
         much fog that ray actually crossed.

       It comes out as a halo pressed up against the sweet and thinning
       away outwards, with a soft wash over the sweet's own face - the fog
       that is in FRONT of it - and it needs no rim term anywhere.

       The lumps are sampled at a point half way along that crossing, out
       in the volume, rather than on the sphere. That is what makes it
       parallax as the camera swings: the lumps sit still in the air while
       the shell they are drawn on moves. On the surface they would slide
       with it and give the game away at once. */
    '  if (uMode > 0.5) {',
    '    vec3 ec = uCentre - uEye;',
    '    vec3 ray = normalize(vWorld - uEye);',
    '    float tc = dot(ec, ray);',
    '    float bb = sqrt(max(0.0, dot(ec, ec) - tc * tc));',
    '    float fb = sqrt(max(0.0, uFogR * uFogR - bb * bb));',
    '    float rb = sqrt(max(0.0, uBallR * uBallR - bb * bb));',
    '    float thick = (fb - rb) / uFogR;',
    '    if (thick <= 0.001) discard;',
    /* out in the air, half way through what the ray crossed */
    '    vec3 q = (vWorld + ray * (fb - rb) * 0.5 - uCentre) / uFogR;',
    /* two slow sheets on different planes: enough to read as volume, and
       it drifts rather than boils - fog is not smoke */
    '    float n1 = anoise(vec2(q.x * 2.2 + q.z * 0.9, q.y * 2.0 - uTime * 0.33));',
    '    float n2 = anoise(vec2(q.z * 3.1 - q.x * 1.3, q.y * 2.6 - uTime * 0.47 + 9.0));',
    '    float lump = (n1 * 0.65 + n2 * 0.45) / 1.1;',
    /* 0.80, not 0.46. Measured on the icing floor: at 0.46 the thickest
       part of the halo moved a channel by 47 of 255 and read as a faint
       tint rather than as weather. A mid violet over a near-white floor
       simply has less room than it looks like it has. */
    '    glow = thick * (0.42 + 0.58 * lump) * 0.80 * (0.45 + 0.55 * lift);',

    /* ---- and the lightning, which is IN the fog and almost never.

       A slot every second and a half; most of them are empty, and the one
       that is not decays away in about a fifth of a slot - so a flicker
       somewhere inside the cloud every four seconds or so, gone before
       you have quite looked at it.

       The shape is a contour band of a sharper field through the same
       volume, which is thin and forks and closes on itself the way an arc
       does. Multiplied by the fog's own thickness, so it can only ever
       appear where there is fog for it to be inside. */
    '    float beat = uTime * 0.62;',
    '    float slot = floor(beat), ph = fract(beat);',
    '    float seed = anoise(vec2(slot * 1.7, 5.0));',
    '    float env = step(0.58, seed) * exp(-ph * 13.0)',
    '              * (0.55 + 0.45 * anoise(vec2(uTime * 31.0, slot)));',
    '    float lf = anoise(vec2(q.x * 7.0 + q.z * 3.0 + seed * 20.0,',
    '                           q.y * 6.0 + seed * 13.0));',
    '    lf += 0.5 * anoise(vec2(q.z * 13.0 - q.x * 5.0, q.y * 11.0 + seed * 31.0));',
    '    lf /= 1.5;',
    '    float arc2 = smoothstep(0.740, 0.785, lf)',
    '               * (1.0 - smoothstep(0.785, 0.830, lf));',
    '    bolt = arc2 * env * thick * 0.75 * (0.35 + 0.65 * lift) * uBolt;',
    '    haze = uFog;',
    '    hot = uSpark;',
    '  }',

    '  float a = glow + bolt;',
    '  if (a < 0.003) discard;',
    '  frag = vec4((haze * glow + hot * bolt) / a, a);',
    '}'
  ].join('\n');

  /* A full-screen gradient, with no buffer at all: three vertices generated
     from gl_VertexID, pushed to the far plane with depth writes off. */
  var SKY_VS = [
    '#version 300 es',
    'out vec2 vUv;',
    'void main() {',
    '  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);',
    '  vUv = p * 0.5 + 0.5;',
    '  gl_Position = vec4(p, 1.0, 1.0);',
    '}'
  ].join('\n');

  var SKY_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 vUv;',
    'uniform vec3 uTop;',
    'uniform vec3 uHorizon;',
    'out vec4 frag;',
    'void main() {',
    '  float t = pow(clamp(vUv.y, 0.0, 1.0), 0.78);',
    '  vec3 col = mix(uHorizon, uTop, t);',
    /* a warm bloom just above the horizon, so the sky has somewhere to be */
    '  col += vec3(1.0, 0.80, 0.62) * pow(1.0 - clamp(vUv.y * 1.35, 0.0, 1.0), 3.0) * 0.07;',
    '  frag = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var GROUND_VS = [
    '#version 300 es',
    'layout(location=0) in vec2 aXZ;',
    'uniform mat4 uViewProj;',
    'uniform vec2 uCentre;',
    'uniform float uSpan;',
    'out vec2 vXZ;',
    'void main() {',
    '  vec2 p = uCentre + aXZ * uSpan;',
    '  vXZ = p;',
    '  gl_Position = uViewProj * vec4(p.x, 0.0, p.y, 1.0);',
    '}'
  ].join('\n');

  /* An icing floor: big pastel squares with hundreds of sprinkles scattered
     over them. Both are procedural, so the whole ground is still one quad
     and six vertices.

     The squares and the sprinkles both FADE OUT as a cell shrinks below a
     pixel - the mix towards the flat average is a hand-rolled mip, and
     without it the floor boils with aliasing the moment the camera pulls
     back, which it does constantly in this game. */
  var GROUND_FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 vXZ;',
    'uniform float uGrid;',
    'out vec4 frag;',
    'float hash(vec2 p) {',
    '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);',
    '}',
    'void main() {',
    '  vec3 icing = vec3(1.00, 0.95, 0.97);',
    '  vec3 mint  = vec3(0.87, 0.96, 1.00);',
    '  float cell = uGrid * 1.7;',
    '  vec2 cc = floor(vXZ / cell);',
    '  float chk = mod(cc.x + cc.y, 2.0);',
    '  vec3 col = mix(icing, mint, chk);',
    '  vec2 fw = fwidth(vXZ / cell);',
    '  float mip = clamp(max(fw.x, fw.y) * 1.6, 0.0, 1.0);',
    '  col = mix(col, (icing + mint) * 0.5, mip);',
    /* sprinkles, one per sub-cell that draws a high enough number */
    '  float sc = uGrid * 0.13;',
    '  vec2 sp = vXZ / sc;',
    '  vec2 si = floor(sp);',
    '  vec2 sf = fract(sp) - 0.5;',
    '  float pick = hash(si);',
    '  vec2 off = vec2(hash(si + 11.3), hash(si + 7.7)) - 0.5;',
    /* a dash, not a blob: turn the cell by a hashed angle and squash one
       axis, so they scatter like hundreds-and-thousands */
    '  float ang = hash(si + 5.5) * 6.2832;',
    '  vec2 q = sf - off * 0.5;',
    '  q = vec2(q.x * cos(ang) - q.y * sin(ang), q.x * sin(ang) + q.y * cos(ang));',
    '  float dd = length(vec2(q.x, q.y * 2.6));',
    '  float r = 0.17 + hash(si + 3.9) * 0.07;',
    '  float aa = max(fwidth(dd), 0.004);',
    '  float dot0 = (1.0 - smoothstep(r - aa, r + aa, dd)) * step(0.42, pick);',
    '  vec2 sfw = fwidth(sp);',
    '  dot0 *= 1.0 - clamp(max(sfw.x, sfw.y) * 0.9, 0.0, 1.0);',
    '  float hue = hash(si + 23.1);',
    '  vec3 s1 = hue < 0.25 ? vec3(1.00, 0.42, 0.56)',
    '          : hue < 0.50 ? vec3(0.38, 0.80, 1.00)',
    '          : hue < 0.75 ? vec3(1.00, 0.78, 0.26)',
    '                       : vec3(0.52, 0.88, 0.50);',
    '  col = mix(col, s1, dot0 * 0.92);',
    '  frag = vec4(col, 1.0);',
    '}'
  ].join('\n');

  /* Bright and warm. The horizon colour is still its own number rather
     than the top of the sky, because a sweet shop's far wall catches more
     bounce off the floor than its ceiling does - but nothing fades into
     it any more. There is no fog. */
  /* Geliton: a green that is nobody else's. Checked against the two floor
     tiles the way every ground feature here has to be - it is the thing a
     new player is meant to spot first, so it cannot be another pastel. */
  var GEL_COL = [0.20, 0.80, 0.52];

  var SKY_TOP = [0.38, 0.66, 0.99];
  var SKY_HORIZON = [0.81, 0.78, 0.94];
  var AMB_SKY = [0.92, 0.95, 1.00];
  var AMB_BOUNCE = [0.62, 0.56, 0.62];

  /* THE TRAIL, IN DISTANCE AND NOT IN TIME.

     A mark goes down every time the ball has rolled a third of its own
     radius, which is a DISTANCE: the line is unbroken at a crawl and does
     not turn into a dotted line when you are flying, because at speed the
     gap is covered by laying more of them, not by stretching them. Fifty
     marks at a third of a radius each is about sixteen ball-widths of
     line behind you.

     The life is in simulated seconds, so it does not change with the
     frame rate, and it is what ends the line when you stop: stand still
     and the trail you are sitting on drains away rather than hanging
     there for ever.

     The width is from the ball, not fixed, so the line is the ball's own
     line all the way from 7mm to the size of a bus - and a mark KEEPS the
     width it was laid at, which is why an old stretch stays thin behind a
     ball that has since grown. */
  var TRAIL_N = 110;        /* marks kept at once */
  var TRAIL_LIFE = 4.5;     /* simulated seconds before one has gone */
  /* A SEVENTH of a radius between marks, not a third.

     At a third the discs showed. Each one is translucent, so where two
     overlap the floor gets both and goes darker, and at that spacing the
     overlap runs 2, 3, 2, 3 along the line - which draws a chain of beads
     and not a line of syrup. You could count them in the screenshot.

     Closer together, every point inside the line sits under seven or eight
     marks instead of two or three, so the count barely wavers and the
     scallop both shrinks and shortens until there is nothing to see. The
     price is paid once in TRAIL_A, which comes down to match: seven at
     0.14 each land on the same darkness as three at 0.62. */
  var TRAIL_STEP = 0.15;    /* how far you roll between marks, in ball radii */
  var TRAIL_WIDE = 0.56;    /* a mark's radius, same units */
  var TRAIL_THICK = 0.05;   /* ...and how deep the syrup stands */
  /* How dark one is at its freshest.

     Measured on the icing rather than guessed at, and this is what ONE
     mark contributes - seven or eight of them stack at any point inside
     the line, which is where the darkness comes from. At a per-mark 0.30
     and a third of a radius apart the line was a pale lavender wash, the
     right shape and the wrong stuff: the floor under the brightest tenth
     of it went only from 227 to 201, a contrast of 1.32 to 1. Liquorice is
     nearly black and ought to look it. */
  var TRAIL_A = 0.14;
  var TRAIL_JUMP = 6.0;     /* slack, in ball radii, on "could it have rolled there" */

  /* Both shells, as a share of the ball: outside the lumps stuck all over
     it (those reach 1.22) so neither ever cuts through one. The flame
     stands wider than the shield, because a shield is a skin on a thing
     and a flame is bigger than what is burning. */
  var FIELD_R = 1.34;
  /* The fog stands further out than the shield, and it has to: the halo
     IS the gap between the two spheres, so at 1.34 there would be almost
     no fog to look through. */
  var FOG_R = 1.85;

  function Renderer(canvas) {
    var gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;

    this.prog = G.program(gl, VS, FS);
    this.shadowProg = G.program(gl, VS, SHADOW_FS);
    this.groundProg = G.program(gl, GROUND_VS, GROUND_FS);
    this.skyProg = G.program(gl, SKY_VS, SKY_FS);
    this.trailProg = G.program(gl, VS, TRAIL_FS);
    this.auraProg = G.program(gl, VS, AURA_FS);
    this.haloProg = G.program(gl, VS, HALO_FS);
    this.skyVao = gl.createVertexArray();

    /* One batch per SHAPE. A jawbreaker is a sphere because it is a sphere,
       and a doughnut has a hole; neither reads as a bevelled box however it
       is shaded. The cost is a handful of extra instanced draws, which at
       this instance count does not show up in the frame time at all. */
    var sweet = G.roundedBoxMesh(4, 0.26);
    var orb = G.sphereMesh(2);
    var ring = G.torusMesh(28, 12, 0.42);
    var worm = G.wormMesh(26, 10);
    var star = G.starMesh();
    /* the drawn disc is now the whole generated disc, so these hold far
       more than they used to */
    this.boxes = new G.Batch(gl, sweet, 3000);
    this.orbs = new G.Batch(gl, orb, 2400);
    this.rings = new G.Batch(gl, ring, 700);
    this.worms = new G.Batch(gl, worm, 800);
    this.stars = new G.Batch(gl, star, 700);
    this.stuck = new G.Batch(gl, sweet, 380);
    this.stuckOrbs = new G.Batch(gl, orb, 300);
    this.stuckRings = new G.Batch(gl, ring, 120);
    this.stuckWorms = new G.Batch(gl, worm, 140);
    this.stuckStars = new G.Batch(gl, star, 140);
    /* The ground features: a spill, a slide, a straw. A full batch is not
       an error, it is a hazard that silently is not drawn, so these are set
       from a measurement rather than a guess - and so are the sweet batches
       above. Over four 240s runs at the new draw radius, tools/batches.js
       put the worst frame at 739 boxes, 949 orbs, 80 rings, 228 worms, 172
       stars, and of the ground features at most 4 of any one kind. */
    this.puddles = new G.Batch(gl, G.spillMesh(), 24);
    /* A lake fills the screen when you are standing in one, so its rim
       gets segments a puddle has no use for; there is only ever one or
       two of them down. */
    this.lakeDiscs = new G.Batch(gl, G.spillMesh(256, 12), 8);
    this.ramps = new G.Batch(gl, G.rampMesh(), 24);
    this.pipes = new G.Batch(gl, G.pipeMesh(), 32);
    /* GELITON, in both the places it appears.

       `blobs` are the ones lying about on the floor and `stuckGel` are the
       splats they leave on the ball. Both are the spill mesh - a dome that
       tapers only at the very rim, which is what a liquid standing on a
       flat surface does - rather than any of the five sweet shapes, and
       both are shaded as poured sugar. That is the whole of "it should
       stick like a liquid and not like the cubes": a different mesh and a
       different material, not the same lump in a different colour. */
    this.blobs = new G.Batch(gl, G.spillMesh(44, 4), 96);
    /* the liquid showing in the sweets that have some: the tea in the
       teacup, the caramel in the bar */
    this.fills = new G.Batch(gl, G.spillMesh(30, 3), 140);
    this.stuckGel = new G.Batch(gl, G.spillMesh(28, 3), 90);
    /* FIRST in the list, so a lake draws under the blobs and the spills
       that sit at its edge rather than over them. */
    this.grounds = [this.lakeDiscs, this.puddles, this.ramps, this.pipes,
                    this.blobs];
    /* THERE IS NO BACKDROP ANY MORE, and that is the point.

       There was a ring of tall sweets drawn at the draw edge to stand in
       for a horizon. Two things were wrong with it and they were the same
       thing: it was scenery you could never reach, and it was big enough
       to be a wall across the top of the screen. "What are these giant
       things? instead of trying to block the view, populate it."

       So the far distance is REAL now - see FAR_PAD in world.js. The
       generator scatters genuine sweets out to FAR_PAD view-radii, the
       loop below draws anything out there that is still worth a pixel, and
       every one of them is a sweet you can roll up once you are big
       enough. Nothing is painted on. */
    this.shapes = [this.boxes, this.orbs, this.rings, this.worms, this.stars];
    this.stuckShapes = [this.stuck, this.stuckOrbs, this.stuckRings,
                        this.stuckWorms, this.stuckStars];
    this.ball = new G.Batch(gl, orb, 1);
    /* The ball's shadow is ONE sphere, not the three hundred stuck pieces
       drawn flat on top of each other. Each piece at 21% alpha composited
       with its neighbours into a near-black puddle that followed the ball
       around like an oil slick. */
    this.ballShadow = new G.Batch(gl, orb, 1);

    /* The trail, and the shell the arcs live on. Both are one ball's
       worth of geometry, so neither needs measuring against a worst
       frame the way the scatter batches do.

       The trail gets a COARSE disc - 36 sides and two rings, not the 128
       and 6 a spill is drawn with. A mark is flatter than a coin and the
       marks lie on top of each other, so the only part of the outline
       you ever see is the one at each end of the line. Measured: 108
       triangles a mark against 1530, for the same picture. */
    this.trail = new G.Batch(gl, G.spillMesh(36, 2), TRAIL_N);
    this.trailMark = new Float32Array(TRAIL_N * 4);   /* x, z, r, laid at */
    this.trailHead = 0;        /* where the next one goes */
    this.trailN = 0;           /* how many are alive */
    this.trailX = 0; this.trailZ = 0;   /* where the last one went down */
    this.trailPX = 0; this.trailPZ = 0; /* ...and where the ball was last frame */
    this.trailSp = 0;          /* how fast it was going then */
    this.trailWas = -1;        /* the skin it was laid by */
    this.trailT = -1;          /* and the clock it was laid against */
    /* The light on a power-up: the glow in the air, and the pool it
       throws on the floor. One each, and a couple spare. */
    this.halos = new G.Batch(gl, orb, 12);
    this.pools = new G.Batch(gl, G.spillMesh(40, 2), 12);
    this.aura = new G.Batch(gl, orb, 1);
    this.auraAt = new Float32Array(3);
    this.auraMode = 0; this.auraR = 1; this.auraBallR = 1;
    this.auraFog = [1, 1, 1]; this.auraSpark = [1, 1, 1];

    var quad = new Float32Array([-1,-1, 1,-1, 1,1, -1,-1, 1,1, -1,1]);
    this.groundVao = gl.createVertexArray();
    gl.bindVertexArray(this.groundVao);
    var qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.proj = M.mat4();
    this.view = M.mat4();
    this.vp = M.mat4();
    this.shadowVP = M.mat4();
    this.shadowMat = M.mat4();

    this.eye = M.v3(0, 3, 6);
    this.at = M.v3(0, 0, 0);
    this.up = M.v3(0, 1, 0);
    this.light = M.v3(0, 0, 0);
    M.norm3(this.light, M.v3(0.42, 0.80, 0.42));

    this.rig = new C.Rig();
    this.skin = 0;                  /* which of BALLS you are playing as */
    this.w = 1; this.h = 1;
    this.calm = false;
    this.wave = 0;
    this.ballX = 0; this.ballZ = 0; this.ballRad = 1;

    /* the shadow projection: drop every point onto y=0 along the light */
    var L = this.light;
    var m = this.shadowMat;
    M.mIdent(m);
    m[4] = -L[0] / L[1];
    m[5] = 0;
    m[6] = -L[2] / L[1];

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }

  Renderer.prototype.resize = function (w, h, dpr) {
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  };

  /* The camera sits behind and above, at a distance proportional to the ball,
     so the ball keeps the same share of the screen however big it gets - the
     same self-similarity the world generation is built on.

     The yaw lives in cam.js and is deliberately NOT allowed to chase the
     ball; read the top of that file for what happens when it does. */
  Renderer.prototype.follow = function (world, dt, snap) {
    var b = world.ball;
    var rig = this.rig;
    rig.calm = this.calm;
    rig.update(b, world.topSpeed(), snap ? 1 : dt, !!snap);
    rig.place(this.eye, this.at, b);

    if (rig.kick > 0 && !this.calm) {
      /* a crunch rattles the camera, never the control frame */
      var k = rig.kick * rig.kick * b.r * 0.10;
      this.eye[0] += Math.sin(world.time * 83) * k;
      this.eye[1] += Math.sin(world.time * 97) * k;
      this.eye[2] += Math.cos(world.time * 71) * k;
    }

    /* The far plane sits comfortably past the draw radius, because the
       draw radius is what actually decides what you can see: nothing is
       drawn beyond the circle the generator keeps full. With no fade over
       it that circle is a real edge, and the only honest answer is to put
       it further away than you care to look - which is what DRAW_PAD in
       world.js now does. */
    /* ...and it is the FAR pad, not the draw pad. The generator strews
       sweets out to FAR_PAD view-radii now; clipped at the draw pad's 3.2
       times 1.35, everything from four and a third view-radii outwards was
       behind the far plane and simply gone. The horizon the far scatter
       exists to fill was being cut off by the frustum that was sized for
       the world before it. */
    var drawR = world.viewR() * W.farPad();
    var far = Math.max(drawR * 1.15, rig.dist * 26);
    M.mPerspective(this.proj, 1.02, this.w / Math.max(1, this.h), b.r * 0.08, far);
    M.mLookAt(this.view, this.eye, this.at, this.up);
    M.mMul(this.vp, this.proj, this.view);
    M.mMul(this.shadowVP, this.vp, this.shadowMat);
  };

  /* 16 floats of matrix, 4 of colour, 4 of style. */
  /* `tint` rides in the colour's unused alpha: one spare number per
     instance that a pattern can read, which is how one doughnut mesh gives
     a chocolate one, a vanilla one, a strawberry one and a bare one. */
  function putStyle(data, off, c, gloss, kind, flash, bleed, tint) {
    data[off + 16] = c[0];
    data[off + 17] = c[1];
    data[off + 18] = c[2];
    data[off + 19] = tint === undefined ? 1 : tint;
    data[off + 20] = gloss;
    data[off + 21] = kind;
    data[off + 22] = flash;
    data[off + 23] = bleed;
  }

  /* Hard candy takes a tight bright highlight; soft candy lets the light
     through instead. One number each, read off the toughness that already
     decides whether the thing cracks or flops. */
  function gloss(tier) { return W.tierTough(tier) > 0 ? 1.0 : 0.42; }
  function bleed(tier) { return W.tierTough(tier) > 0 ? 0.20 : 0.38; }

  /* ---------- the balls you can play as ----------

     Looks only. Nothing here changes how the ball behaves: if one of them
     should roll differently, that is a thing to ask for and build, not to
     smuggle in behind a paint job.

     THE SWATCH IS A PROMISE. Each one was given one of the three patterns
     that wrap a sphere, because a plain sphere rolling across a flat floor
     reads as a sphere sitting still - and every one of those patterns
     mixes most of the surface to icing, so a swatch of solid yellow bought
     a white ball with yellow bands. Four of the six are now their own
     colour the whole way round (material 15: the same swirl, shaded rather
     than bleached, so it still reads as rolling). The two that keep a
     pattern are the ones asked for - the original gumball and the sherbet
     lemon - and their swatches show it, so no icon lies about what it
     gives you.

     `swatch` is what the button in the bay is painted with, written to
     match what the shader above actually does to each one. */
  var BALLS = [
    { id: 'gumball', name: 'Gumball',
      say: 'Hot pink, high shine, white swirl',
      swatch: 'repeating-conic-gradient(rgb(255,87,143) 0 22deg, ' +
              'rgb(255,252,245) 22deg 45deg)',
      col: [1.00, 0.34, 0.56], gloss: 1.3, mat: 1 },
    { id: 'jawbreaker', name: 'Jawbreaker',
      say: 'Pale, glassy, one colour all over',
      col: [0.94, 0.92, 0.98], gloss: 2.0, mat: 15 },
    { id: 'cherry', name: 'Cherry drop',
      say: 'Deep red, high shine, one colour all over',
      col: [0.93, 0.17, 0.24], gloss: 1.7, mat: 15 },
    /* The three marked below do something the others do not, so the bay
       SAYS what, in the same line that describes the paint. A ball that
       behaves differently and is only told apart by its colour is exactly
       the thing this game does not do.

       `shell` picks which of the two the sphere around it is drawn as,
       and they are not the same effect in two colours - see the mode
       branch in AURA_FS. */
    { id: 'raspberry', name: 'Blue raspberry',
      say: 'Deep blue, in a shield that crackles',
      shell: 'field', fogCol: [0.40, 0.80, 1.00], sparkCol: [0.78, 0.95, 1.00],
      col: [0.20, 0.47, 0.95], gloss: 1.6, mat: 15 },
    { id: 'sherbet', name: 'Sherbet lemon',
      say: 'Yellow and white, in a golden haze',
      shell: 'fog', fogCol: [1.00, 0.78, 0.26], sparkCol: [1.00, 0.97, 0.80],
      swatch: 'repeating-linear-gradient(rgb(252,209,56) 0 5px, ' +
              'rgb(253,250,243) 5px 10px)',
      col: [0.99, 0.82, 0.22], gloss: 0.7, mat: 5 },
    /* The ball is nearly black and what it leaves is not: the trail has
       its OWN colour, so a dark sweet can lay down a bright line. */
    /* It gets both: the line on the floor and the cloud around it, and
       the lightning inside the cloud is the colour of the line, so the
       two read as one sweet and not as two effects that landed on the
       same ball. */
    { id: 'liquorice', name: 'Liquorice',
      say: 'Black, in a violet haze, leaves a pink line',
      shell: 'fog', fogCol: [0.40, 0.26, 0.54], sparkCol: [1.00, 0.38, 0.74],
      trail: true, trailCol: [1.00, 0.16, 0.62],
      col: [0.26, 0.20, 0.31], gloss: 2.2, mat: 15 }
  ];
  var STAGE_TOP = [0.31, 0.19, 0.11];      /* the bay: cocoa */
  var STAGE_LOW = [0.19, 0.11, 0.06];      /* ...and the floor it rolls on */
  /* THE BALL HAS TO FIT IN THE STRIP THE PANEL LEAVES. The bay covers the
     top 70% of the viewport (70vh in the stylesheet), so the whole stage -
     floor line, ball and the air over its head - lives in the bottom 30%.
     Framed with the floor line AT 30% the ball stood on the panel's bottom
     edge and rose straight behind it, and all that showed was a sliver of
     pink above a brown line.

     So the floor sits just above the bottom of the screen and the ball is
     sized to stand clear of the panel's edge:
         base at STAGE_FLOOR, top at STAGE_FLOOR + BALL_H/2, both as a
         share of the full height, and the second must stay under 0.30. */
  var STAGE_FLOOR = 0.07;   /* where the floor line sits, up from the bottom */
  var BALL_H = 0.38;        /* ...and how much of the half-height the ball is */
  var STAGE_FOV = 0.80;

  var _qi = M.quat(), _pi = M.v3(), _li = M.v3();
  /* never written to: the trail and the aura are both composed in a frame
     that does not turn, which is the whole reason the arcs climb while the
     ball rolls underneath them */
  var _qid = M.quat(), _tp = M.v3();

  /* Turn +y onto `d`. The spill mesh stands up its own +y, so this is what
     lays a splat flat against the ball's skin wherever it landed, with the
     dome of it pointing out. Axis is cross(up, d) = (d.z, 0, -d.x), which
     is degenerate only straight up or straight down - and those two need
     no turn and half a turn respectively. */
  function qToDir(out, dx, dy, dz) {
    var ax = dz, az = -dx;
    var len = Math.sqrt(ax * ax + az * az);
    if (len < 1e-6) {
      M.qAxisAngle(out, 1, 0, 0, dy >= 0 ? 0 : Math.PI);
      return out;
    }
    var c = dy < -1 ? -1 : (dy > 1 ? 1 : dy);
    M.qAxisAngle(out, ax / len, 0, az / len, Math.acos(c));
    return out;
  }
  /* Past the full-density disc, how small a thing may be and still be
     drawn: its size over its distance, so it is an ANGLE. 0.012 radians is
     about seven pixels of a six-hundred-pixel screen, which is the size a
     sweet pops in at - below that it is a speck and costs a slot in the
     batch for nothing. It is what keeps the far scatter cheap: out there
     only the landmarks clear it, which is exactly what you can see of a
     real distance. */
  var FAR_ANG = 0.012;

  /* Lay what the ball is leaving behind, then fill the batch from what is
     still there.

     The fade is the SMALLER of two: how old a mark is, and how far back
     along the line it is. Either on its own is wrong. Age alone gives a
     line that is evenly dark for its whole length and then stops dead at
     the end of the buffer, because at any speed worth drawing a trail for
     all fifty marks were laid inside a second. Position alone gives a line
     that hangs there unchanged when you stop rolling. Together you get a
     line that tapers away behind you AND drains off the floor if you sit
     still, which is what syrup does. */
  Renderer.prototype.trailStep = function (world) {
    var b = world.ball, t = world.time, mk = this.trailMark;
    var bs = BALLS[this.skin], i, off;

    var dx = b.p[0] - this.trailX, dz = b.p[2] - this.trailZ;
    var moved = Math.sqrt(dx * dx + dz * dz);

    /* "COULD IT HAVE ROLLED THERE", not "is that a long way".

       A different ball does not inherit the last one's mess, and neither
       does a new world - the clock running backwards says so. The third
       case is the ball simply APPEARING somewhere, which must wipe the
       line or a stripe gets drawn across the map from where it was.

       The first try at that was a flat distance: further than six radii
       in one frame and start again. That is a speed dressed up as a
       distance, and it divides by the frame rate. Caught in the browser
       with the pane throttled to about a frame a second: a 35cm ball
       rolling at a gentle 2 units a second covers 2.1 in one of those
       frames, trips the test, and wipes itself EVERY FRAME - measured, 3
       marks held after two and a half seconds of rolling instead of the
       fifty it should have.

       So ask the ball how fast it is going. Twice the distance its own
       speed can account for over the time that has passed, plus a few
       radii of slack, is a hop nothing physical did - and that holds at
       any frame rate, which was the whole problem. */
    var hx = b.p[0] - this.trailPX, hz = b.p[2] - this.trailPZ;
    var hop = Math.sqrt(hx * hx + hz * hz);
    var sp = b.v ? Math.sqrt(b.v[0] * b.v[0] + b.v[2] * b.v[2]) : 0;
    var span = t - this.trailT;
    if (span < 0) span = 0;
    var could = (sp > this.trailSp ? sp : this.trailSp) * span * 2.5 +
                TRAIL_JUMP * b.r;
    if (this.skin !== this.trailWas || this.trailT < 0 || t < this.trailT ||
        hop > could) {
      this.trailN = 0;
      this.trailHead = 0;
      this.trailX = b.p[0];
      this.trailZ = b.p[2];
      dx = dz = 0;
      moved = 0;
    }
    this.trailWas = this.skin;
    this.trailT = t;
    this.trailSp = sp;
    this.trailPX = b.p[0];
    this.trailPZ = b.p[2];
    this.trailLive = 0;
    this.trail.reset();
    if (!bs.trail) { this.trailN = 0; return; }

    /* AS MANY MARKS AS THE GROUND COVERED, not one a frame.

       One a frame is the obvious way to write this and it is wrong, and
       tools/trail.js is what said so: the gap then is not TRAIL_STEP at
       all, it is however far you moved since the last frame, so the line
       is correctly spaced only while you are slower than a third of a
       radius a frame. Above that it opens into a dotted line, and the
       faster you go the more dots - exactly backwards. Measured before
       the fix: 0.35 apart at a crawl, 0.40 flying, and 0.67 per radius on
       a 12m ball, which is a line of separate blobs.

       So the marks are laid ALONG the segment just travelled, stepping
       from where the last one went down. The loop is bounded by the
       buffer: past TRAIL_N there is nothing left to overwrite but the
       marks laid a moment ago in the same frame. */
    var step = TRAIL_STEP * b.r;
    if (moved >= step && step > 0) {
      var ux = dx / moved, uz = dz / moved;
      var walk = 0, lay = 0;
      while (moved - walk >= step && lay < TRAIL_N) {
        walk += step;
        off = this.trailHead * 4;
        mk[off] = this.trailX + ux * walk;
        mk[off + 1] = this.trailZ + uz * walk;
        mk[off + 2] = b.r * TRAIL_WIDE;
        mk[off + 3] = t;
        this.trailHead = (this.trailHead + 1) % TRAIL_N;
        if (this.trailN < TRAIL_N) this.trailN++;
        lay++;
      }
      this.trailX += ux * walk;
      this.trailZ += uz * walk;
    }

    for (i = 0; i < this.trailN; i++) {
      var k = i * 4;
      var age = t - mk[k + 3];
      if (age < 0 || age >= TRAIL_LIFE) continue;
      var back = (this.trailHead - 1 - i + TRAIL_N + TRAIL_N) % TRAIL_N;
      var fade = 1 - age / TRAIL_LIFE;
      var room = 1 - back / TRAIL_N;
      if (room < fade) fade = room;
      if (fade <= 0.01) continue;
      var r = mk[k + 2];
      /* it narrows as it soaks in, so the far end of the line tapers to a
         point instead of ending in a full-width disc */
      var w = r * (0.52 + 0.48 * fade);
      var sy = r * TRAIL_THICK / 1.9;
      off = this.trail.slot();
      if (off < 0) break;
      _tp[0] = mk[k];
      _tp[1] = r * 0.004 + sy * 0.9;
      _tp[2] = mk[k + 1];
      M.mCompose(this.trail.data, off, _qid, _tp, w, sy, w);
      /* fade^1.2, not fade^2: squared, the line was dark under the ball
         and gone a third of the way back, which is a smudge rather than a
         trail. What you see of it is mostly its middle - the freshest end
         is under the ball - so the middle is where it has to hold. */
      putStyle(this.trail.data, off, bs.trailCol || bs.col, 0, 0,
               TRAIL_A * Math.pow(fade, 1.2), 0);
      this.trailLive++;
    }
  };

  Renderer.prototype.build = function (world) {
    var b = world.ball, i, o, off;
    /* the generator keys its spawn ring off this, so they must agree:
       anything drawn further than the generator fills is bare floor, and
       anything spawned nearer than this is seen to appear */
    var view = world.viewR() * W.drawPad();
    var v2 = view * view;
    /* and the far scatter, which is thin enough to draw much further */
    var far = world.viewR() * W.farPad();
    var f2 = far * far;

    for (i = 0; i < this.shapes.length; i++) this.shapes[i].reset();
    this.fills.reset();
    for (i = 0; i < world.bodies.length; i++) {
      o = world.bodies[i];
      var dx = o.p[0] - b.p[0], dz = o.p[2] - b.p[2];
      var d2 = dx * dx + dz * dz;
      if (d2 > f2) continue;
      if (d2 > v2) {
        /* Out past the full-density disc, only what is still worth a pixel.
           The generator puts nothing but landmarks out there, so this
           throws away almost nothing - what it does do is guarantee the
           far loop can never cost more than the near one, whatever the
           generator is talked into placing. */
        var fsz = 2 * (o.h[0] > o.h[1] ? (o.h[0] > o.h[2] ? o.h[0] : o.h[2])
                                       : (o.h[1] > o.h[2] ? o.h[1] : o.h[2]));
        if (fsz * fsz < d2 * FAR_ANG * FAR_ANG) continue;
      }
      var def = W.tierDef(o.tier);
      /* a full batch skips THAT shape only: `break` here used to drop every
         remaining body of every other shape along with it */
      var bat = this.shapes[def.s || 0];
      off = bat.slot();
      if (off < 0) continue;
      /* No wobble. Something you failed to move used to buzz in place for
         a third of a second, which is a cartoon convention standing in for
         a reaction - and it had nothing behind it: the sweet did not move,
         you did not slow, the picture just vibrated. The reaction is real
         now and it happens in world.js: the blow is a two-body impulse, so
         it throws YOU back off the face and shoves the sweet along the
         floor by however far its own weight lets the blow carry it. A
         gobstopper your own size skids; the chocolate block does not
         visibly budge, which is the honest answer and the one that tells
         you to go and find something smaller. */
      M.mCompose(bat.data, off, o.q, o.p, o.h[0], o.h[1], o.h[2]);
      /* anything you cannot shift yet loses its shine, so the street reads at
         a glance - but it keeps its colour, and the bonk and the toast are
         what actually tell you why */
      var movable = world.canAbsorb(o) || o.live || o.fallen;
      var fl = this.calm ? 0 : o.flash;
      /* Knocked off you a moment ago: it pulses gently until you are allowed
         to pick it up again. Under reduced motion it holds a steady paler
         tint instead, because a blink IS the motion. */
      if (o.cool > 0) {
        var blink = this.calm ? 0.24
          : 0.17 + 0.15 * Math.sin(world.time * 7.0 + o.x0);
        /* the brighter of the two, so the burst reads on the way up and
           settles into the you-cannot-eat-me-yet blink on the way down */
        fl = fl > blink ? fl : blink;
      }
      var sk = W.skin(o.tier, o.skin);
      putStyle(bat.data, off, sk,
        gloss(o.tier) * (movable ? 1 : 0.32), sk[3], fl, bleed(o.tier), sk[4]);

      /* and what is IN it, if anything is. Laid on the top face in the
         sweet's own frame, so it tips when the sweet tips - until it is
         tipped far enough to spill, and then there is nothing left to
         draw. */
      var fdef = o.spilt ? null : W.fillOf(o.tier, o.skin);
      if (fdef) {
        var foff = this.fills.slot();
        if (foff >= 0) {
          var fw = (o.h[0] < o.h[2] ? o.h[0] : o.h[2]) * 0.74;
          _li[0] = 0; _li[1] = o.h[1] * 0.88; _li[2] = 0;
          M.qRot(_pi, o.q, _li);
          _pi[0] += o.p[0]; _pi[1] += o.p[1]; _pi[2] += o.p[2];
          M.mCompose(this.fills.data, foff, o.q, _pi, fw, fw * 0.16, fw);
          putStyle(this.fills.data, foff, fdef.c, 0.9, 16, 0, 0.5,
                   (o.skin % 7) / 7);
        }
      }
    }

    /* ---- the three rare sweets ----

       Each is drawn in its own SHAPE, taken from the batches the sweets
       already use: a hoop for sugar high, a cube for sugar crush, a ball
       for sugar swell. The colour is a second signal, never the only one,
       which is the rule everywhere else in here too. They turn on the spot
       and ride up and down a little so the eye catches them, and under
       reduced motion they simply sit still and glow instead. */
    this.halos.reset();
    this.pools.reset();
    for (i = 0; i < world.powers.length; i++) {
      var pu = world.powers[i];
      var pdx = pu.x - b.p[0], pdz = pu.z - b.p[2];
      if (pdx * pdx + pdz * pdz > v2) continue;
      var pdef = W.POWERS[pu.k];
      var pbat = this.shapes[pdef.s];
      off = pbat.slot();
      if (off < 0) continue;
      var age = world.time - pu.born;
      var bob = this.calm ? 0 : Math.sin(age * 2.6 + pu.spin) * pu.r * 0.26;
      var turn = this.calm ? pu.spin : pu.spin + age * 1.7;
      M.qAxisAngle(_qi, 0, 1, 0, turn);
      _pi[0] = pu.x; _pi[1] = pu.r * 1.35 + bob; _pi[2] = pu.z;
      M.mCompose(pbat.data, off, _qi, _pi, pu.r, pu.r, pu.r);
      /* glowing: full gloss, and the flash channel pulsed so it reads as
         lit rather than merely brightly painted */
      var glow = this.calm ? 0.42 : 0.30 + 0.22 * Math.sin(age * 5.2);
      putStyle(pbat.data, off, pdef.c, 1.0, 0, glow, 0.30, 1);

      /* and the light. The halo stands three and a half times the prize
         across, which is wide enough to be seen between two sweets; the
         pool is wider still and much fainter, so what you catch out of
         the corner of your eye is a lit patch of floor. */
      var hoff = this.halos.slot();
      if (hoff >= 0) {
        var hr = pu.r * 3.8;
        _pi[1] = pu.r * 1.35 + bob;
        M.mCompose(this.halos.data, hoff, _qid, _pi, hr, hr, hr);
        putStyle(this.halos.data, hoff, pdef.c, hr, 0, 1.0, pu.spin / M.TAU);
      }
      var poff = this.pools.slot();
      if (poff >= 0) {
        var pr = pu.r * 5.4;
        _pi[1] = pu.r * 0.02;
        M.mCompose(this.pools.data, poff, _qid, _pi, pr, pr * 0.004, pr);
        putStyle(this.pools.data, poff, pdef.c, pr, 1, 0.85, pu.spin / M.TAU);
      }
    }

    /* ---- the ground features ---- */
    for (i = 0; i < this.grounds.length; i++) this.grounds[i].reset();
    /* The blobs on the floor. A power-up spins and bobs in the air because
       it is a prize; geliton sits in the dirt and wobbles, because it is
       lunch. The wobble is volume-preserving - squat and it spreads - so
       it reads as something with liquid in it rather than something being
       scaled.

       It fills HERE, under the line above, because the blobs ride in
       this.grounds so they draw with the floor - and that same list is
       what that line resets. Filled earlier in the build, as it was, the
       reset wiped all nine of them and the shop had no geliton in it at
       all. */
    for (i = 0; i < world.gels.length; i++) {
      var gl2 = world.gels[i];
      var gdx = gl2.x - b.p[0], gdz = gl2.z - b.p[2];
      if (gdx * gdx + gdz * gdz > v2) continue;
      off = this.blobs.slot();
      if (off < 0) continue;
      var gage = world.time - gl2.born;
      var sq = this.calm ? 1 : 1 + 0.11 * Math.sin(gage * 3.1 + gl2.wob);
      var wide = 1 / Math.sqrt(sq);
      _pi[0] = gl2.x; _pi[1] = gl2.r * 0.02; _pi[2] = gl2.z;
      M.qAxisAngle(_qi, 0, 1, 0, gl2.wob);
      M.mCompose(this.blobs.data, off, _qi, _pi,
                 gl2.r * wide, gl2.r * 0.78 * sq, gl2.r * wide);
      /* lit from within a little, so it is findable among the sweets
         without being a glowing pickup */
      var gsh = this.calm ? 0.16 : 0.12 + 0.08 * Math.sin(gage * 2.2 + gl2.wob);
      putStyle(this.blobs.data, off, gl2.col || GEL_COL, 0.9, 11, gsh, 0.55,
               (i % 7) / 7);
    }

    /* The lakes. Thin: a sheet you roll through, not a pit you fall in,
       so its depth is a hundredth of its width and the rest of the
       reading is done by the surface. */
    this.wave = this.calm ? 0 : world.time;
    this.ballX = b.p[0]; this.ballZ = b.p[2]; this.ballRad = b.r;
    /* EVERY lake there is, with no distance cull of its own.

       A lake is twenty-odd ball-widths across and is laid down past the
       far edge of the world, so cut at the draw radius like a sweet it
       appeared all at once, a quarter of the screen of water arriving
       three view-radii away. Drawn from where it is made, you watch it
       come: a coloured band at the horizon that grows into a shore. The
       world keeps at most a handful, so this is a handful of instances. */
    for (i = 0; i < world.lakes.length; i++) {
      var lk = world.lakes[i];
      off = this.lakeDiscs.slot();
      if (off < 0) continue;
      var lsy = lk.r * 0.010 / 1.9;
      _pi[0] = lk.x; _pi[1] = lk.r * 0.0008 + lsy * 0.9; _pi[2] = lk.z;
      M.mCompose(this.lakeDiscs.data, off, _qid, _pi, lk.r, lsy, lk.r);
      /* high shell, low rim: a lake is a mirror, not a jelly */
      putStyle(this.lakeDiscs.data, off, lk.col, 0.95, 17, 0, 0.05,
               lk.seed);
    }

    for (i = 0; i < world.zones.length; i++) {
      var q = world.zones[i];
      var qdx = q.x - b.p[0], qdz = q.z - b.p[2];
      if (qdx * qdx + qdz * qdz > (view + q.reach) * (view + q.reach)) continue;
      var zsk = W.zoneSkin(q);
      var eat = world.canEatZone(q) || world.canBargeZone(q);
      /* MINUS q.a, and the minus is the whole of "the ramp is flipped".

         A zone's angle is used twice and the two uses did not agree. The
         physics never turns anything: zlocal PROJECTS onto (ca, sa), so
         the solid's long axis points at (cos a, sin a). A quaternion of
         +a about Y sends the mesh's local +x to (cos a, -sin a) instead -
         the mirror image - so the picture sat at -2a from the solid it
         was drawn for.

         At a = 0 and a = 180 the two agree, which is why this survived;
         everywhere else it is wrong, and at a = 90 it is wrong by exactly
         half a turn. A slide drawn rising to the left is then a slide you
         climb to the right, and a straw whose mouth faces you is a straw
         whose bore faces off at an angle - measured at 30 deg off: 60,
         at 45: 90, at 90: 180.

         No test here could see it. tools/fit.js compared SIZES, and every
         size on a wedge is unchanged by turning it round; tools/aim.js
         worked out where to drive FROM q.a, so it aimed at the solid and
         always hit it. tools/facing.js now asks the one question neither
         asked: does the drawn thing point where the solid one points. */
      M.qAxisAngle(_qi, 0, 1, 0, -q.a);
      var zb, sx, sy, sz, yy;
      if (q.k === W.ZONE_RAMP) {
        zb = this.ramps;
        /* the mesh is two units tall, floor at the bottom */
        sx = q.len; sy = q.hi * 0.5; sz = q.wid; yy = q.hi * 0.5;
      } else if (q.k === W.ZONE_TUBE) {
        zb = this.pipes;
        /* sunk, so the floor of the bore is the floor of the shop: the
           axis sits one bore up and the rest of the wall is underground.
           See TUBE_BORE in world.js for why that is the whole fix. */
        sx = q.len; sy = q.r; sz = q.r; yy = q.bore;
      } else {
        zb = this.puddles;
        /* FLAT. It was a blob - a dome a third of its own width tall, nine
           identical arms on every one of them - and a blob the size of a
           sweet, the colour of a sweet and the shape of a sweet is a
           sweet, which is what it read as. A spill is a film on the floor.

           Its rim must still not sit at exactly y=0, which is where the
           ground quad is: at equal depth gl.LESS throws the fragment away
           and the whole thing draws nothing at all. It is lifted a
           two-hundredth of its own width clear. */
        /* the mesh is a unit disc standing 1.9 units tall, so this is
           its own rim and its own depth and no third number */
        sy = q.r * W.spillT() / 1.9; yy = q.r * 0.005 + sy * 0.9;
        sx = q.pool; sz = q.pool;
      }
      off = zb.slot();
      if (off < 0) continue;
      _pi[0] = q.x; _pi[1] = yy; _pi[2] = q.z;
      M.mCompose(zb.data, off, _qi, _pi, sx, sy, sz);
      var wet = q.k < W.ZONE_RAMP;
      /* a spill spends its tint on the roll that cuts its OUTLINE, so no
         two in the shop are the same splat; a slide and a tube spend
         theirs on which sweet they are made of */
      /* A spill keeps its shine whatever size you are, because the shine
         is what says LIQUID; it is the dry ones - a slide, a tube - that
         go dull while you are too small to shift them. */
      putStyle(zb.data, off, zsk,
        wet ? 1.35 : 0.66 * (eat ? 1 : 0.45), zsk[3], 0,
        wet ? 0.08 : 0.22, wet ? q.seed : zsk[4]);
    }

    for (i = 0; i < this.stuckShapes.length; i++) this.stuckShapes[i].reset();
    this.stuckGel.reset();
    for (i = 0; i < b.stuck.length; i++) {
      var st = b.stuck[i];

      /* a pour, not a lump: laid along the skin where it landed, with no
         orientation of its own to keep - a splat has no "up" */
      if (st.gel) {
        off = this.stuckGel.slot();
        if (off < 0) continue;
        var gsink = b.r - st.hy * 0.90;
        _li[0] = st.dx * gsink; _li[1] = st.dy * gsink; _li[2] = st.dz * gsink;
        M.qRot(_pi, b.q, _li);
        _pi[0] += b.p[0]; _pi[1] += b.p[1]; _pi[2] += b.p[2];
        qToDir(_qi, st.dx, st.dy, st.dz);
        M.qmul(_qi, b.q, _qi);
        M.mCompose(this.stuckGel.data, off, _qi, _pi, st.hx, st.hy, st.hz);
        /* 16 is the poured-and-still-moving material - the same slow
           swirl and skin a spill on the floor gets, with its outline
           nearly round, because this one landed on a ball */
        /* honey buries splats: they fade out as the coat thickens */
        var gelFade = 1 - b.wetAmount * 0.9;
        putStyle(this.stuckGel.data, off, st.col || GEL_COL, 0.9, 16,
                 this.calm ? 0 : (1 - st.pop) * 0.5 * gelFade, 0.42 * gelFade, st.skin / 64);
        continue;
      }

      var sdef = W.tierDef(st.tier);
      var sbat = this.stuckShapes[sdef.s || 0];
      /* sit it on the surface as the ball is NOW, half buried */
      var sink = b.r - Math.min(st.hx, st.hy, st.hz) * 0.30;
      _li[0] = st.dx * sink; _li[1] = st.dy * sink; _li[2] = st.dz * sink;
      M.qRot(_pi, b.q, _li);
      _pi[0] += b.p[0]; _pi[1] += b.p[1]; _pi[2] += b.p[2];
      _qi[0] = st.qx; _qi[1] = st.qy; _qi[2] = st.qz; _qi[3] = st.qw;
      M.qmul(_qi, b.q, _qi);
      off = sbat.slot();
      if (off < 0) continue;
      var g = this.calm ? 1 : 1 + (1 - st.pop) * (1 - st.pop) * 0.5;
      M.mCompose(sbat.data, off, _qi, _pi, st.hx * g, st.hy * g, st.hz * g);
      var ssk = W.skin(st.tier, st.skin);
      /* honey buries stuck sweets too */
      var stkFade = 1 - b.wetAmount * 0.85;
      putStyle(sbat.data, off, ssk,
        gloss(st.tier) * stkFade, ssk[3], this.calm ? 0 : (1 - st.pop) * 0.5 * stkFade,
        bleed(st.tier) * stkFade, ssk[4]);
    }

    this.ball.reset();
    off = this.ball.slot();
    var bs = BALLS[this.skin];
    M.mCompose(this.ball.data, off, b.q, b.p, b.r, b.r, b.r);
    /* blend ball base color with water tint while wet */
    var ballCol;
    if (b.wetAmount > 0.001) {
      var wt = b.wetAmount * 0.72;   /* max 72% tint so ball identity stays */
      ballCol = [
        bs.col[0] * (1 - wt) + b.wetTint[0] * wt,
        bs.col[1] * (1 - wt) + b.wetTint[1] * wt,
        bs.col[2] * (1 - wt) + b.wetTint[2] * wt
      ];
    } else {
      ballCol = bs.col;
    }
    putStyle(this.ball.data, off, ballCol, bs.gloss, bs.mat, 0, 0.30);

    /* a little wider than the core, to cover the lumps stuck all over it */
    this.ballShadow.reset();
    off = this.ballShadow.slot();
    var sr = b.r * 1.22;
    M.mCompose(this.ballShadow.data, off, b.q, b.p, sr, sr, sr);
    putStyle(this.ballShadow.data, off, bs.col, 0, 0, 0, 0);

    this.trailStep(world);

    /* The shell, and how hard it is working. The wind-up is the thing it
       is showing - drifting there is a faint edge and nothing else - and
       holding the boost is the top of that by definition, since that is
       you spending everything you have. */
    this.aura.reset();
    this.auraOn = 0;
    if (bs.shell) {
      off = this.aura.slot();
      this.auraMode = bs.shell === 'fog' ? 1 : 0;
      this.auraR = b.r * (this.auraMode ? FOG_R : FIELD_R);
      M.mCompose(this.aura.data, off, _qid, b.p, this.auraR, this.auraR,
                 this.auraR);
      putStyle(this.aura.data, off, bs.col, 0, 0, 0, 0);
      this.auraPower = world.pushing ? 1 : 0.12 + 0.88 * b.charge;
      this.auraTime = world.time;
      /* the fog measures itself against the sweet inside it, so it needs
         both spheres and where they are, not just a matrix */
      this.auraAt[0] = b.p[0];
      this.auraAt[1] = b.p[1];
      this.auraAt[2] = b.p[2];
      this.auraBallR = b.r;
      this.auraFog = bs.fogCol;
      this.auraSpark = bs.sparkCol;
      this.auraOn = 1;
    }
    /* the sparkle cells are about a third of a radius across */
    this.trailGrain = 1 / (b.r * 0.34);
  };

  Renderer.prototype.draw = function (world) {
    var gl = this.gl, b = world.ball;
    gl.clearColor(SKY_HORIZON[0], SKY_HORIZON[1], SKY_HORIZON[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    /* sky: three generated vertices, no buffer, no depth */
    gl.useProgram(this.skyProg);
    gl.uniform3fv(this.skyProg.u.uTop, SKY_TOP);
    gl.uniform3fv(this.skyProg.u.uHorizon, SKY_HORIZON);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    /* ground */
    gl.useProgram(this.groundProg);
    gl.uniformMatrix4fv(this.groundProg.u.uViewProj, false, this.vp);
    gl.uniform2f(this.groundProg.u.uCentre, b.p[0], b.p[2]);
    gl.uniform1f(this.groundProg.u.uSpan, Math.max(600, this.rig.dist * 30));
    var grid = Math.pow(2, Math.round(Math.log(b.r * 5) / Math.LN2));
    gl.uniform1f(this.groundProg.u.uGrid, grid);
    /* The ground is one quad and its winding depends on which way you are
       looking at it, so back-face culling throws it away from half the
       angles. It was being culled from every angle, and what looked like a
       pale grey floor was the clear colour with shadows painted on it. */
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.groundVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);

    /* The syrup line: flat on the floor, blended, and nudged off it so the
       two do not fight over the depth buffer - the same trick the shadows
       below use, and for the same reason. It goes down BEFORE them so the
       ball's own shadow falls across its trail rather than under it.

       This block sets up its own state and puts it all back, so it can sit
       between two passes without either of them having to know. */
    if (this.trailLive > 0) {
      gl.useProgram(this.trailProg);
      gl.uniformMatrix4fv(this.trailProg.u.uViewProj, false, this.vp);
      gl.uniform1f(this.trailProg.u.uTime, this.calm ? 0 : world.time);
      gl.uniform1f(this.trailProg.u.uGrain, this.trailGrain);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.0, -1.0);
      this.trail.draw();
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    /* shadows, flattened onto the ground along the light */
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.shadowProg.u.uViewProj, false, this.shadowVP);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    /* The shadow is the same geometry flattened onto y=0, which is exactly
       where the ground already is, so at equal depth gl.LESS threw away
       every single fragment and nothing in the game had a shadow at all -
       everything looked like it was hovering a foot off the floor. LEQUAL
       lets an equal depth through, and the offset keeps the two from
       fighting over the last few bits of the depth buffer. */
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1.5, -2.0);
    for (var si = 0; si < this.shapes.length; si++) this.shapes[si].draw();
    /* A spill is flat ON the floor, so it casts no shadow - flattened onto
       y=0 it is exactly itself and fights the floor for the depth buffer.
       The slides and straws stand up, and do. */
    this.ramps.draw();
    this.pipes.draw();
    this.blobs.draw();
    this.ballShadow.draw();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    /* the sweets themselves */
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.prog.u.uViewProj, false, this.vp);
    gl.uniform3fv(this.prog.u.uLight, this.light);
    gl.uniform3fv(this.prog.u.uEye, this.eye);
    gl.uniform3fv(this.prog.u.uSky, AMB_SKY);
    gl.uniform3fv(this.prog.u.uBounce, AMB_BOUNCE);
    gl.uniform1f(this.prog.u.uTime, this.wave);
    gl.uniform2f(this.prog.u.uBall, this.ballX, this.ballZ);
    gl.uniform1f(this.prog.u.uBallR, this.ballRad);
    for (si = 0; si < this.shapes.length; si++) this.shapes[si].draw();
    this.fills.draw();
    for (si = 0; si < this.grounds.length; si++) this.grounds[si].draw();
    this.ball.draw();
    for (si = 0; si < this.stuckShapes.length; si++) this.stuckShapes[si].draw();
    this.stuckGel.draw();

    /* The aura goes last, over everything solid, and writes no depth: it
       is light and not a surface, so nothing behind it should be hidden by
       it. The depth TEST stays on, so a sweet standing in front of the
       ball still covers it. */
    /* the light on the prizes, before the ball's own */
    if (this.halos.n || this.pools.n) {
      gl.useProgram(this.haloProg);
      gl.uniformMatrix4fv(this.haloProg.u.uViewProj, false, this.vp);
      gl.uniform3fv(this.haloProg.u.uEye, this.eye);
      gl.uniform1f(this.haloProg.u.uTime, world.time);
      gl.uniform1f(this.haloProg.u.uCalm, this.calm ? 0 : 1);
      gl.uniform1f(this.haloProg.u.uAspect, this.h ? this.w / this.h : 1);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      this.pools.draw();
      this.halos.draw();
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    if (this.auraOn) {
      gl.useProgram(this.auraProg);
      gl.uniformMatrix4fv(this.auraProg.u.uViewProj, false, this.vp);
      gl.uniform3fv(this.auraProg.u.uEye, this.eye);
      gl.uniform1f(this.auraProg.u.uTime, this.auraTime);
      gl.uniform1f(this.auraProg.u.uPower, this.auraPower);
      gl.uniform1f(this.auraProg.u.uBolt, this.calm ? 0 : 1);
      gl.uniform1f(this.auraProg.u.uMode, this.auraMode);
      gl.uniform3fv(this.auraProg.u.uCentre, this.auraAt);
      gl.uniform1f(this.auraProg.u.uFogR, this.auraR);
      gl.uniform1f(this.auraProg.u.uBallR, this.auraBallR);
      gl.uniform3fv(this.auraProg.u.uFog, this.auraFog);
      gl.uniform3fv(this.auraProg.u.uSpark, this.auraSpark);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      this.aura.draw();
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  };

  /* ---------- the ball bay ----------

     The character-select stage: a brown room with the chosen ball rolling
     across it, seen level and from the side.

     It is the same renderer, the same sphere batch and the same shader -
     only the camera and the clear colour differ - which is the whole
     reason it is here rather than in a second canvas with a second GL
     context: a ball that looks right in the bay looks right in the game
     because it IS the game's ball, lit by the game's light.

     The floor is a scissored clear rather than geometry. A flat band of a
     darker brown across the bottom of the viewport gives the horizon the
     eye needs to read "rolling" instead of "spinning on the spot", and it
     costs one clear. */
  Renderer.prototype.drawBay = function (t, calmDown) {
    var gl = this.gl, w = this.w, h = this.h;
    var r = 1;

    gl.clearColor(STAGE_TOP[0], STAGE_TOP[1], STAGE_TOP[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, w, Math.round(h * STAGE_FLOOR));
    gl.clearColor(STAGE_LOW[0], STAGE_LOW[1], STAGE_LOW[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);

    /* THE CAMERA IS SOLVED FROM THE SAME SPLIT THE FLOOR IS PAINTED AT, or
       the two drift and the ball stands buried to the waist in a line that
       is meant to be the ground under it.

       Looking level (no tilt - that is what "a horizontal view" means),
       with the camera on the axis at height cy and distance d, a point at
       height y lands this far from the middle of the screen, as a share of
       the half-height:   (y - cy) / (d * tan(fov/2)).

       Two things are wanted. The ball's base, y = 0, has to land on the
       floor line, which is STAGE_FLOOR up from the bottom - that is
       -(1 - 2*STAGE_FLOOR) of the half-height. And the ball, 2r tall, has
       to take up BALL_H of it. Both give d * tan(fov/2), so:  */
    var span = 2 * r / BALL_H;                       /* half-height, in units */
    var cy = (1 - 2 * STAGE_FLOOR) * span;
    var dist = span / Math.tan(STAGE_FOV / 2);
    M.set3(this.eye, 0, cy, dist);
    M.set3(this.at, 0, cy, 0);
    M.mPerspective(this.proj, STAGE_FOV, this.w / Math.max(1, this.h),
                   r * 0.05, dist + r * 10);
    M.mLookAt(this.view, this.eye, this.at, this.up);
    M.mMul(this.vp, this.proj, this.view);

    /* rolling left to right: a ball travelling along +x turns about -z,
       which is the only spin that reads as rolling rather than as a globe
       on a stand. Still for someone who has asked for less movement - the
       pattern says which ball it is just as well standing still. */
    var spin = calmDown ? 0.6 : t * 1.5;
    M.qAxisAngle(_bq, 0, 0, -1, spin);
    M.set3(_bp, 0, r, 0);
    _bp3[0] = 0; _bp3[1] = r; _bp3[2] = 0;

    this.ball.reset();
    var off = this.ball.slot();
    var bs = BALLS[this.skin];
    M.mCompose(this.ball.data, off, _bq, _bp, r, r, r);
    putStyle(this.ball.data, off, bs.col, bs.gloss, bs.mat, 0, 0.30);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.prog.u.uViewProj, false, this.vp);
    gl.uniform3fv(this.prog.u.uLight, this.light);
    gl.uniform3fv(this.prog.u.uEye, this.eye);
    gl.uniform3fv(this.prog.u.uSky, AMB_SKY);
    gl.uniform3fv(this.prog.u.uBounce, AMB_BOUNCE);
    gl.uniform1f(this.prog.u.uTime, this.wave);
    gl.uniform2f(this.prog.u.uBall, this.ballX, this.ballZ);
    gl.uniform1f(this.prog.u.uBallR, this.ballRad);
    this.ball.draw();

    /* The bay shows what you are choosing, so a ball with an aura has one
       here too. Three-quarter power: enough to see, not the full crackle,
       which you get by earning it. */
    if (bs.shell) {
      var fog = bs.shell === 'fog';
      var sr2 = r * (fog ? FOG_R : FIELD_R);
      this.aura.reset();
      var aoff = this.aura.slot();
      M.mCompose(this.aura.data, aoff, _qid, _bp, sr2, sr2, sr2);
      putStyle(this.aura.data, aoff, bs.col, 0, 0, 0, 0);
      gl.useProgram(this.auraProg);
      gl.uniformMatrix4fv(this.auraProg.u.uViewProj, false, this.vp);
      gl.uniform3fv(this.auraProg.u.uEye, this.eye);
      gl.uniform1f(this.auraProg.u.uTime, calmDown ? 0 : t);
      gl.uniform1f(this.auraProg.u.uPower, 0.75);
      gl.uniform1f(this.auraProg.u.uBolt, calmDown ? 0 : 1);
      gl.uniform1f(this.auraProg.u.uMode, fog ? 1 : 0);
      gl.uniform3fv(this.auraProg.u.uCentre, _bp3);
      gl.uniform1f(this.auraProg.u.uFogR, sr2);
      gl.uniform1f(this.auraProg.u.uBallR, r);
      gl.uniform3fv(this.auraProg.u.uFog, bs.fogCol);
      gl.uniform3fv(this.auraProg.u.uSpark, bs.sparkCol);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      this.aura.draw();
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  };
  var _bq = M.quat(), _bp = new Float64Array(3);
  /* uniform3fv wants 32-bit, and _bp is the 64-bit one the matrix takes */
  var _bp3 = new Float32Array(3);

  global.RR = { Renderer: Renderer, BALLS: BALLS };
})(typeof window !== 'undefined' ? window : globalThis);
