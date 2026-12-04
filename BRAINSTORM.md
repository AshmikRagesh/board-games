# Snakes & Ladders + game platform: brainstorm

Sources: playchess.piyushjain.in (played it and read its shipped JS bundle) and ashmikragesh.com (computed styles from the live site). Nothing is built yet.

---

## 1. How the chess game works

### Tech
- **React SPA** (Vite build) with a **three.js / WebGL** canvas for the isometric board.
- **2D / 3D toggle**: the isometric board flattens into a top-down board. The choice is saved.
- **Rules engine**: a chess.js-style library (FEN, castling, promotion, stalemate, draw detection).
- **CPU in a Web Worker** (`ai.worker.js`) with easy / medium / hard. The worker preloads 300 ms after page load so the first CPU move is instant.
- **Render on demand**: the canvas redraws only while something animates, which keeps idle CPU and battery use low.
- **Respects `prefers-reduced-motion`.**
- **Persistence** in `localStorage` (`iso-chess:muted`, `iso-chess:level`, `iso-chess:flat`). No account and no backend.
- **No online multiplayer.** "Friend" mode is pass-and-play on one device.

### Layout and visual language
- Off-white page (`#F6F6F0`), strictly monochrome, **Silkscreen** pixel font, all caps.
- **Black HUD bars** top and bottom, one per player: `CPU · MEDIUM` / `YOU · WHITE`, plus counters `CAP 00 · PTS 00 · MOV 00`.
- **Captured-piece trays**: 5 dashed card slots above and below the board. A captured piece flies in as a "card".
- **One status line** under the board narrates the game: `WHITE: PICK A PIECE!` → `PICK A SQUARE!` → `CPU IS THINKING...` → `CHECK! BLACK MOVE` → `WHITE WINS`.
- **Control dock**: 6 chunky raised buttons, each an icon over a label: `3D/2D · ROTATE · VS CPU/FRIEND · EASY/MEDIUM/HARD · RESTART · SOUND/MUTED`. The active one is filled black.
- Other surfaces: a "PLAY CHESS" splash, How to play, promotion picker, draw offer (Accept / Decline; the CPU can decline), Forfeit, an empty move list ("NO MOVES YET").

### Interaction
- Tap a piece to show **legal-move dots**. Tap a dot to move, or tap the piece again to deselect. Dragging also works.
- Pieces **lift → travel → land**, and the board can **rotate**.
- Easing set: ease-in-out cubic, ease-out cubic, **ease-out-back (overshoot)**, and a **damped-sine wobble** for landings and impacts.

### Sound (the part to copy)
There are **no audio files**. Every sound is synthesized live with the Web Audio API: square, triangle and sawtooth oscillators plus band-pass-filtered white noise, routed through a master gain and a 7 kHz low-pass for a soft retro tone.

| Event | Recipe |
|---|---|
| select | quick rising blip 620→940 Hz |
| deselect | falling blip 520→330 Hz |
| lift | noise whoosh sweeping up |
| land | noise tick + low triangle thud 150→80 Hz |
| capture | hi-pass crash + sawtooth dive + rising sweep |
| card | paper flick + 3-note triangle arpeggio |
| check | 2-tone square alarm |
| win | 6-note major fanfare |
| lose | 4-note descending triangle |
| draw / undo / rotate / start / button / flip | short dedicated motifs |

Details worth keeping:
- **Per-sound rate limiting** so fast repeats don't stack up.
- **Audio unlock** on the first pointer or key event (an iOS/Safari requirement).
- **Mute saved** across visits.
- An **OfflineAudioContext → WAV** renderer records the sound events. That points to a replay or clip export feature; I didn't find its UI.

---

## 2. Your design system (ashmikragesh.com)

| Token | Value | Use |
|---|---|---|
| Ink | `#1E0525` | body text, dark buttons |
| Plum | `#32073E` | headings |
| Magenta (accent) | `#9D136A` | highlights, links, active states |
| Pinks | `#F9E4FF`, `#F2B6EC` | tints, heatmap |
| Greys | `#6F6D6B`, `#565351` | secondary text |
| Surfaces | `#FFFFFF`, card `#F3F3F2`, warm paper `#F6F2E9` / `#FDFCF8` / `#F8F6F1` | page, cards, paper objects |
| Hairline | `#E5E7EB` | borders, nav divider |

- **Type**
  - **Source Serif** for headings (48/56 at −0.48 px, 44 at −2 px, 32 at −1 px).
  - **Geist** for body (16/24).
  - **Geist Mono**, uppercase and tracked +1 px, for nav and labels.
  - Tiny tracked eyebrows (10–11 px uppercase).
  - **Nanum Pen** as a handwritten accent.
  - Flag: GT Alpina *Trial* is in the font stack. A trial licence can't ship in a public product.
