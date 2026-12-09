// 2D pinball physics on the table plane.
// Coordinates: x in [-100, 100] (width), y in [0, 340] (length, 0 = drain end).

export const TABLE = {
  width: 200,
  length: 340,
  ballRadius: 7,
  gravity: 260, // units/s^2 pulling toward y = 0
};

const WALL_R = 2.5; // visual/physical thickness of walls

function arcSegments(cx, cy, radius, a0, a1, count) {
  const segs = [];
  for (let i = 0; i < count; i++) {
    const t0 = a0 + ((a1 - a0) * i) / count;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / count;
    segs.push({
      ax: cx + radius * Math.cos(t0),
      ay: cy + radius * Math.sin(t0),
      bx: cx + radius * Math.cos(t1),
      by: cy + radius * Math.sin(t1),
      e: 0.55,
      kind: "wall",
    });
  }
  return segs;
}

function makeWalls() {
  const walls = [];
  const add = (ax, ay, bx, by, kind = "wall", e = 0.55) =>
    walls.push({ ax, ay, bx, by, e, kind });

  // Outer boundary: right wall, top arc, left wall
  add(100, 0, 100, 240); // right outer wall (launch lane outer edge)
  walls.push(...arcSegments(0, 240, 100, 0, Math.PI, 18)); // top arc
  add(-100, 240, -100, 90); // left wall

  // Bottom funnels guiding the ball to the flippers. Each funnel terminates
  // exactly at its flipper pivot so the ball feeds onto the flipper instead of
  // wedging in the gap between funnel end and pivot.
  add(-100, 90, -48, 52); // left diagonal -> left pivot
  add(76, 90, 48, 52); // right diagonal -> right pivot

  // Launch lane inner wall (kept low so the plunger can send the ball over it)
  add(76, 0, 76, 150);

  // Plunger floor at the bottom of the launch lane
  add(76, 22, 100, 22);

  // Orbit ramp: a curved rail above the playfield that catches the launched
  // ball and carries it over the top, depositing it into the left playfield.
  walls.push(
    ...arcSegments(20, 250, 72, (-30 * Math.PI) / 180, (150 * Math.PI) / 180, 14),
  );

  // Slingshot triangles: kicker face + back face flush with the side wall.
  // The funnels share the corner points so no wedges can trap the ball.
  add(-100, 130, -62, 90, "sling", 0.4); // left kicker
  add(-62, 90, -100, 90); // left back/bottom
  add(76, 130, 38, 90, "sling", 0.4); // right kicker
  add(38, 90, 76, 90); // right back/bottom

  return walls;
}

function makeBumpers() {
  return [
    { x: -38, y: 196, r: 15, kick: 330, score: 100, flash: 0, color: 0x00ffff },
    { x: 22, y: 214, r: 15, kick: 330, score: 100, flash: 0, color: 0xff00ff },
    { x: -8, y: 158, r: 15, kick: 330, score: 100, flash: 0, color: 0xffff00 },
  ];
}

// Static round posts. The ball can never balance on a post (gravity rolls it
// off the curved top), so they're safe to scatter around the playfield.
function makePosts() {
  return [
    { x: -72, y: 176, r: 5, e: 0.7, flash: 0, score: 25 },
    { x: 50, y: 186, r: 5, e: 0.7, flash: 0, score: 25 },
    { x: -26, y: 128, r: 5, e: 0.7, flash: 0, score: 25 },
    { x: 34, y: 134, r: 5, e: 0.7, flash: 0, score: 25 },
  ];
}

// Rollover lanes: flat sensor bands near the top of the playfield. The ball
// rolls over them and they light up; no collision, so they can't trap it.
// Light all of them for a bonus, then they reset.
function makeLanes() {
  return [-46, 0, 46].map((x, i) => ({
    x,
    y: 233,
    r: 13,
    lit: false,
    flash: 0,
    index: i,
  }));
}

