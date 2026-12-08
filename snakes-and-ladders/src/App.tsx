import { useEffect, useRef, useState } from "react";
import { clearGame, loadGame } from "./game/save.ts";
import { loadSetup, saveSetup, type Setup } from "./game/setup.ts";
import { BoardScene } from "./three/BoardScene.ts";
import { Game, type SavedRun } from "./ui/Game.tsx";
import { Lobby } from "./ui/Lobby.tsx";

/** three.js needs WebGL 2. Check before building the scene, so an old device gets a clear note. */
function hasWebGL2() {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/** One 3D scene lives for the whole session; screens just tell it where to put the board. */
export function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<BoardScene | null>(null);
  const [noGL, setNoGL] = useState(false);
  const [lost, setLost] = useState(false);
  // A game left mid-way (reload, tab closed in the background) opens straight back up.
  const [resume, setResume] = useState<SavedRun | null>(() => loadGame());
  const [setup, setSetup] = useState<Setup>(() => resume?.setup ?? loadSetup());
  const [playing, setPlaying] = useState(!!resume);
  const [round, setRound] = useState(0);
  // Only one tab plays at a time, or two tabs would overwrite each other's saved game. The newest
  // tab takes over; any other steps aside until it's asked to play there again.
  const [elsewhere, setElsewhere] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("gb-snl");
    ch.onmessage = (e) => {
      if (e.data === "here") setElsewhere(true);
    };
    ch.postMessage("here");
    return () => ch.close();
  }, []);

  useEffect(() => {
    if (!hasWebGL2()) {
      setNoGL(true);
      return;
    }
    let s: BoardScene;
    try {
      s = new BoardScene(hostRef.current!);
    } catch {
      setNoGL(true);
      return;
    }
    // The game is saved after every turn, so once the graphics come back a reload is the
    // cleanest way to rebuild the board exactly as it was.
    s.onContextLost = () => setLost(true);
    s.onContextRestored = () => window.location.reload();
    setScene(s);
    if (import.meta.env.DEV) (window as unknown as { __scene: BoardScene }).__scene = s;
    return () => s.dispose();
  }, []);

  return (
    <>
      <div className="scene-host" ref={hostRef} />
      {noGL && (
        <Notice title="This device can't show the 3D board">
          Snakes &amp; Ladders needs a browser with WebGL 2. Try the latest Chrome, Safari, Firefox or Edge. If you're
          already on one, check that hardware acceleration is turned on in its settings.
        </Notice>
      )}
      {lost && (
        <Notice title="The board needs a moment" action={{ label: "Reload the board", run: () => window.location.reload() }}>
          Your device paused the graphics to save memory. Your game is saved, so reloading brings it back exactly where
          you were.
        </Notice>
      )}
      {elsewhere && (
        <Notice title="Snakes & Ladders is open in another tab" action={{ label: "Play here", run: () => window.location.reload() }}>
          To keep your saved game safe, only one tab plays at a time. Carry on in the other tab, or play here instead.
        </Notice>
      )}
      {scene &&
        !elsewhere &&
        (playing ? (
          <Game
            key={round}
            scene={scene}
            setup={setup}
            resume={resume}
            onExit={() => {
              clearGame();
              setResume(null);
              setPlaying(false);
            }}
          />
        ) : (
          <Lobby
            scene={scene}
            initial={setup}
            onStart={(s) => {
              saveSetup(s);
              setSetup(s);
              setResume(null);
              setRound((r) => r + 1);
              setPlaying(true);
            }}
          />
        ))}
    </>
  );
}

function Notice({ title, children, action }: { title: string; children: React.ReactNode; action?: { label: string; run: () => void } }) {
  return (
    <div className="win-scrim notice" role="alert">
      <div className="confirm">
        <h2>{title}</h2>
        <p>{children}</p>
        {action && (
          <button type="button" className="btn btn-primary btn-lg notice-action" onClick={action.run}>
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}
