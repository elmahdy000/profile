// Lightweight Web Audio sound effects + Canvas confetti for the Student Games Arena.
// Zero external dependencies, zero audio file downloads, respects mute preference.

const MUTE_STORAGE_KEY = "drelmahdy_games_muted";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function isGameSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setGameSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = "sine",
  gainPeak = 0.12,
  delaySec = 0,
) {
  if (isGameSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const startAt = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + durationSec + 0.02);
  } catch {
    // ignore audio glitches
  }
}

/** Crisp cheerful chime that rises in pitch as the student's combo streak grows */
export function playCorrectSound(comboCount = 1): void {
  const semitoneBoost = Math.min(7, Math.max(0, comboCount - 1));
  const multiplier = Math.pow(2, semitoneBoost / 12);
  playTone(523.25 * multiplier, 0.12, "triangle", 0.13, 0);
  playTone(659.25 * multiplier, 0.18, "triangle", 0.13, 0.07);
}

/** Gentle low thud for wrong answers — never harsh or jarring */
export function playWrongSound(): void {
  playTone(220, 0.14, "sine", 0.11, 0);
  playTone(175, 0.18, "sine", 0.1, 0.09);
}

const ZAGHAROUTA_URL = "/sounds/zagharouta.mp3?v=2";
let zagharoutaAudio: HTMLAudioElement | null = null;
let zagharoutaUnlocked = false;

function getZagharoutaAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!zagharoutaAudio) {
    zagharoutaAudio = new Audio(ZAGHAROUTA_URL);
    zagharoutaAudio.preload = "auto";
    zagharoutaAudio.volume = 0.9;
  }
  return zagharoutaAudio;
}

/**
 * Call synchronously inside a user click (e.g. picking an answer) so Chrome/Safari
 * allows the zagharouta to autoplay later after the async result fetch resolves.
 */
export function unlockVictoryAudio(): void {
  if (isGameSoundMuted() || zagharoutaUnlocked) return;
  const audio = getZagharoutaAudio();
  if (!audio) return;
  try {
    const prevVol = audio.volume;
    audio.volume = 0;
    const p = audio.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = prevVol;
        zagharoutaUnlocked = true;
      }).catch(() => {
        audio.volume = prevVol;
      });
    } else {
      audio.volume = prevVol;
    }
  } catch {
    // ignore unlock failures
  }
}

function playFanfareFallback(): void {
  playTone(523.25, 0.14, "triangle", 0.13, 0);
  playTone(659.25, 0.14, "triangle", 0.13, 0.1);
  playTone(783.99, 0.16, "triangle", 0.14, 0.2);
  playTone(1046.5, 0.32, "triangle", 0.15, 0.31);
}

/** Real Egyptian zagharouta celebration on winning a solo or peer challenge (respects mute) */
export function playVictorySound(force = false): void {
  if (!force && isGameSoundMuted()) return;
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    playFanfareFallback();
    return;
  }
  try {
    // On forced manual click, use a fresh Audio element so a previously failed/stale
    // element can never silently block playback.
    const audio = force ? new Audio(ZAGHAROUTA_URL) : getZagharoutaAudio();
    if (!audio) {
      playFanfareFallback();
      return;
    }
    audio.volume = 0.95;
    try {
      audio.currentTime = 0;
    } catch {
      // ignore if metadata not yet loaded
    }
    const promise = audio.play();
    if (promise && typeof promise.catch === "function") {
      promise.catch(() => {
        playFanfareFallback();
      });
    }
  } catch {
    playFanfareFallback();
  }
}

/** Quick tick sound for final 5 seconds of 60s Sprint */
export function playTickSound(): void {
  playTone(880, 0.05, "sine", 0.06, 0);
}

/** Zero-dependency canvas confetti burst for victory / 3-star celebration */
export function fireVictoryConfetti(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const canvas = document.createElement("canvas");
  canvas.style.position = "fixed";
  canvas.style.inset = "0";
  canvas.style.width = "100vw";
  canvas.style.height = "100vh";
  canvas.style.pointerEvents = "none";
  canvas.style.zIndex = "9999";
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }

  const colors = ["#2563EB", "#10B981", "#F59E0B", "#EC4899", "#8B5CF6", "#06B6D4"];
  const pieces = Array.from({ length: 75 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 8;
    return {
      x: canvas.width * (0.2 + Math.random() * 0.6),
      y: canvas.height * 0.3,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 5,
      size: 5 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * 360,
      vRot: (Math.random() - 0.5) * 12,
      life: 1,
    };
  });

  let frame = 0;
  const maxFrames = 95;

  const tick = () => {
    frame += 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24; // gravity
      p.vx *= 0.99;
      p.rotation += p.vRot;
      p.life = Math.max(0, 1 - frame / maxFrames);

      ctx.save();
      ctx.globalAlpha = p.life;
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      ctx.restore();
    }

    if (frame < maxFrames) {
      window.requestAnimationFrame(tick);
    } else {
      canvas.remove();
    }
  };

  window.requestAnimationFrame(tick);
}

export function getComboBadge(combo: number): { label: string; tone: string } | null {
  if (combo >= 7) {
    return { label: `إبداع حقيقي · ${combo} صح ورا بعض`, tone: "bg-amber-500 text-white" };
  }
  if (combo >= 5) {
    return { label: `شغل عالي جدًا · ${combo} صح ورا بعض`, tone: "bg-indigo-600 text-white" };
  }
  if (combo >= 3) {
    return { label: `ماشي صح · ${combo} ورا بعض`, tone: "bg-emerald-600 text-white" };
  }
  return null;
}
