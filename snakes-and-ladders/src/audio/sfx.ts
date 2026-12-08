/**
 * Every sound is synthesized with Web Audio. No audio files.
 * Voices are modelled on real objects (a wooden marimba, a plastic die on a wooden
 * table, a desk bell, a brass section) and played through a small room reverb and a
 * compressor so they sit together like one table. Shared by every game on the platform.
 */

const MUTE_KEY = "gb-games:muted";
const LEVEL = 0.9;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let bus: GainNode | null = null;
let noise: AudioBuffer | null = null;
let muted = readMuted();
const listeners = new Set<(m: boolean) => void>();

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function audio(): AudioContext {
  if (ctx) return ctx;
  ctx = new AudioContext();
  const sr = ctx.sampleRate;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  out = ctx.createGain();
  out.gain.value = muted ? 0 : LEVEL;
  comp.connect(out).connect(ctx.destination);

  bus = ctx.createGain();
  bus.gain.value = 0.55;
  bus.connect(comp);

  // A short, warm room: generated impulse response, darkened with a low-pass.
  const len = Math.floor(sr * 1.2);
  const ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4);
  }
  const verb = ctx.createConvolver();
  verb.buffer = ir;
  const send = ctx.createGain();
  send.gain.value = 0.22;
  const dark = ctx.createBiquadFilter();
  dark.type = "lowpass";
  dark.frequency.value = 4200;
  bus.connect(send).connect(verb).connect(dark).connect(comp);

  noise = ctx.createBuffer(1, sr, sr);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

// Browsers (iOS especially) only allow audio after a user gesture, and iOS also pauses it
// ("interrupted") when a call comes in or the player switches apps. Every tap or key wakes it
// again if it isn't running, and so does coming back to the tab.
if (typeof window !== "undefined") {
  const wake = () => {
    const c = audio();
    if (c.state !== "running") c.resume().catch(() => {});
  };
  for (const e of ["pointerdown", "keydown", "touchend"]) window.addEventListener(e, wake, true);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && ctx) wake();
  });
}

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* private mode */
  }
  if (out) out.gain.value = m ? 0 : LEVEL;
  listeners.forEach((l) => l(m));
}

export function onMuteChange(fn: (m: boolean) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

function ready() {
  return !muted && ctx !== null && ctx.state === "running";
}

// ---------------------------------------------------------------- primitives

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  to?: number;
  at?: number;
  attack?: number;
}

