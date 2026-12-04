import { useEffect, useRef, useState } from "react";
import { sfx } from "../audio/sfx.ts";
import { BOARDS, type BoardLayout } from "../game/boards.ts";
import { TOKENS } from "../game/players.ts";
import { squareToCell, type FinishRule, type HouseRules } from "../game/rules.ts";
import { boardOf, CPU_NAMES, toPlayers, type Setup } from "../game/setup.ts";
import { getTheme, THEMES, type Theme } from "../game/themes.ts";
import type { BoardScene } from "../three/BoardScene.ts";
import { DieFace, Icon, Pawn, PawnButton } from "./icons.tsx";
import { useBoardSlot } from "./useBoardSlot.ts";

export function Lobby({ scene, initial, onStart }: { scene: BoardScene; initial: Setup; onStart: (s: Setup) => void }) {
  const [setup, setSetup] = useState<Setup>(initial);
  const [picker, setPicker] = useState<number | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  useBoardSlot(scene, slot);

  // The board behind the menu is the real one: it spins and reflects every choice live.
  useEffect(() => {
    scene.setAttract(true);
    scene.setView("iso");
    return () => scene.setAttract(false);
  }, [scene]);
  useEffect(() => scene.setBoard(boardOf(setup)), [scene, setup.boardId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => scene.setTheme(getTheme(setup.themeId)), [scene, setup.themeId]);
  const seatKey = setup.seats.map((s) => s.tokenId).join();
  useEffect(() => {
    const players = toPlayers(setup);
    scene.setPlayers(players, players.map(() => 0));
  }, [scene, seatKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (picker === null) return;
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".seat-color")) setPicker(null);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [picker]);

  const seats = setup.seats;
  const update = (i: number, patch: Partial<Setup["seats"][number]>) =>
    setSetup((s) => ({ ...s, seats: s.seats.map((seat, j) => (j === i ? { ...seat, ...patch } : seat)) }));
  const setRule = <K extends keyof HouseRules>(k: K, v: HouseRules[K]) => {
    sfx.toggle();
    setSetup((s) => ({ ...s, rules: { ...s.rules, [k]: v } }));
  };
  const addSeat = (kind: "human" | "cpu") => {
    sfx.pop();
    setSetup((s) => {
      const used = new Set(s.seats.map((x) => x.tokenId));
      const tok = TOKENS.find((t) => !used.has(t.id))!;
      const names = new Set(s.seats.map((x) => x.name));
      const pool = kind === "cpu" ? CPU_NAMES : [2, 3, 4, 5, 6].map((n) => `Player ${n}`);
      const name = pool.find((n) => !names.has(n)) ?? `Player ${s.seats.length + 1}`;
      return { ...s, seats: [...s.seats, { name, tokenId: tok.id, kind }] };
    });
  };
  const level = boardOf(setup);
  const friends = seats.filter((x) => x.kind === "human").length;

  const start = () => {
    sfx.start();
    onStart(setup);
  };

  return (
    <main className="lobby">
      <section className="lobby-menu">
        <header className="logo" aria-label="Snakes and Ladders">
          <span className="logo-a">Snakes</span>
          <span className="logo-amp">&amp;</span>
          <span className="logo-b">Ladders</span>
        </header>
        <p className="tagline">Race to 100. Ladders up, snakes down. 2 to 6 players, friends or bots.</p>

        <div className="box">
          <div className="box-head">
            <h2>
              <Step n={1} /> Players
            </h2>
            <span className="count">{seats.length}/6</span>
          </div>
          <ul className="seats">
            {seats.map((seat, i) => {
              const tok = TOKENS.find((t) => t.id === seat.tokenId) ?? TOKENS[i];
              const taken = new Set(seats.filter((_, j) => j !== i).map((x) => x.tokenId));
              return (
                <li key={i} className="seat" style={{ ["--c" as string]: tok.color }}>
                  <div className="seat-color">
                    <PawnButton
                      color={tok.color}
                      mark={tok.mark}
                      aria-label={`${tok.label} token, change colour`}
                      aria-expanded={picker === i}
                      onClick={() => {
                        sfx.button();
                        setPicker(picker === i ? null : i);
                      }}
                    />
                    {picker === i && (
                      <div className="palette" role="group" aria-label="Choose a token">
                        {TOKENS.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            className="swatch"
                            style={{ background: t.color }}
                            aria-label={t.label}
                            aria-pressed={t.id === seat.tokenId}
                            disabled={taken.has(t.id)}
                            onClick={() => {
                              sfx.pop();
                              update(i, { tokenId: t.id });
                              setPicker(null);
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <input
                    className="seat-name"
                    value={seat.name}
                    maxLength={12}
                    spellCheck={false}
                    aria-label={`Player ${i + 1} name`}
                    onChange={(e) => update(i, { name: e.target.value })}
                  />
                  <div className="kind" role="group" aria-label="Controlled by">
                    <button
                      type="button"
                      aria-pressed={seat.kind === "human"}
                      title="Human"
                      onClick={() => {
                        sfx.toggle();
                        update(i, { kind: "human" });
                      }}
                    >
                      <Icon.person />
                    </button>
                    <button
                      type="button"
                      aria-pressed={seat.kind === "cpu"}
                      title="Bot"
                      onClick={() => {
                        sfx.toggle();
                        update(i, { kind: "cpu" });
                      }}
                    >
                      <Icon.bot />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="seat-x"
                    aria-label={`Remove ${seat.name || `player ${i + 1}`}`}
                    disabled={seats.length <= 2}
                    onClick={() => {
                      sfx.button();
                      setSetup((s) => ({ ...s, seats: s.seats.filter((_, j) => j !== i) }));
                    }}
                  >
                    <Icon.close />
                  </button>
                </li>
              );
            })}
          </ul>
          {seats.length < 6 && (
            <div className="add-row">
              <button type="button" className="add-seat" onClick={() => addSeat("human")}>
                <Icon.personAdd /> Add friend
              </button>
              <button type="button" className="add-seat" onClick={() => addSeat("cpu")}>
                <Icon.botAdd /> Add bot
              </button>
            </div>
          )}
          <p className="note">
            {friends > 1
              ? `${friends} people on one device. Pass it along when your turn ends.`
              : "Playing with friends? Add them and take turns on this device."}
          </p>
        </div>

        <div className="box">
          <div className="box-head">
            <h2>
              <Step n={2} /> Board
            </h2>
            <span className="count">{getTheme(setup.themeId).name}</span>
          </div>
          <div className="boards">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="board-pick"
                aria-pressed={setup.themeId === t.id}
                aria-label={`${t.name}: ${t.blurb}`}
                onClick={() => {
                  sfx.toggle();
                  setSetup((s) => ({ ...s, themeId: t.id }));
                }}
                style={{ ["--frame" as string]: t.frame }}
              >
                <MiniMap board={level} theme={t} />
                <strong>{t.name}</strong>
              </button>
            ))}
          </div>
          <p className="note">{getTheme(setup.themeId).blurb}</p>
        </div>

        <div className="box">
          <div className="box-head">
            <h2>
              <Step n={3} /> Level
            </h2>
            <span className="count">
              <Icon.snake /> {level.snakes.length}
            </span>
          </div>
          <div className="levels" role="radiogroup" aria-label="How many snakes">
            {BOARDS.map((b, i) => (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={setup.boardId === b.id}
                className="level"
                onClick={() => {
                  sfx.toggle();
                  setSetup((s) => ({ ...s, boardId: b.id }));
                }}
              >
                <span className="level-top">
                  <strong>{b.name}</strong>
                  <span className="level-heat" aria-hidden>
                    {[0, 1, 2, 3].map((k) => (
                      <i key={k} className={k <= i ? "on" : ""} />
                    ))}
                  </span>
                </span>
                <span className="level-stats">
                  <span>
                    <Icon.snake /> {b.snakes.length} snakes
                  </span>
                  <span>
                    <Icon.ladder /> {b.ladders.length} ladders
                  </span>
                </span>
              </button>
            ))}
          </div>
          <p className="note">{level.blurb}</p>
        </div>

        <div className="box">
          <div className="box-head">
            <h2>
              <Step n={4} /> House rules
            </h2>
            <span className="box-tag">Optional</span>
          </div>
          <div className="rules">
            <Rule
              on={setup.rules.needSixToStart}
              onClick={() => setRule("needSixToStart", !setup.rules.needSixToStart)}
              title="Roll a 6 to start"
              desc="Pawns wait at Start until they roll a 6, which puts them on square 1."
            />
            <Rule
              on={setup.rules.sixRollsAgain}
              onClick={() => setRule("sixRollsAgain", !setup.rules.sixRollsAgain)}
              title="A 6 earns another roll"
              desc="Roll a 6, move, then roll again."
            />
            <Rule
              on={setup.rules.tripleSixForfeit}
              onClick={() => setRule("tripleSixForfeit", !setup.rules.tripleSixForfeit)}
              title="Three 6s in a row ends your turn"
              desc="Stops one lucky player running away with it."
            />
          </div>
          <div className="finish">
            <div className="rule-text">
              <strong>Reaching 100</strong>
              <span>What happens when your roll goes past the last square.</span>
            </div>
            <div className="seg" role="radiogroup" aria-label="Reaching 100">
              {FINISH.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={setup.rules.finish === k}
                  onClick={() => setRule("finish", k)}
                >
                  {label}
                </button>
              ))}
            </div>
            <FinishDemo rule={setup.rules.finish} />
          </div>
        </div>

        {/* Pinned to the bottom of the menu: Play never scrolls out of reach. */}
        <div className="lobby-sheet">
          <div className="sheet-summary">
            <div className="lineup" aria-hidden>
              {toPlayers(setup).map((p, i) => (
                <Pawn key={i} color={p.color} mark={p.mark as never} size={20} />
              ))}
            </div>
            <span>
              {getTheme(setup.themeId).name} · {level.name} · {seats.length} players
            </span>
          </div>
          <button type="button" className="play-btn" onClick={start}>
            Play <Icon.play />
          </button>
        </div>
      </section>

      <div className="lobby-stage" ref={slot}>
        <span className="hint">Drag to spin the board</span>
      </div>
    </main>
  );
}