// Spinner: a wheel the ball spins through. Sensor only (no solid collision)
// so the ball is never caught on it; it just scores and the wheel spins.
function makeSpinner() {
  return { x: 62, y: 202, r: 11, angle: 0, spin: 0, flash: 0, wasIn: false };
}

function makeTargets() {
  // Row of 5 drop targets across the upper playfield (kept clear of the orbit
  // ramp, which sweeps above this band).
  //
  // Each plate is tilted ~20 degrees and the gaps between plates are wide
  // enough for the ball to pass through. That way the ball can never come to
  // rest on a plate (gravity rolls it off the low end) or wedge in a gap
  // (it falls through) — the old flat plates let the ball park on top.
  const targets = [];
  for (let i = 0; i < 5; i++) {
    const x = -88 + i * 36;
    targets.push({
      ax: x,
      ay: 253,
      bx: x + 16,
      by: 247,
      e: 0.5,
      kind: "target",
      lit: false,
      flash: 0,
      index: i,
    });
  }
  return targets;
}

function makeFlippers() {
  return [
    {
      pivot: { x: -48, y: 52 },
      length: 40,
      radius: 5,
      restAngle: (-32 * Math.PI) / 180,
      activeAngle: (28 * Math.PI) / 180,
      angle: (-32 * Math.PI) / 180,
      angVel: 0,
      active: false,
      side: "left",
    },
    {
      pivot: { x: 48, y: 52 },
      length: 40,
      radius: 5,
      restAngle: (212 * Math.PI) / 180,
      activeAngle: (152 * Math.PI) / 180,
      angle: (212 * Math.PI) / 180,
      angVel: 0,
      active: false,
      side: "right",
    },
  ];
}

export class Physics {
  constructor() {
    this.walls = makeWalls();
    this.targets = makeTargets();
    this.bumpers = makeBumpers();
    this.posts = makePosts();
    this.lanes = makeLanes();
    this.spinner = makeSpinner();
    this.flippers = makeFlippers();
    this.ball = { x: 88, y: 34, vx: 0, vy: 0 };
    this.ballInLane = true;
    this.events = []; // scored/hit events for this step, consumed by the game
    this.resetBall();
  }

  resetBall() {
    this.ball.x = 88;
    this.ball.y = 34;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ballInLane = true;
  }

  setFlipper(side, active) {
    const f = this.flippers.find((fl) => fl.side === side);
    if (f) f.active = active;
  }

  launch(power) {
    // power in [0, 1]; the velocity range is tuned so every launch clears the
    // lane and rides the orbit ramp into the playfield — power controls how
    // hard the ball enters play.
    if (!this.ballInLane) return false;
    this.ball.vy = 410 + power * 100;
    this.ball.vx = 0;
    this.ballInLane = false;
    return true;
  }

  step(dt) {
    this.events.length = 0;
    const SUB = 6;
    const h = dt / SUB;
    for (let i = 0; i < SUB; i++) this.substep(h);
  }

  substep(h) {
    const b = this.ball;

    // Flipper animation
    for (const f of this.flippers) {
      const target = f.active ? f.activeAngle : f.restAngle;
      const speed = f.active ? 22 : 13; // rad/s
      const diff = target - f.angle;
      const maxStep = speed * h;
      const prev = f.angle;
      if (Math.abs(diff) <= maxStep) f.angle = target;
      else f.angle += Math.sign(diff) * maxStep;
      f.angVel = (f.angle - prev) / h;
    }

    if (this.ballInLane) {
      // Ball rests on the plunger; keep it pinned unless launched
      b.vx = 0;
      b.vy = 0;
      return;
    }

    // Gravity + mild damping
    b.vy -= TABLE.gravity * h;
    const damp = 1 - 0.06 * h;
    b.vx *= damp;
    b.vy *= damp;

    // Clamp extreme speeds
    const sp = Math.hypot(b.vx, b.vy);
    const MAX_SP = 900;
    if (sp > MAX_SP) {
      b.vx = (b.vx / sp) * MAX_SP;
      b.vy = (b.vy / sp) * MAX_SP;
    }

    b.x += b.vx * h;
    b.y += b.vy * h;

    this.collideWalls();
    this.collideTargets();
    this.collideBumpers();
    this.collidePosts();
    this.collideFlippers();
    this.checkLanes();
    this.checkSpinner();

    // Ball fell back down the launch lane: snap it onto the plunger
    if (!this.ballInLane && b.x > 78 && b.y < 33) {
      this.resetBall();
    }
  }