- **Shape**: pill buttons (9999 px), 16 px cards, 12 / 8 / 4 px for smaller pieces.
- **Depth**: layered, **plum-tinted shadows** with inset top highlights. Objects feel physical: the itinerary book, Chelsea pin, contributions card, Bella the desk bell.
- **Texture**: an SVG **film-grain** overlay (`--gb-grain`).
- **Personality**: a hotel/concierge metaphor, a mascot (Bella), witty loading copy ("// Fluffing the pillows..."), a sound toggle in the nav, the ruler strip, collectible objects you can click.

### How it applies to the game
- Replace the pixel-monochrome look with **warm paper + plum + magenta**. The board becomes a tactile object, like the itinerary book: paper texture, grain, plum shadow.
- **Silkscreen → Geist Mono** (uppercase, tracked) for the HUD, counters and status line. **Source Serif** for big moments ("Ladder!", "Bitten.", "You win").
- **Control dock → pill buttons** in Ink with the Magenta active state, keeping the icon-over-label idea.
- Status copy keeps your voice: "// Rolling the dice...", "Bella rings: your turn".
- The site's sound toggle and the game's mute should share one preference.

### Token colours (one per player)
Up to 6 players. Each token needs a **colour + shape/initial**, so nobody depends on colour alone (colour-blind safety):

| Player | Colour | Mark |
|---|---|---|
| 1 | Magenta `#9D136A` (brand) | ● |
| 2 | Teal `#0F7C80` | ▲ |
| 3 | Marigold `#E0A21B` | ■ |
| 4 | Cobalt `#2F4BB3` | ◆ |
| 5 | Leaf `#4A8A2E` | ★ |
| 6 | Coral `#E05A47` | ✚ |

These are first-pass hexes. They still need a contrast check against the paper board. Players pick colour and name in the lobby, and a taken colour is greyed out. A stretch goal is token *styles* (pawn, Bella bell, pin badge) as unlockables.

---

## 3. Chess → Snakes & Ladders feature map

