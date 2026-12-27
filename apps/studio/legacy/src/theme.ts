import { loadFont as loadPoppins } from "@remotion/google-fonts/Poppins";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

const poppins = loadPoppins("normal", { weights: ["600", "800"], subsets: ["latin", "latin-ext"] });
const mono = loadMono("normal", { weights: ["400", "700"], subsets: ["latin", "latin-ext"] });

export const FONT_TITLE = poppins.fontFamily;
export const FONT_MONO = mono.fontFamily;

export const C = {
  bg: "#070b0a",
  grid: "rgba(160, 255, 80, 0.045)",
  accent: "#9cf51c",
  accentSoft: "rgba(156, 245, 28, 0.16)",
  window: "#1d1f22",
  windowBar: "#16181a",
  border: "rgba(255,255,255,0.08)",
  text: "#e6e8eb",
  dim: "#6b7177",
  keyword: "#a78bfa",
  string: "#a3e635",
  number: "#f5b462",
  func: "#7dd3fc",
  type: "#5eead4",
  comment: "#6b7177",
  red: "#ff5c5c",
  ts: "#3178c6",
  go: "#00add8",
};

export const W = 1080;
export const H = 1920;
export const FPS = 30;

/** Vídeos longos (horizontal). */
export const LW = 1920;
export const LH = 1080;
