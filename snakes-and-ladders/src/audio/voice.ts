/**
 * A game-show voice that counts each hop out loud, the way people count squares at a real
 * table, and calls out ladders, snakes and the winner. Uses the browser's built-in speech
 * voices (no audio files). Off until a player switches it on, and silent when sound is muted.
 */
import { isMuted } from "./sfx.ts";

const KEY = "gb-games:voice";
const COUNT = ["one", "two", "three", "four", "five", "six"];

const synth: SpeechSynthesis | null = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
let voice: SpeechSynthesisVoice | null = null;
let on = read();
const listeners = new Set<(on: boolean) => void>();

/** Off by default: the voice only speaks once a player switches it on in the top bar. */
function read() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Prefer a clear, natural English voice that runs on the device (no network lag). */
function pick() {
  if (!synth) return;
  // macOS ships joke voices (Bahh, Boing, Bad News…); never fall back to those.
  const novelty = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Ralph|Kathy)\b/;
  const all = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en") && !novelty.test(v.name));
  const liked = ["Samantha", "Google US English", "Karen", "Daniel", "Serena", "Moira", "Microsoft Aria", "Microsoft Jenny"];
  voice =
    liked.map((n) => all.find((v) => v.name.startsWith(n) && v.localService)).find(Boolean) ??
    liked.map((n) => all.find((v) => v.name.startsWith(n))).find(Boolean) ??
    all.find((v) => v.localService && v.default) ??
    all.find((v) => v.localService) ??
    all[0] ??
    null;
}
if (synth) {
  pick();
  synth.addEventListener?.("voiceschanged", pick);
}

export function voiceSupported() {
  return !!synth;
}

export function isVoiceOn() {
  return on;
}

export function setVoiceOn(v: boolean) {
  on = v;
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* private mode */
  }
  if (!v) synth?.cancel();
  listeners.forEach((l) => l(v));
}

export function onVoiceChange(fn: (on: boolean) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

interface SayOpts {
  rate?: number;
  pitch?: number;
  /** Drop anything still queued and speak now. */
  interrupt?: boolean;
  /** Never hold the game up longer than this, even if the speech engine is slow. */
  maxMs?: number;
}

/** Speaks and resolves when the line ends (or after `maxMs`). Resolves at once when silent. */
export function say(text: string, { rate = 1.2, pitch = 1.05, interrupt = false, maxMs = 1200 }: SayOpts = {}): Promise<void> {
  // No English voice installed (or none loaded yet): stay silent rather than stall the game.
  if (!synth || !voice || !on || isMuted()) return Promise.resolve();
  if (interrupt) synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? "en-US";
  u.rate = rate;
  u.pitch = pitch;
  u.volume = 0.95;
  return new Promise((resolve) => {
    const t = window.setTimeout(resolve, maxMs);
    u.onend = u.onerror = () => {
      window.clearTimeout(t);
      resolve();
    };
    synth.speak(u);
  });
}

/** "one", "two"… for the hop count. Short cap so a slow engine never stalls the pawn. */
export function count(n: number) {
  return say(COUNT[n - 1] ?? String(n), { rate: 1.35, pitch: 1.1, maxMs: 520 });
}

export function hush() {
  synth?.cancel();
}