const FINISH: [FinishRule, string, string][] = [
  ["bounce", "Bounce back", "Count up to 100, then back down. You land on 98."],
  ["exact", "Exact roll", "Too high, so you stay on 97. Only a 3 wins from here."],
  ["free", "Any roll", "Anything that reaches 100 wins. You win!"],
];

function Step({ n }: { n: number }) {
  return (
    <span className="step" aria-hidden>
      {n}
    </span>
  );
}

/**
 * A worked example for the finish rule: squares 95 to 100, a pawn on 97 rolls a 5,
 * and the arrows show where it ends up.
 */
function FinishDemo({ rule }: { rule: FinishRule }) {
  const x = (sq: number) => 50 + (sq - 95) * 100;
  const land = rule === "bounce" ? 98 : rule === "exact" ? 97 : 100;
  const hop = (a: number, b: number, h: number) => `M ${x(a)} 50 Q ${(x(a) + x(b)) / 2} ${50 - h} ${x(b)} 50`;
  return (
    <figure className={`demo demo-${rule}`}>
      <figcaption>
        <DieFace value={5} size={18} /> Example: you are on 97 and roll a 5.
      </figcaption>
      <svg viewBox="0 0 600 112" aria-hidden>
        <defs>
          <marker id="demo-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 Z" fill="#1B1712" />
          </marker>
        </defs>
        {[95, 96, 97, 98, 99, 100].map((sq) => (
          <g key={sq} className={`demo-cell${sq === land ? " is-land" : ""}${sq === 100 ? " is-goal" : ""}`}>
            <rect x={x(sq) - 45} y={56} width={90} height={50} rx={9} />
            <text x={x(sq)} y={90} textAnchor="middle">
              {sq}
            </text>
          </g>
        ))}
        {rule === "bounce" && (
          <>
            <path className="demo-path" d={hop(97, 100, 44)} />
            <path className="demo-path" d={hop(100, 98, 30)} markerEnd="url(#demo-arrow)" />
          </>
        )}
        {rule === "free" && <path className="demo-path" d={hop(97, 100, 44)} markerEnd="url(#demo-arrow)" />}
        {rule === "exact" && (
          <>
            <path className="demo-path is-blocked" d={hop(97, 100, 44)} />
            <g className="demo-x" transform={`translate(${x(98.5)} 28)`}>
              <circle r="13" />
              <path d="M-5 -5 L5 5 M5 -5 L-5 5" />
            </g>
          </>
        )}
        <g className="demo-pawn" transform={`translate(${x(land) + 40} 60)`}>
          <circle r="10" />
        </g>
      </svg>
      <p>{FINISH.find(([k]) => k === rule)![2]}</p>
    </figure>
  );
}

