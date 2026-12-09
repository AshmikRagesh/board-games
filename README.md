# Board games

**Play it:** https://play-snakes-and-ladders.vercel.app/

A home for browser board games, one folder per game. They share a look: the board is a chunky, drawn 3D toy, and the UI around it is flat and quiet (hairline panels, no offset shadows, Rubik for text, Bungee only for logos and the board). `BRAINSTORM.md` has the original notes for the platform.

| Game | Folder | Status |
| --- | --- | --- |
| Snakes & Ladders | [`snakes-and-ladders/`](snakes-and-ladders/) | Playable: 2–6 players, bots, four boards, four levels |

## Run a game

Each game is its own Vite + React + three.js project. With Deno:

```bash
cd snakes-and-ladders
deno install
deno run -A npm:vite
```

With Node: `npm install && npm run dev` inside the game's folder.

## Working on it

- One change per branch (`git switch -c <short-name>`), opened as a pull request. `main` is protected: a pull request merges once the **Check** workflow (type check, tests, build) passes. Pull requests follow `.github/pull_request_template.md`: written for a designer first (what players see, before and after, where to look, the exact words on screen), with code details folded away at the end.
- Before merging, run the game's tests and build, e.g. for Snakes & Ladders:

```bash
cd snakes-and-ladders
deno test --allow-import src/game
deno run -A npm:vite build
```

## Licence

MIT: anyone may use, copy, change and share the code, including in their own projects, as long as they keep the copyright notice. See [`LICENSE`](LICENSE). The fonts keep their own (SIL Open Font) licence.

## Publishing

The game is hosted on Vercel at https://play-snakes-and-ladders.vercel.app/ (project `board-games`, root folder `snakes-and-ladders`).

- **Merging to `main`** publishes it, usually within a minute.
- **Every pull request** gets its own preview address: Vercel posts it as a comment on the pull request, so a change can be played before it goes live.
- **Visitors** are counted with Vercel Web Analytics (no cookies, nothing personal), on the project's Analytics tab.
- **The old address**, ashmikragesh.github.io/board-games, forwards to the Vercel one (`.github/workflows/pages.yml`).
