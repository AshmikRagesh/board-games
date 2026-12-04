/** A theme is how the table looks. It never changes the rules or the layout. */
export type RailStyle = "wood" | "bamboo" | "rope" | "candy";
export type SkinStyle = "chevron" | "spots" | "rings" | "swirl";
export type Motif = "star" | "leaf" | "shell" | "sprinkle";

export interface Theme {
  id: string;
  name: string;
  blurb: string;
  /** Stage colour behind the table. */
  bg: string;
  frame: string;
  plinth: string;
  pad: string;
  /** Light checker tiles. */
  light: string;
  /** Five colour bands from the bottom row to the top. */
  bands: string[];
  gold: string;
  rail: string;
  rung: string;
  railStyle: RailStyle;
  felt: string;
  skin: SkinStyle;
  snakes: { base: string; band: string }[];
  motif: Motif;
  flag: [string, string];
}

export const THEMES: Theme[] = [
  {
    id: "toybox",
    name: "Toybox",
    blurb: "Painted wood and pastel squares",
    bg: "#EFE8DA",
    frame: "#22304F",
    plinth: "#F4EBD8",
    pad: "#FFF8EA",
    light: "#FFF8EA",
    bands: ["#BDE5CD", "#BED8F4", "#D8CBF2", "#FAD0BD", "#FBE3A0"],
    gold: "#F3B419",
    rail: "#DD8E3C",
    rung: "#F5D49E",
    railStyle: "wood",
    felt: "#2E6B4E",
    skin: "chevron",
    snakes: [
      { base: "#2FA35A", band: "#D4EC6A" },
      { base: "#E9556F", band: "#FFE1C2" },
      { base: "#3266D6", band: "#A9CBFF" },
      { base: "#F08A24", band: "#2A231C" },
    ],
    motif: "star",
    flag: ["#1B1712", "#FFFFFF"],
  },
  {
    id: "jungle",
    name: "Jungle",
    blurb: "Bamboo ladders and pythons",
    bg: "#E3E8D0",
    frame: "#24452F",
    plinth: "#E8DDBF",
    pad: "#FBF5E2",
    light: "#F7F2DC",
    bands: ["#C6E09A", "#A8D5A2", "#EAD28A", "#F0B98A", "#D3E6A6"],
    gold: "#F3B419",
    rail: "#B5C24A",
    rung: "#E5D98A",
    railStyle: "bamboo",
    felt: "#5B4128",
    skin: "spots",
    snakes: [
      { base: "#3F9A3C", band: "#1E4F22" },
      { base: "#D9A42B", band: "#5B3A1A" },
      { base: "#D2492E", band: "#1B1712" },
      { base: "#7DBE3F", band: "#F2E26A" },
    ],
    motif: "leaf",
    flag: ["#D2492E", "#FFF8EA"],
  },
  {
    id: "reef",
    name: "Reef",
    blurb: "Rope ladders and sea snakes",
    bg: "#D9EAE8",
    frame: "#15607A",
    plinth: "#F1E6CF",
    pad: "#FDF8EC",
    light: "#FBF6EA",
    bands: ["#BDE8DF", "#A9D7F1", "#F8D3C5", "#CAC3F1", "#F7E3A8"],
    gold: "#F3B419",
    rail: "#C69A63",
    rung: "#EAD3A6",
    railStyle: "rope",
    felt: "#1F7F93",
    skin: "rings",
    snakes: [
      { base: "#2B6FD8", band: "#F4F8FF" },
      { base: "#F07A3E", band: "#FFF1E0" },
      { base: "#7A4CD6", band: "#F9DA5B" },
      { base: "#13A398", band: "#0E4F5C" },
    ],
    motif: "shell",
    flag: ["#15607A", "#FFF8EA"],
  },
  {
    id: "candy",
    name: "Candy",
    blurb: "Candy-cane ladders and gummy snakes",
    bg: "#F6E2E8",
    frame: "#B8326B",
    plinth: "#FFF0E6",
    pad: "#FFF8F2",
    light: "#FFF8F2",
    bands: ["#FFD0E0", "#CDEFE0", "#FFE5A3", "#D9CBFA", "#BEE5FA"],
    gold: "#F3B419",
    rail: "#E8462B",
    rung: "#FFF8F2",
    railStyle: "candy",
    felt: "#6B3FA0",
    skin: "swirl",
    snakes: [
      { base: "#F0579C", band: "#FFFFFF" },
      { base: "#2FBF8F", band: "#E8FFF5" },
      { base: "#8B4CD6", band: "#F3D8FF" },
      { base: "#F6A623", band: "#FFF3C4" },
    ],
    motif: "sprinkle",
    flag: ["#F0579C", "#FFFFFF"],
  },
];

export function getTheme(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
