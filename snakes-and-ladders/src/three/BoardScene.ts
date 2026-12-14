import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { BoardLayout } from "../game/boards.ts";
import { markPath, type Mark } from "../game/players.ts";
import { squareToCell, type MoveResult, type Player } from "../game/rules.ts";
import { THEMES, type Motif, type RailStyle, type SkinStyle, type Theme } from "../game/themes.ts";

export type ViewMode = "iso" | "top";
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ---------------------------------------------------------------- palette
export const PAL = {
  bg: "#EFE8DA",
  ink: "#1B1712",
  frame: "#22304F",
  plinth: "#F4EBD8",
  cream: "#FFF8EA",
  bands: ["#BDE5CD", "#BED8F4", "#D8CBF2", "#FAD0BD", "#FBE3A0"],
  gold: "#F3B419",
  rail: "#DD8E3C",
  rung: "#F5D49E",
  felt: "#2E6B4E",
  snakes: [
    { base: "#2FA35A", band: "#D4EC6A" },
    { base: "#E9556F", band: "#FFE1C2" },
    { base: "#3266D6", band: "#A9CBFF" },
    { base: "#F08A24", band: "#2A231C" },
  ],
};

// ---------------------------------------------------------------- easing
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t * t * t;
const linear = (t: number) => t;
const wobble = (t: number) => Math.sin(t * 20) * Math.exp(-t * 6);
/** Overshoots a little, then settles: things that pop into place. */
const backOut = (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
// A new key, so a level wrongly saved on a computer by the first version is ignored.
const QUALITY_KEY = "gb-snl:quality-touch";
/** Phones and tablets: the only devices that ever get the lighter look. */
const TOUCH = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
/** Where to start: what this device settled on last time, else a guess from its memory. */
function initialQuality() {
  if (!TOUCH) return 0;
  try {
    const saved = Number(localStorage.getItem(QUALITY_KEY));
    if (saved >= 1 && saved <= 2) return saved;
  } catch {
    /* no storage */
  }
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return mem !== undefined && mem <= 2 ? 2 : mem !== undefined && mem <= 4 ? 1 : 0;
}

/** When the tongue is out during a flick, in seconds: [out, in] pairs (two flicks). */
const FLICK_OUT = [0.26, 0.6, 0.72, 1.12];
/** How often a few snakes flick their tongues while nothing else is going on. */
const FLICK_EVERY = 10_000;
const sineInOut = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);

const ISO_EL = THREE.MathUtils.degToRad(33);
/**
 * Phones (a tall, narrow frame): the 3D view rests square-on with Start at the bottom and a
 * steeper tilt, so the board spans the whole width and the numbers read upright.
 */
const COMPACT_EL = THREE.MathUtils.degToRad(56);
const TMP_V = new THREE.Vector3();
const TMP_AXIS = new THREE.Vector3();
/** How close the camera leans in on a moving pawn on a tablet held upright. */
const FOLLOW_ZOOM = 1.75;
const MAX_ZOOM = 3;
/**
 * Phones play close up: the whole board would leave every square too small to read. Sizes are a
 * square's width on screen in CSS px: where the camera rests, the furthest a player can pinch out
 * while the numbers and snake heads stay clear, and the closest they can pinch in.
 */
const CLOSE_SQ = 58;
const CLOSE_MIN_SQ = 44;
const CLOSE_MAX_SQ = 124;
/** A phone: a screen whose short side is under this (CSS px), held either way. */
const PHONE_MAX = 600;
/** How quickly the close-up camera glides to what it's showing (a critically damped spring, per second). */
const GLIDE = 6;
/** The camera centres on this point of a pawn: about the middle of its body. */
const PAWN_LIFT = 0.35;
const TOP_EL = THREE.MathUtils.degToRad(89.4);
const TAU = Math.PI * 2;
const QUARTER = Math.PI / 2;
/** How far the plain checker squares fade toward the light squares in the top view. */
const TOP_CALM = 0.55;
/** The nearest corner-on angle (the 3D view's resting angle), ties going to the Start side. */
const TMP_COLOR = new THREE.Color();
const cornerOn = (az: number) => Math.round((az + QUARTER / 2) / QUARTER - 1e-6) * QUARTER - QUARTER / 2;
const LAYER_FX = 1; // drawn, but not outlined

const UP = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const TARGET = new THREE.Vector3(0, -0.15, 0.7);
const HEAD_SCALE = 1;
/** A raised rounded frame round a square, coloured to match the snake whose head is on it. */
const TILE_FRAME = (() => {
  const rounded = <T extends THREE.Path>(p: T, size: number, r: number) => {
    const h = size / 2;
    p.moveTo(-h + r, -h);
    p.lineTo(h - r, -h);
    p.quadraticCurveTo(h, -h, h, -h + r);
    p.lineTo(h, h - r);
    p.quadraticCurveTo(h, h, h - r, h);
    p.lineTo(-h + r, h);
    p.quadraticCurveTo(-h, h, -h, h - r);
    p.lineTo(-h, -h + r);
    p.quadraticCurveTo(-h, -h, -h + r, -h);
    return p;
  };
  const shape = rounded(new THREE.Shape(), 0.9, 0.1);
  shape.holes.push(rounded(new THREE.Path(), 0.72, 0.06));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false, curveSegments: 5 });
  geo.rotateX(-Math.PI / 2);
  return geo;
})();
/** How far the neck joint sits behind the centre of the head's square. */
const HEAD_CENTRE = 0.22;
const START_Z = 6.15;
/** The print on the start pad: just inside the pad's top face (4.5 × 1.05). */
const START_PRINT = { w: 4.42, h: 0.97 };
const DIE_REST = new THREE.Vector3(3.05, -0.1 + 0.25, START_Z);

function sqPos(square: number): THREE.Vector3 {
  const { row, col } = squareToCell(square);
  return new THREE.Vector3(col - 4.5, 0, 4.5 - row);
}
const startPos = (slot: number) => new THREE.Vector3(-4.85 + slot * 0.7, 0, START_Z);

const SLOT_OFFSETS: [number, number][][] = [
  [[0, 0]],
  [[-0.2, 0.06], [0.2, -0.06]],
  [[-0.2, 0.16], [0.2, 0.16], [0, -0.2]],
  [[-0.2, 0.2], [0.2, 0.2], [-0.2, -0.2], [0.2, -0.2]],
  [[-0.22, 0.22], [0.22, 0.22], [-0.22, -0.22], [0.22, -0.22], [0, 0]],
  [[-0.25, 0.2], [0, 0.25], [0.25, 0.2], [-0.25, -0.2], [0, -0.25], [0.25, -0.2]],
];

/** Everything that must stay in frame, whichever way the table is turned. */
const FIT_POINTS: THREE.Vector3[] = [];
for (const x of [-5.75, 5.75]) for (const z of [-5.75, 7.15]) for (const y of [-1.08, 1.0]) FIT_POINTS.push(new THREE.Vector3(x, y, z));

// ---------------------------------------------------------------- shared materials

/**
 * Painted surfaces with real light and shade: each face turns lighter or darker with the light
 * falling on it and picks up soft reflections from the room, so every piece reads as solid.
 */
const paint = (color: THREE.ColorRepresentation, map?: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, map: map ?? null, roughness: 0.55, ...extra });
/** Lacquered, glossy pieces: pawns, the die, snakes. */
const gloss = (color: THREE.ColorRepresentation, map?: THREE.Texture, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
  new THREE.MeshPhysicalMaterial({ color, map: map ?? null, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15, ...extra });

/**
 * Relief for the snake skins: a domed scale for every scale drawn on the skin, and wide belly
 * plates, in the same layout, so the scales catch the light. Shared by every snake.
 */
const SCALE_BUMP = (() => {
  let tex: THREE.CanvasTexture | null = null;
  return () => {
    if (tex) return tex;
    const S = 256;
    const mid = S / 2;
    tex = canvasTex(S, S, (g) => {
      g.fillStyle = "#404040";
      g.fillRect(0, 0, S, S);
      const sw = 16;
      const sh = 13;
      for (let row = 0; row * sh < S + sh; row++) {
        const y = row * sh;
        if (Math.abs(y - mid) < 34) continue;
        for (let x = (row % 2) * (sw / 2) - sw; x < S + sw; x += sw) {
          const grad = g.createRadialGradient(x, y - 2, 0, x, y, sw * 0.62);
          grad.addColorStop(0, "#e8e8e8");
          grad.addColorStop(0.7, "#a0a0a0");
          grad.addColorStop(1, "#505050");
          g.fillStyle = grad;
          g.beginPath();
          g.ellipse(x, y, sw * 0.6, sh * 0.62, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      for (let x = 0; x < S; x += 12) {
        const grad = g.createLinearGradient(x, 0, x + 12, 0);
        grad.addColorStop(0, "#d0d0d0");
        grad.addColorStop(0.85, "#9a9a9a");
        grad.addColorStop(1, "#505050");
        g.fillStyle = grad;
        g.fillRect(x, mid - 30, 12, 60);
      }
    });
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  };
})();

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const shade = (hex: string, k: number) => "#" + new THREE.Color(hex).multiplyScalar(k).getHexString();
const tiled = (t: THREE.Texture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
};

/** Rail surfaces. u runs along the rail, v around it. */
function railTexture(style: RailStyle, color: string) {
  return tiled(
    canvasTex(128, 32, (g) => {
      g.fillStyle = style === "candy" ? "#FFF8F2" : color;
      g.fillRect(0, 0, 128, 32);
      if (style === "wood") {
        g.strokeStyle = shade(color, 0.72);
        g.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) {
          g.globalAlpha = 0.35 + (i % 2) * 0.2;
          g.beginPath();
          const y0 = 3 + i * 5.2;
          for (let x = 0; x <= 128; x += 8) g.lineTo(x, y0 + Math.sin(x * 0.07 + i) * 1.4);
          g.stroke();
        }
        g.globalAlpha = 1;
      } else if (style === "bamboo") {
        g.fillStyle = shade(color, 0.62);
        g.fillRect(118, 0, 6, 32);
        g.fillStyle = "rgba(255,255,255,0.35)";
        g.fillRect(124, 0, 4, 32);
        g.fillStyle = shade(color, 0.85);
        for (let i = 0; i < 4; i++) g.fillRect(0, 4 + i * 8, 116, 1.5);
      } else if (style === "rope") {
        g.fillStyle = shade(color, 0.7);
        for (let x = -32; x < 160; x += 16) {
          g.beginPath();
          g.moveTo(x, 0);
          g.lineTo(x + 8, 0);
          g.lineTo(x + 40, 32);
          g.lineTo(x + 32, 32);
          g.fill();
        }
      } else {
        g.fillStyle = color;
        for (let x = -32; x < 160; x += 32) {
          g.beginPath();
          g.moveTo(x, 0);
          g.lineTo(x + 14, 0);
          g.lineTo(x + 46, 32);
          g.lineTo(x + 32, 32);
          g.fill();
        }
      }
    }),
  );
}

const mix = (a: string, b: string, k: number) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
const bellyOf = (base: string) => mix(base, "#FFF4D8", 0.72);

/**
 * Snake skins, 256 x 256. u runs along the body (one tile = 0.9 world units), v goes once
 * around it: the top and bottom rows are the spine, the middle row is the belly.
 */
function skinTexture(style: SkinStyle, base: string, band: string) {
  const S = 256;
  return canvasTex(S, S, (g) => {
    const mid = S / 2;
    // Darker along the back, lighter cream belly: countershading, like real snakes.
    const grad = g.createLinearGradient(0, 0, 0, S);
    const back = shade(base, 0.8);
    grad.addColorStop(0, back);
    grad.addColorStop(0.22, base);
    grad.addColorStop(0.36, base);
    grad.addColorStop(0.42, bellyOf(base));
    grad.addColorStop(0.58, bellyOf(base));
    grad.addColorStop(0.64, base);
    grad.addColorStop(0.78, base);
    grad.addColorStop(1, back);
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);

    // Pattern drawn twice, at the top and bottom edges, so it wraps over the spine.
    const dorsal = (draw: (cy: number) => void) => {
      draw(0);
      draw(S);
    };
    if (style === "chevron") {
      // Diamond-back: a row of diamonds down the spine, dark-edged, with side flecks.
      for (const x of [0, 128, 256]) {
        dorsal((cy) => {
          g.beginPath();
          g.moveTo(x - 52, cy);
          g.lineTo(x, cy - 44);
          g.lineTo(x + 52, cy);
          g.lineTo(x, cy + 44);
          g.closePath();
          g.fillStyle = shade(band, 0.55);
          g.fill();
          g.beginPath();
          g.moveTo(x - 38, cy);
          g.lineTo(x, cy - 32);
          g.lineTo(x + 38, cy);
          g.lineTo(x, cy + 32);
          g.closePath();
          g.fillStyle = band;
          g.fill();
        });
      }
      g.fillStyle = shade(base, 0.62);
      for (const [x, y] of [[64, 66], [192, 66], [64, 190], [192, 190]]) {
        g.beginPath();
        g.ellipse(x, y, 13, 8, 0, 0, Math.PI * 2);
        g.fill();
      }
    } else if (style === "spots") {
      // Python saddles: big dark-rimmed blotches over the back, smaller ones on the flanks.
      const blot = (x: number, y: number, rx: number, ry: number, rot: number) => {
        g.fillStyle = band;
        g.beginPath();
        g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = mix(base, "#FFF4D8", 0.25);
        g.beginPath();
        g.ellipse(x, y, rx * 0.62, ry * 0.55, rot, 0, Math.PI * 2);
        g.fill();
      };
      for (const x of [0, 128, 256]) dorsal((cy) => blot(x, cy, 46, 40, 0.25));
      for (const [x, y] of [[64, 60], [192, 72], [70, 196], [186, 184]]) blot(x, y, 22, 15, 0.5);
    } else if (style === "rings") {
      // Sea-krait bands that go all the way round, a little narrower on the belly.
      for (const x of [40, 168]) {
        g.fillStyle = band;
        g.beginPath();
        g.moveTo(x - 30, 0);
        g.lineTo(x + 30, 0);
        g.quadraticCurveTo(x + 22, mid, x + 30, S);
        g.lineTo(x - 30, S);
        g.quadraticCurveTo(x - 22, mid, x - 30, 0);
        g.fill();
      }
    } else {
      // Gummy candy: soft diagonal stripes that spiral round the body, no scales.
      g.fillStyle = band;
      for (let x = -256; x < 512; x += 128) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 44, 0);
        g.lineTo(x + 300, S);
        g.lineTo(x + 256, S);
        g.fill();
      }
    }

    if (style !== "swirl") {
      // Scales: staggered rows of small arcs on the back and flanks...
      g.strokeStyle = "rgba(20,16,12,0.2)";
      g.lineWidth = 1.4;
      const sw = 16;
      const sh = 13;
      for (let row = 0; row * sh < S + sh; row++) {
        const y = row * sh;
        if (Math.abs(y - mid) < 34) continue;
        for (let x = (row % 2) * (sw / 2) - sw; x < S + sw; x += sw) {
          g.beginPath();
          g.arc(x, y, sw * 0.55, 0.15 * Math.PI, 0.85 * Math.PI);
          g.stroke();
        }
      }
      // ...and wide plates across the belly.
      g.strokeStyle = "rgba(20,16,12,0.16)";
      for (let x = 0; x < S; x += 12) {
        g.beginPath();
        g.moveTo(x, mid - 30);
        g.lineTo(x, mid + 30);
        g.stroke();
      }
    } else {
      // Sugar-glass sheen along the back.
      g.fillStyle = "rgba(255,255,255,0.32)";
      g.fillRect(0, 10, S, 10);
      g.fillRect(0, S - 20, S, 10);
    }
  });
}

// ---------------------------------------------------------------- snake heads
//
// The head grows out of the neck: its back ring is the same size as the body tube's end, then
// it widens into the cheeks and closes in a rounded snout. It is cut along the mouth line into
// a skull and a lower jaw, so the jaw can drop open on a bite and show a pink mouth.
// Local frame: +z towards the snout, +y up, origin where the neck ends.

const HEAD_BACK = -0.12;
const HEAD_FRONT = 0.6;
const HEAD_W = 0.37; // widest half-width the planar head texture covers
const MOUTH = -0.026; // mouth line, relative to the head's centre line
const HINGE = 0.17; // where the jaw pivots, as a fraction of head length
const hss = THREE.MathUtils.smoothstep;
/** Rounds the snout off over the last 40% of the head. */
const snoutCap = (s: number) => Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (s - 0.6) / 0.4), 2)));
const bulge = (s: number, end: number) => Math.sin(Math.PI * Math.min(1, s / end));
/**
 * Seen from above the head is a spade, not a round end to the tube: it flares out of the slim neck
 * into wide cheeks behind the eyes, then narrows in fairly straight sides to a rounded snout.
 */
const headW = (s: number) => {
  const flare = Math.sin((Math.PI / 2) * Math.min(1, s / 0.3)); // neck out to the cheeks
  const taper = Math.pow(Math.max(0, (s - 0.3) / 0.7), 1.15); // cheeks in to the snout
  return (0.19 + 0.16 * flare - 0.17 * taper) * snoutCap(s);
};
/** The crown is lower and flatter than the round body, so the head reads as its own shape. */
const headTop = (s: number) => (0.168 + 0.012 * bulge(s, 0.5)) * (1 - 0.42 * hss(s, 0.35, 1)) * snoutCap(s);
const headBot = (s: number) => (0.122 + 0.014 * bulge(s, 0.7)) * (1 - 0.3 * hss(s, 0.5, 1)) * snoutCap(s);
/** The snout dips a little, so the snake eyes the board. */
const headDip = (s: number) => -0.035 * hss(s, 0.3, 1);
const headZ = (s: number) => HEAD_BACK + s * (HEAD_FRONT - HEAD_BACK);
/** Cross-section height at angle th (0 = top): domed on top, flat underneath like the body. */
function sectionY(th: number, top: number, bot: number) {
  const c = Math.cos(th);
  return c >= 0 ? top * Math.pow(c, 0.85) : -bot * Math.min(1, -c / 0.7);
}
/** Angle from the top where the section crosses the mouth line. */
function mouthAngle(s: number) {
  const bot = headBot(s);
  if (bot < 1e-4) return Math.PI;
  const k = Math.min(0.999, (-mouthLevel(s) / bot) * 0.7);
  return Math.PI - Math.acos(k);
}
const mouthLevel = (s: number) => Math.max(MOUTH, -headBot(s) * 0.98);

