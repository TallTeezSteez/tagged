// Blurred landscape backgrounds and the Themes built on them (the owner asked 2026-10-02).
// The landscapes are drawn here as small SVGs (sky, sun or glow, layered ridges) with a
// heavy blur, so they look like an out-of-focus photo without any image files to host.
// A landscape is stored like a gradient ("gradient:<name>"), so the database check on the
// background columns needs no change. Plain file (no "use client"): no React here.

type Layer = { d: string; fill: string; opacity?: number };
type Scene = {
  value: string;
  label: string;
  /** Sky colors from the top down. */
  sky: string[];
  /** A sun or glow: x, y, radius, color, opacity. */
  glow?: [number, number, number, string, number][];
  layers: Layer[];
};

/** A ridge line across the picture, filled down past the bottom edge. */
const ridge = (pts: [number, number][]) =>
  `M-200 1200 L${pts.map(([x, y]) => `${x} ${y}`).join(" L")} L1800 1200 Z`;

/** A flat band (water or sand) from y to the bottom. */
const band = (y: number) => `M-200 ${y} L1800 ${y} L1800 1200 L-200 1200 Z`;

export const BACKGROUND_SCENES: Scene[] = [
  {
    value: "peaks",
    label: "Mountain sunrise",
    sky: ["#3b3f7a", "#c46a8a", "#f6b26b"],
    glow: [[1060, 600, 120, "#ffe2a8", 0.95]],
    layers: [
      { d: ridge([[-200, 640], [180, 470], [420, 600], [700, 420], [980, 590], [1260, 450], [1800, 620]]), fill: "#6b5a8e" },
      { d: ridge([[-200, 760], [260, 600], [560, 720], [860, 580], [1180, 730], [1500, 610], [1800, 720]]), fill: "#3f3d6e" },
      { d: ridge([[-200, 880], [380, 780], [760, 870], [1120, 790], [1800, 880]]), fill: "#23264a" },
    ],
  },
  {
    value: "alpine",
    label: "Alpine lake",
    sky: ["#2f5f8f", "#6fa3cf", "#cfe3f2"],
    glow: [[400, 260, 90, "#fdf6e3", 0.7]],
    layers: [
      { d: ridge([[-200, 600], [200, 380], [470, 520], [760, 330], [1040, 500], [1360, 360], [1800, 560]]), fill: "#8aa3b8" },
      { d: ridge([[-200, 660], [320, 520], [640, 640], [980, 500], [1320, 630], [1800, 560]]), fill: "#4d6b7f" },
      { d: band(680), fill: "#5b8fb0" },
      { d: band(860), fill: "#2e4f66" },
      { d: ridge([[-200, 940], [500, 900], [1000, 950], [1800, 910]]), fill: "#2a3f3a" },
    ],
  },
  {
    value: "pines",
    label: "Pine forest",
    sky: ["#3f5f52", "#7f9f8a", "#c9d8c5"],
    glow: [[1200, 340, 110, "#eef3df", 0.6]],
    layers: [
      { d: ridge([[-200, 620], [100, 540], [160, 580], [300, 500], [380, 560], [560, 480], [700, 560], [900, 470], [1100, 560], [1300, 490], [1500, 560], [1800, 510]]), fill: "#5f7f6a" },
      { d: ridge([[-200, 760], [120, 640], [200, 720], [360, 610], [460, 720], [640, 620], [780, 730], [980, 630], [1120, 740], [1340, 640], [1500, 740], [1800, 650]]), fill: "#3c5a49" },
      { d: ridge([[-200, 900], [160, 760], [260, 880], [480, 750], [620, 880], [860, 760], [1020, 890], [1260, 770], [1440, 890], [1800, 780]]), fill: "#1f3a2e" },
    ],
  },
  {
    value: "canyon",
    label: "Desert canyon",
    sky: ["#7a5a86", "#e0a06a", "#f3d2a2"],
    glow: [[300, 560, 110, "#fff0c8", 0.85]],
    layers: [
      { d: ridge([[-200, 620], [200, 620], [240, 520], [560, 520], [600, 610], [1000, 610], [1040, 480], [1420, 480], [1460, 600], [1800, 600]]), fill: "#c98a5a" },
      { d: ridge([[-200, 760], [320, 760], [360, 640], [760, 640], [800, 750], [1180, 750], [1220, 660], [1800, 660]]), fill: "#a2603e" },
      { d: ridge([[-200, 900], [600, 860], [1200, 910], [1800, 870]]), fill: "#6b3f2e" },
    ],
  },
  {
    value: "coast",
    label: "Ocean coast",
    sky: ["#4f86a8", "#9fc9d8", "#fde3c4"],
    glow: [[800, 560, 100, "#fff4dc", 0.85]],
    layers: [
      { d: band(600), fill: "#3f7f9a" },
      { d: band(760), fill: "#24546e" },
      { d: ridge([[1000, 1200], [1100, 560], [1300, 500], [1500, 560], [1800, 520]]), fill: "#3d5a4a" },
      { d: ridge([[-200, 900], [500, 860], [1100, 920], [1800, 880]]), fill: "#d9c29a" },
    ],
  },
  {
    value: "northern",
    label: "Northern lights",
    sky: ["#0f1a2e", "#14243f", "#1f3355"],
    glow: [
      [520, 330, 260, "#4fd1a0", 0.55],
      [1080, 260, 240, "#8a6ad8", 0.5],
      [800, 420, 200, "#3fb6c8", 0.35],
    ],
    layers: [
      { d: ridge([[-200, 700], [260, 560], [560, 680], [880, 540], [1200, 690], [1500, 580], [1800, 660]]), fill: "#1b2638" },
      { d: ridge([[-200, 860], [420, 760], [820, 860], [1240, 770], [1800, 860]]), fill: "#0e1522" },
    ],
  },
];

