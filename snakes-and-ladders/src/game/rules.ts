import type { BoardLayout } from "./boards.ts";

export type PlayerKind = "human" | "cpu";

export interface Player {
  name: string;
  color: string;
  mark: string;
  kind: PlayerKind;
}

export type FinishRule = "exact" | "bounce" | "free";

export interface HouseRules {
  needSixToStart: boolean;
  sixRollsAgain: boolean;
  tripleSixForfeit: boolean;
  finish: FinishRule;
}

export const DEFAULT_RULES: HouseRules = {
  needSixToStart: false,
  sixRollsAgain: true,
  tripleSixForfeit: true,
  finish: "bounce",
};

export interface PlayerStats {
  rolls: number;
  sixes: number;
  ladders: number;
  snakes: number;
}

export interface GameState {
  players: Player[];
  /** 0 = waiting off the board, 1..100 = on a square */
  positions: number[];
  stats: PlayerStats[];
  board: BoardLayout;
  rules: HouseRules;
  turn: number;
  sixStreak: number;
  winner: number | null;
  /** Every player who has entered 90+ at least once (for the danger-zone alert). */
  dangerSeen: boolean[];
}

export type Outcome =
  | "moved"
  | "need-six" // could not enter the board
  | "overshoot" // exact-finish rule blocked the move
  | "forfeit"; // third six in a row

export interface Jump {
  kind: "ladder" | "snake";
  from: number;
  to: number;
}

export interface MoveResult {
  player: number;
  roll: number;
  from: number;
  /** Squares visited one hop at a time, in order (includes the bounce back). */
  hops: number[];
  /** Square reached after the hops, before any snake or ladder. */
  landed: number;
  jump: Jump | null;
  final: number;
  outcome: Outcome;
  won: boolean;
  extraTurn: boolean;
  /** True the first time this player reaches 90 or higher. */
  enteredDanger: boolean;
}

export function newGame(players: Player[], board: BoardLayout, rules: HouseRules): GameState {
  return {
    players,
    positions: players.map(() => 0),
    stats: players.map(() => ({ rolls: 0, sixes: 0, ladders: 0, snakes: 0 })),
    board,
    rules,
    turn: 0,
    sixStreak: 0,
    winner: null,
    dangerSeen: players.map(() => false),
  };
}

export function jumpAt(board: BoardLayout, square: number): Jump | null {
  for (const [from, to] of board.ladders) if (from === square) return { kind: "ladder", from, to };
  for (const [from, to] of board.snakes) if (from === square) return { kind: "snake", from, to };
  return null;
}

/** Works out what a roll does without changing state, so the UI can animate it first. */
export function resolveRoll(state: GameState, roll: number): MoveResult {
  if (state.winner !== null) throw new Error("game is over");
  if (!Number.isInteger(roll) || roll < 1 || roll > 6) throw new Error(`bad roll ${roll}`);

  const p = state.turn;
  const from = state.positions[p];
  const { rules } = state;
  const base = {
    player: p,
    roll,
    from,
    hops: [] as number[],
    landed: from,
    jump: null as Jump | null,
    final: from,
    won: false,
    enteredDanger: false,
  };

  const isSix = roll === 6;
  if (isSix && rules.tripleSixForfeit && state.sixStreak === 2) {
    return { ...base, outcome: "forfeit", extraTurn: false };
  }
  const extraTurn = isSix && rules.sixRollsAgain;

  if (from === 0 && rules.needSixToStart) {
    if (!isSix) return { ...base, outcome: "need-six", extraTurn: false };
    // A six brings you onto square 1.
    const hops = [1];
    return finishMove({ ...base, hops, landed: 1 }, state, extraTurn);
  }

  const target = from + roll;
  const hops: number[] = [];
  let landed: number;
  if (target <= 100) {
    for (let s = from + 1; s <= target; s++) hops.push(s);
    landed = target;
  } else if (rules.finish === "free") {
    for (let s = from + 1; s <= 100; s++) hops.push(s);
    landed = 100;
  } else if (rules.finish === "exact") {
    return { ...base, outcome: "overshoot", extraTurn };
  } else {
    // bounce: walk up to 100, then back the remaining steps
    for (let s = from + 1; s <= 100; s++) hops.push(s);
    const back = target - 100;
    for (let i = 1; i <= back; i++) hops.push(100 - i);
    landed = 100 - back;
  }
  return finishMove({ ...base, hops, landed }, state, extraTurn);
}

function finishMove(
  r: Omit<MoveResult, "outcome" | "extraTurn">,
  state: GameState,
  extraTurn: boolean,
): MoveResult {
  const jump = jumpAt(state.board, r.landed);
  const final = jump ? jump.to : r.landed;
  const won = final === 100;
  const enteredDanger = !state.dangerSeen[r.player] && final >= 90 && !won;
  return { ...r, jump, final, won, enteredDanger, outcome: "moved", extraTurn: extraTurn && !won };
}

/** Applies a resolved move and advances the turn. Pure. */
export function applyResult(state: GameState, r: MoveResult): GameState {
  const positions = state.positions.slice();
  positions[r.player] = r.final;

  const stats = state.stats.map((s) => ({ ...s }));
  const st = stats[r.player];
  st.rolls++;
  if (r.roll === 6) st.sixes++;
  if (r.jump?.kind === "ladder") st.ladders++;
  if (r.jump?.kind === "snake") st.snakes++;

  const dangerSeen = state.dangerSeen.slice();
  if (r.final >= 90) dangerSeen[r.player] = true;

  if (r.won) {
    return { ...state, positions, stats, dangerSeen, winner: r.player, sixStreak: 0 };
  }

  const keepTurn = r.extraTurn;
  return {
    ...state,
    positions,
    stats,
    dangerSeen,
    sixStreak: keepTurn ? state.sixStreak + 1 : 0,
    turn: keepTurn ? state.turn : (state.turn + 1) % state.players.length,
  };
}

/** Final standings: winner first, then everyone else by how far they got. */
export function standings(state: GameState): number[] {
  return state.players
    .map((_, i) => i)
    .sort((a, b) => {
      if (a === state.winner) return -1;
      if (b === state.winner) return 1;
      return state.positions[b] - state.positions[a];
    });
}

/** Board square (1..100) -> grid cell. Row 0 is the bottom row; rows zig-zag. */
export function squareToCell(square: number): { row: number; col: number } {
  const idx = square - 1;
  const row = Math.floor(idx / 10);
  const inRow = idx % 10;
  const col = row % 2 === 0 ? inRow : 9 - inRow;
  return { row, col };
}

export function rollDie(): number {
  const buf = new Uint32Array(1);
  // Rejection sampling keeps all six faces exactly equally likely.
  const limit = Math.floor(0xffffffff / 6) * 6;
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return (buf[0] % 6) + 1;
}
