import type { ButtonHTMLAttributes, ComponentType } from "react";
import {
  Bot,
  BotPlus,
  Box,
  Check,
  CircleHelp,
  Grid3x3,
  LogOut,
  Maximize2,
  Megaphone,
  MegaphoneOff,
  Minimize2,
  Play,
  Plus,
  RefreshCcw,
  RotateCcw,
  RotateCw,
  User,
  UserPlus,
  Volume2,
  VolumeX,
  X,
  type LucideProps,
} from "lucide-react";
import { markSvg, type Mark } from "../game/players.ts";

/** Lucide icons, drawn a touch heavier than default to sit with the chunky ink style. */
const STROKE = 2.25;
const lucide = (C: ComponentType<LucideProps>, extra: LucideProps = {}) => () => <C strokeWidth={STROKE} aria-hidden {...extra} />;

/** Lucide has no snake or ladder, so these two are drawn on the same 24px grid and stroke. */
const line = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: STROKE,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const Icon = {
  cube: lucide(Box),
  check: lucide(Check, { strokeWidth: 3.25 }),
  top: lucide(Grid3x3),
  rotL: lucide(RotateCcw),
  rotR: lucide(RotateCw),
  restart: lucide(RefreshCcw),
  sound: lucide(Volume2),
  muted: lucide(VolumeX),
  voice: lucide(Megaphone),
  voiceOff: lucide(MegaphoneOff),
  exit: lucide(LogOut),
  close: lucide(X),
  plus: lucide(Plus),
  person: lucide(User),
  personAdd: lucide(UserPlus),
  bot: lucide(Bot),
  botAdd: lucide(BotPlus),
  play: lucide(Play, { fill: "currentColor" }),
  minimize: lucide(Minimize2),
  expand: lucide(Maximize2),
  help: lucide(CircleHelp),
  ladder: () => (
    <svg {...line}>
      <path d="M7 3v18M17 3v18M7 7.5h10M7 12h10M7 16.5h10" />
    </svg>
  ),
  snake: () => (
    <svg {...line}>
      <path d="M3 20h11a3.5 3.5 0 0 0 0-7H9.5a3.5 3.5 0 0 1 0-7H15" />
      <ellipse cx="18" cy="6" rx="3" ry="2.4" />
      <path d="M21 6h2" />
    </svg>
  ),
};

/** Flat die face for logs and buttons. */
export function DieFace({ value, size = 22 }: { value: number; size?: number }) {
  const P: Record<number, [number, number][]> = {
    1: [[12, 12]],
    2: [[7.5, 7.5], [16.5, 16.5]],
    3: [[7, 7], [12, 12], [17, 17]],
    4: [[7.5, 7.5], [16.5, 7.5], [7.5, 16.5], [16.5, 16.5]],
    5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
    6: [[7.5, 6.5], [7.5, 12], [7.5, 17.5], [16.5, 6.5], [16.5, 12], [16.5, 17.5]],
  };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className="die-face">
      <rect x="1.5" y="1.5" width="21" height="21" rx="4.5" fill="#FFF8EA" stroke="#1B1712" strokeWidth="2" />
      {P[value].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={value === 1 ? 3.2 : 2.1} fill={value === 1 ? "#E8462B" : "#1B1712"} />
      ))}
    </svg>
  );
}

/** Illustrated pawn that matches the 3D token (two-tone shading, ink outline, mark on the chest). */
export function Pawn({ color, mark, size = 36 }: { color: string; mark: Mark; size?: number }) {
  return (
    <svg viewBox="0 0 40 46" width={size} height={size * 1.15} aria-hidden className="pawn">
      <ellipse cx="20" cy="42" rx="14" ry="3" fill="rgba(27,23,18,0.18)" />
      <path
        d="M7 40 C7 36 9.5 34.5 13 33 C14.5 28 15 24 15.5 21 H24.5 C25 24 25.5 28 27 33 C30.5 34.5 33 36 33 40 Z"
        fill={color}
        stroke="#1B1712"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M24.5 21 C25 24 25.5 28 27 33 C30.5 34.5 33 36 33 40 H26 C26 36 23 30 22 21 Z" fill="rgba(0,0,0,0.16)" />
      <rect x="12.5" y="17.5" width="15" height="4.5" rx="2" fill={color} stroke="#1B1712" strokeWidth="2.2" />
      <circle cx="20" cy="11" r="7.5" fill={color} stroke="#1B1712" strokeWidth="2.2" />
      <path d="M22.5 5 A7.5 7.5 0 0 1 22 17.2 A6 6 0 0 0 22.5 5 Z" fill="rgba(0,0,0,0.16)" />
      <circle cx="17.3" cy="8.3" r="2" fill="rgba(255,255,255,0.55)" />
      <g transform="translate(13.5 27.5) scale(0.54)">
        <path d={markSvg(mark)} fill="#fff" />
      </g>
    </svg>
  );
}

export function PawnButton(
  { color, mark, size = 30, ...rest }: { color: string; mark: Mark; size?: number } & ButtonHTMLAttributes<HTMLButtonElement>,
) {
  return (
    <button type="button" className="pawn-btn" {...rest}>
      <Pawn color={color} mark={mark} size={size} />
    </button>
  );
}
