import { useCallback, useEffect, useRef, useState } from "react";
import { isMuted, onMuteChange, setMuted, sfx } from "../audio/sfx.ts";
import { count, hush, isVoiceOn, onVoiceChange, say as speak, setVoiceOn, voiceSupported } from "../audio/voice.ts";
import type { Mark } from "../game/players.ts";
import { applyResult, newGame, resolveRoll, rollDie, standings, type GameState, type MoveResult } from "../game/rules.ts";
import { boardOf, toPlayers, type Setup } from "../game/setup.ts";
import { getTheme } from "../game/themes.ts";
import { awards, type Feats } from "../game/awards.ts";
import type { BoardScene, ViewMode } from "../three/BoardScene.ts";
import { DieFace, Icon, Pawn } from "./icons.tsx";
import { useBoardSlot } from "./useBoardSlot.ts";

const VIEW_KEY = "gb-snl:view";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Right verb form when a player is literally called "You". */
const says = (name: string, you: string, other: string) => (name.trim().toLowerCase() === "you" ? you : other);

type Tone = "info" | "good" | "bad" | "warn";
interface Status {
  who: number;
  text: string;
  tone: Tone;
}
type Tag = "ladder" | "snake" | "blocked" | "win" | "six" | null;
interface LogEntry {
  id: number;
  player: number;
  roll: number;
  from: number;
  to: number;
  tag: Tag;
}

