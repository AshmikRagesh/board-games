import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { isMuted, onMuteChange, setMuted, sfx } from "../audio/sfx.ts";
import { count, hush, isVoiceOn, onVoiceChange, say as speak, setVoiceOn, voiceSupported } from "../audio/voice.ts";
import type { Mark } from "../game/players.ts";
import { applyResult, newGame, resolveRoll, rollDie, standings, type GameState, type MoveResult } from "../game/rules.ts";
import { clearGame, saveGame, type SavedGame } from "../game/save.ts";
import { boardOf, toPlayers, type Setup } from "../game/setup.ts";
import { getTheme } from "../game/themes.ts";
import { awards, type Feats } from "../game/awards.ts";
import type { BoardScene, ViewMode } from "../three/BoardScene.ts";
import { DieFace, Icon, Pawn } from "./icons.tsx";
import { useBoardSlot } from "./useBoardSlot.ts";

const VIEW_KEY = "gb-snl:view";
const PANELS_KEY = "gb-snl:panels";
/** Below this width the side panels can't sit beside the board, so they fold into a row of chips. */
// Phones, and a phone on its side; styles.css lays these out with the same query.
const NARROW = "(max-width: 820px), (max-height: 520px) and (orientation: landscape)";
/** A phone, held either way: the board plays close up (BoardScene's PHONE_MAX). */
const PHONE = "(max-width: 599.98px), (max-height: 599.98px)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type PanelId = "race" | "howto" | "moves";
type Minimised = Record<PanelId, boolean>;
const loadMinimised = (): Minimised => {
  try {
    const v = JSON.parse(localStorage.getItem(PANELS_KEY) ?? "{}");
    return { race: !!v.race, howto: !!v.howto, moves: !!v.moves };
  } catch {
    return { race: false, howto: false, moves: false };
  }
};

function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

/** Ink or white, whichever reads better on a player's colour (WCAG contrast). */
function onColor(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const INK = 0.0089;
  return (lum + 0.05) / (INK + 0.05) >= 1.05 / (lum + 0.05) ? "#1B1712" : "#FFFFFF";
}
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

export type SavedRun = SavedGame<LogEntry>;

