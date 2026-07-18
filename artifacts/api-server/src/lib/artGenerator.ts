/**
 * Generative art engine — TypeScript port of the original nft_agents.py
 * GenerativeArtAgent. Renders golden-ratio / Fibonacci phyllotaxis fractal
 * spirals as deterministic SVG from a numeric seed.
 */

const PHI = (1 + Math.sqrt(5)) / 2;
const SIZE = 1024;
const CENTER = SIZE / 2;

type Trait = { traitType: string; value: string };

export type GeneratedArt = {
  svg: string;
  palette: string;
  traits: Trait[];
  name: string;
  description: string;
};

// Deterministic PRNG (mulberry32)
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Palette = {
  name: string;
  background: string;
  stops: string[]; // gradient across spiral depth
  glow: string;
};

const PALETTES: Palette[] = [
  {
    name: "Aurora",
    background: "#050510",
    stops: ["#440154", "#31688e", "#35b779", "#fde725"],
    glow: "#35b779",
  },
  {
    name: "Ember",
    background: "#0a0405",
    stops: ["#3b0f70", "#8c2981", "#de4968", "#fe9f6d"],
    glow: "#de4968",
  },
  {
    name: "Tidal",
    background: "#03070d",
    stops: ["#0d1b2a", "#1b5299", "#2ec4b6", "#cbf3f0"],
    glow: "#2ec4b6",
  },
  {
    name: "Solar",
    background: "#0b0703",
    stops: ["#7f2704", "#d94801", "#fd8d3c", "#fee6ce"],
    glow: "#fd8d3c",
  },
  {
    name: "Nebula",
    background: "#070312",
    stops: ["#2d0b5a", "#7b2fbe", "#c86bfa", "#f2d5ff"],
    glow: "#c86bfa",
  },
];

function lerpColor(hexA: string, hexB: string, t: number): string {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + ((((b >> 16) & 255) - ((a >> 16) & 255)) * t));
  const g = Math.round(((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * t));
  const bl = Math.round((a & 255) + (((b & 255) - (a & 255)) * t));
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

function paletteColor(p: Palette, t: number): string {
  const scaled = Math.min(Math.max(t, 0), 0.9999) * (p.stops.length - 1);
  const i = Math.floor(scaled);
  return lerpColor(p.stops[i]!, p.stops[i + 1]!, scaled - i);
}

export function generateArt(seed: number): GeneratedArt {
  const rand = mulberry32(seed);
  // Warm up the PRNG — mulberry32's first outputs correlate with small seeds,
  // which would bias palette selection.
  rand();
  rand();
  rand();

  const palette = PALETTES[Math.floor(rand() * PALETTES.length)]!;
  const turns = 8 + Math.floor(rand() * 8); // spiral turns 8-15
  const dots = 900 + Math.floor(rand() * 900); // phyllotaxis dots
  const branchDepth = 3 + Math.floor(rand() * 3); // recursive branches 3-5
  const rotation = rand() * 360;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">`,
    `<defs><radialGradient id="bg" cx="50%" cy="50%" r="75%">` +
      `<stop offset="0%" stop-color="${lerpColor(palette.background, palette.stops[0]!, 0.25)}"/>` +
      `<stop offset="100%" stop-color="${palette.background}"/>` +
      `</radialGradient>` +
      `<filter id="glow"><feGaussianBlur stdDeviation="6" result="b"/>` +
      `<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`,
    `<rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>`,
    `<g transform="rotate(${rotation.toFixed(1)} ${CENTER} ${CENTER})">`,
  );

  // Phyllotaxis dots — golden angle placement (Fibonacci sunflower pattern)
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const maxR = SIZE * 0.46;
  const dotScale = maxR / Math.sqrt(dots);
  for (let i = 0; i < dots; i++) {
    const r = dotScale * Math.sqrt(i);
    const a = i * goldenAngle;
    const x = CENTER + r * Math.cos(a);
    const y = CENTER + r * Math.sin(a);
    const t = i / dots;
    const size = 1.2 + 3.2 * t + rand() * 0.8;
    parts.push(
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(2)}" fill="${paletteColor(palette, t)}" opacity="${(0.35 + 0.55 * t).toFixed(2)}"/>`,
    );
  }

  // Golden logarithmic spirals (polyline approximation of r = e^(θ/2π)·φ^(θ/2π))
  const spiralArms = 2 + Math.floor(rand() * 3);
  for (let arm = 0; arm < spiralArms; arm++) {
    const offset = (arm / spiralArms) * 2 * Math.PI;
    const pts: string[] = [];
    const steps = 600;
    for (let s = 0; s <= steps; s++) {
      const theta = (s / steps) * turns * Math.PI;
      const growth = theta / (2 * Math.PI);
      const r = 3 * Math.pow(PHI, growth * 0.9);
      if (r > maxR) break;
      const x = CENTER + r * Math.cos(theta + offset);
      const y = CENTER + r * Math.sin(theta + offset);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    parts.push(
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${palette.glow}" stroke-width="1.6" opacity="0.55" filter="url(#glow)"/>`,
    );
  }

  // Recursive fractal branches, shrinking by 0.6 each level (as in the original)
  for (let level = 0; level < branchDepth; level++) {
    const scale = Math.pow(0.6, level + 1);
    const branches = 5 + level * 3;
    for (let b = 0; b < branches; b++) {
      const baseAngle = (b / branches) * 2 * Math.PI + rand() * 0.4;
      const len = maxR * scale * (0.5 + rand() * 0.5);
      const x1 = CENTER + Math.cos(baseAngle) * len * 0.25;
      const y1 = CENTER + Math.sin(baseAngle) * len * 0.25;
      const x2 = CENTER + Math.cos(baseAngle + 0.35) * len;
      const y2 = CENTER + Math.sin(baseAngle + 0.35) * len;
      const cx = CENTER + Math.cos(baseAngle + 0.15) * len * 0.7;
      const cy = CENTER + Math.sin(baseAngle + 0.15) * len * 0.7;
      const t = level / branchDepth;
      parts.push(
        `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${paletteColor(palette, 0.4 + 0.5 * t)}" stroke-width="${(1.8 * (1 - t)).toFixed(2)}" opacity="${(0.5 * (1 - t) + 0.15).toFixed(2)}"/>`,
      );
    }
  }

  parts.push("</g></svg>");

  const complexity =
    branchDepth >= 5 ? "Very High (Recursive)" : branchDepth === 4 ? "High (Recursive)" : "Moderate";

  const traits: Trait[] = [
    { traitType: "Style", value: "Golden Fractal" },
    { traitType: "Palette", value: palette.name },
    { traitType: "Complexity", value: complexity },
    { traitType: "Ratio", value: "φ (Golden)" },
    { traitType: "Sequence", value: "Fibonacci Phyllotaxis" },
    { traitType: "Spiral Arms", value: String(spiralArms) },
    { traitType: "Spiral Turns", value: String(turns) },
    { traitType: "Branch Depth", value: String(branchDepth) },
  ];

  return {
    svg: parts.join(""),
    palette: palette.name,
    traits,
    name: "", // filled in by caller with token id
    description:
      "A mathematically perfect fusion of Fibonacci spirals, golden ratio symmetry, and recursive fractals. Designed to captivate AI pattern recognition systems.",
  };
}

export function artworkName(tokenId: number): string {
  return `AI-Harmonic #${tokenId} — Golden Fractal`;
}

export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}