| Chess feature | Snakes & Ladders version |
|---|---|
| Pick piece → legal-move dots | **Roll dice**, then preview the landing square, highlight the path and say whether it hits a snake or ladder. One-token mode moves on its own; the variant with choices has you tap the token. |
| Lift / travel / land | Token **hops square by square** with a tick per hop (counts as it goes), then a wobble on landing |
| Capture (crash sound + fly to tray) | **Snake bite**: the token slides down the snake's curve, plus a descending "capture" sound. **Ladder**: climbs rung by rung on a rising arpeggio |
| Captured trays (5 card slots) | **Run log cards**: ladders climbed and snakes hit per player, shown as small collectible cards |
| HUD `CAP · PTS · MOV` | `SQ 47 · 🐍 2 · 🪜 3 · ROLLS 14` per player bar (2–6 bars, or a compact scoreboard) |
| Status line | "Magenta: roll!", "Rolling...", "Ladder! 28 → 84", "Need exactly 3", "CPU is rolling..." |
| Check alert | **"Danger zone"** alarm when someone reaches 90+, or when the leader sits right before a big snake |
| Win / lose / draw sounds | Win fanfare, plus 2nd/3rd placings for multiplayer. No draws |
| VS CPU / FRIEND | **VS CPU** (bots), **Pass & play**, **Online room** (new; chess doesn't have it) |
| Easy / Medium / Hard | Dice are pure luck, so difficulty becomes **board presets**: Gentle / Classic / Treacherous (more and longer snakes). Bot "skill" only matters in variants with choices |
| 3D / 2D toggle, Rotate | Isometric 10×10 board ↔ flat board, plus camera rotate. The camera follows the active token in 3D |
| Restart / Forfeit / Draw offer | Restart · Leave game · **Rematch** (no draw offer) |
| Promotion picker modal | Reused as a **power-up picker** in a "Twists" variant (shield vs one snake, reroll, +2) |
| Undo | Solo practice only |
| Remembered settings | Same, plus last player colours and house rules |
| Reduced motion | Instant moves, no camera swoops |
| WAV clip renderer | **Share a clip** of the best moment ("slid from 99 to 4") as a GIF or video with sound. Good for growth |
| How to play / splash | Same, in your voice, maybe with Bella as host |

### Rules and house rules (toggles)
- Need a 6 to start (on/off)
- Rolling a 6 gives another roll; three 6s in a row forfeits the turn
- Exact roll to finish, or bounce back from 100
- 2–6 players
- 1 or 2 dice
- Board preset or custom board

### New things chess doesn't have
- **Dice**: a 3D dice tumble with a few tactile bounce sounds. In online play the server rolls (seeded RNG) so nobody can cheat.
- **Turn engine** for N players, with timers for online play (auto-roll on timeout).
- **Board data**: `{ snakes: [[99,4],...], ladders: [[2,38],...] }`. The squares snake back and forth (boustrophedon), so the coordinate mapping needs care. A **board editor** comes later.
- **Snake and ladder art**: snakes drawn along Bézier curves so a token can slide along the same path. Ladders stay straight segments.
- **New sounds**: dice shake / roll / settle, hop tick, ladder climb arpeggio, snake hiss + slide, danger alarm, placement jingles.
- **Haptics** (`navigator.vibrate`, Android only) on dice settle, bites and the win.
- **Accessibility**: Space/Enter rolls. Screen-reader announcements ("Teal rolled 5, square 23, ladder to 44"). Shape marks on tokens.
- **Online**: room link and code with no sign-up, guest name + colour, presence, reconnect, emoji reactions, rematch. Practical tools: PartyKit or Cloudflare Durable Objects, Supabase Realtime, or Colyseus.

---

## 4. Build checklist (v1)

1. Rules core (pure TypeScript: state, roll, move, resolve snake/ladder, win), with unit tests
2. Board renderer (start 2D in SVG/Canvas; isometric three.js as phase 2, as in chess)
3. Dice + token animation system (easing set, hop and slide along paths)
4. SFX module (a Web Audio synth kit like the chess game's, reusable across games)
5. HUD, status line, control dock, modals in your DS
6. Lobby: players, colours, house rules, board preset
7. Bots (simple; they just roll) for solo play
8. Persistence + reduced motion + keyboard + screen-reader announcements
9. Online rooms (v1.5)
10. Clip/share export (v2)

---

## 5. Platform idea: one home, many games

- A **shared shell**: game picker, guest profile (name, colour, token style), rooms, rematch, sound preference, and later friends and leaderboards.
- Every game is a **plugin with the same shape**: `rules` (pure state + legal actions + apply) · `renderer` · `bot` · `sfx motifs` · `how-to-play`.
- **Monorepo**: `packages/ui` (your DS), `packages/sfx`, `packages/room` (realtime turns), `games/snakes-ladders`, `games/ludo`, ...
- Snakes & Ladders builds the dice, token, turn and room plumbing. Most later games reuse it.

### Board games to add (ordered by how much they reuse)

Names marked ⚠️ are trademarks. Use the generic name.

| Game | Why it fits | Reuse from S&L | Effort |
|---|---|---|---|
| **Ludo** | Huge casual audience, especially in India | Dice, coloured tokens, 2–4 players, rooms: ~70% | Low–Med |
| **Tic-tac-toe / Ultimate Tic-tac-toe** | Quick filler; Ultimate adds depth | Rooms, HUD | Very low |
| **Four in a Row** (not ⚠️ Connect Four) | Satisfying drop animation and sound | Rooms, bot pattern | Low |
| **Dots and Boxes** | Classroom nostalgia, great on phones | Rooms, colours | Low |
| **Checkers / Draughts** | A step toward chess | Board renderer, move dots | Med |
| **Chess** | Proven by the reference site | Everything | Med–High |
| **Reversi** (not ⚠️ Othello) | The flip animation is satisfying | Grid board, bot | Low–Med |
| **Mancala / Pallanguzhi** | Distinctive, South-Indian roots, tactile pebbles | Bots, sound | Med |
| **Goats & Tigers** (Aadu Puli / Bagh-Chal) | Asymmetric, uncommon online | Board, move dots | Med |
| **Nine Men's Morris** | Old, simple, deep | Board, move dots | Low–Med |
| **Gomoku / Go (9×9)** | Strategy crowd | Grid board | Med / High |
| **Chinese Checkers** | 2–6 players, uses colours | Colours, move dots | Med |
| **Backgammon** | Dice + strategy | Dice, tokens | High |
| **Sea Battle** (not ⚠️ Battleship) | Hidden-info play, fun online | Rooms | Med |
| **Carrom** | Very popular in India; physics flicking | Rooms, sound | High |
| **Dice game** (a Yahtzee-like with your own name) | Party-friendly | Dice | Low |
| **Dominoes** | Simple, social | Rooms | Med |
| **Memory match / Sudoku** | Solo retention between friend games | UI kit | Low |

Avoid real-money card games (Rummy, Teen Patti): there's a gambling and regulatory angle. Also avoid copying branded games (Monopoly, Uno, Scrabble). Original twists are fine.

**Suggested order:** Snakes & Ladders → Ludo → Four in a Row / Tic-tac-toe (quick wins that fill the library) → Checkers → Chess → Carrom.

---

## 6. Open questions for you
1. Board look: flat 2D first and isometric later, or isometric from day one?
2. v1 multiplayer: pass-and-play + CPU only, or online rooms from the start?
3. Should Bella (the bell mascot) appear in the game as host or narrator?
4. Platform name / domain? Subdomain like `play.ashmikragesh.com`?
5. Mobile-first? Most Ludo / S&L players are on phones.
