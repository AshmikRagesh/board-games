/** A level is just data: where snakes and ladders start and end. Squares run 1..100. */
export interface BoardLayout {
  id: string;
  name: string;
  blurb: string;
  /** [from, to] with to > from */
  ladders: [number, number][];
  /** [from (head), to (tail)] with to < from */
  snakes: [number, number][];
}

export const BOARDS: BoardLayout[] = [
  {
    id: "gentle",
    name: "Easy",
    blurb: "Long ladders, a few short snakes. Good for little ones.",
    ladders: [[2, 23], [7, 29], [15, 44], [27, 56], [39, 60], [51, 72], [66, 87], [78, 98]],
    snakes: [[25, 16], [46, 35], [59, 42], [84, 64], [95, 85]],
  },
  {
    id: "classic",
    name: "Normal",
    blurb: "A fair mix of climbs and bites. The one you grew up with.",
    ladders: [[3, 22], [8, 30], [20, 41], [28, 76], [36, 57], [50, 69], [63, 81], [71, 92]],
    snakes: [[17, 7], [32, 12], [47, 26], [55, 38], [58, 21], [74, 54], [88, 48], [95, 66], [97, 78]],
  },
  {
    id: "treacherous",
    name: "Hard",
    blurb: "Few ladders. Hungry snakes near the top. Friendships will be tested.",
    ladders: [[5, 25], [22, 40], [48, 66], [70, 89]],
    snakes: [[19, 3], [33, 9], [34, 6], [52, 30], [57, 23], [65, 36], [91, 71], [94, 53], [96, 76], [97, 63], [99, 41]],
  },
  {
    id: "pit",
    name: "Snake pit",
    blurb: "Three ladders, fourteen snakes. Pure chaos.",
    ladders: [[4, 24], [33, 52], [62, 81]],
    snakes: [[16, 6], [27, 9], [38, 19], [42, 21], [49, 30], [56, 36], [64, 44], [71, 51], [80, 60], [85, 66], [87, 47], [92, 73], [97, 77], [98, 78]],
  },
];

export function getBoard(id: string): BoardLayout {
  return BOARDS.find((b) => b.id === id) ?? BOARDS[1];
}

/** Board coordinates of a square: x is the column (0..9), y the row from the bottom (0..9). */
function cellXY(square: number): [number, number] {
  const idx = square - 1;
  const row = Math.floor(idx / 10);
  return [row % 2 === 0 ? idx % 10 : 9 - (idx % 10), row];
}

/** Shortest distance between segments ab and cd (0 when they cross). */
function segmentGap(a: number[], b: number[], c: number[], d: number[]): number {
  const side = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  const toSeg = (p: number[], s: number[], e: number[]) => {
    const dx = e[0] - s[0];
    const dy = e[1] - s[1];
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / len));
    return Math.hypot(p[0] - (s[0] + t * dx), p[1] - (s[1] + t * dy));
  };
  return Math.min(toSeg(a, c, d), toSeg(b, c, d), toSeg(c, a, b), toSeg(d, a, b));
}

/**
 * Snakes lie flat on the board, so they must never cross or touch: every pair of snakes
 * keeps a full square between their centre lines, and no snake runs over a ladder's foot.
 * Returns the pairs that are too close; empty means the board can be drawn cleanly.
 */
export function crowding(b: BoardLayout): string[] {
  const out: string[] = [];
  const lines = b.snakes.map(([h, t]) => [cellXY(h), cellXY(t)] as const);
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const gap = segmentGap(lines[i][0], lines[i][1], lines[j][0], lines[j][1]);
      if (gap < 1) out.push(`snakes ${b.snakes[i].join("->")} and ${b.snakes[j].join("->")} are ${gap.toFixed(2)} apart`);
    }
  }
  for (const ladder of b.ladders) {
    for (const foot of ladder) {
      const p = cellXY(foot);
      lines.forEach(([h, t], i) => {
        const gap = segmentGap(p, p, h, t);
        if (gap < 0.8) out.push(`ladder foot ${foot} is ${gap.toFixed(2)} from snake ${b.snakes[i].join("->")}`);
      });
    }
  }
  return out;
}

/** Returns a list of problems; empty means the layout is valid. */
export function validateBoard(b: BoardLayout): string[] {
  const problems: string[] = [];
  const starts = new Map<number, string>();
  const inRange = (n: number) => n >= 1 && n <= 100;
  for (const [f, t] of b.ladders) {
    if (!inRange(f) || !inRange(t)) problems.push(`ladder ${f}->${t} out of range`);
    if (t <= f) problems.push(`ladder ${f}->${t} must go up`);
    if (f === 1) problems.push(`ladder cannot start on 1`);
    if (starts.has(f)) problems.push(`square ${f} has two starts`);
    starts.set(f, "ladder");
  }
  for (const [f, t] of b.snakes) {
    if (!inRange(f) || !inRange(t)) problems.push(`snake ${f}->${t} out of range`);
    if (t >= f) problems.push(`snake ${f}->${t} must go down`);
    if (f === 100) problems.push(`snake cannot sit on 100`);
    if (starts.has(f)) problems.push(`square ${f} has two starts`);
    starts.set(f, "snake");
  }
  for (const [, t] of [...b.ladders, ...b.snakes]) {
    if (starts.has(t)) problems.push(`square ${t} chains into another ${starts.get(t)}`);
  }
  return problems;
}
