// Tiny 8-bit style sound engine using the Web Audio API.
// All sounds are synthesized square/triangle blips — no audio files.

let ctx = null;
let muted = false;

function ensureCtx() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      ctx = null; // audio unavailable (sandboxed browser) — sounds become no-ops
      return null;
    }
  }
  if (ctx && ctx.state === "suspended") ctx.resume();
  return ctx;
}

export function unlockAudio() {
  ensureCtx();
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

function blip(freq, duration, type = "square", volume = 0.15, slideTo = null) {
  if (muted) return;
  const ac = ensureCtx();
  const t0 = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo !== null) {
    osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  }
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export const sfx = {
  flipper() {
    blip(220, 0.08, "square", 0.12, 440);
  },
  bumper() {
    blip(660, 0.12, "square", 0.16, 990);
  },
  sling() {
    blip(330, 0.09, "sawtooth", 0.12, 550);
  },
  target() {
    blip(880, 0.1, "square", 0.14, 1320);
  },
  post() {
    blip(520, 0.06, "square", 0.11, 820);
  },
  lane() {
    blip(700, 0.11, "square", 0.13, 1050);
  },
  spinner() {
    blip(240, 0.24, "sawtooth", 0.12, 560);
  },
  launch() {
    blip(160, 0.35, "sawtooth", 0.14, 720);
  },
  drain() {
    blip(440, 0.5, "triangle", 0.16, 80);
  },
  gameOver() {
    blip(330, 0.7, "triangle", 0.16, 55);
  },
  start() {
    blip(523, 0.12, "square", 0.14);
    setTimeout(() => blip(659, 0.12, "square", 0.14), 110);
    setTimeout(() => blip(784, 0.2, "square", 0.14), 220);
  },
};
