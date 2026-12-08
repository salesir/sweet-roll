/* Roll 3D - the street, the ball, and the three things that can happen.

   The ball's MASS IS WHAT IT HAS EATEN. There is no density dial for it: its
   volume is the sum of what it has swallowed and so is its weight, which
   means a ball fed on cardboard stays light and skittish while one that has
   been chewing through concrete becomes a wrecking ball. Both are the same
   size. That falls straight out of the topple rule, which cares about the
   ball's mass and not its radius, and it is the most interesting thing in
   the game: WHAT you eat matters, not just how much.

   On contact, one of three things:

     ABSORB   if it is small enough AND light enough relative to you. Size
              alone is not enough - a safe is a small object, and swallowing
              one whole while it is still ten times your weight is exactly
              the thing the physics is supposed to forbid.
     TOPPLE   if the energy test in phys.js says your momentum, delivered at
              the height you touch it, will carry its centre of mass over its
              bottom edge. It becomes a loose rigid body and tumbles.
     BOUNCE   otherwise. You stop, it does not move, and you come back later. */
(function (global) {
  'use strict';

  var M = global.RM, P = global.RP;
  var W = {};

  var SPEED_R = 5.0;        // top speed in ball radii per second
  var RESPOND = 0.04;       // velocity retention per second
  /* How small and how light a thing has to be before it simply goes down.
     These two numbers decide what share of the shop is FOOD and what share
     is an OBSTACLE, and they turned out to be the whole balance of the game.
     At 0.95 and 0.55, ninety-one per cent of everything the ball touched was
     a straight absorption and seven tenths of one per cent refused it: you
     could roll for five minutes and never meet anything that pushed back. */
  var ABSORB_SIZE = 0.76;   // largest dimension you can swallow, in ball radii
  var ABSORB_MASS = 0.43;   // and no heavier than this share of your own mass
  /* Once you HAVE knocked it over or cracked it open, clearing it up should
     be easy - that is the reward for the work. */
  var LOOSE_BONUS = 1.7;
  var VIEW_R = 6;           // how far you can see, in ball radii
  /* Where things are allowed to appear and disappear, in view radii.

     Both of these used to sit INSIDE what the renderer draws, which draws
     out to 2.3 view radii, and that is two separate faults at once:

       the ring from 1.5 to 2.3 was never populated at all, which is the
       bare horizon - the far half of everything you could see was floor;
       and every spawn and every cull happened in plain sight, which is why
       a chocolate bar could be seen blinking out and a doughnut blinking
       in where it had been.

     So the generator now works entirely beyond the draw distance. Things
     are laid down out of sight and you roll into them. It costs more
     bodies, because the disc being kept full is bigger. */
  /* HOW FAR YOU CAN SEE, and it is further than it was.

     There used to be a distance fog over the last third of the view whose
     only job was to hide the edge of the drawn circle. It was a bad idea
     three times over and it is gone; what replaces it is simply putting
     the edge further away. 2.3 -> 3.2 of the view radius is 39% further
     out and 1.94 times the area, so it costs nearly twice the bodies, and
     that is the whole price of the trade. The spawn ring and the cull ring
     move with it by the same fraction, because the point of them is that
     the generator works entirely out of sight. */
  var DRAW_PAD = 3.2;       // must match the renderer
  var SPAWN_IN = 3.25;      // nothing is ever placed closer than this
  var SPAWN_PAD = 3.60;     // ...nor further than this
  var CULL_PAD = 4.20;      // and nothing is thrown away before here
  /* ---------- the horizon, which is made of real sweets ----------

     There used to be a painted backdrop out here: a ring of tall shapes the
     renderer drew at the draw edge, which could never be reached and which
     was big enough to be a wall across the top of the screen. "What are
     these giant things? instead of trying to block the view, populate it -
     have it render items to eat even as far as that."

     So this is the far scatter. Out to FAR_PAD view-radii - nearly three
     times as far as the full-density disc - the generator keeps a plain
     COUNT of landmarks, the biggest rungs it is allowed to place. They are
     ordinary bodies in every way: they collide, they shadow, they break,
     and the day you are big enough you roll one up.

     IT IS ORDINARY FOOD, and the first attempt at it was not. That one
     strewed `band.cap` rungs - the biggest thing the ball is allowed to
     have standing near it, which MAX_SIZE puts at forty times the ball's
     own diameter - and a hundred and twenty of them. Measured: the world
     went from 1217 bodies to 577, placements fell to 0.2 a frame, and the
     ball SHRANK over three minutes instead of growing, because it spent
     the run bouncing off walls. The comment on MAX_SIZE already said why:
     one body that big has a keep-clear ring wide enough to sterilise every
     spawn point around it. A hundred and twenty of them is the painted
     backdrop again, built out of real geometry - "what are these giant
     things?" would have been the right answer twice.

     What was asked for was "items to eat even as far as that". So the far
     mix is the near mix: food, and the obstacles that go with it, biased a
     little larger because of what the renderer can resolve out there.
     FAR_ANG in render.js drops anything subtending less than 0.012 rad,
     which at seven view radii is about four tenths of a ball radius - so a
     sweet around your own size is the smallest thing worth placing, and
     everything the far pass puts down is something you would stop for.

     It was far too thin, and the figure that says so is what the RENDERER
     would draw rather than what the list holds. Per square ball-radius,
     drawn: 0.45 in close, 0.36 at the spawn edge, 0.12 past the cull and
     0.055 at the draw edge - an eighth of the ground under your feet. A
     plain with the odd big thing standing on it, which is what "you
     suddenly hit a big span of empty near a very large item" is a
     description of. (The things out there lean large for a reason that
     cannot be argued with: at six view radii anything under about 0.43 of
     a ball radius subtends less than FAR_ANG and is not drawn at all. So
     the only cure for a bare distance is more of it, not smaller.)

     At 0.30 the two outer bands come to about half the ground in close -
     0.21 and 0.18 - for 32% more bodies and 45% more drawn. */
  var FAR_PAD = 7.0;        // how far out the scatter reaches
  var FAR_DENS = 0.30;      // ...at this share of the density in close
  var FAR_TRIES = 220;      // attempts a frame
  /* NEITHER OF THOSE TWO IS WHAT LIMITS THE HORIZON, which is worth
     writing down because it cost two measurements to learn. Raising
     FAR_DENS from 0.30 to 0.80, and separately letting the far pass give
     up after 2500 consecutive misses instead of 90, each moved the drawn
     density not at all - identical to three decimals across four settings
     of each. The loop simply does not run: the ring already holds more
     bodies than the quota asks for, because the fill put them there.

     What thins out past about five view radii is not the fill, it is the
     LOD. Anything subtending less than FAR_ANG is not drawn, and at six
     view radii that is everything under roughly 0.43 of a ball radius.
     The far ground is as full as the near ground; less of it is big
     enough to see. Making it look fuller means bigger things out there,
     not more of them. */
  /* MUST MATCH FAR_ANG IN render.js. The renderer uses it to decide what
     to draw out there and the generator uses it to decide what to keep;
     if they disagree, one of them is wrong about the same world. */
  var FAR_ANG = 0.012;
  /* Objects per ball-radius squared of ground. This single number sets the
     pace, exactly as it did in two dimensions, and it does not decay with
     size because every length here is a multiple of the ball's radius. Above
     about 1.3 it stops making any difference: the rule that keeps a ball-wide
     gap between obstacles is what runs out of room, not the counter. */
  var DENSITY = 1.8;
  /* ---------- keeping the ground ahead of you stocked ----------

     Nothing may be placed inside the draw radius, so everything you ever
     see arrives by drifting in from the spawn ring, which is only 0.35 of
     a view radius thick. Standing still that does not matter. Rolling, you
     cross it in under half a second, and then what comes into view is
     whatever the fill managed to put there.

     It was not managing. The near quota counted every body within the
     spawn radius, which includes the whole disc BEHIND you - ground you
     have already crossed and that is still leased. So a frame could be
     a thousand bodies over quota while the ring ahead stood empty, and
     the fill would stop. Measured, drawn bodies at a run: about 1800
     standing still, 150 to 400 moving. That is the "items all disappear
     after rolling through somewhere".

     So the ring ahead gets its own count, its own quota and its own
     budget, and the attempts are thrown into the arc you are heading
     into rather than all the way round. */
  var RING_ARC = 1.40;      /* half the arc fed, in radians: 80 deg each side */
  var RING_TRIES = 96;      /* attempts a frame, on top of the near fill */
  var RING_MOVING = 0.35;   /* speed, in ball radii a second, that counts as moving */
  /* The generated disc is now three times the area it was, so the rim that
     has to be kept filled is longer and the budget has to match it. */
  /* HALVED, because the ring above now does the part that was worth
     doing. The near fill throws darts at the whole disc and the disc is
     packed, so it hit about twice in a hundred: 240 darts a frame bought
     five sweets and cost a millisecond. Measured over three sizes and
     three seeds: 240 darts and no ring drew 1998 bodies at 2.51ms a step;
     120 darts and 96 aimed ones draw 2734 at 3.22ms. */
  var TRY_PER_FRAME = 120;
  /* Measured, because a budget that is too small does not show up as an
     empty shop - it shows up as a thin OUTER RING, the part of the disc the
     generator cannot keep up with as you drive into it. Sweets per square
     ball-radius out in the last fifth of the view, over four 100s runs:

         130 tries   0.616   step 0.736ms
         180 tries   0.671   step 0.853ms
         240 tries   0.721   step 0.947ms
         320 tries   0.757   step 1.136ms

     So it does bind, and 240 is where the curve bends: a fifth more shop
     than 130 for a third more work, where 320 buys 5% more for 20%. */
  /* One-off, behind the loading screen: filling a disc of 23 ball-radii
     from nothing takes far more attempts than a frame can afford. This did
     not need raising with the radius, which is worth recording because it
     looks as though it should: the counter is not what runs out, the rule
     keeping a ball-wide gap between obstacles is. Measured at the new
     radius, 90k, 175k and 400k attempts all settle at the same 780-odd
     sweets at birth, in the same 140ms. */
  var FIRST_FILL = 90000;
  /* consecutive failed attempts that mean the ground is full */
  var FILL_GIVE_UP = 90;
  /* ---------- and then stop asking ----------

     `want` is a density the ground often cannot hold: measured at the
     opening size, twenty thousand attempts put down 431 sweets and one and
     a half million put down 634. FILL_GIVE_UP stops any ONE frame burning
     its whole budget on a packed disc, and then the next frame starts over
     and finds out the same thing again.

     Measured over 150 seconds of ordinary play: 238 to 271 placement
     attempts a frame, of which 1.3 to 8 succeeded. Ninety-seven per cent
     waste, every frame, for ever - and it was the single biggest line in
     the step, at about 1.7ms of a 4ms frame.

     Only two things can change the answer: you move onto ground you have
     not stocked, or you eat what is in front of you. So when a fill gives
     up, remember where you were and how full it was, and until one of
     those two has happened, send a trickle instead of the budget. The
     trickle matters - it is what keeps this from being a freeze, and what
     lets the ground recover if anything else thins it. */
  var FILL_HOLD = 0.06;     // of a view radius you must move to try again
  var FILL_DROP = 8;        // ...or this many sweets must have gone
  var FILL_IDLE = 10;       // attempts a frame while the ground is packed
  var FILL_THIN = 8;        // a whole budget yielding this few means full
  var MAX_STUCK = 340;
  /* How many sweets one obstacle may sweep aside to land. A gingerbread
     house covers about thirty of them, so a smaller cap silently vetoes the
     big rungs again - the exact bug this whole mechanism exists to fix. */
  var EVICT_MAX = 56;
  /* How much smaller than you something has to be before you may simply
     take its place: half your circumscribed radius, so the thing moved
     aside is at most an eighth of your footprint. */
  var SMALL = 0.5;
  /* Nothing wider than this many ball radii may be placed, however far up
     the endless ladder the physics says you could break it. */
  var MAX_SIZE = 40;
  /* How much of a mouthful actually sticks to the ball. Sets how fast the
     ladder is climbed, and nothing else. */
  /* How much of a near-your-own-weight bite's slowdown you actually pay.
     Small mouthfuls are untouched by this; see absorb(). */
  var HEAVY_KEEP = 0.08;
  var GROWTH = 0.70;
  /* THE FIRST STAGE IS WHERE THE GAME IS, so do not let it go by.

     Most of the hand work went into the real rungs - sugar puff up to
     gobstopper - and at the full rate they go past while you are still
     working out the controls. So the early rungs feed you less per sweet
     and you stay among them longer. It is only the sweets: the geliton
     seeded at the start is deliberately exempt, so the opening still has
     a fast, legible climb in it before the plateau. */
  var GROWTH_EARLY = 0.50;
  /* NINE rungs, not six. A bot that never misses was on rung 8 inside the
     first minute, so six rungs of easing were spent before the opening had
     finished - which is the stretch with the most work in it. Nine holds
     the slower feed through the whole of the early shop. */
  var GROWTH_EASE = 9;     /* rungs over which it comes up to GROWTH */

  /* What share of the bodies on the ground are things you must break or
     tip rather than simply roll over. */
  /* and it is NOT the binding constraint: measured at 0.26, 0.32, 0.38 and
     0.44 the mix on the ground did not move by one body, because the quota
     is never met - what limits it is how many placements a frame can
     afford against ground that is already full. Left where it was
     measured. What DOES move the mix is which rung the quota asks for,
     below. */
  var OBST_SHARE = 0.26;
  /* And how many of THOSE should be hard candy, which bursts, rather than
     soft, which lies down. A charge that ends in a shower of pieces you
     then hoover up is the thing worth aiming at; a marshmallow going over
     is not. Measured before this existed: 2.9% of what was in view stood
     between one and three times the ball's own diameter - the band the
     four gears exist for - and the shop was effectively without it. */
  var BRITTLE_SHARE = 0.68;
  var OBST_BIAS = 1.4;
  /* How many things too big to touch are kept in view. A count, not a
     share: they are there to be looked at, so what matters is that a few
     are always in sight. */
  var BIG_COUNT = 3;

  /* ---------- momentum ---------- */
  /* Keep going one way and you wind up; turn and you scrub it off. The gain
     multiplies the top speed, which is itself a multiple of the ball's
     radius, so the self-similarity the whole game rests on is untouched.

     It is not only a speed boost. Both gates - topple and crunch - run on
     the closing speed, and both go as its SQUARE, so a full wind-up carries
     3.6 times the energy into a hit. That is what charging is for: it is how
     you break the thing you can see but cannot touch. */
  var CHARGE_GAIN = 0.9;    // top speed at full wind-up, as a bonus fraction
  var CHARGE_UP = 0.40;     // per second, going dead straight
  var CHARGE_DOWN = 2.6;    // per second, once you are off the line
  /* How straight counts as straight: the cosine you have to beat to be
     winding up rather than scrubbing off. It has to be this tight because
     the ball's velocity FOLLOWS the push with a third of a second of lag, so
     even a hard 240-degree-a-second turn only puts about seventy degrees
     between the two - measured against a simple "is it positive" test, every
     corner in the game still counted as going straight and the wind-up could
     never be lost at all. */
  var ALIGN_MIN = 0.86;     // about 31 degrees

  /* ---------- what a bad smash costs ---------- */
  /* A QUARTER OF YOUR FLAT TOP SPEED is where it starts costing, and the
     first version of this had it at 1.40 - which is to say at 140% of flat
     top speed, a speed you can only reach wound up. A whole five-minute
     game could be played without ever shedding a crumb, and one was: the
     momentum bar simply never got far enough round for the floor to matter.
     An over-correction for the opposite fault, where a smaller ball got
     refused more often, shed more, and spiralled down to nothing.

     The brake on that spiral is SHED_GRACE, not the floor - one knock at a
     time, then three seconds to recover - so the floor is free to be where
     it belongs. At a quarter speed you are no longer pottering about; you
     are rolling at something, and rolling at something that will not move
     has to cost. */
  /* AND IT STARTS HIGHER THAN IT ENDS.

     0.25 is right for someone who knows what a wall looks like. For
     someone who does not, it means the first thing they learn about the
     game is that moving costs them - they potter into a chocolate bar at
     half speed, lose a crumb, and have no idea why. So the floor opens at
     half speed and closes to a quarter over the first few rungs, by which
     time you have met the ladder and know the difference between food and
     furniture. The toughness of the shop rises over the same stretch, so
     what you are being asked for goes UP while the forgiveness goes
     down. */
  var SHED_FLOOR = 0.25;   /* a quarter of flat top speed, once you know */
  var SHED_FLOOR_NEW = 0.50;  /* half of it, while you are still learning */
  var SHED_EASE = 10;      /* rungs over which the one becomes the other */
  /* How much harder the sweets themselves get by the top of the ladder.
     Toughness of 0 is a soft sweet and stays 0: a marshmallow never
     becomes brittle, it is just a marshmallow. */
  var TOUGH_GAIN = 1.50;
  var SHED_FULL = 1.90;    /* a fully wound-up charge */
  /* TWO PIECES, because one curve cannot do both jobs. A knock that crosses
     the floor costs a CRUMB outright, so the floor means what it says at a
     quarter speed; the real bite grows on top of that, steeply, so it is a
     full-tilt charge into something immovable that actually hurts.

     SHED_POW is the steepness and it was measured, not guessed. Five 180s
     runs, same seeds and same walk, only this number changing - sheds in
     the run, and how far below your own best you finished (tools/bleed.js):

         old floor 1.40      10 sheds    0.0% off peak   grew to 1364cm
         floor .25  pow 2   139 sheds   45.1% off peak   grew to  352cm
         floor .25  pow 3   133 sheds   10.5% off peak   grew to  906cm
         floor .25  pow 4   134 sheds    6.4% off peak   grew to  902cm
         floor .25  pow 6   121 sheds    0.4% off peak   grew to 1501cm

     The old floor is the complaint: ten knocks in fifteen minutes cost
     anything at all, and nothing was ever lost for good. A square is the
     other ditch - half of everything you ever were, on the floor. 4 is the
     one that bleeds without bleeding you out. */
  var SHED_MIN = 0.006;    /* any knock past the floor costs at least this */
  var SHED_POW = 4;        /* and how steeply the real bite grows above it */
  /* Tuned, and the tuning is checked: at a full wind-up into something that
     will not give an inch this reaches the cap, and the cap is set where the
     measured drop is two rungs of the ladder you can swallow - which is what
     was asked for. See tools/smash.js, which prints the drop. */
  var SHED_K = 0.70;
  var SHED_CAP = 0.82;
  /* seconds of grace after a knock, during which nothing else can shake
     anything loose */
  var SHED_GRACE = 3.0;
  var COOL = 5.0;           // seconds a knocked-off piece stays untouchable
  var SHED_MAX_BITS = 48;

  /* CRUMBS FALL HARDER THAN THE WORLD DOES.

     A shard leaves at a share of the ball's momentum, and a small thing
     given a big speed has a long flat arc: at the world's own 18 they sail
     away over the floor and are still in the air when you have gone past.
     Watched rather than measured, and the report was that they "endlessly
     float off into space instead of hitting the ground to be consumed",
     which is the arc described exactly.

     Doubling it halves the time of flight and quarters the distance, so a
     smash puts its pieces down in front of you where they are food. It is
     a lie about physics and it is the right lie: the alternative is to
     throw them more softly, and then a smash has no bang in it. */
  var SHARD_G = 2.0;
  /* AND IT HAS TO GROW WITH YOU, which doubling alone did not do.

     Everything in this game scales with the ball except gravity. At 35cm
     a shard leaves at a few metres a second and 36 brings it down in a
     third of a second. At twelve metres the same smash throws a chunk at
     forty, and 36 holds it in the air for over two seconds while you roll
     on - "some very large items breaking still float over to space",
     which is that, exactly.

     A throw at speed u under gravity g rises u*u/2g. The throw is a share
     of your own speed and your speed goes up with your radius, so for a
     chunk to arc the way it did at the start, g must go up with the
     radius too. That is all this is. Held at 30x so a late smash still
     throws something rather than dropping it on the spot. */
  var SHARD_R0 = 0.35;      /* the radius it was tuned at: the one you start */
  var SHARD_G_MAX = 30;

  /* ---------- getting wedged ---------- */
  /* There was no check for this at all. Once a third of the shop became
     things that push back, a random walk could bury itself in a pocket of
     them and sit there: one audit run logged 290 refusals and a full ten
     seconds in which nothing happened whatever. Judged by DISTANCE over a
     window, never by speed, same as everything else here. */
  var JAM_FRAMES = 45;      // three quarters of a second
  var JAM_DIST = 0.35;      // net travel in that window, in ball radii
  /* Sliding along a wall IS travel, so the net-travel test above never fires
     for the commonest trap of all: a landmark far too big to break, with its
     long face across your path. You skirt it, so you are moving, so you are
     not "wedged" - and you can do that for fifteen seconds while nothing
     within reach is edible. Counting separate refusals from the SAME body
     catches it, because leaning on one thing over and over is the same steady
     pressure the wedge rule already honours. Four, at 0.6s a bump, is about
     two and a half seconds of getting nowhere. */
  var GRIND_N = 4;
  var JAM_KICK = 0.85;      // shove off an immovable face, in flat top speeds
  var GLANCE = 0.55;        // of the blocked speed, how much skids along the face
  var LIVE_BOUNCE = 0.20;   // springiness when you barge a body that is still loose
  /* WHAT A REFUSAL ACTUALLY DOES, now that it is a collision rather than a
     deletion plus a wobble.

     REFUSE_BOUNCE is the restitution of sugar on sugar: the share of the
     speed you drove into the face that comes straight back at you. 0.38 is
     a hard sweet - lively, well short of a billiard ball.

     The sweet's half of it is the same impulse divided by its own mass,
     spent sliding against the floor: v = j/M, and friction brings that to
     rest after v^2/(2*mu*g). Quadratic in the mass ratio, which is exactly
     why nothing needs special-casing. Something your own weight skids a
     fifth of your radius; something ten times your weight moves two
     millimetres; a landmark does not move at all. The arithmetic says which,
     not a table.

     SHOVE_MAX is a guard, not a feel knob: no single blow may teleport a
     body further than this, in ball radii, whatever the arithmetic says. */
  var REFUSE_BOUNCE = 0.38;
  var SHOVE_MU = 0.55;      // sugar sliding on a shop floor
  var SHOVE_MAX = 0.30;     // ...in ball radii, per blow

  /* ---------- the three rare sweets ----------

     Each is a different SHAPE as well as a different colour - a hoop, a
     cube, a ball - because the one rule this game does not break is that
     colour is never the only thing carrying a meaning. They also each ring
     a different note. You can tell them apart with the sound off and the
     colour gone. */
  /* `does` is the one line the HUD puts up when you take one: what it is
     for, in four words, not how it works. */
  var POWERS = [
    { name: 'Sugar high',  secs: 10, s: 2, c: [1.00, 0.84, 0.16], note: 14,
      does: 'Top gear, no wind up' },
    { name: 'Sugar crush', secs: 10, s: 0, c: [1.00, 0.26, 0.40], note: 16,
      does: 'Smash anything, lose nothing' },
    { name: 'Sugar swell', secs: 10, s: 1, c: [0.40, 0.78, 1.00], note: 12,
      does: 'Twice your size' }
  ];
  var PW_HIGH = 0, PW_CRUSH = 1, PW_SWELL = 2;
  /* TEN TIMES AS OFTEN: "instead of extremely rare, just rare". The odds
     are the wrong knob for that - 0.42 cannot be multiplied by ten - so
     the WAIT is: a roll every 4.6 seconds instead of every 46, at the same
     odds, which is one laid out about every 11 seconds instead of every
     110. POWER_MAX still caps how many may be lying about at once. */
  /* and three times as often again, with the cap lifted to match: at 3
     lying about the cap, not the wait, was setting the rate. */
  var POWER_TRY = 1.53;     // seconds between one even being considered
  var POWER_ODDS = 0.42;    // and most of the time the answer is no
  var POWER_MAX = 6;        // never more than this many lying about
  var POWER_GRAB = 0.85;    // extra reach when picking one up, in ball radii
  var POWER_KEEP = 4.0;     // how far one stays put, in draw radii
  var POWER_SIZE = 0.62;    // across, in ball diameters
  var SWELL = 1.85;         // how many times your size, while it lasts
  W.POWERS = POWERS;

  /* ---------- the ground itself, as a thing you deal with ----------

     Four of these: a patch of chemical waste, a pool of syrup, a slide and
     a tube. They are kept in their own list and NOT in `bodies`, for one
     reason: `bodies` and its placement rule are the part of this that is
     measured and balanced, and threading four shapes with four different
     collision rules through it would put all of that back in question.
     These sit alongside it, are few, and are tested with a short loop.

     Everything about them is measured in BALL RADII, like everything else
     here, so what you meet stays the same shape of problem as you grow. */
  var ZONE_GOO = 0, ZONE_SYRUP = 1, ZONE_RAMP = 2, ZONE_TUBE = 3;

  /* ---------- the lakes ----------

     A spill is a puddle you roll over. A LAKE is a stretch of the shop
     where there is nothing but liquid: no sweets, no obstacles, no
     landmarks, for ten or twenty ball-widths in every direction. You can
     see where it ends from the middle of it.

     It feeds you: crossing one is a real meal now, and you can watch the
     water go down as you drink it. Everything else in the game is a thing
     to break or a thing to eat, so a lake is the only place where the
     ground itself is the food, which is the whole point of it.

     Its radius is in ball radii like everything else, so a lake is always
     a lake however big you are. */
  var LAKE_LO = 7, LAKE_HI = 15;    /* radius at placement, in ball radii */
  /* HOW MANY ARE KEPT OUT THERE, and it has to be more than one.

     A lake is laid down past the far edge of the world, seven view radii
     off, which is eight seconds of driving before you reach it - so one
     lake, placed somewhere in the arc ahead, is one you mostly drive past.
     Measured at one: no crossings at all in ninety seconds at the two
     smallest sizes. Three of them cover most of the arc, and you meet one
     every twenty seconds or so without ever being in water you did not
     steer into. */
  var LAKE_WANT = 3;
  var LAKE_BAND = 2.0;              /* how deep the band it is put down in, in view radii */
  var LAKE_LEASE = 3.0;             /* ...and how far past the far edge it is kept */
  var LAKE_TOP = 0.86;              /* your top speed while wading */
  var LAKE_BLEED = 0.72;            /* and what a second of it costs your run */
  var LAKE_FEED = 0.010;            /* of your own volume, per second in it */
  /* HOW MUCH A WHOLE LAKE IS WORTH, as a share of your volume when it was
     made.

     This used to be 0.028: a lake gave you three per cent of yourself, a
     rounding error, and the camera is built to keep the ball the same size
     on screen - so even that read as no change at all. A lake now holds
     0.18 times your volume and hands it over gradually while you wade. The
     ball can finish about 5% wider, the weight readout climbs with it, and
     the water is visibly lower around you, without making the lake the best
     meal in the shop. */
  var LAKE_POOL = 0.18;             /* each lake holds this share of your volume */
  var LAKE_SHRINK = 0.30;           /* visible minimum radius, as a share of r0 */
  var LAKE_ARC = 0.90;              /* half the arc placed ahead of you, radians */
  /* A backstop, in radians across: how big a thing may look and still be
     cleared to make room for a lake. It should never fire, because a lake
     is put down past the far edge of the world where there are no bodies
     at all - see placeLake - and it is here because "should never" and
     "does not" are different claims. */
  var LAKE_NOTICE = 0.03;
  var LAKE_SPLAT = 0.0018;            /* faster coating; honey-thick cover builds up */
  var LAKE_EDGE = 0.55;             /* how far in, in ball radii, counts as wading */
  /* HOW FAR INTO IT YOU SIT, as a share of your radius. Riding on top of
     a lake is riding on a green floor; sunk an eighth of the way in, with
     the surface cutting across you, you are IN it. Ramped rather than set,
     so crossing the shore is a wade and not a step. */
  var LAKE_SINK = 0.13;
  var LAKE_WET = 3.0;               /* how fast the sinking follows, per second */
  var LAKES = [
    { name: 'blue raspberry', c: [0.26, 0.56, 0.98] },
    { name: 'limeade',        c: [0.46, 0.88, 0.30] },
    { name: 'cola',           c: [0.54, 0.31, 0.17] },
    { name: 'lemonade',       c: [1.00, 0.84, 0.26] },
    { name: 'cherryade',      c: [0.94, 0.20, 0.34] }
  ];
  var ZK = [
    /* lo/hi: radius at placement, in ball radii. want: how many are kept
       within the cull disc - so about 57% of this many are in view.
       Chemical waste is the rare one the player asked for: 0.35 in the
       whole disc is one in sight about a fifth of the time. */
    { lo: 0.70, hi: 2.60, want: 0.35 },   /* goo   */
    { lo: 0.90, hi: 3.20, want: 1.90 },   /* syrup */
    { lo: 0.90, hi: 2.60, want: 3.40 },   /* ramp  */
    /* A FRESH TUBE IS ALWAYS ONE YOU CAN TAKE.

       "Given that you spawn these relative to the ball's current size, if
       this doesn't fit, it'll never fit." Exactly right, and it was
       happening: the bore is 0.76 of this, so at 1.45 the narrowest tube
       born had a bore of 1.10 ball radii against a TUBE_FIT of 1.15 -
       measured, 8.1% of every tube laid down was unenterable from the
       moment it appeared, and a third had under 0.30 of a radius of room
       in them. Tubes keep their size while you grow, so none of those ever
       became passable; they were born as walls.

       At 1.80 the narrowest bore is 1.37 radii - past the fit gate with a
       fifth to spare, and 0.37 of a radius of clearance either side of you
       going through. They still keep their size while you grow, so the old
       ones still become the obstacles and the new ones the tunnels; what
       has gone is the tube that was an obstacle on the day it was laid. */
    { lo: 1.80, hi: 3.40, want: 1.90 }    /* tube  */
  ];
  /* a slide: half-length r, half-width 0.62r, and this tall - a 1-in-3
     slope, which is steep enough to read as a slide from the camera */
  var RAMP_H = 0.62;
  /* A SPILL IS AS BIG AS IT LOOKS. These two come straight off the mesh in
     G.spillMesh, which render.js scales by q.r and nothing else: its rim
     is at 1.15 and it stands 1.9 mesh-units tall against a 0.030 scale,
     so the film is 0.057 of q.r thick.

     The spill used to be a nine-armed blob - "the puddle's arms reach to
     0.97 of its radius and its body to about 0.62", said the comment that
     outlived it - and 0.80 was a fair circle through a star of that shape.
     Then the blob became a flat disc that reaches 1.15 all the way round
     and the circle that slows you stayed where it was, so you could see a
     puddle forty-four per cent further across than you could feel it: its
     whole outer half was paint.

     The DRAWING is what moved, so the drawing is what goes back. Widening
     the slowing to 1.15 instead was tried and measured: goo then covers
     forty-four per cent more ground, the ball spends its life in it, and
     tools/skyline.js went from 0 empty frames in 2400 to 231 while
     tools/audit.js went quiet - a slower ball eats less, stays small, and
     sees less. So 0.80 stands, the mesh is a unit disc now, and render.js
     scales it by this radius and this depth and by nothing else. */
  var SPILL_R = 0.80;       // the rim, in units of q.r - and what slows you
  var SPILL_T = 0.10;       // and how deep the film is, the same way
  /* The lip flings you. The slope alone does not: at a 1-in-3 rise and a
     top speed of 5 radii a second the climb rate is 1.6 radii a second,
     which against gravity below is a hop of 0.12 of a radius - invisible.
     So leaving the top adds this much of your ground speed upward, which
     keeps the launch proportional to how fast you took the slide while
     making it worth taking at all. Honest about what it is: a fudge. */
  var RAMP_KICK = 0.92;
  var GRAV_R = 11;          // gravity, in ball radii per second squared
  var AIR_GRIP = 0.22;      // how much of your steering works in the air
  /* A tube is this many of its own radii long and its wall is 24% of it,
     so the bore is 0.76 of the outer radius.

     It LIES IN THE GROUND, with the floor of its bore flush with the floor
     of the shop, and that is not decoration. Sitting ON the ground, the
     bore's floor was a quarter of the tube's radius up - a step half a ball
     high - and the code dealt with that by lifting the ball onto the inner
     floor the moment it came anywhere near. That is the "I can phase
     through it": you were never going through the hole, you were being
     teleported through the wall.

     Flush, whether you fit is pure geometry and you can SEE the answer. A
     ball on the floor of the bore has its centre one radius up and the
     bore's axis is one bore up, so it is inside the pipe exactly when its
     radius is no more than the bore's. Nothing else to tune. */
  var TUBE_LEN = 1.9, TUBE_BORE = 0.76;
  /* A TUBE YOU CAN GET THROUGH HAS ROOM IN IT. At 1.02 a bore two per
     cent wider than the ball counted as "fits", which leaves two per cent
     of a radius of clearance - unthreadable by hand, and once the mouth
     funnel started threading it for you, a guaranteed scrape along the
     inside for the whole length. A straw you can take is one you can
     rattle around in a little. */
  var TUBE_FIT = 1.15;      // with a little clearance, so it is not a squeeze
  /* The cone at the mouth. TUBE_MOUTH is how far out from the end it
     reaches, and so how gentle its slope is; TUBE_CONE is the cosine of
     how far off the axis you may be HEADING and still slide down it -
     0.35 is about seventy degrees either side, which is "roughly at it",
     and keeps a ball driving across the mouth from being hauled in. */
  var TUBE_MOUTH = 6.0;     // ball radii of approach the cone reaches out
  var TUBE_CONE = 0.35;
  /* WHERE THE CONE PUTS YOU, as a share of the room the hole leaves.

     The throat was the hole's own edge, which is the right answer
     geometrically and the wrong one to arrive at: a ball delivered to
     exactly the edge of the clearance scrapes the rim on anything - a
     rounding, a frame of lateral drift, an approach a degree off - and
     measured (tools/aim.js) that took aiming at the far edge of the
     clearance from 6/6 at every angle to 3/6 head-on and 0/6 at ten
     degrees. Half the room in, there is a ball's worth of margin either
     side of you at the rim and still somewhere to rattle once you are
     through. */
  var TUBE_AIM = 0.5;
  /* How big a step UP onto a slide you can take, in ball radii. A kerb,
     not a cliff: the whole low half of a wedge is under this, which is
     what makes one climbable from the side instead of only from its
     mouth. */
  var RAMP_CLIMB = 0.95;
  /* Ball radii of clear floor between two SOLID ground features, so there
     is never a slot you can get into and not out of. */
  var ZONE_GAP = 2.6;
  /* COMING OFF THE LIP IS WORTH SOMETHING, and for a while it is worth
     more than your own legs can give you. The launch already threw you
     upwards; this is the other half of it, a window in which your ceiling
     and your break ceiling are both above anything you could reach on the
     flat. Ride a slide at full tilt in top gear and you come off it able
     to smash 5.6 times your own diameter, where the flat ceiling is 3.2 -
     so a slide is the way at a wall you otherwise have to grow into. */
  var BOOST_T = 3.0;        /* seconds, fading the whole way */
  var BOOST_MUL = 1.75;     /* at the moment you leave the lip */
  /* ---------- the red button: speed, paid for in sugar ----------

     Hold it and you go faster; what it costs is YOU. A fixed share of your
     volume a second, which is self-similar like everything else here, so
     it is the same decision at every size: 2.5% of your volume a second is
     0.84% off your radius a second, and a four-second burst - a long one -
     costs you about 3% of your width.

     And the sugar LEAVES, in pieces, out the back. It is not a number
     quietly going down in the corner: the volume that buys the speed comes
     off the ball as real sweets lying on the floor behind you, which you
     can turn round and pick back up once they have settled, exactly like
     anything else knocked loose. Spend it, and it is on the floor where
     you spent it.

     There is a floor, because a button that can burn you to nothing is a
     hole with no bottom. It is half the volume you opened the game at -
     79% of that radius - so it is well under where you start and still a
     place you cannot fall through. At 2.5% a second that is twenty-seven
     seconds of solid boost from a standing start, which nobody will
     spend before they have grown past it. */
  var PUSH_MUL = 1.55;      /* top speed while it is held */
  var PUSH_COST = 0.025;    /* of your volume, a second */
  var PUSH_PUFF = 0.004;    /* ...and one sweet drops per this much of it */
  var PUSH_FLOOR = 0.5;     /* of your opening volume, and no smaller */
  var TUBE_FAST = 1.30;     // top speed inside one
  /* how much of your top speed you keep in each, and how fast the speed
     you arrived with bleeds away (per second, as a retention) */
  var GOO_TOP = 0.52, GOO_BLEED = 0.40;
  var SYRUP_TOP = 0.40, SYRUP_BLEED = 0.26;
  /* A pool holds this share of your volume, and gives it up at this rate
     while you roll in it: about four seconds of rolling to drain one, for
     6% on the radius. Low, as asked, and finite, so it is a thing you
     found and not a thing you can farm. */
  var STICK_POOL = 0.18, STICK_RATE = 0.045;
  /* swallowed whole once it is this small a bite - the same question
     ABSORB_MASS asks of a sweet, asked of a volume */
  /* Measured at 1.5: of forty slides driven at, eighteen were swallowed on
     contact and seven launched anything - at 1.5 ball radii HALF of every
     kind on offer is already food, so the feature was rarely a feature.
     Only the small end of each size range is a mouthful now, which is
     between 6% and 16% of them depending on the kind, and a slide just
     over the line becomes food after about 18% of growth - a few seconds -
     so the "once you are big enough" part still actually happens. */
  var ZONE_BITE = 0.30, ZONE_SIZE = 0.80;

  var ZONE_EVICT = 260;

  /* A sweet shop, rung by rung. Half extents in metres, a real density, and
     a TOUGHNESS in joules per square metre of fresh break - zero for
     anything soft, which can only ever be shoved over.

     The densities are what the stuff actually weighs, and that is the point:
     candy floss is 90 kg/m3 and a gobstopper is 1950, so two things the same
     size can be twenty-one times apart in weight. The old street got its
     spread from a steel safe at 7800, which no confectionery is going to
     match; the gobstopper and the jawbreaker carry that job now, and at
     their own size they are still the most stubborn things in the game.

     Toughness splits the shop in two, and it is the clearest rule here:
     HARD THINGS CRACK, SOFT THINGS FLOP. Hit a pane of candy glass hard
     enough and it bursts into shards you can hoover up; hit a marshmallow
     and it tips over and lies there.

     The gobstopper and the jawbreaker are deliberately off that scale. They
     are the small, dense, utterly immovable things - the job the steel safe
     used to do - and at 2600 they cracked open almost as soon as you could
     see them, which left nothing in the shop that could simply refuse you.
     A jawbreaker is supposed to break jaws. */
  /* ---------- the same sweet, in several flavours ----------

     A variant changes only how a thing LOOKS: colour, which pattern the
     shader draws, and one spare number the pattern can read (used by the
     doughnut to choose its glaze, or to leave it bare). Half extents,
     density and toughness are untouched, so none of the pacing measured
     against them moves - the shop just stops being one doughnut repeated.

     [r, g, b, material, tint] */
  var V = {
    puff:   [[1.00,0.93,0.60,0,1],[0.86,0.96,1.00,0,1],[1.00,0.80,0.88,0,1],
             [0.84,1.00,0.84,0,1]],
    merin:  [[1.00,0.84,0.90,0,1],[1.00,0.98,0.90,0,1],[0.88,0.94,1.00,0,1]],
    choc:   [[0.46,0.27,0.17,2,1],[0.60,0.40,0.26,2,1],[0.97,0.93,0.82,2,1],
             [0.33,0.20,0.14,2,1],[0.78,0.55,0.32,2,1]],
    wafer:  [[0.99,0.84,0.56,6,1],[0.74,0.50,0.30,6,1],[1.00,0.76,0.80,6,1]],
    floss:  [[1.00,0.52,0.80,0,1],[0.62,0.82,1.00,0,1],[1.00,0.98,0.96,0,1],
             [0.80,0.68,1.00,0,1]],
    honey:  [[1.00,0.71,0.16,9,1],[0.95,0.58,0.12,9,1],[1.00,0.82,0.34,9,1]],
    mallow: [[0.84,1.00,0.90,0,1],[1.00,0.86,0.90,0,1],[1.00,1.00,0.96,0,1]],
    macar:  [[0.78,0.64,1.00,0,1],[0.72,0.92,0.68,0,1],[1.00,0.88,0.52,0,1],
             [1.00,0.72,0.80,0,1],[0.64,0.86,0.94,0,1]],
    gob:    [[0.22,0.54,1.00,5,1],[1.00,0.42,0.52,5,1],[0.46,0.88,0.52,5,1],
             [1.00,0.76,0.26,5,1]],
    worm:   [[0.36,0.90,0.42,4,1],[1.00,0.42,0.30,4,1],[0.42,0.70,1.00,4,1],
             [0.86,0.46,1.00,4,1],[1.00,0.78,0.22,4,1]],
    jaw:    [[1.00,0.26,0.30,5,1],[0.24,0.50,0.98,5,1],[0.30,0.80,0.44,5,1],
             [0.78,0.40,1.00,5,1],[1.00,0.64,0.14,5,1]],
    /* tint: <0.25 bare, <0.5 chocolate, <0.75 vanilla, else strawberry */
    donut:  [[0.92,0.68,0.40,3,0.90],[0.92,0.68,0.40,3,0.40],
             [0.92,0.68,0.40,3,0.65],[0.92,0.68,0.40,3,0.10],
             [0.86,0.60,0.34,3,0.40],[0.96,0.76,0.50,3,0.65]],
    tree:   [[0.30,0.82,0.44,0,1],[0.26,0.70,0.60,0,1],[0.40,0.86,0.34,0,1]],
    sponge: [[1.00,0.76,0.52,0,1],[1.00,0.86,0.70,0,1],[0.96,0.64,0.56,0,1]],
    glass:  [[0.40,0.93,0.95,0,1],[1.00,0.70,0.86,0,1],[0.86,0.80,1.00,0,1],
             [1.00,0.92,0.52,0,1]],
    bar:    [[0.74,0.46,0.24,6,1],[0.56,0.34,0.20,6,1],[0.92,0.78,0.56,6,1]],
    hut:    [[0.95,0.78,0.38,8,1],[0.88,0.62,0.30,8,1]],
    house:  [[0.84,0.50,0.22,8,1],[0.74,0.42,0.20,8,1],[0.92,0.64,0.34,8,1]],
    block:  [[0.54,0.31,0.20,2,1],[0.40,0.24,0.16,2,1],[0.72,0.50,0.32,2,1],
             [0.95,0.90,0.78,2,1]],
    cane:   [[1.00,0.32,0.38,7,1],[0.36,0.80,0.46,7,1],[0.40,0.62,1.00,7,1]],
    /* the star, which used to be a puddle and is a boiled sweet */
    star:   [[1.00,0.30,0.42,14,1],[0.30,0.72,1.00,14,1],[0.46,0.88,0.34,14,1],
             [1.00,0.74,0.18,14,1],[0.80,0.44,1.00,14,1]]
  };

  /* Which look a given body wears. `i` is the body's own roll, kept for its
     whole life so a sweet does not change flavour as you watch it. */
  var _plain = [0, 0, 0, 0, 1];
  W.skin = function (tier, i) {
    var list = W.tierDef(tier).v;
    if (!list || !list.length) {
      var d = W.tierDef(tier);
      _plain[0] = d.c[0]; _plain[1] = d.c[1]; _plain[2] = d.c[2];
      _plain[3] = d.m || 0; _plain[4] = 1;
      return _plain;
    }
    return list[(i || 0) % list.length];
  };

  /* name, half extents, density, toughness (J/m2), colour, shape, material.

     `s` picks the mesh: 0 rounded box, 1 ball, 2 ring, 3 worm. `m` picks a
     pattern in the shader, drawn from the object-space position, so a
     chocolate bar gets its segments and a doughnut its glaze without a
     single texture file. Half extents, densities and toughnesses are
     untouched by the reskin, so the pacing measured against them still
     holds - only the look changed. */
  /* How much of its bounding box each shape actually IS. Measured off the
     meshes themselves with the divergence theorem (tools/mass.js re-derives
     these and fails if they drift), because pricing a sweet as a solid
     block of its box makes it several times heavier than the confection:
     a sphere is half its box and a doughnut not much more than a fifth of
     the slab it sits in. Mass is volume times density, so getting either
     wrong gets every collision wrong. */
  var FILL = [0.8397, 0.5059, 0.5692, 0.3488, 0.1674];
  /* box, orb, ring, worm, star */
  W.tierFill = function (i) { return FILL[W.tierDef(i).s || 0]; };
  /* the density to hand the physics: what the sweet is made of, times how
     much of its box there is any of it in */
  W.tierDens = function (i) { var t = W.tierDef(i); return t.d * FILL[t.s || 0]; };

  /* `d` is the density of the STUFF, in kg per cubic metre, and is meant to
     be the real one: milk chocolate really is about 1300, candy floss about
     40, a gelatin gummy about 1200 - which is why it sinks. The hollow ones
     carry the density of the whole structure and not of its walls: a
     gingerbread house is mostly the air inside it. */
  W.TIERS = [
    { name: 'sugar puff',   h: [0.07, 0.05, 0.05], d: 80,   t: 0,    c: [1.00, 0.93, 0.60], s: 1, m: 0, v: V.puff },
    { name: 'meringue',     h: [0.04, 0.07, 0.04], d: 200,  t: 240,  c: [1.00, 0.84, 0.90], s: 1, m: 0, v: V.merin },
    { name: 'chocolate bar', h: [0.11, 0.03, 0.08], d: 1300,  t: 420,  c: [0.46, 0.27, 0.17], s: 0, m: 2, v: V.choc,
      fill: { name: 'caramel bar', c: [0.88, 0.54, 0.14], odds8: 4 } },
    { name: 'wafer stick',  h: [0.05, 0.14, 0.05], d: 300,  t: 320,  c: [0.99, 0.84, 0.56], s: 0, m: 6, v: V.wafer },
    { name: 'candy floss',  h: [0.20, 0.18, 0.20], d: 40,   t: 0,    c: [1.00, 0.52, 0.80], s: 1, m: 0, v: V.floss },
    { name: 'honeycomb',    h: [0.28, 0.26, 0.28], d: 450,  t: 380,  c: [1.00, 0.71, 0.16], s: 0, m: 9, v: V.honey,
      fill: { name: 'comb of honey', c: [1.00, 0.70, 0.10], odds8: 4 } },
    { name: 'marshmallow',  h: [0.26, 0.42, 0.26], d: 350,  t: 0,    c: [0.84, 1.00, 0.90], s: 0, m: 0, v: V.mallow,
      fill: { name: 'mug of cocoa', c: [0.44, 0.24, 0.13], odds8: 4 } },
    { name: 'macaron',      h: [0.24, 0.48, 0.24], d: 350,  t: 300,  c: [0.78, 0.64, 1.00], s: 1, m: 0, v: V.macar },
    { name: 'gobstopper',   h: [0.30, 0.32, 0.28], d: 1550, t: 9000, c: [0.22, 0.54, 1.00], s: 1, m: 5, v: V.gob },
    { name: 'sugar star',   h: [0.46, 0.11, 0.46], d: 1500, t: 1300, c: [1.00, 0.30, 0.42], s: 4, m: 14, v: V.star },
    { name: 'gummy worm',   h: [0.90, 0.30, 0.28], d: 1200,  t: 0,    c: [0.36, 0.90, 0.42], s: 3, m: 4, v: V.worm },
    { name: 'jawbreaker',   h: [0.55, 0.55, 0.55], d: 1600, t: 16000, c: [1.00, 0.26, 0.30], s: 1, m: 5, v: V.jaw },
    { name: 'glazed donut', h: [1.45, 0.52, 1.45], d: 330,  t: 0,    c: [0.92, 0.68, 0.40], s: 2, m: 3, v: V.donut },
    { name: 'candy tree',   h: [0.35, 3.00, 0.35], d: 600,  t: 520,  c: [0.30, 0.82, 0.44], s: 0, m: 0, v: V.tree },
    { name: 'sponge cake',  h: [2.60, 1.20, 1.05], d: 320,  t: 0,    c: [1.00, 0.76, 0.52], s: 0, m: 0, v: V.sponge,
      fill: { name: 'jam sponge', c: [0.90, 0.16, 0.32], odds8: 5 } },
    { name: 'candy glass',  h: [2.40, 1.40, 0.22], d: 1550, t: 2100, c: [0.40, 0.93, 0.95], s: 0, m: 0, v: V.glass },
    { name: 'wafer bar',    h: [5.50, 1.60, 1.25], d: 280,  t: 340,  c: [0.74, 0.46, 0.24], s: 0, m: 6, v: V.bar },
    { name: 'biscuit hut',  h: [1.80, 1.80, 1.80], d: 450,  t: 520,  c: [0.95, 0.78, 0.38], s: 0, m: 8, v: V.hut,
      fill: { name: 'teacup', c: [0.62, 0.32, 0.12], odds8: 4 } },
    { name: 'gingerbread house', h: [4.50, 3.20, 4.00], d: 350, t: 560, c: [0.84, 0.50, 0.22], s: 0, m: 8, v: V.house },
    { name: 'chocolate block',   h: [7.00, 9.00, 7.00], d: 1300, t: 1200, c: [0.54, 0.31, 0.20], s: 0, m: 2, v: V.block,
      fill: { name: 'vat of caramel', c: [0.86, 0.50, 0.12], odds8: 4 } },
    { name: 'candy cane tower',  h: [9.00, 20.0, 9.00], d: 900, t: 2400, c: [1.00, 0.32, 0.38], s: 0, m: 7, v: V.cane }
  ];

  /* ---------- the ladder, and why it does not end ----------

     Measured: the ball reached the top rung at 181s and the shop ran out of
     anything that could resist a 120m ball, so the last half of every run
     was food by definition - 30% of what you met resisted at 240s and 20%
     at 300s, and no amount of quota could change that, because there was
     nothing left to put on the ground.

     So the ladder keeps going past the shop's top rung as GIANT versions of
     the biggest sweets. The shapes cycle for variety, but each rung's SIZE
     is pinned to topSize * GIANT^k, so size stays strictly increasing no
     matter which shape a rung borrows - which `bands` relies on, since it
     reads the HIGHEST rung you can swallow. Toughness is a property of the
     material and is not scaled: a giant jawbreaker is the same sugar. */
  W.GIANT = 1.37;   /* the real ladder's own cadence: (40m/0.1m)^(1/19) */
  W.RUNGS = 37;     /* the real rungs, then giants up to about 4km */

  W.tierDef = function (i) {
    var L = W.TIERS.length;
    if (i < L) return W.TIERS[i];
    return W.TIERS[L - 1 - ((i - L) % 4)];
  };
  W.tierScale = function (i) {
    var L = W.TIERS.length;
    if (i < L) return 1;
    var top = W.TIERS[L - 1].h, def = W.tierDef(i).h;
    var topSize = 2 * Math.max(top[0], top[1], top[2]);
    var defSize = 2 * Math.max(def[0], def[1], def[2]);
    return topSize * Math.pow(W.GIANT, i - L + 1) / defSize;
  };
  W.tierName = function (i) {
    return (i < W.TIERS.length ? '' : 'giant ') + W.tierDef(i).name;
  };

  /* ---------- the ones with liquid in them ----------

     Half of some rungs are the same sweet with something wet inside: a
     caramel bar, a comb still full of honey, a mug of cocoa, a teacup. It
     is the same body, the same size, the same weight and the same rung -
     only its name and what happens when it goes.

     Which half is decided by the body's own skin roll, which it keeps for
     life, so a sweet does not become a teacup while you look at it. */
  W.fillOf = function (tier, skin) {
    var d = W.tierDef(tier);
    if (!d.fill) return null;
    return ((skin || 0) % 8) < d.fill.odds8 ? d.fill : null;
  };
  /* what to call one on screen */
  W.bodyName = function (tier, skin) {
    var f = W.fillOf(tier, skin);
    if (!f) return W.tierName(tier);
    return (tier < W.TIERS.length ? '' : 'giant ') + f.name;
  };

  W.tierSize = function (i) {
    var h = W.tierDef(i).h;
    return 2 * Math.max(h[0], h[1], h[2]) * W.tierScale(i);
  };
  W.tierMass = function (i) {
    var t = W.tierDef(i), k = W.tierScale(i);
    /* the sweet's own volume times the density of what it is made of */
    return 8 * t.h[0] * t.h[1] * t.h[2] * FILL[t.s || 0] * t.d * k * k * k;
  };
  W.tierTough = function (i) { return W.tierDef(i).t || 0; };

  /* WHAT IT SOUNDS LIKE WHEN IT BREAKS, in five kinds:
     0 soft, 1 chewy, 2 crisp, 3 snap, 4 glassy. See S.crunch.

     Derived, not tabled. The two numbers every sweet already carries say
     it: `d` is what the stuff is - 40 for candy floss, 1600 for a
     jawbreaker - and `t` is whether it breaks at all. Boiled sugar is
     glass and is heavy; a marshmallow is air and does not break; a wafer
     is light and does. Nothing had to be written down twice, and a sweet
     added later gets a voice without anyone remembering to give it one. */
  W.tierVoice = function (i) {
    var dd = W.tierDef(i);
    var d = dd.d || 400, t = dd.t || 0;
    if (t <= 0) return d < 500 ? 0 : 1;
    if (d >= 1400) return 4;
    if (d >= 1000) return 3;
    return 2;
  };

  /* The ball masses that matter: the weight at which each rung of the
     ladder first becomes light enough to swallow. Absorbing is gated on
     size AND on weight - no more than ABSORB_MASS of your own - so each
     rung has an exact weight you have to reach before it is food, whatever
     size you happen to be. These are those weights. */
  W.milestoneMass = function (i) { return W.tierMass(i) / ABSORB_MASS; };
  W.MILESTONES = (function () {
    var out = [];
    for (var i = 0; i < W.TIERS.length; i++) {
      out.push({ tier: i, name: W.TIERS[i].name, kg: W.tierMass(i) / ABSORB_MASS });
    }
    /* Sorted by WEIGHT, which is what a weight milestone is about. The
       ladder is ordered by how hard a thing is to deal with, not by how
       heavy it is - a chocolate bar outweighs a wafer stick three times
       over and sits a rung below it - so in ladder order these go up and
       down and counting how many you have passed means nothing. */
    out.sort(function (a, b) { return a.kg - b.kg; });
    return out;
  })();
  World.prototype.milestone = function () {
    var m = this.ball.mass, n = 0;
    for (var i = 0; i < W.MILESTONES.length; i++) if (m >= W.MILESTONES[i].kg) n = i + 1;
    return n;
  };

  /* ---------- the ball ---------- */

  function Ball() {
    this.p = M.v3(0, 0.35, 0);
    this.v = M.v3(0, 0, 0);
    this.q = M.quat();
    this.spin = M.v3(0, 0, 0);
    this.r = 0.35;
    /* a core of sticky stuff, so the first thing you meet has something to
       stick to; everything after this is whatever you have rolled up */
    this.vol = (4 / 3) * Math.PI * 0.35 * 0.35 * 0.35;
    this.mass = this.vol * 240;
    this.stuck = [];
    this.order = 0;
    this.charge = 0;        // 0 to 1, built by rolling one way
    /* height above the ground, and the rate it is changing. Flat until
       there were slides: the ball's y was pinned to its radius every
       frame, so there was nowhere for a launch to go. */
    this.h = 0;
    this.vy = 0;
    /* wetness: color tint from water, fades over time */
    this.wetTint = [0, 0, 0];     // RGB color blend from water
    this.wetAmount = 0;            // 0 to 1, how much tint to apply
  }

  W.Ball = Ball;

  /* ---------- the world ---------- */

  function World(seed) {
    this.rng = new M.Rng(seed || 11);
    this.ball = new Ball();
    this.bodies = [];
    this.pool = [];
    this.time = 0;
    this.eaten = 0;
    this.toppled = 0;
    this.crunched = 0;
    this.shards = 0;
    this.shedCount = 0;
    this.lastShed = -99;
    this.shedVol = 0;
    this.blocked = 0;
    this.spawned = 0;
    this.culled = 0;
    this.evicted = 0;
    this.gcells = null; this.ghuge = []; this.gw = 0; this.gcell = 1;
    this.gpad = 0; this.gx0 = 0; this.gz0 = 0; this.gstamp = 0;
    this.bestTier = -1;
    this.live = 0;
    this.done = false;
    this.onEvent = function () {};
    this.probe = [];
    this.want = 0;
    this.jamN = 0;
    this.jamX = 0;
    this.jamZ = 0;
    this.jammed = false;
    this.freed = 0;
    this.bounced = 0;
    this.blockX = 0;
    this.blockZ = 0;
    this.blockAt = -99;
    this.powers = [];         /* lying on the ground, waiting to be found */
    this.gels = [];           /* ...and the blobs, which never refuse you */
    this.gelTry = 0;
    this.gelAte = 0;
    this.gelSeeded = false;
    this.pw = [0, 0, 0];      /* seconds left on each, by PW_* */
    this.pwTry = 0;
    this.swellVol = 0;
    this.swellMass = 0;
    this.gotPower = 0;
    this.mile = 0;
    this.zones = [];
    this.zJit = [0.5, 0.5, 0.5, 0.5];
    this.zRolled = -99;
    this.onRamp = -1;
    this.inTube = -1;
    this.zoneTop = 1;       // what the ground under you is doing to your top speed
    this.lakes = [];        // the stretches that are nothing but liquid
    this.lakeIn = -1;       // which one you are in, or -1
    this.lakeSplat = 0;
    this.lakeWet = 0;       // 0 on dry ground, 1 sunk in
    this.waded = 0;         // seconds spent in one, for the stats
    this.lead = -2;         // last frame's aim against your line, for the charge
    this.pushing = 0;       // is the red button down and paying?
    this.pushBank = 0;      // volume burned since the last sweet dropped
    this.burned = 0;        // ...and in total, for the tools
    this.startVol = this.ball.vol;   // what the button's floor is measured from
    this.boost = 0;         // seconds left of a slide launch, which lifts both ceilings
    this.fillFull = false;  /* did the last real fill run out of room? */
    this.fillX = 0; this.fillZ = 0; this.fillN = 0;
    this.sticking = 0;      // volume taken from pools this run
    this.zoneEat = 0;
    this.zoneBarge = 0;
    this.airN = 0;
    this.replenish(true);
  }

  World.prototype.viewR = function () { return this.ball.r * VIEW_R; };

  /* What you could do standing still. The world is built against THIS, not
     against the wound-up speed, so everything placed in front of you is
     actionable even with no momentum at all - the charge only ever opens up
     the rung above. */
  World.prototype.baseTop = function () { return this.ball.r * SPEED_R; };

  /* What you can actually do right now. */
  /* FOUR gears, not a slider. The momentum bar fills as before, but what
     it buys comes in four steps, so "I am in third" is a thing you can
     know - and so the break rule below has four definite settings to key
     off rather than a continuum nobody can feel. */
  var GEARS = [1.00, 1.32, 1.64, 1.96];
  W.GEARS = GEARS;
  World.prototype.gear = function () {
    if (this.pw[PW_HIGH] > 0) return GEARS.length - 1;   /* sugar high: top gear */
    var g = Math.floor(this.ball.charge * GEARS.length);
    return g < 0 ? 0 : (g >= GEARS.length ? GEARS.length - 1 : g);
  };
  World.prototype.topSpeed = function () {
    return this.ball.r * SPEED_R * GEARS[this.gear()];
  };

  /* ---------- what you may break, and why speed buys you more ----------

     Energy alone decided this, and energy alone is wrong. A mouthful of
     sweets is half m v squared, m goes as the cube of your radius and v
     with your radius, so your energy goes as the FIFTH power of your size
     while the cost of cracking something goes only as its surface - the
     square. The difference is a cube, so the bigger you got the bigger the
     multiple of yourself you could shatter, without limit, and you ended up
     cracking things four to eight times your own size while barely moving.

     So there is a flat ceiling on SIZE, and the gear you are in is what
     lifts it: dawdling you can break about your own size, flat out about
     three times it. The energy test still has to pass on top. */
  var BREAK_AT = [1.00, 1.50, 2.20, 3.20];   /* times your own diameter */
  W.BREAK_AT = BREAK_AT;
  /* 1 on the flat, up to BOOST_MUL for the moment after a launch, fading
     back over BOOST_T. One number, and both ceilings read it, so there is
     nothing to keep in step. */
  /* Is there anything left to burn? The red button asks, so that a button
     that will do nothing can say so rather than sitting there looking live. */
  World.prototype.canPush = function () {
    return this.ball.vol > this.startVol * PUSH_FLOOR * 1.002;
  };
  World.prototype.boostMul = function () {
    return this.boost > 0 ? 1 + (BOOST_MUL - 1) * (this.boost / BOOST_T) : 1;
  };
  World.prototype.breakSize = function () {
    if (this.pw[PW_CRUSH] > 0) return Infinity;          /* sugar crush: anything */
    return 2 * this.ball.r * BREAK_AT[this.gear()] * this.boostMul();
  };

  /* ---------- the three rare sweets ---------- */

  /* Lay one somewhere you can actually see it, on ground clear enough that
     it is not buried: in front of you rather than under your nose, and
     inside the draw radius, since a prize you never see is not a prize. */
  /* ---------- GELITON ----------

     A blob of something between a jelly and a syrup, and the only thing in
     the shop that never refuses you.

     It is NOT a power-up and it is kept out of that list on purpose: a
     power-up is a timer, it does a thing and then it stops doing it.
     Geliton is food. You roll over it, you are bigger, and that is the
     whole of it - which makes it the one object that can teach the game's
     only rule to somebody who has been playing for four seconds.

     Two things set it apart from the sweets:

       it has no gate. canAbsorb asks whether a sweet is small enough and
       light enough; geliton is asked nothing, so at 7mm or at four
       kilometres you can always take it. That is why it is sized against
       the BALL and not against the ladder - a fixed blob would be a meal
       at the start and a dust mote by the first giant;

       and it does not go through growthNow. The early rungs deliberately
       feed you less so the first stage lasts, and geliton is the exception
       that keeps the opening from feeling slow: a fast legible climb for
       the first half minute, then the plateau the stage was built for. */
  /* SMALLER NOW THAT THERE ARE TEN TIMES AS MANY. The blob was a third
     of the ball across and worth three and a half of its own volumes,
     which was right when one turned up every eleven seconds. At the rate
     asked for, 57 of them went down in the first sixteen seconds and the
     ball was on rung 9 before the opening was over - the first stage
     skipped by the food meant to decorate it. Smaller blobs worth a
     little less each keep the shop full of the stuff and the climb close
     to where it was. */
  var GEL_SIZE = 0.20;      /* a blob, as a share of the ball */
  var GEL_FEED = 2.2;       /* and how many of its own volumes it is worth */
  var GEL_GRAB = 0.42;      /* the same forgiving reach a power-up gets */
  var GEL_SEED = 18;        /* put down before the first frame */
  var GEL_MAX = 50;         /* ...and how many may lie about after that */
  var GEL_TRY = 0.22;       /* seconds between considering another */
  var GEL_ODDS = 0.55;
  var GEL_KEEP = 1.25;      /* it waits this far out before being culled */
  var GEL_STUCK = 12;       /* splats that keep their place on the ball */
  var GEL_HARD = 84;        /* ...and the most that may ever be down at once */
  var GELITON = [0.20, 0.80, 0.52];   /* the green stuff. Spills bring their own */
  /* A SPILL IS NOT GELITON. It is absorbable at any size, like geliton,
     because the whole point of tipping a teacup over is that you can then
     drink it - but it is worth half of what geliton is, or a vat of
     caramel at the top of the ladder would be a meal that ends the run. */
  var FILL_FEED = 1.6;
  var FILL_DROPS = 6;       /* blobs a tipped one leaves on the floor */
  var FILL_COAT = 5;        /* splats a smashed one throws over you */

  World.prototype.placeGel = function (near) {
    var ball = this.ball, rng = this.rng;
    if (this.gels.length >= GEL_MAX && !near) return false;
    var gr = ball.r * GEL_SIZE;
    /* the seeded ones sit close enough to be the first thing you meet */
    var inner = near ? ball.r * 2.2 : ball.r * 6;
    var outer = near ? ball.r * 14 : this.viewR() * DRAW_PAD * 0.82;
    if (outer < inner * 1.3) return false;
    for (var tries = 0; tries < 24; tries++) {
      var a = rng.range(0, M.TAU);
      var d = inner + (outer - inner) * Math.sqrt(rng.range(0, 1));
      var x = ball.p[0] + Math.cos(a) * d;
      var z = ball.p[2] + Math.sin(a) * d;
      var bad = false, j;
      for (j = 0; j < this.zones.length; j++) {
        var q = this.zones[j];
        var qx = q.x - x, qz = q.z - z;
        if (qx * qx + qz * qz < (q.reach + gr) * (q.reach + gr)) { bad = true; break; }
      }
      if (bad) continue;
      if (this.lakes.length && this.inLake(x, z, gr) >= 0) continue;
      var _n = this.near(x, z, gr + this.gpad, ++this.gstamp);
      for (j = 0; j < _n.length; j++) {
        var o = _n[j];
        if (o.gone || o.dead || this.canAbsorb(o)) continue;
        var ox = o.x0 - x, oz = o.z0 - z;
        if (ox * ox + oz * oz < (o.rad + gr) * (o.rad + gr)) { bad = true; break; }
      }
      if (bad) continue;
      this.gels.push({ x: x, z: z, r: gr, born: this.time,
                       wob: rng.range(0, M.TAU),
                       col: GELITON, feed: GEL_FEED });
      return true;
    }
    return false;
  };

  World.prototype.takeGel = function (g) {
    var ball = this.ball;
    /* its own volume, several times over - that is the "highly nutritious"
       part, and it is the one feed in the game the ladder does not damp */
    var vol = (4 / 3) * Math.PI * g.r * g.r * g.r * (g.feed || GEL_FEED);
    var dens = ball.mass / Math.max(ball.vol, 1e-9);
    ball.vol += vol;
    ball.mass += vol * dens;
    ball.r = Math.pow(ball.vol * 3 / (4 * Math.PI), 1 / 3);
    /* It lands on the ball as a POUR and not as a lump: one flat splat
       lying along the surface, which render.js draws with the spill mesh
       and the poured-sugar shader rather than as another sweet stuck on. */
    var rng = this.rng;
    var ux = rng.range(-1, 1), uy = rng.range(-0.35, 1), uz = rng.range(-1, 1);
    var ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    var w = g.r * rng.range(1.15, 1.60);
    ball.stuck.push({
      dx: ux / ul, dy: uy / ul, dz: uz / ul,
      hx: w, hy: w * 0.14, hz: w,
      qx: 0, qy: 0, qz: 0, qw: 1,
      tier: 0, skin: rng.int(64), pop: 0, order: ball.order++,
      gel: true, col: g.col || GELITON
    });
    this.gelAte++;
    this.onEvent('gel', { r: ball.r, col: g.col || GELITON,
                          spill: !!g.spill, name: g.name || '' });
    /* geliton soaks into the ball too  Ecovers it with its color */
    var gc = g.col || GELITON;
    var gSoak = 0.35;   /* one blob = 35% of remaining dryness soaked */
    ball.wetTint[0] += (gc[0] - ball.wetTint[0]) * gSoak;
    ball.wetTint[1] += (gc[1] - ball.wetTint[1]) * gSoak;
    ball.wetTint[2] += (gc[2] - ball.wetTint[2]) * gSoak;
    ball.wetAmount  += (1 - ball.wetAmount) * gSoak * 0.5;
    this.bury();
  };

  World.prototype.gelStep = function (dt) {
    var ball = this.ball, i;
    for (i = this.gels.length - 1; i >= 0; i--) {
      var g = this.gels[i];
      var dx = g.x - ball.p[0], dz = g.z - ball.p[2];
      var rr = ball.r + g.r + ball.r * GEL_GRAB;
      if (dx * dx + dz * dz < rr * rr && ball.h < ball.r * 1.6) {
        this.gels.splice(i, 1);
        this.takeGel(g);
        continue;
      }
      /* a blob keeps the size it was poured at; if you have outgrown it
         badly it is not worth drawing any more */
      if (g.r < ball.r * GEL_SIZE * 0.35) { this.gels.splice(i, 1); continue; }
      var cull = this.viewR() * DRAW_PAD * GEL_KEEP;
      if (dx * dx + dz * dz > cull * cull) this.gels.splice(i, 1);
    }
    if (this.time - this.gelTry < GEL_TRY) return;
    this.gelTry = this.time;
    if (this.rng.range(0, 1) < GEL_ODDS) this.placeGel(false);
  };

  /* A blob put down where it is wanted, overlaps and all: liquid runs
     under whatever is standing there. */
  World.prototype.dropGel = function (x, z, r, col, feed, name) {
    var g = { x: x, z: z, r: r, born: this.time,
              wob: this.rng.range(0, M.TAU),
              col: col, feed: feed, spill: true, name: name || '' };
    this.gels.push(g);
    while (this.gels.length > GEL_HARD) this.gels.shift();
    return g;
  };

  /* What comes out of one. Tipped over, it runs onto the floor and waits
     for you; smashed, it does that AND goes over you, because something
     full of liquid coming apart under a ball is not a tidy event. */
  World.prototype.spillFrom = function (o, smashed) {
    var f = W.fillOf(o.tier, o.skin);
    if (!f || o.spilt) return;
    o.spilt = true;
    var ball = this.ball, rng = this.rng;
    var span = Math.max(o.h[0], o.h[2]);
    /* capped against the ball, so a vat does not put down a lake worth
       half the ladder */
    var size = Math.min(span * 0.55, ball.r * 0.9);
    var n = FILL_DROPS + (smashed ? 2 : 0);
    for (var i = 0; i < n; i++) {
      var a = rng.range(0, M.TAU);
      var d = span * rng.range(0.15, 1.45);
      this.dropGel(o.p[0] + Math.cos(a) * d, o.p[2] + Math.sin(a) * d,
                   size * rng.range(0.55, 1.05), f.c, FILL_FEED, f.name);
    }
    if (smashed) this.coat(f.c, FILL_COAT, Math.min(ball.r * 0.30, size));
    /* liquid thrown over you also stains the ball color */
    if (smashed) {
      var fc = f.c, bk = this.ball;
      var fSoak = 0.5;
      bk.wetTint[0] += (fc[0] - bk.wetTint[0]) * fSoak;
      bk.wetTint[1] += (fc[1] - bk.wetTint[1]) * fSoak;
      bk.wetTint[2] += (fc[2] - bk.wetTint[2]) * fSoak;
      bk.wetAmount  += (1 - bk.wetAmount) * fSoak * 0.6;
    }
    this.onEvent('spill', { name: f.name, col: f.c, smashed: !!smashed });
  };

  /* Liquid thrown over the ball. No feed in it: what you are eating is
     the sweet it came out of. */
  World.prototype.coat = function (col, n, size) {
    var ball = this.ball, rng = this.rng;
    for (var i = 0; i < n; i++) {
      var ux = rng.range(-1, 1), uy = rng.range(-0.3, 1), uz = rng.range(-1, 1);
      var ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
      var w = size * rng.range(0.85, 1.5);
      ball.stuck.push({
        dx: ux / ul, dy: uy / ul, dz: uz / ul,
        hx: w, hy: w * 0.14, hz: w,
        qx: 0, qy: 0, qz: 0, qw: 1,
        tier: 0, skin: rng.int(64), pop: 0, order: ball.order++,
        gel: true, col: col
      });
    }
    this.bury();
  };

  /* A handful right where you start, so the first thing anybody does in
     this game is roll over something and get bigger for it. */
  World.prototype.seedGel = function () {
    for (var i = 0; i < GEL_SEED; i++) this.placeGel(true);
  };

  World.prototype.placePower = function () {
    var ball = this.ball, rng = this.rng;
    if (this.powers.length >= POWER_MAX) return false;
    var pr = ball.r * POWER_SIZE;
    var inner = ball.r * 6, outer = this.viewR() * DRAW_PAD * 0.82;
    if (outer < inner * 1.3) return false;
    for (var tries = 0; tries < 24; tries++) {
      var a = rng.range(0, M.TAU);
      var d = inner + (outer - inner) * Math.sqrt(rng.range(0, 1));
      var x = ball.p[0] + Math.cos(a) * d;
      var z = ball.p[2] + Math.sin(a) * d;
      /* not inside a slide, a tube or a pool - you would never reach it */
      var bad = false, j;
      for (j = 0; j < this.zones.length; j++) {
        var q = this.zones[j];
        var qx = q.x - x, qz = q.z - z;
        if (qx * qx + qz * qz < (q.reach + pr) * (q.reach + pr)) { bad = true; break; }
      }
      if (bad) continue;
      /* and not inside something too big to roll through */
      var _n = this.near(x, z, pr + this.gpad, ++this.gstamp);
      for (j = 0; j < _n.length; j++) {
        var o = _n[j];
        if (o.gone || o.dead || this.canAbsorb(o)) continue;
        var ox = o.x0 - x, oz = o.z0 - z;
        if (ox * ox + oz * oz < (o.rad + pr) * (o.rad + pr)) { bad = true; break; }
      }
      if (bad) continue;
      this.powers.push({
        k: rng.int(POWERS.length), x: x, z: z, r: pr,
        born: this.time, spin: rng.range(0, M.TAU)
      });
      return true;
    }
    return false;
  };

  /* Picked one up, or one ran out. Sugar swell is the only one that touches
     anything lasting, so it is the only one that has to put it back. */
  World.prototype.takePower = function (k) {
    var ball = this.ball;
    this.pw[k] = POWERS[k].secs;
    this.gotPower++;
    if (k === PW_SWELL && this.swellVol === 0) {
      /* Inflate the real ball, so it really does roll over more - and bank
         exactly what was added, so that whatever you earn while you are big
         is still yours when it wears off. */
      var add = ball.vol * (SWELL * SWELL * SWELL - 1);
      var dens = ball.mass / ball.vol;
      this.swellVol = add;
      this.swellMass = add * dens;
      ball.vol += add;
      ball.mass += this.swellMass;
      ball.r = Math.pow(ball.vol * 3 / (4 * Math.PI), 1 / 3);
    }
    this.onEvent('power', { kind: k, name: POWERS[k].name, note: POWERS[k].note,
                            does: POWERS[k].does, secs: POWERS[k].secs });
  };

  /* TAKING VOLUME OFF THE BALL, and off the swell with it.

     While Swell is on, the ball is base + swellVol, and when it wears off
     exactly swellVol comes back out - that is what keeps the sweets you
     ate while you were big. The bank was absolute, though, and two things
     take volume off the ball without telling it: shedding, when something
     refuses you, and now the red button. Shed enough while swollen and
     the bank is bigger than the whole ball, so the moment Swell expired
     the subtraction emptied it: measured on seed 109596, a radius of 1.04
     gone to 0.006 in ONE frame, and the rest of that run was a ball too
     small to touch anything - eleven of the twelve dead windows
     tools/dead.js found.

     So the bank is a SHARE of the ball, not a quantity. Lose a tenth of
     yourself and the swollen part loses a tenth too, which leaves base
     where it was and makes "vol - swellVol" impossible to drive negative.
     Eating is untouched: food lands in base and stays yours. */
  World.prototype.takeVol = function (keep) {
    if (keep < 0) keep = 0;
    if (keep > 1) keep = 1;
    if (this.swellVol > 0) {
      this.swellVol *= keep;
      this.swellMass *= keep;
    }
  };

  World.prototype.powerStep = function (dt) {
    var ball = this.ball, i;
    for (i = 0; i < this.pw.length; i++) {
      if (this.pw[i] <= 0) continue;
      this.pw[i] -= dt;
      if (this.pw[i] > 0) continue;
      this.pw[i] = 0;
      if (i === PW_SWELL && this.swellVol > 0) {
        ball.vol -= this.swellVol;
        ball.mass -= this.swellMass;
        if (ball.vol < 1e-6) ball.vol = 1e-6;
        if (ball.mass < 1e-6) ball.mass = 1e-6;
        this.swellVol = 0;
        this.swellMass = 0;
        ball.r = Math.pow(ball.vol * 3 / (4 * Math.PI), 1 / 3);
      }
      this.onEvent('powerEnd', { kind: i, name: POWERS[i].name });
    }
    /* Sugar high reads as a full bar, because that is what it is. */
    if (this.pw[PW_HIGH] > 0) ball.charge = 1;

    /* picked up by rolling over it */
    for (i = this.powers.length - 1; i >= 0; i--) {
      var pu = this.powers[i];
      var dx = pu.x - ball.p[0], dz = pu.z - ball.p[2];
      var rr = ball.r + pu.r;
      /* A little reach, the way every game gives a pickup a little reach:
         without it one placed in plain sight was collected a tenth of the
         time, because clipping a glowing hoop dead centre is not something
         a player should have to do. */
      rr += ball.r * POWER_GRAB;
      if (dx * dx + dz * dz < rr * rr && ball.h < ball.r * 1.6) {
        this.powers.splice(i, 1);
        this.takePower(pu.k);
        continue;
      }
      /* It waits. One placed inside the draw radius and dropped as soon as
         you wandered past was gone before you could turn round - 13 laid
         out across eight runs, one of them ever picked up. */
      var cull = this.viewR() * DRAW_PAD * POWER_KEEP;
      if (dx * dx + dz * dz > cull * cull) this.powers.splice(i, 1);
    }

    if (this.time - this.pwTry < POWER_TRY) return;
    this.pwTry = this.time;
    if (this.rng.range(0, 1) < POWER_ODDS) this.placePower();
  };

  World.prototype.absorbSize = function () { return this.ball.r * ABSORB_SIZE; };

  /* How big a shard may be and still go down. Shards come out a little under
     this because they are cut ragged rather than diced. */
  World.prototype.pieceTarget = function () { return this.ball.r * ABSORB_SIZE * 0.95; };

  /* can this body be swallowed whole? */
  World.prototype.canAbsorb = function (b) {
    var ball = this.ball;
    /* just knocked off you: it blinks and you cannot pick it straight back
       up, or a bad smash would cost nothing at all */
    if (b.cool > 0) return false;
    var size = 2 * Math.max(b.h[0], b.h[1], b.h[2]);
    var bonus = b.fallen ? LOOSE_BONUS : 1;
    if (size > ball.r * ABSORB_SIZE * bonus) return false;
    if (b.mass > ball.mass * ABSORB_MASS * bonus) return false;
    return true;
  };

  /* Which rungs to put in front of someone this size.

     Not "things roughly your size" - things you can DO something with. The
     first version chose by size alone and filled the street with crates and
     safes that a starting ball cannot shift: it bounced off something nine
     hundred times in three minutes and ate thirteen things. The world has to
     be built out of what you can act on, or every input is a dead one.

     So the rungs are found by asking the physics directly: the highest you
     can swallow, and the highest you can knock over at your own top speed. */
  var _tt = {}, _cc = {};
  var _scan = [];   /* reused by the placement query; never reallocated */
  var _marked = [];  /* bodies flagged for eviction by the attempt in hand */
  World.prototype.bands = function () {
    var ball = this.ball, i;
    var lo = 0, eat = -1, tip = -1;
    var probe = new P.Body();
    for (i = 0; i < W.RUNGS; i++) {
      var t = W.tierDef(i), k = W.tierScale(i);
      var size = W.tierSize(i), mass = W.tierMass(i);
      if (size < ball.r * 0.11) lo = i + 1;
      if (size <= ball.r * ABSORB_SIZE && mass <= ball.mass * ABSORB_MASS) eat = i;
      probe.setBox(t.h[0] * k, t.h[1] * k, t.h[2] * k, W.tierDens(i));
      M.set3(probe.p, 0, t.h[1] * k, 0);
      M.qAxisAngle(probe.q, 0, 1, 0, 0);
      P.topple(_tt, probe, 1, 0, this.baseTop(), ball.r * 2, ball.mass);
      if (_tt.ratio >= 1) tip = i;
      /* breaking it counts just as much as tipping it: a pane of candy glass
         you can shatter is something to aim at, and the street has to be
         allowed to put one in front of you */
      var psz = 2 * Math.max(probe.h[0], probe.h[1], probe.h[2]);
      if (psz > 2 * ball.r * BREAK_AT[BREAK_AT.length - 1]) _cc.ratio = 0;
      else P.crunch(_cc, probe, this.baseTop(), ball.mass, this.pieceTarget(),
                    this.toughNow(i));
      if (_cc.ratio >= 1 && i > tip) tip = i;
    }
    if (eat < lo) eat = lo;
    if (tip < eat) tip = eat;

    /* The biggest thing allowed on the ground at all.

       Without it one body could sterilise the world. The ladder has no top
       any more and the landmark picker reaches four rungs past `tip`, each
       1.37 times the last, so it placed a "giant biscuit hut" 1.7km across:
       circumscribed radius 1389m, sitting 1146m away. Every spawn point was
       inside its keep-clear ring, so NOTHING could be placed ever again -
       food and obstacles alike failed 200 times out of 200 against a world
       holding that single object. A thing you cannot see the top of is not
       scenery, it is a wall, so size is capped against the ball. */
    var cap = lo;
    for (i = 0; i < W.RUNGS; i++) if (W.tierSize(i) <= ball.r * MAX_SIZE) cap = i;
    if (cap < eat) cap = eat;
    return { lo: Math.min(lo, eat), eat: eat, tip: tip, cap: cap };
  };

  /* Most of what you meet should be food, so there is always something to
     roll into; a good share should be things that go over with a bang; and a
     few should be far too big, because seeing what you cannot touch yet is
     the only reason to want to be bigger. */
  /* the nearest rung to `i`, within [lo, hi], that cracks rather than
     flops; `i` itself if the band holds no hard candy at all */
  World.prototype.brittleNear = function (i, lo, hi) {
    for (var d = 0; d <= hi - lo; d++) {
      if (i + d <= hi && W.tierTough(i + d) > 0) return i + d;
      if (i - d >= lo && W.tierTough(i - d) > 0) return i - d;
    }
    return i;
  };

  /* THE FIRST THIRTY SECONDS ARE A NURSERY.

     Four in ten of what you meet is food, which is right for a player who
     knows that the other six are a wall they will grow into. It is wrong
     for the first minute of the first game: at 7mm nearly everything is
     too big, so the opening reads as a yard full of furniture with crumbs
     between it - which is what came back from testing, in the same breath
     as a complaint that there were not enough obstacles LATER. Those are
     not two opinions. They are one bad curve, described from both ends.

     So food opens at nearly eight in ten and settles to four over thirty
     seconds. The landmark share does not move - seeing a thing you cannot
     touch yet is the only reason to want to be bigger, and that is as true
     in the first minute as in the tenth. What gives way is the middle
     band: the things that are furniture to a beginner. */
  var NURSERY = 30;          /* seconds of it */
  var FOOD_EARLY = 0.78;     /* ...and the share that is food at the start */
  var FOOD_SHARE = 0.40;     /* settling to this */
  var BIG_PART = 0.18;       /* the landmarks, which never move */

  World.prototype.foodShare = function () {
    var p = this.time / NURSERY;
    if (p > 1) p = 1;
    return FOOD_EARLY + (FOOD_SHARE - FOOD_EARLY) * p;
  };

  World.prototype.pickTier = function (band) {
    var rng = this.rng, u = rng.next(), top = W.RUNGS - 1;
    var food = this.foodShare();
    var mid = 1 - BIG_PART;
    if (mid < food) mid = food;
    if (u < food || band.eat <= band.lo) {
      return band.lo + rng.int(band.eat - band.lo + 1);
    }
    /* Clamped, because once you can swallow the top rung there is no rung
       above it to reach for and this ran off the end of the ladder: a
       straight crash in `place`, about five minutes in, for anybody who got
       that big. Three minutes of audit never grew far enough to find it. */
    if (u < mid && band.eat < top) {
      return Math.min(top, band.eat + 1 + rng.int(Math.max(1, band.tip - band.eat)));
    }
    return Math.min(top, band.tip + 1 + rng.int(3));
  };

  /* ---------- where things already are ----------

     Placement asks one question over and over: is anything already close to
     this spot? Asked by walking every body, that is O(n) per attempt, and
     once the generated disc grew to 2000 bodies and the budget to 130
     attempts it came to a quarter of a million distance checks a frame -
     0.9ms median, 2.9ms at p99, and frames going over 8ms.

     So the bodies go in a flat uniform grid first. Each is written into
     every cell its keep-clear circle covers, inflated by half the widest
     separation the rules can ask for, which means any two bodies that could
     possibly conflict always share at least one cell. The few whose circles
     are too big to span sensibly - landmarks - sit in a short list that is
     always checked. The grid is rebuilt once per frame, which is O(n) and
     cheap, and the per-attempt cost stops depending on n. */
  World.prototype.rebuildGrid = function () {
    var ball = this.ball, i;
    var cell = ball.r * 1.6;
    if (!(cell > 1e-9)) cell = 1e-9;
    this.gcell = cell;
    /* Bodies go in at their OWN size and only the QUERY is widened, by the
       widest separation any rule can ask for. Inflating both sides instead
       pushed every ordinary obstacle over the span limit and into the
       always-checked list, so each attempt walked hundreds of them: the
       grid came out slower than the linear scan it replaced. */
    this.gpad = ball.r * 2.25;

    /* THE GRID HAS TO COVER WHAT THE CULL KEEPS, and the cull now keeps
       things out to FAR_PAD. Sized to CULL_PAD while bodies lived to seven
       view-radii, every one of the far ones fell off the edge of the grid
       and into `ghuge` - the always-checked list, walked in full by every
       query. Measured: 125 bodies in it, and replenish plus collision went
       from 2.8ms a step to 4.3ms. Which is the failure the note on gput
       already describes, arrived at from the other direction: the grid was
       slower than the linear scan it replaced, for the half of the world
       it had stopped indexing. */
    var half = this.viewR() * FAR_PAD + cell * 8;
    var n = Math.ceil(2 * half / cell) + 2;
    if (n < 4) n = 4;
    if (n > 192) { n = 192; half = n * cell / 2; }
    this.gw = n;
    this.gx0 = ball.p[0] - half;
    this.gz0 = ball.p[2] - half;

    var cells = this.gcells;
    if (!cells || cells.length < n * n) {
      cells = this.gcells = new Array(n * n);
      for (i = 0; i < n * n; i++) cells[i] = [];
    }
    for (i = 0; i < n * n; i++) cells[i].length = 0;
    var huge = this.ghuge;
    huge.length = 0;

    for (i = 0; i < this.bodies.length; i++) this.gput(this.bodies[i]);
  };

  World.prototype.gput = function (o) {
    var cell = this.gcell, n = this.gw;
    var R = o.rad;
    var i0 = Math.floor((o.x0 - R - this.gx0) / cell);
    var i1 = Math.floor((o.x0 + R - this.gx0) / cell);
    var j0 = Math.floor((o.z0 - R - this.gz0) / cell);
    var j1 = Math.floor((o.z0 + R - this.gz0) / cell);
    /* too big to span, or off the edge of the grid: always checked */
    if (i1 - i0 > 12 || j1 - j0 > 12 || i0 < 0 || j0 < 0 || i1 >= n || j1 >= n) {
      this.ghuge.push(o);
      return;
    }
    var cells = this.gcells;
    for (var a = i0; a <= i1; a++) {
      var base = a * n;
      for (var b = j0; b <= j1; b++) cells[base + b].push(o);
    }
  };

  /* Every body whose own circle could reach within R of (x, z), and no
     others: the cells the query circle covers, plus the always-checked list
     of the ones too big to bucket. A body written into several cells is
     returned once, which is what the stamp is for. The returned array is
     reused, so use it before calling this again. */
  World.prototype.near = function (x, z, R, stamp) {
    var cell = this.gcell, n = this.gw;
    var i0 = Math.floor((x - R - this.gx0) / cell);
    var i1 = Math.floor((x + R - this.gx0) / cell);
    var j0 = Math.floor((z - R - this.gz0) / cell);
    var j1 = Math.floor((z + R - this.gz0) / cell);
    if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0;
    if (i1 >= n) i1 = n - 1; if (j1 >= n) j1 = n - 1;

    var out = _scan, o, a, b, bucket, k;
    out.length = 0;
    var cells = this.gcells;
    if (cells) {
      for (a = i0; a <= i1; a++) {
        for (b = j0; b <= j1; b++) {
          bucket = cells[a * n + b];
          for (k = 0; k < bucket.length; k++) {
            o = bucket[k];
            if (o.gmark === stamp) continue;
            o.gmark = stamp;
            out.push(o);
          }
        }
      }
    }
    for (k = 0; k < this.ghuge.length; k++) {
      o = this.ghuge[k];
      if (o.gmark === stamp) continue;
      o.gmark = stamp;
      out.push(o);
    }
    return out;
  };

  World.prototype.take = function () {
    var b = this.pool.length ? this.pool.pop() : new P.Body();
    b.dead = false;
    b.gone = false;
    /* Both of these are set on crumbs and neither was ever cleared, so a
       recycled crumb came back as a sweet that still fell at double weight
       and that the generator still skipped as "a piece somebody is dealing
       with" - see the `o.piece` guards in replenish and in the zone sweep. */
    b.piece = false;
    b.gmul = 1;
    b.spilt = false;
    return b;
  };

  World.prototype.place = function (tier, anywhere, reach, band, minD,
                                    aMid, aSpan) {
    var ball = this.ball, rng = this.rng;
    var view = this.viewR();

    /* How big the thing is has to be known BEFORE where it goes, because
       its size is half of what decides where it is allowed to go. Written
       the other way round these two guards read hx and rad while both were
       still undefined, so `NaN > x` and `undefined > x` were both false and
       neither guard did anything at all: measured, 4000 out of 4000 attempts
       put a landmark closer than its own clearance. */
    var t = W.tierDef(tier);
    var s = rng.range(0.86, 1.18) * W.tierScale(tier);
    var hx = t.h[0] * s, hy = t.h[1] * s, hz = t.h[2] * s;
    var rad = Math.sqrt(hx * hx + hz * hz);

    /* backstop, so no caller can put a wall on the map */
    if (2 * Math.max(hx, hy, hz) > ball.r * MAX_SIZE) return false;

    var inner = anywhere ? ball.r * 3 : view * SPAWN_IN;
    /* A landmark has to stand far enough off to be SEEN. The spawn ring is
       measured in BALL radii, which says nothing about how big the thing
       being placed is, so a 40m candy cane tower was dropped 14m from a
       1.6m ball and simply filled the screen - a brown wall and a red
       diagonal where the horizon should be. Anything bigger than the ball
       is pushed out by its own size instead. */
    if (rad > ball.r) inner = Math.max(inner, rad * 2.2);
    /* the far scatter asks for a floor on the distance, so its landmarks
       cannot quietly fill the near field instead */
    if (minD > inner) inner = minD;
    var far = reach > inner * 1.3 ? reach : inner * 1.3;
    if (inner >= far) return false;

    /* An arc, when the caller knows which way the ground is about to be
       needed. Thrown all the way round, half of every attempt lands
       behind you, on ground you have already crossed. */
    var a = aSpan ? aMid + rng.range(-aSpan, aSpan) : rng.range(0, M.TAU);
    var d = rng.range(inner, far);
    var x = ball.p[0] + Math.cos(a) * d;
    var z = ball.p[2] + Math.sin(a) * d;
    /* and it may not land on a slide or in the wall of a tube - though
       the floor of a tube's bore is floor like any other, and gets sweets */
    if (this.inSolidZone(x, z, rad, band ? tier <= band.eat : false)) return false;
    /* AND NOT IN A LAKE. Asked before the grid query, because it is one
       subtraction against at most a handful of lakes and the query is the
       expensive part of an attempt. */
    if (this.lakes.length && this.inLake(x, z, rad) >= 0) return false;

    /* No ring of things you cannot move may ever close around you - but the
       rule only has to hold between things that really are IMMOVABLE. A
       crate you can tip over with one shove is not a wall; you go through
       it. Spacing everything you merely cannot SWALLOW a full ball-width
       apart was right when the shop was nine parts food, and wrong the
       moment a third of it became obstacles: placement started failing all
       over and the population fell by half, which is most of why the game
       went quiet. */
    var wide = ball.r * 2.2, room = ball.r * 1.25, tight = ball.r * 0.3;
    var mineFood = tier <= band.eat;
    var mineBlocks = band ? tier > band.tip : false;
    var i, o, evicting = 0;
    var stamp = ++this.gstamp;
    /* What eviction may NOT touch is anything on screen.

       Measured over five minutes: 2438 bodies were deleted while inside the
       draw radius - eight a second, in plain sight, which is exactly the
       "a chocolate gets replaced by a donut and it is very visible" that
       was reported. The arithmetic says it had to: things are placed from
       2.35 view radii out, the query circle around a placement reaches
       about 0.42 of a view radius back toward the ball, and the draw radius
       is 2.30 - so the overlap from 1.93 to 2.30 was all visible ground.
       Outside that circle nobody can tell, so eviction stays out there. */
    _marked.length = 0;

    /* Sweets GIVE WAY to anything bigger, and that is the whole reason the
       shop has obstacles in it at all.

       Measured: the generator asked for an obstacle 52% of the time and got
       one onto the ground 0.31% of the time - 75 times worse than a sugar
       puff. Not a weighting bug; geometry. Sweets lie about 0.9 to the
       square ball-radius, so the clear disc a gingerbread house needs has
       about fifty of them expected inside it, and P(none) is e^-50. No
       probability anywhere could have fixed that, which is why every attempt
       to retune the weights came back 90% absorbs.

       So a thing too big to swallow does not ask the sweets for permission:
       it lands, and the sweets inside its footprint go back in the pool to
       be strewn somewhere else. Nothing is lost - `want` puts them straight
       back - and it reads right, since a house full of sugar puffs was never
       a thing the shop should have built. */
    /* every body whose keep-clear circle could reach this spot, and no
       others: the cells the query circle covers, plus the always-checked
       list. A body written into several cells is tested once, which is what
       the stamp is for. */
    var _near = this.near(x, z, rad + this.gpad, stamp);
    var _k;

    for (i = 0; i < _near.length; i++) {
      o = _near[i];
      if (o.gone || o.dead) continue;
      var dx = o.x0 - x, dz = o.z0 - z;
      var oBlocks = band ? (o.tier > band.tip && !o.fallen && !o.live) : !this.canAbsorb(o);
      var oFood = band ? (o.tier <= band.eat) : this.canAbsorb(o);
      /* Small things stand aside for big ones, whatever either of them is.
         Keyed on the class instead, the chocolate block and the candy cane
         tower - the two biggest, most worth-looking-at things in the shop -
         placed 0.00% of the time and were never once seen, vetoed by
         scattered candy trees a fiftieth of their size. Size is what the
         test is really about, so size is what it should ask about. */
      /* Two rules, and BOTH are needed.

         Sweets must be allowed to lie thickly against each other, or there
         is nothing to roll up: keyed on size alone, food stopped packing
         tightly against food, the ground went sparse, and the ball ended a
         five-minute run SMALLER than it started - 3cm, having begun at 35,
         with 92% of everything it met refusing to move.

         And a thing may stand where something much smaller already is,
         which is what finally lets the big slabs onto the ground. */
      var small = o.rad < rad * SMALL;
      var sep = (small || mineFood || oFood) ? tight
              : ((mineBlocks && oBlocks) ? wide : room);
      var need = rad + o.rad + sep;
      if (dx * dx + dz * dz >= need * need) continue;

      /* Nothing evicts what the player is already dealing with: a shard
         they knocked loose is theirs to pick back up, and a body in motion
         is in the middle of something. */
      if (!small || o.live || o.fallen || o.piece || !o.asleep ||
          evicting >= EVICT_MAX) { this.unmark(); return false; }
      var oh = o.h[0] > o.h[1] ? (o.h[0] > o.h[2] ? o.h[0] : o.h[2])
                               : (o.h[1] > o.h[2] ? o.h[1] : o.h[2]);
      if (this.onScreen(o.p[0], o.p[2], oh)) { this.unmark(); return false; }
      o.gone = true;
      _marked.push(o);
      evicting++;
    }

    if (evicting) this.sweepGone();

    var b = this.take();
    b.setBox(hx, hy, hz, W.tierDens(tier));
    b.fill = FILL[t.s || 0];
    M.set3(b.p, x, hy, z);
    M.set3(b.lastP, x, hy, z);
    M.set3(b.v, 0, 0, 0);
    M.set3(b.w, 0, 0, 0);
    M.qAxisAngle(b.q, 0, 1, 0, rng.range(0, M.TAU));
    b.lastQ[0] = b.q[0]; b.lastQ[1] = b.q[1]; b.lastQ[2] = b.q[2]; b.lastQ[3] = b.q[3];
    b.tier = tier;
    b.skin = rng.int(64);
    b.live = false;
    b.asleep = true;
    b.still = 0;
    b.fallen = false;
    b.bump = 0;
    b.rad = rad;
    b.x0 = x; b.z0 = z;
    this.lastRad = rad;
    b.gmark = 0;
    this.bodies.push(b);
    if (this.gcells) this.gput(b);
    return true;
  };

  /* WOULD THE RENDERER DRAW IT WHERE IT STANDS?

     Eviction - a new body pushing a smaller one off the ground to make
     room - is invisible out in the distance and intolerable on screen,
     and the only honest way to tell the two apart is to ask the same
     question render.js asks. It draws everything inside the full-density
     disc, and past that anything still subtending FAR_ANG, out to the far
     edge. Guarding on the disc alone left the whole far field evictable,
     which is "a donut changed into a much larger item". */
  World.prototype.onScreen = function (x, z, big) {
    var ball = this.ball, view = this.viewR();
    var dx = x - ball.p[0], dz = z - ball.p[2];
    var d2 = dx * dx + dz * dz;
    var seen = view * DRAW_PAD;
    if (d2 < seen * seen) return true;
    var to = 2 * big / FAR_ANG, fR = view * FAR_PAD;
    if (to > fR) to = fR;
    return d2 < to * to;
  };

  World.prototype.replenish = function (initial) {
    var ball = this.ball;
    var view = this.viewR();
    var reach = view * SPAWN_PAD;
    var cull = view * CULL_PAD;
    var farR = view * FAR_PAD;
    var i, o, keep = 0;

    for (i = 0; i < this.bodies.length; i++) {
      o = this.bodies[i];
      var dx = o.p[0] - ball.p[0], dz = o.p[2] - ball.p[2];
      /* and it has to SURVIVE out there: culled on the ball's view radius
         alone, anything placed far enough away to look right was thrown
         away on the very next frame */
      /* THE LEASE IS HOW FAR AWAY YOU COULD STILL SEE IT. Culled on the
         near radius, anything the far pass placed was thrown away on the
         next frame. Leased by size alone - "big things live longer" - an
         ordinary sweet beside a small ball qualified as scenery and the
         list filled with distant junk. Leased to the far edge regardless,
         the world carried a thousand extra bodies, most of them too small
         to draw at that range: they cost a collision slot each and bought
         nothing you could see.

         So a body is kept while the renderer would still draw it. That is
         not a judgement call - render.js throws away anything subtending
         less than FAR_ANG, so size / distance > FAR_ANG is exactly the
         line, and a body whose own size puts that line nearer than the
         ordinary cull just gets the ordinary cull.

         A body that drifts in from the distance is a body the near fill
         then does not have to place, which is the horizon coming to you
         and the whole point of it. */
      var keepR = cull + o.rad * 2.5;
      /* THE SAME SIZE THE RENDERER ASKS ABOUT: its largest half extent,
         not its footprint radius. A candy cane tower is 9 x 20 x 9, so
         its footprint radius is 12.7 while the renderer draws it for as
         long as 20 subtends FAR_ANG. The lease said 25.5/FAR_ANG against
         the renderer's 40/FAR_ANG, so every tall thing in the shop was
         deleted while still on screen: "items all disappear". */
      var ob = o.h[0] > o.h[1] ? (o.h[0] > o.h[2] ? o.h[0] : o.h[2])
                               : (o.h[1] > o.h[2] ? o.h[1] : o.h[2]);
      var seeTo = 2 * ob / FAR_ANG;
      if (seeTo > keepR) keepR = seeTo < farR ? seeTo : farR;
      if (dx * dx + dz * dz > keepR * keepR) {
        this.culled++;
        if (this.pool.length < 256) this.pool.push(o);
        continue;
      }
      this.bodies[keep++] = o;
    }
    this.bodies.length = keep;

    this.rebuildGrid();
    this.lakeFill(reach, cull, initial);
    this.zoneFill(reach, cull, initial);

    /* ...of the ground there is. See lakeCover. */
    var wet = this.lakes.length ? this.lakeCover(reach) : 0;
    var dry = Math.PI * reach * reach - wet;
    if (dry < 0) dry = 0;
    var want = Math.round(DENSITY * dry / (ball.r * ball.r));
    this.want = want;
    var band = this.bands();

    /* Obstacles get the FIRST pass, and a reserved share of the ground.
       Leaving the mix to `pickTier`'s dice did not work and could not have:
       a 51% share of the attempts came back as 2% of the ground, because
       whether an obstacle fits depends on what is already lying there, and
       sweets are placed so much more easily that they always got there
       first. A share of the population is a quota, so it is met if the
       geometry allows it at all, instead of being a wish. */
    /* Obstacles are quota'd by HEAD COUNT, and the landmarks you cannot
       touch yet by an absolute count - two measures, because they answer
       two different questions.

       How often you meet something that resists is a question about
       cross-sections, and a body's cross-section grows only as its radius,
       so counting bodies tracks the encounter rate closely. Quota'd by
       FOOTPRINT AREA instead, 10% of the floor came out as 87% of what the
       ball ran into, the pace fell to 1.5 a second and whole windows went
       silent: by area a chocolate block counts for forty sweets, and for
       being bumped into it is worth about six.

       The landmarks are not about encounter rate at all. They are the
       reason to want to be bigger, so what matters is that a few are always
       in sight - a plain count, and not a share of anything. */
    /* ONE PASS, AND THE QUOTAS ARE NEAR-FIELD ONLY. Counting obstacles
       over every body in the list let the far scatter fill the near
       field's quota for it: the far mix leans large, so its bodies count
       as obstacles, and the near street would be quota'd as full while
       standing empty. Same for `want` itself. */
    /* AND THE FAR COUNT IS OF THE FAR GROUND, not of everything that is
       not near. The distance pass was counting every body past `reach` -
       which includes the whole ring from the spawn edge out to the cull
       edge, where the NEAR pass has just been putting things. Measured,
       that ring alone held about 840 bodies against a far quota of 621,
       so the quota read as met on every frame and the far pass never ran
       once: the ground from the cull edge out to the draw edge was left
       to whatever drifted into it.

       It shows exactly where you would expect. Counting what the renderer
       would actually draw, per square ball-radius: 0.45 in close, 0.36 at
       the spawn edge, then 0.12 and 0.055 beyond the cull - a quarter and
       an eighth of the ground you are standing on, which is "a big span
       of empty", and since what the far pass does place leans large, the
       only things left out there to see are the big ones.

       So the far pass owns the ground past the cull, counts only that,
       and places only into it. */
    var nObst = 0, nBig = 0, nNear = 0, nFar = 0, nRing = 0, i;
    var r2 = reach * reach, c2 = cull * cull;
    /* which way the ground is about to come from */
    var inner = view * SPAWN_IN, i2 = inner * inner;
    var vx = ball.v[0], vz = ball.v[2];
    var sp = Math.sqrt(vx * vx + vz * vz);
    var moving = sp > ball.r * RING_MOVING;
    var aMid = moving ? Math.atan2(vz, vx) : 0;
    var aSpan = moving ? RING_ARC : 0;
    var arcCos = Math.cos(RING_ARC);
    for (i = 0; i < this.bodies.length; i++) {
      o = this.bodies[i];
      var ox = o.p[0] - ball.p[0], oz = o.p[2] - ball.p[2];
      var od2 = ox * ox + oz * oz;
      if (od2 > c2) nFar++;
      if (od2 > r2) continue;
      /* the ring the fill can actually reach, in the arc it will aim at */
      if (od2 >= i2 && (!moving ||
          (ox * vx + oz * vz) > arcCos * Math.sqrt(od2) * sp)) nRing++;
      nNear++;
      var tr = o.tier;
      if (tr <= band.eat) continue;
      if (tr <= band.tip) nObst++; else nBig++;
    }

    /* Has anything changed since the ground last came back full? Asked
       HERE, after the count, because that is the first point at which
       nNear exists: asked above it, `nNear > this.fillN - FILL_DROP` read
       an undefined, which is false against any number, so the hold never
       once engaged and the measurement said 240 attempts a frame exactly
       as before. */
    var packed = false;
    if (!initial && this.fillFull) {
      var mx = ball.p[0] - this.fillX, mz = ball.p[2] - this.fillZ;
      var need = view * FILL_HOLD;
      packed = mx * mx + mz * mz < need * need && nNear > this.fillN - FILL_DROP;
    }
    var budget = initial ? FIRST_FILL : (packed ? FILL_IDLE : TRY_PER_FRAME);
    var guard = 0;

    var oWant = Math.round(want * OBST_SHARE);
    /* half the budget at most, so a frame where nothing will fit still
       strews sweets and the street never goes quiet while it tries */
    var half = Math.max(2, budget >> 1);
    while (nObst < oWant && guard < half &&
           band.tip > band.eat && band.cap > band.eat) {
      guard++;
      /* Weighted toward the rungs just above what you can swallow, but
         SPREAD. Drawn flat across the whole band the quota filled with the
         biggest slabs in it and 49% of everything the ball met refused to
         move; drawn as u-squared, four out of five landed on the one rung
         immediately above what you could already eat, which is a thing you
         outgrow in seconds - so the shop had next to nothing standing
         between one and three times your own diameter, which is precisely
         the band the four gears exist for. u^1.4 is the middle of those
         two, and the measurement that set it is in tools/mid.js. */
      var hi = band.tip < band.cap ? band.tip : band.cap;
      var span = hi - band.eat;
      var u = this.rng.next();
      var rung = band.eat + 1 + Math.floor(Math.pow(u, OBST_BIAS) * span);
      /* and a hard one more often than not, so a charge ends in pieces */
      if (this.rng.next() < BRITTLE_SHARE) {
        rung = this.brittleNear(rung, band.eat + 1, hi);
      }
      if (this.place(rung, initial, reach, band)) { this.spawned++; nObst++; }
    }
    while (nBig < BIG_COUNT && guard < half + (half >> 1) &&
           band.cap > band.tip) {
      guard++;
      /* reaching a few rungs further up, so the things on the skyline are
         genuinely out of reach and not merely the next size up - but never
         past what the ball can actually have standing near it */
      var big = band.tip + 1 + this.rng.int(4);
      if (big > band.cap) big = band.cap;
      if (this.place(big, initial, reach, band)) { this.spawned++; nBig++; }
    }
    /* `want` is a target, not a promise: the ground can simply be full.
       Measured at the opening size, 20k attempts put down 431 sweets and
       1.5 million put down 634 - the disc was packed, and every further
       attempt was landing on top of something. Giving up after a run of
       failures costs nothing and stops the loop burning its whole budget
       every frame for the rest of the game. (This is also why there is no
       loading screen: more time does not buy a fuller map.) */
    /* The ring ahead FIRST, because it is the only ground that will be
       on screen in a second's time. Its own budget, so it cannot be eaten
       by a near field that is already full. */
    /* the same share taken off the ring, which is a band of the same
       disc and wants no second piece of geometry to say so */
    var dryF = Math.PI * reach * reach > 0
      ? dry / (Math.PI * reach * reach) : 1;
    var ringWant = Math.round(DENSITY * Math.PI * (r2 - i2) / (ball.r * ball.r) *
                              (moving ? RING_ARC / Math.PI : 1) * dryF);
    var rtries = initial ? 0 : RING_TRIES, rmiss = 0;
    while (nRing < ringWant && rtries-- > 0 && rmiss < FILL_GIVE_UP) {
      if (this.place(band.lo + this.rng.int(band.eat - band.lo + 1),
                     false, reach, band, 0, aMid, aSpan)) {
        this.spawned++; nRing++; nNear++; rmiss = 0;
      } else rmiss++;
    }

    var miss = 0, hit = 0;
    while (nNear < want && guard++ < budget && miss < FILL_GIVE_UP) {
      if (this.place(band.lo + this.rng.int(band.eat - band.lo + 1),
                     initial, reach, band)) {
        this.spawned++; nNear++; hit++; miss = 0;
      } else miss++;
    }
    /* Full means: given a real budget, it found almost nowhere to put
       anything. NOT "ninety misses in a row" - that was the first test
       here and it never once fired, because a disc that takes three
       sweets in two hundred and forty attempts still breaks the run of
       misses every eighty or so. What says the ground is full is the
       whole frame's yield, not the longest gap in it.

       Either way out of the loop counts, and testing only one of them was
       the second thing wrong here: a frame that gives up on the run of
       misses leaves `guard` short of the budget, so "spent it all and got
       nothing" and "gave up early" were written as if they excluded each
       other, and between them they covered no frame at all.

       A frame that spent only the trickle has shown nothing either way,
       so it leaves the note where it was. */
    if (!packed) {
      this.fillFull = hit <= FILL_THIN &&
                      (guard >= budget || miss >= FILL_GIVE_UP);
      this.fillX = ball.p[0];
      this.fillZ = ball.p[2];
      this.fillN = nNear;
    }

    /* ---- and the distance, which is the same generator reaching further --

       Its own density over its own annulus, and its own miss counter: the
       ground out there can be as full as the ground in here, and when it
       is, giving up costs nothing. */
    /* ...of the ground there is, out here too: see lakeCover */
    var fwet = this.lakes.length
      ? this.lakeCover(farR) - this.lakeCover(cull) : 0;
    var fdry = Math.PI * (farR * farR - cull * cull) - fwet;
    if (fdry < 0) fdry = 0;
    var farWant = Math.round(DENSITY * FAR_DENS * fdry / (ball.r * ball.r));
    var ftries = initial ? FAR_TRIES * 40 : FAR_TRIES;
    var fmiss = 0;
    var ftop = band.tip < band.cap ? band.tip : band.cap;
    var flo = band.eat > band.lo ? band.eat : band.lo;
    while (nFar < farWant && ftries-- > 0 && fmiss < FILL_GIVE_UP) {
      /* from what you can swallow up to what you can shift - the same
         ladder the street uses, entered one rung higher on average so
         that what lands out there is big enough to resolve */
      var frung = flo + Math.floor(Math.pow(this.rng.next(), 0.6) *
                                   (ftop - flo + 1));
      if (frung > ftop) frung = ftop;
      if (this.place(frung, initial, farR, band, cull)) {
        this.spawned++; nFar++; fmiss = 0;
      } else fmiss++;
    }
  };

  /* ---------- the ground: waste, syrup, slides and tubes ---------- */

  /* A zone's own frame: lx along the way it faces, lz across. */
  var _zx = 0, _zz = 0;
  function zlocal(q, x, z) {
    var dx = x - q.x, dz = z - q.z;
    _zx = dx * q.ca + dz * q.sa;
    _zz = -dx * q.sa + dz * q.ca;
  }

  function zoneVol(q) {
    if (q.k === ZONE_RAMP) return 2 * q.len * q.wid * q.hi;
    if (q.k === ZONE_TUBE) {
      return Math.PI * (q.r * q.r - q.bore * q.bore) * 2 * q.len;
    }
    /* the slab you can actually see: its own rim, its own depth */
    return Math.PI * q.pool * q.pool * q.r * SPILL_T;
  }
  var ZDENS = [1200, 1350, 430, 430];

  /* Its longest way across - the same measure the break ceiling is held
     against for a sweet, which is 2 * its largest half extent. */
  function zoneSize(q) {
    if (q.k === ZONE_RAMP || q.k === ZONE_TUBE) return 2 * q.len;
    return 2 * q.pool;
  }

  /* Is this spot inside a slide or a tube? Used to keep the generator from
     dropping sweets inside a solid object - which the liquids do not mind,
     since a sugar puff sitting in a puddle of waste is exactly right. */
  /* What each of them is to look at.

     THE TWO WET ONES ARE NOT SWEETS. They were, and that was the whole
     complaint: a sour-apple green blob the size of a macaron, domed, with
     nine arms, parked on a floor covered in sweets, is a sweet. A hazard
     has to look like something that has gone wrong. So the greens are
     stagnant rather than sour, the poured one is treacle and tar rather
     than jam, and both are now films on the floor with an outline cut per
     instance - see material 10 in render.js. Five looks each.

     The fifth number is the pattern's spare: for the slide and the straw
     it says which sweet they are made of, and for the two wet ones it is
     unused, because the renderer spends their tint on the outline roll. */
  /* GROUND YOU CANNOT SEE IS GROUND THAT IS NOT THERE, and the floor it
     lies on is icing (1.00,0.95,0.97) and mint (0.87,0.96,1.00): luminance
     0.95, about as pale as a screen goes. Four of these were painted
     against no such floor and vanished into it - measured as contrast
     ratios by tools/legible.js, a wafer plank at 1.54 and, worst of all, a
     white straw at 1.02, which is the floor's own brightness to two
     decimals.

     That is the whole of "the ball is floating, that is because the ramp
     is actually underneath it". The slide was drawn, in the right place,
     the right size - and in a colour you cannot pick out from the ground,
     so what you saw was a ball climbing nothing. It is also "a big span of
     empty near a very large item": a slide or a straw keeps sweets from
     spawning in its footprint, so an invisible one leaves a bare patch
     with no visible reason for it.

     Every one of them now clears 3:1 against both floor tiles, which is
     the usual floor for a graphic that has to be made out, and the tool
     fails the build if a new one does not. */
  var ZV = [
    /* a spill: something chemical, and none of it appetising */
    [[0.38, 0.60, 0.10, 10, 1.00],   /* acid olive       */
     [0.18, 0.56, 0.38, 10, 1.00],   /* pond green       */
     [0.52, 0.55, 0.08, 10, 1.00],   /* sickly yellow    */
     [0.20, 0.44, 0.58, 10, 1.00],   /* oily blue        */
     [0.46, 0.32, 0.64, 10, 1.00]],  /* bruise purple    */
    /* a pool: poured, thick, and long past fresh */
    [[0.42, 0.21, 0.05, 11, 1.00],   /* burnt treacle    */
     [0.52, 0.10, 0.18, 11, 1.00],   /* old cherry syrup */
     [0.22, 0.16, 0.26, 11, 1.00],   /* liquorice tar    */
     [0.62, 0.37, 0.07, 11, 1.00],   /* molasses         */
     [0.30, 0.32, 0.09, 11, 1.00]],  /* something older  */
    /* a slide: a rainbow fruit strip, a liquorice ribbon, a wafer plank */
    [[0.88, 0.20, 0.30, 12, 1.00],
     /* LIQUORICE, NOT A HOLE. At 0.17/0.13/0.19 this was luminance 0.14 on
        a floor of luminance 0.8, and a flat dark rectangle lying on pastel
        ground does not read as a sweet lying there - it reads as a gap in
        the world where the floor failed to draw. It is the dark panel in
        the middle distance of the screenshot. Lifted until it reads as a
        material: still far and away the darkest thing on the ground, but
        plainly something, and the ribbing across it is legible further
        off. */
     [0.30, 0.23, 0.32, 12, 0.60],
     [0.68, 0.46, 0.18, 12, 0.24]],
    /* a straw: red liquorice, a candy cane, blue raspberry */
    [[0.86, 0.13, 0.21, 13, 1.00],
     [0.26, 0.58, 0.44, 13, 0.62],
     [0.22, 0.50, 0.95, 13, 0.30]]
  ];
  /* render.js draws the film this deep, so there is one number for it */
  W.spillT = function () { return SPILL_T; };
  W.zoneSkin = function (q) {
    var l = ZV[q.k < ZV.length ? q.k : ZONE_TUBE];
    return l[(q.skin || 0) % l.length];
  };

  /* Small enough to swallow whole - the same question ABSORB_MASS asks of
     a sweet, asked of a volume. The renderer asks it too, so a feature you
     have outgrown is drawn with its shine on. */
  World.prototype.canEatZone = function (q) {
    return q.r <= this.ball.r * ZONE_SIZE &&
           zoneVol(q) <= this.ball.vol * ZONE_BITE;
  };

  /* ---------- barging one out of the way ----------

     Rolling over a slide you have outgrown swallows it quietly, on the
     test above. This is the other half, and it was missing: driving into
     the TALL end of a slide, or the flank of a tube, when you are big
     enough to take it with you. A wall you could obviously flatten that
     stops you dead is the thing that reads as broken.

     The ceiling is the gear's own break size, exactly as it is for a
     sweet, so a slide you can only skirt at a dawdle goes straight through
     at a charge - and the weight test stays, because a tube can be short
     and very heavy. Twice what you could swallow whole, because this is a
     charge and not a polite mouthful. */
  var ZONE_BARGE = 2.0;
  World.prototype.canBargeZone = function (q) {
    if (q.k < ZONE_RAMP) return true;
    if (zoneSize(q) > this.breakSize()) return false;
    /* How much weight you may shift goes as the SQUARE of the speed you are
       carrying, which is what both gates for a sweet do and for the same
       reason: it is energy you are spending. On the flat mass test a tube
       nine tenths of your own radius would not go at any gear at all - the
       size ceiling said yes and the weight said no in every gear, which
       makes three of the four gears do nothing here. */
    var g = GEARS[this.gear()] * this.boostMul();
    return zoneVol(q) * ZDENS[q.k] <=
           this.ball.mass * ABSORB_MASS * ZONE_BARGE * g * g;
  };
  World.prototype.bargeZone = function (q) {
    if (q.gone || !this.canBargeZone(q)) return false;
    this.eatZone(q, true);
    return true;
  };

  /* Is this spot in a lake? Used by every generator there is: a lake with
     a sweet standing in it is not a lake. `pad` lets a caller ask about a
     body of some size rather than a point. */
  World.prototype.inLake = function (x, z, pad) {
    for (var i = 0; i < this.lakes.length; i++) {
      var L = this.lakes[i];
      var dx = L.x - x, dz = L.z - z;
      var rr = L.r + (pad || 0);
      if (dx * dx + dz * dz < rr * rr) return i;
    }
    return -1;
  };

  World.prototype.placeLake = function (reach, cull, initial) {
    var ball = this.ball, rng = this.rng, i;
    var r = ball.r * rng.range(LAKE_LO, LAKE_HI);
    /* Measured from its EDGE, not its middle, because a lake is as wide
       as the view: its near shore comes up at the draw horizon, the same
       place a sweet first appears, so you never see one arrive under you.
       `cull` is the far side of that, and a lake placed past it would be
       thrown away on the frame it was made. */
    /* PAST THE EDGE OF THE WORLD, and that is the whole of why clearing
       the ground inside a lake is safe.

       The cull keeps no body further out than FAR_PAD view radii - that is
       the lease, and `seeTo` is capped at it - so beyond that line there is
       nothing: nothing to clear, nothing to see go. A lake put down there
       is empty the moment it exists and STAYS empty, because `place`
       refuses it as the far pass catches up with it.

       Placed in the spawn ring instead, as it was, a lake cleared 42
       sweets each and the biggest of them was five degrees across - at
       the horizon, but a thing you could have been looking at. The one
       complaint this must not cause is things vanishing. */
    var view = this.viewR();
    var inner = (initial ? ball.r * 5 : view * FAR_PAD) + r;
    var far = inner + view * LAKE_BAND;
    if (far <= inner) return false;

    /* AHEAD OF YOU, like the spawn ring, and for the same reason: placed
       at any angle at all, half of them go down behind you and are culled
       without ever being seen. Fifty-four lakes in three minutes, of which
       you met a handful. */
    var vx = ball.v[0], vz = ball.v[2];
    var sp = Math.sqrt(vx * vx + vz * vz);
    var moving = sp > ball.r * RING_MOVING && !initial;
    var aMid = moving ? Math.atan2(vz, vx) : 0;

    /* THE GROUND IT LANDS ON.

       Refusing to PLACE a sweet in a lake is only half of it: a lake put
       down over ground that is already covered inherits every sweet
       standing there, and 48 of them per frame did. So the shop inside it
       is cleared.

       Which is the one thing this feature must not be seen to do - "items
       all disappear" - so anything inside it that is close enough or big
       enough to be NOTICED refuses the whole lake, and the next frame
       tries somewhere else. Everything smaller is a crumb at the far edge
       of the draw distance, and the lake is drawn where it was. */
    var x = 0, z = 0, got = false, o, i2;
    for (var tries = 0; tries < 5 && !got; tries++) {
      var a = moving ? aMid + rng.range(-LAKE_ARC, LAKE_ARC)
                     : rng.range(0, M.TAU);
      var d = rng.range(inner, far);
      x = ball.p[0] + Math.cos(a) * d;
      z = ball.p[2] + Math.sin(a) * d;
      /* lakes do not touch: two that overlap read as one odd-shaped one,
         and the shore is the thing worth seeing. Nor does one go over a
         slide or a straw, whose feet it would hide. */
      var bad = false;
      for (i = 0; i < this.lakes.length; i++) {
        var L = this.lakes[i];
        var lx = L.x - x, lz = L.z - z;
        var sep = L.r + r + ball.r * 8;
        if (lx * lx + lz * lz < sep * sep) { bad = true; break; }
      }
      if (bad) continue;
      for (i = 0; i < this.zones.length; i++) {
        var q = this.zones[i];
        var qx = q.x - x, qz = q.z - z;
        var need = q.reach + r;
        if (qx * qx + qz * qz < need * need) { bad = true; break; }
      }
      if (bad) continue;
      /* one sweep of the body list per candidate, on a frame where there
         is no lake at all, which is the only frame this runs on */
      var seenD = this.viewR() * DRAW_PAD;
      for (i = 0; i < this.bodies.length; i++) {
        o = this.bodies[i];
        if (o.gone || o.dead) continue;
        var ox = o.p[0] - x, oz = o.p[2] - z;
        if (ox * ox + oz * oz > r * r) continue;
        var bx = o.p[0] - ball.p[0], bz = o.p[2] - ball.p[2];
        var bd2 = bx * bx + bz * bz;
        if (bd2 < seenD * seenD) { bad = true; break; }
        var ob = o.h[0] > o.h[1] ? (o.h[0] > o.h[2] ? o.h[0] : o.h[2])
                                 : (o.h[1] > o.h[2] ? o.h[1] : o.h[2]);
        if (2 * ob > LAKE_NOTICE * Math.sqrt(bd2)) { bad = true; break; }
      }
      if (!bad) got = true;
    }
    if (!got) return false;

    var keep2 = 0;
    for (i = 0; i < this.bodies.length; i++) {
      o = this.bodies[i];
      var dx2 = o.p[0] - x, dz2 = o.p[2] - z;
      if (dx2 * dx2 + dz2 * dz2 < r * r) {
        o.gone = true;
        this.culled++;
        if (this.pool.length < 256) this.pool.push(o);
        continue;
      }
      this.bodies[keep2++] = o;
    }
    if (keep2 !== this.bodies.length) {
      this.bodies.length = keep2;
      this.rebuildGrid();
    }
    var gk = 0;
    for (i2 = 0; i2 < this.gels.length; i2++) {
      var g2 = this.gels[i2];
      var gx = g2.x - x, gz = g2.z - z;
      if (gx * gx + gz * gz < r * r) continue;
      this.gels[gk++] = g2;
    }
    this.gels.length = gk;

    var kind = LAKES[rng.int(LAKES.length)];
    this.lakes.push({
      x: x, z: z, r: r, born: this.time, seed: rng.next(),
      skin: rng.int(64), col: kind.c, name: kind.name,
      left: ball.vol * LAKE_POOL, initialLeft: ball.vol * LAKE_POOL,
      initialR: r, initialBallVol: ball.vol
    });
    return true;
  };

  /* Lakes are laid down BEFORE anything else in a fill, because `place`
     refuses to put a sweet in one: the order is the whole of what makes a
     lake empty. */
  World.prototype.lakeFill = function (reach, cull, initial) {
    var ball = this.ball, i, keep = 0;
    for (i = 0; i < this.lakes.length; i++) {
      var L = this.lakes[i];
      var dx = L.x - ball.p[0], dz = L.z - ball.p[2];
      /* and it is kept until it is well behind you, not until it leaves
         the cull disc: put down past the far edge, a lake leased to the
         cull radius would be thrown away on the frame it was made */
      var keepR = this.viewR() * (FAR_PAD + LAKE_LEASE) + L.r;
      if (dx * dx + dz * dz > keepR * keepR) continue;
      this.lakes[keep++] = L;
    }
    if (keep !== this.lakes.length) {
      this.lakes.length = keep;
      this.lakeIn = -1;
    }
    var tries = initial ? 20 : 1;
    while (this.lakes.length < LAKE_WANT && tries-- > 0) {
      if (!this.placeLake(reach, cull, initial)) break;
    }
  };

  /* How fast the water color soaks into the ball (per second, 0->1). */
  var LAKE_SOAK = 55;      /* per second; instant coat */
  /* How fast the tint fades once you leave the water (per second). */
  var LAKE_FADE = 4.0;     /* per second once dry */
  /* And the wading. */
  World.prototype.lakeStep = function (dt) {
    var ball = this.ball;
    var was = this.lakeIn, now = -1;
    /* on the ground, and far enough in to be wet: airborne over a lake,
       or clipping its shore, is not wading */
    if (ball.h < ball.r * 0.35) {
      now = this.inLake(ball.p[0], ball.p[2], -ball.r * LAKE_EDGE);
    }
    this.lakeIn = now;
    var ease = dt * LAKE_WET;
    if (ease > 1) ease = 1;
    this.lakeWet += ((now >= 0 ? 1 : 0) - this.lakeWet) * ease;
    if (now < 0) {
      if (was >= 0) this.onEvent('splash', { out: true });
      /* water slowly drips off: deplete tint and splats */
      if (ball.wetAmount > 0) {
        ball.wetAmount = Math.max(0, ball.wetAmount - LAKE_FADE * dt);
      }
      return;
    }
    var L = this.lakes[now];
    this.zoneTop *= LAKE_TOP;
    var f = Math.pow(LAKE_BLEED, dt);
    ball.v[0] *= f; ball.v[2] *= f;
    this.waded += dt;
    /* A finite, measured amount comes out of the lake and into the ball. */
    var take = Math.min(ball.vol * LAKE_FEED * dt, L.left);
    if (take > 0) {
      L.left -= take;
      ball.vol += take;
      ball.mass += take * ZDENS[ZONE_SYRUP];
      ball.r = Math.pow(ball.vol * 3 / (4 * Math.PI), 1 / 3);
      /* The picture is the feedback: draw down the actual lake as its
         finite volume is consumed, while keeping a readable wet patch. */
      var remaining = L.initialLeft > 0 ? L.left / L.initialLeft : 0;
      var floorR = L.initialR * LAKE_SHRINK;
      L.r = Math.max(floorR, L.initialR *
        (LAKE_SHRINK + (1 - LAKE_SHRINK) * Math.max(0, remaining)));
      if (L.left <= 1e-9) {
        L.left = 0;
        L.r = floorR;
      }
    }
    /* water sticks to ball immediately on entry and builds up fast while rolling */
    var soakStep = LAKE_SOAK * dt;
    if (soakStep > 1) soakStep = 1;
    /* blend tint color toward this lake's color */
    var tc = L.col;
    ball.wetTint[0] += (tc[0] - ball.wetTint[0]) * soakStep;
    ball.wetTint[1] += (tc[1] - ball.wetTint[1]) * soakStep;
    ball.wetTint[2] += (tc[2] - ball.wetTint[2]) * soakStep;
    ball.wetAmount  += (1 - ball.wetAmount) * soakStep;

    /* and splats go on more aggressively while in the lake */
    this.lakeSplat -= dt;
    if (this.lakeSplat <= 0) {
      this.lakeSplat = LAKE_SPLAT;
      this.coat(L.col, 3, ball.r * 0.40);
    }
    if (was !== now) this.onEvent('splash', { name: L.name, col: L.col });
  };

  /* HOW MUCH OF THE GROUND IS UNDER WATER, as a share of a disc of
     radius `rad` round the ball.

     The fill asks for DENSITY sweets per ball-area and keeps trying until
     it has them. A lake takes a fifth of that area out of play, so the
     quota can never be met, so every frame spends its whole attempt
     budget failing: measured, a step went from 3.76ms to 4.72ms the day
     lakes went in, and none of it was the lakes - it was the generator
     grinding at ground that is not there.

     So the quota is asked for the ground that EXISTS. The formula is the
     area two circles share, which is worth doing exactly rather than
     approximating: there are at most a couple of lakes and it is one
     square root and two arc cosines each. */
  World.prototype.lakeCover = function (rad) {
    var ball = this.ball, area = 0;
    for (var i = 0; i < this.lakes.length; i++) {
      var L = this.lakes[i];
      var dx = L.x - ball.p[0], dz = L.z - ball.p[2];
      var d = Math.sqrt(dx * dx + dz * dz);
      var r1 = rad, r2 = L.r;
      if (d >= r1 + r2) continue;
      if (d <= Math.abs(r1 - r2)) {
        var rm = r1 < r2 ? r1 : r2;
        area += Math.PI * rm * rm;
        continue;
      }
      var c1 = (d * d + r1 * r1 - r2 * r2) / (2 * d * r1);
      var c2 = (d * d + r2 * r2 - r1 * r1) / (2 * d * r2);
      if (c1 > 1) c1 = 1; if (c1 < -1) c1 = -1;
      if (c2 > 1) c2 = 1; if (c2 < -1) c2 = -1;
      var k = (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2);
      area += r1 * r1 * Math.acos(c1) + r2 * r2 * Math.acos(c2)
            - 0.5 * Math.sqrt(k > 0 ? k : 0);
    }
    return area;
  };

  World.prototype.inSolidZone = function (x, z, rad, food) {
    for (var i = 0; i < this.zones.length; i++) {
      var q = this.zones[i];
      if (q.k < ZONE_RAMP) continue;
      zlocal(q, x, z);
      if (_zx <= -q.len - rad || _zx >= q.len + rad ||
          _zz <= -q.wid - rad || _zz >= q.wid + rad) continue;
      /* EXCEPT THE BORE OF A TUBE, which is floor you can roll along and
         so is floor the generator may strew.

         It was all solid, and a tube's box is wide: at up to three ball
         radii across and eleven long that is seventy square ball-radii of
         ground the generator may not touch, on top of the sweets its
         placement swept aside. Three of them in sight and a fifth of the
         shop is bare - which is what the quiet windows were. Measured over
         twenty three-minute runs, a wanderer met nothing at all for a full
         ten seconds in 5 windows of 340 with it solid.

         Now a tube has sweets in it, which is also the better game: going
         through one is worth something. */
      /* and only FOOD goes in there. A gobstopper you cannot lift,
         dropped in the middle of a pipe, is a cork. */
      if (food && q.k === ZONE_TUBE && Math.abs(_zz) + rad <= q.bore) continue;
      return true;
    }
    return false;
  };

  /* How many of each kind to keep. The target is a fraction, so the whole
     number it is compared against carries a per-kind die that is re-rolled
     every time one is placed or lost: over time the count averages the
     target, instead of being locked to its floor forever. */
  World.prototype.zoneWant = function (k) {
    var t = ZK[k].want;
    var whole = Math.floor(t);
    return whole + (this.zJit[k] < t - whole ? 1 : 0);
  };

  /* The die MUST be re-rolled on a clock and not when one is placed or
     lost. Rolled on the event, chemical waste never appeared once in five
     minutes and could not have: its target is 0.35, so the die has to come
     up under 0.35 for the target to be 1 at all, and the only thing that
     re-rolled the die was a placement - which needed the target to be 1.
     A dead lock, and silent, since a count of zero is what 0.35 looks like
     most of the time anyway. */
  var ZONE_ROLL = 2.0;      // seconds between rolls
  World.prototype.zoneRoll = function () {
    if (this.time < this.zRolled + ZONE_ROLL) return;
    this.zRolled = this.time;
    for (var k = 0; k < 4; k++) this.zJit[k] = this.rng.next();
  };

  World.prototype.zoneFill = function (reach, cull, initial) {
    var ball = this.ball, rng = this.rng, i, q, k;

    /* lose the ones behind you, and the ones you have eaten */
    var keep = 0;
    for (i = 0; i < this.zones.length; i++) {
      q = this.zones[i];
      var dx = q.x - ball.p[0], dz = q.z - ball.p[2];
      var keepR = cull + q.reach;
      if (q.gone || dx * dx + dz * dz > keepR * keepR) continue;
      this.zones[keep++] = q;
    }
    if (keep !== this.zones.length) {
      this.zones.length = keep;
      this.onRamp = -1; this.inTube = -1;
    }

    this.zoneRoll();
    var have = [0, 0, 0, 0];
    for (i = 0; i < this.zones.length; i++) have[this.zones[i].k]++;

    for (k = 0; k < 4; k++) {
      var want = this.zoneWant(k);
      /* one try per kind per frame: a zone needs a lot of ground, and
         grinding at it every frame would cost more than it is worth */
      var tries = initial ? 40 : 1;
      while (have[k] < want && tries-- > 0) {
        if (this.placeZone(k, reach, initial)) have[k]++;
      }
    }
  };

  World.prototype.placeZone = function (k, reach, anywhere) {
    var ball = this.ball, rng = this.rng, R = ball.r, i;
    var def = ZK[k];
    var r = R * rng.range(def.lo, def.hi);

    var q = {
      k: k, r: r, x: 0, z: 0, a: 0, ca: 1, sa: 0,
      len: 0, wid: 0, hi: 0, bore: 0, pool: 0, reach: 0,
      left: 0, skin: rng.int(64), seed: rng.next(), gone: false
    };
    if (k === ZONE_RAMP) {
      q.len = r; q.wid = r * 0.62; q.hi = r * RAMP_H;
      q.reach = Math.sqrt(q.len * q.len + q.wid * q.wid);
    } else if (k === ZONE_TUBE) {
      q.len = r * TUBE_LEN; q.wid = r; q.bore = r * TUBE_BORE;
      q.reach = Math.sqrt(q.len * q.len + q.wid * q.wid);
    } else {
      /* one circle, and it is the one on the screen */
      q.pool = r * SPILL_R;
      q.len = q.wid = q.reach = q.pool;
      if (k === ZONE_SYRUP) q.left = ball.vol * STICK_POOL;
    }

    var inner = anywhere ? R * 3 : this.viewR() * SPAWN_IN;
    if (q.reach > R) inner = Math.max(inner, q.reach * 1.9);
    var far = reach > inner * 1.3 ? reach : inner * 1.3;
    if (inner >= far) return false;

    var ang = rng.range(0, M.TAU), d = rng.range(inner, far);
    q.x = ball.p[0] + Math.cos(ang) * d;
    q.z = ball.p[2] + Math.sin(ang) * d;
    q.a = rng.range(0, M.TAU);
    q.ca = Math.cos(q.a); q.sa = Math.sin(q.a);

    /* Clear of every other zone, by both their reaches plus a gap - and
       between two SOLID ones that gap has to be a ball wide, with room to
       spare, or the pair of them is a trap.

       It was 0.6 of a radius, which is less than a third of the ball, so a
       slide and a straw could be placed with a slot between them that the
       ball fits into and cannot leave: each wall pushes its centre back out
       at the other. tools/dead.js found one and sat in it for eighty
       seconds - speed on the clock, net travel ZERO, eight of twelve
       compass directions out and four walled. A gap you cannot pass is not
       a gap, so now it is a diameter and a bit. */
    if (this.lakes.length && this.inLake(q.x, q.z, q.reach) >= 0) return false;
    var solid = (k === ZONE_RAMP || k === ZONE_TUBE);
    for (i = 0; i < this.zones.length; i++) {
      var o2 = this.zones[i];
      var ddx = o2.x - q.x, ddz = o2.z - q.z;
      var gap = (solid && (o2.k === ZONE_RAMP || o2.k === ZONE_TUBE))
        ? R * ZONE_GAP : R * 0.6;
      var need = o2.reach + q.reach + gap;
      if (ddx * ddx + ddz * ddz < need * need) return false;
    }

    /* And clear of the bodies - which for anything this size means the
       sweets inside its footprint go back in the pool, for the same reason
       the big obstacles evict, and on the same rule: anything less than
       half its own size stands aside, anything bigger vetoes it.

       Asking permission instead - rejecting on any body wider than 0.45 of
       a ball - placed 16 slide-frames and 0 tube-frames in five minutes.
       The arithmetic is the one from the obstacles: a slide's footprint is
       about 63 square ball-radii, the ground carries 1.8 bodies to the
       square ball-radius, so there are some 114 of them in there and a
       quarter of those are obstacles. P(none) is not small, it is nil. */
    var stamp = ++this.gstamp;
    var list = this.near(q.x, q.z, q.reach + R, stamp);
    var evicting = 0;
    _marked.length = 0;
    for (i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.gone || o.dead) continue;
      var dx = o.x0 - q.x, dz = o.z0 - q.z;
      var sep = o.rad + q.reach;
      if (dx * dx + dz * dz >= sep * sep) continue;
      if (o.rad >= q.reach * SMALL || o.live || o.fallen || o.piece ||
          !o.asleep || evicting >= ZONE_EVICT) { this.unmark(); return false; }
      var zh = o.h[0] > o.h[1] ? (o.h[0] > o.h[2] ? o.h[0] : o.h[2])
                               : (o.h[1] > o.h[2] ? o.h[1] : o.h[2]);
      if (this.onScreen(o.p[0], o.p[2], zh)) { this.unmark(); return false; }
      o.gone = true; _marked.push(o); evicting++;
    }
    if (evicting) this.sweepGone();

    this.zones.push(q);
    return true;
  };

  /* An attempt that falls through must leave no marks behind. It used to
     leave them: a `return false` partway down the loop kept whatever it had
     already flagged, and the next placement that DID evict swept those up
     with its own - deleting bodies nothing had asked about. */
  World.prototype.unmark = function () {
    for (var i = 0; i < _marked.length; i++) _marked[i].gone = false;
    _marked.length = 0;
  };

  World.prototype.sweepGone = function () {
    var keep = 0;
    for (var i = 0; i < this.bodies.length; i++) {
      var o = this.bodies[i];
      if (o.gone) {
        o.gone = false;
        /* It stays in the grid until the next rebuild, so it is flagged
           instead: rebuilding here cost a full O(n) pass per eviction, and
           a single big placement can evict dozens. */
        o.dead = true;
        this.evicted++;
        if (this.pool.length < 256) this.pool.push(o);
        continue;
      }
      this.bodies[keep++] = o;
    }
    this.bodies.length = keep;
    _marked.length = 0;
  };

  /* Everything the ground does to you, resolved after the horizontal move.
     What it works out is used by the NEXT frame's top speed - one frame of
     lag at sixteen milliseconds, for half the code and half the cost of
     doing it in two passes. */
  World.prototype.zoneStep = function (dt) {
    var ball = this.ball, R = ball.r, i, q;
    var top = 1, bleed = 1, support = 0, sticky = 0;
    var onRamp = -1, inTube = -1, rampTop = false;
    var prevRamp = this.onRamp, prevTube = this.inTube;

    for (i = 0; i < this.zones.length; i++) {
      q = this.zones[i];
      var dx = ball.p[0] - q.x, dz = ball.p[2] - q.z;
      var out = q.reach + R;
      /* A TUBE IS CONSIDERED FROM FURTHER OUT THAN IT IS WIDE, because its
         mouth funnel has to start working before you arrive. This is a
         broad-phase test and it was the real reason the funnel did nothing:
         traced frame by frame, the funnel's own window was correct and was
         never reached, because `continue` here had already skipped the
         whole tube at three radii out. Two fixes in a row measured as "no
         change" against a line of code neither of them touched. */
      if (q.k === ZONE_TUBE) out += R * TUBE_MOUTH;
      if (dx * dx + dz * dz > out * out) continue;

      /* small enough to swallow? the same question ABSORB_MASS asks of a
         sweet, asked of a volume - so a slide you have outgrown is food */
      if (this.canEatZone(q)) {
        var hit = q.reach + R * 0.5;
        if (dx * dx + dz * dz < hit * hit) { this.eatZone(q); continue; }
      }

      zlocal(q, ball.p[0], ball.p[2]);

      if (q.k === ZONE_RAMP) {
        /* INFLATED BY THE BALL, both the test and the push. Asked of the
           ball's centre against the bare wedge, the back wall only existed
           once half of you was already inside it. */
        var ex = q.len + R, ez = q.wid + R;
        if (_zx > -ex && _zx < ex && _zz > -ez && _zz < ez) {
          var cx = _zx < -q.len ? -q.len : (_zx > q.len ? q.len : _zx);
          var hs = q.hi * (cx + q.len) / (2 * q.len);
          var on = _zx > -q.len && _zx < q.len && _zz > -q.wid && _zz < q.wid;
          /* YOU CLIMB IT WHEREVER THE STEP IS SMALL ENOUGH, which is the
             rule a ball actually obeys and the one this did not have.

             What was here asked for the surface to be under half a radius
             high, or for you to be already level with it. Neither can be
             true when you arrive across its side: the surface there is
             waist-high and you are on the floor, so it was a wall, and the
             push-out (inflated by R, as it must be) kept your centre out of
             the footprint - so the one test that could have let you on
             could never fire. Measured (tools/aim.js): straight up its line
             6/6 got on, ten degrees off 0/6, and three of those six ATE the
             slide instead, by leaning on it until the jam rule gave way.

             Now it is one question asked where you are standing: is the
             surface here no more than a step above me? Up the thin end that
             is true from any direction, so the whole low half of the wedge
             is a kerb you roll over, and the tall end stays the wall the
             mesh draws.

             And it is asked of the INFLATED box, not the bare one. Asking
             it of the bare footprint was the whole of the bug: the first
             version of this fix put the climb test inside "is my centre on
             the plank", which the push-out - inflated by R, as it must be -
             exists precisely to prevent. Measured again after that change:
             still 0/6 from ten degrees off, and still eating the slide.
             Touching a kerb is enough to roll up a kerb.

             The upper bound is the other half of the same question. Asked
             only as "is the surface no more than a step above me", a ball
             sailing three radii over the thin end answers yes, and since
             being on a slide SETS your height to the slide, it would be
             snatched out of the air and planted on the plank. So: no more
             than a step above me, and no more than a hair over it. A ball
             falling onto a slide meets that bound on the way down, which
             is what landing on one is. */
          var climb = hs <= ball.h + R * RAMP_CLIMB &&
                      ball.h <= hs + R * 0.35;
          if (climb || (on && prevRamp === i)) {
            onRamp = i;
            /* AND YOU REST ON THE EDGE WHEN YOU ARE OVER THE EDGE. The
               climb test is asked of the inflated box - it has to be, or
               you can never mount a plank from its side - but being
               ALLOWED on and being HELD UP are different questions, and
               answering both with the same yes floats the ball in mid-air
               beside the slide. Measured over 54,000 frames: of 787 spent
               riding a slide, 212 had the ball's centre off the side and
               the ball lifted to the full surface height anyway, the worst
               a whole radius out.

               The first fix for that faded the support out across a radius
               of sideways travel, which stopped the floating and started
               the opposite: with the surface held at a fraction of its
               height, the ball sank INTO the tall end of the wedge - 147
               frames more than a tenth of a radius in, worst 0.54.

               Both were guesses at a shape that geometry already fixes. A
               ball whose centre is `d` past the edge of a step is resting
               on the CORNER of it, so its centre sits sqrt(R^2 - d^2)
               above the corner and its bottom that much below the surface.
               Over the plank (d <= 0) that is the surface exactly, and a
               full radius out it is a radius below - which is the floor,
               for a plank a radius high. One expression, right at both
               ends, and nothing to tune. */
            var outBy = Math.abs(_zz) - q.wid;
            var sup = hs;
            if (outBy > 0) {
              sup -= outBy >= R ? R : R - Math.sqrt(R * R - outBy * outBy);
            }
            if (sup < 0) sup = 0;
            if (sup > support) support = sup;
            /* and you only fly off the end if you were actually up there */
            if (_zx > q.len * 0.45 && outBy <= 0) rampTop = true;
          } else if (ball.h < hs - R * 0.05) {
            /* a wall - unless you are big enough to take it with you */
            if (!this.bargeZone(q)) this.pushOut(q, _zx, _zz, ex, ez);
          }
          /* else: sailing over the top of it, which is allowed */
        }
      } else if (q.k === ZONE_TUBE) {
        /* A HOLLOW CYLINDER, and the only way in is an end.

           What was here asked ONE question of the ball's centre - are you
           roughly lined up and roughly low enough - against a box the size
           of the tube's footprint. Yes, and you were inside it from
           wherever you happened to be: through the flank, through the
           wall, through the solid quarter under the bore. No, and you were
           pushed out of a box that knew nothing about how wide you are, so
           half of you stood in the wall. Both halves of "the tube only
           checks collision at the center".

           Now there are three places to be and they are decided by
           geometry. Inside the bore, which needs the hole to be bigger
           than you and you to be lined up with it. On top of the shell,
           which you reach by landing on it or by being big enough to roll
           over it. Or against the shell, which is a wall. */
        var ay = q.bore;                      /* the bore's axis, one bore up */
        var span = q.r + R;                   /* how far the shell reaches */
        var fits = q.bore >= R * TUBE_FIT;
        var low = ball.h < R * 0.30 || prevTube === i;
        var deep = _zx > -q.len && _zx < q.len;

          /* THE MOUTH IS A FUNNEL, and a funnel STEERS. Threading a hole
             dead centre is not something a player should have to do, and
             the geometry is unforgiving: your whole width has to be inside
             the bore.

             The first attempt at this only slid the ball sideways onto the
             axis and left its heading alone, which fixed exactly the case
             that was never the problem. Measured (tools/aim.js), six tubes
             whose bore was 1.6 times the ball: driving straight at one got
             in 6/6 from any offset across the mouth, ten degrees off got in
             4/6, and twenty degrees off got in 0/6 - from dead centre. A
             person holds a direction roughly, so "roughly" has to work:
             that is the whole of "you can't even go through the tubes at
             all".

             So the mouth now turns you as well as shifting you. Anything
             that fits, is on the floor, is within the mouth's width and is
             heading into the cone gets both its position and its heading
             pulled onto the axis, hard, over the run-in. It still
             cannot put you through the WALL - the funnel reaches no wider
             than the hole plus a ball - it aims you at the hole you were
             already going for.

             AND IT NEEDS SOMEWHERE TO DO IT. The second attempt wrote the
             run-in as five radii and then left the whole block inside the
             collision gate, which had already cut _zx down to one radius
             past the end - so the funnel had one radius of runway, and
             measured WORSE than no funnel at all: ten degrees off centre
             went from 6/6 to 0/6, because a half-turned ball meets the rim
             where a straight one would have sailed past it. The gate is a
             collision test and a funnel is not a collision, so the funnel
             now has a window of its own: TUBE_MOUTH radii of approach, and
             no wider across than the shell itself - which is to say
             exactly as wide as the mouth you can see.

             It is also measured in GROUND COVERED rather than in time. An
             exponential per second gives a fast ball less help than a slow
             one, which is backwards: speed is how you arrive at a straw in
             the first place. Per radius of approach, every ball gets the
             same funnel. */
        /* AND A FUNNEL IS A SHAPE, NOT A DECAY.

           What was here pulled the offset toward the axis on an exponential
           and turned the heading with it. It worked, and it had one thing
           wrong with it that no amount of tuning could fix: an exponential
           has no finish line. Whether it had got you lined up by the time
           you reached the rim depended on how long you had been inside its
           window, so a ball that came in late, or from the side, or at a
           crawl, arrived still off the hole and met the mouth as a wall.
           That is "I am getting a collision with this hole but I am not
           close enough to it".

           So the funnel is the cone you can see: as wide as the shell a
           mouth-length out, and exactly as wide as the hole by the time it
           reaches the rim. Sliding along it is the same thing as sliding
           along any other surface - it moves you across no faster than its
           own slope times the ground you cover, and it takes away the
           speed that was carrying you out of it. Arrive anywhere on it
           heading in, and it delivers you to the hole. Nothing to converge,
           nothing to be late for. */
        var ahead = Math.abs(_zx) - q.len;     /* how far out past an end */
        var mouth = R * TUBE_MOUTH;
        if (fits && low && ahead > 0 && ahead < mouth && Math.abs(_zz) < span) {
          var sgn = _zx > 0 ? -1 : 1;              /* which way is IN */
          var axx = sgn * q.ca, axz = sgn * q.sa;
          var vsp = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
          var into = ball.v[0] * axx + ball.v[2] * axz;
          if (vsp > 1e-6 && into > vsp * TUBE_CONE) {
            var hole = (q.bore - R) * TUBE_AIM;
            if (hole < 0) hole = 0;
            /* The narrow end is a BALL RADIUS out from the mouth, not at
               it, because that is where the rim starts pushing back: the
               collision gate below is inflated by R, as it must be, so a
               cone that only finished at the rim itself finished one
               radius too late and the ball met the ring anyway. */
            var tt = (ahead - R) / (mouth - R);
            if (tt < 0) tt = 0; else if (tt > 1) tt = 1;
            var lim = hole + (span - hole) * tt;
            if (_zz > lim || _zz < -lim) {
              var slope = (span - hole) / (mouth - R);
              var cap = slope * into * dt;
              var fix = _zz > 0 ? _zz - lim : _zz + lim;
              if (fix > cap) fix = cap; else if (fix < -cap) fix = -cap;
              ball.p[0] -= -q.sa * fix;
              ball.p[2] -= q.ca * fix;
              _zz -= fix;
              /* and the wall of it takes the speed that was taking you out */
              var vo = -ball.v[0] * q.sa + ball.v[2] * q.ca;
              if ((vo > 0) === (_zz > 0)) {
                ball.v[0] -= -q.sa * vo;
                ball.v[2] -= q.ca * vo;
              }
            }
          }
        }

        if (_zx > -q.len - R && _zx < q.len + R && Math.abs(_zz) < span) {
          var across = Math.abs(_zz) + R <= q.bore;
          if (fits && across && low) {
            /* clear of the shell either way: inside it, or lined up with
               the mouth and about to be, where there is nothing in front
               of you but the hole */
            if (deep || prevTube === i) {
              inTube = i;
              /* Eased toward the middle, because riding a straw should
                 feel like a straw and not like a rail. */
              var pull = _zz * (1 - Math.pow(0.02, dt));
              ball.p[0] -= -q.sa * pull;
              ball.p[2] -= q.ca * pull;
              _zz -= pull;
              var vl = -ball.v[0] * q.sa + ball.v[2] * q.ca;
              var cut = vl * (1 - Math.pow(0.03, dt));
              ball.v[0] -= -q.sa * cut;
              ball.v[2] -= q.ca * cut;

              /* AND THEN HELD, because the wall of a pipe is geometry and
                 not a preference. The ease above is a per-SECOND decay: at
                 sixty frames it takes six per cent of the offset off each
                 frame, which is fine for a ball that arrived down the
                 middle and useless for one that arrived at thirty degrees
                 - and arriving at thirty degrees is exactly what the mouth
                 funnel now lets you do. Measured (tools/solid.js) the
                 frame the funnel landed: every single ridden frame had the
                 ball standing in the shell, up to 0.29 radii deep.

                 So the offset is clamped outright to what the hole leaves,
                 and the lateral speed that would carry it further out is
                 taken away with it. Scraping along the inside of a straw
                 is a thing that happens; passing through its wall is not. */
              var room = q.bore - R;
              if (room < 0) room = 0;
              if (_zz > room || _zz < -room) {
                var want = _zz > 0 ? room : -room;
                var fix = _zz - want;
                ball.p[0] -= -q.sa * fix;
                ball.p[2] -= q.ca * fix;
                _zz = want;
                var vw = -ball.v[0] * q.sa + ball.v[2] * q.ca;
                if ((vw > 0) === (want > 0)) {
                  ball.v[0] -= -q.sa * vw;
                  ball.v[2] -= q.ca * vw;
                }
              }
              /* AND YOU RIDE THE CURVE OF IT. A bore is round, and the
                 ball was running along it as though it were a flat-floored
                 channel: height pinned at zero whatever the offset, so a
                 ball a little off the middle had its side buried in the
                 wall. That is the whole of tools/solid.js's complaint
                 about tubes, and it got worse as bores got wider, because
                 the gap between a chord and the arc over it does.

                 Resting on the inside of a pipe, the ball's centre sits
                 exactly (bore - R) from the axis. Dead centre that puts
                 its bottom on the floor; off to one side it is that much
                 higher up the wall. Which is also the better ride: you
                 bank going through. */
              var rr = q.bore - R;
              if (rr < 0) rr = 0;
              var arc = rr * rr - _zz * _zz;
              var sup = ay - (arc > 0 ? Math.sqrt(arc) : 0) - R;
              if (sup < 0) sup = 0;
              if (sup > support) support = sup;
              if (TUBE_FAST > top) top = TUBE_FAST;
            }
          } else {
            /* where the ball would sit resting on the outside of it.

               The window has to be TIGHT. At a grazing offset the resting
               height falls to one bore minus one radius, which for a tube
               you fit through is a real height - so a loose window lifted
               the ball a third of its own radius every time it brushed
               past a tube's flank, and dropped it again. You ride the
               outside only if you are already up there. */
            var rest = ay + Math.sqrt(span * span - _zz * _zz) - R;
            if (ball.h > rest - R * 0.12) {
              if (rest > support) support = rest;
            } else if (!this.bargeZone(q)) {
              /* A RING IS NOT A DISC, and treating it as one is the whole
                 of "the collision is exaggerated and I'm not close enough
                 to it". The push-out was a box the size of the tube's
                 footprint grown by a ball, so the flat end of that box
                 stood across the WHOLE mouth - the hole included - and out
                 to the corners, where there is nothing but air. Roll at
                 the opening a little off centre and you were stopped by a
                 wall drawn over the hole you were aiming for; pass the
                 corner of the mouth a radius clear of the shell and you
                 were stopped by nothing at all.

                 Past an end, what is actually there is the ring: the
                 annulus between the bore and the outside. So the nearest
                 point ON THE RING is found and the ball is held off that.
                 Beside the hole it pushes you back AND toward the middle,
                 which is what the lip of a pipe does; out by the corner it
                 does not touch you until you touch it. */
              var past = Math.abs(_zx) - q.len;
              if (past <= 0) {
                this.pushOut(q, _zx, _zz, q.len + R, q.r + R);
              } else {
                var zc = _zz, azz = _zz < 0 ? -_zz : _zz;
                if (azz < q.bore) zc = _zz < 0 ? -q.bore : q.bore;
                else if (azz > q.r) zc = _zz < 0 ? -q.r : q.r;
                var ox = past, oz = _zz - zc;
                var od = Math.sqrt(ox * ox + oz * oz);
                if (od < R) {
                  var ux, uz;
                  if (od < 1e-6) { ux = 1; uz = 0; }
                  else { ux = ox / od; uz = oz / od; }
                  var sgx = _zx > 0 ? ux : -ux;        /* along the tube */
                  this.shoveOff(q, sgx * q.ca - uz * q.sa,
                                   sgx * q.sa + uz * q.ca, R - od);
                }
              }
            }
          }
        }
      } else if (ball.h < R * 0.3) {
        var pr = q.pool + R * 0.35;
        if (dx * dx + dz * dz < pr * pr) {
          if (q.k === ZONE_GOO) {
            if (GOO_TOP < top) top = GOO_TOP;
            if (GOO_BLEED < bleed) bleed = GOO_BLEED;
          } else {
            if (SYRUP_TOP < top) top = SYRUP_TOP;
            if (SYRUP_BLEED < bleed) bleed = SYRUP_BLEED;
            sticky = 1;
            var take = ball.vol * STICK_RATE * dt;
            if (take > q.left) take = q.left;
            if (take > 0) {
              q.left -= take;
              ball.vol += take;
              ball.mass += take * ZDENS[ZONE_SYRUP];
              ball.r = Math.pow(ball.vol * 3 / (4 * Math.PI), 1 / 3);
              this.sticking += take;
            }
          }
          /* a bog is no place to be winding up */
          ball.charge -= CHARGE_DOWN * 1.4 * dt;
          if (ball.charge < 0) ball.charge = 0;
        }
      }
    }

    /* Up and down - and the two cases are genuinely different.

       While something is holding you up, it holds you up: the height is
       the surface's height, full stop, and vy is only a record of how fast
       that surface is lifting you, for the moment you run off the end of
       it. Run gravity on a ball that is being carried and it spends every
       frame a little above the slide, which measured as a ball HOPPING up
       the slide in sixteen-millisecond skips - and since a hop is airborne,
       its steering was cut to a fifth all the way up, so it arrived at the
       lip slow and mid-bounce. Three launches out of twenty-six. */
    var prevH = ball.h;
    if (onRamp >= 0 || inTube >= 0) {
      ball.h = support;
      /* CLAMPED to how fast you are travelling: unclamped, landing on a
         slide part way up set support a whole ball radius above where the
         ball was, which over one sixtieth of a second reads as a climb of
         60 radii a second and threw the ball a hundred and sixty radii up. */
      var rise = (support - prevH) / dt;
      var sp0 = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
      if (rise > sp0) rise = sp0;
      ball.vy = rise > 0 ? rise : 0;
    } else {
      ball.vy -= GRAV_R * R * dt;
      ball.h += ball.vy * dt;
      if (ball.h <= 0) { ball.h = 0; ball.vy = 0; }
    }
    /* off the end of the slide: the lip flings you, in proportion to how
       fast you took it */
    if (prevRamp >= 0 && onRamp < 0 && this.rampTop) {
      var sp = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
      ball.vy += sp * RAMP_KICK;
      /* and you keep the run for a few seconds after you land */
      this.boost = BOOST_T;
      this.onEvent('launch', {
        up: ball.vy, r: R, boost: BOOST_T,
        breaks: BREAK_AT[this.gear()] * BOOST_MUL
      });
    }

    if (bleed < 1) {
      var f = Math.pow(bleed, dt);
      ball.v[0] *= f; ball.v[2] *= f;
    }
    this.onRamp = onRamp;
    this.inTube = inTube;
    this.rampTop = rampTop;
    this.zoneTop = top;
    this.sticky = sticky;
    if (ball.h > 0.001) this.airN++;
  };

  /* A slide or a tube you did not line up with is solid. Pushed out along
     whichever of its faces it is least far through, and the velocity into
     that face GLANCES along it.

     Taking that velocity away and leaving it at that was the worst stall in
     the game, and the hardest to see, because nothing recorded it. Pressed
     against the flank of a tube the ball is in no zone - its top speed is
     untouched, no goo, no syrup - and it is touching no body, so not one
     refusal is logged. It simply stops: ten seconds at 0.6 radii a second
     with a top speed of 5, 0.41m across, three radii of ground covered.
     Measured over that window, this one line was taking 51.2 radii a second
     of speed while the steering built 5.8. Same glance as a wall of sweets,
     for the same reason, and see collide() for why it may assign. */
  /* `ex` and `ez` are the half extents ALREADY WIDENED BY THE BALL. They
     used to be read off the zone, with the ball's radius passed in and
     never once used, so every slide in the game let half a ball into its
     back wall before it pushed back. */
  World.prototype.pushOut = function (q, lx, lz, ex, ez) {
    var px = (lx > 0 ? ex : -ex) - lx;     /* along */
    var pz = (lz > 0 ? ez : -ez) - lz;     /* across */
    if (Math.abs(px) < Math.abs(pz)) this.shoveOff(q, q.ca, q.sa, px);
    else this.shoveOff(q, -q.sa, q.ca, pz);
  };

  /* Out along `ux,uz` by `amt` - which may be negative, meaning out the
     other way along the same line. Split off from pushOut so the ring at
     the end of a tube, whose push direction is not one of the zone's own
     two axes, gets the same jam escape and the same glance. */
  World.prototype.shoveOff = function (q, ux, uz, amt) {
    var ball = this.ball;
    ball.p[0] += ux * amt; ball.p[2] += uz * amt;

    /* WEDGED? THEN YOU ARE WHAT GIVES WAY, which is the same answer the
       sweets get and a better one than the first try at this.

       That tried letting the jam EAT whatever ground feature was holding
       you, and it worked, and it was wrong: leaning on a slide for three
       quarters of a second swallowed it whole, with no size or speed test
       anywhere - "staying connected to it for a while absorbs it for no
       reason". A feature you cannot shift must stay unshifted. So the jam
       buys a shove OFF the face instead, at the same strength a landmark
       gives you, and the pocket that made this necessary is closed at the
       other end as well: ZONE_GAP now keeps two solid features a ball's
       width apart, so there is nothing to be wedged in. */
    if (this.jammed) {
      var ks = amt > 0 ? 1 : -1;
      var kick = this.baseTop() * JAM_KICK;
      ball.v[0] = ux * ks * kick;
      ball.v[2] = uz * ks * kick;
      ball.charge = 0;
      this.jammed = false;
      this.jamN = 0;
      this.jamX = ball.p[0]; this.jamZ = ball.p[2];
      this.freed++;
      this.bounced++;
      this.onEvent('blocked', {
        tier: -1 - q.k, name: W.zoneName(q.k), zone: true, big: 0.5,
        ratio: 0, sev: 1, brittle: false, crunchRatio: 0
      });
      return;
    }

    var vn = ball.v[0] * ux + ball.v[2] * uz;
    if (vn * amt < 0) {
      var sp0 = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
      ball.v[0] -= ux * vn; ball.v[2] -= uz * vn;
      var tx = -uz, tz = ux;
      var vt = ball.v[0] * tx + ball.v[2] * tz;
      var gs = vt < 0 ? -1 : 1, gw = Math.abs(vt);
      if (gw < sp0 * GLANCE) gw = sp0 * GLANCE;
      if (gw > sp0) gw = sp0;
      ball.v[0] = tx * gs * gw;
      ball.v[2] = tz * gs * gw;
    }
  };

  W.ZONE_NAMES = ['spill', 'sticky pool', 'slide', 'tube'];
  W.zoneName = function (k) { return W.ZONE_NAMES[k] || 'thing'; };

  World.prototype.eatZone = function (q, barged) {
    var ball = this.ball;
    var vol = zoneVol(q);
    var grow = this.growthNow();
    var keep = vol * ZDENS[q.k] * grow;
    var tot = ball.mass + keep;
    var drag = keep / tot;
    var ease = 1 - drag; ease = ease * ease * ease * ease;
    var slow = 1 - drag * (HEAVY_KEEP + (1 - HEAVY_KEEP) * ease);
    ball.v[0] *= slow; ball.v[2] *= slow;

    ball.vol += vol * grow;
    ball.mass = tot;
    ball.r = Math.pow(ball.vol * 3 / (4 * Math.PI), 1 / 3);
    q.gone = true;
    this.zoneEat++;
    this.eaten++;
    if (barged) this.zoneBarge++;
    /* `big` so the sound has a size to work with: a zone has no rung on
       the ladder, and bigness(-1) is a NEGATIVE number. */
    this.onEvent(barged ? 'crunch' : 'eat', {
      tier: -1 - q.k, name: W.zoneName(q.k), zone: true,
      big: Math.min(1, zoneSize(q) / (ball.r * 6)), mass: keep, mine: false
    });
  };

  /* ---------- absorbing ---------- */

  var _loc = M.v3(), _n = M.v3();

  World.prototype.absorb = function (b, nx, ny, nz) {
    var ball = this.ball;
    /* the sweet's own volume, not its bounding box: a gummy worm fills
       barely a third of the slab it is measured by */
    var vol = 8 * b.h[0] * b.h[1] * b.h[2] * (b.fill === undefined ? 1 : b.fill);

    /* Not all of it sticks - and this is the knob that sets how fast the
       obstacles come within reach, separately from how much there is to do.

       How often something happens depends on how thickly the ground is
       strewn RELATIVE to the ball, which is self-similar and so holds at
       every size. How fast you climb the ladder depends on how much volume
       each mouthful adds. They are two different things, and once they are
       two different numbers each can be set on its own: GROWTH slows the
       climb while leaving the events per second exactly where they were.
       The sugar that does not stick crumbles off, so it carries its share
       of the momentum away with it and the arithmetic stays honest. */
    var grow = this.growthNow();
    var keep = b.mass * grow;
    var tot = ball.mass + keep;

    /* Swallowing something near your own weight used to cost about 39% of
       your speed, which is what strict momentum says and is miserable to
       play: the best mouthful in reach is the one that stops you dead.

       So the big bites keep only a fraction of that loss, while the small
       ones are left exactly as they were - a sugar puff costs about 1% of
       your speed before and after. This is deliberately not conservation of
       momentum; the sugar that does not stick is doing the bookkeeping. */
    var drag = keep / tot;
    var ease = 1 - drag;
    ease = ease * ease * ease * ease;                 /* (1 - drag)^4 */
    var mix = HEAVY_KEEP + (1 - HEAVY_KEEP) * ease;
    var slow = 1 - drag * mix;
    ball.v[0] *= slow;
    ball.v[1] *= slow;
    ball.v[2] *= slow;

    ball.vol += vol * grow;
    ball.mass = tot;
    ball.r = Math.pow(ball.vol * 3 / (4 * Math.PI), 1 / 3);
    /* The lump stuck on the ball is drawn at the cube root of whatever
       share of it you actually kept, so the picture and the arithmetic
       cannot drift apart now that the share moves with the ladder. */
    var gk = Math.pow(grow, 1 / 3);

    /* where it sits on the surface, in the ball's own frame, so it turns
       with the ball from now on */
    /* Keep the DIRECTION it stuck in, not a fixed position. The ball grows,
       and a piece pinned at the radius it arrived at sinks under the surface
       within seconds - the ball went back to being a smooth dark sphere with
       a few crates on it, which is the one thing this game must not look
       like. Held on the surface instead, each piece shrinks into a bump as
       the ball outgrows it, and the silhouette stays lumpy at every size. */
    M.set3(_n, nx, ny, nz);
    M.qConjRot(_loc, ball.q, _n);
    var dl = Math.sqrt(_loc[0]*_loc[0] + _loc[1]*_loc[1] + _loc[2]*_loc[2]) || 1;
    var ux = _loc[0] / dl, uy = _loc[1] / dl, uz = _loc[2] / dl;

    /* Scatter it a little from the exact point of contact. The ball spins
       about a horizontal axis as it rolls and the things it meets are always
       off to one side, so every contact normal maps to the same great circle
       in the ball's own frame: left alone, the whole haul lands in one band
       and the poles stay bare. A nudge off the contact point spreads it. */
    var rng2 = this.rng;
    ux += rng2.range(-0.62, 0.62);
    uy += rng2.range(-0.62, 0.62);
    uz += rng2.range(-0.62, 0.62);
    var ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;

    ball.stuck.push({
      dx: ux / ul, dy: uy / ul, dz: uz / ul,
      hx: b.h[0] * gk, hy: b.h[1] * gk, hz: b.h[2] * gk,
      qx: b.q[0], qy: b.q[1], qz: b.q[2], qw: b.q[3],
      tier: b.tier, skin: b.skin, pop: 0, order: ball.order++
    });

    /* Picking your own knocked-off pieces back up is not progress, it is
       repair, so it does not move the counter or the ladder. */
    if (!b.mine) this.eaten++;
    if (!b.mine && b.tier > this.bestTier) {
      this.bestTier = b.tier;
      this.onEvent('tier', { tier: b.tier, name: W.tierName(b.tier) });
    }
    this.onEvent('eat', { tier: b.tier, mass: b.mass, mine: !!b.mine });

    if (!this.done && this.bestTier >= W.TIERS.length - 1) {
      this.done = true;
      this.onEvent('complete', { r: ball.r, eaten: this.eaten, time: this.time });
    }
    this.bury();
  };

  /* ---------- knocked loose ---------- */

  /* Ram something that will not move and part of what you are carrying comes
     off you.

     What comes off goes as the SQUARE of how far over the floor speed you
     were, because that is the energy you were carrying, and in proportion to
     how solidly the thing refused you - anything at twice your weight stops
     you dead, anything lighter only clips you. Under the floor speed nothing
     comes off whatever you hit, so pottering about is always free.

     THE PIECES ARE NOT DESTROYED. They scatter around you, blink for five
     seconds, and then they are food again. The real price of a bad smash is
     the ten seconds you spend picking yourself back up, which is a price you
     can pay. And the pieces are cut small enough to swallow at the size you
     have just been reduced TO - sized against the new radius, not the old
     one, or a big enough smash would leave a ring of debris you could only
     stare at. */
  /* `near` is how close you came to shifting it: the better of the two gate
     ratios, which are already worked out by the time this is called. Paying
     in proportion to (1 - near) is the forgiving part of the rule and the
     honest part at once - a hit that very nearly tipped a thing over barely
     scratches you, and only something that would not give an inch takes the
     lot. Mass alone cannot say that. */
  /* The three things that move with the ladder. All of them read bestTier,
     which is the highest rung you have actually swallowed - progress the
     player earned, not time served and not raw size, so sitting still does
     not harden the shop and a lucky swell does not either. */
  /* bestTier is -1 before you have swallowed anything, so every one of
     these clamps at BOTH ends: unclamped, the first few seconds ran a
     notch off the end of each curve - fractionally slower growth and a
     fractionally softer shop than the opening settings they are named
     for. Small, but it meant the numbers did not say what they claim. */
  function rung(of, by) {
    var p = of / by;
    if (p > 1) p = 1;
    if (p < 0) p = 0;
    return p;
  }
  /* The gravity a loose piece falls under: see SHARD_G. */
  World.prototype.shardG = function () {
    var k = this.ball.r / SHARD_R0;
    if (k < 1) k = 1;
    if (k > SHARD_G_MAX) k = SHARD_G_MAX;
    return SHARD_G * k;
  };

  World.prototype.shedFloor = function () {
    var p = rung(this.bestTier, SHED_EASE);
    return SHED_FLOOR_NEW + (SHED_FLOOR - SHED_FLOOR_NEW) * p;
  };
  World.prototype.toughNow = function (i) {
    var t = W.tierTough(i);
    if (t <= 0) return 0;
    return t * (1 + TOUGH_GAIN * rung(this.bestTier, W.RUNGS - 1));
  };
  World.prototype.growthNow = function () {
    var p = rung(this.bestTier, GROWTH_EASE);
    return GROWTH_EARLY + (GROWTH - GROWTH_EARLY) * p;
  };

  World.prototype.shedFraction = function (vn, near) {
    var base = this.baseTop();
    if (base < 1e-6) return 0;
    /* Severity is measured against the FLAT top speed, so 1.0 is a
       full-tilt run with no wind-up and 1.9 is a fully charged one.

       `stiff` is the other half of it and the one that keeps this fair: it
       is how close the thing came to giving way. Charge something that
       nearly toppled and you pay nothing, because you nearly had it; charge
       something that did not move a hair and you pay in full. */
    var severity = vn / base;
    var floor = this.shedFloor();
    if (severity <= floor) return 0;
    var stiff = 1 - (near > 1 ? 1 : (near < 0 ? 0 : near));
    if (stiff < 0.02) return 0;
    var over = (severity - floor) / (SHED_FULL - floor);
    if (over > 1) over = 1;
    var frac = (SHED_MIN + (SHED_K - SHED_MIN) * Math.pow(over, SHED_POW)) * stiff;
    return frac > SHED_CAP ? SHED_CAP : frac;
  };

  World.prototype.shed = function (b, vn, nx, nz, near) {
    var ball = this.ball, rng = this.rng;
    /* One knock at a time, then a moment to recover.

       Without this the rule eats itself: a smaller ball can shift less, so
       it is refused more often, so it sheds more, so it is smaller. Two
       runs in five ended a five-minute game at 42cm - having started at 35 -
       with 86% of all the volume they ever held lying on the floor behind
       them, shed across 59 separate knocks. The other three shed about 20
       times and lost essentially nothing. The difference was not skill or
       luck at one moment; it was a spiral, and a spiral needs a brake
       rather than a smaller number. */
    if (this.time - this.lastShed < SHED_GRACE) return 0;
    var frac = this.shedFraction(vn, near);
    if (frac <= 0.001 || ball.stuck.length === 0) return 0;

    var lost = ball.vol * frac;
    var dens = ball.mass / ball.vol;          // your average mix
    var newVol = ball.vol - lost;
    var newR = Math.pow(newVol * 3 / (4 * Math.PI), 1 / 3);

    /* as many bits as it takes for each to be a mouthful at the new size */
    var side = newR * ABSORB_SIZE * 0.82;
    var bits = Math.ceil(lost / Math.max(side * side * side, 1e-9));
    if (bits < 6) bits = 6;
    if (bits > SHED_MAX_BITS) bits = SHED_MAX_BITS;
    var bitVol = lost / bits;
    var h = Math.pow(bitVol, 1 / 3) * 0.5;

    this.takeVol(newVol / ball.vol);          // the swell sheds with you
    ball.vol = newVol;
    ball.mass = newVol * dens;
    ball.r = newR;
    ball.p[1] = newR * 0.95;
    ball.charge = 0;                          // and you lose all your run-up

    for (var i = 0; i < bits; i++) {
      /* take the colours off the outside, newest first: those are the ones
         you just put on, and they are the ones that fly */
      var top = ball.stuck.length ? ball.stuck[ball.stuck.length - 1] : null;
      var tier = top ? top.tier : (b.tier > 0 ? b.tier - 1 : 0);
      var skinOf = top ? top.skin : 0;
      if (ball.stuck.length > 1) ball.stuck.pop();

      /* Burst them off the BALL, in a ring, the way a hit scatters rings in
         Sonic: starting them a ball-and-a-half away read as sweets quietly
         appearing on the floor nearby rather than as something being
         knocked out of you. */
      var a = i * (M.TAU / bits) + rng.range(-0.18, 0.18);
      var d = ball.r * rng.range(0.5, 0.95);
      var px = ball.p[0] + Math.cos(a) * d;
      var pz = ball.p[2] + Math.sin(a) * d;

      var pc = this.take();
      pc.setBox(h, h, h, dens);
      M.set3(pc.p, px, h + ball.r * rng.range(0.55, 1.15), pz);
      M.set3(pc.lastP, pc.p[0], pc.p[1], pc.p[2]);
      M.qAxisAngle(pc.q, rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1),
        rng.range(0, M.TAU));
      M.qnorm(pc.q);
      pc.lastQ[0] = pc.q[0]; pc.lastQ[1] = pc.q[1];
      pc.lastQ[2] = pc.q[2]; pc.lastQ[3] = pc.q[3];

      /* Thrown mostly UP, and hard enough to be worth watching however
         slowly you were going: a floor under the launch speed means a
         scrape that only just crosses the line still fountains, instead of
         dribbling a few sweets out at walking pace. Gravity is 18, so this
         arcs over in about a second and a half. */
      var burst = vn * 0.45;
      var floorKick = this.baseTop() * 1.15;
      if (burst < floorKick) burst = floorKick;
      var out = burst * rng.range(0.40, 0.80);
      M.set3(pc.v,
        Math.cos(a) * out - nx * burst * 0.30,
        burst * rng.range(0.95, 1.45),
        Math.sin(a) * out - nz * burst * 0.30);
      M.set3(pc.w, rng.range(-20, 20), rng.range(-20, 20), rng.range(-20, 20));

      pc.tier = tier;
      pc.skin = skinOf;
      pc.piece = true;
      pc.gmul = this.shardG();
      pc.mine = true;
      pc.fallen = true;
      pc.live = true;
      pc.bump = 0;
      pc.flash = 1.9;        /* a bright pop on the way up */
      pc.cool = COOL;
      pc.rad = h * Math.SQRT2;
      pc.x0 = px; pc.z0 = pz;
      P.wake(pc);
      this.bodies.push(pc);
    }

    this.shedCount++;
    this.lastShed = this.time;
    this.shedVol += lost;
    this.onEvent('shed', {
      tier: b.tier, bits: bits, frac: frac,
      lostR: 1 - newR / Math.pow((newVol + lost) * 3 / (4 * Math.PI), 1 / 3)
    });
    this.bury();
    return bits;
  };

  /* ---------- breaking ---------- */

  /* Turn one brittle thing into a handful of shards and throw them.

     The shards are cut on the grid the crunch test costed, then each one is
     shrunk a little and turned at random, so what lands looks broken rather
     than diced. They are live rigid bodies from the first frame, so they
     bounce and tumble and settle through the same solver as anything that
     has been knocked over, and they come to rest small enough to hoover up -
     which is the whole point of the mechanic: one hit, then five or six
     mouthfuls. */
  var _pl = M.v3(), _pw = M.v3();

  World.prototype.shatter = function (parent, nx, nz, cr, vn) {
    var ball = this.ball, rng = this.rng;
    var n0 = cr.nx, n1 = cr.ny, n2 = cr.nz;
    var hx = parent.h[0] / n0, hy = parent.h[1] / n1, hz = parent.h[2] / n2;
    /* How hard the shards fly, from momentum rather than taste. The ball
       hands over M*vn and the pieces share it, so dv = M*vn/m_parent: a
       pane of candy glass bursts outwards, while a forty-metre tower the
       ball can only just crack settles almost straight down, which is both
       what the arithmetic says and what it should look like. Floored so
       there is always a visible scatter, capped so a very light thing does
       not get launched into orbit.

       Flat 0.6*vn for everything threw nine-metre chunks at eight metres a
       second and five of eight were still tumbling six seconds later. */
    this.spillFrom(parent, true);
    var share = ball.mass * vn / Math.max(parent.mass, 1e-6);
    var burst = Math.min(Math.max(share, vn * 0.12), vn * 0.9);
    /* and big chunks must not whirl like crumbs */
    var spinCap = Math.min(9, 4 / Math.max(hx, hy, hz));
    var gsh = this.shardG();
    var i, j, k, made = 0;

    for (i = 0; i < n0; i++) for (j = 0; j < n1; j++) for (k = 0; k < n2; k++) {
      _pl[0] = (2 * i + 1 - n0) * hx;
      _pl[1] = (2 * j + 1 - n1) * hy;
      _pl[2] = (2 * k + 1 - n2) * hz;
      M.qRot(_pw, parent.q, _pl);
      var px = parent.p[0] + _pw[0];
      var py = parent.p[1] + _pw[1];
      var pz = parent.p[2] + _pw[2];

      var sc = rng.range(0.72, 0.97);
      var ex = hx * sc, ey = hy * sc, ez = hz * sc;
      var b = this.take();
      b.setBox(ex, ey, ez, parent.density);
      var lift = Math.max(ex, ey, ez);

      /* floor is the shard's own half-height; never let it start underground */

      var sy0 = Math.max(lift, Math.max(0, py));

      M.set3(b.p, px, sy0, pz);

      M.set3(b.lastP, px, sy0, pz);
      M.qAxisAngle(b.q, rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1),
        rng.range(0, M.TAU));
      M.qnorm(b.q);
      b.lastQ[0] = b.q[0]; b.lastQ[1] = b.q[1];
      b.lastQ[2] = b.q[2]; b.lastQ[3] = b.q[3];

      /* thrown outwards from the ball, with a bias along the hit normal so
         the far side of the thing still goes away from you rather than
         through you */
      var dx = px - ball.p[0], dz = pz - ball.p[2];
      var dl = Math.sqrt(dx * dx + dz * dz) || 1;
      var ux = (dx / dl) * 0.62 + nx * 0.38;
      var uz = (dz / dl) * 0.62 + nz * 0.38;
      var ul = Math.sqrt(ux * ux + uz * uz) || 1;
      var sp = burst * rng.range(0.7, 1.45);
      M.set3(b.v, (ux / ul) * sp, burst * rng.range(0.35, 1.05), (uz / ul) * sp);
      M.set3(b.w, rng.range(-spinCap, spinCap), rng.range(-spinCap, spinCap),
        rng.range(-spinCap, spinCap));

      b.tier = parent.tier;
      b.piece = true;
      b.gmul = gsh;         // and it comes down rather than sailing away
      b.fallen = true;      // a shard is loose, so it is easier to pick up
      b.live = true;
        b.bump = 0;
      b.flash = 1;
      b.rad = Math.sqrt(ex * ex + ez * ez);
      b.x0 = px; b.z0 = pz;
      P.wake(b);
      this.bodies.push(b);
      made++;
    }

    /* Breaking it costs the ball the fracture energy. Smashing something
       cheap barely slows you; putting your shoulder through a gobstopper
       nearly stops you dead, and that is the same number the gate used to
       decide, spent rather than invented.

       BUT ONLY IF IT WAS BIGGER THAN YOU. The energy sum is honest and it
       is still the wrong feeling for the common case: a wafer a third of
       your width is a thing you drive through, and it was taking you down
       to half your speed and nearly half your charge because the gate it
       passed happened to be expensive. Under your own diameter you go
       through it and keep everything; over it, the arithmetic above is
       what it costs, unchanged. The things that stop you dead are the
       ones that refuse you, which is where stopping dead belongs. */
    var bsz = 2 * Math.max(parent.h[0], parent.h[1], parent.h[2]);
    if (bsz > 2 * ball.r) {
      var s0 = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
      if (s0 > 1e-6) {
        var ke = 0.5 * ball.mass * s0 * s0;
        var left = Math.max(ke * 0.25, ke - cr.need);
        var s1 = Math.sqrt(2 * left / ball.mass);
        ball.v[0] *= s1 / s0;
        ball.v[2] *= s1 / s0;
      }
      ball.charge *= 0.45;
    }
    this.crunched++;
    this.shards += made;
    /* `sz` is its width in ball diameters, which is the thing the cost
       rule above turns on and so the thing a tool has to be able to see. */
    this.onEvent('crunch', { tier: parent.tier, skin: parent.skin,
                             pieces: made, ratio: cr.ratio,
                             sz: bsz / (2 * ball.r) });
    return made;
  };

  /* Drop a piece once it is too small to be a bump worth drawing. */
  World.prototype.bury = function () {
    var ball = this.ball, s, i;
    for (i = ball.stuck.length - 1; i >= 0; i--) {
      s = ball.stuck[i];
      if (Math.max(s.hx, s.hy, s.hz) < ball.r * 0.028) ball.stuck.splice(i, 1);
    }

    /* A SPLAT IS NOT ANOTHER CRUMB.

       The list was trimmed oldest-first, full stop, and a handful of blobs
       cannot win a queue against five hundred sweets: measured in the
       browser, two geliton eaten in the first four seconds and not one
       splat left on the ball by the time you looked. Which makes the whole
       point of pouring it on pointless.

       So the splats keep a dozen places of their own, and the trim takes
       the sweets. They are still shed like anything else when you crash -
       what you are carrying comes off you, and that includes the sticky. */
    var gels = 0;
    for (i = ball.stuck.length - 1; i >= 0; i--) {
      if (!ball.stuck[i].gel) continue;
      gels++;
      if (gels > GEL_STUCK) ball.stuck.splice(i, 1);
    }
    i = 0;
    while (ball.stuck.length > MAX_STUCK && i < ball.stuck.length) {
      if (ball.stuck[i].gel) { i++; continue; }
      ball.stuck.splice(i, 1);
    }
    while (ball.stuck.length > MAX_STUCK) ball.stuck.shift();
  };

  /* ---------- the step ---------- */

  var _hit = { n: M.v3(), point: M.v3(), depth: 0 };
  var _t = {}, _cr = {};
  var _qt = M.quat();

  World.prototype.step = function (dt, input) {
    var ball = this.ball, i, b;
    this.time += dt;

    var ix = 0, iz = 0;
    if (input && (input.x || input.z)) {
      var m = Math.sqrt(input.x * input.x + input.z * input.z);
      ix = input.x; iz = input.z;
      if (m > 1) { ix /= m; iz /= m; }
    }

    /* Wind up by committing to a direction. How aligned the push is with
       where you are already going is the whole rule: dead straight builds,
       anything past side-on tears it down, and the two rates differ by six
       times so that momentum is slow to earn and quick to lose. */
    var vx0 = ball.v[0], vz0 = ball.v[2];
    var sp0 = Math.sqrt(vx0 * vx0 + vz0 * vz0);
    var push = Math.sqrt(ix * ix + iz * iz);
    if (push > 1e-6 && sp0 > ball.r * 0.3) {
      var align = (ix * vx0 + iz * vz0) / (push * sp0);
      var gain = (align - ALIGN_MIN) / (1 - ALIGN_MIN);
      if (gain < -1) gain = -1;
      /* A TURN IS NOT BEING OFF THE LINE; IT IS GETTING ONTO ONE.

         The gap between where you are pointing and where you are going is
         ninety degrees the instant you press left, and it closes over the
         next third of a second. Read as "off the line", that cost a
         wound-up ball more than half its momentum for one ordinary corner
         (measured: charge 1.00 -> 0.54 for a 90-degree turn held for a
         second and a half), which is the whole of "turning left or right
         while already moving straight shouldn't slow you down".

         So the tear-down asks a second question: is the gap CLOSING? While
         it is, you are mid-turn and the charge simply holds. Once it stops
         closing - you are fighting your own line, or pointing away from it
         - the drain comes back exactly as it was. Committing to a
         direction still means what it meant; arriving at one is free. */
      if (gain > 0) ball.charge += gain * CHARGE_UP * dt;
      else if (align <= this.lead + 1e-4) ball.charge += gain * CHARGE_DOWN * dt;
      this.lead = align;
    } else {
      ball.charge -= CHARGE_DOWN * 0.5 * dt;
      this.lead = -2;        /* the next frame of steering never counts as away */
    }
    if (ball.charge < 0) ball.charge = 0;
    else if (ball.charge > 1) ball.charge = 1;

    /* `zoneTop` is what the ground under you is doing to your top speed -
       waste and syrup hold it down, the inside of a tube lets it up - and
       `boost` is what the last slide you came off is still giving you. */
    if (this.boost > 0) { this.boost -= dt; if (this.boost < 0) this.boost = 0; }
    this.pushStep(dt, !!(input && input.push));
    var top = this.topSpeed() * this.zoneTop * this.boostMul();
    if (this.pushing) top *= PUSH_MUL;
    var k = 1 - Math.pow(RESPOND, dt);
    /* nothing to push against in mid-air */
    if (ball.h > 0.001) k *= AIR_GRIP;
    ball.v[0] += (ix * top - ball.v[0]) * k;
    ball.v[2] += (iz * top - ball.v[2]) * k;

    /* ---------- and the turn costs nothing ----------

       Steering is a lerp from where you are going toward where you are
       asking to go, and MIXING TWO VECTORS OF THE SAME LENGTH GIVES A
       SHORTER ONE. That is all the turn penalty ever was: at a quarter of
       the gap closed per frame, a square-on turn loses five per cent of
       the speed on the first frame alone, and measured from a settled
       straight run it cost 8% at 45 degrees, 21% at 60 and 49% at 90.
       Nobody chose those numbers; they fell out of the arithmetic of a
       lerp, and they are what "turning shouldn't slow you down" is about.

       So the lerp still picks the DIRECTION - same responsiveness, same
       feel - and the length is put back afterwards. It can only ever be
       put back to the speed you already had, and never above the top speed
       you are entitled to this frame, so this invents nothing: a slowing
       zone still slows you, a boost that has worn off still decays, and a
       wall cannot be leaned on for speed.

       A REVERSAL is not a turn, and still costs. Past square-on the
       restoration tapers away, so flipping end to end is the stop and the
       restart it ought to be. */
    if (push > 1e-6 && sp0 > 1e-6) {
      var lead = (ix * vx0 + iz * vz0) / (push * sp0);
      var hold = lead > 0 ? 1 : 1 + lead;        /* nothing at a dead reversal */
      if (hold > 0) {
        var want = (sp0 < top * push ? sp0 : top * push) * hold;
        var now = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
        if (now > 1e-9 && now < want) {
          var back = want / now;
          ball.v[0] *= back; ball.v[2] *= back;
        }
      }
    }

    ball.p[0] += ball.v[0] * dt;
    ball.p[2] += ball.v[2] * dt;
    /* slides, tubes, puddles, and up and down */
    this.zoneStep(dt);
    this.lakeStep(dt);
    /* sit it a touch into the ground: a ball bristling with crates reads as
       hovering if its core sphere is exactly tangent - and a touch further
       into a lake, so the water line cuts across you */
    ball.p[1] = ball.r * (0.95 - LAKE_SINK * this.lakeWet) + ball.h;

    /* rolling without slipping: the spin axis is horizontal and across the
       direction of travel, and omega is v/r */
    var sp = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
    if (sp > 1e-6) {
      var ang = (sp / ball.r) * dt;
      M.qAxisAngle(_qt, ball.v[2] / sp, 0, -ball.v[0] / sp, ang);
      M.qmul(ball.q, _qt, ball.q);
      M.qnorm(ball.q);
    }

    this.collide(dt);
    this.powerStep(dt);
    /* Seeded on the first step rather than in the constructor: placeGel
       asks the placement grid what is already there, and the grid does not
       exist until the world has been stepped once. */
    if (!this.gelSeeded) { this.gelSeeded = true; this.seedGel(); }
    this.gelStep(dt);

    /* Crossing a weight milestone is worth knowing about: it is the moment
       a whole rung of the shop turned into food. It was being worked out
       and never announced, so nothing marked it. */
    var mile = this.milestone();
    if (mile > this.mile) {
      var crossed = W.MILESTONES[mile - 1];
      this.mile = mile;
      this.onEvent('milestone', {
        n: mile, of: W.MILESTONES.length,
        name: crossed ? crossed.name : '', kg: crossed ? crossed.kg : 0
      });
    } else if (mile < this.mile) this.mile = mile;

    /* wedged? net travel over the window, not speed */
    if (++this.jamN >= JAM_FRAMES) {
      var jdx = ball.p[0] - this.jamX, jdz = ball.p[2] - this.jamZ;
      this.jammed = (jdx * jdx + jdz * jdz) <
        (ball.r * JAM_DIST) * (ball.r * JAM_DIST);
      this.jamN = 0;
      this.jamX = ball.p[0]; this.jamZ = ball.p[2];
    }

    this.live = 0;
    for (i = 0; i < this.bodies.length; i++) {
      b = this.bodies[i];
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 2.6);
      if (b.cool > 0) b.cool = Math.max(0, b.cool - dt);
      if (b.bump > 0) b.bump -= dt;
      /* the tally only counts refusals in a RUN. Its grace is longer than the
         0.6s bump window, so leaning on one thing keeps it alive while walking
         away from it clears it. */
      if (b.gt > 0) { b.gt -= dt; if (b.gt <= 0) b.grind = 0; }
      if (!b.live) continue;
      P.stepBody(b, dt);
      if (b.asleep) { b.live = false; }
      else this.live++;
    }
    for (i = 0; i < ball.stuck.length; i++) {
      if (ball.stuck[i].pop < 1) ball.stuck[i].pop = Math.min(1, ball.stuck[i].pop + dt * 5);
    }

    this.replenish(false);
  };


  /* ---------- holding the red button ---------- */

  World.prototype.pushStep = function (dt, on) {
    var ball = this.ball;
    this.pushing = 0;
    if (!on) { this.pushBank = 0; return; }
    var burn = ball.vol * PUSH_COST * dt;
    var floorV = this.startVol * PUSH_FLOOR;
    if (ball.vol - burn < floorV) burn = ball.vol - floorV;
    if (burn <= 0) return;                 /* spent: there is no more to give */

    var dens = ball.mass / ball.vol;
    this.takeVol((ball.vol - burn) / ball.vol);   // the swell burns with you
    ball.vol -= burn;
    ball.mass = ball.vol * dens;
    ball.r = Math.pow(ball.vol * 3 / (4 * Math.PI), 1 / 3);
    ball.p[1] = ball.r * 0.95 + ball.h;
    this.pushing = 1;
    this.burned += burn;

    /* and it goes out of the back as sugar */
    this.pushBank += burn;
    var each = ball.vol * PUSH_PUFF;
    while (each > 1e-12 && this.pushBank >= each) {
      this.pushBank -= each;
      this.puff(each, dens);
    }
  };

  /* One sweet, off the back of the ball, carrying the volume just spent.
     The colour is taken off your own outside, newest first, the way a
     shed does - what you are burning is what you rolled up. */
  World.prototype.puff = function (vol, dens) {
    var ball = this.ball, rng = this.rng;
    if (this.bodies.length > this.want * 1.9) return;   /* never at the cost of the shop */
    var h = Math.pow(vol, 1 / 3) * 0.5;
    var top = ball.stuck.length ? ball.stuck[ball.stuck.length - 1] : null;
    var sp = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
    var bx = sp > 1e-6 ? -ball.v[0] / sp : -1;
    var bz = sp > 1e-6 ? -ball.v[2] / sp : 0;
    var a = Math.atan2(bz, bx) + rng.range(-0.5, 0.5);
    var d = ball.r * rng.range(0.85, 1.05);
    var px = ball.p[0] + Math.cos(a) * d;
    var pz = ball.p[2] + Math.sin(a) * d;

    var pc = this.take();
    pc.setBox(h, h, h, dens);
    M.set3(pc.p, px, h + ball.r * 0.5, pz);
    M.set3(pc.lastP, pc.p[0], pc.p[1], pc.p[2]);
    M.qAxisAngle(pc.q, rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1),
      rng.range(0, M.TAU));
    M.qnorm(pc.q);
    pc.lastQ[0] = pc.q[0]; pc.lastQ[1] = pc.q[1];
    pc.lastQ[2] = pc.q[2]; pc.lastQ[3] = pc.q[3];
    var out = this.baseTop() * 0.5;
    M.set3(pc.v, Math.cos(a) * out, out * rng.range(0.5, 0.9), Math.sin(a) * out);
    M.set3(pc.w, rng.range(-14, 14), rng.range(-14, 14), rng.range(-14, 14));
    pc.tier = top ? top.tier : 0;
    pc.skin = top ? top.skin : 0;
    pc.piece = true;
    pc.gmul = this.shardG();
    pc.mine = true;
    pc.fallen = true;
    pc.live = true;
    pc.bump = 0;
    pc.flash = 1.2;
    pc.cool = COOL;
    pc.rad = h * Math.SQRT2;
    pc.x0 = px; pc.z0 = pz;
    P.wake(pc);
    this.bodies.push(pc);
  };

  World.prototype.collide = function (dt) {
    var ball = this.ball;
    var R = ball.r;
    var reach = R + 1e-3;
    /* Launched off a slide, you fly OVER whatever is shorter than you are
       high. Which is the whole point of the slide. */
    var floor = ball.h;

    for (var i = 0; i < this.bodies.length; i++) {
      var b = this.bodies[i];
      var dx = b.p[0] - ball.p[0], dz = b.p[2] - ball.p[2];
      var far = R + b.rad + Math.max(b.h[0], b.h[1], b.h[2]);
      if (dx * dx + dz * dz > far * far) continue;
      if (floor > 0.001 && b.p[1] + b.h[1] < floor) continue;
      if (!P.ballBox(b, ball.p, R, _hit)) continue;

      var nx = -_hit.n[0], ny = -_hit.n[1], nz = -_hit.n[2];  // ball -> box
      var hl = Math.sqrt(nx * nx + nz * nz);
      if (hl < 1e-6) { nx = 1; nz = 0; hl = 1; }
      var hnx = nx / hl, hnz = nz / hl;

      var vn = ball.v[0] * hnx + ball.v[2] * hnz;
      var shove = 0;

      if (this.canAbsorb(b)) {
        this.absorb(b, _hit.n[0], _hit.n[1], _hit.n[2]);
        this.bodies.splice(i, 1);
        if (this.pool.length < 256) this.pool.push(b);
        i--;
        continue;
      }

      if (b.live) {
        /* A body in the air used to be a ghost: the loop did the absorb test
           and then, finding it live, did nothing at all - so everything
           knocked loose, every shard off a cracked gobstopper and every
           sweet shed in a crash could be driven straight through until it
           settled. That is what "you can go through them until they land"
           was, and the ground around a demolition is exactly where it
           happened most.

           Collision is genuinely off for a reason - a free body is mid-fall
           and must not be stopped dead by a ball that will swallow it a
           moment later - so it is not switched on wholesale. Instead the
           ball KNOCKS IT AWAY: an ordinary two-body impulse along the
           contact normal, which costs the ball j/mass and the body j/mass.
           A shard a hundredth of your weight flies off and barely troubles
           you; a toppling tower you cannot lift shoves back hard. Nothing
           has to be special-cased, because the mass ratio already says what
           should happen. */
        var rvn = vn - (b.v[0] * hnx + b.v[2] * hnz);
        if (rvn > 0 && b.invMass > 0) {
          var jm = (1 + LIVE_BOUNCE) * rvn / (b.invMass + 1 / ball.mass);
          P.applyImpulse(b, hnx * jm, 0, hnz * jm,
            _hit.point[0], _hit.point[1], _hit.point[2]);
          P.wake(b);
          ball.v[0] -= hnx * (jm / ball.mass);
          ball.v[2] -= hnz * (jm / ball.mass);
          /* and part it from the ball, since it is the free one here */
          b.p[0] += hnx * _hit.depth;
          b.p[2] += hnz * _hit.depth;
        }
      } else {
        /* Brittle first: hard candy cracks rather than tips, and that is the
           whole material distinction the player gets to learn. */
        /* Shards are brittle too, so a building breaks into chunks that
           break into chunks - eight, then sixty-four. Good demolition, and
           a straight road to a thousand live bodies, so breaking stops while
           the street is already crowded. */
        var tough = (this.bodies.length < this.want * 1.6)
                   ? this.toughNow(b.tier) : 0;
        if (tough > 0) {
          /* too big to break at this gear, however hard you hit it - unless
             you are full of sugar crush, which is the whole point of it:
             everything goes, whatever its size and however gently you were
             rolling when you met it. */
          var bsz = 2 * Math.max(b.h[0], b.h[1], b.h[2]);
          if (this.pw[PW_CRUSH] > 0) {
            P.crunch(_cr, b, vn, ball.mass, this.pieceTarget(), tough);
            _cr.ratio = 1;
          } else if (bsz > this.breakSize()) _cr.ratio = 0;
          else P.crunch(_cr, b, vn, ball.mass, this.pieceTarget(), tough);
          if (_cr.ratio >= 1) {
            this.bodies.splice(i, 1);
            /* SHATTER FIRST, RECYCLE AFTER, and this is not tidiness.

               The parent went on the pool one line before shatter read
               it, so shatter's own first take() popped the parent back
               and used it as shard number one - overwriting the position
               and the rotation that the other twenty-six were still
               being measured from. They came out stacked inside each
               other: 68 overlapping pairs on a 3x3x3 break, the worst
               2.45m deep. The solver then has to get them apart in one
               step, which is the launch - "some very large items
               breaking still float over to space". Pushing it after is
               the whole fix: 68 overlaps becomes 0. */
            this.shatter(b, hnx, hnz, _cr, vn);
            if (this.pool.length < 256) this.pool.push(b);
            i--;
            continue;
          }
        }
        P.topple(_t, b, hnx, hnz, vn, R * 2, ball.mass);
        if (_t.ratio >= 1) {
          P.applyTopple(b, hnx, hnz, _t);
          this.toppled++;
          this.spillFrom(b, false);
          this.onEvent('topple', { tier: b.tier, ratio: _t.ratio });
        } else if (b.bump <= 0) {
          /* once per bump, not once per frame of leaning on it: resting
             against a wall was counting as hundreds of separate collisions */
          /* Leaning on something for three quarters of a second with
             nowhere to go shifts it. A single blow is an impulse and the
             gate rightly refuses it; steady pressure is a different thing,
             and this is the only way out of a pocket of immovable sweets. */
          b.grind++; b.gt = 1.2;
          if (this.jammed || b.grind >= GRIND_N) {
            P.topple(_t, b, hnx, hnz, Math.max(vn, this.baseTop()), R * 2,
              ball.mass * 40);
            if (_t.ratio >= 1) {
              P.applyTopple(b, hnx, hnz, _t);
              this.toppled++;
              this.spillFrom(b, false);
              this.freed++;
              this.jammed = false;
              this.jamN = 0;
              b.grind = 0; b.gt = 0;
              this.onEvent('topple', { tier: b.tier, ratio: _t.ratio, freed: true });
              continue;
            }
            /* It would not budge even to forty times your weight, so stop
               asking it to. A landmark is MEANT to be immovable; the thing
               that must give way is you.

               Without this there is a deadlock with no way out at all, and
               the audit found it: pinned against a chocolate block eight
               times your diameter at 0.06 radii a second for ten seconds
               straight. You need speed to earn a higher gear, you need the
               gear to break something that big, and the block is precisely
               what is denying you the speed. Two of four runs ended in that
               corner. Shoving YOU off the face always works, needs nothing
               from the obstacle, and reads as the bounce a player expects. */
            if (b.grind >= GRIND_N) {
              /* Queued, not applied. The glance below SETS the velocity
                 along the face, so a kick applied here was wiped out in the
                 same frame - which is why the ball still sat in the corner
                 with four bounces to its name and seven tenths of a radius
                 to show for them. It is added after the glance instead. */
              shove = this.baseTop() * JAM_KICK;
              ball.charge = 0;
              this.jammed = false;
              this.jamN = 0;
              this.jamX = ball.p[0]; this.jamZ = ball.p[2];
              b.grind = 0; b.gt = 0;
              this.bounced++;
              /* and the kick is on top of the bounce below, not instead */
              this.onEvent('bounce', { tier: b.tier });
            }
          }
          b.bump = 0.6;
          this.blocked++;
          /* which way is OUT of the thing that just refused you, and when.
             The headless driver in tools/audit.js needs it to behave like
             someone who can see the wall; nothing in the game reads it. */
          this.blockX = -hnx; this.blockZ = -hnz; this.blockAt = this.time;
          this.onEvent('blocked', {
            tier: b.tier, skin: b.skin, ratio: _t.ratio,
            /* how hard you hit it, in flat top speeds: a graze and a
               full-tilt crash both used to make the same noise */
            sev: vn / Math.max(this.baseTop(), 1e-6),
            brittle: tough > 0, crunchRatio: tough > 0 ? _cr.ratio : 0
          });
          /* only a REFUSAL costs you. Toppling it or cracking it open are
             successes and are paid for in speed already. */
          /* the ball just got smaller, so the radius this loop cached for
             the remaining bodies is stale */
          var near = Math.max(_t.ratio || 0, tough > 0 ? (_cr.ratio || 0) : 0);
          if (this.pw[PW_CRUSH] === 0 && this.shed(b, vn, hnx, hnz, near)) R = ball.r;
        }
      }

      /* What it feels like to be refused. The reasoning is below, with the
         arithmetic it is made of. */
      if (!b.live) {
        ball.p[0] -= hnx * _hit.depth;
        ball.p[2] -= hnz * _hit.depth;
        if (vn > 0) {
          /* ONE IMPULSE, SHARED, and then the skid.

             The sweet is not live - it is sitting on the floor and the
             topple test has already said it will not go over - but "not
             live" was being read as "infinitely heavy and bolted down",
             which is why your inward speed simply vanished and the only
             sign anything had happened was a cosmetic wobble on the thing
             you hit. Both halves were wrong and they are one fix.

             j = (1 + e) * vn / (1/M + 1/m) is the ordinary two-body
             impulse, the same line the live branch above uses. It costs
             you j/m, which for anything much heavier than you works out at
             (1+e)*vn and so turns your inward vn into an outward e*vn: you
             bounce. It gives the sweet j/M, and the sweet spends that
             sliding on the floor, so friction stops it after
             (j/M)^2 / (2*mu*g). The mass ratio appears squared there, which
             is what makes this behave without a single size test in it.

             The skid is still here and still does its old job. Deleting
             the inward part and leaving it at that is what a wall does to
             a crate, not what it does to a ball, and it also made the one
             unwinnable position in the game: hold a direction into a
             landmark too big to break and your speed went to nothing every
             frame for as long as you held it. The audit sat in exactly that
             corner - ten seconds against a chocolate block eight times the
             ball's diameter, mean speed 0.35 radii a second, net travel
             ZERO. Now a head-on hit throws you back AND skids you along the
             face, and anything off-centre barely notices the wall.

             AND NONE OF IT CAN SPEED YOU UP. An early version bolted a
             sideways push onto what was left and ran the ball at 6.1 radii
             a second against a top speed of 5.0 - a wall that paid you to
             lean on it. The bounce and the skid are perpendicular, so what
             they make together is sqrt(out^2 + along^2), and the skid is
             clamped to whatever room that leaves under the speed you
             arrived with. */
          var gsp = Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]);
          var jm = (1 + REFUSE_BOUNCE) * vn / (b.invMass + 1 / ball.mass);

          /* ---- its half: shoved along the floor until friction wins ---- */
          var bv = jm * b.invMass;
          var slide = bv * bv / (2 * SHOVE_MU * P.GRAVITY);
          var smax = R * SHOVE_MAX;
          /* and never more than half its own footprint in one blow, so a
             shove can never put it inside its neighbour */
          var foot = Math.min(b.h[0], b.h[2]) * 0.5;
          if (smax > foot) smax = foot;
          if (slide > smax) slide = smax;
          b.p[0] += hnx * slide;
          b.p[2] += hnz * slide;
          b.lastP[0] += hnx * slide;
          b.lastP[2] += hnz * slide;

          /* ---- your half: straight back out, plus the skid ---- */
          var out = jm / ball.mass - vn;      // >= 0: speed away from the face
          if (out < 0) out = 0;
          ball.v[0] -= hnx * vn;              // the inward part is spent
          ball.v[2] -= hnz * vn;
          var gtx = -hnz, gtz = hnx;
          var gvt = ball.v[0] * gtx + ball.v[2] * gtz;
          var gs = gvt < 0 ? -1 : 1;
          var gw = Math.abs(gvt);
          if (gw < gsp * GLANCE) gw = gsp * GLANCE;   // a square-on hit still skids
          if (out > gsp) out = gsp;                   // never faster than you came,
          var room = gsp * gsp - out * out;           // and the two together
          room = room > 0 ? Math.sqrt(room) : 0;      // obey the same ceiling
          if (gw > room) gw = room;
          ball.v[0] = gtx * gs * gw - hnx * out;
          ball.v[2] = gtz * gs * gw - hnz * out;
        }
        /* and only now the shove off the face, where nothing above can
           undo it. hn runs from the ball INTO the body, so out is -hn. */
        if (shove > 0) {
          ball.v[0] -= hnx * shove;
          ball.v[2] -= hnz * shove;
        }
      }
    }
  };

  World.prototype.stats = function () {
    var ball = this.ball;
    return {
      r: ball.r, mass: ball.mass, vol: ball.vol,
      eaten: this.eaten, toppled: this.toppled, crunched: this.crunched,
      shards: this.shards, blocked: this.blocked,
      shedCount: this.shedCount, shedVol: this.shedVol, charge: ball.charge,
      freed: this.freed,
      bounced: this.bounced,
      powers: this.powers.length, pw: this.pw, gotPower: this.gotPower,
      stuck: ball.stuck.length, bodies: this.bodies.length, live: this.live,
      spawned: this.spawned, culled: this.culled, bestTier: this.bestTier,
      time: this.time, done: this.done,
      speed: Math.sqrt(ball.v[0] * ball.v[0] + ball.v[2] * ball.v[2]),
      topSpeed: ball.r * SPEED_R,
      gear: this.gear() + 1, breakSize: this.breakSize(),
      milestone: this.milestone(),
      zones: this.zones.length, zoneEat: this.zoneEat,
      zoneBarge: this.zoneBarge,
      sticking: this.sticking, airN: this.airN,
      height: ball.h, evicted: this.evicted,
      onRamp: this.onRamp, inTube: this.inTube, zoneTop: this.zoneTop,
      pushing: this.pushing, burned: this.burned
    };
  };

  W.World = World;
  W.tune = function (key, v) {
    if (key === 'density') DENSITY = v;
    else if (key === 'viewR') VIEW_R = v;
    else if (key === 'firstFill') FIRST_FILL = v;
    else if (key === 'glance') GLANCE = v;
    else if (key === 'liveBounce') LIVE_BOUNCE = v;
    else if (key === 'shedK') SHED_K = v;
    else if (key === 'shedFloor') SHED_FLOOR = v;
    else if (key === 'shedMin') SHED_MIN = v;
    else if (key === 'shedPow') SHED_POW = v;
    else if (key === 'shedGrace') SHED_GRACE = v;
    else if (key === 'drawPad') { DRAW_PAD = v; SPAWN_IN = v + 0.05; SPAWN_PAD = v + 0.40; CULL_PAD = v + 1.00; }
    else if (key === 'refuseBounce') REFUSE_BOUNCE = v;
    else if (key === 'tryPerFrame') TRY_PER_FRAME = v;
    else if (key === 'ringTries') RING_TRIES = v;
    else if (key === 'lakeWant') LAKE_WANT = v;
    else if (key === 'lakeLo') LAKE_LO = v;
    else if (key === 'lakeHi') LAKE_HI = v;
    else if (key === 'lakeFeed') LAKE_FEED = v;
    else if (key === 'lakeTop') LAKE_TOP = v;
    else if (key === 'ringArc') RING_ARC = v;
    else if (key === 'farPad') FAR_PAD = v;
    else if (key === 'farDens') FAR_DENS = v;
    else if (key === 'farTries') FAR_TRIES = v;
    else if (key === 'fillHold') FILL_HOLD = v;
    else if (key === 'fillIdle') FILL_IDLE = v;
    else if (key === 'fillThin') FILL_THIN = v;
    else if (key === 'fillGiveUp') FILL_GIVE_UP = v;
    else if (key === 'spawnPad') SPAWN_PAD = v;
    else if (key === 'cullPad') CULL_PAD = v;
    else if (key === 'pushMul') PUSH_MUL = v;
    else if (key === 'pushCost') PUSH_COST = v;
    else if (key === 'tubeMouth') TUBE_MOUTH = v;
    else if (key === 'tubeFit') TUBE_FIT = v;
    else if (key === 'rampClimb') RAMP_CLIMB = v;
    else if (key === 'growth') { GROWTH = v; }
    else if (key === 'breakAt') { BREAK_AT = v; W.BREAK_AT = v; }
    else if (key === 'obstShare') OBST_SHARE = v;
    else if (key === 'brittleShare') BRITTLE_SHARE = v;
    else if (key === 'obstBias') OBST_BIAS = v;
    else if (key === 'bigCount') BIG_COUNT = v;
    else if (key === 'speed') SPEED_R = v;
    else if (key === 'absorbSize') ABSORB_SIZE = v;
    else if (key === 'absorbMass') ABSORB_MASS = v;
  };
  W.drawPad = function () { return DRAW_PAD; };
  W.farPad = function () { return FAR_PAD; };
  W.ZONE_GOO = ZONE_GOO; W.ZONE_SYRUP = ZONE_SYRUP;
  W.ZONE_RAMP = ZONE_RAMP; W.ZONE_TUBE = ZONE_TUBE;
  W.zoneVol = zoneVol;

  W.get = function () {
    return { density: DENSITY, speed: SPEED_R, absorbSize: ABSORB_SIZE,
             absorbMass: ABSORB_MASS, viewR: VIEW_R,
             obstShare: OBST_SHARE, bigCount: BIG_COUNT, growth: GROWTH };
  };

  global.RW = W;
})(typeof window !== 'undefined' ? window : globalThis);
