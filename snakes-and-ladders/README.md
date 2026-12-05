# Snakes & Ladders

The first game for the board-game platform. The board is a chunky, drawn 3D toy you can spin; the UI around it stays flat and quiet so the board does the talking.

## Run it

With Deno (what this Mac has):

```bash
deno install
deno run -A npm:vite
```

With Node, it's a normal Vite project: `npm install && npm run dev`.

Tests for the rules engine:

```bash
deno test --allow-import src/game
```

## What's in it

- **3D table** (three.js): the same isometric side view as the chess game, drawn as a toy with soft outlines (an edge-detect post pass that shades each line from the colour it edges, with creases fainter than silhouettes) and toon shading. Drag to spin it all the way round, with inertia. Drag up and down to tilt, scroll to zoom, double-click to reset. A flat top-down view is one key away.
- **3D pieces**: ladders are arched rails with real rungs. Snakes lie flat on the board and never cross each other: each curves only as much as its neighbours leave room for. The head grows out of the neck (domed skull, crown mark in the board's pattern, pale lip, a smile line, eyes under a brow, a lower jaw that opens to a pink mouth) and sits on its own square, which is framed in that snake's colour so it's clear where the bite is. Pawns hop square by square with squash and stretch, step up onto any snake they land on, climb ladders rung by rung, and slide down the snake's back after it snaps.
- **3D die**: hold Roll (or Space) to shake it in the tray, let go to throw. It bounces into the felt well and settles on the rolled face.
- **Four boards** (`src/game/themes.ts`): Toybox (wooden ladders), Jungle (bamboo ladders, pythons), Reef (rope ladders, sea snakes), Candy (candy-cane ladders, gummy snakes). Each has its own colours, tile motifs, snake skins and backdrop.
- **Four levels** (`src/game/boards.ts`): Easy (5 snakes), Normal (9), Hard (11), Snake pit (14). Every layout keeps a full square between any two snakes and keeps snakes off ladder feet; `crowding()` checks this and the tests fail if a layout breaks it.
- **Game feel**: floating +/− callouts on ladders, snakes and sixes, a camera jolt when a snake bites, and end-of-game awards (Ladder legend, Big leap, Snake snack, Lucky sixes, Long fall).
- **Lobby**: the real board spins behind the menu and updates live as you change players, colours and board. One sheet asks who's playing (each player is a card with a Human / Bot switch, and an open seat at the end adds a friend or a bot), which board, and how many snakes. House rules fold into one sentence until you choose Change. Play stays pinned to the bottom, however far you scroll.
- **Players**: 2–6 seats, each a friend or a bot, each with its own colour and shape mark (the shapes keep it colour-blind safe). Friends play on one device; a banner says whose turn it is and to pass it along.
- **House rules**, each explained in the menu: roll a 6 to start, a 6 earns another roll, three 6s in a row ends your turn, and how you reach 100 (bounce back, exact roll, any roll), shown as a worked example: a pawn on 97 rolls a 5 and arrows show where it ends up.
- **Restart and Leave** ask before throwing a game away.
- **Design system** (`src/styles.css`): flat surfaces split by hairlines; shadows only on things that float (dialogs, the hand-off banner, the colour picker); three buttons (primary ink, secondary white with a hairline, danger red); Rubik in sentence case for all UI text, Bungee only for the logo and the board.
- **Game screen**: race standings on the left, move log on the right, roll dock at the bottom, like the chess layout. Icons are [Lucide](https://lucide.dev) (`lucide-react`), drawn a little heavier to match the ink style; the snake and ladder icons are drawn on the same grid. A player's colour shows in the round chip behind their pawn, and whoever's turn it is gets a light tint of their colour.
- **Sound**: everything synthesized with Web Audio (`src/audio/sfx.ts`), no audio files: soft wooden taps for each hop, plastic die clacks and rattles, a slide-whistle snake, bells, a brass fanfare, all through a small room reverb and a compressor.
- **Voiceover** (`src/audio/voice.ts`): the browser's built-in voice counts each square out loud as a pawn hops and calls out ladders, snakes and the winner. It's off by default: switch it on with the voice button in the game's top bar. It stays quiet when sound is muted.

## Keys

| Key | Action |
| --- | --- |
| Space (hold) | Shake the die, let go to throw |
| Enter | Roll straight away |
| ← / → | Rotate the table |
| V | 3D view / top view |
| 0 | Reset the view |
| M | Mute |

## Layout

```
src/game/     rules.ts (pure engine), boards.ts, players.ts, setup.ts
src/audio/    sfx.ts  (shared synth sound kit)
src/three/    BoardScene.ts (table, pieces, die, ink pass, camera, tweens)
src/ui/       Lobby, Game (turn loop + panels), icons, useBoardSlot
src/styles.css
```

The rules engine has no UI code, so the same module can later run on a server for online rooms.