export function Game({ scene, setup, onExit }: { scene: BoardScene; setup: Setup; onExit: () => void }) {
  const slot = useRef<HTMLDivElement>(null);
  useBoardSlot(scene, slot);
  const fresh = () => newGame(toPlayers(setup), boardOf(setup), setup.rules);

  const [state, setState] = useState<GameState>(fresh);
  const stateRef = useRef(state);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const gameId = useRef(0);
  const cpuTimer = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState<Status>({ who: 0, text: "", tone: "info" });
  const [lastRoll, setLastRoll] = useState<number | null>(null);
  const [view, setViewState] = useState<ViewMode>(() => (localStorage.getItem(VIEW_KEY) === "top" ? "top" : "iso"));
  const [muted, setMutedState] = useState(isMuted());
  const [voiceOn, setVoiceState] = useState(isVoiceOn());
  const [log, setLog] = useState<LogEntry[]>([]);
  const [showWin, setShowWin] = useState(false);
  const [confirm, setConfirm] = useState<null | "restart" | "exit">(null);
  const [handoff, setHandoff] = useState<number | null>(null);
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const handoffTimer = useRef<number | undefined>(undefined);
  const logId = useRef(0);
  /** Biggest single climb and fall per player, for the end-of-game awards. */
  const feats = useRef(state.players.map(() => ({ climb: 0, fall: 0 })));
  const theme = getTheme(setup.themeId);
  const humans = state.players.filter((p) => p.kind === "human").length;

  useEffect(() => onMuteChange(setMutedState), []);
  useEffect(() => onVoiceChange(setVoiceState), []);

  const commit = (s: GameState) => {
    stateRef.current = s;
    setState(s);
  };
  const setBusyBoth = (b: boolean) => {
    busyRef.current = b;
    setBusy(b);
  };
  const say = (who: number, text: string, tone: Tone = "info") => setStatus({ who, text, tone });
  const pushLog = (e: Omit<LogEntry, "id">) => setLog((l) => [{ ...e, id: ++logId.current }, ...l].slice(0, 40));

  // ---------------------------------------------------------------- turn prompt
  const takeTurnRef = useRef<() => void>(() => {});
  const prompt = useCallback(
    (s: GameState) => {
      const p = s.players[s.turn];
      scene.setActive(s.turn);
      window.clearTimeout(cpuTimer.current);
      if (p.kind === "cpu") {
        say(s.turn, says(p.name, "You're up", `${p.name} is up`));
        cpuTimer.current = window.setTimeout(() => takeTurnRef.current(), 450);
      } else {
        say(s.turn, says(p.name, "Your roll! Hold to shake", `${p.name}, your roll!`));
        // Pass and play: make the hand-over unmissable when friends share the device.
        if (s.players.filter((x) => x.kind === "human").length > 1) {
          setHandoff(s.turn);
          window.clearTimeout(handoffTimer.current);
          handoffTimer.current = window.setTimeout(() => setHandoff(null), 1500);
        }
        if (s.players.filter((x) => x.kind === "human").length > 1 || s.stats.some((st) => st.rolls > 0)) sfx.turn();
      }
    },
    [scene],
  );

  // ---------------------------------------------------------------- one turn
  const takeTurn = useCallback(async (held = false) => {
    const s = stateRef.current;
    if (busyRef.current || s.winner !== null) return;
    const id = gameId.current;
    const alive = () => gameId.current === id;
    setBusyBoth(true);
    setHandoff(null);

    const who = s.turn;
    const p = s.players[who];
    const value = rollDie();
    say(who, says(p.name, "Rolling…", `${p.name} rolls…`));
    if (!held) {
      // Nobody held the button (a bot, or Enter): give the die a quick shake anyway.
      scene.holdDie();
      const shakes = p.kind === "cpu" ? 5 : 3;
      for (let i = 0; i < shakes; i++) window.setTimeout(() => alive() && sfx.rattle(), i * 100);
      await sleep(shakes * 100);
      if (!alive()) return;
    }
    await scene.throwDie(value, (k) => sfx.bounce(k));
    if (!alive()) return;
    setLastRoll(value);

    const r: MoveResult = resolveRoll(s, value);
    if (value === 6 && r.outcome !== "forfeit") sfx.six();
    await sleep(180);
    if (!alive()) return;

    if (r.outcome !== "moved") {
      const text =
        r.outcome === "need-six" ? `${value}. Need a 6 to start` : r.outcome === "overshoot" ? `${value}. Need exactly ${100 - r.from}` : "Three 6s. Turn lost";
      say(who, text, "warn");
      scene.callout(String(value), r.from, "info", r.outcome === "need-six" ? "Need a 6" : r.outcome === "overshoot" ? "Too far" : "Three 6s");
      pushLog({ player: who, roll: value, from: r.from, to: r.from, tag: "blocked" });
      sfx.blocked();
      await scene.nudge(who);
      await sleep(500);
    } else {
      say(who, `${value}!`);
      await scene.playMove(r, {
        onStep: (i) => count(i + 1),
        onHop: (i) => sfx.hop(i),
        onLand: () => sfx.land(),
        onJump: (kind) => {
          if (kind === "ladder") {
            sfx.ladder();
            speak("Ladder!", { pitch: 1.2 });
            say(who, `Ladder! ${r.landed} → ${r.final}`, "good");
          } else {
            say(who, `Snake! ${r.landed} → ${r.final}`, "bad");
          }
        },
        onRung: (k) => sfx.rung(k),
        onBite: () => {
          speak("Oh no, snake!", { rate: 1.1, pitch: 0.95 });
          sfx.bite();
          sfx.snake();
          scene.shake(1);
          scene.callout(`−${r.landed - r.final}`, r.landed, "bad", "Snake!");
        },
        onJumpEnd: (kind) => {
          if (kind !== "ladder") return;
          sfx.ladderTop();
          scene.callout(`+${r.final - r.landed}`, r.final, "good", "Ladder!");
        },
      });
      if (!alive()) return;
      if (r.jump) {
        const f = feats.current[who];
        if (r.jump.kind === "ladder") f.climb = Math.max(f.climb, r.final - r.landed);
        else f.fall = Math.max(f.fall, r.landed - r.final);
      }
      pushLog({ player: who, roll: value, from: r.from, to: r.final, tag: r.won ? "win" : r.jump ? r.jump.kind : value === 6 ? "six" : null });
      if (r.jump) await sleep(350);
    }
    if (!alive()) return;

    const next = applyResult(s, r);
    commit(next);

    if (r.won) {
      const humans = next.players.filter((x) => x.kind === "human").length;
      say(who, says(p.name, "You win!", `${p.name} wins!`), "good");
      scene.callout("Winner!", 100, "gold");
      speak(says(p.name, "You win!", `${p.name} wins!`), { interrupt: true, rate: 1.05, pitch: 1.15 });
      if (p.kind === "human" || humans === 0) sfx.win();
      else sfx.lose();
      await scene.celebrate(who);
      if (!alive()) return;
      setShowWin(true);
      setBusyBoth(false);
      return;
    }
    if (r.enteredDanger) {
      sfx.danger();
      say(who, says(p.name, "You're in the 90s!", `${p.name} is in the 90s!`), "warn");
      await sleep(900);
      if (!alive()) return;
    }
    if (r.extraTurn && r.outcome === "moved") {
      say(who, "Six! Roll again", "good");
      scene.callout("6!", r.final, "gold", "Roll again");
      await sleep(650);
      if (!alive()) return;
    }
    setBusyBoth(false);
    prompt(next);
  }, [prompt, scene]);
  takeTurnRef.current = takeTurn;

  // ---------------------------------------------------------------- lifecycle
  useEffect(() => {
    const s = stateRef.current;
    setBusyBoth(false);
    scene.setAttract(false);
    scene.setTheme(getTheme(setup.themeId));
    scene.setView(view);
    scene.resetView(true); // swing the table round so Start faces the players
    scene.setBoard(s.board);
    scene.setPlayers(s.players, s.positions);
    prompt(s);
    return () => {
      gameId.current++;
      window.clearTimeout(cpuTimer.current);
      window.clearTimeout(handoffTimer.current);
      if (holdTimer.current !== null) window.clearInterval(holdTimer.current);
      hush();
      scene.setActive(-1);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------- controls
  const humanTurn = state.players[state.turn].kind === "human" && state.winner === null;
  const canRoll = humanTurn && !busy && confirm === null;
  const canRollRef = useRef(canRoll);
  canRollRef.current = canRoll;
  const roll = useCallback(() => {
    if (canRoll) takeTurn();
  }, [canRoll, takeTurn]);
  /** Press and hold Roll (or Space) to shake the die in the tray; let go to throw. */
  const startHold = useCallback(() => {
    if (!canRollRef.current || holdTimer.current !== null) return;
    scene.holdDie();
    sfx.rattle();
    holdTimer.current = window.setInterval(() => sfx.rattle(), 115);
    setHolding(true);
  }, [scene]);
  const release = useCallback(() => {
    if (holdTimer.current === null) return;
    window.clearInterval(holdTimer.current);
    holdTimer.current = null;
    setHolding(false);
    takeTurn(true);
  }, [takeTurn]);

  const toggleView = useCallback(() => {
    const next: ViewMode = view === "iso" ? "top" : "iso";
    sfx.whoosh();
    setViewState(next);
    scene.setView(next);
    localStorage.setItem(VIEW_KEY, next);
  }, [view, scene]);

  const rotate = useCallback(
    (d: 1 | -1) => {
      sfx.whoosh();
      scene.rotateBy(d);
    },
    [scene],
  );

  const restart = useCallback(() => {
    gameId.current++;
    window.clearTimeout(cpuTimer.current);
    sfx.start();
    const s = fresh();
    commit(s);
    setBusyBoth(false);
    setShowWin(false);
    setLog([]);
    setLastRoll(null);
    setConfirm(null);
    hush();
    feats.current = s.players.map(() => ({ climb: 0, fall: 0 }));
    scene.setPlayers(s.players, s.positions);
    prompt(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt, scene]);

  const inProgress = state.winner === null && state.stats.some((x) => x.rolls > 0);
  const askRestart = () => {
    sfx.confirm();
    if (inProgress) setConfirm("restart");
    else restart();
  };
  const askExit = () => {
    sfx.button();
    if (inProgress) setConfirm("exit");
    else onExit();
  };

  const toggleMute = useCallback(() => {
    setMuted(!isMuted());
    sfx.toggle();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (e.metaKey || e.ctrlKey || e.altKey || target?.closest("input")) return;
      const k = e.key;
      if (confirm) {
        if (k === "Escape") setConfirm(null);
        return;
      }
      if (k === " ") {
        e.preventDefault();
        if (!e.repeat) startHold();
      } else if (k === "Enter" && !target?.closest("button")) {
        e.preventDefault();
        roll();
      } else if (k === "ArrowLeft") rotate(-1);
      else if (k === "ArrowRight") rotate(1);
      else if (k.toLowerCase() === "v") toggleView();
      else if (k.toLowerCase() === "m") toggleMute();
      else if (k === "0") scene.resetView();
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === " ") release();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  }, [roll, rotate, toggleView, toggleMute, scene, confirm, startHold, release]);

  const cur = state.players[state.turn];
  const sp = state.players[status.who] ?? cur;
  const turnNo = state.stats.reduce((a, s) => a + s.rolls, 0) + 1;

  return (
    <div className="game">
      <header className="bar">
        <button type="button" className="bar-logo" onClick={askExit} title="Back to menu">
          <span className="mini-logo" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          Snakes &amp; Ladders
        </button>
        <div className="bar-mid">
          <span className="stat">
            <small>Turn</small>
            <b>{String(turnNo).padStart(2, "0")}</b>
          </span>
          <span className="stat">
            <small>Board</small>
            <b>{theme.name}</b>
          </span>
          <span className="stat">
            <small>Level</small>
            <b>{state.board.name}</b>
          </span>
          <span className="stat">
            <small>Last roll</small>
            {lastRoll ? <DieFace value={lastRoll} size={20} /> : <b>–</b>}
          </span>
        </div>
        <div className="bar-right">
          <div className="bar-group" role="group" aria-label="Sound">
          {voiceSupported() && (
            <button
              type="button"
              className="bar-btn voice-btn"
              onClick={() => {
                sfx.toggle();
                setVoiceOn(!voiceOn);
              }}
              aria-pressed={voiceOn}
              title={voiceOn ? "Voice counting is on. Click to turn it off" : "Voice counting is off. Click to turn it on"}
              aria-label="Voice counting"
            >
              {voiceOn ? <Icon.voice /> : <Icon.voiceOff />}
            </button>
          )}
          <button
            type="button"
            className="bar-btn mute-btn"
            onClick={toggleMute}
            aria-pressed={muted}
            aria-label="Mute"
            title={muted ? "Sound is off (M)" : "Sound is on (M)"}
          >
            {muted ? <Icon.muted /> : <Icon.sound />}
          </button>
          </div>
          <button type="button" className="bar-btn bar-leave" onClick={askExit} title="Back to the menu">
            <Icon.exit />
            Leave
          </button>
        </div>
      </header>

      <aside className="side side-left">
        <section className="box race">
          <div className="box-head">
            <h2>Race</h2>
            <span className="count">to 100</span>
          </div>
          <ol>
            {state.players.map((p, i) => {
              const pos = state.positions[i];
              const st = state.stats[i];
              const active = i === state.turn && state.winner === null;
              return (
                <li key={i} className={`racer${active ? " is-active" : ""}`} style={{ ["--c" as string]: p.color }}>
                  <span className="chip">
                    <Pawn color={p.color} mark={p.mark as Mark} size={26} />
                  </span>
                  <div className="racer-main">
                    <div className="racer-top">
                      <span className="racer-name">
                        {p.name}
                        {p.kind === "cpu" && <em>bot</em>}
                      </span>
                      <span className="racer-sq">{pos === 0 ? "—" : pos}</span>
                    </div>
                    <div className="track" aria-label={`Square ${pos} of 100`}>
                      {Array.from({ length: 10 }, (_, k) => (
                        <i key={k} className={pos >= (k + 1) * 10 ? "full" : pos > k * 10 ? "part" : ""} />
                      ))}
                    </div>
                    <div className="racer-stats">
                      <span>
                        <Icon.ladder /> {st.ladders}
                      </span>
                      <span>
                        <Icon.snake /> {st.snakes}
                      </span>
                      <span>{st.rolls} rolls</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <section className="box howto">
          <div className="box-head">
            <h2>How to play</h2>
          </div>
          <ul>
            <li>
              <b>Hold Roll</b> to shake, let go to throw
            </li>
            <li>
              Your pawn <b>hops</b> that many squares
            </li>
            <li>
              <b>Ladder foot</b> climbs you up
            </li>
            <li>
              <b>Snake head</b> slides you down
            </li>
            <li>
              <b>Drag</b> the board to spin it
            </li>
          </ul>
        </section>
      </aside>

      <main className="center">
        <div className="slot" ref={slot} />
      </main>

      <aside className="side side-right">
        <section className="box moves">
          <div className="box-head">
            <h2>Moves</h2>
            <span className="count">{log.length}</span>
          </div>
          {log.length === 0 ? (
            <p className="empty">No rolls yet. First to 100 wins.</p>
          ) : (
            <ol>
              {log.map((e, idx) => {
                const p = state.players[e.player];
                return (
                  <li key={e.id} className={`move${idx === 0 ? " is-new" : ""}`}>
                    <span className="move-no">{String(log.length - idx).padStart(2, "0")}</span>
                    <span className="move-pip" style={{ background: p.color }} />
                    <DieFace value={e.roll} size={20} />
                    <span className="move-path">
                      {e.tag === "blocked" ? "stays" : `${e.from || "start"} → ${e.to}`}
                    </span>
                    {e.tag && e.tag !== "blocked" && <span className={`tag tag-${e.tag}`}>{e.tag === "six" ? "6!" : e.tag}</span>}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </aside>

      <footer className="dockbar">
        <div className={`status tone-${status.tone}`} aria-live="polite" style={{ ["--c" as string]: sp.color }}>
          <span className="status-pip" />
          {status.text}
        </div>
        <nav className="dock" aria-label="Game controls">
          <button type="button" className="key" onClick={toggleView} title={view === "iso" ? "Look straight down (V)" : "Back to the 3D view (V)"}>
            {view === "iso" ? <Icon.top /> : <Icon.cube />}
            <span>{view === "iso" ? "Top view" : "3D view"}</span>
          </button>
          <button type="button" className="key" onClick={() => rotate(-1)} title="Rotate the board left (←)">
            <Icon.rotL />
            <span>
              <i className="wide-only">Turn </i>left
            </span>
          </button>
          <button
            type="button"
            className={`key key-roll${holding ? " is-holding" : ""}`}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              startHold();
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onClick={(e) => {
              if (e.detail === 0) roll(); // keyboard activation
            }}
            disabled={!canRoll && !holding}
            style={{ ["--c" as string]: cur.color }}
            aria-label={canRoll ? `Roll for ${cur.name}` : "Waiting"}
          >
            <DieFace value={lastRoll ?? 6} size={30} />
            <span className="roll-text">
              {holding ? "Shake!" : canRoll ? "Roll" : cur.kind === "cpu" && !state.winner ? `${cur.name}…` : "Wait"}
              <small>{holding ? "let go to throw" : canRoll ? (humans > 1 ? says(cur.name, "your turn", `${cur.name}'s turn`) : "hold to shake") : busy ? "moving" : cur.kind === "cpu" ? "bot turn" : "paused"}</small>
            </span>
          </button>
          <button type="button" className="key" onClick={() => rotate(1)} title="Rotate the board right (→)">
            <Icon.rotR />
            <span>
              <i className="wide-only">Turn </i>right
            </span>
          </button>
          <button type="button" className="key" onClick={askRestart} title="Start this game over">
            <Icon.restart />
            <span>Restart</span>
          </button>
        </nav>
      </footer>

      {handoff !== null && state.winner === null && (
        <div className="handoff" aria-live="assertive" style={{ ["--c" as string]: state.players[handoff].color }}>
          <span className="chip chip-lg">
            <Pawn color={state.players[handoff].color} mark={state.players[handoff].mark as Mark} size={38} />
          </span>
          <div>
            <strong>{says(state.players[handoff].name, "Your turn", `${state.players[handoff].name}'s turn`)}</strong>
            <span>{says(state.players[handoff].name, "Grab the device", `Pass the device to ${state.players[handoff].name}`)}</span>
          </div>
        </div>
      )}

      {confirm && (
        <div className="win-scrim" onPointerDown={(e) => e.target === e.currentTarget && setConfirm(null)}>
          <div className="box confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-h">
            <h2 id="confirm-h">{confirm === "restart" ? "Restart the game?" : "Leave this game?"}</h2>
            <p>
              {confirm === "restart"
                ? "Everyone goes back to Start. This game's moves are lost."
                : "You'll go back to the menu. This game's progress is lost."}
            </p>
            <div className="win-actions">
              <button type="button" className="ghost-btn" onClick={() => setConfirm(null)} autoFocus>
                Keep playing
              </button>
              <button
                type="button"
                className="play-btn danger"
                onClick={() => {
                  if (confirm === "restart") restart();
                  else onExit();
                }}
              >
                {confirm === "restart" ? "Restart" : "Leave"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showWin && state.winner !== null && <WinCard state={state} feats={feats.current} onRematch={restart} onMenu={onExit} />}
    </div>
  );
}

function WinCard({ state, feats, onRematch, onMenu }: { state: GameState; feats: Feats[]; onRematch: () => void; onMenu: () => void }) {
  const w = state.players[state.winner!];
  const order = standings(state);
  const rolls = state.stats.reduce((a, s) => a + s.rolls, 0);
  const won = awards(state, feats);
  return (
    <div className="win-scrim">
      <div className="box win" role="dialog" aria-modal="true" aria-labelledby="win-h" style={{ ["--c" as string]: w.color }}>
        <Pawn color={w.color} mark={w.mark as Mark} size={64} />
        <h2 id="win-h">{says(w.name, "You win!", `${w.name} wins!`)}</h2>
        <p>
          {rolls} rolls · {state.stats[state.winner!].ladders} ladders · {state.stats[state.winner!].snakes} snakes
        </p>
        <ol className="podium">
          {order.map((i, rank) => {
            const p = state.players[i];
            return (
              <li key={i}>
                <span className="rank">{rank + 1}</span>
                <Pawn color={p.color} mark={p.mark as Mark} size={22} />
                <span className="pname">{p.name}</span>
                <span className="psq">{state.positions[i]}</span>
              </li>
            );
          })}
        </ol>
        {won.length > 0 && (
          <ul className="awards">
            {won.map((a) => {
              const p = state.players[a.who];
              return (
                <li key={a.title} style={{ ["--c" as string]: p.color }}>
                  <Pawn color={p.color} mark={p.mark as Mark} size={20} />
                  <div>
                    <strong>{a.title}</strong>
                    <span>
                      {p.name} · {a.detail}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="win-actions">
          <button type="button" className="play-btn" onClick={onRematch} autoFocus>
            Rematch
          </button>
          <button type="button" className="ghost-btn" onClick={onMenu}>
            Menu
          </button>
        </div>
      </div>
    </div>
  );
}
