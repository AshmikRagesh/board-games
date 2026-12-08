import { BOARDS } from "./boards.ts";
import type { GameState } from "./rules.ts";
import type { Setup } from "./setup.ts";

/**
 * The game in progress, kept on this device after every turn, so a reload, a swipe back or the
 * phone closing the tab in the background doesn't lose it. Cleared when the game ends or the
 * players leave it.
 */
export interface SavedGame<Log = unknown> {
  setup: Setup;
  state: GameState;
  log: Log[];
  feats: { climb: number; fall: number }[];
  lastRoll: number | null;
}

const KEY = "gb-snl:game";
const VERSION = 1;

export function saveGame<Log>(g: SavedGame<Log>) {
  try {
    // The board is stored by id and looked up again on load, so it stays the shared layout object.
    const { board, ...state } = g.state;
    localStorage.setItem(KEY, JSON.stringify({ v: VERSION, ...g, state: { ...state, boardId: board.id } }));
  } catch {
    /* private mode or storage full: the game just won't survive a reload */
  }
}

export function loadGame<Log>(): SavedGame<Log> | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const g = JSON.parse(raw);
    if (g?.v !== VERSION) return null;
    const board = BOARDS.find((b) => b.id === g.state?.boardId);
    const st = g.state;
    const n = st?.players?.length ?? 0;
    const ok =
      board &&
      n >= 2 &&
      [st.positions, st.stats, st.dangerSeen, g.feats].every((a) => Array.isArray(a) && a.length === n) &&
      st.turn >= 0 &&
      st.turn < n &&
      st.winner === null &&
      Array.isArray(g.log) &&
      Array.isArray(g.setup?.seats);
    if (!ok) {
      clearGame();
      return null;
    }
    delete st.boardId;
    return { setup: g.setup, state: { ...st, board }, log: g.log, feats: g.feats, lastRoll: g.lastRoll ?? null };
  } catch {
    clearGame();
    return null;
  }
}

export function clearGame() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing saved */
  }
}
