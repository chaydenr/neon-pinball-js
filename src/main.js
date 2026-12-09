// Game entry point: state machine, input (keyboard + touch), scoring, and the
// main loop.

import { Physics } from "./physics.js";
import { Renderer } from "./renderer.js";
import { sfx, unlockAudio, toggleMute, isMuted } from "./audio.js";

const START_BALLS = 3;
const STUCK_SPEED = 8; // ball speed below this counts as "not moving"
const STUCK_SECONDS = 3; // how long motionless before we offer a reset

// Touch devices get on-screen controls instead of keyboard hints.
const isTouch =
  (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
  "ontouchstart" in window;

// localStorage can throw in sandboxed / private-browsing contexts; never let it
// take the game down.
function loadHiscore() {
  try {
    return Number(localStorage.getItem("neon-pinball-hiscore") || 0);
  } catch {
    return 0;
  }
}

function saveHiscore(value) {
  try {
    localStorage.setItem("neon-pinball-hiscore", String(value));
  } catch {
    // storage unavailable — hi-score just won't persist
  }
}

const state = {
  mode: "menu", // menu | playing | gameover
  score: 0,
  balls: START_BALLS,
  hiscore: loadHiscore(),
  charging: false,
  power: 0,
  stuck: false,
};

const physics = new Physics();
const renderer = new Renderer(document.getElementById("game-canvas"));
renderer.buildFromPhysics(physics);

// ---- DOM refs ----
const scoreEl = document.getElementById("score");
const ballsEl = document.getElementById("balls");
const hiscoreEl = document.getElementById("hiscore");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlaySub = document.getElementById("overlay-sub");
const overlayAction = document.getElementById("overlay-action");
const helpKey = document.getElementById("help-key");
const helpTouch = document.getElementById("help-touch");
const powerMeter = document.getElementById("power-meter");
const powerFill = document.getElementById("power-fill");
const launchBtn = document.getElementById("launch-ball");
const resetBtn = document.getElementById("reset-ball");
const muteBtn = document.getElementById("mute-btn");

let stuckTimer = 0;

function updateHud() {
  scoreEl.textContent = state.score;
  ballsEl.textContent = state.balls;
  hiscoreEl.textContent = state.hiscore;
}

function updateMuteLabel() {
  muteBtn.textContent = isMuted() ? "SOUND: OFF" : "SOUND: ON";
}

function showOverlay(title, sub, action, showHelp) {
  overlayTitle.textContent = title;
  overlaySub.textContent = sub;
  overlayAction.textContent = action;
  overlayHelpVisible(showHelp);
  overlay.classList.remove("hidden");
}

function overlayHelpVisible(show) {
  // help blocks only make sense on the menu screen
  const el = document.getElementById("overlay-help");
  el.style.display = show ? "" : "none";
}

function hideOverlay() {
  overlay.classList.add("hidden");
}

function clearStuck() {
  stuckTimer = 0;
  state.stuck = false;
  resetBtn.classList.add("hidden");
}

function startGame() {
  state.mode = "playing";
  state.score = 0;
  state.balls = START_BALLS;
  state.charging = false;
  state.power = 0;
  clearStuck();
  physics.resetBall();
  for (const t of physics.targets) t.lit = false;
  for (const l of physics.lanes) l.lit = false;
  physics.spinner.angle = 0;
  physics.spinner.spin = 0;
  physics.setFlipper("left", false);
  physics.setFlipper("right", false);
  pointers.clear();
  keys.left = false;
  keys.right = false;
  hideOverlay();
  updateHud();
  sfx.start();
}

function endGame() {
  state.mode = "gameover";
  state.charging = false;
  state.power = 0;
  clearStuck();
  powerMeter.classList.add("hidden");
  if (state.score > state.hiscore) {
    state.hiscore = state.score;
    saveHiscore(state.hiscore);
  }
  updateHud();
  showOverlay(
    "GAME OVER",
    `FINAL SCORE ${state.score}`,
    isTouch ? "TAP TO RESTART" : "PRESS SPACE TO RESTART",
    false,
  );
  sfx.gameOver();
}

// ---- Plunger charge / launch (shared by space key and LAUNCH button) ----
function startCharge() {
  if (state.mode !== "playing" || !physics.ballInLane) return;
  state.charging = true;
  state.power = 0;
}

function releaseCharge() {
  if (state.mode === "playing" && state.charging) {
    state.charging = false;
    physics.launch(state.power);
    sfx.launch();
    renderer.setCharge(0);
    powerMeter.classList.add("hidden");
  }
}

// ---- Reset a stuck ball (no ball lost — it's a recovery, not a drain) ----
function resetStuckBall() {
  if (!state.stuck) return;
  physics.resetBall();
  state.charging = false;
  state.power = 0;
  clearStuck();
  renderer.setCharge(0);
  powerMeter.classList.add("hidden");
}

// ---- Keyboard input ----
const keys = { left: false, right: false };

window.addEventListener("keydown", (e) => {
  if (e.repeat) {
    if (e.code === "Space") e.preventDefault();
    return;
  }
  unlockAudio();

  switch (e.code) {
    case "Space":
      e.preventDefault();
      if (state.mode === "menu" || state.mode === "gameover") {
        startGame();
      } else {
        startCharge();
      }
      break;
    case "ArrowLeft":
      e.preventDefault();
      if (!keys.left) sfx.flipper();
      keys.left = true;
      physics.setFlipper("left", true);
      break;
    case "ArrowRight":
      e.preventDefault();
      if (!keys.right) sfx.flipper();
      keys.right = true;
      physics.setFlipper("right", true);
      break;
    case "KeyR":
      resetStuckBall();
      break;
    case "KeyM":
      toggleMute();
      updateMuteLabel();
      break;
  }
});

window.addEventListener("keyup", (e) => {
  switch (e.code) {
    case "Space":
      e.preventDefault();
      releaseCharge();
      break;
    case "ArrowLeft":
      keys.left = false;
      physics.setFlipper("left", false);
      break;
    case "ArrowRight":
      keys.right = false;
      physics.setFlipper("right", false);
      break;
  }
});

// ---- Touch / pointer input ----
// Left half of the screen = left flipper, right half = right flipper. Each
// active pointer is tracked so two thumbs can work both flippers at once.
const pointers = new Map(); // pointerId -> "left" | "right"

function setFlipperFromPointer(id, active) {
  const side = pointers.get(id);
  if (!side) return;
  if (!active) pointers.delete(id);
  physics.setFlipper(side, active);
}

window.addEventListener("pointerdown", (e) => {
  if (e.target.closest("button") || e.target.closest("#overlay")) return;
  unlockAudio();
  if (state.mode !== "playing") return;
  const side = e.clientX < window.innerWidth / 2 ? "left" : "right";
  pointers.set(e.pointerId, side);
  physics.setFlipper(side, true);
  sfx.flipper();
});

window.addEventListener("pointerup", (e) => setFlipperFromPointer(e.pointerId, false));
window.addEventListener("pointercancel", (e) =>
  setFlipperFromPointer(e.pointerId, false),
);

// Tapping the overlay (menu / game over) starts or restarts.
overlay.addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  unlockAudio();
  if (state.mode === "menu" || state.mode === "gameover") startGame();
});