const cache = new Map<string, string>();

/** The scene as a CSS background value (a blurred SVG), or null if there's no such scene. */
export function sceneBackground(name: string): string | null {
  const scene = BACKGROUND_SCENES.find((s) => s.value === name);
  if (!scene) return null;
  const hit = cache.get(name);
  if (hit) return hit;
  const stops = scene.sky
    .map((c, i) => `<stop offset="${Math.round((i / (scene.sky.length - 1)) * 100)}%" stop-color="${c}"/>`)
    .join("");
  // Each sun or glow is a soft radial fade: solid in the middle, gone at its edge.
  const glowDefs = (scene.glow ?? [])
    .map(
      ([, , , c, o], i) =>
        `<radialGradient id="g${i}"><stop offset="0%" stop-color="${c}" stop-opacity="${o}"/>` +
        `<stop offset="40%" stop-color="${c}" stop-opacity="${o * 0.85}"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient>`,
    )
    .join("");
  const glows = (scene.glow ?? [])
    .map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r * 1.6}" fill="url(#g${i})"/>`)
    .join("");
  const layers = scene.layers
    .map((l) => `<path d="${l.d}" fill="${l.fill}"${l.opacity ? ` opacity="${l.opacity}"` : ""}/>`)
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">` +
    `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>${glowDefs}` +
    `<filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter></defs>` +
    `<rect x="-200" y="-200" width="2000" height="1400" fill="url(#s)"/>` +
    `<g filter="url(#b)">${glows}${layers}</g></svg>`;
  const css = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  cache.set(name, css);
  return css;
}

/**
 * Board landscapes (Settings → Look): one tap puts the same blurred landscape behind every board.
 * Personal. Any one board's background can still be changed after.
 */
export const LOOK_THEMES: { value: string; label: string; scene: string }[] = [
  { value: "peaks", label: "Mountain sunrise", scene: "peaks" },
  { value: "alpine", label: "Alpine lake", scene: "alpine" },
  { value: "pines", label: "Pine forest", scene: "pines" },
  { value: "canyon", label: "Desert canyon", scene: "canyon" },
  { value: "coast", label: "Ocean coast", scene: "coast" },
  { value: "northern", label: "Northern lights", scene: "northern" },
];
