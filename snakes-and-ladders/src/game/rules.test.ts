/// <reference lib="deno.ns" />
// Run with: deno test src/game
import { assertEquals, assert, assertThrows } from "jsr:@std/assert@1";
import { BOARDS, crowding, validateBoard, type BoardLayout } from "./boards.ts";
import {
  applyResult,
  DEFAULT_RULES,
  newGame,
  resolveRoll,
  rollDie,
  squareToCell,
  standings,
  type HouseRules,
  type Player,
} from "./rules.ts";

const P = (name: string): Player => ({ name, color: "#000", mark: "●", kind: "human" });
const empty: BoardLayout = { id: "t", name: "t", blurb: "", ladders: [], snakes: [] };
const test1: BoardLayout = { id: "t1", name: "t1", blurb: "", ladders: [[4, 30]], snakes: [[40, 9]] };

function game(board = empty, rules: Partial<HouseRules> = {}, n = 2) {
  return newGame(Array.from({ length: n }, (_, i) => P(`p${i}`)), board, { ...DEFAULT_RULES, ...rules });
}

Deno.test("all preset boards are valid", () => {
  for (const b of BOARDS) assertEquals(validateBoard(b), [], b.id);
  // snakes lie flat, so no two may cross or touch, and none may run over a ladder's foot
  for (const b of BOARDS) assertEquals(crowding(b), [], b.id);
});

Deno.test("validateBoard catches chains and wrong directions", () => {
  const bad: BoardLayout = { ...empty, ladders: [[10, 5], [20, 30]], snakes: [[30, 2]] };
  const problems = validateBoard(bad);
  assert(problems.some((p) => p.includes("must go up")));
  assert(problems.some((p) => p.includes("chains")));
});

Deno.test("squares zig-zag", () => {
  assertEquals(squareToCell(1), { row: 0, col: 0 });
  assertEquals(squareToCell(10), { row: 0, col: 9 });
  assertEquals(squareToCell(11), { row: 1, col: 9 });
  assertEquals(squareToCell(20), { row: 1, col: 0 });
  assertEquals(squareToCell(100), { row: 9, col: 0 });
});

Deno.test("simple move hops one square at a time and passes the turn", () => {
  let s = game();
  const r = resolveRoll(s, 3);
  assertEquals(r.hops, [1, 2, 3]);
  assertEquals(r.final, 3);
  s = applyResult(s, r);
  assertEquals(s.positions, [3, 0]);
  assertEquals(s.turn, 1);
});

Deno.test("ladders and snakes", () => {
  let s = game(test1);
  const up = resolveRoll(s, 4);
  assertEquals(up.jump, { kind: "ladder", from: 4, to: 30 });
  assertEquals(up.final, 30);
  s = applyResult(s, up);
  assertEquals(s.stats[0].ladders, 1);

  s = { ...s, turn: 0, positions: [36, 0] };
  const down = resolveRoll(s, 4);
  assertEquals(down.jump?.kind, "snake");
  assertEquals(down.final, 9);
});

Deno.test("need a six to start", () => {
  const s = game(empty, { needSixToStart: true });
  assertEquals(resolveRoll(s, 5).outcome, "need-six");
  const six = resolveRoll(s, 6);
  assertEquals(six.final, 1);
  assertEquals(six.extraTurn, true);
});

Deno.test("six rolls again, third six forfeits", () => {
  let s = game();
  s = applyResult(s, resolveRoll(s, 6));
  assertEquals(s.turn, 0);
  s = applyResult(s, resolveRoll(s, 6));
  assertEquals(s.turn, 0);
  const third = resolveRoll(s, 6);
  assertEquals(third.outcome, "forfeit");
  s = applyResult(s, third);
  assertEquals(s.positions[0], 12);
  assertEquals(s.turn, 1);
  assertEquals(s.sixStreak, 0);
});

Deno.test("finish rules: bounce, exact, free", () => {
  const at = (rules: Partial<HouseRules>) => ({ ...game(empty, rules), positions: [97, 0] });

  const bounce = resolveRoll(at({ finish: "bounce" }), 5);
  assertEquals(bounce.hops, [98, 99, 100, 99, 98]);
  assertEquals(bounce.final, 98);
  assertEquals(bounce.won, false);

  const exact = resolveRoll(at({ finish: "exact" }), 5);
  assertEquals(exact.outcome, "overshoot");
  assertEquals(exact.final, 97);

  const free = resolveRoll(at({ finish: "free" }), 5);
  assertEquals(free.final, 100);
  assertEquals(free.won, true);
});

Deno.test("winning ends the game and a six does not grant another turn", () => {
  let s = { ...game(), positions: [94, 50] };
  const r = resolveRoll(s, 6);
  assertEquals(r.won, true);
  assertEquals(r.extraTurn, false);
  s = applyResult(s, r);
  assertEquals(s.winner, 0);
  assertEquals(standings(s), [0, 1]);
  assertThrows(() => resolveRoll(s, 3));
});

Deno.test("danger zone fires once", () => {
  let s = { ...game(), positions: [88, 0] };
  const r = resolveRoll(s, 3);
  assertEquals(r.enteredDanger, true);
  s = applyResult(s, r);
  s = { ...s, turn: 0 };
  assertEquals(resolveRoll(s, 1).enteredDanger, false);
});

Deno.test("rollDie is fair-ish", () => {
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 60000; i++) counts[rollDie() - 1]++;
  for (const c of counts) assert(c > 9000 && c < 11000, `skewed: ${counts}`);
});
