// Three.js renderer: flat-shaded neon 3D table rendered at low internal
// resolution and upscaled with CSS `image-rendering: pixelated` for the
// 8-bit look. Bloom adds the neon glow.

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { TABLE } from "./physics.js";

const PIXEL = 3; // downscale factor for the chunky 8-bit look

// physics (x, y) -> world (x, z); z = 170 - y so the drain end is near the camera
const toWorld = (x, y) => ({ x, z: 170 - y });

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05010f);
    this.scene.fog = new THREE.Fog(0x05010f, 420, 780);

    this.camera = new THREE.PerspectiveCamera(52, 1, 1, 1400);
    this.camera.position.set(0, 300, 360);
    this.camera.lookAt(0, 0, -30);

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

    // Plunger pulls back while charging (visual only; power passed in)
    if (this._charge !== undefined) {
      this.meshes.plunger.position.z = toWorld(88, 12).z + this._charge * 14;
    }
  }

  setCharge(power) {
    this._charge = power;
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
    // Pull the camera back on narrow (portrait) screens so the wide table
    // still fits horizontally.
    const narrow = w / h < 1;
    this.camera.position.set(0, narrow ? 340 : 300, narrow ? 470 : 360);
    this.camera.lookAt(0, 0, -30);
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.composer.render();
  }
}
