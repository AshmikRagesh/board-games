import { getBoard } from "./boards.ts";
import { TOKENS, tokenByColor } from "./players.ts";
import { DEFAULT_RULES, type HouseRules, type Player, type PlayerKind } from "./rules.ts";

export interface SeatSetup {
  name: string;
  tokenId: string;
  kind: PlayerKind;
}

export interface Setup {
  seats: SeatSetup[];
  boardId: string;
  themeId: string;
  rules: HouseRules;
}

const KEY = "gb-snl:setup";

export const DEFAULT_SETUP: Setup = {
  seats: [
    { name: "You", tokenId: "tomato", kind: "human" },
    { name: "Pip", tokenId: "cobalt", kind: "cpu" },
  ],
  boardId: "classic",
  themeId: "toybox",
  rules: DEFAULT_RULES,
};

export function loadSetup(): Setup {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETUP;
    const s = JSON.parse(raw) as Setup;
    if (!Array.isArray(s.seats) || s.seats.length < 2) return DEFAULT_SETUP;
    // Older saves may reference token colours that no longer exist; reassign them.
    const used = new Set<string>();
    const seats = s.seats.slice(0, 6).map((seat) => {
      let id = TOKENS.some((t) => t.id === seat.tokenId) && !used.has(seat.tokenId) ? seat.tokenId : "";
      if (!id) id = TOKENS.find((t) => !used.has(t.id))!.id;
      used.add(id);
      return { ...seat, tokenId: id };
    });
    return { ...DEFAULT_SETUP, ...s, seats, rules: { ...DEFAULT_RULES, ...s.rules } };
  } catch {
    return DEFAULT_SETUP;
  }
}

export function saveSetup(s: Setup) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

export function toPlayers(s: Setup): Player[] {
  return s.seats.map((seat, i) => {
    const tok = TOKENS.find((t) => t.id === seat.tokenId) ?? TOKENS[i % TOKENS.length];
    return {
      name: seat.name.trim() || `Player ${i + 1}`,
      color: tok.color,
      mark: tok.mark,
      kind: seat.kind,
    };
  });
}

export function boardOf(s: Setup) {
  return getBoard(s.boardId);
}

export { tokenByColor };

export const CPU_NAMES = ["Pip", "Dicey", "Rungs", "Hiss", "Lucky", "Bonk"];
export const FRIEND_NAMES = ["Player 2", "Player 3", "Player 4", "Player 5", "Player 6"];
