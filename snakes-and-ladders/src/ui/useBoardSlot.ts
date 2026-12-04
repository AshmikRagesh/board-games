import { useEffect, type RefObject } from "react";
import type { BoardScene } from "../three/BoardScene.ts";

/** Keeps the 3D board framed inside a DOM element (the "slot"), animating when the screen changes. */
export function useBoardSlot(scene: BoardScene, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let first = true;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      scene.setFrame({ x: r.left, y: r.top, w: r.width, h: r.height }, first);
      first = false;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [scene, ref]);
}
