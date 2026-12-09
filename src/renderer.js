// Three.js renderer: flat-shaded neon 3D table rendered at low internal
// resolution and upscaled with CSS `image-rendering: pixelated` for the
// 8-bit look. Bloom adds the neon glow.

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { TABLE } from "./physics.js";

const PIXEL = 3; // downscale factor for the chunky 8-bit look

// physics (x, y) -> world (x, z); z = TABLE.length/2 - y so the drain end is
// near the camera and the table is centred on the origin.
const toWorld = (x, y) => ({ x, z: TABLE.length / 2 - y });

// The camera sits on a fixed pitch and we solve for the distance that makes
// the whole table fit the viewport. A steeper pitch than the old ~38° means
// the playfield reads as a surface you can see across, instead of a thin
// foreshortened band — which is what wasted the portrait phone's height.
const CAM_FOV = 54;
const CAM_PITCH = (63 * Math.PI) / 180; // degrees below horizontal
const CAM_MARGIN = 0.95; // leave a small breathing room around the table
const TABLE_PAD = 6; // world units of padding counted as "table"

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05010f);
    // Fog only fades the far starfield/grid; the table itself sits well
    // inside the near plane of the fog at the new framing distance.
    this.scene.fog = new THREE.Fog(0x05010f, 900, 1900);

    this.camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 1, 4000);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 1.1, 0.7, 0.15);
    this.composer.addPass(this.bloom);

    this.meshes = {}; // named references for per-frame updates
    this._buildStars();
    this._buildTable();

    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  _mat(color) {
    return new THREE.MeshBasicMaterial({ color });
  }

  _buildStars() {
    const geo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 400; i++) {
      pts.push(
        (Math.random() - 0.5) * 1400,
        80 + Math.random() * 500,
        -200 - Math.random() * 600,
      );
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x8888ff,
      size: 3,
      sizeAttenuation: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  _buildTable() {
    // Neon grid floor stretching beyond the table (synthwave vibe)
    const grid = new THREE.GridHelper(1600, 64, 0xff00ff, 0x220a33);
    grid.position.y = -2;
    this.scene.add(grid);

    // Playfield surface
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE.width, TABLE.length),
      this._mat(0x0a0420),
    );
    field.rotation.x = -Math.PI / 2;
    field.position.set(0, 0, 0);
    this.scene.add(field);

    // Neon border around the playfield
    const borderGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(TABLE.width + 8, 2, TABLE.length + 8),
    );
    const borderLine = new THREE.LineSegments(
      borderGeo,
      new THREE.LineBasicMaterial({ color: 0x00ffff }),
    );
    borderLine.position.y = 1;
    this.scene.add(borderLine);

    // Launch lane floor stripe
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(24, 236), this._mat(0x120833));
    lane.rotation.x = -Math.PI / 2;
    const lanePos = toWorld(88, 118);
    lane.position.set(lanePos.x, 0.5, lanePos.z);
    this.scene.add(lane);
  }

  // Build wall boxes, bumpers, targets, flippers, ball, plunger from physics data
  buildFromPhysics(physics) {
    const group = new THREE.Group();
    this.scene.add(group);

    // Walls
    const wallGroup = new THREE.Group();
    for (const w of physics.walls) {
      if (w.kind === "target") continue;
      const len = Math.hypot(w.bx - w.ax, w.by - w.ay);
      const color =
        w.kind === "sling" ? 0xffff00 : w.kind === "gate" ? 0xff00ff : 0x00ffff;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, 14, 5), this._mat(color));
      const mid = toWorld((w.ax + w.bx) / 2, (w.ay + w.by) / 2);
      mesh.position.set(mid.x, 7, mid.z);
      // physics angle -> rotation around Y (z is mirrored, so negate)
      mesh.rotation.y = Math.atan2(w.by - w.ay, w.bx - w.ax);
      wallGroup.add(mesh);
    }
    this.scene.add(wallGroup);

    // Bumpers: cylinder body + bright cap
    this.meshes.bumpers = physics.bumpers.map((bp) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(bp.r, bp.r, 16, 12),
        this._mat(0x1a0a33),
      );
      body.position.y = 8;
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(bp.r * 0.7, bp.r * 0.7, 4, 12),
        this._mat(bp.color),
      );
      cap.position.y = 18;
      g.add(body, cap);
      const pos = toWorld(bp.x, bp.y);
      g.position.set(pos.x, 0, pos.z);
      this.scene.add(g);
      return { group: g, cap };
    });

    // Targets
    this.meshes.targets = physics.targets.map((t) => {
      const len = Math.hypot(t.bx - t.ax, t.by - t.ay);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(len, 16, 4),
        this._mat(t.lit ? 0xffff00 : 0x331a00),
      );
      const mid = toWorld((t.ax + t.bx) / 2, (t.ay + t.by) / 2);
      mesh.position.set(mid.x, 8, mid.z);
      this.scene.add(mesh);
      return mesh;
    });

    // Flippers: pivot group with an offset box
    this.meshes.flippers = physics.flippers.map((f) => {
      const pivot = new THREE.Group();
      const pos = toWorld(f.pivot.x, f.pivot.y);
      pivot.position.set(pos.x, 6, pos.z);
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(f.length, 8, f.radius * 2),
        this._mat(0xff2d95),
      );
      arm.position.x = f.length / 2;
      pivot.add(arm);
      this.scene.add(pivot);
      return pivot;
    });

    // Static posts: short glowing pegs the ball ricochets off
    this.meshes.posts = physics.posts.map((p) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(p.r, p.r, 13, 10),
        this._mat(0x00ff88),
      );
      const pos = toWorld(p.x, p.y);
      mesh.position.set(pos.x, 6.5, pos.z);
      this.scene.add(mesh);
      return mesh;
    });

    // Rollover lanes: flat glowing pads set into the playfield
    this.meshes.lanes = physics.lanes.map((lane) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(lane.r, lane.r, 2, 18),
        this._mat(lane.lit ? 0xffff00 : 0x2a1550),
      );
      const pos = toWorld(lane.x, lane.y);
      mesh.position.set(pos.x, 1, pos.z);
      this.scene.add(mesh);
      return mesh;
    });

    // Spinner: a hub with four blades, spun by the ball passing through
    {
      const g = new THREE.Group();
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(3, 3, 5, 10),
        this._mat(0xff00ff),
      );
      hub.position.y = 2.5;
      g.add(hub);
      for (let i = 0; i < 4; i++) {
        const theta = (i * Math.PI) / 2;
        const blade = new THREE.Mesh(
          new THREE.BoxGeometry(19, 2, 3),
          this._mat(0xff00ff),
        );
        // Offset so each blade runs from the hub outward, then swing it to
        // its angle. rotation.y is applied about the blade's own centre, so
        // pushing it half its length along +X first puts its inner tip on the
        // hub and its outer tip at the rim.
        blade.position.set(
          (19 / 2) * Math.cos(theta),
          2.5,
          -(19 / 2) * Math.sin(theta),
        );
        blade.rotation.y = theta;
        g.add(blade);
      }
      const pos = toWorld(physics.spinner.x, physics.spinner.y);
      g.position.set(pos.x, 4, pos.z);
      this.scene.add(g);
      this.meshes.spinner = g;
    }

    // Ball
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(TABLE.ballRadius, 10, 8),
      this._mat(0xffffff),
    );
    this.meshes.ball = ball;
    this.scene.add(ball);

    // Plunger rod in the launch lane
    const plunger = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 4, 26, 8),
      this._mat(0xff00ff),
    );
    const plungerPos = toWorld(88, 12);
    plunger.position.set(plungerPos.x, 8, plungerPos.z);
    this.meshes.plunger = plunger;
    this.scene.add(plunger);
  }

  // Per-frame sync of meshes to physics state
  update(physics, dt) {
    const b = physics.ball;
    const bp = toWorld(b.x, b.y);
    this.meshes.ball.position.set(bp.x, TABLE.ballRadius, bp.z);

    // Flippers: rotation.y = physics angle (z mirror is handled by atan2 sign)
    physics.flippers.forEach((f, i) => {
      this.meshes.flippers[i].rotation.y = f.angle;
    });

    // Bumper flash decay + pulse
    physics.bumpers.forEach((bpData, i) => {
      if (bpData.flash > 0) {
        bpData.flash = Math.max(0, bpData.flash - dt);
        const s = 1 + bpData.flash * 1.6;
        this.meshes.bumpers[i].group.scale.set(s, 1, s);
        this.meshes.bumpers[i].cap.material.color.setHex(0xffffff);
      } else {
        this.meshes.bumpers[i].group.scale.set(1, 1, 1);
        this.meshes.bumpers[i].cap.material.color.setHex(bpData.color);
      }
    });

    // Targets: lit = bright, flash decay
    physics.targets.forEach((t, i) => {
      if (t.flash > 0) t.flash = Math.max(0, t.flash - dt);
      this.meshes.targets[i].material.color.setHex(t.lit ? 0xffff00 : 0x331a00);
    });

    // Posts flash white when the ball strikes them
    physics.posts.forEach((p, i) => {
      if (p.flash > 0) p.flash = Math.max(0, p.flash - dt);
      this.meshes.posts[i].material.color.setHex(p.flash > 0 ? 0xffffff : 0x00ff88);
    });

    // Rollover lanes glow once lit
    physics.lanes.forEach((lane, i) => {
      if (lane.flash > 0) lane.flash = Math.max(0, lane.flash - dt);
      this.meshes.lanes[i].material.color.setHex(
        lane.lit ? 0xffff00 : 0x2a1550,
      );
    });

    // Spinner: spin down after a hit and rotate the wheel
    const s = physics.spinner;
    s.angle += s.spin * dt;
    s.spin *= Math.max(0, 1 - 1.6 * dt);
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);
    this.meshes.spinner.rotation.y = s.angle;
    const spinnerColor = s.flash > 0 ? 0xffffff : 0xff00ff;
    this.meshes.spinner.children.forEach((c) =>
      c.material.color.setHex(spinnerColor),
    );

    // Plunger pulls back while charging (visual only; power passed in)
    if (this._charge !== undefined) {
      this.meshes.plunger.position.z = toWorld(88, 12).z + this._charge * 14;
    }
  }

  setCharge(power) {
    this._charge = power;
  }

  // Place the camera on the fixed pitch, at the closest distance from which
  // the whole table (plus a little padding) fits inside the viewport. Solving
  // this per-resize means the playfield always fills the screen instead of
  // being letterboxed into a thin band on tall phones.
  _frameTable() {
    const hw = TABLE.width / 2 + TABLE_PAD;
    const hl = TABLE.length / 2 + TABLE_PAD;
    const corners = [];
    for (const x of [-hw, hw]) {
      for (const z of [-hl, hl]) {
        for (const y of [0, 26]) corners.push(new THREE.Vector3(x, y, z));
      }
    }
    const look = new THREE.Vector3(0, 8, 0);
    const v = new THREE.Vector3();
    const extentAt = (D) => {
      this.camera.position.set(
        0,
        look.y + D * Math.sin(CAM_PITCH),
        look.z + D * Math.cos(CAM_PITCH),
      );
      this.camera.lookAt(look);
      this.camera.updateMatrixWorld();
      let minX = 9;
      let maxX = -9;
      let minY = 9;
      let maxY = -9;
      for (const c of corners) {
        v.copy(c).project(this.camera);
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
      }
      return { w: (maxX - minX) / 2, h: (maxY - minY) / 2 };
    };

    let lo = 120;
    let hi = 4000;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      const e = extentAt(mid);
      if (e.w <= CAM_MARGIN && e.h <= CAM_MARGIN) hi = mid;
      else lo = mid;
    }
    extentAt(hi);
    this.camera.updateProjectionMatrix();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const iw = Math.max(2, Math.floor(w / PIXEL));
    const ih = Math.max(2, Math.floor(h / PIXEL));
    this.renderer.setSize(iw, ih, false);
    this.composer.setSize(iw, ih);
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
    this.camera.aspect = w / h;
    this.camera.fov = CAM_FOV;
    this._frameTable();
  }

  render() {
    this.composer.render();
  }
}