/** Loft a strip of cross-section points along the head (s = 0 at the neck, 1 at the snout tip). */
function loftStrip(section: (s: number) => [number, number][], stations: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let ring = 0;
  for (let i = 0; i <= stations; i++) {
    const s = i / stations;
    const pts = section(s);
    ring = pts.length;
    for (const [x, y] of pts) {
      pos.push(x, y + headDip(s), headZ(s));
      uv.push(0.5 + x / (2 * HEAD_W), s);
    }
  }
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ring - 1; j++) {
      const a = i * ring + j;
      const b = a + ring;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Points across the head at s, between two angles measured from the top. */
function arcPoints(s: number, from: number, to: number, n: number): [number, number][] {
  const w = headW(s);
  const top = headTop(s);
  const bot = headBot(s);
  return Array.from({ length: n + 1 }, (_, k) => {
    const th = from + ((to - from) * k) / n;
    return [Math.sin(th) * w, Math.max(sectionY(th, top, bot), -bot)];
  });
}
/** A straight line across the mouth at s, from x = a to x = b. */
function flatPoints(s: number, a: number, b: number, n: number): [number, number][] {
  const y = mouthLevel(s);
  return Array.from({ length: n + 1 }, (_, k) => [a + ((b - a) * k) / n, y]);
}

/**
 * Head skin seen from above. The skull gets planar UVs (u across, v from neck to snout), so
 * this canvas is a top-down picture of the head: the snout at the top, the neck at the bottom.
 */
function headTexture(style: SkinStyle, base: string, band: string) {
  const S = 128;
  const P = (x: number, s: number): [number, number] => [(0.5 + x / (2 * HEAD_W)) * S, (1 - s) * S];
  return canvasTex(S, S, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);
    // A pale lip just above the mouth line, from the corner of the mouth to the snout.
    g.fillStyle = bellyOf(base);
    for (let py = 0; py < S; py++) {
      const s = 1 - (py + 0.5) / S;
      if (s < 0.24) continue;
      const k = 0.985 - 0.035 * hss(s, 0.24, 0.36);
      const hw = (headW(s) / (2 * HEAD_W)) * S;
      g.fillRect(S / 2 + hw * k, py, S, 1);
      g.fillRect(0, py, S / 2 - hw * k, 1);
    }
    g.fillStyle = band;
    const poly = (pts: [number, number][]) => {
      g.beginPath();
      pts.forEach(([x, s], i) => (i ? g.lineTo(...P(x, s)) : g.moveTo(...P(x, s))));
      g.closePath();
      g.fill();
    };
    const blob = (x: number, s: number, r: number) => {
      const [px, py] = P(x, s);
      g.beginPath();
      g.ellipse(px, py, (r / (2 * HEAD_W)) * S, r * S * 0.9, 0, 0, Math.PI * 2);
      g.fill();
    };
    if (style === "chevron") {
      // a chevron pointing at the snout, the same mark the body wears
      poly([[0, 0.66], [0.17, 0.28], [0.1, 0.24], [0, 0.48], [-0.1, 0.24], [-0.17, 0.28]]);
    } else if (style === "spots") {
      blob(0, 0.42, 0.07);
      blob(-0.11, 0.3, 0.05);
      blob(0.11, 0.3, 0.05);
      blob(0, 0.62, 0.04);
      blob(0, 0.16, 0.05);
    } else if (style === "rings") {
      // a collar behind the eyes and a dark crown between them
      g.fillRect(0, P(0, 0.2)[1], S, 0.12 * S);
      blob(0, 0.5, 0.06);
    } else {
      // gummy: a sugar-glass shine down the crown
      g.fillStyle = "rgba(255,255,255,0.55)";
      g.beginPath();
      const [px, py] = P(-0.06, 0.5);
      g.ellipse(px, py, 5, 26, -0.1, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** A spherical cap of radius r, `angle` radians wide, centred on `dir`: irises, pupils, lids. */
function cap(r: number, angle: number, dir: THREE.Vector3, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 10, 0, Math.PI * 2, 0, angle), mat);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return m;
}

/**
 * An illustrated snake head that grows out of the neck: a domed skull with a crown mark and a
 * pale lip, a lower jaw hinged near the back (pink mouth, two fangs inside), eyes set into the
 * sides under a brow, a mouth line that curls up at the corner, nostrils and a forked tongue.
 */
function snakeHead(style: SkinStyle, base: string, band: string) {
  const group = new THREE.Group();
  const gummy = style === "swirl";
  const ST = 40;
  const ARC = 22;
  const mouthPink = paint("#D9506E");
  const ink = paint(PAL.ink);
  const white = paint("#FFFDF6", undefined, { roughness: 0.18 });

  // Skull: over the top from one mouth corner to the other, closed by a pink palate.
  const skin = gloss("#ffffff", headTexture(style, base, band), { roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const skull = new THREE.Mesh(loftStrip((s) => arcPoints(s, -mouthAngle(s), mouthAngle(s), ARC), ST), skin);
  const palate = new THREE.Mesh(
    loftStrip((s) => {
      const x = Math.sin(mouthAngle(s)) * headW(s);
      return flatPoints(s, x, -x, 6);
    }, ST),
    mouthPink,
  );
  group.add(skull, palate);

  // Lower jaw: under the chin from corner to corner, topped by a pink mouth floor.
  const jaw = new THREE.Group();
  const hinge = new THREE.Vector3(0, MOUTH + headDip(HINGE), headZ(HINGE));
  jaw.position.copy(hinge);
  const jawParts = new THREE.Group();
  jawParts.position.copy(hinge).multiplyScalar(-1);
  const chin = new THREE.Mesh(
    loftStrip((s) => arcPoints(s, mouthAngle(s), Math.PI * 2 - mouthAngle(s), 12), ST),
    paint(bellyOf(base)),
  );
  const floor = new THREE.Mesh(
    loftStrip((s) => {
      const x = Math.sin(mouthAngle(s)) * headW(s);
      return flatPoints(s, -x, x, 6);
    }, ST),
    mouthPink,
  );
  jawParts.add(chin, floor);
  jaw.add(jawParts);
  group.add(jaw);

  // Fangs hang from the palate and hide inside the jaw until it opens.
  for (const sd of [-1, 1]) {
    const s = 0.84;
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.05, 8), white);
    fang.rotation.x = Math.PI;
    fang.position.set(0.055 * sd, mouthLevel(s) + headDip(s) - 0.02, headZ(s));
    group.add(fang);
  }

  // Mouth line along each side, curling up behind the corner of the mouth: the smile.
  for (const sd of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (const s of [0.97, 0.88, 0.74, 0.58, 0.44, 0.32]) {
      const x = (Math.sin(mouthAngle(s)) * headW(s) + 0.006) * sd;
      pts.push(new THREE.Vector3(x, mouthLevel(s) + headDip(s), headZ(s)));
    }
    const s = 0.25;
    pts.push(new THREE.Vector3((headW(s) * 0.985 + 0.006) * sd, MOUTH + headDip(s) + 0.035, headZ(s)));
    const lip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.011, 6), ink);
    group.add(lip);
  }

  // Eyes sit in the sides of the skull under a heavy brow: white, an amber iris, a slit pupil.
  const ER = 0.074;
  const iris = paint(gummy ? "#4A2A1E" : style === "rings" ? "#3FC1B0" : "#F5B83A", undefined, { roughness: 0.18 });
  const brow = paint(shade(base, 0.94));
  const se = 0.42;
  const th = 0.86; // radians from the top of the head
  for (const sd of [-1, 1]) {
    const w = headW(se);
    const top = headTop(se);
    const sx = Math.sin(th) * w;
    const sy = sectionY(th, top, headBot(se));
    const n = new THREE.Vector3((sd * sx) / (w * w), sy / (top * top), 0).normalize();
    const eye = new THREE.Group();
    eye.position.set(sd * sx, sy + headDip(se), headZ(se)).addScaledVector(n, -0.028);
    const look = new THREE.Vector3(n.x * 0.9, n.y * 0.75, 0.6).normalize();
    eye.add(new THREE.Mesh(new THREE.SphereGeometry(ER, 28, 18), white));
    eye.add(cap(ER + 0.002, 0.62, look, iris));
    const pupil = cap(ER + 0.006, gummy ? 0.36 : 0.44, look, ink);
    if (!gummy) {
      // stand the slit upright: local y looks out, local z points up the eye, local x is squeezed
      const tall = new THREE.Vector3(0, 1, 0).addScaledVector(look, -look.y).normalize();
      const across = new THREE.Vector3().crossVectors(look, tall);
      pupil.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, look, tall));
      pupil.scale.set(0.42, 1, 1);
    }
    eye.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), white);
    glint.position.copy(look).multiplyScalar(ER + 0.004).add(new THREE.Vector3(-0.018 * sd, 0.026, 0));
    eye.add(glint);
    // the brow overhangs the top of the eye and slopes down towards the snout
    eye.add(cap(ER + 0.01, 0.92, new THREE.Vector3(n.x * 0.35, 1, 0.3), brow));
    group.add(eye);
  }

  for (const sd of [-1, 1]) {
    const s = 0.9;
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), ink);
    nostril.scale.set(1, 0.6, 1.4);
    nostril.position.set(0.045 * sd, headTop(s) * 0.92 + headDip(s), headZ(s));
    group.add(nostril);
  }

  // Forked tongue: a slim stem that tapers to two fine, splayed tips. It's built in three
  // layers, so it can shoot out (reach), flutter up and down while out (flutter) and open its
  // fork (the two tips), independently. The outer group's scale shows or hides the whole thing.
  const tongue = new THREE.Group();
  const reach = new THREE.Group();
  const flutter = new THREE.Group();
  const tMat = paint("#D8294F", undefined, { roughness: 0.3 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.026, 0.25, 12), tMat);
  stem.rotation.x = Math.PI / 2;
  stem.position.z = 0.125;
  flutter.add(stem);
  const tips: THREE.Object3D[] = [];
  for (const sd of [-1, 1]) {
    const tip = new THREE.Group();
    tip.position.z = 0.24;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.11, 10), tMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.z = 0.05;
    tip.add(cone);
    tip.rotation.y = 0.32 * sd;
    tip.userData.side = sd;
    flutter.add(tip);
    tips.push(tip);
  }
  reach.add(flutter);
  tongue.add(reach);
  tongue.userData = { reach, flutter, tips };
  tongue.position.set(0, MOUTH + headDip(1), HEAD_FRONT - 0.06);
  tongue.scale.setScalar(0.001);
  group.add(tongue);

  group.traverse((o) => (o.castShadow = true));
  return { group, tongue, jaw };
}

function feltTex(color: string) {
  return canvasTex(256, 64, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.09)";
      g.fillRect(Math.random() * 256, Math.random() * 64, 1.2, 1.2);
    }
  });
}

function flagTex([a, b]: [string, string]) {
  return canvasTex(124, 80, (g) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) {
      g.fillStyle = (x + y) % 2 ? a : b;
      g.fillRect(x * 21, y * 20, 21, 20);
    }
  });
}

/** Small printed decorations on the tiles, one per theme. */
function drawMotif(g: CanvasRenderingContext2D, motif: Motif, x: number, y: number, r: number) {
  g.save();
  g.translate(x, y);
  g.fillStyle = g.strokeStyle = "rgba(27,23,18,0.2)";
  g.lineWidth = r * 0.16;
  g.lineCap = "round";
  g.beginPath();
  if (motif === "star") {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.fill();
  } else if (motif === "leaf") {
    g.rotate(-0.7);
    g.ellipse(0, 0, r, r * 0.45, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.5)";
    g.beginPath();
    g.moveTo(-r * 0.8, 0);
    g.lineTo(r * 0.8, 0);
    g.stroke();
  } else if (motif === "shell") {
    g.arc(0, r * 0.3, r, Math.PI, 0);
    g.closePath();
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.55)";
    for (let i = 1; i < 5; i++) {
      const a = Math.PI + (i * Math.PI) / 5;
      g.beginPath();
      g.moveTo(0, r * 0.3);
      g.lineTo(Math.cos(a) * r * 0.9, r * 0.3 + Math.sin(a) * r * 0.9);
      g.stroke();
    }
  } else {
    const cols = ["rgba(240,87,156,0.6)", "rgba(47,191,143,0.6)", "rgba(246,166,35,0.65)"];
    [[-0.5, -0.3, 0.6], [0.35, -0.45, -0.5], [0, 0.4, 1.2]].forEach(([dx, dy, a], i) => {
      g.save();
      g.translate(dx * r, dy * r);
      g.rotate(a);
      g.fillStyle = cols[i];
      g.fillRect(-r * 0.4, -r * 0.11, r * 0.8, r * 0.22);
      g.restore();
    });
  }
  g.restore();
}

function fxOnly<T extends THREE.Object3D>(o: T): T {
  o.layers.set(LAYER_FX);
  return o;
}

// ---------------------------------------------------------------- ink outline pass

class InkPass {
  private color: THREE.WebGLRenderTarget;
  private normal: THREE.WebGLRenderTarget;
  private normalMat = new THREE.MeshNormalMaterial();
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  bg = new THREE.Color(PAL.bg);