function tone(freq: number, dur: number, { type = "sine", vol = 0.2, to = 0, at = 0, attack = 0.003 }: ToneOpts = {}) {
  if (!ready()) return;
  const c = ctx!;
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(1e-4, t + dur);
  o.connect(g).connect(bus!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

interface NoiseOpts {
  freq?: number;
  q?: number;
  type?: BiquadFilterType;
  vol?: number;
  to?: number;
  at?: number;
  attack?: number;
}

function hiss(dur: number, { freq = 1000, q = 1, type = "bandpass", vol = 0.25, to = 0, at = 0, attack = 0.001 }: NoiseOpts = {}) {
  if (!ready()) return;
  const c = ctx!;
  const t = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(1e-4, t + dur);
  src.connect(f).connect(g).connect(bus!);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

/** Wooden bar: a sine body plus the bright, fast-dying partials a mallet makes. */
function marimba(freq: number, at = 0, vol = 0.2) {
  tone(freq, 0.55, { vol, at, attack: 0.002 });
  tone(freq * 3.99, 0.09, { vol: vol * 0.32, at });
  tone(freq * 9.8, 0.03, { vol: vol * 0.1, at });
  hiss(0.012, { freq: Math.min(freq * 6, 9000), q: 3, vol: vol * 0.25, at });
}

/** Desk bell: inharmonic partials that ring out. */
function bell(freq: number, at = 0, vol = 0.1, dur = 1.2) {
  [1, 2.76, 5.4, 8.93].forEach((k, i) => tone(freq * k, dur / (1 + i * 0.8), { vol: vol / (1 + i * 1.4), at }));
}

/** A plastic die (or pawn) striking a wooden table. */
function clack(strength: number, at = 0, pitch = 1) {
  hiss(0.022, { freq: 3300 * pitch, q: 2.4, vol: 0.38 * strength, at });
  tone(1750 * pitch + Math.random() * 300, 0.035, { type: "triangle", vol: 0.07 * strength, at });
  tone(170, 0.07, { to: 90, vol: 0.32 * strength, at });
}

/** Woody knock, like a knuckle on a box. */
function knock(freq: number, vol = 0.3, at = 0) {
  tone(freq * 1.6, 0.09, { to: freq, vol, at });
  hiss(0.02, { freq: freq * 8, q: 3, vol: vol * 0.45, at });
}

/** Two detuned saws through an opening filter: a small brass section. */
function brass(freq: number, dur: number, at = 0, vol = 0.1, bright = 2600) {
  if (!ready()) return;
  const c = ctx!;
  const t = c.currentTime + at;
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.Q.value = 1.1;
  f.frequency.setValueAtTime(260, t);
  f.frequency.linearRampToValueAtTime(bright, t + 0.05);
  f.frequency.exponentialRampToValueAtTime(bright * 0.4, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.03);
  g.gain.setValueAtTime(vol * 0.85, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(1e-4, t + dur + 0.15);
  f.connect(g).connect(bus!);
  for (const det of [-7, 7]) {
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.detune.value = det;
    o.frequency.setValueAtTime(freq * 0.98, t);
    o.frequency.linearRampToValueAtTime(freq, t + 0.05);
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.2);
  }
}

/** Slide whistle with vibrato. */
function slide(from: number, to: number, dur: number, at = 0, vol = 0.12) {
  if (!ready()) return;
  const c = ctx!;
  const t = c.currentTime + at;
  const o = c.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const lfo = c.createOscillator();
  lfo.frequency.value = 7;
  const depth = c.createGain();
  depth.gain.value = from * 0.025;
  lfo.connect(depth).connect(o.frequency);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.04);
  g.gain.setValueAtTime(vol, t + dur * 0.75);
  g.gain.exponentialRampToValueAtTime(1e-4, t + dur);
  o.connect(g).connect(bus!);
  o.start(t);
  lfo.start(t);
  o.stop(t + dur + 0.02);
  lfo.stop(t + dur + 0.02);
}

// ---------------------------------------------------------------- the kit

const sounds = {
  button() {
    hiss(0.012, { freq: 4200, q: 1.5, vol: 0.12 });
    tone(1800, 0.02, { vol: 0.035 });
  },
  toggle() {
    knock(900, 0.16);
    knock(1300, 0.1, 0.045);
  },
  pop() {
    tone(320, 0.08, { to: 980, vol: 0.2 });
    tone(1960, 0.04, { vol: 0.03, at: 0.05 });
  },
  confirm() {
    knock(620, 0.18);
    tone(520, 0.1, { to: 780, vol: 0.08, at: 0.03 });
  },
  /** One shake of the die in a cupped hand. Call repeatedly while the player holds Roll. */
  rattle() {
    clack(0.22 + Math.random() * 0.15, 0, 1.4);
    clack(0.14 + Math.random() * 0.1, 0.025 + Math.random() * 0.02, 1.6);
  },
  shake() {
    for (let i = 0; i < 5; i++) {
      clack(0.2 + (i % 2) * 0.1, i * 0.065, 1.4 + (i % 3) * 0.1);
    }
  },
  diceLand() {
    clack(0.6);
    clack(0.3, 0.08);
    clack(0.12, 0.14);
  },
  bounce(strength: number) {
    clack(0.25 + strength * 0.75);
  },
  /** A wooden pawn set down on the board: a soft thump and a click. No notes. */
  hop(_step: number) {
    const v = 0.92 + Math.random() * 0.16;
    tone(150 * v, 0.06, { to: 95 * v, vol: 0.26 });
    hiss(0.018, { freq: 2300 * v, q: 1.8, vol: 0.12 });
    hiss(0.05, { freq: 500, type: "lowpass", vol: 0.08 });
  },
  land() {
    knock(110, 0.45);
    hiss(0.08, { freq: 600, type: "lowpass", vol: 0.22 });
  },
  ladder() {
    [523, 659, 784, 1047].forEach((f, i) => marimba(f, i * 0.055, 0.15));
  },
  /** Pawn foot on a wooden rung. */
  rung(_step: number) {
    const v = 0.94 + Math.random() * 0.12;
    tone(260 * v, 0.045, { to: 180 * v, vol: 0.14 });
    hiss(0.014, { freq: 3000 * v, q: 3, vol: 0.08 });
  },
  ladderTop() {
    bell(1568, 0, 0.1, 1.3);
    marimba(2093, 0.04, 0.1);
    tone(2637, 0.3, { vol: 0.03, at: 0.1 });
    tone(3136, 0.3, { vol: 0.025, at: 0.16 });
  },
  bite() {
    hiss(0.05, { freq: 3200, type: "highpass", vol: 0.45 });
    tone(190, 0.16, { type: "triangle", to: 60, vol: 0.3 });
    knock(90, 0.35, 0.02);
  },
  snake() {
    slide(880, 130, 1.05, 0.05, 0.13);
    hiss(1.0, { freq: 5200, type: "highpass", vol: 0.15, attack: 0.18 });
  },
  six() {
    bell(1319, 0, 0.09, 0.7);
    bell(1760, 0.09, 0.09, 0.9);
  },
  blocked() {
    marimba(196, 0, 0.26);
    marimba(185, 0.15, 0.26);
  },
  danger() {
    for (let i = 0; i < 6; i++) marimba(i % 2 ? 740 : 988, i * 0.075, 0.12);
  },
  turn() {
    bell(1568, 0, 0.1, 1.4);
  },
  win() {
    brass(523, 0.13, 0, 0.09);
    brass(659, 0.13, 0.13, 0.09);
    brass(784, 0.13, 0.26, 0.09);
    for (const f of [523, 659, 784, 1047]) brass(f, 1.0, 0.4, 0.07, 3200);
    hiss(1.4, { freq: 6500, type: "highpass", vol: 0.1, at: 0.4, attack: 0.01 });
    [1047, 1319, 1568, 2093, 2637].forEach((f, i) => marimba(f, 0.5 + i * 0.07, 0.08));
  },
  lose() {
    [466, 440, 415, 392].forEach((f, i) => brass(f, i === 3 ? 0.8 : 0.24, i * 0.27, 0.08, 1100));
  },
  start() {
    [392, 523, 659, 784, 1047].forEach((f, i) => marimba(f, i * 0.05, 0.13));
    bell(1568, 0.27, 0.07, 1);
  },
  /** A row of tiles laid on the board: soft clatter and a marimba note that climbs row by row. */
  tileRow(row: number) {
    const scale = [392, 440, 523, 587, 659, 784, 880, 1047, 1175, 1319];
    marimba(scale[Math.max(0, Math.min(9, row))], 0, 0.1);
    clack(0.12, 0, 1.3);
    clack(0.08, 0.05, 1.5);
  },
  flagUp() {
    bell(2093, 0, 0.05, 0.9);
    hiss(0.18, { freq: 2600, to: 5200, q: 2, vol: 0.05, attack: 0.04 });
  },
  /** A wooden ladder set down on the board. */
  place() {
    const v = 0.9 + Math.random() * 0.2;
    knock(150 * v, 0.32);
    clack(0.18, 0.03, 0.8 * v);
  },
  /** A snake gliding onto the board. */
  slither() {
    hiss(0.42, { freq: 2600, to: 5600, q: 2.2, vol: 0.07, attack: 0.12 });
  },
  /**
   * A snake tasting the air: two soft, breathy hisses in time with its two tongue flicks, the
   * second a little longer. Quiet, so it sits under the game rather than on top of it.
   */
  tongue() {
    hiss(0.22, { freq: 6200, to: 5200, q: 0.9, vol: 0.05, attack: 0.03 });
    hiss(0.34, { freq: 6000, to: 4600, q: 0.9, vol: 0.06, attack: 0.04, at: 0.46 });
  },
  whoosh() {
    hiss(0.38, { freq: 300, to: 2200, q: 1.6, vol: 0.13, attack: 0.12 });
  },
};

// Stop the same sound from stacking if it is triggered many times in a row.
const minGap: Partial<Record<keyof typeof sounds, number>> = { tongue: 2, slither: 0.06, place: 0.04, button: 0.03, land: 0.05, diceLand: 0.05, rattle: 0.05 };
const lastPlayed = new Map<string, number>();

type Sounds = typeof sounds;
export const sfx = Object.fromEntries(
  Object.entries(sounds).map(([name, fn]) => [
    name,
    (...args: unknown[]) => {
      const now = performance.now() / 1000;
      const gap = minGap[name as keyof Sounds];
      if (gap && now - (lastPlayed.get(name) ?? -1) < gap) return;
      lastPlayed.set(name, now);
      (fn as (...a: unknown[]) => void)(...args);
    },
  ]),
) as Sounds;
