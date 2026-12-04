/** Player token palette. Each colour pairs with a shape so nobody relies on colour alone. */
export type Mark = "circle" | "triangle" | "square" | "diamond" | "star" | "plus";

export interface TokenStyle {
  id: string;
  label: string;
  color: string;
  mark: Mark;
}

export const TOKENS: TokenStyle[] = [
  { id: "tomato", label: "Tomato", color: "#E8462B", mark: "circle" },
  { id: "cobalt", label: "Cobalt", color: "#2C5BD9", mark: "triangle" },
  { id: "sun", label: "Sun", color: "#F3B419", mark: "square" },
  { id: "jade", label: "Jade", color: "#159A68", mark: "diamond" },
  { id: "grape", label: "Grape", color: "#8B4CD6", mark: "star" },
  { id: "bubblegum", label: "Bubblegum", color: "#F0579C", mark: "plus" },
];

export function tokenByColor(color: string): TokenStyle {
  return TOKENS.find((t) => t.color === color) ?? TOKENS[0];
}

/** Draws a mark centred at (cx, cy) with radius r. Shared by the 3D token decal and UI. */
export function markPath(ctx: CanvasRenderingContext2D | Path2D, mark: Mark, cx: number, cy: number, r: number) {
  const p = ctx as Path2D;
  switch (mark) {
    case "circle":
      p.moveTo(cx + r, cy);
      p.arc(cx, cy, r, 0, Math.PI * 2);
      break;
    case "triangle":
      p.moveTo(cx, cy - r);
      p.lineTo(cx + r * 0.95, cy + r * 0.75);
      p.lineTo(cx - r * 0.95, cy + r * 0.75);
      p.closePath();
      break;
    case "square":
      p.rect(cx - r * 0.8, cy - r * 0.8, r * 1.6, r * 1.6);
      break;
    case "diamond":
      p.moveTo(cx, cy - r);
      p.lineTo(cx + r, cy);
      p.lineTo(cx, cy + r);
      p.lineTo(cx - r, cy);
      p.closePath();
      break;
    case "star":
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r : r * 0.45;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (i === 0) p.moveTo(x, y);
        else p.lineTo(x, y);
      }
      p.closePath();
      break;
    case "plus": {
      const w = r * 0.36;
      p.rect(cx - w, cy - r, w * 2, r * 2);
      p.rect(cx - r, cy - w, r * 2, w * 2);
      break;
    }
  }
}

/** SVG path data for a mark in a 24x24 box (for HUD chips). */
export function markSvg(mark: Mark): string {
  switch (mark) {
    case "circle":
      return "M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z";
    case "triangle":
      return "M12 4.5 L19.5 18.5 H4.5 Z";
    case "square":
      return "M6 6 H18 V18 H6 Z";
    case "diamond":
      return "M12 3.5 L20.5 12 L12 20.5 L3.5 12 Z";
    case "star":
      return "M12 3.5 L14.3 9.3 L20.5 9.6 L15.7 13.5 L17.3 19.5 L12 16.1 L6.7 19.5 L8.3 13.5 L3.5 9.6 L9.7 9.3 Z";
    case "plus":
      return "M9.5 4 H14.5 V9.5 H20 V14.5 H14.5 V20 H9.5 V14.5 H4 V9.5 H9.5 Z";
  }
}