function Rule({ on, title, desc, onClick }: { on: boolean; title: string; desc: string; onClick: () => void }) {
  return (
    <button type="button" className="rule" role="switch" aria-checked={on} onClick={onClick}>
      <span className="rule-text">
        <strong>{title}</strong>
        <span>{desc}</span>
      </span>
      <span className="switch" aria-hidden>
        <i />
      </span>
    </button>
  );
}

/** A tiny top-down drawing of the actual layout, so the choice means something. */
function MiniMap({ board, theme }: { board: BoardLayout; theme: Theme }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const S = 88 * 2;
    c.width = c.height = S;
    const g = c.getContext("2d")!;
    const cell = S / 10;
    const at = (sq: number) => {
      const { row, col } = squareToCell(sq);
      return [col * cell + cell / 2, (9 - row) * cell + cell / 2];
    };
    for (let sq = 1; sq <= 100; sq++) {
      const { row, col } = squareToCell(sq);
      g.fillStyle = sq === 100 ? theme.gold : (row + col) % 2 === 0 ? theme.light : theme.bands[Math.floor(row / 2)];
      g.fillRect(col * cell, (9 - row) * cell, cell, cell);
    }
    g.lineCap = "round";
    for (const [f, t] of board.ladders) {
      const [x1, y1] = at(f);
      const [x2, y2] = at(t);
      g.strokeStyle = theme.rail;
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
    board.snakes.forEach(([f, t], i) => {
      const [x1, y1] = at(f);
      const [x2, y2] = at(t);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const nx = -dy / len;
      const ny = dx / len;
      g.strokeStyle = theme.snakes[i % theme.snakes.length].base;
      g.lineWidth = 5;
      g.beginPath();
      for (let k = 0; k <= 24; k++) {
        const u = k / 24;
        const w = Math.sin(u * Math.PI * 3) * 6 * Math.sin(Math.PI * u);
        const x = x1 + dx * u + nx * w;
        const y = y1 + dy * u + ny * w;
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = theme.snakes[i % theme.snakes.length].base;
      g.beginPath();
      g.arc(x1, y1, 6, 0, Math.PI * 2);
      g.fill();
    });
  }, [board, theme]);
  return <canvas ref={ref} className="minimap" aria-hidden />;
}
