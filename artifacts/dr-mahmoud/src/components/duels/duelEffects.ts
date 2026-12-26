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
const SIUUU_URL = "/sounds/siuuu.mp3?v=1";
const VICTORY_MODE_STORAGE_KEY = "drelmahdy_victory_sound_v1";

export type VictorySoundChoice = "zagharouta" | "siuuu";
export type VictorySoundMode = VictorySoundChoice | "random";

let zagharoutaAudio: HTMLAudioElement | null = null;
let siuuuAudio: HTMLAudioElement | null = null;
let victoryAudioUnlocked = false;

export function getVictorySoundMode(): VictorySoundMode {
  if (typeof window === "undefined") return "random";
  try {
    const raw = window.localStorage.getItem(VICTORY_MODE_STORAGE_KEY);
    if (raw === "zagharouta" || raw === "siuuu" || raw === "random") return raw;
  } catch {
    // ignore storage errors
  }
  return "random";
}

export function setVictorySoundMode(mode: VictorySoundMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VICTORY_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function resolveVictorySoundChoice(explicit?: VictorySoundChoice): VictorySoundChoice {
  if (explicit === "zagharouta" || explicit === "siuuu") return explicit;
  const mode = getVictorySoundMode();
  if (mode === "zagharouta" || mode === "siuuu") return mode;
  return Math.random() < 0.5 ? "siuuu" : "zagharouta";
}

function getVictoryAudio(choice: VictorySoundChoice): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (choice === "siuuu") {
    if (!siuuuAudio) {
      siuuuAudio = new Audio(SIUUU_URL);
      siuuuAudio.preload = "auto";
      siuuuAudio.volume = 0.92;
    }
    return siuuuAudio;
  }
  if (!zagharoutaAudio) {
    zagharoutaAudio = new Audio(ZAGHAROUTA_URL);
    zagharoutaAudio.preload = "auto";
    zagharoutaAudio.volume = 0.9;
  }
  return zagharoutaAudio;
}

function silentUnlockOne(audio: HTMLAudioElement | null): void {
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

/**
 * Call synchronously inside a user click (e.g. picking an answer) so Chrome/Safari
 * allows the victory celebration audio to autoplay later after the async result fetch resolves.
 */
export function unlockVictoryAudio(): void {
  if (isGameSoundMuted() || victoryAudioUnlocked) return;
  victoryAudioUnlocked = true;
  silentUnlockOne(getVictoryAudio("zagharouta"));
  silentUnlockOne(getVictoryAudio("siuuu"));
}

function playFanfareFallback(): void {
  playTone(523.25, 0.14, "triangle", 0.13, 0);
  playTone(659.25, 0.14, "triangle", 0.13, 0.1);
  playTone(783.99, 0.16, "triangle", 0.14, 0.2);
  playTone(1046.5, 0.32, "triangle", 0.15, 0.31);
}

/** Victory celebration audio (Egyptian zagharouta or Cristiano SIUUU!) — returns the choice played. */
export function playVictorySound(
  force = false,
  explicit?: VictorySoundChoice,
): VictorySoundChoice {
  const choice = resolveVictorySoundChoice(explicit);
  if (!force && isGameSoundMuted()) return choice;
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    playFanfareFallback();
    return choice;
  }
  try {
    const url = choice === "siuuu" ? SIUUU_URL : ZAGHAROUTA_URL;
    // On forced manual click, use a fresh Audio element so a previously failed/stale
    // element can never silently block playback.
    const audio = force ? new Audio(url) : getVictoryAudio(choice);
    if (!audio) {
      playFanfareFallback();
      return choice;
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
  return choice;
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

export function unlockTournamentAudio(): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    return ctx.state === "running";
  } catch {
    return false;
  }
}

export function isTournamentAudioReady(): boolean {
  return Boolean(audioCtx && audioCtx.state === "running");
}

/** Crisp competition readiness alarm (never harsh, respects mute) */
export function playTournamentReadyAlarm(kind: "warning" | "final_tick" | "go" = "warning"): void {
  if (isGameSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (kind === "final_tick") {
    playTone(880, 0.08, "triangle", 0.14, 0);
    return;
  }

  if (kind === "go") {
    playTone(523.25, 0.12, "triangle", 0.16, 0);
    playTone(659.25, 0.12, "triangle", 0.16, 0.09);
    playTone(783.99, 0.14, "triangle", 0.17, 0.18);
    playTone(1046.5, 0.35, "triangle", 0.18, 0.28);
    return;
  }

  // "warning": energetic two-pulse readiness chime
  playTone(659.25, 0.13, "triangle", 0.15, 0);
  playTone(880, 0.14, "triangle", 0.15, 0.12);
  playTone(1046.5, 0.22, "triangle", 0.16, 0.24);
  playTone(880, 0.12, "sine", 0.12, 0.55);
  playTone(1046.5, 0.24, "triangle", 0.16, 0.67);
}

/** Deduplicated milestone alarm across Spotlight & TournamentsView */
export function triggerTournamentCountdownAlarm(tournamentId: number, remainingMs: number): void {
  if (typeof window === "undefined" || isGameSoundMuted()) return;
  const markAndCheck = (milestone: string): boolean => {
    const key = `drelmahdy_t_alarm_${tournamentId}_${milestone}`;
    try {
      if (window.sessionStorage.getItem(key) === "1") return false;
      window.sessionStorage.setItem(key, "1");
      return true;
    } catch {
      return false;
    }
  };

  if (remainingMs <= 0) {
    if (markAndCheck("go")) playTournamentReadyAlarm("go");
    return;
  }
  const sec = Math.ceil(remainingMs / 1000);
  if (sec <= 10) {
    if (markAndCheck(`s_${sec}`)) playTournamentReadyAlarm("final_tick");
    return;
  }
  if (sec <= 60) {
    if (markAndCheck("1m")) playTournamentReadyAlarm("warning");
    return;
  }
  if (sec <= 300) {
    if (markAndCheck("5m")) playTournamentReadyAlarm("warning");
    return;
  }
  if (sec <= 600) {
    if (markAndCheck("10m")) playTournamentReadyAlarm("warning");
  }
}
