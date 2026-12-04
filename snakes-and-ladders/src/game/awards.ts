import type { GameState } from "./rules.ts";

/** Biggest single ladder climb and snake fall for one player in a game. */
export interface Feats {
  climb: number;
  fall: number;
}

export interface Award {
  title: string;
  who: number;
  detail: string;
}

/** Small, earned titles that give every player something to talk about after the race. */
export function awards(state: GameState, feats: Feats[]): Award[] {
  const list: Award[] = [];
  const add = (title: string, score: (i: number) => number, detail: (n: number) => string) => {
    let who = -1;
    let top = 0;
    state.players.forEach((_, i) => {
      if (score(i) > top) {
        top = score(i);
        who = i;
      }
    });
    if (who >= 0) list.push({ title, who, detail: detail(top) });
  };
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  add("Ladder legend", (i) => state.stats[i].ladders, (n) => `${n} ${plural(n, "ladder", "ladders")} climbed`);
  add("Big leap", (i) => feats[i]?.climb ?? 0, (n) => `+${n} in one climb`);
  add("Snake snack", (i) => state.stats[i].snakes, (n) => `bitten ${n} ${plural(n, "time", "times")}`);
  add("Lucky sixes", (i) => state.stats[i].sixes, (n) => `${n} ${plural(n, "six", "sixes")} rolled`);
  add("Long fall", (i) => feats[i]?.fall ?? 0, (n) => `−${n} in one bite`);
  return list.slice(0, 4);
}