export function Game({ scene, setup, resume, onExit }: { scene: BoardScene; setup: Setup; resume?: SavedRun | null; onExit: () => void }) {
  const slot = useRef<HTMLDivElement>(null);
  useBoardSlot(scene, slot);
  const fresh = () => newGame(toPlayers(setup), boardOf(setup), setup.rules);

  const [state, setState] = useState<GameState>(() => resume?.state ?? fresh());
  const stateRef = useRef(state);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const gameId = useRef(0);
  const cpuTimer = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState<Status>({ who: 0, text: "", tone: "info" });
  const [lastRoll, setLastRoll] = useState<number | null>(resume?.lastRoll ?? null);
  const [view, setViewState] = useState<ViewMode>(() => (localStorage.getItem(VIEW_KEY) === "top" ? "top" : "iso"));
  const [muted, setMutedState] = useState(isMuted());
  const [voiceOn, setVoiceState] = useState(isVoiceOn());
  const [log, setLog] = useState<LogEntry[]>(resume?.log ?? []);
  const [showWin, setShowWin] = useState(false);
  const [confirm, setConfirm] = useState<null | "restart" | "exit">(null);
  const [holding, setHolding] = useState(false);
  /** The board is laying itself out (tiles, ladders, snakes, pawns); turns wait until it's done. */
  const [setting, setSetting] = useState(true);
  const holdTimer = useRef<number | null>(null);
  const logId = useRef(Math.max(0, ...(resume?.log ?? []).map((e) => e.id)));
  /** Biggest single climb and fall per player, for the end-of-game awards. */
  const feats = useRef(resume?.feats ?? state.players.map(() => ({ climb: 0, fall: 0 })));

  // Keep the game on this device after every turn, so a reload picks it up where it was. A game
  // that hasn't started, or has been won, has nothing worth keeping.
  useEffect(() => {
    if (state.winner === null && state.stats.some((x) => x.rolls > 0)) {
      saveGame({ setup, state, log, feats: feats.current, lastRoll });
    } else clearGame();
  }, [state, log, lastRoll, setup]);
  const theme = getTheme(setup.themeId);
  const humans = state.players.filter((p) => p.kind === "human").length;

  // Side panels. Beside the board each one can be minimised to a small floating summary (and
  // stays that way next time). On narrow screens they all start as chips in a row above the
  // board, and tapping one opens it over the board until it's minimised again.
  const narrow = useMedia(NARROW);
  const phone = useMedia(PHONE);
  const [minimised, setMinimised] = useState<Minimised>(loadMinimised);
  const [peek, setPeek] = useState<PanelId | null>(null);
  const isMini = (id: PanelId) => (narrow ? peek !== id : minimised[id]);
  const togglePanel = (id: PanelId) => {
    if (narrow) {
      setPeek((p) => (p === id ? null : id));
      return;
    }
    setMinimised((m) => {
      const next = { ...m, [id]: !m[id] };
      localStorage.setItem(PANELS_KEY, JSON.stringify(next));
      return next;
    });
  };
  useEffect(() => {
    if (!narrow) setPeek(null);
  }, [narrow]);
  const leftFloats = !narrow && minimised.race && minimised.howto;
  const rightFloats = !narrow && minimised.moves;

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
        // Pass and play: the status line itself says whose hands the device goes to.
        const shared = s.players.filter((x) => x.kind === "human").length > 1;
        say(
          s.turn,
          shared
            ? says(p.name, "Your turn! Hold to shake", `${p.name}'s turn, pass the device`)
            : says(p.name, "Your turn! Hold to shake", `${p.name}, your turn!`),
        );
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
      scene.callout(r.outcome === "need-six" ? "Need a 6" : r.outcome === "overshoot" ? "Too far!" : "Three 6s!", r.from, "info", {
        detail: r.outcome === "forfeit" ? "Turn over" : `Rolled ${value}`,
      });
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
          const fall = r.landed - r.final;
          scene.callout(fall >= 40 ? "Ouch!" : fall >= 20 ? "Big bite!" : "Snake!", r.landed, "bad", { detail: `−${fall}` });
        },
        onJumpEnd: (kind) => {
          if (kind !== "ladder") return;
          sfx.ladderTop();
          const climb = r.final - r.landed;
          scene.callout(climb >= 40 ? "Mega climb!" : climb >= 20 ? "Big climb!" : "Ladder!", r.final, "good", {
            detail: `+${climb}`,
            big: climb >= 40,
          });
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
      scene.callout("Winner!", 100, "gold", { detail: p.name, big: true });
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
      const double = next.sixStreak === 2;
      say(who, double ? "Double six! Roll again" : "Six! Roll again", "good");
      scene.callout(double ? "Double six!" : "Six!", r.final, "gold", {
        detail: double && next.rules.tripleSixForfeit ? "One more 6 ends your turn" : "Roll again",
        big: double,
      });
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
    say(s.turn, resume ? "Welcome back! Picking up where you left off…" : "Setting up the board…");
    // The snakes flick every 10 s; the hiss only joins every third round, and never over a move.
    let flicks = 0;
    scene.onFlick = () => {
      if (++flicks % 3 === 0 && !busyRef.current) sfx.tongue();
    };
    const id = gameId.current;
    scene
      .intro({
        onRow: (row) => sfx.tileRow(row),
        onFlag: () => sfx.flagUp(),
        onLadder: () => sfx.place(),
        onSnake: () => sfx.slither(),
        onPawn: () => sfx.hop(0),
        onDie: (k) => sfx.bounce(k),
      })
      .then(() => {
        if (gameId.current !== id) return;
        setSetting(false);
        prompt(stateRef.current);
      });
    return () => {
      gameId.current++;
      scene.onFlick = undefined;
      scene.skipIntro();
      window.clearTimeout(cpuTimer.current);
      if (holdTimer.current !== null) window.clearInterval(holdTimer.current);
      hush();
      scene.setActive(-1);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------- controls
  const humanTurn = state.players[state.turn].kind === "human" && state.winner === null;
  const canRoll = humanTurn && !busy && !setting && confirm === null;
  const canRollRef = useRef(canRoll);
  canRollRef.current = canRoll;
  const roll = useCallback(() => {
    if (setting) scene.skipIntro();
    else if (canRoll) takeTurn();
  }, [canRoll, takeTurn, setting, scene]);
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
    scene.skipIntro();
    setSetting(false);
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
        if (setting) scene.skipIntro();
        else if (!e.repeat) startHold();
      } else if (k === "Enter" && !target?.closest("button")) {
        e.preventDefault();
        roll();
      } else if (k === "ArrowLeft") rotate(-1);
      else if (k === "ArrowRight") rotate(1);
      else if (k.toLowerCase() === "v") toggleView();
      else if (k.toLowerCase() === "m") toggleMute();
      else if (k === "0") scene.resetView();
      else if (k === "Escape") setPeek(null);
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
  }, [roll, rotate, toggleView, toggleMute, scene, confirm, startHold, release, setting]);

  const cur = state.players[state.turn];
  const sp = state.players[status.who] ?? cur;
  const turnNo = state.stats.reduce((a, s) => a + s.rolls, 0) + 1;
  const latest = log[0];

  /**
   * One side panel. Open, it's a full card with a minimise button. Minimised, it's a small
   * floating card with just the main details; clicking it opens the panel again.
   */
  const panel = (id: PanelId, title: string, summary: ReactNode, body: ReactNode, extra?: ReactNode) => {
    const mini = isMini(id);
    const full = (
      <section id={`panel-${id}`} className={`box panel panel-${id}${narrow ? " panel-pop" : ""}`} aria-label={title}>
        <div className="box-head">
          <h2>{title}</h2>
          <div className="box-tools">
            {extra}
            <button
              type="button"
              className="panel-min"
              onClick={() => togglePanel(id)}
              aria-expanded
              aria-controls={`panel-${id}`}
              aria-label={`Minimise ${title}`}
              title="Minimise"
            >
              <Icon.minimize />
            </button>
          </div>
        </div>
        {body}
      </section>
    );
    if (!mini && !narrow) return full;
    return (
      <div className={`panel-slot slot-${id}`}>
        <button
          type="button"
          className={`panel-mini mini-${id}${mini ? "" : " is-open"}`}
          onClick={() => togglePanel(id)}
          aria-expanded={!mini}
          title={mini ? `Show ${title.toLowerCase()}` : `Hide ${title.toLowerCase()}`}
        >
          <span className="sr-only">{title}. </span>
          {summary}
          <span className="mini-open" aria-hidden>
            <Icon.expand />
          </span>
        </button>
        {!mini && full}
      </div>
    );
  };

  const raceSummary = (
    <span className="mini-racers">
      {state.players.map((p, i) => (
        <span
          key={i}
          className={`mini-racer${i === state.turn && state.winner === null ? " is-active" : ""}`}
          style={{ ["--c" as string]: p.color }}
        >
          <span className="chip">
            <Pawn color={p.color} mark={p.mark as Mark} size={19} />
          </span>
          <span className="mini-name">{p.name}</span>
          <b>{state.positions[i] === 0 ? "—" : state.positions[i]}</b>
        </span>
      ))}
    </span>
  );
  const raceBody = (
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
              <div className="track" aria-label={pos === 0 ? "Not on the board yet" : `Square ${pos} of 100`}>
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
  );

  const howtoSummary = (
    <>
      <Icon.help />
      <span className="mini-label">How to play</span>
    </>
  );
  const howtoBody = (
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
      {phone ? (
        <>
          <li>
            <b>Drag</b> to look around, <b>pinch</b> to zoom
          </li>
          <li>
            <b>Twist</b> two fingers to turn the board
          </li>
        </>
      ) : (
        <li>
          <b>Drag</b> the board to spin it
        </li>
      )}
    </ul>
  );

  const moveRow = (e: LogEntry) => {
    const p = state.players[e.player];
    return (
      <>
        <span className="move-pip" style={{ background: p.color }} />
        <DieFace value={e.roll} size={20} />
        <span className="move-path">{e.tag === "blocked" ? "stays" : `${e.from || "start"} → ${e.to}`}</span>
        {e.tag && e.tag !== "blocked" && <span className={`tag tag-${e.tag}`}>{e.tag === "six" ? "6!" : e.tag}</span>}
      </>
    );
  };
  const movesSummary = (
    <>
      <span className="mini-label">Moves</span>
      {latest ? <span className="mini-move">{moveRow(latest)}</span> : <span className="mini-empty">No rolls yet</span>}
    </>
  );
  const movesBody =
    log.length === 0 ? (
      <p className="empty">No rolls yet. First to 100 wins.</p>
    ) : (
      <ol>
        {log.map((e, idx) => (
          <li key={e.id} className={`move${idx === 0 ? " is-new" : ""}`}>
            <span className="move-no">{String(log.length - idx).padStart(2, "0")}</span>
            {moveRow(e)}
          </li>
        ))}
      </ol>
    );

  return (
    <div className={`game${leftFloats ? " left-floats" : ""}${rightFloats ? " right-floats" : ""}`}>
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
            <b>{turnNo}</b>
          </span>
          <span className="stat">
            <small>Look</small>
            <b>{theme.name}</b>
          </span>
          <span className="stat">
            <small>Snakes</small>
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

      <aside className={`side side-left${leftFloats ? " is-floating" : ""}`}>
        {panel("race", "Race to 100", raceSummary, raceBody)}
        {panel("howto", "How to play", howtoSummary, howtoBody)}
      </aside>

      <main className="center">
        <div className="slot" ref={slot} />
      </main>

      <aside className={`side side-right${rightFloats ? " is-floating" : ""}`}>
        {panel("moves", "Moves", movesSummary, movesBody, <span className="count">{log.length}</span>)}
      </aside>

      <footer className="dockbar">
        {/* The one message line for the whole game: whose turn it is, what was rolled, what happened. */}
        <div
          className={`status tone-${status.tone}${status.text ? "" : " is-empty"}`}
          aria-live="polite"
          style={{ ["--c" as string]: sp.color }}
        >
          <span className="status-in" key={`${status.who}:${status.text}`}>
            <span className="chip">
              <Pawn color={sp.color} mark={sp.mark as Mark} size={19} />
            </span>
            {status.text}
          </span>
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
              if (setting) {
                scene.skipIntro();
                return;
              }
              e.currentTarget.setPointerCapture(e.pointerId);
              startHold();
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onClick={(e) => {
              if (e.detail === 0) roll(); // keyboard activation
            }}
            disabled={!canRoll && !holding && !setting}
            style={{ ["--c" as string]: cur.color, ["--on" as string]: onColor(cur.color) }}
            aria-label={setting ? "Skip the board set-up" : canRoll ? `Roll for ${cur.name}` : "Waiting"}
          >
            <DieFace value={lastRoll ?? 6} size={30} />
            <span className="roll-text">
              {setting ? "Skip" : holding ? "Shake!" : canRoll ? "Roll" : cur.kind === "cpu" && !state.winner ? `${cur.name}…` : "Wait"}
              <small>{setting ? "the set-up" : holding ? "let go to throw" : canRoll ? (humans > 1 ? says(cur.name, "your turn", `${cur.name}'s turn`) : "hold to shake") : busy ? "moving" : cur.kind === "cpu" ? "bot turn" : "paused"}</small>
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

      {confirm && (
        <div className="win-scrim" onPointerDown={(e) => e.target === e.currentTarget && setConfirm(null)}>
          <div className="box confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-h">
            <h2 id="confirm-h">{confirm === "restart" ? "Restart the game?" : "Leave this game?"}</h2>
            <p>
              {confirm === "restart"
                ? "Everyone goes back to Start. This game's moves are lost."
                : "You'll go back to the menu. This game ends and won't be saved."}
            </p>
            <div className="win-actions">
              <button type="button" className="btn btn-secondary btn-lg" onClick={() => setConfirm(null)} autoFocus>
                Keep playing
              </button>
              <button
                type="button"
                className="btn btn-danger btn-lg"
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
  const st = state.stats[state.winner!];
  const won = awards(state, feats);
  return (
    <div className="win-scrim is-win" style={{ ["--c" as string]: w.color }}>
      <Confetti colors={state.players.map((p) => p.color)} />
      <div className="box win" role="dialog" aria-modal="true" aria-labelledby="win-h">
        <div className="win-hero" aria-hidden>
          <span className="win-rays" />
          <svg className="win-crown" viewBox="0 0 40 26">
            <path d="M3 22 L5 6 L13 14 L20 3 L27 14 L35 6 L37 22 Z" />
            <rect x="3" y="21" width="34" height="4" rx="2" />
          </svg>
          <span className="win-pawn">
            <Pawn color={w.color} mark={w.mark as Mark} size={72} />
          </span>
        </div>
        <h2 id="win-h">{says(w.name, "You win!", `${w.name} wins!`)}</h2>
        <dl className="win-stats">
          <div>
            <dt>{st.rolls === 1 ? "roll" : "rolls"}</dt>
            <dd>{st.rolls}</dd>
          </div>
          <div>
            <dt>{st.ladders === 1 ? "ladder" : "ladders"}</dt>
            <dd>{st.ladders}</dd>
          </div>
          <div>
            <dt>{st.snakes === 1 ? "snake" : "snakes"}</dt>
            <dd>{st.snakes}</dd>
          </div>
        </dl>
        <ol className="podium">
          {order.map((i, rank) => {
            const p = state.players[i];
            return (
              <li key={i} style={{ animationDelay: `${450 + rank * 90}ms` }}>
                <span className={`rank rank-${rank + 1}`}>{rank + 1}</span>
                <Pawn color={p.color} mark={p.mark as Mark} size={22} />
                <span className="pname">{p.name}</span>
                <span className="psq">{state.positions[i]}</span>
              </li>
            );
          })}
        </ol>
        {won.length > 0 && (
          <ul className="awards">
            {won.map((a, k) => {
              const p = state.players[a.who];
              return (
                <li key={a.title} style={{ ["--c" as string]: p.color, animationDelay: `${700 + k * 90}ms` }}>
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
          <button type="button" className="btn btn-primary btn-lg" onClick={onRematch} autoFocus>
            Rematch
          </button>
          <button type="button" className="btn btn-secondary btn-lg" onClick={onMenu}>
            Menu
          </button>
        </div>
      </div>
    </div>
  );
}

/** Paper confetti that rains down behind the win card once. */
function Confetti({ colors }: { colors: string[] }) {
  const [bits] = useState(() =>
    Array.from({ length: 46 }, (_, k) => ({
      left: Math.random() * 100,
      delay: Math.random() * 1400,
      dur: 2200 + Math.random() * 1600,
      drift: (Math.random() - 0.5) * 120,
      spin: (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540),
      color: [...colors, "#f3b419", "#ffffff"][k % (colors.length + 2)],
      round: k % 5 === 0,
    }))
  );
  return (
    <div className="rain" aria-hidden>
      {bits.map((b, k) => (
        <i
          key={k}
          className={b.round ? "is-round" : undefined}
          style={{
            left: `${b.left}%`,
            background: b.color,
            animationDelay: `${b.delay}ms`,
            animationDuration: `${b.dur}ms`,
            ["--drift" as string]: `${b.drift}px`,
            ["--spin" as string]: `${b.spin}deg`,
          }}
        />
      ))}
    </div>
  );
}