// LAUNCH button: hold to charge, release to serve.
launchBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  unlockAudio();
  launchBtn.setPointerCapture(e.pointerId);
  startCharge();
});
launchBtn.addEventListener("pointerup", (e) => {
  e.stopPropagation();
  releaseCharge();
});
launchBtn.addEventListener("pointercancel", () => releaseCharge());

resetBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  resetStuckBall();
});

muteBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  toggleMute();
  updateMuteLabel();
});

// ---- Events from physics -> score/sfx ----
function handleEvents() {
  for (const ev of physics.events) {
    state.score += ev.score;
    if (ev.type === "bumper") sfx.bumper();
    else if (ev.type === "sling") sfx.sling();
    else if (ev.type === "post") sfx.post();
    else if (ev.type === "spinner") sfx.spinner();
    else if (ev.type === "lane") {
      sfx.lane();
      // All three rollover lanes lit -> bonus and reset
      if (physics.lanes.every((l) => l.lit)) {
        state.score += 1500;
        for (const l of physics.lanes) {
          l.lit = false;
          l.flash = 0.5;
        }
      }
    } else if (ev.type === "target") {
      sfx.target();
      // All 5 targets lit -> bonus and reset
      if (physics.targets.every((t) => t.lit)) {
        state.score += 2000;
        for (const t of physics.targets) {
          t.lit = false;
          t.flash = 0.5;
        }
      }
    }
  }
  updateHud();
}

// ---- Main loop ----
let last = performance.now();
let acc = 0;
const FIXED = 1 / 120;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1; // tab was backgrounded

  // Show the LAUNCH button only while a ball is waiting on the plunger.
  launchBtn.classList.toggle("hidden", !(state.mode === "playing" && physics.ballInLane));

  if (state.mode === "playing") {
    // Charge the plunger while space / LAUNCH is held
    if (state.charging) {
      state.power = Math.min(1, state.power + dt * 0.9);
      renderer.setCharge(state.power);
      powerFill.style.height = `${state.power * 100}%`;
      powerMeter.classList.remove("hidden");
    }

    acc += dt;
    while (acc >= FIXED) {
      physics.step(FIXED);
      // Drain this step's events before the next step clears them
      handleEvents();
      acc -= FIXED;
    }

    // Stuck detection: ball motionless outside the lane and not cradled on a
    // flipper for a few seconds -> offer a reset.
    const speed = Math.hypot(physics.ball.vx, physics.ball.vy);
    if (!physics.ballInLane && speed < STUCK_SPEED && !physics.nearFlipper()) {
      stuckTimer += dt;
      if (stuckTimer > STUCK_SECONDS && !state.stuck) {
        state.stuck = true;
        resetBtn.classList.remove("hidden");
      }
    } else {
      stuckTimer = 0;
    }

    if (physics.checkDrain()) {
      state.balls -= 1;
      state.charging = false;
      state.power = 0;
      clearStuck();
      renderer.setCharge(0);
      powerMeter.classList.add("hidden");
      sfx.drain();
      if (state.balls <= 0) {
        endGame();
      } else {
        updateHud();
      }
    }
  }

  renderer.update(physics, dt);
  renderer.render();
}

// ---- Boot ----
if (isTouch) {
  helpKey.classList.add("hidden");
  helpTouch.classList.remove("hidden");
}
updateHud();
updateMuteLabel();
showOverlay(
  "NEON PINBALL",
  "8-BIT ARCADE EDITION",
  isTouch ? "TAP TO START" : "PRESS SPACE TO START",
  true,
);
requestAnimationFrame(frame);