  constructor() {
    this.color = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
    this.normal = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) });
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          tColor: { value: this.color.texture },
          tNormal: { value: this.normal.texture },
          tDepth: { value: this.normal.depthTexture },
          texel: { value: new THREE.Vector2() },
          ink: { value: new THREE.Color(PAL.ink) },
          depthScale: { value: 1 },
          weight: { value: 1 },
        },
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform sampler2D tColor, tNormal, tDepth;
          uniform vec2 texel; uniform vec3 ink; uniform float depthScale;
          uniform float weight; // 1 when the board is big on screen, down to 0 when it's small
          float D(vec2 o){ return texture2D(tDepth, vUv + o * texel).x; }
          vec3 neutral(vec3 color){
            const float start = 0.8 - 0.04;
            const float desat = 0.15;
            float x = min(color.r, min(color.g, color.b));
            float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
            color -= offset;
            float peak = max(color.r, max(color.g, color.b));
            if (peak < start) return color;
            const float dd = 1.0 - start;
            float newPeak = 1.0 - dd * dd / (peak + dd - start);
            color *= newPeak / peak;
            float g = 1.0 - 1.0 / (desat * (peak - newPeak) + 1.0);
            return mix(color, vec3(newPeak), g);
          }
          vec3 N(vec2 o){ return texture2D(tNormal, vUv + o * texel).xyz * 2.0 - 1.0; }
          void main(){
            vec4 col = texture2D(tColor, vUv);
            float d = D(vec2(0.0));
            // Laplacian of linear (orthographic) depth: zero on flat surfaces, spikes at silhouettes.
            float lap = abs(D(vec2(1.0,0.0)) + D(vec2(-1.0,0.0)) - 2.0*d) + abs(D(vec2(0.0,1.0)) + D(vec2(0.0,-1.0)) - 2.0*d);
            float de = smoothstep(0.45, 1.0, lap * depthScale);
            vec3 n = N(vec2(0.0));
            float ne = (1.0 - dot(n, N(vec2(1.0,0.0)))) + (1.0 - dot(n, N(vec2(-1.0,0.0))))
                     + (1.0 - dot(n, N(vec2(0.0,1.0)))) + (1.0 - dot(n, N(vec2(0.0,-1.0))));
            float nEdge = smoothstep(0.6, 1.3, ne);
            // Silhouettes get a full, near-ink line (that's what makes it read as a drawing);
            // the ink is warmed by the colour it edges, and creases (tile bevels, rungs, folds)
            // draw a little lighter so small boards don't turn into a mesh of black.
            // Pieces and board get a gentle highlight roll-off (Khronos PBR Neutral), so glossy
            // highlights never burn out; the empty page behind them keeps its exact colour.
            vec3 c = col.rgb;
            if (d < 0.9999) c = neutral(c);
            vec3 line = mix(c * 0.1, ink, 0.65);
            // A small board keeps its outline but lightens it, and lets the fine inner lines (tile
            // bevels, rungs, scales) fade most, so pieces read as shapes instead of dark tangles.
            float e = max(de * mix(0.85, 1.0, weight), nEdge * 0.7 * mix(0.3, 1.0, weight));
            gl_FragColor = vec4(mix(c, line, e), 1.0);
            #include <colorspace_fragment>
          }`,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.quadScene.add(this.quad);
  }

  /** Multisampling smooths the drawing's edges; slow phones go without it. */
  setSamples(n: number) {
    if (this.color.samples === n) return;
    this.color.samples = n;
    this.color.dispose();
  }

  private size = { W: 1, H: 1, dpr: 1 };
  private weight = 1;

  setSize(w: number, h: number, dpr: number) {
    const W = Math.max(1, Math.floor(w * dpr));
    const H = Math.max(1, Math.floor(h * dpr));
    this.color.setSize(W, H);
    this.normal.setSize(W, H);
    this.size = { W, H, dpr };
    this.applyWeight();
  }

  /**
   * How big the board is on screen, in CSS pixels per board unit (a square is about one unit).
   * Lines are drawn a fixed number of pixels wide, so on a small board (a phone, the lobby,
   * zoomed out) they'd cover far more of each piece. Below about 55 px a square they lighten,
   * the fine inner lines most, reaching their lightest at about 18 px.
   */
  setScale(ppu: number) {
    const w = THREE.MathUtils.smoothstep(ppu, 18, 55);
    if (Math.abs(w - this.weight) < 0.01) return;
    this.weight = w;
    this.applyWeight();
  }

  private applyWeight() {
    const { W, H, dpr } = this.size;
    const u = this.quad.material.uniforms;
    u.weight.value = this.weight;
    // Width stays put: thinner sampling also weakens the edge detection, and the outline goes.
    const thick = Math.max(1, dpr * 0.85);
    u.texel.value.set(thick / W, thick / H);
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.OrthographicCamera) {
    this.quad.material.uniforms.depthScale.value = (cam.far - cam.near) / 0.12;
    r.shadowMap.needsUpdate = true;

    cam.layers.set(0);
    scene.overrideMaterial = this.normalMat;
    r.setRenderTarget(this.normal);
    r.setClearColor(0x8080ff, 1);
    r.clear();
    r.render(scene, cam);
    scene.overrideMaterial = null;

    cam.layers.enable(LAYER_FX);
    r.setRenderTarget(this.color);
    r.setClearColor(this.bg, 1);
    r.clear();
    r.render(scene, cam);

    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }

  dispose() {
    this.color.dispose();
    this.normal.dispose();
    this.normalMat.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}

// ---------------------------------------------------------------- scene

interface Tween {
  start: number;
  dur: number;
  ease: (t: number) => number;
  fn: (t: number) => void;
  resolve: () => void;
}

interface Path3 {
  at(u: number): THREE.Vector3;
  length: number;
}

/** A patch of board something lies on: snakes keep clear of each other's, pawns stand on top. */
interface Footprint {
  x: number;
  z: number;
  /** height of the top of whatever lies here */
  top: number;
  /** half-width, seen from above */
  r: number;
}

interface SnakeRig {
  head: THREE.Group;
  restQuat: THREE.Quaternion;
  tongue: THREE.Object3D;
  jaw: THREE.Object3D;
  forward: THREE.Vector3;
  rest: THREE.Vector3;
  path: Path3;
  body: SnakeBody;
  /** Set while the snake is biting a pawn, so an idle tongue flick leaves it alone. */
  busy?: boolean;
}

interface LadderRig {
  path: Path3;
  rungs: number;
  /** The parts, kept so the ladder can grow from its foot to its top at the start of a game. */
  grow: LadderParts;
}

interface LadderParts {
  group: THREE.Group;
  rails: { mesh: THREE.Mesh; curve: THREE.Curve<THREE.Vector3> }[];
  /** Index entries per length segment of a rail. */
  stride: number;
  segs: number;
  /** A rounded tip on each rail's growing end, so the open tube never shows. */
  tips: THREE.Mesh[];
  rungs: { mesh: THREE.Mesh; u: number }[];
  feet: { mesh: THREE.Mesh; end: 0 | 1 }[];
  top: THREE.Vector3;
}

/** The body as built, kept so the snake can slither onto the board at the start of a game. */
interface SnakeBody {
  mesh: THREE.Mesh;
  spine: THREE.CatmullRomCurve3;
  radius: (t: number) => number;
  segs: number;
  /** Index entries per body segment (one ring of quads). */
  stride: number;
}

/**
 * Called as the board sets itself up at the start of a game, so the game can play sounds.
 * Indexes count in the order the pieces arrive.
 */
export interface IntroHooks {
  onRow?: (row: number) => void;
  onFlag?: () => void;
  onLadder?: (i: number) => void;
  onSnake?: (i: number) => void;
  onPawn?: (i: number) => void;
  onDie?: (strength: number) => void;
}

/** One piece's part in the set-up: runs for `dur` ms from `at`, with an optional cue on the way. */
interface IntroStep {
  at: number;
  dur: number;
  run: (k: number) => void;
  /** Fires once when the step passes this point (0..1), unless the set-up is skipped. */
  cueAt?: number;
  cue?: () => void;
  k: number;
}

export interface MoveHooks {
  /** Called as each hop takes off. If it returns a promise (a spoken count), the next hop waits for it. */
  onStep?: (i: number, square: number) => Promise<void> | void;
  onHop?: (i: number, square: number) => void;
  onLand?: () => void;
  onJump?: (kind: "ladder" | "snake") => void;
  onRung?: (i: number) => void;
  onBite?: () => void;
  onJumpEnd?: (kind: "ladder" | "snake") => void;
}

export class BoardScene {
  private renderer: THREE.WebGLRenderer;
  private ink = new InkPass();
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
  private host: HTMLElement;
  private ro: ResizeObserver;
  private dpr = 1;

  private props = new THREE.Group();
  private tiles!: THREE.InstancedMesh;
  private tileBase: THREE.Color[] = [];
  private numbers!: THREE.MeshBasicMaterial;
  private startPrint = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  /** Close up, the point a one-finger spin turns the board about (the pawn whose turn it is). */
  private spinPivot: THREE.Vector3 | null = null;
  private tokens: THREE.Group[] = [];
  private players: Player[] = [];
  private positions: number[] = [];
  private ladders = new Map<number, LadderRig>();
  private snakes = new Map<number, SnakeRig>();
  private flickTimer = 0;
  private lost = false;
  /** Called when the browser takes the graphics context away (the board can't draw). */
  onContextLost?: () => void;
  /** Called when the browser gives the graphics context back. */
  onContextRestored?: () => void;
  private ground: Footprint[] = [];
  private die!: THREE.Mesh;
  private marker: THREE.Mesh;
  private activeIndex = -1;
  private dust: THREE.Mesh[] = [];
  private confetti!: THREE.InstancedMesh;
  private confettiState: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; live: boolean }[] = [];
  private confettiUntil = 0;
  private theme: Theme = THEMES[0];
  private board: BoardLayout | null = null;
  private mat = {} as Record<"plinth" | "frame" | "pad" | "well" | "flag", THREE.MeshStandardMaterial>;
  private overlay: HTMLDivElement;
  private shakeAmp = 0;
  private rattling = false;
  private flag!: THREE.Group;
  private flagCloth!: THREE.Mesh;
  /** The coloured frame round each snake-head square, by square. */
  private headFrames = new Map<number, THREE.Mesh>();
  /** How many squares have their number printed, counted along the path (all of them outside the set-up). */
  private numbersShown = { value: 1000 };
  /** The set-up animation, while it plays. */
  private introFresh = false;
  private introRun: { advance: (ms: number) => void; finish: () => void } | null = null;

  // camera state
  private az = THREE.MathUtils.degToRad(-45);
  private el = ISO_EL;
  private zoom = 1;
  private vaz = 0;
  private dragging = false;
  private attract = false;
  private warmTimer = 0;
  mode: ViewMode = "iso";
  /** 0 in the 3D view, 1 in the top view: eases the board, the fit and the shadows between the two. */
  private topness = 0;
  private sun!: THREE.DirectionalLight;
  private env: THREE.Texture;
  private frameRect: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private extentCache = new Map<number, { hx: number; hy: number }>();
  /** A tall, narrow frame (a phone held upright). */
  private compact = false;
  /** Screen offset (CSS px) of the board inside its frame, for looking around when zoomed in. */
  private pan = new THREE.Vector2();
  /** Pixels per world unit at zoom 1, from the last fit. */
  private ppuBase = 1;
  /** On phones the camera follows the moving pawn, then settles back on the view saved here. */
  private follow: THREE.Object3D | null = null;
  private settle: { zoom: number; pan: THREE.Vector2 } | null = null;

  // close-up play on phones (see CLOSE_SQ)
  /** The screen is a phone's. */
  private phone = false;
  /** A game is on screen on a phone, so the camera plays close up, centred on `lookNow`. */
  private close = false;
  /** The square size (CSS px) the player has pinched to, and the size on screen right now. */
  private closeSq = CLOSE_SQ;
  private sqNow = CLOSE_SQ;
  private sqVel = 0;
  /** The point of the table at the middle of the frame, and how fast it's gliding. */
  private lookNow = new THREE.Vector3();
  private lookVel = new THREE.Vector3();
  /** Where the camera is gliding to: a piece it keeps in the middle, else a fixed point. */
  private lookAt: THREE.Object3D | null = null;
  private lookGoal = new THREE.Vector3();
  /** Pop-ups over squares, kept over their square as the camera moves. */
  private callouts: { el: HTMLElement; at: THREE.Vector3; big: boolean }[] = [];

  private tweens: Tween[] = [];
  private queued = false;
  private last = 0;
  private disposed = false;
  private speed = 1;
  private reduced = false;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;
    this.renderer.domElement.className = "board-canvas";
    host.appendChild(this.renderer.domElement);
    this.overlay = document.createElement("div");
    this.overlay.className = "scene-overlay";
    host.appendChild(this.overlay);

    // Phones drop the graphics context when memory runs short or the app goes to the background.
    // Hold off drawing until it's back, and tell the page so it can explain and recover.
    const canvas = this.renderer.domElement;
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
      this.onContextLost?.();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      this.lost = false;
      this.onContextRestored?.();
    });

    this.reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (this.reduced) this.speed = 0.3;

    // A soft studio room for the pieces to reflect, so rounded things look rounded.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.45;

    this.buildLights();
    this.buildTable();
    this.buildDie();
    this.buildFx();
    this.scene.add(this.props);

    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 4), gloss("#ffffff", undefined, { flatShading: true, roughness: 0.2 }));
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;
    this.scene.add(this.marker);

    this.applyQuality();
    this.bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.flickTimer = window.setInterval(() => this.flickTongues(), FLICK_EVERY);
  }

  // ================================================================ build

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#E6D9C2", 0.75));
    // The sun comes in from the side, so every piece has a lit side, a shaded side and a shadow.
    const sun = (this.sun = new THREE.DirectionalLight("#FFF4E2", 2.5));
    sun.position.set(-8, 12, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 3;
    this.scene.add(sun);

    // The table itself: only the shadows show, so the board sits on the page.
    const ground = fxOnly(new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: PAL.ink, opacity: 0.16 })));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.08;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  private buildTable() {
    const th = this.theme;
    this.mat.plinth = paint(th.plinth);
    this.mat.frame = paint(th.frame);
    this.mat.pad = paint(th.pad);
    this.mat.well = paint("#ffffff", feltTex(th.felt), { roughness: 1 });
    this.mat.flag = paint("#ffffff", flagTex(th.flag));
    const plinth = new THREE.Mesh(new RoundedBoxGeometry(11.5, 0.42, 12.9, 3, 0.16), this.mat.plinth);
    plinth.position.set(0, -0.87, 0.7);
    const frame = new THREE.Mesh(new RoundedBoxGeometry(10.9, 0.6, 12.3, 3, 0.14), this.mat.frame);
    frame.position.set(0, -0.44, 0.7);
    for (const m of [plinth, frame]) {
      m.castShadow = true;
      m.receiveShadow = true;
    }

    // 100 separate tiles so each one can react when a token lands on it.
    this.tiles = new THREE.InstancedMesh(new RoundedBoxGeometry(0.92, 0.26, 0.92, 3, 0.06), paint("#ffffff", undefined, { roughness: 0.6 }), 100);
    this.tiles.castShadow = true;
    this.tiles.receiveShadow = true;
    const m = new THREE.Matrix4();
    for (let sq = 1; sq <= 100; sq++) {
      const p = sqPos(sq);
      m.makeTranslation(p.x, -0.13, p.z);
      this.tiles.setMatrixAt(sq - 1, m);
    }
    this.paintTiles();

    // Numbers are painted on a transparent sheet that lies on the tile tops.
    this.numbers = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    // While the board sets itself up, each number is printed the moment its tile lands: the
    // sheet works out which square it is drawing and hides the ones still to come.
    this.numbers.onBeforeCompile = (sh) => {
      sh.uniforms.uShown = this.numbersShown;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vSq;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvSq = uv;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vSq;\nuniform float uShown;").replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          float row = floor(clamp(vSq.y, 0.0, 0.999) * 10.0);
          float col = floor(clamp(vSq.x, 0.0, 0.999) * 10.0);
          float idx = row * 10.0 + (mod(row, 2.0) < 0.5 ? col : 9.0 - col);
          diffuseColor.a *= clamp((uShown - idx) * 0.5, 0.0, 1.0);
        }`,
      );
    };
    const sheet = fxOnly(new THREE.Mesh(new THREE.PlaneGeometry(10, 10), this.numbers));
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.y = 0.004;
    this.paintNumbers();
    document.fonts?.load('400 60px "Bungee"').then(() => {
      if (!this.disposed) {
        this.paintNumbers();
        this.requestRender();
      }
    });

    // Front lip: start pad and dice well.
    const pad = new THREE.Mesh(new RoundedBoxGeometry(4.5, 0.26, 1.05, 2, 0.08), this.mat.pad);
    pad.position.set(-3.0, -0.13, START_Z);
    const well = new THREE.Mesh(new RoundedBoxGeometry(4.5, 0.08, 1.05, 2, 0.04), this.mat.well);
    well.position.set(3.0, -0.14, START_Z);
    for (const o of [pad, well]) o.receiveShadow = true;
    pad.castShadow = true;

    const label = fxOnly(new THREE.Mesh(new THREE.PlaneGeometry(START_PRINT.w, START_PRINT.h), this.startPrint));
    label.rotation.x = -Math.PI / 2;
    label.position.set(-3.0, 0.004, START_Z);
    this.paintStart();
    document.fonts?.load('400 60px "Bungee"').then(() => {
      if (!this.disposed) {
        this.paintStart();
        this.requestRender();
      }
    });

    // Finish flag on 100: a dark base (square 100 is gold, so a gold base would vanish into it), a
    // white pole with a gold knob, and a checked flag made as a thin slab of cloth (not a single
    // sheet), so it is solid and properly lit from behind too.
    const flag = new THREE.Group();
    const goldPaint = paint(PAL.gold, undefined, { roughness: 0.3, metalness: 0.15 });
    const basePaint = paint("#2e2924", undefined, { roughness: 0.35, metalness: 0.1 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.07, 24), basePaint);
    base.position.y = 0.035;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1.24, 16), paint("#ffffff", undefined, { roughness: 0.3 }));
    pole.position.y = 0.66;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 14), goldPaint);
    knob.position.y = 1.31;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 0.018, 18, 4, 1), this.mat.flag);
    this.mat.flag.side = THREE.FrontSide;
    cloth.userData.rest = Float32Array.from((cloth.geometry.attributes.position as THREE.BufferAttribute).array);
    cloth.position.set(0.31, 1.03, 0);
    flag.add(base, pole, knob, cloth);
    flag.traverse((o) => (o.castShadow = true));
    const f = sqPos(100);
    flag.position.set(f.x - 0.32, 0, f.z - 0.32);
    flag.rotation.y = -Math.PI / 5;
    this.flag = flag;
    this.flagCloth = cloth;
    this.waveFlag(0, 0.04);

    this.scene.add(plinth, frame, this.tiles, sheet, pad, well, label, flag);
  }

  /**
   * The start pad's print, in the same ink and lettering as the square numbers so it reads as part
   * of the board: a dashed box the pawns wait in, and START with an arrow along the first row.
   */
  private paintStart() {
    const PX = 256; // canvas px per world unit, about what the square numbers get
    const W = Math.round(START_PRINT.w * PX);
    const H = Math.round(START_PRINT.h * PX);
    const ink = PAL.ink;
    const tex = canvasTex(W, H, (g) => {
      const inset = 0.07 * PX;
      const r = 0.12 * PX;
      g.strokeStyle = ink;
      g.globalAlpha = 0.6;
      g.lineWidth = 0.04 * PX;
      g.setLineDash([0.16 * PX, 0.1 * PX]);
      // Drawn with arcTo rather than roundRect, which older iPhones' Safari doesn't have.
      const [x0, y0, x1, y1] = [inset, inset, W - inset, H - inset];
      g.beginPath();
      g.moveTo(x0 + r, y0);
      g.arcTo(x1, y0, x1, y1, r);
      g.arcTo(x1, y1, x0, y1, r);
      g.arcTo(x0, y1, x0, y0, r);
      g.arcTo(x0, y0, x1, y0, r);
      g.closePath();
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
      g.fillStyle = ink;
      g.font = `400 ${0.36 * PX}px "Bungee", sans-serif`;
      g.textAlign = "right";
      g.textBaseline = "middle";
      const right = W - 0.3 * PX;
      const tri = 0.2 * PX;
      // A solid arrow after the word, pointing the way the first row runs (1 to 10).
      g.beginPath();
      g.moveTo(right, H / 2);
      g.lineTo(right - tri * 0.9, H / 2 - tri * 0.6);
      g.lineTo(right - tri * 0.9, H / 2 + tri * 0.6);
      g.closePath();
      g.fill();
      g.fillText("START", right - tri * 0.9 - 0.12 * PX, H / 2 + 0.02 * PX);
    });
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.startPrint.map?.dispose();
    this.startPrint.map = tex;
    this.startPrint.needsUpdate = true;
  }

  private paintNumbers() {
    const N = 2048;
    const cell = N / 10;
    const tex = canvasTex(N, N, (g) => {
      g.textBaseline = "top";
      for (let sq = 1; sq <= 100; sq++) {
        const { row, col } = squareToCell(sq);
        const x = col * cell;
        const y = (9 - row) * cell;
        if (sq === 100) {
          g.fillStyle = PAL.ink;
          g.font = '400 64px "Bungee", sans-serif';
          g.textAlign = "center";
          g.fillText("100", x + cell / 2, y + cell - 86);
          continue;
        }
        // From straight above, and on a phone's small board, the numbers are what you read the
        // board by, so they get bigger and darker there, and the printed motifs (pure decoration)
        // step aside.
        const top = this.mode === "top" || this.compact;
        g.fillStyle = top ? "rgba(27,23,18,0.92)" : "rgba(27,23,18,0.8)";
        g.font = `400 ${this.compact ? 74 : top ? 68 : 60}px "Bungee", sans-serif`;
        g.textAlign = "left";
        g.fillText(String(sq), x + 18, y + 14);
        // a little printed motif on some squares, so each theme feels like its own set
        if (!top && (sq * 7) % 5 === 0 && !this.board?.ladders.some(([f]) => f === sq) && !this.board?.snakes.some(([f]) => f === sq)) {
          drawMotif(g, this.theme.motif, x + cell * 0.68, y + cell * 0.7, cell * 0.17);
        }
      }
    });
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.numbers.map?.dispose();
    this.numbers.map = tex;
    this.numbers.needsUpdate = true;
  }

  private buildDie() {
    const faces = [3, 4, 1, 6, 2, 5]; // BoxGeometry group order: +x -x +y -y +z -z
    const pips: Record<number, [number, number][]> = {
      1: [[0.5, 0.5]],
      2: [[0.27, 0.27], [0.73, 0.73]],
      3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
      4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
      5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
      6: [[0.28, 0.24], [0.28, 0.5], [0.28, 0.76], [0.72, 0.24], [0.72, 0.5], [0.72, 0.76]],
    };
    const mats = faces.map((v) =>
      gloss(
        "#ffffff",
        canvasTex(128, 128, (g) => {
          g.fillStyle = PAL.cream;
          g.fillRect(0, 0, 128, 128);
          g.fillStyle = v === 1 ? "#E8462B" : PAL.ink;
          for (const [x, y] of pips[v]) {
            g.beginPath();
            g.arc(x * 128, y * 128, v === 1 ? 17 : 11.5, 0, Math.PI * 2);
            g.fill();
          }
        }),
        { roughness: 0.3, clearcoat: 0.6 },
      ),
    );
    this.die = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 4, 0.09), mats);
    this.die.castShadow = true;
    this.die.userData.faces = faces;
    this.die.position.copy(DIE_REST);
    this.die.quaternion.copy(this.dieQuat(5, 0.4));
    this.scene.add(this.die);
  }

  private dieQuat(value: number, yaw: number) {
    const normals = [
      new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1),
    ];
    const n = normals[(this.die.userData.faces as number[]).indexOf(value)];
    const q = new THREE.Quaternion().setFromUnitVectors(n, UP);
    return new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(q);
  }

  private buildFx() {
    for (let i = 0; i < 10; i++) {
      const ring = fxOnly(
        new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 40), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.dust.push(ring);
      this.scene.add(ring);
    }
    const COUNT = 300;
    this.confetti = fxOnly(
      new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.17), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), COUNT),
    );
    this.confetti.visible = false;
    this.confetti.frustumCulled = false;
    for (let i = 0; i < COUNT; i++) {
      this.confettiState.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), live: false });
      this.confetti.setColorAt(i, new THREE.Color("#ffffff"));
    }
    this.scene.add(this.confetti);
  }

  // ================================================================ board props

  setTheme(theme: Theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    this.ink.bg.set(theme.bg);
    this.mat.plinth.color.set(theme.plinth);
    this.mat.frame.color.set(theme.frame);
    this.mat.pad.color.set(theme.pad);
    this.mat.well.map?.dispose();
    this.mat.well.map = feltTex(theme.felt);
    this.mat.flag.map?.dispose();
    this.mat.flag.map = flagTex(theme.flag);
    this.mat.well.needsUpdate = this.mat.flag.needsUpdate = true;
    this.paintTiles();
    if (this.board) this.buildBoard(this.board);
    else this.paintNumbers();
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  private paintTiles() {
    const th = this.theme;
    for (let sq = 1; sq <= 100; sq++) {
      const { row, col } = squareToCell(sq);
      this.tileBase[sq - 1] = new THREE.Color(sq === 100 ? th.gold : (row + col) % 2 === 0 ? th.light : th.bands[Math.floor(row / 2)]);
    }
    this.refreshTiles();
  }

  /**
   * The colour a square shows. In the top view the plain checker fades toward the light squares,
   * so the snakes and ladders are the boldest things on the board; snake-head squares and 100
   * keep their colour.
   */
  private shownTile(sq: number, out: THREE.Color) {
    out.copy(this.tileBase[sq - 1]);
    if (this.topness > 0 && sq !== 100 && !this.board?.snakes.some(([h]) => h === sq)) {
      out.lerp(TMP_COLOR.set(this.theme.light), TOP_CALM * this.topness);
    }
    return out;
  }

  private refreshTiles() {
    const c = new THREE.Color();
    for (let sq = 1; sq <= 100; sq++) this.tiles.setColorAt(sq - 1, this.shownTile(sq, c));
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
  }

  setBoard(board: BoardLayout) {
    this.skipIntro();
    // The lobby already shows the board a new game starts on; building it again would only cost time.
    if (board === this.board) return;
    this.buildBoard(board);
  }

  private buildBoard(board: BoardLayout) {
    this.board = board;
    this.warmSoon();
    this.paintNumbers();
    disposeTree(this.props);
    this.ladders.clear();
    this.snakes.clear();
    this.headFrames.clear();
    board.ladders.forEach(([f, t]) => this.addLadder(f, t));
    // Snakes lie flat on the board and never touch (the layouts guarantee room for that). Long
    // snakes go down first and get the widest curves; each later one picks the liveliest curve
    // that still keeps clear of everything already placed, ladder feet included.
    const placed: Footprint[] = board.ladders.flat().map((sq) => {
      const p = sqPos(sq);
      return { x: p.x, z: p.z, top: 0, r: 0.24 };
    });
    const order = board.snakes.map((_, i) => i);
    const span = ([f, t]: [number, number]) => sqPos(f).distanceTo(sqPos(t));
    order.sort((a, b) => span(board.snakes[b]) - span(board.snakes[a]));
    this.ground = [];
    for (const i of order) {
      const lies = this.addSnake(board.snakes[i][0], board.snakes[i][1], i, placed);
      placed.push(...lies);
      this.ground.push(...lies);
    }
    // Frame the square under each head in that snake's colour and tint it lightly, so it's
    // plain which square bites.
    this.paintTiles();
    board.snakes.forEach(([h], i) => {
      const color = this.theme.snakes[i % this.theme.snakes.length].base;
      this.tileBase[h - 1].lerp(new THREE.Color(color), 0.22);
      const frame = new THREE.Mesh(TILE_FRAME.clone(), paint(color)); // props are disposed on rebuild
      frame.position.copy(sqPos(h)).setY(0.002);
      frame.receiveShadow = true;
      this.props.add(frame);
      this.headFrames.set(h, frame);
    });
    this.refreshTiles();
    this.requestRender();
  }

  private addLadder(from: number, to: number) {
    const A = sqPos(from);
    const B = sqPos(to);
    const flat = B.clone().sub(A);
    const L = flat.length();
    const dir = flat.clone().normalize();
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    const H = Math.min(0.45 + L * 0.24, 1.55);
    const center = new THREE.CubicBezierCurve3(
      A.clone().setY(0.02),
      A.clone().addScaledVector(dir, L * 0.1).setY(H * 1.3),
      B.clone().addScaledVector(dir, -L * 0.1).setY(H * 1.3),
      B.clone().setY(0.02),
    );
    const arc = center.getLength();
    const half = 0.21;

    const th = this.theme;
    const railTex = railTexture(th.railStyle, th.rail);
    railTex.repeat.set(Math.max(2, Math.round(arc * (th.railStyle === "candy" ? 3.2 : 1.4))), 1);
    const railMat = paint("#ffffff", railTex, { roughness: th.railStyle === "candy" ? 0.25 : 0.5 });
    const rungMat = paint(th.railStyle === "bamboo" ? th.rail : th.rung);
    const footMat = paint(th.rail);
    const g = new THREE.Group();
    const RAIL_SEGS = 72;
    const RAIL_RADIAL = 14;
    const parts: LadderParts = { group: g, rails: [], stride: RAIL_RADIAL * 6, segs: RAIL_SEGS, tips: [], rungs: [], feet: [], top: B };
    const tipGeo = new THREE.SphereGeometry(0.058, 14, 10);
    for (const s of [-1, 1]) {
      const off = perp.clone().multiplyScalar(half * s);
      const rail = new THREE.CatmullRomCurve3(
        Array.from({ length: 33 }, (_, i) => center.getPointAt(i / 32).add(off)),
      );
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(rail, RAIL_SEGS, 0.058, RAIL_RADIAL), railMat);
      g.add(mesh);
      parts.rails.push({ mesh, curve: rail });
      const tip = new THREE.Mesh(tipGeo, railMat);
      tip.visible = false;
      g.add(tip);
      parts.tips.push(tip);
      for (const end of [0, 1] as const) {
        const foot = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.1, 0.17, 1, 0.03), footMat);
        foot.position.copy(center.getPointAt(end).add(off)).setY(0.04);
        g.add(foot);
        parts.feet.push({ mesh: foot, end });
      }
    }
    const rungs = Math.max(3, Math.round(arc / 0.3));
    const rungGeo = new THREE.CylinderGeometry(0.034, 0.034, half * 2, 14);
    rungGeo.rotateZ(Math.PI / 2);
    const yaw = Math.atan2(-perp.z, perp.x);
    for (let k = 1; k < rungs; k++) {
      const rung = new THREE.Mesh(rungGeo, rungMat);
      rung.position.copy(center.getPointAt(k / rungs));
      rung.rotation.y = yaw;
      g.add(rung);
      parts.rungs.push({ mesh: rung, u: k / rungs });
    }
    g.traverse((o) => {
      o.castShadow = true;
    });
    this.props.add(g);
    this.ladders.set(from, {
      path: { at: (u) => center.getPointAt(clamp01(u)).add(new THREE.Vector3(0, 0.03, 0)), length: arc },
      rungs,
      grow: parts,
    });
  }

  /** Height of whatever lies on the board at p (a snake's back or head), so pawns stand on top. */
  private groundAt(p: THREE.Vector3) {
    let y = 0;
    for (const g of this.ground) if (Math.hypot(p.x - g.x, p.z - g.z) < g.r + 0.1) y = Math.max(y, g.top);
    return y;
  }
  private onGround(p: THREE.Vector3) {
    p.y = this.groundAt(p);
    return p;
  }

  private addSnake(head: number, tail: number, index: number, placed: Footprint[]): Footprint[] {
    const style = this.theme.skin;
    const pal = this.theme.snakes[index % this.theme.snakes.length];
    const A = sqPos(head);
    const B = sqPos(tail);
    const dir = B.clone().sub(A).normalize();
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    // The head is centred on its square; the body starts just behind it and ends on the tail square.
    const P0 = A.clone().addScaledVector(dir, HEAD_CENTRE);
    const L = P0.distanceTo(B);
    const waves = Math.max(1, Math.round(L / 1.9)) + 0.5;
    const ss = THREE.MathUtils.smoothstep;
    // Body profile: a slimmer neck, full through the middle, then a long taper to a sharp tip.
    const R = 0.22;
    const radius = (t: number) => R * (0.7 + 0.3 * ss(t, 0, 0.14)) * (1 - 0.3 * ss(t, 0.3, 0.8)) * Math.pow(1 - ss(t, 0.7, 1), 0.85);
    const BELLY = 0.7; // the underside is flat, so the whole body rests on the board

    // The curve starts straight, so the head lies along the board, and calms down at the tail.
    const n = Math.max(30, Math.round(L * 14));
    const env = (t: number) => ss(t, 0, 0.22) * (1 - 0.35 * ss(t, 0.8, 1));
    const path = (amp: number) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n;
        const side = Math.sin(t * Math.PI * waves) * amp * env(t);
        return P0.clone().lerp(B, t).addScaledVector(perp, side).setY(radius(t) * BELLY);
      });
    const clear = (pts: THREE.Vector3[]) =>
      pts.every((p, i) => placed.every((o) => Math.hypot(p.x - o.x, p.z - o.z) - radius(i / n) * 1.14 - o.r > 0.07));
    const maxAmp = Math.min(0.4, 0.14 + L * 0.045);
    let pts = path(0);
    pick: for (const k of [1, 0.8, 0.6, 0.42, 0.26, 0.12]) {
      for (const sign of index % 2 ? [1, -1] : [-1, 1]) {
        const cand = path(maxAmp * k * sign);
        if (clear(cand)) {
          pts = cand;
          break pick;
        }
      }
    }
    const fwd = dir.clone().negate();
    const spine = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    const length = spine.getLength();

    // Our own tube instead of TubeGeometry: the frame is kept level, so v = 0 is always the
    // snake's back and v = 0.5 its belly. Patterns stay on top and the belly stays underneath.
    const segs = Math.round(L * 36) + 60;
    const radial = 24;
    const TILE = 0.9; // world units of body per texture repeat
    const posArr: number[] = [];
    const uvArr: number[] = [];
    const idx: number[] = [];
    const side = new THREE.Vector3();
    const up = new THREE.Vector3();
    const prevSide = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = spine.getPointAt(t);
      const T = spine.getTangentAt(t);
      side.crossVectors(T, UP);
      if (side.lengthSq() < 1e-6) side.copy(prevSide);
      side.normalize();
      prevSide.copy(side);
      up.crossVectors(side, T).normalize();
      const r = radius(t);
      for (let j = 0; j <= radial; j++) {
        const th = (j / radial) * Math.PI * 2;
        const x = Math.sin(th) * r * 1.14;
        const y = Math.max(Math.cos(th) * r, -BELLY * r);
        posArr.push(c.x + side.x * x + up.x * y, c.y + side.y * x + up.y * y, c.z + side.z * x + up.z * y);
        uvArr.push((t * length) / TILE, j / radial);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b2 = a + radial + 1;
        idx.push(a, a + 1, b2, b2, a + 1, b2 + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(posArr, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvArr, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    const skin = skinTexture(style, pal.base, pal.band);
    skin.wrapS = THREE.RepeatWrapping;
    skin.anisotropy = 4;
    const gummy = style === "swirl";
    const body = new THREE.Mesh(
      geo,
      gloss("#ffffff", skin, {
        bumpMap: gummy ? null : SCALE_BUMP(),
        bumpScale: 1.6,
        roughness: gummy ? 0.22 : 0.42,
        clearcoat: gummy ? 1 : 0.4,
        clearcoatRoughness: gummy ? 0.06 : 0.3,
      }),
    );
    body.castShadow = true;
    body.receiveShadow = true;

    // The head's back ring sits on the end of the neck, so the two read as one animal.
    const p0 = spine.getPointAt(0);
    const { group: headG, tongue, jaw } = snakeHead(style, pal.base, pal.band);
    headG.position.copy(p0);
    headG.lookAt(p0.clone().add(fwd));
    headG.updateMatrixWorld();

    this.props.add(body, headG);
    this.snakes.set(head, {
      head: headG,
      restQuat: headG.quaternion.clone(),
      tongue,
      jaw,
      forward: fwd,
      rest: headG.position.clone(),
      body: { mesh: body, spine, radius, segs, stride: radial * 6 },
      path: {
        at: (u) => {
          const t = clamp01(u);
          return spine.getPointAt(t).add(new THREE.Vector3(0, radius(t) + 0.02, 0));
        },
        length,
      },
    });

    // Report where this snake lies: for snakes placed after it, and for pawns to stand on.
    const out: Footprint[] = [];
    const samples = Math.max(40, Math.round(length / 0.08));
    for (let k = 0; k <= samples; k++) {
      const t = k / samples;
      const c = spine.getPointAt(t);
      out.push({ x: c.x, z: c.z, top: c.y + radius(t), r: radius(t) * 1.14 });
    }
    for (const z of [-0.06, 0.08, 0.22, 0.36, 0.5]) {
      const c = p0.clone().addScaledVector(fwd, z);
      out.push({ x: c.x, z: c.z, top: p0.y + 0.2, r: 0.26 });
    }
    return out;
  }

  // ================================================================ tokens

  setPlayers(players: Player[], positions: number[]) {
    this.skipIntro();
    const same =
      players.length === this.players.length &&
      players.every((p, i) => p.color === this.players[i].color && p.mark === this.players[i].mark);
    if (same) {
      this.players = players;
      this.setPositions(positions, false);
      this.activeIndex = -1;
      this.marker.visible = false;
      this.requestRender();
      return;
    }
    this.warmSoon();
    for (const t of this.tokens) {
      this.scene.remove(t);
      disposeTree(t);
    }
    this.players = players;
    this.positions = positions.slice();
    this.tokens = players.map((p) => makeToken(p.color, p.mark as Mark));
    this.tokens.forEach((t) => this.scene.add(t));
    this.tokens.forEach((t, i) => t.position.copy(this.slot(i)));
    this.activeIndex = -1;
    this.marker.visible = false;
    this.requestRender();
  }

  setPositions(positions: number[], animate = true) {
    this.positions = positions.slice();
    return Promise.all(
      this.tokens.map((tok, i) => {
        const to = this.slot(i);
        const from = tok.position.clone();
        if (!animate || from.distanceTo(to) < 0.001) {
          tok.position.copy(to);
          return Promise.resolve();
        }
        return this.tween(240, easeOut, (t) => tok.position.lerpVectors(from, to, t));
      }),
    );
  }

  private slot(i: number, positions = this.positions): THREE.Vector3 {
    const sq = positions[i];
    if (sq <= 0) return startPos(i);
    const sharing = positions.map((p, j) => (p === sq ? j : -1)).filter((j) => j >= 0);
    const [ox, oz] = SLOT_OFFSETS[sharing.length - 1][sharing.indexOf(i)];
    return this.onGround(sqPos(sq).add(new THREE.Vector3(ox, 0, oz)));
  }

  setActive(i: number) {
    this.activeIndex = i;
    const tok = this.tokens[i];
    this.marker.visible = !!tok;
    if (!tok) {
      this.leaveClose();
      return;
    }
    (this.marker.material as THREE.MeshStandardMaterial).color.set(this.players[i].color);
    this.hello(tok);
    // On a phone the first turn swoops in from the whole board. After that the camera goes to a
    // person's pawn when their turn comes; a bot's turn goes straight to its throw instead.
    const first = !this.close;
    this.syncClose();
    if (this.close && (first || this.players[i].kind !== "cpu")) this.aim(tok);
    this.requestRender();
  }

  private hello(tok: THREE.Group) {
    const rig = tok.userData.rig as THREE.Group;
    this.tween(460, linear, (t) => {
      rig.position.y = Math.sin(Math.PI * t) * 0.3;
      rig.rotation.y = easeInOut(t) * Math.PI * 2;
    });
  }

  // ================================================================ set-up

  /**
   * The board sets itself up at the start of a game, like a set of pieces laid out one by one:
   * the tiles drop in along the path from 1 to 100, each number printed as its tile lands, the
   * flag goes up on 100, the ladders fly out of the Start box to their squares, the snakes
   * slither in head first, then the pawns drop onto Start and the die into its tray.
   * Resolves when everything is in place, or as soon as skipIntro() cuts it short.
   */
  intro(hooks: IntroHooks = {}): Promise<void> {
    this.skipIntro();
    const board = this.board;
    if (!board || this.reduced) return Promise.resolve();
    const steps: IntroStep[] = [];
    const add = (at: number, dur: number, run: (k: number) => void, cueAt?: number, cue?: () => void) =>
      steps.push({ at, dur, run, cueAt, cue, k: -1 });
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const at3 = new THREE.Vector3();

    // ---- tiles, in path order: each one tips in from above and lands with a little squash
    const TILE_AT = 120;
    const TILE_GAP = 7;
    const TILE_DUR = 300;
    const TILE_LAND = 0.5;
    const tileAt = (sq: number) => TILE_AT + (sq - 1) * TILE_GAP;
    const tileLanded = (sq: number) => tileAt(sq) + TILE_DUR * TILE_LAND;
    for (let sq = 1; sq <= 100; sq++) {
      const home = sqPos(sq);
      const { row } = squareToCell(sq);
      // rows run back and forth, so each row's tiles tip in from the side the path comes from
      const axis = new THREE.Vector3(0, 0, row % 2 ? -1 : 1);
      add(
        tileAt(sq),
        TILE_DUR,
        (k) => {
          if (k <= 0) m.makeScale(0, 0, 0);
          else if (k >= 1) m.makeTranslation(home.x, -0.13, home.z);
          else if (k < TILE_LAND) {
            const f = k / TILE_LAND;
            sc.setScalar(0.5 + 0.5 * easeOut(f));
            at3.set(home.x, -0.13 + 1.5 * (1 - f * f), home.z);
            m.compose(at3, q.setFromAxisAngle(axis, (1 - easeOut(f)) * 0.9), sc);
          } else {
            const w = wobble((k - TILE_LAND) / (1 - TILE_LAND)) * 0.35;
            sc.set(1 + w * 0.4, 1 - w, 1 + w * 0.4);
            at3.set(home.x, -0.26 + 0.13 * sc.y, home.z);
            m.compose(at3, q.identity(), sc);
          }
          this.tiles.setMatrixAt(sq - 1, m);
          this.tiles.instanceMatrix.needsUpdate = true;
        },
        sq % 10 === 1 ? TILE_LAND : undefined,
        sq % 10 === 1 ? () => hooks.onRow?.(row) : undefined,
      );
    }
    add(tileLanded(1) - TILE_GAP, TILE_GAP * 103, (k) => (this.numbersShown.value = k * 103));
    for (const [sq, frame] of this.headFrames) {
      add(tileLanded(sq), 280, (k) => {
        frame.visible = k > 0;
        frame.scale.setScalar(Math.max(0.001, backOut(k)));
      });
    }
    add(
      tileLanded(100),
      420,
      (k) => {
        this.flag.visible = k > 0;
        this.flag.scale.set(1, Math.max(0.001, backOut(clamp01(k / 0.6))), 1);
        const u = Math.max(0.001, easeOut(clamp01((k - 0.35) / 0.65)));
        this.flagCloth.scale.set(u, 1, 1);
        this.flagCloth.position.x = 0.31 * u;
      },
      0,
      () => hooks.onFlag?.(),
    );

    // ---- ladders: each one grows up out of its foot square, rung by rung, to its top square
    const L_AT = 430;
    const L_GAP = 80;
    const ladders = board.ladders.slice().sort((x, y) => x[0] - y[0]);
    ladders.forEach(([from, to], i) => {
      const rig = this.ladders.get(from);
      if (!rig) return;
      const { group, rails, stride, segs, tips, rungs, feet, top } = rig.grow;
      const dur = 240 + rig.path.length * 42;
      const pop = (x: number) => Math.max(0.001, backOut(clamp01(x)));
      add(
        Math.max(L_AT + i * L_GAP, tileLanded(from), tileLanded(to) - dur * 0.8),
        dur,
        (k) => {
          group.visible = k > 0;
          if (k <= 0) return;
          const u = k >= 1 ? 1 : sineInOut(k);
          rails.forEach(({ mesh, curve }, n) => {
            mesh.geometry.setDrawRange(0, k >= 1 ? Infinity : Math.max(1, Math.ceil(u * segs)) * stride);
            tips[n].visible = k < 1;
            if (k < 1) curve.getPointAt(u, tips[n].position);
          });
          for (const r of rungs) r.mesh.scale.setScalar(pop((u - r.u) / 0.08));
          for (const f of feet) f.mesh.scale.setScalar(f.end === 0 ? pop(k / 0.18) : pop((k - 0.86) / 0.14));
        },
        0.9,
        () => {
          hooks.onLadder?.(i);
          this.puff(top, "#ffffff", 0.8);
        },
      );
    });

    // ---- snakes: each grows out of its tail square and slithers up to its head square
    const snakes = board.snakes.slice().sort((a, b) => a[0] - b[0]);
    const S_GAP = Math.min(110, 800 / Math.max(1, snakes.length));
    const S_AT = Math.max(L_AT + ladders.length * L_GAP * 0.6, tileLanded(100));
    const look = new THREE.Vector3();
    snakes.forEach(([h], j) => {
      const rig = this.snakes.get(h);
      if (!rig) return;
      const { mesh, spine, radius, segs, stride } = rig.body;
      const neck = radius(0);
      const dur = 360 + rig.path.length * 40;
      const at = S_AT + j * S_GAP;
      const side = j % 2 ? 1 : -1;
      add(
        at,
        dur,
        (k) => {
          mesh.visible = rig.head.visible = k > 0;
          if (k <= 0) return;
          if (k >= 1) {
            mesh.geometry.setDrawRange(0, Infinity);
            rig.head.position.copy(rig.rest);
            rig.head.quaternion.copy(rig.restQuat);
            rig.head.scale.setScalar(HEAD_SCALE);
            return;
          }
          // u runs down the spine from the tail (1) to the head (0); the body is laid behind the head
          const u = (1 - k) ** 2;
          mesh.geometry.setDrawRange(Math.floor(u * segs) * stride, Infinity);
          spine.getPointAt(u, rig.head.position);
          spine.getTangentAt(u, look).setY(0).normalize().negate();
          rig.head.lookAt(at3.copy(rig.head.position).add(look));
          rig.head.rotateY(Math.sin(k * Math.PI * 7) * 0.32 * (1 - k) * side);
          rig.head.scale.setScalar(HEAD_SCALE * THREE.MathUtils.clamp(radius(u) / neck, 0.3, 1) * clamp01(k / 0.05));
        },
        0,
        () => hooks.onSnake?.(j),
      );
      // once in place, a flick of the tongue
      add(at + dur, 320, (k) => rig.tongue.scale.setScalar(Math.max(0.001, Math.sin(Math.PI * k))));
    });

    // ---- pawns drop onto Start one after another, then the die into its tray
    const P_AT = S_AT + snakes.length * S_GAP * 0.5 + 120;
    const P_GAP = 100;
    const P_DUR = 440;
    const P_LAND = 0.45;
    this.tokens.forEach((tok, i) => {
      const body = tok.userData.rig as THREE.Group;
      const home = this.slot(i);
      const color = this.players[i].color;
      add(
        P_AT + i * P_GAP,
        P_DUR,
        (k) => {
          tok.visible = k > 0;
          if (k < P_LAND) {
            const f = k / P_LAND;
            tok.position.set(home.x, home.y + 2.8 * (1 - f * f), home.z);
            tok.scale.setScalar(0.6 + 0.4 * easeOut(f));
            body.scale.set(0.92, 1.12, 0.92);
            body.rotation.y = (1 - f) * Math.PI;
          } else {
            const w = k >= 1 ? 0 : wobble((k - P_LAND) / (1 - P_LAND)) * 0.3;
            tok.position.copy(home);
            tok.scale.setScalar(1);
            body.scale.set(1 + w, 1 - w, 1 + w);
            body.rotation.y = 0;
          }
        },
        P_LAND,
        () => {
          hooks.onPawn?.(i);
          this.puff(home, color, 1.1);
        },
      );
    });
    const D_AT = P_AT + this.tokens.length * P_GAP + 60;
    const D_DUR = 620;
    const dieEnd = this.die.position.clone();
    const dieQ = this.die.quaternion.clone();
    const axis = new THREE.Vector3(0.4, 0.2, -0.7).normalize();
    const bounces: [number, number, number][] = [[0.42, 0.66, 0.5], [0.66, 0.82, 0.18], [0.82, 0.92, 0.05]];
    const height = (t: number) => {
      if (t < 0.42) return 3 * (1 - (t / 0.42) ** 2);
      for (const [a, b, hh] of bounces) if (t < b) return 4 * hh * ((t - a) / (b - a)) * (1 - (t - a) / (b - a));
      return 0;
    };
    add(D_AT, D_DUR, (k) => {
      this.die.visible = k > 0;
      this.die.position.copy(dieEnd).setY(dieEnd.y + height(k));
      this.die.quaternion.copy(dieQ).premultiply(q.setFromAxisAngle(axis, Math.PI * 4 * (1 - k) ** 1.6));
    });
    [1, 0.5, 0.2, 0.08].forEach((strength, n) => {
      const t = n === 0 ? 0.42 : bounces[n - 1][1];
      add(D_AT + t * D_DUR, 1, () => {}, 0, () => {
        hooks.onDie?.(strength);
        if (n === 0) this.puff(new THREE.Vector3(dieEnd.x, -0.09, dieEnd.z), "#ffffff", 0.9);
      });
    });

    const total = Math.max(...steps.map((s) => s.at + s.dur));
    // Shaders and textures for every piece get ready now, while the whole board still shows, so
    // nothing has to load in the middle of the animation.
    this.warmUp();
    return new Promise((resolve) => {
      const apply = (ms: number, quiet: boolean) => {
        for (const s of steps) {
          const k = clamp01((ms - s.at) / s.dur);
          if (k === s.k) continue;
          s.run(k);
          if (!quiet && s.cue && s.k <= s.cueAt! && k > s.cueAt!) s.cue();
          s.k = k;
        }
      };
      // The set-up keeps its own clock, moved on frame by frame (see frame). A slow frame then
      // only holds the animation for a moment; it never jumps ahead and skips pieces.
      let elapsed = 0;
      const run = {
        advance: (ms: number) => {
          elapsed = Math.min(total, elapsed + ms);
          apply(elapsed, false);
          if (elapsed >= total) run.finish();
        },
        finish: () => {
          if (this.introRun !== run) return;
          this.introRun = null;
          apply(total, true);
          this.numbersShown.value = 1000;
          this.requestRender();
          resolve();
        },
      };
      this.introRun = run;
      // Clear the board before the next frame is drawn, so nothing shows ahead of its turn.
      apply(0, true);
      this.introFresh = true;
      this.requestRender();
    });
  }

  /** Compile every shader and upload every texture the board uses, so first sight costs nothing. */
  private warmUp() {
    this.updateCamera();
    this.renderer.compile(this.scene, this.camera);
    // compile() misses the outline and shadow passes, so draw one real frame too, with the
    // (see-through) dust rings switched on, since they only show up mid-animation.
    const rings = this.dust.filter((d) => !d.visible);
    for (const d of rings) {
      d.visible = true;
      (d.material as THREE.MeshBasicMaterial).opacity = 0;
    }
    this.ink.setScale(this.ppuBase * this.zoom);
    this.ink.render(this.renderer, this.scene, this.camera);
    for (const d of rings) d.visible = false;
    this.scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!mat) return;
      for (const m of Array.isArray(mat) ? mat : [mat]) {
        const tm = m as THREE.MeshStandardMaterial;
        for (const t of [tm.map, tm.bumpMap]) if (t) this.renderer.initTexture(t);
      }
    });
  }

  /**
   * Gets shaders ready while nothing is happening (e.g. in the lobby), so pressing Play doesn't
   * have to wait for them.
   */
  private warmSoon() {
    if (this.warmTimer) return;
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
    this.warmTimer = idle(() => {
      this.warmTimer = 0;
      if (this.disposed || this.introRun) return;
      this.warmUp();
      this.requestRender();
    }) as number;
  }

  /** Puts every piece straight into place if the set-up is still playing. */
  skipIntro() {
    this.introRun?.finish();
  }

  // ================================================================ dice

  /** Throws the 3D die into the well and settles it on `value`. */
  throwDie(value: number, onBounce?: (strength: number) => void) {
    this.rattling = false;
    this.aimDie();
    const end = DIE_REST.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 0.25));
    // Always thrown from the viewer's side of the table.
    const toCam = new THREE.Vector3(Math.sin(this.az), 0, Math.cos(this.az));
    const right = new THREE.Vector3(Math.cos(this.az), 0, -Math.sin(this.az));
    const start = end.clone().addScaledVector(toCam, 1.6).addScaledVector(right, -1.4).setY(3.2);
    const finalQ = this.dieQuat(value, Math.random() * Math.PI * 2);
    const axis = new THREE.Vector3(Math.random() - 0.5, 0.2, Math.random() - 0.5).normalize();
    const spin = Math.PI * (5 + Math.random() * 2);
    const contacts = [0.3, 0.56, 0.74, 0.85];
    const strengths = [1, 0.55, 0.25, 0.1];
    let next = 0;
    const height = (t: number) => {
      if (t < 0.3) return 3.05 * (1 - (t / 0.3) ** 2);
      const arcs: [number, number, number][] = [[0.3, 0.56, 0.6], [0.56, 0.74, 0.22], [0.74, 0.85, 0.07]];
      for (const [a, b, h] of arcs) if (t < b) {
        const k = (t - a) / (b - a);
        return 4 * h * k * (1 - k);
      }
      return 0;
    };
    const q = new THREE.Quaternion();
    return this.tween(1050 * Math.max(this.speed, 0.5), linear, (t) => {
      const e = easeOut(Math.min(1, t * 1.15));
      this.die.position.lerpVectors(start, end, e);
      this.die.position.y = end.y + height(t);
      q.setFromAxisAngle(axis, spin * Math.pow(1 - t, 1.7));
      this.die.quaternion.copy(finalQ).premultiply(q);
      while (next < contacts.length && t >= contacts[next]) {
        onBounce?.(strengths[next]);
        if (next === 0) this.puff(new THREE.Vector3(this.die.position.x, -0.09, this.die.position.z), "#ffffff", 0.9);
        next++;
      }
    }).then(() => {
      this.die.position.copy(end);
      this.die.quaternion.copy(finalQ);
    });
  }

  /** Shake the die in the tray while the player holds Roll. Throwing stops it. */
  holdDie() {
    if (this.rattling) return;
    this.rattling = true;
    this.aimDie();
    const base = this.die.position.clone();
    const q0 = this.die.quaternion.clone();
    const q = new THREE.Quaternion();
    const axis = new THREE.Vector3();
    const tick = () => {
      if (!this.rattling || this.disposed) return;
      axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const lift = 0.06 + Math.random() * 0.1;
      const dx = (Math.random() - 0.5) * 0.14;
      this.tween(95, linear, (t) => {
        if (!this.rattling) return;
        this.die.position.set(base.x + dx * t, base.y + Math.sin(Math.PI * t) * lift, base.z);
        this.die.quaternion.copy(q0).premultiply(q.setFromAxisAngle(axis, Math.sin(Math.PI * t) * 0.5));
      }).then(tick);
    };
    tick();
  }

  /**
   * A pop-up over a square for what just happened: a big word ("Ladder!", "Six!") on a sticker in
   * the moment's colour, an optional detail under it ("+21", "Roll again"), and a burst of sparks
   * for the good ones. Lives in a DOM layer over the canvas.
   */
  callout(
    title: string,
    square: number,
    tone: "good" | "bad" | "gold" | "info" = "info",
    { detail, big = false }: { detail?: string; big?: boolean } = {},
  ) {
    const at = square > 0 ? sqPos(square) : startPos(1);
    at.y += 1.1;
    const el = document.createElement("div");
    el.className = `callout callout-${tone}${big ? " is-big" : ""}`;
    el.style.setProperty("--tilt", `${(Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 3)}deg`);
    const pin = { el, at, big };
    this.updateCamera();
    this.placeCallout(pin);
    this.callouts.push(pin);
    const sparks = tone === "good" || tone === "gold" ? (big ? 14 : 10) : 0;
    el.innerHTML =
      (sparks ? `<span class="burst" aria-hidden="true">${"<i></i>".repeat(sparks)}</span>` : "") +
      `<span class="callout-in"><b></b>${detail ? "<em></em>" : ""}</span>`;
    el.querySelectorAll<HTMLElement>(".burst i").forEach((s, k) => {
      s.style.setProperty("--a", `${(360 / sparks) * k + Math.random() * 18}deg`);
      s.style.setProperty("--r", `${(big ? 70 : 52) + Math.random() * 26}px`);
      s.style.setProperty("--d", `${Math.round(Math.random() * 90)}ms`);
    });
    el.querySelector("b")!.textContent = title;
    if (detail) el.querySelector("em")!.textContent = detail;
    // Removed on a timer, not on animationend: with reduced motion there is no animation to end.
    window.setTimeout(() => {
      el.remove();
      this.callouts = this.callouts.filter((c) => c !== pin);
    }, big ? 2100 : 1600);
    this.overlay.appendChild(el);
  }

  /** Puts a pop-up over its square, as the camera sees it now. */
  private placeCallout({ el, at, big }: { el: HTMLElement; at: THREE.Vector3; big: boolean }) {
    const p = TMP_V.copy(at).project(this.camera);
    const W = this.host.clientWidth;
    const H = this.host.clientHeight;
    // Kept inside the board area, so a pop-up over a square near an edge isn't cut off.
    // (the frame is the part of the canvas not covered by the bars and panels).
    const f = this.frameRect.w > 1 ? this.frameRect : { x: 0, y: 0, w: W, h: H };
    const edge = Math.min(big ? 120 : 90, f.w / 2);
    const x = Math.min(f.x + f.w - edge, Math.max(f.x + edge, ((p.x + 1) / 2) * W));
    const y = Math.min(f.y + f.h - 10, Math.max(f.y + (big ? 96 : 76), ((1 - p.y) / 2) * H));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }

  /** A short camera jolt (snake bites, big landings). */
  shake(power = 1) {
    if (this.reduced) return;
    this.tween(420, linear, (t) => {
      this.shakeAmp = 16 * power * (1 - t) ** 2;
    }).then(() => (this.shakeAmp = 0));
  }

  // ================================================================ moves

  async playMove(r: MoveResult, hooks: MoveHooks = {}) {
    const tok = this.tokens[r.player];
    if (!tok) return;
    // Close up, the camera rides along with the pawn and stays with it when the move is over.
    if (this.close) this.aim(tok);
    else this.startFollow(tok);
    try {
      await this.animateMove(r, tok, hooks);
    } finally {
      this.follow = null; // the camera settles back on its own (see frame)
    }
  }

  private async animateMove(r: MoveResult, tok: THREE.Group, hooks: MoveHooks) {
    const color = this.players[r.player].color;

    // Anyone left behind on the old square spreads back out.
    const without = this.positions.slice();
    without[r.player] = -999;
    this.tokens.forEach((t, j) => {
      if (j !== r.player && without[j] === r.from && r.from > 0) {
        const a = t.position.clone();
        const b = this.slot(j, without);
        this.tween(220, easeOut, (k) => t.position.lerpVectors(a, b, k));
      }
    });

    for (let i = 0; i < r.hops.length; i++) {
      const sq = r.hops[i];
      const last = i === r.hops.length - 1;
      const step = hooks.onStep?.(i, sq);
      await this.hop(tok, this.onGround(sqPos(sq)), 0.55, 230, last);
      this.flashTile(sq, color);
      this.pressTile(sq, last ? 0.09 : 0.05);
      this.puff(sqPos(sq), last ? color : "#ffffff", last ? 1.5 : 0.8);
      hooks.onHop?.(i, sq);
      if (step) await step;
    }
    hooks.onLand?.();

    if (r.jump?.kind === "ladder") {
      const rig = this.ladders.get(r.jump.from);
      if (rig) {
        await this.wait(140);
        hooks.onJump?.("ladder");
        const steps = Math.min(rig.rungs, 12);
        for (let k = 0; k < steps; k++) {
          const a = rig.path.at(k / steps);
          const b = rig.path.at((k + 1) / steps);
          await this.tween(Math.max(70, 420 / steps + 50) * this.speed, linear, (t) => {
            tok.position.lerpVectors(a, b, t);
            tok.position.y += Math.sin(Math.PI * t) * 0.14;
          });
          hooks.onRung?.(k);
        }
        await this.hop(tok, this.onGround(sqPos(r.jump.to)), 0.6, 260, true);
        this.pressTile(r.jump.to, 0.1);
        this.puff(sqPos(r.jump.to), color, 1.8);
        hooks.onJumpEnd?.("ladder");
      }
    } else if (r.jump?.kind === "snake") {
      const rig = this.snakes.get(r.jump.from);
      if (rig) {
        await this.wait(120);
        hooks.onJump?.("snake");
        await this.bite(rig, tok, hooks);
        const dur = (650 + rig.path.length * 130) * this.speed;
        const body = tok.userData.rig as THREE.Group;
        await this.tween(dur, linear, (t) => {
          const u = easeIn(t) * 0.75 + t * 0.25;
          tok.position.copy(rig.path.at(u));
          body.rotation.y = u * Math.PI * 6;
          body.rotation.z = Math.sin(u * Math.PI * 8) * 0.18;
        });
        body.rotation.set(0, 0, 0);
        await this.hop(tok, this.onGround(sqPos(r.jump.to)), 0.35, 200, true);
        this.pressTile(r.jump.to, 0.1);
        this.puff(sqPos(r.jump.to), "#ffffff", 1.6);
        hooks.onJumpEnd?.("snake");
      }
    }

    const next = this.positions.slice();
    next[r.player] = r.final;
    await this.setPositions(next, true);
  }

  private async hop(tok: THREE.Group, to: THREE.Vector3, height: number, ms: number, heavy: boolean) {
    const rig = tok.userData.rig as THREE.Group;
    const from = tok.position.clone();
    const dir = to.clone().sub(from).setY(0);
    const tiltAxis = dir.lengthSq() > 1e-6 ? new THREE.Vector3(dir.z, 0, -dir.x).normalize() : new THREE.Vector3(1, 0, 0);
    const h = height + Math.min(dir.length(), 3) * 0.12;
    // anticipation
    await this.tween(55 * this.speed, easeOut, (t) => rig.scale.set(1 + 0.12 * t, 1 - 0.2 * t, 1 + 0.12 * t));
    await this.tween(ms * this.speed, linear, (t) => {
      const e = easeInOut(t);
      tok.position.set(
        THREE.MathUtils.lerp(from.x, to.x, e),
        THREE.MathUtils.lerp(from.y, to.y, t) + 4 * h * t * (1 - t),
        THREE.MathUtils.lerp(from.z, to.z, e),
      );
      const s = Math.sin(Math.PI * t);
      rig.scale.set(1 - 0.08 * s, 1 + 0.16 * s, 1 - 0.08 * s);
      rig.quaternion.setFromAxisAngle(tiltAxis, -0.22 * Math.sin(Math.PI * 2 * t) * 0.5);
      if (tok === this.tokens[this.activeIndex]) this.requestRender();
    });
    rig.quaternion.identity();
    // landing squash, then let it wobble out without blocking the next hop
    const amt = heavy ? 0.26 : 0.16;
    this.tween((heavy ? 420 : 260) * Math.max(this.speed, 0.5), linear, (t) => {
      const w = wobble(t) * amt;
      rig.scale.set(1 + w, 1 - w, 1 + w);
    }).then(() => rig.scale.set(1, 1, 1));
    if (heavy) await this.wait(110);
  }

  private async bite(s: SnakeRig, tok: THREE.Group, hooks: MoveHooks) {
    // The head lies on the board with the pawn standing on it. The skull lifts open while the
    // lower jaw stays down on the board, the tongue flicks out, the pawn is tossed up a little.
    s.busy = true;
    // A bite can cut a flick short: put the tongue back to full length and still.
    const parts = s.tongue.userData as { reach: THREE.Object3D; flutter: THREE.Object3D };
    parts.reach.scale.z = 1;
    parts.flutter.rotation.x = 0;
    const pitch = new THREE.Quaternion();
    const y0 = tok.position.y;
    const strike = (t: number) => {
      s.head.quaternion.copy(s.restQuat).multiply(pitch.setFromAxisAngle(AXIS_X, -0.42 * t));
      s.head.scale.setScalar(HEAD_SCALE * (1 + 0.1 * t));
      s.jaw.rotation.x = 0.42 * t;
      s.tongue.scale.setScalar(Math.max(0.001, t));
      tok.position.y = y0 + 0.16 * t;
    };
    await this.tween(150 * this.speed, easeOut, strike);
    hooks.onBite?.();
    this.pressTile(this.positions[this.tokens.indexOf(tok)] || 1, 0);
    const rig = tok.userData.rig as THREE.Group;
    this.tween(300, linear, (t) => rig.rotation.set(Math.sin(t * Math.PI * 5) * 0.3 * (1 - t), 0, 0));
    await this.tween(260 * this.speed, easeInOut, (t) => strike(1 - t));
    s.busy = false;
  }

  /**
   * Every so often a few snakes come alive: three or four picked at random, each at its own
   * moment, lift their heads a touch and flick their tongues out twice, the way a real snake
   * tastes the air.
   */
  private flickTongues() {
    if (this.disposed || this.reduced || this.introRun || document.hidden) return;
    const all = [...this.snakes.values()];
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    all.slice(0, 3 + Math.round(Math.random())).forEach((s, i) => {
      this.wait(Math.random() * 3000).then(() => {
        if (s.busy || this.disposed) return;
        // One hiss a round is enough: more would turn into noise.
        if (i === 0) window.setTimeout(() => this.onFlick?.(), FLICK_OUT[0] * 1000);
        this.tasteAir(s);
      });
    });
  }

  /** Called when a snake starts flicking its tongue, for the hiss. */
  onFlick?: () => void;

  /**
   * How a snake tastes the air: it raises its head and turns it a little to one side, then the
   * tongue darts out, flutters up and down with its fork spread, and snaps back, twice, the
   * second time a touch longer. Then the head settles.
   */
  private tasteAir(s: SnakeRig) {
    const { reach, flutter, tips } = s.tongue.userData as { reach: THREE.Object3D; flutter: THREE.Object3D; tips: THREE.Object3D[] };
    const pitch = new THREE.Quaternion();
    const yaw = new THREE.Quaternion();
    const side = Math.random() < 0.5 ? -1 : 1;
    const DUR = 1.3;
    const reset = () => {
      s.head.quaternion.copy(s.restQuat);
      s.jaw.rotation.x = 0;
      s.tongue.scale.setScalar(0.001);
      reach.scale.z = 1;
      flutter.rotation.x = 0;
    };
    return this.tween(DUR * 1000, linear, (t) => {
      if (s.busy) return;
      const sec = t * DUR;
      // Head: up and turned over the first fifth, held, then down over the last fifth.
      const hold = Math.min(easeOut(clamp01(sec / 0.22)), easeInOut(clamp01((DUR - sec) / 0.28)));
      s.head.quaternion
        .copy(s.restQuat)
        .multiply(yaw.setFromAxisAngle(AXIS_Y, 0.16 * side * hold))
        .multiply(pitch.setFromAxisAngle(AXIS_X, -0.16 * hold));
      s.jaw.rotation.x = 0.05 * hold;
      // Tongue: how far out it is, from each flick's window.
      let out = 0;
      for (let k = 0; k < FLICK_OUT.length; k += 2) {
        const a = FLICK_OUT[k];
        const b = FLICK_OUT[k + 1];
        if (sec <= a || sec >= b) continue;
        const shoot = easeOut(clamp01((sec - a) / 0.07)) * (1 + 0.12 * Math.sin(Math.PI * clamp01((sec - a) / 0.14)));
        const back = clamp01((b - sec) / 0.08);
        out = Math.min(shoot, back);
      }
      s.tongue.scale.setScalar(out > 0.001 ? 1 : 0.001);
      reach.scale.z = Math.max(0.001, out);
      // While out it quivers up and down quickly, and the fork opens and closes with it.
      const q = Math.sin(sec * Math.PI * 2 * 13);
      flutter.rotation.x = 0.32 * q * out;
      for (const tip of tips) tip.rotation.y = (0.24 + 0.16 * Math.abs(q)) * (tip.userData.side as number);
    }).then(() => {
      if (!s.busy) reset();
    });
  }

  nudge(i: number) {
    const tok = this.tokens[i];
    if (!tok) return Promise.resolve();
    if (this.close) this.aim(tok);
    const rig = tok.userData.rig as THREE.Group;
    return this.tween(420, linear, (t) => {
      rig.rotation.z = Math.sin(t * Math.PI * 6) * 0.22 * (1 - t);
    });
  }

  /**
   * Ripples the flag: a wave that runs out from the pole, growing towards the free edge.
   * `phase` moves the wave along; the cloth keeps its thickness.
   */
  private waveFlag(phase: number, amp: number) {
    const pos = this.flagCloth.geometry.attributes.position as THREE.BufferAttribute;
    const rest = this.flagCloth.userData.rest as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const x = rest[i * 3] + 0.31; // 0 at the pole, 0.62 at the free edge
      const y = rest[i * 3 + 1];
      const reach = 0.35 + 0.65 * (x / 0.62);
      pos.setZ(i, rest[i * 3 + 2] + Math.sin(x * 9 - phase + y * 1.5) * amp * reach);
    }
    pos.needsUpdate = true;
    this.flagCloth.geometry.computeVertexNormals();
  }

  /** A wave of gold that runs across the board from square 100 and fades away. */
  private goldWave(ms: number) {
    const gold = new THREE.Color(PAL.gold);
    const base = Array.from({ length: 100 }, (_, k) => this.shownTile(k + 1, new THREE.Color()));
    const top = squareToCell(100);
    const dist = base.map((_, k) => {
      const { row, col } = squareToCell(k + 1);
      return Math.hypot(row - top.row, col - top.col) / Math.hypot(9, 9);
    });
    const c = new THREE.Color();
    return this.tween(ms, linear, (t) => {
      const front = t * 1.5;
      for (let k = 0; k < 100; k++) {
        const d = front - dist[k];
        const glow = d > 0 && d < 0.45 ? Math.sin((d / 0.45) * Math.PI) * 0.7 : 0;
        this.tiles.setColorAt(k, c.copy(base[k]).lerp(gold, glow));
      }
      this.tiles.instanceColor!.needsUpdate = true;
    });
  }

  async celebrate(i: number) {
    const tok = this.tokens[i];
    if (!tok) return;
    const rig = tok.userData.rig as THREE.Group;
    this.marker.visible = false;
    if (this.close) this.aim(tok);
    const colors = this.players.map((p) => p.color);
    this.burstConfetti(tok.position.clone().setY(0.6), colors, 0, 140);
    if (!this.reduced) {
      // Two more bursts from the far corners of the board, a moment later, like fireworks.
      window.setTimeout(() => this.burstConfetti(sqPos(91).setY(0.4), colors, 140, 220), 380);
      window.setTimeout(() => this.burstConfetti(sqPos(10).setY(0.4), colors, 220, 300), 640);
      this.goldWave(1500);
      this.tween(2600, linear, (t) => this.waveFlag(t * Math.PI * 10, 0.04 + 0.05 * Math.sin(Math.PI * t))).then(() =>
        this.waveFlag(0, 0.04)
      );
    }
    for (let k = 0; k < 2; k++) {
      await this.tween(620, linear, (t) => {
        rig.position.y = Math.sin(Math.PI * t) * 1.1;
        rig.rotation.y = easeInOut(t) * Math.PI * 2;
        const s = Math.sin(Math.PI * t);
        rig.scale.set(1 - 0.1 * s, 1 + 0.2 * s, 1 - 0.1 * s);
      });
      this.puff(tok.position.clone(), this.players[i].color, 2);
    }
    rig.rotation.set(0, 0, 0);
    rig.scale.set(1, 1, 1);
  }

  // ================================================================ tile + fx helpers

  private pressTile(sq: number, depth: number) {
    if (sq < 1 || sq > 100 || depth <= 0) return;
    const p = sqPos(sq);
    const m = new THREE.Matrix4();
    this.tween(380, linear, (t) => {
      const y = -0.13 - depth * Math.sin(Math.min(1, t * 3) * Math.PI * 0.5) * (1 - t) - wobble(t) * depth * 0.3;
      m.makeTranslation(p.x, y, p.z);
      this.tiles.setMatrixAt(sq - 1, m);
      this.tiles.instanceMatrix.needsUpdate = true;
    });
  }

  private flashTile(sq: number, color: string) {
    if (sq < 1 || sq > 100) return;
    const base = this.shownTile(sq, new THREE.Color());
    const hit = new THREE.Color(color);
    const c = new THREE.Color();
    this.tween(520, linear, (t) => {
      c.copy(base).lerp(hit, 0.55 * (1 - t));
      this.tiles.setColorAt(sq - 1, c);
      this.tiles.instanceColor!.needsUpdate = true;
    });
  }

  private puff(at: THREE.Vector3, color: string, size: number) {
    const ring = this.dust.find((d) => !d.visible) ?? this.dust[0];
    const mat = ring.material as THREE.MeshBasicMaterial;
    mat.color.set(color);
    ring.visible = true;
    ring.position.set(at.x, 0.02 + Math.max(0, at.y - 0.02), at.z);
    this.tween(420, easeOut, (t) => {
      ring.scale.setScalar(0.6 + t * size);
      mat.opacity = 0.85 * (1 - t);
    }).then(() => (ring.visible = false));
  }

  /** Throws confetti pieces `from`..`to` (all of them by default) up from `origin`. */
  private burstConfetti(origin: THREE.Vector3, colors: string[], from = 0, to = this.confettiState.length) {
    if (this.disposed) return;
    const palette = [...colors, PAL.gold, "#ffffff", PAL.ink];
    const c = new THREE.Color();
    if (!this.confetti.visible) this.confettiState.forEach((s) => (s.live = false));
    this.confettiState.slice(from, to).forEach((s, j) => {
      const i = from + j;
      s.live = true;
      s.p.copy(origin);
      const a = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 2.6;
      s.v.set(Math.cos(a) * sp, 4 + Math.random() * 4, Math.sin(a) * sp);
      s.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      s.w.set(Math.random() * 12 - 6, Math.random() * 12 - 6, Math.random() * 12 - 6);
      this.confetti.setColorAt(i, c.set(palette[i % palette.length]));
    });
    this.confetti.instanceColor!.needsUpdate = true;
    this.confetti.visible = true;
    this.confettiUntil = Math.max(this.confettiUntil, performance.now() + 3200);
    this.requestRender();
  }

  private stepConfetti(dt: number) {
    if (!this.confetti.visible) return false;
    if (performance.now() > this.confettiUntil) {
      this.confetti.visible = false;
      return false;
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const none = new THREE.Vector3(0, 0, 0);
    this.confettiState.forEach((s, i) => {
      if (!s.live) {
        m.compose(s.p, q.identity(), none);
        this.confetti.setMatrixAt(i, m);
        return;
      }
      s.v.y -= 9 * dt;
      s.v.multiplyScalar(1 - 1.4 * dt);
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < 0.03) {
        s.p.y = 0.03;
        s.v.set(0, 0, 0);
      } else {
        s.r.x += s.w.x * dt;
        s.r.y += s.w.y * dt;
        s.r.z += s.w.z * dt;
      }
      m.compose(s.p, q.setFromEuler(s.r), one);
      this.confetti.setMatrixAt(i, m);
    });
    this.confetti.instanceMatrix.needsUpdate = true;
    return true;
  }

  // ================================================================ camera + view

  setAttract(on: boolean) {
    this.attract = on && !this.reduced;
    if (on) this.leaveClose();
    this.requestRender();
  }

  // ---------------------------------------------------------------- close-up play (phones)

  /** Turns close-up play on or off to match the screen: on for a game in progress on a phone. */
  private syncClose() {
    const want = this.phone && !this.attract && this.activeIndex >= 0;
    if (want && !this.close) {
      this.enterClose();
      this.aim(this.tokens[this.activeIndex]);
    } else if (!want && this.close) this.leaveClose();
  }

  private enterClose() {
    this.updateCamera();
    // Start from exactly what's on screen, so the swoop in begins without a jump.
    const ppu = this.ppuBase * this.zoom;
    this.lookNow.copy(TARGET).add(this.boardShift(-this.pan.x / ppu, this.pan.y / ppu));
    this.lookGoal.copy(this.lookNow);
    this.lookAt = null;
    this.lookVel.set(0, 0, 0);
    this.sqNow = ppu;
    this.sqVel = 0;
    this.follow = null;
    this.settle = null;
    this.close = true;
    this.requestRender();
  }

  /** Back to the whole board (the lobby, or the screen grew past a phone's). */
  private leaveClose() {
    if (!this.close) return;
    this.close = false;
    this.lookAt = null;
    const a = { z: this.zoom, pan: this.pan.clone() };
    const still = new THREE.Vector2();
    this.tween(650, sineInOut, (t) => {
      this.zoom = THREE.MathUtils.lerp(a.z, 1, t);
      this.pan.lerpVectors(a.pan, still, t);
    });
  }

  /**
   * The step across the table (level, so the board keeps turning about the middle of the screen)
   * that moves a point (x, y) world units across the screen: right, and up.
   */
  private boardShift(x: number, y: number, out = new THREE.Vector3()) {
    const e = this.camera.matrixWorld.elements;
    // Screen-right lies flat on the table already. Screen-up leans back into it, so a step
    // straight back moves a point up the screen by only sin(tilt) of the step.
    const ux = e[4];
    const uz = e[6];
    const k = y / Math.max(0.05, ux * ux + uz * uz);
    return out.set(e[0] * x + ux * k, 0, e[2] * x + uz * k);
  }

  /** Close up, glide the camera to a piece (and keep it in the middle as it moves) or a point. */
  private aim(target: THREE.Object3D | THREE.Vector3 | undefined) {
    if (!this.close || !target) return;
    this.spinPivot = null;
    if (target instanceof THREE.Vector3) {
      this.lookAt = null;
      this.lookGoal.copy(target);
    } else this.lookAt = target;
    this.requestRender();
  }

  /**
   * Close up, the throw is watched in the tray. When the pawn whose turn it is fits on screen
   * with the die, the camera frames both, so it doesn't swing away from the pawn for nothing.
   */
  private aimDie() {
    if (!this.close) return;
    const die = DIE_REST.clone().setY(PAWN_LIFT);
    const tok = this.tokens[this.activeIndex];
    if (tok) {
      const pawn = tok.position.clone().setY(PAWN_LIFT);
      const inv = this.camera.matrixWorldInverse;
      const a = pawn.clone().applyMatrix4(inv);
      const b = die.clone().applyMatrix4(inv);
      const f = this.frameRect;
      const room = 1.1; // world units of breathing space round each of them
      if (Math.abs(a.x - b.x) < f.w / this.closeSq - 2 * room && Math.abs(a.y - b.y) < f.h / this.closeSq - 2 * room) {
        this.aim(pawn.add(die).multiplyScalar(0.5));
        return;
      }
    }
    this.aim(die);
  }

  /**
   * One frame of the close-up camera: the view glides on a critically damped spring (it eases out
   * and eases in, and never overshoots) to its piece or point, and to the player's square size.
   * Returns true while it's still moving.
   */
  private stepClose(now: number) {
    if (this.dragging) {
      this.closeClock = 0;
      return false;
    }
    // Real time, even when frames come slowly (the pawn's moves keep real time too), in small
    // steps so the spring stays steady. The first step after a rest is one frame long.
    const dt = this.closeClock ? Math.min(0.1, (now - this.closeClock) / 1000) : 1 / 60;
    this.closeClock = now;
    const goal = this.lookAt ? TMP_V.copy(this.lookAt.position).setY(this.lookAt.position.y + PAWN_LIFT) : this.lookGoal;
    const w = this.reduced ? GLIDE * 2.5 : GLIDE;
    const n = Math.ceil(dt * 120);
    const h = dt / n;
    const acc = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      // a = ω²(goal − x) − 2ωv
      acc.copy(goal).sub(this.lookNow).multiplyScalar(w * w).addScaledVector(this.lookVel, -2 * w);
      this.lookVel.addScaledVector(acc, h);
      this.lookNow.addScaledVector(this.lookVel, h);
      this.sqVel += (w * w * (this.closeSq - this.sqNow) - 2 * w * this.sqVel) * h;
      this.sqNow += this.sqVel * h;
    }
    const still =
      this.lookNow.distanceTo(goal) < 0.003 && this.lookVel.length() < 0.01 &&
      Math.abs(this.closeSq - this.sqNow) < 0.05 && Math.abs(this.sqVel) < 0.1;
    if (still) {
      this.lookNow.copy(goal);
      this.lookVel.set(0, 0, 0);
      this.sqNow = this.closeSq;
      this.sqVel = 0;
      this.closeClock = 0;
    }
    return !still;
  }
  /** When the close-up camera last stepped while gliding (0 at rest). */
  private closeClock = 0;

  setView(mode: ViewMode) {
    const changed = mode !== this.mode;
    this.mode = mode;
    this.vaz = 0;
    if (changed) this.paintNumbers();
    const a = { el: this.el, az: this.az, top: this.topness };
    const el = mode === "top" ? TOP_EL : this.restEl();
    const top = mode === "top" ? 1 : 0;
    // The top view squares the board up with Start at the bottom, so every number reads the right
    // way up and the board fills the space. Back in 3D it returns to its resting angle.
    const az = !changed ? a.az : mode === "top" ? TAU * Math.round(a.az / TAU) : this.restAz(a.az);
    if (a.top !== top) this.tween(650, easeInOut, (t) => this.setTopness(THREE.MathUtils.lerp(a.top, top, t)));
    if (!changed && a.el === el) return;
    this.turn(650, easeInOut, (t) => {
      this.el = THREE.MathUtils.lerp(a.el, el, t);
      this.az = THREE.MathUtils.lerp(a.az, az, t);
    });
  }

  /** The 3D view's tilt: steeper on a phone, so the board stands taller on a narrow screen. */
  private restEl() {
    return this.compact ? COMPACT_EL : ISO_EL;
  }
  /** The 3D view's resting angle nearest az: corner-on, or square-on on a phone. */
  private restAz(az: number) {
    return this.compact ? QUARTER * Math.round(az / QUARTER) : cornerOn(az);
  }

  private setTopness(v: number) {
    this.topness = v;
    // From above, the sun's shadows read as dark smudges beside every piece, so they soften.
    this.sun.shadow.intensity = 1 - 0.6 * v;
    this.refreshTiles();
  }

  /** In the top view the board always comes to rest square-on, never as a diamond. */
  private snapQuarter(fling = 0) {
    const from = this.az;
    const to = Math.round((from + fling) / QUARTER) * QUARTER;
    this.vaz = 0;
    this.turn(360, easeOut, (t) => {
      this.az = THREE.MathUtils.lerp(from, to, t);
    });
  }

  /** Rotate the table a quarter turn, smoothly. */
  rotateBy(dir: 1 | -1) {
    this.vaz = 0;
    const from = this.az;
    const to = Math.round((this.az + (dir * Math.PI) / 2) / (Math.PI / 4)) * (Math.PI / 4);
    this.turn(620, easeInOut, (t) => {
      this.az = THREE.MathUtils.lerp(from, to, t);
    });
  }

  /** Back to a clean angle. `front` turns all the way to the side with the Start pad. */
  resetView(front = false) {
    const a = { az: this.az, el: this.el, z: this.zoom, pan: this.pan.clone() };
    const q = Math.PI / 4;
    const square = this.mode === "top" || this.compact;
    const target = square
      ? front
        ? TAU * Math.round(this.az / TAU)
        : QUARTER * Math.round(this.az / QUARTER)
      : front
        ? -q + TAU * Math.round((this.az + q) / TAU)
        : Math.round(this.az / QUARTER) * QUARTER - q;
    const el = this.mode === "top" ? TOP_EL : this.restEl();
    const still = new THREE.Vector2();
    this.vaz = 0;
    this.follow = null;
    this.settle = null;
    // Long swings take a little longer, so the board turns at an even, unhurried pace.
    const ms = Math.min(1100, 450 + 230 * Math.abs(target - a.az));
    if (this.close) {
      // Close up, a reset goes back to the resting size and angle on the pawn whose turn it is.
      this.closeSq = CLOSE_SQ;
      const tok = this.tokens[this.activeIndex];
      if (tok) this.aim(tok);
      this.turn(ms, sineInOut, (t) => {
        this.az = THREE.MathUtils.lerp(a.az, target, t);
        this.el = THREE.MathUtils.lerp(a.el, el, t);
      });
      return;
    }
    this.turn(ms, sineInOut, (t) => {
      this.az = THREE.MathUtils.lerp(a.az, target, t);
      this.el = THREE.MathUtils.lerp(a.el, el, t);
      this.zoom = THREE.MathUtils.lerp(a.z, 1, t);
      this.pan.lerpVectors(a.pan, still, t);
    });
  }

  /** The on-screen rectangle (CSS px, relative to the canvas) the board should fill. */
  setFrame(rect: Rect, animate = true) {
    const from = { ...this.frameRect };
    this.phone = Math.min(window.innerWidth, window.innerHeight) < PHONE_MAX;
    this.syncClose();
    const compact = rect.h > rect.w * 1.15;
    if (compact !== this.compact) {
      this.compact = compact;
      this.paintNumbers();
      if (this.mode === "iso" && !this.attract && !this.dragging) {
        // On a phone the board turns to face the player, Start at the bottom, so the numbers read
        // the right way up and the board's tray sits below the grid instead of eating its width.
        const a = { az: this.az, el: this.el };
        const az = compact ? TAU * Math.round(a.az / TAU) : this.restAz(a.az);
        const el = this.restEl();
        this.turn(animate && from.w > 1 ? 700 : 0, easeInOut, (t) => {
          this.az = THREE.MathUtils.lerp(a.az, az, t);
          this.el = THREE.MathUtils.lerp(a.el, el, t);
        });
      }
    }
    if (!animate || from.w <= 1) {
      this.frameRect = { ...rect };
      this.requestRender();
      return;
    }
    this.tween(700, easeInOut, (t) => {
      this.frameRect = {
        x: THREE.MathUtils.lerp(from.x, rect.x, t),
        y: THREE.MathUtils.lerp(from.y, rect.y, t),
        w: THREE.MathUtils.lerp(from.w, rect.w, t),
        h: THREE.MathUtils.lerp(from.h, rect.h, t),
      };
    });
  }

  private fitCam = new THREE.OrthographicCamera();
  /** Half-extents of the table in view space at one angle. */
  private extentsAt(az: number, el: number) {
    this.placeAt(this.fitCam, az, el);
    const p = new THREE.Vector3();
    let hx = 0;
    let hy = 0;
    for (const pt of FIT_POINTS) {
      p.copy(pt).applyMatrix4(this.fitCam.matrixWorldInverse);
      hx = Math.max(hx, Math.abs(p.x));
      hy = Math.max(hy, Math.abs(p.y));
    }
    return { hx, hy };
  }

  /** Largest half-extents of the table in view space across every rotation, for a stable zoom. */
  private extents(el: number) {
    const key = Math.round(el * 200);
    const hit = this.extentCache.get(key);
    if (hit) return hit;
    const cam = new THREE.OrthographicCamera();
    let hx = 0;
    let hy = 0;
    const p = new THREE.Vector3();
    for (let s = 0; s < 24; s++) {
      const az = (s / 24) * Math.PI * 2;
      this.placeAt(cam, az, el);
      for (const pt of FIT_POINTS) {
        p.copy(pt).applyMatrix4(cam.matrixWorldInverse);
        hx = Math.max(hx, Math.abs(p.x));
        hy = Math.max(hy, Math.abs(p.y));
      }
    }
    const out = { hx, hy };
    this.extentCache.set(key, out);
    return out;
  }

  private placeAt(cam: THREE.Camera, az: number, el: number) {
    cam.position.set(
      TARGET.x + 40 * Math.cos(el) * Math.sin(az),
      TARGET.y + 40 * Math.sin(el),
      TARGET.z + 40 * Math.cos(el) * Math.cos(az),
    );
    cam.up.copy(UP);
    cam.lookAt(TARGET);
    cam.updateMatrixWorld(true);
  }

  private updateCamera() {
    const W = this.host.clientWidth || 1;
    const H = this.host.clientHeight || 1;
    const f = this.frameRect.w > 1 ? this.frameRect : { x: 0, y: 0, w: W, h: H };
    const all = this.extents(this.el);
    // Landscape slots keep one zoom for every angle. Tall phone slots are width-bound, so they
    // fit the current angle instead and let the board fill the screen as it turns. The top view
    // always fits the current angle: it rests square-on, so the board can fill the frame.
    const tall = f.h > f.w * 1.15;
    const now = this.extentsAt(this.az, this.el);
    let hx = tall ? now.hx : all.hx;
    let hy = tall ? now.hy : all.hy;
    if (this.topness > 0) {
      hx = THREE.MathUtils.lerp(hx, now.hx, this.topness);
      hy = THREE.MathUtils.lerp(hy, now.hy, this.topness);
    }
    // On a phone every pixel of width counts, so the board runs almost edge to edge.
    this.ppuBase = Math.min(f.w / (2 * hx), f.h / (2 * hy)) * (tall ? 0.99 : 0.97);
    // Close up, the square size is what's kept, whatever the angle or the frame (never smaller
    // than the whole board, on a screen big enough to show it all at that size).
    if (this.close) this.zoom = Math.max(1, this.sqNow / this.ppuBase);
    const ppu = this.ppuBase * this.zoom;
    const c = this.camera;
    this.placeAt(c, this.az, this.el);
    let look: THREE.Vector3 | null = null;
    if (this.close) {
      // The point being looked at goes in the middle of the frame.
      look = TMP_V.copy(this.lookNow).applyMatrix4(c.matrixWorldInverse);
      this.pan.set(-look.x * ppu, look.y * ppu);
    }
    // Looking around while zoomed in stops where the board's edge meets the edge of the frame.
    const bx = Math.max(0, now.hx * ppu - f.w / 2);
    const by = Math.max(0, now.hy * ppu - f.h / 2);
    const px = THREE.MathUtils.clamp(this.pan.x, -bx, bx);
    const py = THREE.MathUtils.clamp(this.pan.y, -by, by);
    if (look && (px !== this.pan.x || py !== this.pan.y)) {
      // Held at the edge: the point moves back with the view, and stops gliding past the edge,
      // so the camera leaves the edge as soon as it's sent somewhere else.
      const dx = -(px - this.pan.x) / ppu;
      const dy = (py - this.pan.y) / ppu;
      this.lookNow.add(this.boardShift(dx, dy));
      // Screen-right is level; everything else in the glide moves the view up or down the screen.
      const e = c.matrixWorld.elements;
      const right = TMP_AXIS.set(e[0], e[1], e[2]);
      const across = this.lookVel.dot(right);
      if (dx) this.lookVel.addScaledVector(right, -across);
      if (dy) this.lookVel.copy(right).multiplyScalar(dx ? 0 : across);
    }
    this.pan.set(px, py);
    const cx = f.x + f.w / 2 + this.pan.x + (this.shakeAmp ? (Math.random() - 0.5) * this.shakeAmp : 0);
    const cy = f.y + f.h / 2 + this.pan.y + (this.shakeAmp ? (Math.random() - 0.5) * this.shakeAmp * 0.7 : 0);
    c.left = -cx / ppu;
    c.right = (W - cx) / ppu;
    c.top = cy / ppu;
    c.bottom = -(H - cy) / ppu;
    c.updateProjectionMatrix();
  }

  private bindInput() {
    const el = this.renderer.domElement;
    const pts = new Map<number, { x: number; y: number }>();
    let last = { x: 0, y: 0, t: 0 };
    let pinch: { d: number; zoom: number; sq: number; x: number; y: number; a: number; twist: number; turning: boolean } | null = null;
    let travel = 0;
    let tap = { t: 0, x: 0, y: 0 };
    const spread = () => {
      const [a, b] = [...pts.values()];
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        a: Math.atan2(b.y - a.y, b.x - a.x),
      };
    };
    // Any touch or scroll hands the camera back to the player, even mid-move. Close up, it stays
    // where they leave it until the game next has something to show (a turn, a throw, a move).
    const takeOver = () => {
      this.follow = null;
      this.settle = null;
      this.vaz = 0;
      if (this.close) {
        this.lookAt = null;
        this.lookGoal.copy(this.lookNow);
        this.lookVel.set(0, 0, 0);
        this.closeSq = this.sqNow;
        this.sqVel = 0;
      }
    };
    el.addEventListener("pointerdown", (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture(e.pointerId);
      takeOver();
      if (pts.size === 2) {
        const s = spread();
        pinch = { d: s.d, zoom: this.zoom, sq: this.sqNow, x: s.x, y: s.y, a: s.a, twist: 0, turning: false };
        travel = Infinity; // a pinch is never a tap
      } else if (pts.size === 1) {
        this.dragging = true;
        travel = 0;
        // Close up, a spin turns the board about the pawn whose turn it is, while it's on screen,
        // so it stays where it is instead of swinging away; otherwise about the middle.
        const tok = this.tokens[this.activeIndex];
        const v = tok && this.close ? TMP_V.copy(tok.position).project(this.camera) : null;
        this.spinPivot = tok && v && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9 ? tok.position.clone() : null;
        last = { x: e.clientX, y: e.clientY, t: performance.now() };
        el.classList.add("is-dragging");
      }
      this.requestRender();
    });
    el.addEventListener("pointermove", (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pinch && pts.size >= 2) {
        // Two fingers: pinch to zoom around the point between them, move them to look around.
        const s = spread();
        const r = el.getBoundingClientRect();
        if (this.close) {
          // Close up: pinch to zoom, move both fingers to look around, twist them to turn the board
          // (one finger spins it too).
          this.closeZoomAt(pinch.sq * (s.d / pinch.d), s.x - r.left, s.y - r.top);
          this.panClose(s.x - pinch.x, s.y - pinch.y);
          let da = Math.atan2(Math.sin(s.a - pinch.a), Math.cos(s.a - pinch.a));
          pinch.a = s.a;
          if (!pinch.turning) {
            // A pinch always wobbles a little: the board only turns once the fingers clearly twist.
            pinch.twist += da;
            pinch.turning = Math.abs(pinch.twist) > 0.16;
            da = pinch.turning ? pinch.twist : 0;
          }
          this.az += da;
        } else {
          this.zoomAt(pinch.zoom * (s.d / pinch.d), s.x - r.left, s.y - r.top);
          this.pan.x += s.x - pinch.x;
          this.pan.y += s.y - pinch.y;
        }
        pinch.x = s.x;
        pinch.y = s.y;
        this.requestRender();
        return;
      }
      if (!this.dragging) return;
      const now = performance.now();
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      travel += Math.abs(dx) + Math.abs(dy);
      if (!this.close && e.pointerType !== "mouse" && this.zoom > 1.05) {
        // Zoomed in on a tablet, one finger looks around instead of turning the table.
        this.pan.x += dx;
        this.pan.y += dy;
      } else {
        // One finger (or the mouse) spins the table and tilts it. Close up on a phone it turns
        // about the pawn whose turn it is (turnBy), so that stays put; two fingers move around.
        const daz = -dx * 0.0065;
        this.turnBy(daz);
        this.vaz = (daz / Math.max(1, now - last.t)) * 1000 * 0.9;
        if (this.mode === "iso") this.el = THREE.MathUtils.clamp(this.el + dy * 0.004, 0.3, 1.25);
      }
      last = { x: e.clientX, y: e.clientY, t: now };
      this.requestRender();
    });
    const end = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size === 1) {
        // One finger left after a pinch: carry on from where it is, without a jump.
        pinch = null;
        const [p] = [...pts.values()];
        last = { x: p.x, y: p.y, t: performance.now() };
        return;
      }
      if (pts.size > 1) return;
      pinch = null;
      if (this.dragging) {
        this.dragging = false;
        if (performance.now() - last.t > 80) this.vaz = 0;
        if (this.mode === "top") this.snapQuarter(this.vaz * 0.25);
        el.classList.remove("is-dragging");
      }
      // A double-tap on a touch screen resets the view, like a double-click does with a mouse.
      if (e.pointerType !== "mouse" && travel < 12) {
        const now = performance.now();
        if (now - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) {
          this.resetView();
          tap.t = 0;
        } else tap = { t: now, x: e.clientX, y: e.clientY };
      }
      this.requestRender();
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        takeOver();
        const r = el.getBoundingClientRect();
        const k = Math.exp(-e.deltaY * 0.0012);
        if (this.close) this.closeZoomAt(this.closeSq * k, e.clientX - r.left, e.clientY - r.top);
        else this.zoomAt(this.zoom * k, e.clientX - r.left, e.clientY - r.top);
        this.requestRender();
      },
      { passive: false },
    );
    el.addEventListener("dblclick", () => this.resetView());
  }

  /**
   * Spin the table by da. Close up with a pivot, the board turns about that point, so it keeps
   * its place on screen: the view's centre swings round it by the same angle the camera turns.
   */
  private turnBy(da: number) {
    const p = this.close ? this.spinPivot : null;
    if (p) {
      const dx = this.lookNow.x - p.x;
      const dz = this.lookNow.z - p.z;
      const c = Math.cos(da);
      const s = Math.sin(da);
      this.lookNow.x = p.x + dx * c + dz * s;
      this.lookNow.z = p.z - dx * s + dz * c;
      this.lookGoal.copy(this.lookNow);
    }
    this.az += da;
  }

  /** Close up: slide the view by (dx, dy) CSS px, the way a finger drags the board. */
  private panClose(dx: number, dy: number) {
    const ppu = this.ppuBase * this.zoom;
    this.lookNow.add(this.boardShift(-dx / ppu, dy / ppu));
    this.lookGoal.copy(this.lookNow);
  }

  /**
   * Close up: squares `sq` px wide, kept between the clear-to-read limits, with the board point
   * under (sx, sy) (CSS px in the canvas) staying under the fingers.
   */
  private closeZoomAt(sq: number, sx: number, sy: number) {
    const s1 = THREE.MathUtils.clamp(sq, CLOSE_MIN_SQ, CLOSE_MAX_SQ);
    const ppu0 = this.ppuBase * this.zoom;
    const ppu1 = this.ppuBase * Math.max(1, s1 / this.ppuBase);
    this.closeSq = this.sqNow = s1;
    this.sqVel = 0;
    this.zoom = ppu1 / this.ppuBase;
    const f = this.frameRect;
    const k = 1 / ppu0 - 1 / ppu1;
    this.lookNow.add(this.boardShift((sx - (f.x + f.w / 2)) * k, -(sy - (f.y + f.h / 2)) * k));
    this.lookGoal.copy(this.lookNow);
  }

  /** Zoom to z, keeping the board point under (sx, sy) (CSS px in the canvas) where it is. */
  private zoomAt(z: number, sx: number, sy: number) {
    const z1 = THREE.MathUtils.clamp(z, 0.8, MAX_ZOOM);
    const f = this.frameRect;
    const fx = sx - (f.x + f.w / 2);
    const fy = sy - (f.y + f.h / 2);
    const k = z1 / this.zoom;
    this.pan.set(fx - (fx - this.pan.x) * k, fy - (fy - this.pan.y) * k);
    this.zoom = z1;
  }

  /** On a tablet held upright the camera leans in on the pawn that's moving (see frame). */
  private startFollow(tok: THREE.Object3D) {
    if (!this.compact || this.close || this.reduced || this.dragging) return;
    if (!this.settle) this.settle = { zoom: this.zoom, pan: this.pan.clone() };
    this.follow = tok;
    this.requestRender();
  }

  // ================================================================ loop

  // ---------------------------------------------------------------- quality
  //
  // The look costs three passes a frame (outlines need a normals pass), a sharp shadow map and,
  // on phones, two or three pixels for every CSS pixel. A slow phone steps down a level by itself
  // once the board visibly struggles while moving, and remembers it for next time:
  //   0: full    1: fewer pixels, softer shadow map    2: one pixel per pixel, no multisampling
  private quality = initialQuality();
  private animating = false;
  private pace = { n: 0, sum: 0, until: 0 };

  private watchPace(ms: number, now: number) {
    // Only phones and tablets step down, and only while the game is on screen and in use: a
    // computer, or a page in a background tab or pane, runs slowly for reasons of its own, and
    // must never lose its sharpness for it. Stalls (the first frame after a pause) don't count.
    if (!TOUCH || document.visibilityState !== "visible" || !document.hasFocus()) return;
    if (ms <= 0 || ms > 120 || this.quality >= 2 || now < this.pace.until) return;
    this.pace.n++;
    this.pace.sum += ms;
    if (this.pace.n < 90) return;
    const avg = this.pace.sum / this.pace.n;
    this.pace.n = this.pace.sum = 0;
    if (avg > 26) {
      // Below about 38 frames a second: go a level lighter, then give it a few seconds to settle.
      this.setQuality(this.quality + 1);
      this.pace.until = now + 3000;
    }
  }

  private setQuality(q: number) {
    this.quality = Math.max(0, Math.min(2, q));
    try {
      localStorage.setItem(QUALITY_KEY, String(this.quality));
    } catch {
      /* not saved; it will step down again next time */
    }
    this.applyQuality();
    this.resize();
  }

  private applyQuality() {
    const size = this.quality === 0 ? 2048 : 1024;
    const sh = this.sun.shadow;
    if (sh.mapSize.x !== size) {
      sh.mapSize.set(size, size);
      sh.map?.dispose();
      sh.map = null;
    }
    this.ink.setSamples(this.quality >= 2 ? 0 : 4);
  }

  private resize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, [2, 1.5, 1][this.quality]);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.ink.setSize(w, h, this.dpr);
    this.requestRender();
  }

  /**
   * A tween that turns or tilts the camera. Only one runs at a time: a new one takes over from
   * wherever the last left off, so two never fight over the angle and the board never jumps.
   */
  private turn(ms: number, ease: (t: number) => number, fn: (t: number) => void) {
    const old = this.turning;
    if (old) {
      this.tweens = this.tweens.filter((t) => t !== old);
      old.resolve();
    }
    const p = this.tween(ms, ease, fn);
    this.turning = ms > 0 && !this.disposed ? this.tweens[this.tweens.length - 1] : null;
    return p;
  }
  private turning: Tween | null = null;

  private tween(ms: number, ease: (t: number) => number, fn: (t: number) => void): Promise<void> {
    return new Promise((resolve) => {
      if (ms <= 0 || this.disposed) {
        fn(1);
        this.requestRender();
        resolve();
        return;
      }
      this.tweens.push({ start: performance.now(), dur: ms, ease, fn, resolve });
      this.requestRender();
    });
  }

  private wait(ms: number) {
    return this.tween(ms * this.speed, linear, () => {});
  }

  requestRender() {
    if (this.queued || this.disposed) return;
    this.queued = true;
    requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.queued = false;
    if (this.disposed || this.lost) return;
    const raw = now - (this.last || now);
    const dt = Math.min(0.05, Math.max(0, raw / 1000));
    this.last = now;
    if (this.animating) this.watchPace(raw, now);

    if (this.tweens.length) {
      const done: Tween[] = [];
      for (const tw of this.tweens) {
        const t = clamp01((performance.now() - tw.start) / tw.dur);
        tw.fn(tw.ease(t));
        if (t >= 1) done.push(tw);
      }
      if (done.length) {
        this.tweens = this.tweens.filter((t) => !done.includes(t));
        done.forEach((t) => t.resolve());
      }
    }

    if (this.introRun) {
      // The first frame only draws the cleared board; after that at most one frame's time a step.
      this.introRun.advance(this.introFresh ? 0 : Math.min(dt * 1000, 50));
      this.introFresh = false;
    }

    let alive = this.tweens.length > 0 || this.dragging || !!this.introRun;
    if (this.attract) {
      this.az += dt * 0.16;
      alive = true;
    }
    if (!this.dragging && Math.abs(this.vaz) > 0.002) {
      this.turnBy(this.vaz * dt);
      this.vaz *= Math.exp(-dt * 3.2);
      alive = true;
    }
    if (this.stepConfetti(dt)) alive = true;

    if (this.close && this.stepClose(now)) alive = true;

    if (this.settle && !this.dragging) {
      // Ease towards the moving pawn (kept mid-frame, as far as the board's edges allow), then,
      // once the move is over, back to the view the player had.
      const k = 1 - Math.exp(-dt * 4.5);
      if (this.follow) {
        this.zoom += (Math.max(this.settle.zoom, FOLLOW_ZOOM) - this.zoom) * k;
        const v = TMP_V.copy(this.follow.position).setY(this.follow.position.y + 0.35).applyMatrix4(this.camera.matrixWorldInverse);
        const ppu = this.ppuBase * this.zoom;
        this.pan.x += (-v.x * ppu - this.pan.x) * k;
        this.pan.y += (v.y * ppu - this.pan.y) * k;
      } else {
        this.zoom += (this.settle.zoom - this.zoom) * k;
        this.pan.lerp(this.settle.pan, k);
        if (Math.abs(this.zoom - this.settle.zoom) < 0.003 && this.pan.distanceTo(this.settle.pan) < 0.5) {
          this.zoom = this.settle.zoom;
          this.pan.copy(this.settle.pan);
          this.settle = null;
        }
      }
      alive = true;
    }

    const tok = this.tokens[this.activeIndex];
    this.marker.scale.setScalar(this.compact && !this.close ? 1.4 : 1);
    if (this.marker.visible && tok) {
      const rig = tok.userData.rig as THREE.Group;
      const t = now / 1000;
      this.marker.position.set(tok.position.x, tok.position.y + rig.position.y + 1.08 + Math.sin(t * 3.6) * 0.08, tok.position.z);
      this.marker.rotation.y = t * 1.4;
      alive = true;
    }

    this.updateCamera();
    for (const c of this.callouts) this.placeCallout(c);
    this.ink.setScale(this.ppuBase * this.zoom);
    this.ink.render(this.renderer, this.scene, this.camera);
    freeRetired();
    this.animating = alive;
    if (alive) this.requestRender();
  };

  dispose() {
    this.disposed = true;
    this.ro.disconnect();
    window.clearInterval(this.flickTimer);
    this.tweens.forEach((t) => t.resolve());
    this.tweens = [];
    disposeTree(this.scene);
    freeRetired();
    this.ink.dispose();
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

// ---------------------------------------------------------------- helpers

function makeToken(color: string, mark: Mark): THREE.Group {
  const tok = new THREE.Group();
  const rig = new THREE.Group();
  tok.add(rig);
  tok.userData.rig = rig;

  const mat = gloss(color, undefined, { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
  const profile = [
    [0, 0], [0.27, 0], [0.295, 0.03], [0.285, 0.075], [0.21, 0.11], [0.16, 0.17],
    [0.125, 0.3], [0.17, 0.36], [0.17, 0.4], [0.09, 0.43], [0, 0.43],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), mat);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 32, 20), mat);
  head.position.y = 0.56;
  for (const m of [body, head]) m.castShadow = true;

  const decal = fxOnly(
    new THREE.Mesh(
      new THREE.CircleGeometry(0.1, 32),
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        map: canvasTex(128, 128, (g) => {
          g.fillStyle = "#ffffff";
          g.beginPath();
          markPath(g, mark, 64, 64, 44);
          g.fill();
        }),
      }),
    ),
  );
  decal.rotation.x = -Math.PI / 2;
  decal.position.y = 0.718;
  decal.renderOrder = 2;

  rig.add(body, head, decal);
  return tok;
}

function disposeTree(root: THREE.Object3D) {
  for (const child of [...root.children]) {
    disposeTree(child);
    root.remove(child);
  }
  const mesh = root as THREE.Mesh;
  mesh.geometry?.dispose();
  const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
  if (mat) {
    for (const m of Array.isArray(mat) ? mat : [mat]) retired.push(m);
  }
}

/**
 * Materials taken off the board, freed only after the next frame. Freeing a material lets three
 * drop its compiled shader, and a rebuilt piece would then have to compile it again; by then the
 * new pieces hold on to the same shader, so it stays.
 */
const retired: THREE.Material[] = [];
function freeRetired() {
  for (const m of retired.splice(0)) {
    (m as THREE.MeshBasicMaterial).map?.dispose();
    m.dispose();
  }
}