  // Closest point on segment ab to point p; returns {cx, cy, t}
  static closestOnSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return { cx: ax + dx * t, cy: ay + dy * t, t };
  }

  collideWalls() {
    const b = this.ball;
    const all = this.walls;
    for (let i = 0; i < all.length; i++) {
      const w = all[i];
      if (w.kind === "gate") {
        // One-way: only blocks balls on the playfield side moving toward the lane
        if (b.x > 78) continue;
      }
      const { cx, cy } = Physics.closestOnSegment(b.x, b.y, w.ax, w.ay, w.bx, w.by);
      let nx = b.x - cx;
      let ny = b.y - cy;
      const dist = Math.hypot(nx, ny);
      const minDist = TABLE.ballRadius + WALL_R;
      if (dist >= minDist || dist === 0) continue;
      nx /= dist;
      ny /= dist;
      // Push out
      b.x = cx + nx * minDist;
      b.y = cy + ny * minDist;
      // Reflect velocity along normal
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + w.e) * vn * nx;
        b.vy -= (1 + w.e) * vn * ny;
        // Tangential scrub
        b.vx *= 0.995;
        b.vy *= 0.995;
      }
      if (w.kind === "sling") {
        // Slingshot kick
        const kick = 300;
        b.vx = nx * kick + b.vx * 0.35;
        b.vy = ny * kick + b.vy * 0.35;
        this.events.push({ type: "sling", score: 25, x: cx, y: cy });
      }
    }
  }

  collideTargets() {
    const b = this.ball;
    for (const t of this.targets) {
      const { cx, cy } = Physics.closestOnSegment(b.x, b.y, t.ax, t.ay, t.bx, t.by);
      let nx = b.x - cx;
      let ny = b.y - cy;
      const dist = Math.hypot(nx, ny);
      const minDist = TABLE.ballRadius + 3;
      if (dist >= minDist || dist === 0) continue;
      nx /= dist;
      ny /= dist;
      b.x = cx + nx * minDist;
      b.y = cy + ny * minDist;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + t.e) * vn * nx;
        b.vy -= (1 + t.e) * vn * ny;
      }
      if (!t.lit) {
        t.lit = true;
        t.flash = 0.3;
        this.events.push({ type: "target", score: 500, x: cx, y: cy, index: t.index });
      }
    }
  }

  collideBumpers() {
    const b = this.ball;
    for (const bp of this.bumpers) {
      let nx = b.x - bp.x;
      let ny = b.y - bp.y;
      const dist = Math.hypot(nx, ny);
      const minDist = TABLE.ballRadius + bp.r + 3;
      if (dist >= minDist || dist === 0) continue;
      nx /= dist;
      ny /= dist;
      b.x = bp.x + nx * minDist;
      b.y = bp.y + ny * minDist;
      // Kick the ball away from the bumper
      b.vx = nx * bp.kick;
      b.vy = ny * bp.kick;
      bp.flash = 0.25;
      this.events.push({ type: "bumper", score: bp.score, x: bp.x, y: bp.y });
    }
  }

  // Posts are solid but passive: the ball bounces off them with restitution
  // and keeps its momentum, unlike a bumper which re-kicks at a fixed speed.
  collidePosts() {
    const b = this.ball;
    for (const p of this.posts) {
      let nx = b.x - p.x;
      let ny = b.y - p.y;
      const dist = Math.hypot(nx, ny);
      const minDist = TABLE.ballRadius + p.r;
      if (dist >= minDist || dist === 0) continue;
      nx /= dist;
      ny /= dist;
      b.x = p.x + nx * minDist;
      b.y = p.y + ny * minDist;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + p.e) * vn * nx;
        b.vy -= (1 + p.e) * vn * ny;
        p.flash = 0.2;
        this.events.push({ type: "post", score: p.score, x: p.x, y: p.y });
      }
    }
  }

  // Rollover lanes are sensors: the ball rolls straight over them. Only an
  // unlit lane fires, so one pass lights it once.
  checkLanes() {
    const b = this.ball;
    for (const lane of this.lanes) {
      if (lane.lit) continue;
      const dist = Math.hypot(b.x - lane.x, b.y - lane.y);
      if (dist < lane.r) {
        lane.lit = true;
        lane.flash = 0.35;
        this.events.push({
          type: "lane",
          score: 150,
          x: lane.x,
          y: lane.y,
          index: lane.index,
        });
      }
    }
  }

  // Spinner is a sensor too. It fires on entry (not every substep) so a single
  // pass scores once, then the wheel keeps spinning down on its own.
  checkSpinner() {
    const b = this.ball;
    const s = this.spinner;
    const inside = Math.hypot(b.x - s.x, b.y - s.y) < s.r;
    if (inside && !s.wasIn) {
      s.spin = 14;
      s.flash = 0.35;
      this.events.push({ type: "spinner", score: 250, x: s.x, y: s.y });
    }
    s.wasIn = inside;
  }

  collideFlippers() {
    const b = this.ball;
    for (const f of this.flippers) {
      const tipX = f.pivot.x + f.length * Math.cos(f.angle);
      const tipY = f.pivot.y + f.length * Math.sin(f.angle);
      const { cx, cy } = Physics.closestOnSegment(
        b.x,
        b.y,
        f.pivot.x,
        f.pivot.y,
        tipX,
        tipY,
      );
      let nx = b.x - cx;
      let ny = b.y - cy;
      const dist = Math.hypot(nx, ny);
      const minDist = TABLE.ballRadius + f.radius;
      if (dist >= minDist || dist === 0) continue;
      nx /= dist;
      ny /= dist;
      b.x = cx + nx * minDist;
      b.y = cy + ny * minDist;

      // Surface velocity of the flipper at the contact point
      const rx = cx - f.pivot.x;
      const ry = cy - f.pivot.y;
      const surfVx = -f.angVel * ry;
      const surfVy = f.angVel * rx;

      // Reflect the ball's velocity relative to the flipper surface
      const relVx = b.vx - surfVx;
      const relVy = b.vy - surfVy;
      const vn = relVx * nx + relVy * ny;
      if (vn < 0) {
        const e = 0.75;
        b.vx = surfVx + relVx - (1 + e) * vn * nx;
        b.vy = surfVy + relVy - (1 + e) * vn * ny;
        this.events.push({ type: "flipper", score: 0, x: cx, y: cy });
      }
    }
  }

  // Returns true if the ball drained (fell past the flippers)
  checkDrain() {
    if (!this.ballInLane && this.ball.x < 76 && this.ball.y < 16) {
      this.resetBall();
      return true;
    }
    return false;
  }

  // True when the ball is resting against a flipper (a deliberate "cradle"),
  // so stuck-detection doesn't fire on a held flipper.
  nearFlipper() {
    const b = this.ball;
    for (const f of this.flippers) {
      const tipX = f.pivot.x + f.length * Math.cos(f.angle);
      const tipY = f.pivot.y + f.length * Math.sin(f.angle);
      const { cx, cy } = Physics.closestOnSegment(
        b.x,
        b.y,
        f.pivot.x,
        f.pivot.y,
        tipX,
        tipY,
      );
      if (Math.hypot(b.x - cx, b.y - cy) < TABLE.ballRadius + f.radius + 2) return true;
    }
    return false;
  }
}
