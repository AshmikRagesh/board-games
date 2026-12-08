import "@fontsource/rubik/500.css";
import "@fontsource/rubik/600.css";
import "@fontsource/bungee/400.css";
import { getBoard } from "../src/game/boards.ts";
import { TOKENS } from "../src/game/players.ts";
import { getTheme } from "../src/game/themes.ts";
import { BoardScene } from "../src/three/BoardScene.ts";

const scene = new BoardScene(document.getElementById("host")!);
const r = document.getElementById("slot")!.getBoundingClientRect();
scene.setFrame({ x: r.left, y: r.top, w: r.width, h: r.height }, false);
scene.setTheme(getTheme("jungle"));
scene.setBoard(getBoard("classic"));
const players = TOKENS.slice(0, 3).map((t, i) => ({ name: `P${i}`, color: t.color, mark: t.mark, kind: "human" as const }));
scene.setPlayers(players, [0, 0, 0]);
scene.setPositions([34, 61, 12], false);
await document.fonts.ready;
// Let a few frames settle the shadows, then tell the screenshot it's ready.
await new Promise((res) => setTimeout(res, 1200));
document.title = "ready";
