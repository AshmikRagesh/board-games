/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert@1";
import { awards } from "./awards.ts";
import { getBoard } from "./boards.ts";
import { DEFAULT_RULES, newGame } from "./rules.ts";

const players = [
  { name: "A", color: "#f00", mark: "circle", kind: "human" as const },
  { name: "B", color: "#00f", mark: "square", kind: "cpu" as const },
];

Deno.test("no awards before anything happens", () => {
  const g = newGame(players, getBoard("classic"), DEFAULT_RULES);
  assertEquals(awards(g, [{ climb: 0, fall: 0 }, { climb: 0, fall: 0 }]), []);
});

Deno.test("awards go to the leader in each stat, capped at four", () => {
  const g = newGame(players, getBoard("classic"), DEFAULT_RULES);
  g.stats[0] = { rolls: 10, sixes: 1, ladders: 3, snakes: 0 };
  g.stats[1] = { rolls: 10, sixes: 4, ladders: 1, snakes: 2 };
  const list = awards(g, [{ climb: 48, fall: 0 }, { climb: 19, fall: 39 }]);
  assertEquals(list.map((a) => [a.title, a.who]), [
    ["Ladder legend", 0],
    ["Big leap", 0],
    ["Snake snack", 1],
    ["Lucky sixes", 1],
  ]);
  assertEquals(list[0].detail, "3 ladders climbed");
  assertEquals(list[1].detail, "+48 in one climb");
});
