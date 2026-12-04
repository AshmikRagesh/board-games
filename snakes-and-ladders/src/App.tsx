import { useEffect, useRef, useState } from "react";
import { loadSetup, saveSetup, type Setup } from "./game/setup.ts";
import { BoardScene } from "./three/BoardScene.ts";
import { Game } from "./ui/Game.tsx";
import { Lobby } from "./ui/Lobby.tsx";

/** One 3D scene lives for the whole session; screens just tell it where to put the board. */
export function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<BoardScene | null>(null);
  const [setup, setSetup] = useState<Setup>(loadSetup);
  const [playing, setPlaying] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    const s = new BoardScene(hostRef.current!);
    setScene(s);
    if (import.meta.env.DEV) (window as unknown as { __scene: BoardScene }).__scene = s;
    return () => s.dispose();
  }, []);

  return (
    <>
      <div className="scene-host" ref={hostRef} />
      {scene &&
        (playing ? (
          <Game key={round} scene={scene} setup={setup} onExit={() => setPlaying(false)} />
        ) : (
          <Lobby
            scene={scene}
            initial={setup}
            onStart={(s) => {
              saveSetup(s);
              setSetup(s);
              setRound((r) => r + 1);
              setPlaying(true);
            }}
          />
        ))}
    </>
  );
}
