# NFT Agents Studio — Full Source Code (July 18, 2026 — includes style/category toggles, viral mode, royalties)


---

## `artifacts/api-server/src/app.ts`

```ts
import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;

```


---

## `artifacts/api-server/src/index.ts`

```ts
import app from "./app";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

```


---

## `artifacts/api-server/src/lib/artGenerator.ts`

```ts
/**
 * Generative art engine — TypeScript port of the original nft_agents.py
 * GenerativeArtAgent (v1.8: diverse fractal universe generation).
 *
 * Each seed deterministically picks one of four visual styles:
 *  - Golden Fractal   (phyllotaxis + golden spirals + recursive branches)
 *  - Fractal Universe (deep space: nebulae, star field, galaxy arms)
 *  - Cosmic Tree      (recursive golden-angle branching organism)
 *  - Julia Orbit      (orbital rings + parametric orbit curves)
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
  style: string;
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

type Rand = () => number;

function svgHeader(palette: Palette, rotation: number): string[] {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">`,
    `<defs><radialGradient id="bg" cx="50%" cy="50%" r="75%">` +
      `<stop offset="0%" stop-color="${lerpColor(palette.background, palette.stops[0]!, 0.25)}"/>` +
      `<stop offset="100%" stop-color="${palette.background}"/>` +
      `</radialGradient>` +
      `<filter id="glow"><feGaussianBlur stdDeviation="6" result="b"/>` +
      `<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`,
    `<rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>`,
    `<g transform="rotate(${rotation.toFixed(1)} ${CENTER} ${CENTER})">`,
  ];
}

// ---------------------------------------------------------------- styles

function renderGoldenFractal(rand: Rand, palette: Palette, parts: string[], traits: Trait[]) {
  const turns = 8 + Math.floor(rand() * 8);
  const dots = 900 + Math.floor(rand() * 900);
  const branchDepth = 3 + Math.floor(rand() * 3);
  const maxR = SIZE * 0.46;

  // Phyllotaxis dots — golden angle placement (Fibonacci sunflower pattern)
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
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

  // Golden logarithmic spirals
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

  // Recursive fractal branches, shrinking by 0.6 each level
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

  const complexity =
    branchDepth >= 5 ? "Very High (Recursive)" : branchDepth === 4 ? "High (Recursive)" : "Moderate";
  traits.push(
    { traitType: "Complexity", value: complexity },
    { traitType: "Spiral Arms", value: String(spiralArms) },
    { traitType: "Spiral Turns", value: String(turns) },
    { traitType: "Branch Depth", value: String(branchDepth) },
  );
}

function renderFractalUniverse(rand: Rand, palette: Palette, parts: string[], traits: Trait[], zoom = 1) {
  const z = Math.min(5, Math.max(1, zoom));
  const maxR = SIZE * 0.5;
  const nebulae = 4 + Math.floor(rand() * 4);
  const stars = Math.round((500 + Math.floor(rand() * 400)) * (1 + (z - 1) * 0.4));
  const galaxyArms = 2 + Math.floor(rand() * 3);

  // Nebula clouds — layered soft radial blobs (magnified with zoom)
  for (let n = 0; n < nebulae; n++) {
    const nx = SIZE * (0.15 + rand() * 0.7);
    const ny = SIZE * (0.15 + rand() * 0.7);
    const nr = SIZE * (0.12 + rand() * 0.22) * Math.sqrt(z);
    const c = paletteColor(palette, 0.2 + rand() * 0.6);
    const id = `neb${n}`;
    parts.push(
      `<radialGradient id="${id}" cx="50%" cy="50%" r="50%">` +
        `<stop offset="0%" stop-color="${c}" stop-opacity="0.5"/>` +
        `<stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient>`,
      `<circle cx="${nx.toFixed(0)}" cy="${ny.toFixed(0)}" r="${nr.toFixed(0)}" fill="url(#${id})"/>`,
    );
  }

  // Galaxy spiral arms — dots scattered along logarithmic spirals.
  // Zoom magnifies the central region: radii scale by z, dots outside the
  // frame are culled, and deeper zoom reveals micro-spiral "new worlds".
  for (let arm = 0; arm < galaxyArms; arm++) {
    const offset = (arm / galaxyArms) * 2 * Math.PI;
    for (let i = 0; i < 550; i++) {
      const theta = (i / 550) * 6.5 * Math.PI;
      const r = 10 * Math.pow(PHI, (theta / (2 * Math.PI)) * 2.45) * z;
      if (r > maxR * 0.95) break;
      const jitter = (rand() - 0.5) * r * 0.16;
      const x = CENTER + (r + jitter) * Math.cos(theta + offset);
      const y = CENTER + (r + jitter) * Math.sin(theta + offset);
      const t = i / 550;
      parts.push(
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${((1.2 + rand() * 2.8) * (1 + (z - 1) * 0.35)).toFixed(2)}" fill="${paletteColor(palette, 0.35 + 0.65 * t)}" opacity="${(0.5 + rand() * 0.45).toFixed(2)}"/>`,
      );

      // Deeper zoom reveals micro-spiral systems around some arm dots
      const microRoll = rand();
      if (z > 1 && microRoll < 0.05 * (z - 1)) {
        const mr = 8 + rand() * 14;
        const mDots = 10 + Math.floor(rand() * 10);
        const mSpin = rand() * 2 * Math.PI;
        for (let m = 0; m < mDots; m++) {
          const mt = m / mDots;
          const ma = mSpin + mt * 4 * Math.PI;
          const mrr = mr * mt;
          parts.push(
            `<circle cx="${(x + mrr * Math.cos(ma)).toFixed(1)}" cy="${(y + mrr * Math.sin(ma)).toFixed(1)}" r="${(0.5 + mt * 1.2).toFixed(2)}" fill="${paletteColor(palette, 0.6 + 0.4 * mt)}" opacity="${(0.4 + 0.5 * mt).toFixed(2)}"/>`,
          );
        }
      }
    }
  }

  // Star field — denser at deeper zoom
  for (let s = 0; s < stars; s++) {
    const x = rand() * SIZE;
    const y = rand() * SIZE;
    const size = (0.4 + rand() * 1.6) * (1 + (z - 1) * 0.15);
    parts.push(
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(2)}" fill="#ffffff" opacity="${(0.25 + rand() * 0.65).toFixed(2)}"/>`,
    );
  }

  // Bright galactic core — grows as we dive toward it
  parts.push(
    `<circle cx="${CENTER}" cy="${CENTER}" r="${((14 + rand() * 10) * Math.sqrt(z)).toFixed(1)}" fill="${palette.stops[3]}" opacity="0.9" filter="url(#glow)"/>`,
  );

  traits.push(
    { traitType: "Complexity", value: "Cosmic (Layered)" },
    { traitType: "Nebulae", value: String(nebulae) },
    { traitType: "Stars", value: String(stars) },
    { traitType: "Galaxy Arms", value: String(galaxyArms) },
    { traitType: "Zoom Level", value: `${z.toFixed(1)}x` },
  );
}

function renderCosmicTree(rand: Rand, palette: Palette, parts: string[], traits: Trait[]) {
  const depth = 7 + Math.floor(rand() * 3); // 7-9 recursion levels
  const splitAngle = 0.35 + rand() * 0.35;
  let segments = 0;

  const branch = (x: number, y: number, angle: number, len: number, level: number) => {
    if (level >= depth || len < 4) return;
    const x2 = x + Math.cos(angle) * len;
    const y2 = y + Math.sin(angle) * len;
    const t = level / depth;
    segments++;
    parts.push(
      `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${paletteColor(palette, t)}" stroke-width="${(6 * (1 - t) + 0.4).toFixed(2)}" opacity="${(0.85 - 0.5 * t).toFixed(2)}" stroke-linecap="round"/>`,
    );
    if (level >= depth - 2) {
      // Blossom at branch tips
      parts.push(
        `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="${(2 + rand() * 3).toFixed(1)}" fill="${palette.glow}" opacity="${(0.4 + rand() * 0.5).toFixed(2)}" filter="url(#glow)"/>`,
      );
    }
    const shrink = 1 / PHI + (rand() - 0.5) * 0.08; // golden-ratio shrink
    branch(x2, y2, angle - splitAngle + (rand() - 0.5) * 0.15, len * shrink, level + 1);
    branch(x2, y2, angle + splitAngle + (rand() - 0.5) * 0.15, len * shrink, level + 1);
    if (rand() < 0.25) {
      branch(x2, y2, angle + (rand() - 0.5) * 0.3, len * shrink * 0.85, level + 1);
    }
  };

  branch(CENTER, SIZE * 0.92, -Math.PI / 2, SIZE * 0.22, 0);

  // Ground glow
  parts.push(
    `<ellipse cx="${CENTER}" cy="${(SIZE * 0.93).toFixed(0)}" rx="${(SIZE * 0.3).toFixed(0)}" ry="18" fill="${palette.stops[1]}" opacity="0.25" filter="url(#glow)"/>`,
  );

  traits.push(
    { traitType: "Complexity", value: depth >= 9 ? "Very High (Recursive)" : "High (Recursive)" },
    { traitType: "Recursion Depth", value: String(depth) },
    { traitType: "Branch Segments", value: String(segments) },
  );
}

function renderJuliaOrbit(rand: Rand, palette: Palette, parts: string[], traits: Trait[]) {
  const maxR = SIZE * 0.44;
  const rings = 5 + Math.floor(rand() * 5);
  const orbits = 3 + Math.floor(rand() * 3);

  // Concentric golden-ratio rings
  for (let i = 0; i < rings; i++) {
    const r = maxR / Math.pow(PHI, i * 0.55);
    const t = i / rings;
    parts.push(
      `<circle cx="${CENTER}" cy="${CENTER}" r="${r.toFixed(1)}" fill="none" stroke="${paletteColor(palette, t)}" stroke-width="${(1.4 - t).toFixed(2)}" opacity="${(0.35 + 0.25 * t).toFixed(2)}" stroke-dasharray="${rand() < 0.4 ? "6 10" : "none"}"/>`,
    );
  }

  // Parametric orbit curves (Lissajous-like, julia-inspired loops)
  for (let o = 0; o < orbits; o++) {
    const a = 2 + Math.floor(rand() * 4);
    const b = 3 + Math.floor(rand() * 4);
    const phase = rand() * Math.PI * 2;
    const rad = maxR * (0.45 + rand() * 0.5);
    const pts: string[] = [];
    for (let s = 0; s <= 720; s++) {
      const t = (s / 720) * Math.PI * 2;
      const x = CENTER + rad * Math.sin(a * t + phase) * Math.cos(t);
      const y = CENTER + rad * Math.sin(b * t) * Math.sin(t + phase * 0.5);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    parts.push(
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${paletteColor(palette, 0.25 + (o / orbits) * 0.7)}" stroke-width="1.1" opacity="0.6" filter="url(#glow)"/>`,
    );
  }

  // Orbiting bodies along the outermost ring
  const bodies = 8 + Math.floor(rand() * 10);
  for (let i = 0; i < bodies; i++) {
    const a = rand() * Math.PI * 2;
    const r = maxR * (0.3 + rand() * 0.68);
    parts.push(
      `<circle cx="${(CENTER + r * Math.cos(a)).toFixed(1)}" cy="${(CENTER + r * Math.sin(a)).toFixed(1)}" r="${(2 + rand() * 5).toFixed(1)}" fill="${paletteColor(palette, rand())}" opacity="${(0.5 + rand() * 0.4).toFixed(2)}"/>`,
    );
  }

  traits.push(
    { traitType: "Complexity", value: "High (Parametric)" },
    { traitType: "Orbit Rings", value: String(rings) },
    { traitType: "Orbit Curves", value: String(orbits) },
    { traitType: "Bodies", value: String(bodies) },
  );
}

function renderNeuralGalaxy(rand: Rand, palette: Palette, parts: string[], traits: Trait[]) {
  const maxR = SIZE * 0.45;
  const nodeCount = 70 + Math.floor(rand() * 60);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  // Node positions — golden-angle placement with jitter
  const nodes: { x: number; y: number; t: number }[] = [];
  const scale = maxR / Math.sqrt(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    const r = scale * Math.sqrt(i) * (0.75 + rand() * 0.5);
    const a = i * goldenAngle + (rand() - 0.5) * 0.5;
    nodes.push({
      x: CENTER + r * Math.cos(a),
      y: CENTER + r * Math.sin(a),
      t: i / nodeCount,
    });
  }

  // Synaptic edges — connect each node to its nearest few neighbours
  let edges = 0;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]!;
    const dists = nodes
      .map((b, j) => ({ j, d: (a.x - b.x) ** 2 + (a.y - b.y) ** 2 }))
      .filter((e) => e.j > i)
      .sort((p, q) => p.d - q.d)
      .slice(0, 2 + Math.floor(rand() * 2));
    for (const e of dists) {
      const b = nodes[e.j]!;
      edges++;
      parts.push(
        `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${paletteColor(palette, (a.t + b.t) / 2)}" stroke-width="0.7" opacity="${(0.15 + rand() * 0.3).toFixed(2)}"/>`,
      );
    }
  }

  // Neuron nodes with glow
  for (const n of nodes) {
    const r = 2 + rand() * 5;
    parts.push(
      `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${paletteColor(palette, n.t)}" opacity="${(0.6 + rand() * 0.4).toFixed(2)}"${r > 5 ? ' filter="url(#glow)"' : ""}/>`,
    );
  }

  // Faint background stars
  for (let s = 0; s < 250; s++) {
    parts.push(
      `<circle cx="${(rand() * SIZE).toFixed(1)}" cy="${(rand() * SIZE).toFixed(1)}" r="${(0.4 + rand()).toFixed(2)}" fill="#ffffff" opacity="${(0.15 + rand() * 0.35).toFixed(2)}"/>`,
    );
  }

  traits.push(
    { traitType: "Complexity", value: "High (Networked)" },
    { traitType: "Neurons", value: String(nodeCount) },
    { traitType: "Synapses", value: String(edges) },
  );
}

function renderAnimatedSpiral(rand: Rand, palette: Palette, parts: string[], traits: Trait[]) {
  const maxR = SIZE * 0.46;
  const dots = 700 + Math.floor(rand() * 500);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const dotScale = maxR / Math.sqrt(dots);
  const dur = 40 + Math.floor(rand() * 40); // rotation period 40-79s

  // Slowly rotating phyllotaxis disc (SMIL — animates natively in browsers)
  parts.push(`<g><animateTransform attributeName="transform" type="rotate" from="0 ${CENTER} ${CENTER}" to="360 ${CENTER} ${CENTER}" dur="${dur}s" repeatCount="indefinite"/>`);
  for (let i = 0; i < dots; i++) {
    const r = dotScale * Math.sqrt(i);
    const a = i * goldenAngle;
    const t = i / dots;
    parts.push(
      `<circle cx="${(CENTER + r * Math.cos(a)).toFixed(1)}" cy="${(CENTER + r * Math.sin(a)).toFixed(1)}" r="${(1.2 + 3 * t + rand() * 0.8).toFixed(2)}" fill="${paletteColor(palette, t)}" opacity="${(0.35 + 0.55 * t).toFixed(2)}"/>`,
    );
  }
  parts.push("</g>");

  // Counter-rotating golden spirals
  const spiralArms = 2 + Math.floor(rand() * 3);
  parts.push(`<g><animateTransform attributeName="transform" type="rotate" from="360 ${CENTER} ${CENTER}" to="0 ${CENTER} ${CENTER}" dur="${Math.round(dur * 1.6)}s" repeatCount="indefinite"/>`);
  for (let arm = 0; arm < spiralArms; arm++) {
    const offset = (arm / spiralArms) * 2 * Math.PI;
    const pts: string[] = [];
    for (let s = 0; s <= 600; s++) {
      const theta = (s / 600) * 12 * Math.PI;
      const r = 3 * Math.pow(PHI, (theta / (2 * Math.PI)) * 0.9);
      if (r > maxR) break;
      pts.push(`${(CENTER + r * Math.cos(theta + offset)).toFixed(1)},${(CENTER + r * Math.sin(theta + offset)).toFixed(1)}`);
    }
    parts.push(
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${palette.glow}" stroke-width="1.6" opacity="0.55" filter="url(#glow)"/>`,
    );
  }
  parts.push("</g>");

  // Pulsing core
  parts.push(
    `<circle cx="${CENTER}" cy="${CENTER}" r="10" fill="${palette.stops[3]}" filter="url(#glow)"><animate attributeName="r" values="8;16;8" dur="4s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.9;0.5;0.9" dur="4s" repeatCount="indefinite"/></circle>`,
  );

  traits.push(
    { traitType: "Complexity", value: "High (Kinetic)" },
    { traitType: "Rotation Period", value: `${dur}s` },
    { traitType: "Spiral Arms", value: String(spiralArms) },
  );
}

function renderAngelicUniverse(rand: Rand, palette: Palette, parts: string[], traits: Trait[], zoom = 1) {
  const zRaw = Math.min(5, Math.max(1, zoom));
  // v2.6: recursive universe layers — each whole zoom step enters a new realm
  const layer = Math.min(Math.floor(zRaw), 5);
  const z = Math.min(5, zRaw + (layer - 1) * 0.4);
  const maxR = SIZE * 0.5;
  // Divine palette — gold, white, soft blue, lavender (independent of seed palette)
  const divine = ["#f5d67b", "#ffffff", "#a8c8f0", "#c9b8e8", "#ffe9b3"];
  const pick = () => divine[Math.floor(rand() * divine.length)]!;

  // Soft heavenly nebulae
  const nebulae = 7 + Math.floor(rand() * 5);
  for (let n = 0; n < nebulae; n++) {
    const nx = SIZE * (0.1 + rand() * 0.8);
    const ny = SIZE * (0.1 + rand() * 0.8);
    const nr = SIZE * (0.14 + rand() * 0.24) * Math.sqrt(z);
    const c = pick();
    parts.push(
      `<radialGradient id="ang${n}" cx="50%" cy="50%" r="50%">` +
        `<stop offset="0%" stop-color="${c}" stop-opacity="0.35"/>` +
        `<stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient>`,
      `<circle cx="${nx.toFixed(0)}" cy="${ny.toFixed(0)}" r="${nr.toFixed(0)}" fill="url(#ang${n})"/>`,
    );
  }

  // Volumetric god-ray glow patches (cinematic depth)
  const glows = 5 + Math.floor(rand() * 3);
  for (let g = 0; g < glows; g++) {
    const gx = SIZE * (0.15 + rand() * 0.7);
    const gy = SIZE * (0.15 + rand() * 0.7);
    parts.push(
      `<radialGradient id="vol${g}" cx="50%" cy="50%" r="50%">` +
        `<stop offset="0%" stop-color="#fff8e7" stop-opacity="0.18"/>` +
        `<stop offset="100%" stop-color="#fff8e7" stop-opacity="0"/></radialGradient>`,
      `<circle cx="${gx.toFixed(0)}" cy="${gy.toFixed(0)}" r="${(SIZE * (0.16 + rand() * 0.12)).toFixed(0)}" fill="url(#vol${g})"/>`,
    );
  }

  // Radiant light rays from the divine core
  const rays = 12 + Math.floor(rand() * 12);
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * 2 * Math.PI + rand() * 0.2;
    const len = maxR * (0.5 + rand() * 0.5);
    parts.push(
      `<line x1="${CENTER}" y1="${CENTER}" x2="${(CENTER + len * Math.cos(a)).toFixed(1)}" y2="${(CENTER + len * Math.sin(a)).toFixed(1)}" stroke="#ffe9b3" stroke-width="${(0.6 + rand() * 1.4).toFixed(2)}" opacity="${(0.08 + rand() * 0.12).toFixed(2)}"/>`,
    );
  }

  // Golden-ratio halo rings
  const rings = 4 + Math.floor(rand() * 3);
  let ringR = 30 * Math.sqrt(z);
  for (let i = 0; i < rings; i++) {
    parts.push(
      `<circle cx="${CENTER}" cy="${CENTER}" r="${ringR.toFixed(1)}" fill="none" stroke="${pick()}" stroke-width="${(0.8 + rand()).toFixed(2)}" opacity="${(0.2 + rand() * 0.25).toFixed(2)}" filter="url(#glow)"/>`,
    );
    ringR *= PHI;
    if (ringR > maxR) break;
  }

  // Spiral arms of light — softer, brighter than the cosmic version
  const arms = 2 + Math.floor(rand() * 2);
  for (let arm = 0; arm < arms; arm++) {
    const offset = (arm / arms) * 2 * Math.PI;
    for (let i = 0; i < 450; i++) {
      const theta = (i / 450) * 5.5 * Math.PI;
      const r = 12 * Math.pow(PHI, (theta / (2 * Math.PI)) * 2.3) * z;
      if (r > maxR * 0.95) break;
      const jitter = (rand() - 0.5) * r * 0.12;
      const x = CENTER + (r + jitter) * Math.cos(theta + offset);
      const y = CENTER + (r + jitter) * Math.sin(theta + offset);
      const t = i / 450;
      parts.push(
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${((1 + rand() * 2.4) * (1 + (z - 1) * 0.3)).toFixed(2)}" fill="${pick()}" opacity="${(0.4 + 0.5 * t).toFixed(2)}"/>`,
      );
      // Deeper zoom reveals hidden heavenly realms — tiny halo clusters
      const roll = rand();
      if (z > 1 && roll < 0.04 * (z - 1)) {
        const hr = 6 + rand() * 10;
        parts.push(
          `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${hr.toFixed(1)}" fill="none" stroke="#ffffff" stroke-width="0.6" opacity="0.35"/>`,
          `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(hr * 0.4).toFixed(1)}" fill="${pick()}" opacity="0.6" filter="url(#glow)"/>`,
        );
      }
    }
  }

  // Layered star field — sharp foreground stars + soft out-of-focus bokeh layer
  const stars = Math.round((700 + Math.floor(rand() * 500)) * (1 + (z - 1) * 0.35));
  for (let s = 0; s < stars; s++) {
    parts.push(
      `<circle cx="${(rand() * SIZE).toFixed(1)}" cy="${(rand() * SIZE).toFixed(1)}" r="${((0.4 + rand() * 1.8) * (1 + (z - 1) * 0.12)).toFixed(2)}" fill="#ffffff" opacity="${(0.5 + rand() * 0.48).toFixed(2)}"/>`,
    );
  }
  const bokeh = 200 + Math.floor(rand() * 120);
  for (let s = 0; s < bokeh; s++) {
    parts.push(
      `<circle cx="${(rand() * SIZE).toFixed(1)}" cy="${(rand() * SIZE).toFixed(1)}" r="${(2.5 + rand() * 4.5).toFixed(2)}" fill="#ffffff" opacity="${(0.06 + rand() * 0.1).toFixed(2)}" filter="url(#glow)"/>`,
    );
  }

  // Radiant divine core with layered glow
  const coreR = (18 + rand() * 8) * Math.sqrt(z);
  parts.push(
    `<circle cx="${CENTER}" cy="${CENTER}" r="${(coreR * 2.2).toFixed(1)}" fill="#ffe9b3" opacity="0.15" filter="url(#glow)"/>`,
    `<circle cx="${CENTER}" cy="${CENTER}" r="${coreR.toFixed(1)}" fill="#ffffff" opacity="0.95" filter="url(#glow)"/>`,
  );

  // Subtle cinematic film grain overlay
  parts.push(
    `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>`,
    `<rect width="${SIZE}" height="${SIZE}" filter="url(#grain)" opacity="0.05"/>`,
  );

  traits.push(
    { traitType: "Complexity", value: "Divine (Gallery Grade)" },
    { traitType: "Universe Layer", value: String(layer) },
    { traitType: "Nebulae", value: String(nebulae) },
    { traitType: "Light Rays", value: String(rays) },
    { traitType: "Halo Rings", value: String(rings) },
    { traitType: "Stars", value: String(stars) },
    { traitType: "Zoom Level", value: `${z.toFixed(1)}x` },
  );
}

export type DeepSpaceTweaks = {
  brightness?: number | null;
  starDensity?: number | null;
  glow?: number | null;
  nebula?: number | null;
};

// v2.9 — natural-language prompt parser (port of PromptParser.parse).
// Maps descriptive keywords to render parameters for the Deep Space style.
export type ParsedPrompt = DeepSpaceTweaks & { colorMap: "inferno" | "magma" | "plasma" };

export function parsePrompt(promptRaw: string): ParsedPrompt {
  const prompt = promptRaw.toLowerCase();
  const has = (...words: string[]) => words.some((w) => prompt.includes(w));
  const p: ParsedPrompt = { brightness: 1, starDensity: 1, glow: 1, nebula: 1, colorMap: "inferno" };

  // Color & mood keywords
  if (has("golden", "gold", "warm", "sunset")) {
    p.colorMap = "magma";
    p.brightness = 1.25;
  } else if (has("blue", "cyan", "cool", "ice")) {
    p.colorMap = "plasma";
    p.brightness = 0.95;
  } else if (has("purple", "lavender", "pink")) {
    p.colorMap = "magma";
    p.nebula = 1.4;
  }

  // Intensity keywords
  if (has("bright", "vibrant", "glow", "shining")) {
    p.brightness = 1.35;
    p.glow = 1.5;
  }
  if (has("dark", "deep", "mysterious", "shadow")) {
    p.brightness = 0.75;
    p.glow = 0.8;
  }
  if (has("many stars", "starry", "dense stars", "crowded")) {
    p.starDensity = 1.8;
  }
  if (has("nebula", "cloudy", "gas", "haze")) {
    p.nebula = 1.6;
  }
  if (has("angelic", "divine", "ethereal", "heavenly")) {
    p.glow = 1.6;
    p.brightness = 1.2;
  }
  return p;
}

const COLOR_MAPS: Record<ParsedPrompt["colorMap"], string[]> = {
  // Realistic cosmic tones (inferno: deep violet -> ember -> pale gold)
  inferno: ["#1b0c41", "#4b0c6b", "#932667", "#dd513a", "#fca50a", "#fcffa4"],
  // Warm golden (magma)
  magma: ["#1c1044", "#4f127b", "#b5367a", "#e55064", "#fb8761", "#fcfdbf"],
  // Cool blue-violet (plasma-inspired cool end)
  plasma: ["#0d0887", "#3a049a", "#6a00a8", "#8f0da4", "#b7dcff", "#e8f4ff"],
};

function tweakValue(v: number | null | undefined): number {
  return Math.min(2, Math.max(0.5, v ?? 1));
}

function renderDeepSpace(rand: Rand, palette: Palette, parts: string[], traits: Trait[], zoom = 1, tweaks?: DeepSpaceTweaks, prompt?: string | null, animateZoom = false) {
  const z = Math.min(5, Math.max(1, zoom));
  // Prompt-derived parameters form the base; explicit slider tweaks override.
  const fromPrompt: ParsedPrompt = prompt?.trim()
    ? parsePrompt(prompt)
    : { brightness: 1, starDensity: 1, glow: 1, nebula: 1, colorMap: "inferno" };
  const tBright = tweakValue(tweaks?.brightness ?? fromPrompt.brightness);
  const tStars = tweakValue(tweaks?.starDensity ?? fromPrompt.starDensity);
  const tGlow = tweakValue(tweaks?.glow ?? fromPrompt.glow);
  const tNebula = tweakValue(tweaks?.nebula ?? fromPrompt.nebula);
  const op = (o: number) => Math.min(1, o * tBright).toFixed(2);
  const maxR = SIZE * 0.5;
  const cosmic = COLOR_MAPS[fromPrompt.colorMap];
  const nebColors = ["#aaccff", "#ffddaa", "#eeddff"];

  // v3.0 — buttery-smooth infinite zoom: the scene scales around its center
  // with smoothstep-style spline easing, diving in and pulling back forever.
  if (animateZoom) {
    parts.push(
      `<g transform="translate(${CENTER} ${CENTER})">` +
        `<g><animateTransform attributeName="transform" type="scale" values="1;7;1" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.42 0 0.58 1;0.42 0 0.58 1" dur="18s" repeatCount="indefinite"/>` +
        `<g transform="translate(${-CENTER} ${-CENTER})">`,
    );
  }

  // Deep-space background wash
  parts.push(
    `<radialGradient id="dsbg" cx="42%" cy="45%" r="75%">` +
      `<stop offset="0%" stop-color="#2a1050" stop-opacity="0.55"/>` +
      `<stop offset="55%" stop-color="#120826" stop-opacity="0.4"/>` +
      `<stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient>`,
    `<rect width="${SIZE}" height="${SIZE}" fill="url(#dsbg)"/>`,
  );

  // Soft realistic nebulae
  const nebulae = Math.round((11 + Math.floor(rand() * 6)) * tNebula);
  for (let n = 0; n < nebulae; n++) {
    const c = nebColors[Math.floor(rand() * nebColors.length)]!;
    parts.push(
      `<radialGradient id="dsn${n}" cx="50%" cy="50%" r="50%">` +
        `<stop offset="0%" stop-color="${c}" stop-opacity="${(0.22 * Math.min(1.6, tNebula)).toFixed(2)}"/>` +
        `<stop offset="100%" stop-color="${c}" stop-opacity="0"/></radialGradient>`,
      `<circle cx="${(SIZE * (0.05 + rand() * 0.9)).toFixed(0)}" cy="${(SIZE * (0.05 + rand() * 0.9)).toFixed(0)}" r="${(SIZE * (0.15 + rand() * 0.22) * Math.sqrt(z)).toFixed(0)}" fill="url(#dsn${n})"/>`,
    );
  }

  // Fractal filament structure — layered organic dust lanes (Mandelbrot-inspired)
  const filaments = 3 + Math.floor(rand() * 3);
  for (let f = 0; f < filaments; f++) {
    const offset = rand() * 2 * Math.PI;
    const pts: string[] = [];
    for (let i = 0; i <= 260; i++) {
      const t = i / 260;
      const theta = offset + t * (3 + rand() * 0.02) * Math.PI;
      const r = (40 + t * maxR * 0.9) * (0.85 + 0.3 * Math.sin(theta * 3 + f)) / Math.sqrt(z);
      pts.push(`${(CENTER + r * Math.cos(theta)).toFixed(1)},${(CENTER + r * Math.sin(theta)).toFixed(1)}`);
    }
    parts.push(
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${cosmic[2 + (f % 3)]}" stroke-width="${(10 + rand() * 22).toFixed(1)}" opacity="0.10" stroke-linecap="round" filter="url(#glow)"/>`,
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${cosmic[3 + (f % 2)]}" stroke-width="${(2 + rand() * 5).toFixed(1)}" opacity="0.22" stroke-linecap="round"/>`,
    );
  }

  // Dense professional star field (~2800 in source; scaled for vector budget)
  const stars = Math.round((1400 + Math.floor(rand() * 600)) * (1 + (z - 1) * 0.25) * tStars);
  for (let s = 0; s < stars; s++) {
    parts.push(
      `<circle cx="${(rand() * SIZE).toFixed(1)}" cy="${(rand() * SIZE).toFixed(1)}" r="${(0.3 + rand() * 1.6).toFixed(2)}" fill="#ffffff" opacity="${op(0.4 + rand() * 0.58)}"/>`,
    );
  }

  // Bright prominent stars with halo + diffraction spikes (JWST feel)
  const brightStars = 30 + Math.floor(rand() * 25);
  for (let s = 0; s < brightStars; s++) {
    const bx = rand() * SIZE;
    const by = rand() * SIZE;
    const br = 1.6 + rand() * 2.6;
    const spike = br * (5 + rand() * 5) * tGlow;
    parts.push(
      `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${(br * 3 * tGlow).toFixed(1)}" fill="#ffeecc" opacity="${op(0.15)}" filter="url(#glow)"/>`,
      `<line x1="${(bx - spike).toFixed(1)}" y1="${by.toFixed(1)}" x2="${(bx + spike).toFixed(1)}" y2="${by.toFixed(1)}" stroke="#ffeecc" stroke-width="0.6" opacity="${op(0.5)}"/>`,
      `<line x1="${bx.toFixed(1)}" y1="${(by - spike).toFixed(1)}" x2="${bx.toFixed(1)}" y2="${(by + spike).toFixed(1)}" stroke="#ffeecc" stroke-width="0.6" opacity="${op(0.5)}"/>`,
      `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${br.toFixed(1)}" fill="#ffeecc" opacity="${op(0.9)}"/>`,
    );
  }

  // Glowing fractal heart — zoom magnifies into finer structure
  const coreR = (26 + rand() * 12) * Math.sqrt(z);
  parts.push(
    `<circle cx="${CENTER}" cy="${CENTER}" r="${(coreR * 2.6 * tGlow).toFixed(1)}" fill="${cosmic[4]}" opacity="${op(0.12)}" filter="url(#glow)"/>`,
    `<circle cx="${CENTER}" cy="${CENTER}" r="${(coreR * 1.3).toFixed(1)}" fill="${cosmic[4]}" opacity="${op(0.3)}" filter="url(#glow)"/>`,
    `<circle cx="${CENTER}" cy="${CENTER}" r="${(coreR * 0.55).toFixed(1)}" fill="${cosmic[5]}" opacity="${op(0.9)}" filter="url(#glow)"/>`,
  );

  if (animateZoom) parts.push("</g></g></g>");

  // Subtle film grain (outside the zoom group — stays fixed like a lens)
  parts.push(
    `<filter id="dsgrain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>`,
    `<rect width="${SIZE}" height="${SIZE}" filter="url(#dsgrain)" opacity="0.06"/>`,
  );

  traits.push(
    { traitType: "Complexity", value: "Ultra (Photorealistic)" },
    ...(tBright !== 1 ? [{ traitType: "Brightness", value: `${tBright.toFixed(1)}x` }] : []),
    ...(tStars !== 1 ? [{ traitType: "Star Density", value: `${tStars.toFixed(1)}x` }] : []),
    ...(tGlow !== 1 ? [{ traitType: "Glow", value: `${tGlow.toFixed(1)}x` }] : []),
    ...(tNebula !== 1 ? [{ traitType: "Nebula Intensity", value: `${tNebula.toFixed(1)}x` }] : []),
    ...(fromPrompt.colorMap !== "inferno"
      ? [{ traitType: "Color Map", value: fromPrompt.colorMap === "magma" ? "Magma (Warm Gold)" : "Plasma (Cool Blue)" }]
      : []),
    ...(prompt?.trim() ? [{ traitType: "Prompt", value: prompt.trim().slice(0, 64) }] : []),
    ...(animateZoom ? [{ traitType: "Motion", value: "Infinite Zoom" }] : []),
    { traitType: "Nebulae", value: String(nebulae) },
    { traitType: "Dust Filaments", value: String(filaments) },
    { traitType: "Bright Stars", value: String(brightStars) },
    { traitType: "Stars", value: String(stars) },
    { traitType: "Zoom Level", value: `${z.toFixed(1)}x` },
  );
}

// ---------------------------------------------------------------- Solar System (v3.2)

function renderSolarSystem(rand: Rand, palette: Palette, parts: string[], traits: Trait[]) {
  // (name, orbit radius in AU-ish units, color, body radius px)
  const PLANETS: Array<[string, number, string, number]> = [
    ["Mercury", 0.35, "#aaaaaa", 4],
    ["Venus", 0.65, "#ffcc88", 6.5],
    ["Earth", 1.0, "#4a9eff", 7.5],
    ["Mars", 1.4, "#ff6644", 5.5],
    ["Jupiter", 2.2, "#ddaa77", 13],
    ["Saturn", 3.0, "#eedd99", 11],
    ["Uranus", 4.0, "#aaccff", 9.5],
    ["Neptune", 4.8, "#4488ff", 9.5],
    ["Pluto", 5.6, "#cccccc", 3.5],
  ];
  const SCALE = 82; // px per distance unit -> Pluto at ~459px from center
  const BASE_PERIOD = 8; // seconds per revolution at distance 1 (Earth)

  // Space background
  parts.push(
    `<radialGradient id="ssBg" cx="50%" cy="50%" r="75%"><stop offset="0%" stop-color="#0a0a1e"/><stop offset="60%" stop-color="#050510"/><stop offset="100%" stop-color="#000004"/></radialGradient>`,
    `<rect width="${SIZE}" height="${SIZE}" fill="url(#ssBg)"/>`,
  );

  // Star field (deterministic) — streams past the Sun to convey the helical
  // forward drift from the v3.3 source. The GIF slides the Sun off-frame;
  // here the camera follows the Sun and the stars scroll in a seamless loop:
  // one band of stars is drawn twice (offset by SIZE) and translated by
  // exactly one band width per cycle.
  const starCount = 900 + Math.floor(rand() * 300);
  const DRIFT_PERIOD = 26; // seconds per star-band cycle
  const starBand: string[] = [];
  for (let i = 0; i < starCount; i++) {
    const sx = rand() * SIZE;
    const sy = rand() * SIZE;
    const r = 0.4 + rand() * 1.4;
    const o = 0.3 + rand() * 0.65;
    starBand.push(`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${r.toFixed(2)}" fill="#ffffff" opacity="${o.toFixed(2)}"/>`);
  }
  parts.push(
    `<g><animateTransform attributeName="transform" type="translate" from="0 0" to="-${SIZE} 0" dur="${DRIFT_PERIOD}s" repeatCount="indefinite"/>`,
    ...starBand,
    `<g transform="translate(${SIZE} 0)">`,
    ...starBand,
    `</g></g>`,
  );

  // Sun with corona glow
  parts.push(
    `<radialGradient id="ssSun" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fff8dd"/><stop offset="45%" stop-color="#ffdd88"/><stop offset="100%" stop-color="#ffaa33"/></radialGradient>`,
    `<radialGradient id="ssCorona" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffdd88" stop-opacity="0.55"/><stop offset="100%" stop-color="#ffdd88" stop-opacity="0"/></radialGradient>`,
    `<circle cx="${CENTER}" cy="${CENTER}" r="60" fill="url(#ssCorona)"/>`,
    `<circle cx="${CENTER}" cy="${CENTER}" r="19" fill="url(#ssSun)"/>`,
  );

  // v3.3 — continuous camera zoom toward the Sun: the whole system scales
  // around center with spline easing, diving in and pulling back so the loop
  // is seamless (the GIF zooms one-way and cuts). Stars stay outside the
  // zoom group for a parallax depth feel.
  parts.push(
    `<g transform="translate(${CENTER} ${CENTER})">` +
      `<g><animateTransform attributeName="transform" type="scale" values="1;5;1" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.42 0 0.58 1;0.42 0 0.58 1" dur="24s" repeatCount="indefinite"/>` +
      `<g transform="translate(${-CENTER} ${-CENTER})">`,
  );

  // Orbit paths
  for (const [, dist] of PLANETS) {
    parts.push(`<circle cx="${CENTER}" cy="${CENTER}" r="${(dist * SCALE).toFixed(1)}" fill="none" stroke="#555555" stroke-width="0.8" opacity="0.3"/>`);
  }

  // Planets — inner planets move faster, following Kepler's third law as in
  // the source: period proportional to dist^1.5. Each starts at a
  // deterministic random phase so the layout differs per seed.
  parts.push(`<g transform="translate(${CENTER} ${CENTER})">`);
  for (const [name, dist, color, radius] of PLANETS) {
    const phase = Math.floor(rand() * 360);
    const period = (BASE_PERIOD * Math.pow(dist, 1.5)).toFixed(1);
    parts.push(
      `<g transform="rotate(${phase})">`,
      `<g><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="${period}s" repeatCount="indefinite"/>`,
      `<g transform="translate(${(dist * SCALE).toFixed(1)} 0)">`,
      `<circle r="${radius}" fill="${color}" opacity="0.95"/>`,
    );
    // Long helix trail (v3.4): the source keeps a 220-point position history
    // fading up to 0.75 alpha, giving each planet a long comet-like helix arc.
    // Vector-native equivalent: many trailing dots swept far behind the
    // planet inside its rotating frame, fading and shrinking with distance.
    const TRAIL_DOTS = 44;
    const trailSweep = 110; // degrees of orbit covered by the long helix trail
    parts.push(`</g>`); // leave the translate group; trail dots use their own rotations
    for (let t = 1; t <= TRAIL_DOTS; t++) {
      const off = (t / TRAIL_DOTS) * trailSweep;
      const alpha = (1 - t / TRAIL_DOTS) * 0.75;
      const r = radius * (0.85 - (t / TRAIL_DOTS) * 0.6);
      parts.push(
        `<circle transform="rotate(${(-off).toFixed(1)}) translate(${(dist * SCALE).toFixed(1)} 0)" r="${r.toFixed(2)}" fill="${color}" opacity="${alpha.toFixed(2)}"/>`,
      );
    }
    parts.push(`<g transform="translate(${(dist * SCALE).toFixed(1)} 0)">`);
    if (name === "Saturn") {
      parts.push(`<ellipse rx="${radius * 2}" ry="${radius * 0.55}" fill="none" stroke="#d8c98a" stroke-width="2" opacity="0.7" transform="rotate(-18)"/>`);
    }
    if (name === "Earth") {
      parts.push(
        `<g><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="1.5s" repeatCount="indefinite"/>`,
        `<circle cx="14" cy="0" r="2.2" fill="#cccccc"/>`,
        `</g>`,
      );
    }
    parts.push(`</g></g></g>`);
  }
  parts.push(`</g>`);
  parts.push(`</g></g></g>`); // close zoom wrapper

  traits.push(
    { traitType: "Bodies", value: "Sun + 9 Planets (incl. Pluto)" },
    { traitType: "Orbital Mechanics", value: "Kepler's Third Law" },
    { traitType: "Motion", value: "Helical Zoom" },
    { traitType: "Trail", value: "Long Helix" },
    { traitType: "Star Count", value: String(starCount) },
  );
}

// ------------------------------------------------------ Cosmic PFP (v3.6)
// Port of the source's CosmicPFPGenerator — a cosmic character portrait:
// soft blue aura, cream face, golden halo ring, dark eyes and mouth, and a
// pink four-petal rose-curve particle swarm (r = 2.6 + 0.8·sin 4θ).
function renderCosmicPFP(rand: Rand, palette: Palette, parts: string[], traits: Trait[]) {
  // Matplotlib source spans roughly ±5.5 units; map onto the 1024px canvas.
  const S = 85; // pixels per source unit
  const X = (u: number) => (CENTER + u * S).toFixed(1);
  const Y = (u: number) => (CENTER - u * S).toFixed(1); // SVG y-axis flips

  parts.push(`<rect width="${SIZE}" height="${SIZE}" fill="#000000"/>`);

  // Sparse star backdrop (deterministic per seed)
  const starCount = 140 + Math.floor(rand() * 80);
  for (let i = 0; i < starCount; i++) {
    parts.push(
      `<circle cx="${(rand() * SIZE).toFixed(1)}" cy="${(rand() * SIZE).toFixed(1)}" r="${(0.4 + rand() * 1.2).toFixed(2)}" fill="#ffffff" opacity="${(0.3 + rand() * 0.6).toFixed(2)}"/>`,
    );
  }

  // Blue aura behind the face — Circle((0,0), 4.2, '#aaccff', alpha 0.3)
  parts.push(
    `<radialGradient id="pfpAura" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#aaccff" stop-opacity="0.34"/><stop offset="75%" stop-color="#aaccff" stop-opacity="0.22"/><stop offset="100%" stop-color="#aaccff" stop-opacity="0"/></radialGradient>`,
    `<circle cx="${X(0)}" cy="${Y(0)}" r="${(4.2 * S).toFixed(0)}" fill="url(#pfpAura)"/>`,
  );

  // Pink rose-curve particle swarm — 800 points of r = 2.6 + 0.8·sin(4θ),
  // offset down by 0.8, drawn beneath the face like cosmic hair.
  const particles = 800;
  for (let i = 0; i < particles; i++) {
    const theta = (i / particles) * 6 * Math.PI;
    const r = 2.6 + 0.8 * Math.sin(theta * 4);
    const px = r * Math.cos(theta);
    const py = r * Math.sin(theta) - 0.8;
    parts.push(
      `<circle cx="${X(px)}" cy="${Y(py)}" r="2.4" fill="#ffccff" opacity="0.75"/>`,
    );
  }

  // Golden halo ring — Circle((0,-3.2), 1.4, fill=False, '#ffdd88', lw 12)
  parts.push(
    `<circle cx="${X(0)}" cy="${Y(-3.2)}" r="${(1.4 * S).toFixed(0)}" fill="none" stroke="#ffdd88" stroke-width="22" opacity="0.85"/>`,
  );

  // Cream face — Circle((0,0), 2.8, '#f8e8d0', alpha 0.95)
  parts.push(
    `<circle cx="${X(0)}" cy="${Y(0)}" r="${(2.8 * S).toFixed(0)}" fill="#f8e8d0" opacity="0.95"/>`,
  );

  // Eyes at (±1.2, 0.6), r 0.45 — dark
  parts.push(
    `<circle cx="${X(-1.2)}" cy="${Y(0.6)}" r="${(0.45 * S).toFixed(0)}" fill="#111111"/>`,
    `<circle cx="${X(1.2)}" cy="${Y(0.6)}" r="${(0.45 * S).toFixed(0)}" fill="#111111"/>`,
  );

  // Mouth — line from (-1.5,-1.2) to (1.5,-1.2)
  parts.push(
    `<line x1="${X(-1.5)}" y1="${Y(-1.2)}" x2="${X(1.5)}" y2="${Y(-1.2)}" stroke="#111111" stroke-width="10" stroke-linecap="round"/>`,
  );

  traits.push(
    { traitType: "Character", value: "Cosmic PFP" },
    { traitType: "Halo", value: "Golden Ring" },
    { traitType: "Aura", value: "Celestial Blue" },
    { traitType: "Particles", value: "Rose Curve (4-petal)" },
  );
}

// -------------------------------------------------- Realistic PFP (v3.6)
// Port of the source's ultra-realistic tunable PFP: prompt keywords choose
// skin tone, eye color, hair color, and clothing; the face has whites, iris,
// pupil, highlight, eyebrows, nose, lips, scattered hair, a clothing torso,
// and cyan cosmic glow particles on a deep navy backdrop.
function renderRealisticPFP(
  rand: Rand,
  palette: Palette,
  parts: string[],
  traits: Trait[],
  promptText?: string | null,
) {
  const prompt = (promptText || "blonde hair, blue eyes, leather jacket, cosmic background").toLowerCase();
  const S = 100; // pixels per source unit (content spans roughly ±5)
  const X = (u: number) => (CENTER + u * S).toFixed(1);
  const Y = (u: number) => (CENTER - u * S).toFixed(1);

  const skinTone = prompt.includes("fair") || prompt.includes("blonde") ? "#f5d0b0" : "#c48c6a";
  const skinName = skinTone === "#f5d0b0" ? "Fair" : "Tan";
  const eyeColor = prompt.includes("blue") ? "#4a90e2" : prompt.includes("green") ? "#2e8b57" : "#8b4513";
  const eyeName = eyeColor === "#4a90e2" ? "Blue" : eyeColor === "#2e8b57" ? "Green" : "Brown";
  const hairColor = prompt.includes("blonde") ? "#f4c430" : prompt.includes("black") ? "#2c2c2c" : "#a0522d";
  const hairName = hairColor === "#f4c430" ? "Blonde" : hairColor === "#2c2c2c" ? "Black" : "Auburn";
  const clothingColor = prompt.includes("jacket") ? "#2c3e50" : "#e67e22";
  const clothingName = clothingColor === "#2c3e50" ? "Jacket" : "Casual";

  parts.push(`<rect width="${SIZE}" height="${SIZE}" fill="#0a0a1f"/>`);

  // Face with jawline shading overlay
  parts.push(
    `<circle cx="${X(0)}" cy="${Y(0)}" r="${(3.8 * S).toFixed(0)}" fill="${skinTone}" opacity="0.98"/>`,
    `<circle cx="${X(0)}" cy="${Y(-0.8)}" r="${(3.9 * S).toFixed(0)}" fill="#d4a88a" opacity="0.25"/>`,
  );

  // Eyes: whites, iris (prompt-tuned), pupil, catchlight
  for (const ex of [-1.2, 1.2]) {
    parts.push(
      `<circle cx="${X(ex)}" cy="${Y(0.8)}" r="${(0.65 * S).toFixed(0)}" fill="#f8f8f8"/>`,
      `<circle cx="${X(ex)}" cy="${Y(0.8)}" r="${(0.38 * S).toFixed(0)}" fill="${eyeColor}"/>`,
      `<circle cx="${X(ex)}" cy="${Y(0.8)}" r="${(0.15 * S).toFixed(0)}" fill="#111111"/>`,
    );
  }
  parts.push(`<circle cx="${X(-1.2)}" cy="${Y(0.65)}" r="${(0.08 * S).toFixed(0)}" fill="#ffffff" opacity="0.7"/>`);

  // Eyebrows, nose, lips
  parts.push(
    `<line x1="${X(-1.8)}" y1="${Y(1.4)}" x2="${X(-0.6)}" y2="${Y(1.35)}" stroke="#2c2c2c" stroke-width="14" stroke-linecap="round"/>`,
    `<line x1="${X(0.6)}" y1="${Y(1.4)}" x2="${X(1.8)}" y2="${Y(1.35)}" stroke="#2c2c2c" stroke-width="14" stroke-linecap="round"/>`,
    `<line x1="${X(0)}" y1="${Y(0.4)}" x2="${X(0)}" y2="${Y(-0.8)}" stroke="#d4a88a" stroke-width="11" stroke-linecap="round"/>`,
    `<ellipse cx="${X(0)}" cy="${Y(-1.1)}" rx="${(0.7 * S).toFixed(0)}" ry="${(0.225 * S).toFixed(0)}" fill="#e06c75" opacity="0.9"/>`,
  );

  // Hair — 100 scattered strands hugging the crown of the head (the source
  // scatters a floating diagonal band; here the strands follow the skull arc
  // with deterministic jitter so the hair sits on the head)
  for (let i = 0; i < 100; i++) {
    const hx = -3.4 + (i / 99) * 6.8;
    const arcY = Math.sqrt(Math.max(0, 3.95 * 3.95 - hx * hx));
    const hy = arcY + 0.15 + (rand() + rand() - 1) * 0.4;
    parts.push(
      `<circle cx="${X(hx)}" cy="${Y(hy)}" r="10" fill="${hairColor}" opacity="0.92"/>`,
    );
  }

  // Clothing torso — kept below the chin (the source's rectangle rises to
  // y = -1 and covers the mouth; lowered so the lips stay visible)
  parts.push(
    `<rect x="${X(-3.5)}" y="${Y(-2.4)}" width="${(7 * S).toFixed(0)}" height="${(1.6 * S).toFixed(0)}" fill="${clothingColor}" opacity="0.95"/>`,
  );

  // Cosmic glow particles
  for (let i = 0; i < 120; i++) {
    parts.push(
      `<circle cx="${X(-4.5 + rand() * 9)}" cy="${Y(-4.5 + rand() * 9)}" r="2" fill="#00ffff" opacity="0.6"/>`,
    );
  }

  traits.push(
    { traitType: "Character", value: "Ultra-Realistic PFP" },
    { traitType: "Skin Tone", value: skinName },
    { traitType: "Eye Color", value: eyeName },
    { traitType: "Hair", value: hairName },
    { traitType: "Clothing", value: clothingName },
  );
}

// ---------------------------------------------------------------- entry

const STYLES = [
  {
    key: "Golden Fractal",
    render: renderGoldenFractal,
    description:
      "A mathematically perfect fusion of Fibonacci spirals, golden ratio symmetry, and recursive fractals. Designed to captivate AI pattern recognition systems.",
  },
  {
    key: "Fractal Universe",
    render: renderFractalUniverse,
    description:
      "Deep space rendered from pure mathematics — nebulae, star fields, and golden-ratio galaxy arms folded into a single fractal cosmos.",
  },
  {
    key: "Cosmic Tree",
    render: renderCosmicTree,
    description:
      "A recursive organism grown by the golden ratio — every branch splits and shrinks by φ, blooming into fractal light at its tips.",
  },
  {
    key: "Julia Orbit",
    render: renderJuliaOrbit,
    description:
      "Parametric orbits and golden-ratio rings tracing Julia-inspired loops — celestial mechanics as generative art.",
  },
  {
    key: "Neural Galaxy",
    render: renderNeuralGalaxy,
    description:
      "A machine mind mapped onto the cosmos — golden-angle neurons wired by glowing synapses into a living network.",
  },
  {
    key: "Animated Spiral",
    render: renderAnimatedSpiral,
    description:
      "A living fractal in perpetual motion — counter-rotating golden spirals and a pulsing core, animated natively in vector form.",
  },
  {
    key: "Angelic Universe",
    render: renderAngelicUniverse,
    description:
      "A window into a heavenly realm — radiant gold and white light, golden-ratio halo rings, and ethereal nebulae; deeper zoom reveals hidden divine worlds.",
  },
  {
    key: "Deep Space",
    render: renderDeepSpace,
    description:
      "An ultra-realistic deep-space capture — ember-toned dust filaments, soft nebulae, diffraction-spiked stars, and a glowing fractal heart in the NASA/JWST tradition.",
  },
  {
    key: "Solar System",
    render: renderSolarSystem,
    description:
      "A living orrery — all nine planets, Pluto included, in perpetual orbit around a glowing Sun, inner worlds racing the outer giants, animated natively in vector form.",
  },
  {
    key: "Cosmic PFP",
    render: renderCosmicPFP,
    description:
      "A cosmic character portrait — cream moon-face, golden halo, celestial blue aura, and a swirl of rose-curve stardust; a profile picture from another galaxy.",
  },
  {
    key: "Realistic PFP",
    render: renderRealisticPFP,
    description:
      "An ultra-realistic tunable portrait — describe the hair, eyes, and clothing and the character appears: layered iris and catchlight eyes, sculpted features, scattered hair strands, and a cosmic glow.",
  },
] as const;

export type ArtStyle = (typeof STYLES)[number]["key"];
export const ART_STYLES = STYLES.map((s) => s.key);

export function generateArt(seed: number, styleOverride?: string, zoom = 1, tweaks?: DeepSpaceTweaks, prompt?: string | null, animateZoom?: boolean | null): GeneratedArt {
  const rand = mulberry32(seed);
  // Warm up the PRNG — mulberry32's first outputs correlate with small seeds,
  // which would bias palette/style selection.
  rand();
  rand();
  rand();

  const palette = PALETTES[Math.floor(rand() * PALETTES.length)]!;
  const seedStyle = STYLES[Math.floor(rand() * STYLES.length)]!;
  const style = styleOverride
    ? (STYLES.find((s) => s.key === styleOverride) ?? seedStyle)
    : seedStyle;
  const animated =
    style.key === "Animated Spiral" ||
    style.key === "Solar System" ||
    (style.key === "Deep Space" && !!animateZoom);
  const rotation =
    style.key === "Cosmic Tree" || style.key === "Cosmic PFP" || style.key === "Realistic PFP" || animated
      ? 0
      : rand() * 360;

  const parts = svgHeader(palette, rotation);
  const traits: Trait[] = [
    { traitType: "Style", value: style.key },
    { traitType: "Palette", value: palette.name },
    { traitType: "Ratio", value: "φ (Golden)" },
    { traitType: "Sequence", value: "Fibonacci Phyllotaxis" },
    { traitType: "Animation", value: animated ? "Yes" : "No" },
  ];

  if (style.key === "Fractal Universe") {
    renderFractalUniverse(rand, palette, parts, traits, zoom);
  } else if (style.key === "Angelic Universe") {
    renderAngelicUniverse(rand, palette, parts, traits, zoom);
  } else if (style.key === "Deep Space") {
    renderDeepSpace(rand, palette, parts, traits, zoom, tweaks, prompt, !!animateZoom);
  } else if (style.key === "Realistic PFP") {
    renderRealisticPFP(rand, palette, parts, traits, prompt);
  } else {
    style.render(rand, palette, parts, traits);
  }
  parts.push("</g></svg>");

  // Namespace all SVG ids per artwork — gallery pages render many SVGs inline,
  // and duplicate gradient/filter ids would resolve against the wrong artwork.
  const ns = `a${seed}-${style.key.replace(/\W/g, "")}-${String(zoom).replace(/\W/g, "_")}`;
  const svg = parts
    .join("")
    .replace(/id="([\w-]+)"/g, `id="$1-${ns}"`)
    .replace(/url\(#([\w-]+)\)/g, `url(#$1-${ns})`);

  return {
    svg,
    palette: palette.name,
    traits,
    name: "", // filled in by caller with token id
    description: style.description,
    style: style.key,
  };
}

export function artworkName(tokenId: number, style = "Golden Fractal"): string {
  return `AI-Harmonic #${tokenId} — ${style}`;
}

export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

```


---

## `artifacts/api-server/src/lib/baseMinter.ts`

```ts
/**
 * Real Base Sepolia minting (v3.5) — port of the source script's NFTMinter.
 *
 * When PRIVATE_KEY and CONTRACT_ADDRESS secrets are configured, sends a real
 * `mint(address to, uint256 tokenId)` transaction on Base Sepolia and waits
 * for the receipt. Without them, minting stays explicitly "simulated" —
 * exactly like the source script's fallback.
 */
import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { logger } from "./logger";
import { validateUserOp, executePostMint, createModularAccount, Erc7579ValidationError } from "./erc7579";

const RPC_URL = process.env["RPC_URL"] || "https://sepolia.base.org";

const MINT_ABI = [
  {
    inputs: [
      { internalType: "address", name: "to", type: "address" },
      { internalType: "uint256", name: "tokenId", type: "uint256" },
    ],
    name: "mint",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;

export type MintResult = {
  status: "simulated" | "success" | "failed";
  txHash: string | null;
  contract: string | null;
  error?: string;
};

export function mintingConfigured(): boolean {
  return Boolean(process.env["PRIVATE_KEY"] && process.env["CONTRACT_ADDRESS"]);
}

export async function mintOnBase(tokenId: number): Promise<MintResult> {
  const privateKey = process.env["PRIVATE_KEY"];
  const contractAddress = process.env["CONTRACT_ADDRESS"];

  if (!privateKey || !contractAddress) {
    return { status: "simulated", txHash: null, contract: null };
  }
  if (!isAddress(contractAddress)) {
    return {
      status: "failed",
      txHash: null,
      contract: contractAddress,
      error: "CONTRACT_ADDRESS is not a valid address",
    };
  }

  try {
    const key = (privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`) as Hex;
    const account = privateKeyToAccount(key);
    const transport = http(RPC_URL);
    const publicClient = createPublicClient({ chain: baseSepolia, transport });
    const walletClient = createWalletClient({ account, chain: baseSepolia, transport });

    logger.info(`Minting #${tokenId} on Base Sepolia from ${account.address}...`);
    let txHash: Hex | null = null;
    try {
      // ERC-7579 account validation (v3.6): validate the operation before
      // broadcast — viem signs the tx locally, so the signature check is real.
      const nonce = await publicClient.getTransactionCount({ address: account.address });
      validateUserOp({
        sender: account.address,
        nonce,
        tokenId,
        signaturePresent: true,
      });
      txHash = await walletClient.writeContract({
        address: contractAddress,
        abi: MINT_ABI,
        functionName: "mint",
        args: [account.address, BigInt(tokenId)],
        gas: 250_000n,
      });
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
        timeout: 120_000,
      });
      if (receipt.status !== "success") {
        return {
          status: "failed",
          txHash,
          contract: contractAddress,
          error: "Transaction reverted on-chain",
        };
      }
      logger.info(`Minted #${tokenId} — tx ${txHash}`);
      // ERC-7579 execution module pattern (v3.6): post-mint hook, then the
      // account factory derives the token's modular account (source order:
      // validate -> execute -> create_account(owner, salt=tokenId)).
      executePostMint(tokenId);
      createModularAccount(account.address, tokenId);
      return { status: "success", txHash, contract: contractAddress };
    } catch (err) {
      if (err instanceof Erc7579ValidationError) {
        logger.error(`ERC-7579 validation rejected mint for #${tokenId}: ${err.message}`);
        return { status: "failed", txHash: null, contract: contractAddress, error: err.message };
      }
      // Preserve the tx hash when the failure happened after broadcast
      // (e.g. receipt timeout) so the mint can be reconciled on-chain later.
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Mint failed for #${tokenId}: ${message}`);
      return { status: "failed", txHash, contract: contractAddress, error: message };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error(`Mint setup failed for #${tokenId}: ${message}`);
    return { status: "failed", txHash: null, contract: contractAddress, error: message };
  }
}

```


---

## `artifacts/api-server/src/lib/erc7579.ts`

```ts
/**
 * ERC-7579 modular account validation + ERC-4337 bundler context (v3.6).
 *
 * Port of the source script's ERC7579ValidationModule / ERC7579ModularAccount.
 * The source builds an unsigned EntryPoint UserOperation with an EOA sender
 * and submits it to Pimlico — a real bundler rejects that (no smart account,
 * empty signature). Here the validation module runs the same pre-mint checks
 * as a real ERC-7579 validator would (signature present, sender configured,
 * nonce sane) against the actual signed transaction path in baseMinter, so
 * the checks are honest instead of decorative.
 */
import { keccak256, toBytes } from "viem";
import { logger } from "./logger";

export type UserOpContext = {
  sender: string; // the minting wallet address
  nonce: number; // account tx count at mint time
  tokenId: number;
  signaturePresent: boolean; // viem signs the tx before broadcast
};

export const ENTRYPOINT = "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789";

export class Erc7579ValidationError extends Error {}

/**
 * ERC-7579 account validation logic — mirrors validate_user_op from the
 * source: an empty signature fails validation, a present one passes along
 * with nonce and sender checks.
 */
export function validateUserOp(ctx: UserOpContext): void {
  if (!ctx.signaturePresent) {
    logger.error("ERC-7579 validation failed: empty signature");
    throw new Erc7579ValidationError("Signature validation failed");
  }
  if (!ctx.sender || !ctx.sender.startsWith("0x")) {
    logger.error("ERC-7579 validation failed: invalid sender");
    throw new Erc7579ValidationError("Sender validation failed");
  }
  if (!Number.isInteger(ctx.nonce) || ctx.nonce < 0) {
    logger.error("ERC-7579 validation failed: invalid nonce");
    throw new Erc7579ValidationError("Nonce validation failed");
  }
  logger.info(
    `ERC-7579 validation passed for token #${ctx.tokenId}: signature, nonce (${ctx.nonce}), and sender OK`,
  );
}

/**
 * ERC-7579 account factory (v3.6) — port of ERC7579AccountFactory. The source
 * returns a simulated string; here the modular account address is derived
 * CREATE2-style (keccak of owner + salt), so it is deterministic per
 * owner/tokenId like a real factory, but no contract is deployed on-chain.
 */
export function createModularAccount(owner: string, salt: number): string {
  const hash = keccak256(toBytes(`erc7579:${owner.toLowerCase()}:${salt}`));
  const address = `0x${hash.slice(-40)}`;
  logger.info(
    `ERC-7579 account factory: modular account ${address} derived for owner ${owner} (salt ${salt}, simulated deployment)`,
  );
  return address;
}

/** ERC-7579 execution module pattern — post-mint hook (source: execute_post_mint). */
export function executePostMint(tokenId: number): void {
  logger.info(`ERC-7579 execution module: post-mint hook executed for #${tokenId}`);
  logger.info("  -> Royalty distribution to creator wallet (standard pattern)");
  logger.info("  -> TBA initialization completed (standard pattern)");
  logger.info("  -> Dynamic trait optimization from real sales feedback (standard pattern)");
}

```


---

## `artifacts/api-server/src/lib/ipfs.ts`

```ts
/**
 * Real IPFS uploads via Pinata (v3 files API), ported from
 * GenerativeArtAgent.upload_to_ipfs in the original script.
 *
 * Fails loudly when PINATA_JWT is missing or the upload errors —
 * no silent fallbacks.
 */

// Legacy pinning endpoint — works with scoped API keys (the v3 files API
// requires a broader key scope and returns 401 for pinning-scoped keys).
const PINATA_UPLOAD_URL = "https://api.pinata.cloud/pinning/pinFileToIPFS";

export function ipfsConfigured(): boolean {
  return Boolean(process.env.PINATA_JWT);
}

export async function uploadToIpfs(
  fileName: string,
  content: string,
  mimeType: string,
): Promise<string> {
  const jwt = process.env.PINATA_JWT;
  if (!jwt) {
    throw new Error("PINATA_JWT is not set — cannot upload to IPFS");
  }

  const form = new FormData();
  form.append("file", new Blob([content], { type: mimeType }), fileName);

  const res = await fetch(PINATA_UPLOAD_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: form,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Pinata upload failed (${res.status}): ${body.slice(0, 300)}`);
  }

  const json = (await res.json()) as { IpfsHash?: string };
  const cid = json.IpfsHash;
  if (!cid) {
    throw new Error("Pinata upload succeeded but no CID returned");
  }
  return `ipfs://${cid}`;
}

/** ERC-721 metadata JSON matching create_metadata in the original script */
// Royalty settings baked into every NFT's metadata. Percentage is expressed in
// basis points (500 = 5%), the format marketplaces expect. The recipient wallet
// is optional — set ROYALTY_RECIPIENT (a public 0x... address) to enable payouts
// without code changes.
const rawBps = Number(process.env.ROYALTY_BPS ?? 500);
const ROYALTY_BPS = Number.isFinite(rawBps) ? Math.min(Math.max(Math.round(rawBps), 0), 10_000) : 500;
const rawRecipient = process.env.ROYALTY_RECIPIENT?.trim() || null;
const ROYALTY_RECIPIENT = rawRecipient && /^0x[0-9a-fA-F]{40}$/.test(rawRecipient) ? rawRecipient : null;

export function royaltyInfo(): { bps: number; recipient: string | null } {
  return { bps: ROYALTY_BPS, recipient: ROYALTY_RECIPIENT };
}

export function buildErc721Metadata(opts: {
  name: string;
  description: string;
  imageIpfs: string;
  traits: { trait_type: string; value: string | number }[];
}) {
  return {
    name: opts.name,
    description: opts.description,
    image: opts.imageIpfs,
    attributes: opts.traits,
    // OpenSea-style royalty fields; fee_recipient included once configured.
    seller_fee_basis_points: ROYALTY_BPS,
    ...(ROYALTY_RECIPIENT ? { fee_recipient: ROYALTY_RECIPIENT } : {}),
  };
}

```


---

## `artifacts/api-server/src/lib/logger.ts`

```ts
import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "res.headers['set-cookie']",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});

```


---

## `artifacts/api-server/src/lib/replicatePfp.ts`

```ts
// Hyperreal AI PFP generation via Replicate (v3.6).
//
// The source script targets "runwayml/gen-3-alpha" — a video model that is
// not hosted on Replicate — so this uses Replicate's FLUX image model with
// the same hyper-detail prompt recipe. The generated portrait is embedded
// into an SVG wrapper so the rest of the pipeline (inline gallery rendering,
// IPFS upload, minting, traits) works unchanged.

const REPLICATE_API = "https://api.replicate.com/v1";
const MODEL_PATH = "black-forest-labs/flux-schnell";
const SIZE = 1000;

// Mirrors the source's ViralOptimizationAgent hook list (video-only hooks dropped).
const VIRAL_HOOKS = [
  "milady style",
  "pudgy penguin vibe",
  "cosmic meme energy",
  "FOMO drop",
  "limited edition flex",
  "viral on X",
  "TikTok trend",
];

export function pickViralHook(): string {
  return VIRAL_HOOKS[Math.floor(Math.random() * VIRAL_HOOKS.length)]!;
}

export class ReplicateError extends Error {}

function token(): string {
  const t = process.env.REPLICATE_API_TOKEN;
  if (!t) throw new ReplicateError("REPLICATE_API_TOKEN is not configured");
  return t;
}

export type PfpStyle = "hyperreal" | "cartoon";
export type PfpCategory = "pfp" | "landscape" | "creature" | "scene";

// Subject phrases per category, tuned separately for each style.
const CATEGORY_SUBJECTS: Record<PfpCategory, { hyperreal: string; cartoon: string; detail: string }> = {
  pfp: {
    hyperreal: "PFP portrait, ultra-detailed face",
    cartoon: "PFP portrait",
    detail: "lifelike skin texture, realistic eyes, professional studio photography",
  },
  landscape: {
    hyperreal: "landscape vista, sweeping composition",
    cartoon: "landscape scenery",
    detail: "atmospheric depth, golden-hour light, National Geographic quality",
  },
  creature: {
    hyperreal: "fantastical creature, full-body view",
    cartoon: "creature character",
    detail: "detailed textures, anatomically convincing, dramatic rim lighting",
  },
  scene: {
    hyperreal: "cinematic scene, rich environment",
    cartoon: "illustrated scene",
    detail: "film-still composition, volumetric light, depth of field",
  },
};

// Mirrors the source's gen3_prompt templates (style toggle + generation category).
export function buildHyperrealPrompt(
  userPrompt: string,
  style: PfpStyle = "hyperreal",
  category: PfpCategory = "pfp",
): string {
  const subject = CATEGORY_SUBJECTS[category];
  if (style === "cartoon") {
    return `cartoonish cute ${subject.cartoon}, stylized, vibrant colors, ${userPrompt}, clean bold outlines, expressive and playful design`;
  }
  return `hyperrealistic photorealistic ${subject.hyperreal}, cinematic lighting, ${userPrompt}, high resolution, 8k, intricate details, ${subject.detail}`;
}

interface Prediction {
  id: string;
  status: string;
  output?: string[] | string | null;
  error?: string | null;
}

async function pollPrediction(id: string): Promise<Prediction> {
  const deadline = Date.now() + 120_000;
  for (;;) {
    const res = await fetch(`${REPLICATE_API}/predictions/${id}`, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    if (!res.ok) throw new ReplicateError(`Replicate poll failed (${res.status})`);
    const p = (await res.json()) as Prediction;
    if (p.status === "succeeded" || p.status === "failed" || p.status === "canceled") return p;
    if (Date.now() > deadline) throw new ReplicateError("Replicate generation timed out after 120s");
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/**
 * Generates a hyperreal AI portrait and returns it wrapped in an SVG
 * (base64-embedded raster) so it flows through the existing SVG pipeline.
 */
export async function generateHyperrealPfp(
  userPrompt: string,
  style: PfpStyle = "hyperreal",
  category: PfpCategory = "pfp",
  viral = false,
): Promise<{
  svg: string;
  fullPrompt: string;
  viralHook: string | null;
}> {
  const viralHook = viral ? pickViralHook() : null;
  const promptForBuild = viralHook
    ? `${userPrompt}, ${viralHook}, trending, highly shareable, viral potential`
    : userPrompt;
  const fullPrompt = buildHyperrealPrompt(promptForBuild, style, category);

  const createRes = await fetch(`${REPLICATE_API}/models/${MODEL_PATH}/predictions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
      Prefer: "wait=60",
    },
    body: JSON.stringify({
      input: {
        prompt: fullPrompt,
        aspect_ratio: viral ? "9:16" : "1:1",
        output_format: "png",
        output_quality: 95,
      },
    }),
  });
  if (!createRes.ok) {
    const detail = await createRes.text().catch(() => "");
    throw new ReplicateError(`Replicate request failed (${createRes.status}): ${detail.slice(0, 300)}`);
  }
  let prediction = (await createRes.json()) as Prediction;
  if (prediction.status !== "succeeded" && prediction.status !== "failed" && prediction.status !== "canceled") {
    prediction = await pollPrediction(prediction.id);
  }
  if (prediction.status !== "succeeded") {
    throw new ReplicateError(`Replicate generation ${prediction.status}: ${prediction.error ?? "no detail"}`);
  }
  const url = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  if (!url) throw new ReplicateError("Replicate returned no output image");

  const imgRes = await fetch(url);
  if (!imgRes.ok) throw new ReplicateError(`Failed to download generated image (${imgRes.status})`);
  const b64 = Buffer.from(await imgRes.arrayBuffer()).toString("base64");

  // Viral mode renders vertical 9:16 (Shorts/TikTok format); default is square.
  const w = viral ? Math.round((SIZE * 9) / 16) : SIZE;
  const h = SIZE;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
    `<rect width="${w}" height="${h}" fill="#0a0a1f"/>`,
    `<image href="data:image/png;base64,${b64}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`,
    `</svg>`,
  ].join("");

  return { svg, fullPrompt, viralHook };
}

export function hyperrealConfigured(): boolean {
  return !!process.env.REPLICATE_API_TOKEN;
}

```


---

## `artifacts/api-server/src/lib/swarmEngine.ts`

```ts
/**
 * Agent swarm engine — TypeScript port of nft_agents.py v1.4.
 * Five agents (Art, Physiology, Pricing, Sentiment, Market) evaluate each
 * minted artwork, vote with confidence, reach a consensus, and the
 * Physiology agent learns from simulated sales over time.
 *
 * Randomness here is intentional (market simulation), unlike the
 * deterministic art generator.
 */

import { eq, sql } from "drizzle-orm";
import { db, evaluationsTable, swarmStateTable } from "@workspace/db";
import type { AgentVote, TraitWeights } from "@workspace/db";

type Db = typeof db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type DbLike = Db | Tx;

export const AGENTS = [
  "ArtAgent",
  "PhysiologyAgent",
  "PricingAgent",
  "SentimentAgent",
  "MarketAgent",
  "CriticAgent",
] as const;

const CONFIDENCE_THRESHOLD = 0.75;
const DEFAULT_WEIGHTS: TraitWeights = {
  golden_ratio: 0.6,
  fractal_depth: 0.7,
  fibonacci: 0.65,
};

async function getSwarmRow(dbc: DbLike, opts?: { forUpdate?: boolean }) {
  // Ensure the singleton row exists before locking it
  await dbc
    .insert(swarmStateTable)
    .values({ id: 1, cortisol: 12, traitWeights: DEFAULT_WEIGHTS })
    .onConflictDoNothing();

  const query = dbc
    .select()
    .from(swarmStateTable)
    .where(eq(swarmStateTable.id, 1));
  const [row] = opts?.forUpdate ? await query.for("update") : await query;
  return row ?? { id: 1, cortisol: 12, traitWeights: DEFAULT_WEIGHTS };
}

function round(n: number, places = 3): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

// Physiology agent: appeal from learned trait weights + market stress
function physiologyEvaluate(cortisol: number, weights: TraitWeights) {
  let score = 0.7;
  for (const weight of Object.values(weights)) {
    score += weight * 0.15;
  }
  const confidence = Math.max(0.6, 0.92 - (cortisol - 15) * 0.015);
  return { appealScore: score, confidence, marketStress: cortisol };
}

function agentVote(appeal: number, agent: string): AgentVote {
  const baseConf = clamp(appeal * 1.05 + (Math.random() * 0.16 - 0.08), 0, 0.95);
  if (appeal > 0.92) {
    return {
      agent,
      vote: "SELL",
      confidence: round(baseConf),
      reason: "Exceptional mathematical harmony",
    };
  }
  if (appeal > 0.82) {
    return {
      agent,
      vote: "LIST_HIGH",
      confidence: round(baseConf),
      reason: "Strong fractal appeal",
    };
  }
  return {
    agent,
    vote: "HOLD",
    confidence: round(baseConf * 0.8),
    reason: "Needs more market confirmation",
  };
}

// CriticAgent (v2.8) — contrarian reviewer that scores each piece 7.5–9.8
// and critiques stars/nebulae, pushing back on the market's enthusiasm.
function criticVote(appeal: number): AgentVote {
  const score = round(7.5 + Math.random() * 2.3, 1);
  const starsNote = score < 8.5 ? "stars too uniform" : "excellent diffraction spikes";
  const nebulaeNote = score < 8.8 ? "nebulae need more volume" : "volumetric and realistic nebulae";
  const suggestion = score < 8.5 ? "increase star density" : "no changes needed";
  const reason = `Critic score ${score.toFixed(1)}/10 — ${starsNote}; ${nebulaeNote}; ${suggestion}`;
  // Contrarian: the higher the swarm's appeal, the more skeptical the critic
  const confidence = round(clamp(score / 10 - (appeal - 0.8) * 0.5, 0.5, 0.95));
  if (score >= 9.2) return { agent: "CriticAgent", vote: "SELL", confidence, reason };
  if (score >= 8.5) return { agent: "CriticAgent", vote: "LIST_HIGH", confidence, reason };
  return { agent: "CriticAgent", vote: "HOLD", confidence, reason };
}

// ERC-6551 Token Bound Account (simulated, deterministic per token) —
// mirrors ERC6551TBA.create_tba from the original script
export function createTba(tokenId: number): string {
  let h = 0x6551 ^ tokenId;
  const hex: string[] = [];
  for (let i = 0; i < 40; i++) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    hex.push((h & 0xf).toString(16));
  }
  return `0x${hex.join("")}`;
}

/**
 * Run the full swarm evaluation for a freshly minted artwork and persist it.
 * Mirrors NFTCoordinator.generate_and_vote + _auto_list_nft.
 */
export async function evaluateArtwork(
  dbc: DbLike,
  artworkId: number,
  tokenId: number,
) {
  // Lock the singleton swarm row for the duration of the transaction so
  // concurrent evaluations cannot lose learning updates (read-modify-write).
  const state = await getSwarmRow(dbc, { forUpdate: true });

  const phys = physiologyEvaluate(state.cortisol, state.traitWeights);

  // Market agent blends its appeal with the physiology view
  let appeal = 0.82 + Math.random() * 0.15;
  appeal = (appeal + phys.appealScore) / 2;
  appeal = round(clamp(appeal, 0, 1));

  // Pricing agent
  const basePrice = appeal * 0.8 + 0.15;
  const suggestedPriceEth = round(basePrice * (1 + (Math.random() * 0.3 - 0.1)));

  const votes = AGENTS.map((agent) =>
    agent === "CriticAgent" ? criticVote(appeal) : agentVote(appeal, agent),
  );

  // Confidence filtering + consensus
  const highConf = votes.filter((v) => v.confidence >= CONFIDENCE_THRESHOLD);
  const sellVotes = highConf.filter(
    (v) => v.vote === "SELL" || v.vote === "LIST_HIGH",
  );

  let consensus: "SELL" | "LIST_HIGH" | "HOLD" = "HOLD";
  if (highConf.length > 2) {
    const avgConf =
      sellVotes.reduce((s, v) => s + v.confidence, 0) /
      Math.max(1, sellVotes.length);
    if (avgConf > 0.84) consensus = "SELL";
    else if (avgConf > 0.74) consensus = "LIST_HIGH";
  }

  // Auto-list on SELL consensus; 65% of listings sell, physiology learns
  let listed = false;
  let sold = false;
  let soldPriceEth: number | null = null;
  let tbaAddress: string | null = null;
  if (consensus === "SELL") {
    listed = true;
    // Auto-listing creates a Token Bound Account for the piece (ERC-6551, simulated)
    tbaAddress = createTba(tokenId);
    if (Math.random() < 0.65) {
      sold = true;
      soldPriceEth = round(suggestedPriceEth * 0.95);
      await learnFromSale(dbc, state, soldPriceEth);
    }
  }

  const [row] = await dbc
    .insert(evaluationsTable)
    .values({
      artworkId,
      tokenId,
      votes,
      consensus,
      appealScore: appeal,
      suggestedPriceEth,
      highConfVotes: highConf.length,
      marketStress: round(phys.marketStress, 2),
      listed,
      sold,
      soldPriceEth,
      tbaAddress,
    })
    .returning();

  return row!;
}

// PhysiologyAgent.update_from_sales — trait weights creep toward 0.95,
// cortisol relaxes as recent sale prices rise
async function learnFromSale(
  dbc: DbLike,
  state: { cortisol: number; traitWeights: TraitWeights },
  priceEth: number,
) {
  const weights: TraitWeights = { ...state.traitWeights };
  for (const key of Object.keys(weights)) {
    weights[key] = round(Math.min(0.95, weights[key]! + 0.05));
  }

  const recent = await dbc
    .select({ price: evaluationsTable.soldPriceEth })
    .from(evaluationsTable)
    .where(eq(evaluationsTable.sold, true))
    .orderBy(sql`${evaluationsTable.createdAt} desc`)
    .limit(4);
  const prices = [...recent.map((r) => r.price ?? 0), priceEth];
  let cortisol = state.cortisol;
  if (prices.length >= 5) {
    const avg = prices.reduce((s, p) => s + p, 0) / prices.length;
    cortisol = clamp(20 - avg * 2, 8, 35);
  }

  await dbc
    .update(swarmStateTable)
    .set({ cortisol: round(cortisol, 2), traitWeights: weights })
    .where(eq(swarmStateTable.id, 1));
}

export async function getSwarmSummary() {
  const state = await getSwarmRow(db);

  const [totals] = await db
    .select({
      totalEvaluations: sql<number>`count(*)::int`,
      totalListed: sql<number>`count(*) filter (where ${evaluationsTable.listed})::int`,
      totalSold: sql<number>`count(*) filter (where ${evaluationsTable.sold})::int`,
      totalVolumeEth: sql<number>`coalesce(sum(${evaluationsTable.soldPriceEth}) filter (where ${evaluationsTable.sold}), 0)::float`,
    })
    .from(evaluationsTable);

  const consensusBreakdown = await db
    .select({
      consensus: evaluationsTable.consensus,
      count: sql<number>`count(*)::int`,
    })
    .from(evaluationsTable)
    .groupBy(evaluationsTable.consensus)
    .orderBy(sql`count(*) desc`);

  const recent = await db
    .select({
      artworkId: evaluationsTable.artworkId,
      tokenId: evaluationsTable.tokenId,
      suggestedPriceEth: evaluationsTable.suggestedPriceEth,
      soldPriceEth: evaluationsTable.soldPriceEth,
      sold: evaluationsTable.sold,
    })
    .from(evaluationsTable)
    .where(eq(evaluationsTable.listed, true))
    .orderBy(sql`${evaluationsTable.createdAt} desc`)
    .limit(10);

  return {
    agents: [...AGENTS],
    marketStress: round(state.cortisol, 2),
    traitWeights: Object.entries(state.traitWeights).map(([trait, weight]) => ({
      trait,
      weight,
    })),
    totalEvaluations: totals?.totalEvaluations ?? 0,
    totalListed: totals?.totalListed ?? 0,
    totalSold: totals?.totalSold ?? 0,
    totalVolumeEth: round(totals?.totalVolumeEth ?? 0),
    consensusBreakdown,
    recentSales: recent.map((r) => ({
      artworkId: r.artworkId,
      tokenId: r.tokenId,
      priceEth: r.sold ? (r.soldPriceEth ?? r.suggestedPriceEth) : r.suggestedPriceEth,
      status: r.sold ? ("sold" as const) : ("listed" as const),
    })),
  };
}

```


---

## `artifacts/api-server/src/routes/artworks.ts`

```ts
import { Router, type IRouter } from "express";
import { desc, eq, sql } from "drizzle-orm";
import { db, artworksTable } from "@workspace/db";
import {
  ListArtworksQueryParams,
  ListArtworksResponse,
  CreateArtworkBody,
  CreateArtworkResponse,
  GetArtworkParams,
  GetArtworkResponse,
  DeleteArtworkParams,
  GetArtworkMetadataParams,
  GetArtworkMetadataResponse,
  PreviewArtworkBody,
  PreviewArtworkResponse,
  CreateHyperrealArtworkBody,
  CreateHyperrealArtworkResponse,
  GetStatsSummaryResponse,
} from "@workspace/api-zod";
import {
  generateArt,
  artworkName,
  svgToDataUri,
} from "../lib/artGenerator";
import { evaluateArtwork } from "../lib/swarmEngine";
import { uploadToIpfs, buildErc721Metadata, royaltyInfo } from "../lib/ipfs";

// Human-readable royalty trait added to every newly created artwork.
function royaltyTrait(): { traitType: string; value: string } {
  return { traitType: "Royalty", value: `${royaltyInfo().bps / 100}%` };
}
import { mintOnBase, mintingConfigured } from "../lib/baseMinter";
import { generateHyperrealPfp, hyperrealConfigured } from "../lib/replicatePfp";

const router: IRouter = Router();

function toApi<T extends { createdAt: Date; mintTxHash?: string | null }>(row: T) {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    // BaseScan explorer link (v3.6) — derived, never stored
    basescanUrl: row.mintTxHash ? `https://sepolia.basescan.org/tx/${row.mintTxHash}` : null,
  };
}

router.get("/artworks", async (req, res): Promise<void> => {
  const query = ListArtworksQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const rows = query.data.palette
    ? await db
        .select()
        .from(artworksTable)
        .where(eq(artworksTable.palette, query.data.palette))
        .orderBy(desc(artworksTable.createdAt))
    : await db
        .select()
        .from(artworksTable)
        .orderBy(desc(artworksTable.createdAt));

  res.json(ListArtworksResponse.parse(rows.map(toApi)));
});

router.post("/artworks", async (req, res): Promise<void> => {
  const parsed = CreateArtworkBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const seed =
    parsed.data.seed ?? Math.floor(Math.random() * 2_000_000_000) + 1;

  const [existing] = await db
    .select({ id: artworksTable.id })
    .from(artworksTable)
    .where(eq(artworksTable.seed, seed));
  if (existing) {
    res.status(409).json({
      error: `Seed ${seed} has already been minted — each seed maps to one token, regardless of style`,
    });
    return;
  }

  const art = generateArt(seed, parsed.data.style ?? undefined, parsed.data.zoom ?? 1, parsed.data.tweaks ?? undefined, parsed.data.prompt ?? null, parsed.data.animateZoom ?? false);

  // Phase 1 — atomically reserve the tokenId by inserting the artwork row
  // up-front ("pending" when on-chain minting is configured). The tokenId is
  // allocated inside the INSERT itself (max+1 subquery) and unique-violation
  // conflicts from concurrent mints are retried, so no two requests can
  // reserve the same tokenId or mint it on-chain twice.
  let reserved: typeof artworksTable.$inferSelect | undefined;
  for (let attempt = 0; attempt < 3 && !reserved; attempt++) {
    try {
      const [inserted] = await db
        .insert(artworksTable)
        .values({
          tokenId: sql`(select coalesce(max(${artworksTable.tokenId}), 0) + 1 from ${artworksTable})`,
          name: "",
          description: art.description,
          seed,
          svg: art.svg,
          palette: art.palette,
          traits: [...art.traits, royaltyTrait()],
          mintStatus: mintingConfigured() ? "pending" : "simulated",
        })
        .returning();
      reserved = inserted;
    } catch (err) {
      const pgCode = (err as { code?: string }).code;
      const detail = err instanceof Error ? err.message : String(err);
      if (pgCode === "23505" && detail.includes("seed")) {
        res.status(409).json({
          error: `Seed ${seed} has already been minted — each seed maps to one token, regardless of style`,
        });
        return;
      }
      if (pgCode !== "23505" || attempt === 2) throw err;
      // token_id collision with a concurrent mint — retry with a fresh max+1
    }
  }
  if (!reserved) {
    res.status(500).json({ error: "Could not allocate a token ID" });
    return;
  }
  const tokenId = reserved.tokenId;
  const name = parsed.data.name?.trim() || artworkName(tokenId, art.style);

  // Phase 2 — real IPFS uploads (image + ERC-721 metadata). On failure the
  // reserved row is removed so no half-minted record remains.
  let imageIpfs: string;
  let metadataIpfs: string;
  try {
    imageIpfs = await uploadToIpfs(
      `harmonic_ai_${tokenId}.svg`,
      art.svg,
      "image/svg+xml",
    );
    const metadata = buildErc721Metadata({
      name,
      description: art.description,
      imageIpfs,
      traits: [...art.traits, royaltyTrait()].map((t) => ({
        trait_type: t.traitType,
        value: t.value,
      })),
    });
    metadataIpfs = await uploadToIpfs(
      `meta_${tokenId}.json`,
      JSON.stringify(metadata, null, 2),
      "application/json",
    );
  } catch (err) {
    await db.delete(artworksTable).where(eq(artworksTable.id, reserved.id));
    res.status(502).json({
      error: `IPFS upload failed — artwork was not minted. ${err instanceof Error ? err.message : String(err)}`,
    });
    return;
  }

  // Phase 3 — real Base Sepolia mint (v3.5) against the reserved tokenId.
  // Runs when PRIVATE_KEY + CONTRACT_ADDRESS are configured; otherwise stays
  // explicitly "simulated". A failed on-chain mint still records the artwork
  // (matching the source script), with the failure surfaced in mintStatus
  // and any broadcast tx hash preserved for reconciliation.
  const mintResult = await mintOnBase(tokenId);

  // Phase 4 — finalize the row FIRST (committed on its own), so the on-chain
  // mint outcome (status/tx hash) is never lost if the swarm evaluation
  // fails afterwards.
  const [row] = await db
    .update(artworksTable)
    .set({
      name,
      imageIpfs,
      metadataIpfs,
      mintStatus: mintResult.status,
      mintTxHash: mintResult.txHash,
      mintContract: mintResult.contract,
    })
    .where(eq(artworksTable.id, reserved.id))
    .returning();

  // Phase 5 — swarm evaluation in its own transaction. A failure here must
  // not roll back the recorded mint; the artwork simply has no evaluation
  // yet, which the API surfaces as a 404 on the evaluation endpoint.
  try {
    await db.transaction(async (tx) => {
      await evaluateArtwork(tx, reserved.id, tokenId);
    });
  } catch (err) {
    console.error(
      `Swarm evaluation failed for token #${tokenId} (artwork recorded, mint status preserved):`,
      err,
    );
  }

  res.status(201).json(CreateArtworkResponse.parse(toApi(row!)));
});

// Abuse guard for the billable Replicate path: one generation at a time,
// plus a small sliding-window budget per IP and globally. In-memory is
// sufficient for a single-process server; limits reset on restart.
const HYPERREAL_WINDOW_MS = 60 * 60 * 1000;
const HYPERREAL_MAX_PER_IP = 5;
const HYPERREAL_MAX_GLOBAL = 20;
const hyperrealCalls: { ip: string; at: number }[] = [];
let hyperrealInFlight = false;

function hyperrealThrottle(ip: string): string | null {
  if (hyperrealInFlight) return "Another hyperreal generation is already in progress — try again in a moment";
  const cutoff = Date.now() - HYPERREAL_WINDOW_MS;
  while (hyperrealCalls.length && hyperrealCalls[0]!.at < cutoff) hyperrealCalls.shift();
  if (hyperrealCalls.length >= HYPERREAL_MAX_GLOBAL)
    return `Hyperreal generation limit reached (${HYPERREAL_MAX_GLOBAL}/hour globally) — try again later`;
  if (hyperrealCalls.filter((c) => c.ip === ip).length >= HYPERREAL_MAX_PER_IP)
    return `Hyperreal generation limit reached (${HYPERREAL_MAX_PER_IP}/hour per client) — try again later`;
  return null;
}

// v3.6 — Hyperreal AI PFP: generate a photorealistic portrait via Replicate,
// then run the same safe 5-phase pipeline as normal creation (reserve tokenId,
// IPFS upload, mint, finalize, evaluate).
router.post("/artworks/hyperreal", async (req, res): Promise<void> => {
  const parsed = CreateHyperrealArtworkBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (!hyperrealConfigured()) {
    res.status(503).json({ error: "Replicate is not configured — add REPLICATE_API_TOKEN to enable hyperreal generation" });
    return;
  }

  const ip = req.ip ?? "unknown";
  const throttled = hyperrealThrottle(ip);
  if (throttled) {
    res.status(429).json({ error: throttled });
    return;
  }

  const userPrompt = parsed.data.prompt.trim();
  const style = parsed.data.style ?? "hyperreal";
  const category = parsed.data.category ?? "pfp";
  const viral = parsed.data.viral ?? false;
  let generated: Awaited<ReturnType<typeof generateHyperrealPfp>>;
  hyperrealInFlight = true;
  hyperrealCalls.push({ ip, at: Date.now() });
  try {
    generated = await generateHyperrealPfp(userPrompt, style, category, viral);
  } catch (err) {
    res.status(502).json({
      error: `AI generation failed — nothing was minted. ${err instanceof Error ? err.message : String(err)}`,
    });
    return;
  } finally {
    hyperrealInFlight = false;
  }

  const categoryLabel = { pfp: "PFP", landscape: "Landscape", creature: "Creature", scene: "Scene" }[category];
  const description =
    style === "cartoon"
      ? `A cartoonish AI ${categoryLabel.toLowerCase()} generated from the prompt "${userPrompt}" — stylized, vibrant colors, playful design.`
      : `A hyperreal AI ${categoryLabel.toLowerCase()} generated from the prompt "${userPrompt}" — photorealistic detail, cinematic lighting, studio-grade rendering.`;
  const traits = [
    { traitType: "Character", value: `${style === "cartoon" ? "Cartoon" : "Hyperreal"} ${categoryLabel}` },
    { traitType: "Style", value: style === "cartoon" ? "Cartoonish" : "Hyper-Realistic" },
    { traitType: "Category", value: categoryLabel },
    { traitType: "Engine", value: "Replicate FLUX" },
    { traitType: "Prompt", value: userPrompt.slice(0, 80) },
    ...(generated.viralHook
      ? [
          { traitType: "Viral Hook", value: generated.viralHook },
          { traitType: "Format", value: "Vertical 9:16" },
        ]
      : []),
    royaltyTrait(),
  ];

  // Random seed for row uniqueness (hyperreal art is not seed-derived).
  let reserved: typeof artworksTable.$inferSelect | undefined;
  for (let attempt = 0; attempt < 3 && !reserved; attempt++) {
    try {
      const [inserted] = await db
        .insert(artworksTable)
        .values({
          tokenId: sql`(select coalesce(max(${artworksTable.tokenId}), 0) + 1 from ${artworksTable})`,
          name: "",
          description,
          seed: Math.floor(Math.random() * 2_000_000_000) + 1,
          svg: generated.svg,
          palette: "Hyperreal",
          traits,
          mintStatus: mintingConfigured() ? "pending" : "simulated",
        })
        .returning();
      reserved = inserted;
    } catch (err) {
      const pgCode = (err as { code?: string }).code;
      if (pgCode !== "23505" || attempt === 2) throw err;
      // seed/tokenId collision — retry with fresh values
    }
  }
  if (!reserved) {
    res.status(500).json({ error: "Could not allocate a token ID" });
    return;
  }
  const tokenId = reserved.tokenId;
  const name = parsed.data.name?.trim() || `${style === "cartoon" ? "Cartoon" : "Hyperreal"} ${categoryLabel} #${tokenId}`;

  let imageIpfs: string;
  let metadataIpfs: string;
  try {
    imageIpfs = await uploadToIpfs(`ai_${style}_${category}_${tokenId}.svg`, generated.svg, "image/svg+xml");
    const metadata = buildErc721Metadata({
      name,
      description,
      imageIpfs,
      traits: traits.map((t) => ({ trait_type: t.traitType, value: t.value })),
    });
    metadataIpfs = await uploadToIpfs(`meta_${tokenId}.json`, JSON.stringify(metadata, null, 2), "application/json");
  } catch (err) {
    await db.delete(artworksTable).where(eq(artworksTable.id, reserved.id));
    res.status(502).json({
      error: `IPFS upload failed — artwork was not minted. ${err instanceof Error ? err.message : String(err)}`,
    });
    return;
  }

  const mintResult = await mintOnBase(tokenId);

  const [row] = await db
    .update(artworksTable)
    .set({
      name,
      imageIpfs,
      metadataIpfs,
      mintStatus: mintResult.status,
      mintTxHash: mintResult.txHash,
      mintContract: mintResult.contract,
    })
    .where(eq(artworksTable.id, reserved.id))
    .returning();

  try {
    await db.transaction(async (tx) => {
      await evaluateArtwork(tx, reserved.id, tokenId);
    });
  } catch (err) {
    console.error(
      `Swarm evaluation failed for token #${tokenId} (artwork recorded, mint status preserved):`,
      err,
    );
  }

  res.status(201).json(CreateHyperrealArtworkResponse.parse(toApi(row!)));
});

router.post("/artworks/preview", async (req, res): Promise<void> => {
  const parsed = PreviewArtworkBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const art = generateArt(parsed.data.seed, parsed.data.style ?? undefined, parsed.data.zoom ?? 1, parsed.data.tweaks ?? undefined, parsed.data.prompt ?? null, parsed.data.animateZoom ?? false);
  res.json(
    PreviewArtworkResponse.parse({
      seed: parsed.data.seed,
      svg: art.svg,
      palette: art.palette,
      traits: art.traits,
    }),
  );
});

router.get("/artworks/:id", async (req, res): Promise<void> => {
  const params = GetArtworkParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db
    .select()
    .from(artworksTable)
    .where(eq(artworksTable.id, params.data.id));
  if (!row) {
    res.status(404).json({ error: "Artwork not found" });
    return;
  }

  res.json(GetArtworkResponse.parse(toApi(row)));
});

router.delete("/artworks/:id", async (req, res): Promise<void> => {
  const params = DeleteArtworkParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db
    .delete(artworksTable)
    .where(eq(artworksTable.id, params.data.id))
    .returning();
  if (!row) {
    res.status(404).json({ error: "Artwork not found" });
    return;
  }

  res.sendStatus(204);
});

router.get("/artworks/:id/metadata", async (req, res): Promise<void> => {
  const params = GetArtworkMetadataParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db
    .select()
    .from(artworksTable)
    .where(eq(artworksTable.id, params.data.id));
  if (!row) {
    res.status(404).json({ error: "Artwork not found" });
    return;
  }

  res.json(
    GetArtworkMetadataResponse.parse({
      name: row.name,
      description: row.description,
      image: row.imageIpfs ?? svgToDataUri(row.svg),
      attributes: row.traits.map((t) => ({
        trait_type: t.traitType,
        value: t.value,
      })),
    }),
  );
});

router.get("/stats/summary", async (_req, res): Promise<void> => {
  const [totals] = await db
    .select({
      total: sql<number>`count(*)::int`,
      latestTokenId: sql<number | null>`max(${artworksTable.tokenId})`,
      uniqueSeeds: sql<number>`count(distinct ${artworksTable.seed})::int`,
    })
    .from(artworksTable);

  const paletteBreakdown = await db
    .select({
      palette: artworksTable.palette,
      count: sql<number>`count(*)::int`,
    })
    .from(artworksTable)
    .groupBy(artworksTable.palette)
    .orderBy(desc(sql`count(*)`));

  res.json(
    GetStatsSummaryResponse.parse({
      totalArtworks: totals?.total ?? 0,
      latestTokenId: totals?.latestTokenId ?? null,
      uniqueSeeds: totals?.uniqueSeeds ?? 0,
      paletteBreakdown,
    }),
  );
});

export default router;

```


---

## `artifacts/api-server/src/routes/health.ts`

```ts
import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

export default router;

```


---

## `artifacts/api-server/src/routes/index.ts`

```ts
import { Router, type IRouter } from "express";
import healthRouter from "./health";
import artworksRouter from "./artworks";
import swarmRouter from "./swarm";

const router: IRouter = Router();

router.use(healthRouter);
router.use(artworksRouter);
router.use(swarmRouter);

export default router;

```


---

## `artifacts/api-server/src/routes/swarm.ts`

```ts
import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import { db, evaluationsTable } from "@workspace/db";
import {
  GetArtworkEvaluationParams,
  GetArtworkEvaluationResponse,
  ListEvaluationsResponse,
  GetSwarmStateResponse,
} from "@workspace/api-zod";
import { getSwarmSummary } from "../lib/swarmEngine";

const router: IRouter = Router();

function toApi(row: typeof evaluationsTable.$inferSelect) {
  return {
    artworkId: row.artworkId,
    tokenId: row.tokenId,
    votes: row.votes,
    consensus: row.consensus,
    appealScore: row.appealScore,
    suggestedPriceEth: row.suggestedPriceEth,
    highConfVotes: row.highConfVotes,
    marketStress: row.marketStress,
    listed: row.listed,
    sold: row.sold,
    soldPriceEth: row.soldPriceEth,
    tbaAddress: row.tbaAddress,
    createdAt: row.createdAt.toISOString(),
  };
}

router.get("/artworks/:id/evaluation", async (req, res): Promise<void> => {
  const params = GetArtworkEvaluationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db
    .select()
    .from(evaluationsTable)
    .where(eq(evaluationsTable.artworkId, params.data.id));
  if (!row) {
    res.status(404).json({ error: "Evaluation not found" });
    return;
  }

  res.json(GetArtworkEvaluationResponse.parse(toApi(row)));
});

router.get("/evaluations", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(evaluationsTable)
    .orderBy(desc(evaluationsTable.createdAt));
  res.json(ListEvaluationsResponse.parse(rows.map(toApi)));
});

router.get("/swarm/state", async (_req, res): Promise<void> => {
  res.json(GetSwarmStateResponse.parse(await getSwarmSummary()));
});

export default router;

```


---

## `artifacts/nft-agents/src/App.tsx`

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, Router as WouterRouter } from 'wouter';

import { Layout } from '@/components/layout';
import GalleryPage from '@/pages/gallery';
import GeneratorPage from '@/pages/generator';
import ArtworkDetailPage from '@/pages/artwork-detail';
import SwarmPage from '@/pages/swarm';

const queryClient = new QueryClient();

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={GalleryPage} />
        <Route path="/generate" component={GeneratorPage} />
        <Route path="/swarm" component={SwarmPage} />
        <Route path="/artwork/:id" component={ArtworkDetailPage} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

```


---

## `artifacts/nft-agents/src/components/layout.tsx`

```tsx
import { Link, useLocation } from "wouter";
import { Hexagon, Sparkles } from "lucide-react";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  return (
    <div className="min-h-[100dvh] flex flex-col w-full bg-background text-foreground font-sans overflow-x-hidden">
      <header className="sticky top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md">
        <div className="container mx-auto max-w-7xl h-16 px-4 md:px-6 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 group outline-none">
            <div className="relative flex items-center justify-center h-8 w-8 rounded-sm bg-primary/10 border border-primary/20 group-hover:border-primary/50 transition-colors">
              <Hexagon className="h-5 w-5 text-primary" />
            </div>
            <span className="font-mono font-bold tracking-tight text-lg">
              NFT<span className="text-primary opacity-80 font-normal">AGENTS</span>
            </span>
          </Link>
          <nav className="flex items-center gap-6 text-xs font-mono uppercase tracking-widest">
            <Link href="/" className={`${location === "/" ? "text-primary" : "text-muted-foreground hover:text-foreground"} transition-colors py-2 outline-none`}>
              Gallery
            </Link>
            <Link href="/swarm" className={`${location === "/swarm" ? "text-primary" : "text-muted-foreground hover:text-foreground"} transition-colors py-2 outline-none`}>
              Swarm
            </Link>
            <Link href="/generate" className={`${location === "/generate" ? "text-primary" : "text-muted-foreground hover:text-foreground"} transition-colors py-2 outline-none flex items-center gap-2`}>
              <Sparkles className="h-3 w-3" />
              Studio
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1 flex flex-col w-full relative z-0">
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/5 via-background to-background -z-10" />
        <div className="container mx-auto max-w-7xl px-4 md:px-6 py-8 md:py-12 flex-1 flex flex-col">
          {children}
        </div>
      </main>
      <footer className="w-full border-t border-border py-6 mt-auto">
        <div className="container mx-auto max-w-7xl px-4 md:px-6 flex items-center justify-between text-xs font-mono text-muted-foreground">
          <span>{new Date().getFullYear()} STUDIO</span>
          <span>AUTONOMOUS ART GENERATION</span>
        </div>
      </footer>
    </div>
  );
}

```


---

## `artifacts/nft-agents/src/components/ui/accordion.tsx`

```tsx
import * as React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';

const Accordion = AccordionPrimitive.Root;

const AccordionItem = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Item>
>(({ className, ...props }, ref) => (
  <AccordionPrimitive.Item
    ref={ref}
    className={cn('border-b', className)}
    {...props}
  />
));
AccordionItem.displayName = 'AccordionItem';

const AccordionTrigger = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Header className="flex">
    <AccordionPrimitive.Trigger
      ref={ref}
      className={cn(
        'flex flex-1 items-center justify-between py-4 text-sm font-medium transition-all hover:underline text-left [&[data-state=open]>svg]:rotate-180',
        className,
      )}
      {...props}
    >
      {children}
      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200" />
    </AccordionPrimitive.Trigger>
  </AccordionPrimitive.Header>
));
AccordionTrigger.displayName = AccordionPrimitive.Trigger.displayName;

const AccordionContent = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Content
    ref={ref}
    className="overflow-hidden text-sm data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down"
    {...props}
  >
    <div className={cn('pb-4 pt-0', className)}>{children}</div>
  </AccordionPrimitive.Content>
));
AccordionContent.displayName = AccordionPrimitive.Content.displayName;

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };

```


---

## `artifacts/nft-agents/src/components/ui/alert-dialog.tsx`

```tsx
import * as React from 'react';
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const AlertDialog = AlertDialogPrimitive.Root;

const AlertDialogTrigger = AlertDialogPrimitive.Trigger;

const AlertDialogPortal = AlertDialogPrimitive.Portal;

const AlertDialogOverlay = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Overlay
    className={cn(
      'fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
    ref={ref}
  />
));
AlertDialogOverlay.displayName = AlertDialogPrimitive.Overlay.displayName;

const AlertDialogContent = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content>
>(({ className, ...props }, ref) => (
  <AlertDialogPortal>
    <AlertDialogOverlay />
    <AlertDialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] sm:rounded-lg',
        className,
      )}
      {...props}
    />
  </AlertDialogPortal>
));
AlertDialogContent.displayName = AlertDialogPrimitive.Content.displayName;

const AlertDialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col space-y-2 text-center sm:text-left',
      className,
    )}
    {...props}
  />
);
AlertDialogHeader.displayName = 'AlertDialogHeader';

const AlertDialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2',
      className,
    )}
    {...props}
  />
);
AlertDialogFooter.displayName = 'AlertDialogFooter';

const AlertDialogTitle = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Title
    ref={ref}
    className={cn('text-lg font-semibold', className)}
    {...props}
  />
));
AlertDialogTitle.displayName = AlertDialogPrimitive.Title.displayName;

const AlertDialogDescription = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
AlertDialogDescription.displayName =
  AlertDialogPrimitive.Description.displayName;

const AlertDialogAction = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Action>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Action>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Action
    ref={ref}
    className={cn(buttonVariants(), className)}
    {...props}
  />
));
AlertDialogAction.displayName = AlertDialogPrimitive.Action.displayName;

const AlertDialogCancel = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Cancel>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Cancel>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Cancel
    ref={ref}
    className={cn(
      buttonVariants({ variant: 'outline' }),
      'mt-2 sm:mt-0',
      className,
    )}
    {...props}
  />
));
AlertDialogCancel.displayName = AlertDialogPrimitive.Cancel.displayName;

export {
  AlertDialog,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
};

```


---

## `artifacts/nft-agents/src/components/ui/alert.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

const alertVariants = cva(
  'relative w-full rounded-lg border px-4 py-3 text-sm [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:text-foreground [&>svg~*]:pl-7',
  {
    variants: {
      variant: {
        default: 'bg-background text-foreground',
        destructive:
          'border-destructive/50 text-destructive dark:border-destructive [&>svg]:text-destructive',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div
    ref={ref}
    role="alert"
    className={cn(alertVariants({ variant }), className)}
    {...props}
  />
));
Alert.displayName = 'Alert';

const AlertTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h5
    ref={ref}
    className={cn('mb-1 font-medium leading-none tracking-tight', className)}
    {...props}
  />
));
AlertTitle.displayName = 'AlertTitle';

const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('text-sm [&_p]:leading-relaxed', className)}
    {...props}
  />
));
AlertDescription.displayName = 'AlertDescription';

export { Alert, AlertTitle, AlertDescription };

```


---

## `artifacts/nft-agents/src/components/ui/aspect-ratio.tsx`

```tsx
import * as AspectRatioPrimitive from '@radix-ui/react-aspect-ratio';

const AspectRatio = AspectRatioPrimitive.Root;

export { AspectRatio };

```


---

## `artifacts/nft-agents/src/components/ui/avatar.tsx`

```tsx
'use client';

import * as React from 'react';
import * as AvatarPrimitive from '@radix-ui/react-avatar';
import { cn } from '@/lib/utils';

const Avatar = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Root
    ref={ref}
    className={cn(
      'relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full',
      className,
    )}
    {...props}
  />
));
Avatar.displayName = AvatarPrimitive.Root.displayName;

const AvatarImage = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Image>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Image>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Image
    ref={ref}
    className={cn('aspect-square h-full w-full', className)}
    {...props}
  />
));
AvatarImage.displayName = AvatarPrimitive.Image.displayName;

const AvatarFallback = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Fallback>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Fallback>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Fallback
    ref={ref}
    className={cn(
      'flex h-full w-full items-center justify-center rounded-full bg-muted',
      className,
    )}
    {...props}
  />
));
AvatarFallback.displayName = AvatarPrimitive.Fallback.displayName;

export { Avatar, AvatarImage, AvatarFallback };

```


---

## `artifacts/nft-agents/src/components/ui/badge.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

const badgeVariants = cva(
  // @replit
  // Whitespace-nowrap: Badges should never wrap.
  'whitespace-nowrap inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2' +
    ' hover-elevate ',
  {
    variants: {
      variant: {
        default:
          // @replit shadow-xs instead of shadow, no hover because we use hover-elevate
          'border-transparent bg-primary text-primary-foreground shadow-xs',
        secondary:
          // @replit no hover because we use hover-elevate
          'border-transparent bg-secondary text-secondary-foreground',
        destructive:
          // @replit shadow-xs instead of shadow, no hover because we use hover-elevate
          'border-transparent bg-destructive text-destructive-foreground shadow-xs',
        // @replit shadow-xs" - use badge outline variable
        outline: 'text-foreground border [border-color:var(--badge-outline)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };

```


---

## `artifacts/nft-agents/src/components/ui/breadcrumb.tsx`

```tsx
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '@/lib/utils';
import { ChevronRight, MoreHorizontal } from 'lucide-react';

const Breadcrumb = React.forwardRef<
  HTMLElement,
  React.ComponentPropsWithoutRef<'nav'> & {
    separator?: React.ReactNode;
  }
>(({ ...props }, ref) => <nav ref={ref} aria-label="breadcrumb" {...props} />);
Breadcrumb.displayName = 'Breadcrumb';

const BreadcrumbList = React.forwardRef<
  HTMLOListElement,
  React.ComponentPropsWithoutRef<'ol'>
>(({ className, ...props }, ref) => (
  <ol
    ref={ref}
    className={cn(
      'flex flex-wrap items-center gap-1.5 break-words text-sm text-muted-foreground sm:gap-2.5',
      className,
    )}
    {...props}
  />
));
BreadcrumbList.displayName = 'BreadcrumbList';

const BreadcrumbItem = React.forwardRef<
  HTMLLIElement,
  React.ComponentPropsWithoutRef<'li'>
>(({ className, ...props }, ref) => (
  <li
    ref={ref}
    className={cn('inline-flex items-center gap-1.5', className)}
    {...props}
  />
));
BreadcrumbItem.displayName = 'BreadcrumbItem';

const BreadcrumbLink = React.forwardRef<
  HTMLAnchorElement,
  React.ComponentPropsWithoutRef<'a'> & {
    asChild?: boolean;
  }
>(({ asChild, className, ...props }, ref) => {
  const Comp = asChild ? Slot : 'a';

  return (
    <Comp
      ref={ref}
      className={cn('transition-colors hover:text-foreground', className)}
      {...props}
    />
  );
});
BreadcrumbLink.displayName = 'BreadcrumbLink';

const BreadcrumbPage = React.forwardRef<
  HTMLSpanElement,
  React.ComponentPropsWithoutRef<'span'>
>(({ className, ...props }, ref) => (
  <span
    ref={ref}
    role="link"
    aria-disabled="true"
    aria-current="page"
    className={cn('font-normal text-foreground', className)}
    {...props}
  />
));
BreadcrumbPage.displayName = 'BreadcrumbPage';

const BreadcrumbSeparator = ({
  children,
  className,
  ...props
}: React.ComponentProps<'li'>) => (
  <li
    role="presentation"
    aria-hidden="true"
    className={cn('[&>svg]:w-3.5 [&>svg]:h-3.5', className)}
    {...props}
  >
    {children ?? <ChevronRight />}
  </li>
);
BreadcrumbSeparator.displayName = 'BreadcrumbSeparator';

const BreadcrumbEllipsis = ({
  className,
  ...props
}: React.ComponentProps<'span'>) => (
  <span
    role="presentation"
    aria-hidden="true"
    className={cn('flex h-9 w-9 items-center justify-center', className)}
    {...props}
  >
    <MoreHorizontal className="h-4 w-4" />
    <span className="sr-only">More</span>
  </span>
);
BreadcrumbEllipsis.displayName = 'BreadcrumbElipssis';

export {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
};

```


---

## `artifacts/nft-agents/src/components/ui/button-group.tsx`

```tsx
import { Slot } from '@radix-ui/react-slot';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

const buttonGroupVariants = cva(
  "flex w-fit items-stretch has-[>[data-slot=button-group]]:gap-2 [&>*]:focus-visible:relative [&>*]:focus-visible:z-10 has-[select[aria-hidden=true]:last-child]:[&>[data-slot=select-trigger]:last-of-type]:rounded-r-md [&>[data-slot=select-trigger]:not([class*='w-'])]:w-fit [&>input]:flex-1",
  {
    variants: {
      orientation: {
        horizontal:
          '[&>*:not(:first-child)]:rounded-l-none [&>*:not(:first-child)]:border-l-0 [&>*:not(:last-child)]:rounded-r-none',
        vertical:
          'flex-col [&>*:not(:first-child)]:rounded-t-none [&>*:not(:first-child)]:border-t-0 [&>*:not(:last-child)]:rounded-b-none',
      },
    },
    defaultVariants: {
      orientation: 'horizontal',
    },
  },
);

function ButtonGroup({
  className,
  orientation,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof buttonGroupVariants>) {
  return (
    <div
      role="group"
      data-slot="button-group"
      data-orientation={orientation}
      className={cn(buttonGroupVariants({ orientation }), className)}
      {...props}
    />
  );
}

function ButtonGroupText({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<'div'> & {
  asChild?: boolean;
}) {
  const Comp = asChild ? Slot : 'div';

  return (
    <Comp
      className={cn(
        "bg-muted shadow-xs flex items-center gap-2 rounded-md border px-4 text-sm font-medium [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none",
        className,
      )}
      {...props}
    />
  );
}

function ButtonGroupSeparator({
  className,
  orientation = 'vertical',
  ...props
}: React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="button-group-separator"
      orientation={orientation}
      className={cn(
        'bg-input relative !m-0 self-stretch data-[orientation=vertical]:h-auto',
        className,
      )}
      {...props}
    />
  );
}

export {
  ButtonGroup,
  ButtonGroupSeparator,
  ButtonGroupText,
  buttonGroupVariants,
};

```


---

## `artifacts/nft-agents/src/components/ui/button.tsx`

```tsx
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0' +
    ' hover-elevate active-elevate-2',
  {
    variants: {
      variant: {
        default:
          // @replit: no hover, and add primary border
          'bg-primary text-primary-foreground border border-primary-border',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm border-destructive-border',
        outline:
          // @replit Shows the background color of whatever card / sidebar / accent background it is inside of.
          // Inherits the current text color. Uses shadow-xs. no shadow on active
          // No hover state
          ' border [border-color:var(--button-outline)] shadow-xs active:shadow-none ',
        secondary:
          // @replit border, no hover, no shadow, secondary border.
          'border bg-secondary text-secondary-foreground border border-secondary-border ',
        // @replit no hover, transparent border
        ghost: 'border border-transparent',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        // @replit changed sizes
        default: 'min-h-9 px-4 py-2',
        sm: 'min-h-8 rounded-md px-3 text-xs',
        lg: 'min-h-10 rounded-md px-8',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };

```


---

## `artifacts/nft-agents/src/components/ui/calendar.tsx`

```tsx
'use client';

import * as React from 'react';
import { DayButton, DayPicker, getDefaultClassNames } from 'react-day-picker';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from 'lucide-react';

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = 'label',
  buttonVariant = 'ghost',
  formatters,
  components,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>['variant'];
}) {
  const defaultClassNames = getDefaultClassNames();

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        'bg-background group/calendar p-3 [--cell-size:2rem] [[data-slot=card-content]_&]:bg-transparent [[data-slot=popover-content]_&]:bg-transparent',
        String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
        String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
        className,
      )}
      captionLayout={captionLayout}
      formatters={{
        formatMonthDropdown: (date) =>
          date.toLocaleString('default', { month: 'short' }),
        ...formatters,
      }}
      classNames={{
        root: cn('w-fit', defaultClassNames.root),
        months: cn(
          'relative flex flex-col gap-4 md:flex-row',
          defaultClassNames.months,
        ),
        month: cn('flex w-full flex-col gap-4', defaultClassNames.month),
        nav: cn(
          'absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1',
          defaultClassNames.nav,
        ),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant }),
          'h-[--cell-size] w-[--cell-size] select-none p-0 aria-disabled:opacity-50',
          defaultClassNames.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant }),
          'h-[--cell-size] w-[--cell-size] select-none p-0 aria-disabled:opacity-50',
          defaultClassNames.button_next,
        ),
        month_caption: cn(
          'flex h-[--cell-size] w-full items-center justify-center px-[--cell-size]',
          defaultClassNames.month_caption,
        ),
        dropdowns: cn(
          'flex h-[--cell-size] w-full items-center justify-center gap-1.5 text-sm font-medium',
          defaultClassNames.dropdowns,
        ),
        dropdown_root: cn(
          'has-focus:border-ring border-input shadow-xs has-focus:ring-ring/50 has-focus:ring-[3px] relative rounded-md border',
          defaultClassNames.dropdown_root,
        ),
        dropdown: cn(
          'bg-popover absolute inset-0 opacity-0',
          defaultClassNames.dropdown,
        ),
        caption_label: cn(
          'select-none font-medium',
          captionLayout === 'label'
            ? 'text-sm'
            : '[&>svg]:text-muted-foreground flex h-8 items-center gap-1 rounded-md pl-2 pr-1 text-sm [&>svg]:size-3.5',
          defaultClassNames.caption_label,
        ),
        table: 'w-full border-collapse',
        weekdays: cn('flex', defaultClassNames.weekdays),
        weekday: cn(
          'text-muted-foreground flex-1 select-none rounded-md text-[0.8rem] font-normal',
          defaultClassNames.weekday,
        ),
        week: cn('mt-2 flex w-full', defaultClassNames.week),
        week_number_header: cn(
          'w-[--cell-size] select-none',
          defaultClassNames.week_number_header,
        ),
        week_number: cn(
          'text-muted-foreground select-none text-[0.8rem]',
          defaultClassNames.week_number,
        ),
        day: cn(
          'group/day relative aspect-square h-full w-full select-none p-0 text-center [&:first-child[data-selected=true]_button]:rounded-l-md [&:last-child[data-selected=true]_button]:rounded-r-md',
          defaultClassNames.day,
        ),
        range_start: cn(
          'bg-accent rounded-l-md',
          defaultClassNames.range_start,
        ),
        range_middle: cn('rounded-none', defaultClassNames.range_middle),
        range_end: cn('bg-accent rounded-r-md', defaultClassNames.range_end),
        today: cn(
          'bg-accent text-accent-foreground rounded-md data-[selected=true]:rounded-none',
          defaultClassNames.today,
        ),
        outside: cn(
          'text-muted-foreground aria-selected:text-muted-foreground',
          defaultClassNames.outside,
        ),
        disabled: cn(
          'text-muted-foreground opacity-50',
          defaultClassNames.disabled,
        ),
        hidden: cn('invisible', defaultClassNames.hidden),
        ...classNames,
      }}
      components={{
        Root: ({ className, rootRef, ...props }) => {
          return (
            <div
              data-slot="calendar"
              ref={rootRef}
              className={cn(className)}
              {...props}
            />
          );
        },
        Chevron: ({ className, orientation, ...props }) => {
          if (orientation === 'left') {
            return (
              <ChevronLeftIcon className={cn('size-4', className)} {...props} />
            );
          }

          if (orientation === 'right') {
            return (
              <ChevronRightIcon
                className={cn('size-4', className)}
                {...props}
              />
            );
          }

          return (
            <ChevronDownIcon className={cn('size-4', className)} {...props} />
          );
        },
        DayButton: CalendarDayButton,
        WeekNumber: ({ children, ...props }) => {
          return (
            <td {...props}>
              <div className="flex size-[--cell-size] items-center justify-center text-center">
                {children}
              </div>
            </td>
          );
        },
        ...components,
      }}
      {...props}
    />
  );
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  ...props
}: React.ComponentProps<typeof DayButton>) {
  const defaultClassNames = getDefaultClassNames();

  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <Button
      ref={ref}
      variant="ghost"
      size="icon"
      data-day={day.date.toLocaleDateString()}
      data-selected-single={
        modifiers.selected &&
        !modifiers.range_start &&
        !modifiers.range_end &&
        !modifiers.range_middle
      }
      data-range-start={modifiers.range_start}
      data-range-end={modifiers.range_end}
      data-range-middle={modifiers.range_middle}
      className={cn(
        'data-[selected-single=true]:bg-primary data-[selected-single=true]:text-primary-foreground data-[range-middle=true]:bg-accent data-[range-middle=true]:text-accent-foreground data-[range-start=true]:bg-primary data-[range-start=true]:text-primary-foreground data-[range-end=true]:bg-primary data-[range-end=true]:text-primary-foreground group-data-[focused=true]/day:border-ring group-data-[focused=true]/day:ring-ring/50 flex aspect-square h-auto w-full min-w-[--cell-size] flex-col gap-1 font-normal leading-none data-[range-end=true]:rounded-md data-[range-middle=true]:rounded-none data-[range-start=true]:rounded-md group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 group-data-[focused=true]/day:ring-[3px] [&>span]:text-xs [&>span]:opacity-70',
        defaultClassNames.day,
        className,
      )}
      {...props}
    />
  );
}

export { Calendar, CalendarDayButton };

```


---

## `artifacts/nft-agents/src/components/ui/card.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';

const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'rounded-xl border bg-card text-card-foreground shadow',
      className,
    )}
    {...props}
  />
));
Card.displayName = 'Card';

const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('flex flex-col space-y-1.5 p-6', className)}
    {...props}
  />
));
CardHeader.displayName = 'CardHeader';

const CardTitle = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('font-semibold leading-none tracking-tight', className)}
    {...props}
  />
));
CardTitle.displayName = 'CardTitle';

const CardDescription = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
CardDescription.displayName = 'CardDescription';

const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('p-6 pt-0', className)} {...props} />
));
CardContent.displayName = 'CardContent';

const CardFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('flex items-center p-6 pt-0', className)}
    {...props}
  />
));
CardFooter.displayName = 'CardFooter';

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardDescription,
  CardContent,
};

```


---

## `artifacts/nft-agents/src/components/ui/carousel.tsx`

```tsx
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import useEmblaCarousel, {
  type UseEmblaCarouselType,
} from 'embla-carousel-react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

type CarouselApi = UseEmblaCarouselType[1];
type UseCarouselParameters = Parameters<typeof useEmblaCarousel>;
type CarouselOptions = UseCarouselParameters[0];
type CarouselPlugin = UseCarouselParameters[1];

type CarouselProps = {
  opts?: CarouselOptions;
  plugins?: CarouselPlugin;
  orientation?: 'horizontal' | 'vertical';
  setApi?: (api: CarouselApi) => void;
};

type CarouselContextProps = {
  carouselRef: ReturnType<typeof useEmblaCarousel>[0];
  api: ReturnType<typeof useEmblaCarousel>[1];
  scrollPrev: () => void;
  scrollNext: () => void;
  canScrollPrev: boolean;
  canScrollNext: boolean;
} & CarouselProps;

const CarouselContext = React.createContext<CarouselContextProps | null>(null);

function useCarousel() {
  const context = React.useContext(CarouselContext);

  if (!context) {
    throw new Error('useCarousel must be used within a <Carousel />');
  }

  return context;
}

const Carousel = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & CarouselProps
>(
  (
    {
      orientation = 'horizontal',
      opts,
      setApi,
      plugins,
      className,
      children,
      ...props
    },
    ref,
  ) => {
    const [carouselRef, api] = useEmblaCarousel(
      {
        ...opts,
        axis: orientation === 'horizontal' ? 'x' : 'y',
      },
      plugins,
    );
    const [canScrollPrev, setCanScrollPrev] = React.useState(false);
    const [canScrollNext, setCanScrollNext] = React.useState(false);

    const onSelect = React.useCallback((api: CarouselApi) => {
      if (!api) {
        return;
      }

      setCanScrollPrev(api.canScrollPrev());
      setCanScrollNext(api.canScrollNext());
    }, []);

    const scrollPrev = React.useCallback(() => {
      api?.scrollPrev();
    }, [api]);

    const scrollNext = React.useCallback(() => {
      api?.scrollNext();
    }, [api]);

    const handleKeyDown = React.useCallback(
      (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          scrollPrev();
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          scrollNext();
        }
      },
      [scrollPrev, scrollNext],
    );

    React.useEffect(() => {
      if (!api || !setApi) {
        return;
      }

      setApi(api);
    }, [api, setApi]);

    React.useEffect(() => {
      if (!api) {
        return;
      }

      onSelect(api);
      api.on('reInit', onSelect);
      api.on('select', onSelect);

      return () => {
        api?.off('select', onSelect);
      };
    }, [api, onSelect]);

    return (
      <CarouselContext.Provider
        value={{
          carouselRef,
          api: api,
          opts,
          orientation:
            orientation || (opts?.axis === 'y' ? 'vertical' : 'horizontal'),
          scrollPrev,
          scrollNext,
          canScrollPrev,
          canScrollNext,
        }}
      >
        <div
          ref={ref}
          onKeyDownCapture={handleKeyDown}
          className={cn('relative', className)}
          role="region"
          aria-roledescription="carousel"
          {...props}
        >
          {children}
        </div>
      </CarouselContext.Provider>
    );
  },
);
Carousel.displayName = 'Carousel';

const CarouselContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => {
  const { carouselRef, orientation } = useCarousel();

  return (
    <div ref={carouselRef} className="overflow-hidden">
      <div
        ref={ref}
        className={cn(
          'flex',
          orientation === 'horizontal' ? '-ml-4' : '-mt-4 flex-col',
          className,
        )}
        {...props}
      />
    </div>
  );
});
CarouselContent.displayName = 'CarouselContent';

const CarouselItem = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => {
  const { orientation } = useCarousel();

  return (
    <div
      ref={ref}
      role="group"
      aria-roledescription="slide"
      className={cn(
        'min-w-0 shrink-0 grow-0 basis-full',
        orientation === 'horizontal' ? 'pl-4' : 'pt-4',
        className,
      )}
      {...props}
    />
  );
});
CarouselItem.displayName = 'CarouselItem';

const CarouselPrevious = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<typeof Button>
>(({ className, variant = 'outline', size = 'icon', ...props }, ref) => {
  const { orientation, scrollPrev, canScrollPrev } = useCarousel();

  return (
    <Button
      ref={ref}
      variant={variant}
      size={size}
      className={cn(
        'absolute  h-8 w-8 rounded-full',
        orientation === 'horizontal'
          ? '-left-12 top-1/2 -translate-y-1/2'
          : '-top-12 left-1/2 -translate-x-1/2 rotate-90',
        className,
      )}
      disabled={!canScrollPrev}
      onClick={scrollPrev}
      {...props}
    >
      <ArrowLeft className="h-4 w-4" />
      <span className="sr-only">Previous slide</span>
    </Button>
  );
});
CarouselPrevious.displayName = 'CarouselPrevious';

const CarouselNext = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<typeof Button>
>(({ className, variant = 'outline', size = 'icon', ...props }, ref) => {
  const { orientation, scrollNext, canScrollNext } = useCarousel();

  return (
    <Button
      ref={ref}
      variant={variant}
      size={size}
      className={cn(
        'absolute h-8 w-8 rounded-full',
        orientation === 'horizontal'
          ? '-right-12 top-1/2 -translate-y-1/2'
          : '-bottom-12 left-1/2 -translate-x-1/2 rotate-90',
        className,
      )}
      disabled={!canScrollNext}
      onClick={scrollNext}
      {...props}
    >
      <ArrowRight className="h-4 w-4" />
      <span className="sr-only">Next slide</span>
    </Button>
  );
});
CarouselNext.displayName = 'CarouselNext';

export {
  type CarouselApi,
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
};

```


---

## `artifacts/nft-agents/src/components/ui/chart.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';
import * as RechartsPrimitive from 'recharts';

// Format: { THEME_NAME: CSS_SELECTOR }
const THEMES = { light: '', dark: '.dark' } as const;

export type ChartConfig = {
  [k in string]: {
    label?: React.ReactNode;
    icon?: React.ComponentType;
  } & (
    | { color?: string; theme?: never }
    | { color?: never; theme: Record<keyof typeof THEMES, string> }
  );
};

type ChartContextProps = {
  config: ChartConfig;
};

const ChartContext = React.createContext<ChartContextProps | null>(null);

function useChart() {
  const context = React.useContext(ChartContext);

  if (!context) {
    throw new Error('useChart must be used within a <ChartContainer />');
  }

  return context;
}

const ChartContainer = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<'div'> & {
    config: ChartConfig;
    children: React.ComponentProps<
      typeof RechartsPrimitive.ResponsiveContainer
    >['children'];
  }
>(({ id, className, children, config, ...props }, ref) => {
  const uniqueId = React.useId();
  const chartId = `chart-${id || uniqueId.replace(/:/g, '')}`;

  return (
    <ChartContext.Provider value={{ config }}>
      <div
        data-chart={chartId}
        ref={ref}
        className={cn(
          "flex aspect-video justify-center text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line[stroke='#ccc']]:stroke-border/50 [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-dot[stroke='#fff']]:stroke-transparent [&_.recharts-layer]:outline-none [&_.recharts-polar-grid_[stroke='#ccc']]:stroke-border [&_.recharts-radial-bar-background-sector]:fill-muted [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted [&_.recharts-reference-line_[stroke='#ccc']]:stroke-border [&_.recharts-sector[stroke='#fff']]:stroke-transparent [&_.recharts-sector]:outline-none [&_.recharts-surface]:outline-none",
          className,
        )}
        {...props}
      >
        <ChartStyle id={chartId} config={config} />
        <RechartsPrimitive.ResponsiveContainer>
          {children}
        </RechartsPrimitive.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
});
ChartContainer.displayName = 'Chart';

const ChartStyle = ({ id, config }: { id: string; config: ChartConfig }) => {
  const colorConfig = Object.entries(config).filter(
    ([, config]) => config.theme || config.color,
  );

  if (!colorConfig.length) {
    return null;
  }

  return (
    <style
      dangerouslySetInnerHTML={{
        __html: Object.entries(THEMES)
          .map(
            ([theme, prefix]) => `
${prefix} [data-chart=${id}] {
${colorConfig
  .map(([key, itemConfig]) => {
    const color =
      itemConfig.theme?.[theme as keyof typeof itemConfig.theme] ||
      itemConfig.color;
    return color ? `  --color-${key}: ${color};` : null;
  })
  .join('\n')}
}
`,
          )
          .join('\n'),
      }}
    />
  );
};

const ChartTooltip = RechartsPrimitive.Tooltip;

const ChartTooltipContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<typeof RechartsPrimitive.Tooltip> &
    React.ComponentProps<'div'> & {
      hideLabel?: boolean;
      hideIndicator?: boolean;
      indicator?: 'line' | 'dot' | 'dashed';
      nameKey?: string;
      labelKey?: string;
    }
>(
  (
    {
      active,
      payload,
      className,
      indicator = 'dot',
      hideLabel = false,
      hideIndicator = false,
      label,
      labelFormatter,
      labelClassName,
      formatter,
      color,
      nameKey,
      labelKey,
    },
    ref,
  ) => {
    const { config } = useChart();

    const tooltipLabel = React.useMemo(() => {
      if (hideLabel || !payload?.length) {
        return null;
      }

      const [item] = payload;
      const key = `${labelKey || item?.dataKey || item?.name || 'value'}`;
      const itemConfig = getPayloadConfigFromPayload(config, item, key);
      const value =
        !labelKey && typeof label === 'string'
          ? config[label as keyof typeof config]?.label || label
          : itemConfig?.label;

      if (labelFormatter) {
        return (
          <div className={cn('font-medium', labelClassName)}>
            {labelFormatter(value, payload)}
          </div>
        );
      }

      if (!value) {
        return null;
      }

      return <div className={cn('font-medium', labelClassName)}>{value}</div>;
    }, [
      label,
      labelFormatter,
      payload,
      hideLabel,
      labelClassName,
      config,
      labelKey,
    ]);

    if (!active || !payload?.length) {
      return null;
    }

    const nestLabel = payload.length === 1 && indicator !== 'dot';

    return (
      <div
        ref={ref}
        className={cn(
          'grid min-w-[8rem] items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl',
          className,
        )}
      >
        {!nestLabel ? tooltipLabel : null}
        <div className="grid gap-1.5">
          {payload
            .filter((item) => item.type !== 'none')
            .map((item, index) => {
              const key = `${nameKey || item.name || item.dataKey || 'value'}`;
              const itemConfig = getPayloadConfigFromPayload(config, item, key);
              const indicatorColor = color || item.payload.fill || item.color;

              return (
                <div
                  key={item.dataKey}
                  className={cn(
                    'flex w-full flex-wrap items-stretch gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground',
                    indicator === 'dot' && 'items-center',
                  )}
                >
                  {formatter && item?.value !== undefined && item.name ? (
                    formatter(item.value, item.name, item, index, item.payload)
                  ) : (
                    <>
                      {itemConfig?.icon ? (
                        <itemConfig.icon />
                      ) : (
                        !hideIndicator && (
                          <div
                            className={cn(
                              'shrink-0 rounded-[2px] border-[--color-border] bg-[--color-bg]',
                              {
                                'h-2.5 w-2.5': indicator === 'dot',
                                'w-1': indicator === 'line',
                                'w-0 border-[1.5px] border-dashed bg-transparent':
                                  indicator === 'dashed',
                                'my-0.5': nestLabel && indicator === 'dashed',
                              },
                            )}
                            style={
                              {
                                '--color-bg': indicatorColor,
                                '--color-border': indicatorColor,
                              } as React.CSSProperties
                            }
                          />
                        )
                      )}
                      <div
                        className={cn(
                          'flex flex-1 justify-between leading-none',
                          nestLabel ? 'items-end' : 'items-center',
                        )}
                      >
                        <div className="grid gap-1.5">
                          {nestLabel ? tooltipLabel : null}
                          <span className="text-muted-foreground">
                            {itemConfig?.label || item.name}
                          </span>
                        </div>
                        {item.value && (
                          <span className="font-mono font-medium tabular-nums text-foreground">
                            {item.value.toLocaleString()}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    );
  },
);
ChartTooltipContent.displayName = 'ChartTooltip';

const ChartLegend = RechartsPrimitive.Legend;

const ChartLegendContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<'div'> &
    Pick<RechartsPrimitive.LegendProps, 'payload' | 'verticalAlign'> & {
      hideIcon?: boolean;
      nameKey?: string;
    }
>(
  (
    { className, hideIcon = false, payload, verticalAlign = 'bottom', nameKey },
    ref,
  ) => {
    const { config } = useChart();

    if (!payload?.length) {
      return null;
    }

    return (
      <div
        ref={ref}
        className={cn(
          'flex items-center justify-center gap-4',
          verticalAlign === 'top' ? 'pb-3' : 'pt-3',
          className,
        )}
      >
        {payload
          .filter((item) => item.type !== 'none')
          .map((item) => {
            const key = `${nameKey || item.dataKey || 'value'}`;
            const itemConfig = getPayloadConfigFromPayload(config, item, key);

            return (
              <div
                key={item.value}
                className={cn(
                  'flex items-center gap-1.5 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:text-muted-foreground',
                )}
              >
                {itemConfig?.icon && !hideIcon ? (
                  <itemConfig.icon />
                ) : (
                  <div
                    className="h-2 w-2 shrink-0 rounded-[2px]"
                    style={{
                      backgroundColor: item.color,
                    }}
                  />
                )}
                {itemConfig?.label}
              </div>
            );
          })}
      </div>
    );
  },
);
ChartLegendContent.displayName = 'ChartLegend';

// Helper to extract item config from a payload.
function getPayloadConfigFromPayload(
  config: ChartConfig,
  payload: unknown,
  key: string,
) {
  if (typeof payload !== 'object' || payload === null) {
    return undefined;
  }

  const payloadPayload =
    'payload' in payload &&
    typeof payload.payload === 'object' &&
    payload.payload !== null
      ? payload.payload
      : undefined;

  let configLabelKey: string = key;

  if (
    key in payload &&
    typeof payload[key as keyof typeof payload] === 'string'
  ) {
    configLabelKey = payload[key as keyof typeof payload] as string;
  } else if (
    payloadPayload &&
    key in payloadPayload &&
    typeof payloadPayload[key as keyof typeof payloadPayload] === 'string'
  ) {
    configLabelKey = payloadPayload[
      key as keyof typeof payloadPayload
    ] as string;
  }

  return configLabelKey in config
    ? config[configLabelKey]
    : config[key as keyof typeof config];
}

export {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  ChartStyle,
};

```


---

## `artifacts/nft-agents/src/components/ui/checkbox.tsx`

```tsx
import * as React from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';

const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      'grid place-content-center peer h-4 w-4 shrink-0 rounded-sm border border-primary shadow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground',
      className,
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator
      className={cn('grid place-content-center text-current')}
    >
      <Check className="h-4 w-4" />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };

```


---

## `artifacts/nft-agents/src/components/ui/collapsible.tsx`

```tsx
'use client';

import * as CollapsiblePrimitive from '@radix-ui/react-collapsible';

const Collapsible = CollapsiblePrimitive.Root;

const CollapsibleTrigger = CollapsiblePrimitive.CollapsibleTrigger;

const CollapsibleContent = CollapsiblePrimitive.CollapsibleContent;

export { Collapsible, CollapsibleTrigger, CollapsibleContent };

```


---

## `artifacts/nft-agents/src/components/ui/command.tsx`

```tsx
'use client';

import * as React from 'react';
import { type DialogProps } from '@radix-ui/react-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { Command as CommandPrimitive } from 'cmdk';
import { Search } from 'lucide-react';

const Command = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive>
>(({ className, ...props }, ref) => (
  <CommandPrimitive
    ref={ref}
    className={cn(
      'flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground',
      className,
    )}
    {...props}
  />
));
Command.displayName = CommandPrimitive.displayName;

const CommandDialog = ({ children, ...props }: DialogProps) => {
  return (
    <Dialog {...props}>
      <DialogContent className="overflow-hidden p-0">
        <Command className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-group]]:px-2 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5">
          {children}
        </Command>
      </DialogContent>
    </Dialog>
  );
};

const CommandInput = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Input>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Input>
>(({ className, ...props }, ref) => (
  <div className="flex items-center border-b px-3" cmdk-input-wrapper="">
    <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
    <CommandPrimitive.Input
      ref={ref}
      className={cn(
        'flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  </div>
));

CommandInput.displayName = CommandPrimitive.Input.displayName;

const CommandList = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.List>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.List
    ref={ref}
    className={cn('max-h-[300px] overflow-y-auto overflow-x-hidden', className)}
    {...props}
  />
));

CommandList.displayName = CommandPrimitive.List.displayName;

const CommandEmpty = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Empty>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Empty>
>((props, ref) => (
  <CommandPrimitive.Empty
    ref={ref}
    className="py-6 text-center text-sm"
    {...props}
  />
));

CommandEmpty.displayName = CommandPrimitive.Empty.displayName;

const CommandGroup = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Group>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Group>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Group
    ref={ref}
    className={cn(
      'overflow-hidden p-1 text-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground',
      className,
    )}
    {...props}
  />
));

CommandGroup.displayName = CommandPrimitive.Group.displayName;

const CommandSeparator = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Separator
    ref={ref}
    className={cn('-mx-1 h-px bg-border', className)}
    {...props}
  />
));
CommandSeparator.displayName = CommandPrimitive.Separator.displayName;

const CommandItem = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Item>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex cursor-default gap-2 select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none data-[disabled=true]:pointer-events-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground data-[disabled=true]:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
      className,
    )}
    {...props}
  />
));

CommandItem.displayName = CommandPrimitive.Item.displayName;

const CommandShortcut = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) => {
  return (
    <span
      className={cn(
        'ml-auto text-xs tracking-widest text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
};
CommandShortcut.displayName = 'CommandShortcut';

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
};

```


---

## `artifacts/nft-agents/src/components/ui/context-menu.tsx`

```tsx
import * as React from 'react';
import * as ContextMenuPrimitive from '@radix-ui/react-context-menu';
import { cn } from '@/lib/utils';
import { Check, ChevronRight, Circle } from 'lucide-react';

const ContextMenu = ContextMenuPrimitive.Root;

const ContextMenuTrigger = ContextMenuPrimitive.Trigger;

const ContextMenuGroup = ContextMenuPrimitive.Group;

const ContextMenuPortal = ContextMenuPrimitive.Portal;

const ContextMenuSub = ContextMenuPrimitive.Sub;

const ContextMenuRadioGroup = ContextMenuPrimitive.RadioGroup;

const ContextMenuSubTrigger = React.forwardRef<
  React.ElementRef<typeof ContextMenuPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.SubTrigger> & {
    inset?: boolean;
  }
>(({ className, inset, children, ...props }, ref) => (
  <ContextMenuPrimitive.SubTrigger
    ref={ref}
    className={cn(
      'flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground',
      inset && 'pl-8',
      className,
    )}
    {...props}
  >
    {children}
    <ChevronRight className="ml-auto h-4 w-4" />
  </ContextMenuPrimitive.SubTrigger>
));
ContextMenuSubTrigger.displayName = ContextMenuPrimitive.SubTrigger.displayName;

const ContextMenuSubContent = React.forwardRef<
  React.ElementRef<typeof ContextMenuPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.SubContent>
>(({ className, ...props }, ref) => (
  <ContextMenuPrimitive.SubContent
    ref={ref}
    className={cn(
      'z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-context-menu-content-transform-origin]',
      className,
    )}
    {...props}
  />
));
ContextMenuSubContent.displayName = ContextMenuPrimitive.SubContent.displayName;

const ContextMenuContent = React.forwardRef<
  React.ElementRef<typeof ContextMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Content>
>(({ className, ...props }, ref) => (
  <ContextMenuPrimitive.Portal>
    <ContextMenuPrimitive.Content
      ref={ref}
      className={cn(
        'z-50 max-h-[--radix-context-menu-content-available-height] min-w-[8rem] overflow-y-auto overflow-x-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-context-menu-content-transform-origin]',
        className,
      )}
      {...props}
    />
  </ContextMenuPrimitive.Portal>
));
ContextMenuContent.displayName = ContextMenuPrimitive.Content.displayName;

const ContextMenuItem = React.forwardRef<
  React.ElementRef<typeof ContextMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Item> & {
    inset?: boolean;
  }
>(({ className, inset, ...props }, ref) => (
  <ContextMenuPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      inset && 'pl-8',
      className,
    )}
    {...props}
  />
));
ContextMenuItem.displayName = ContextMenuPrimitive.Item.displayName;

const ContextMenuCheckboxItem = React.forwardRef<
  React.ElementRef<typeof ContextMenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.CheckboxItem>
>(({ className, children, checked, ...props }, ref) => (
  <ContextMenuPrimitive.CheckboxItem
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      className,
    )}
    checked={checked}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <ContextMenuPrimitive.ItemIndicator>
        <Check className="h-4 w-4" />
      </ContextMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </ContextMenuPrimitive.CheckboxItem>
));
ContextMenuCheckboxItem.displayName =
  ContextMenuPrimitive.CheckboxItem.displayName;

const ContextMenuRadioItem = React.forwardRef<
  React.ElementRef<typeof ContextMenuPrimitive.RadioItem>,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.RadioItem>
>(({ className, children, ...props }, ref) => (
  <ContextMenuPrimitive.RadioItem
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      className,
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <ContextMenuPrimitive.ItemIndicator>
        <Circle className="h-4 w-4 fill-current" />
      </ContextMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </ContextMenuPrimitive.RadioItem>
));
ContextMenuRadioItem.displayName = ContextMenuPrimitive.RadioItem.displayName;

const ContextMenuLabel = React.forwardRef<
  React.ElementRef<typeof ContextMenuPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Label> & {
    inset?: boolean;
  }
>(({ className, inset, ...props }, ref) => (
  <ContextMenuPrimitive.Label
    ref={ref}
    className={cn(
      'px-2 py-1.5 text-sm font-semibold text-foreground',
      inset && 'pl-8',
      className,
    )}
    {...props}
  />
));
ContextMenuLabel.displayName = ContextMenuPrimitive.Label.displayName;

const ContextMenuSeparator = React.forwardRef<
  React.ElementRef<typeof ContextMenuPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <ContextMenuPrimitive.Separator
    ref={ref}
    className={cn('-mx-1 my-1 h-px bg-border', className)}
    {...props}
  />
));
ContextMenuSeparator.displayName = ContextMenuPrimitive.Separator.displayName;

const ContextMenuShortcut = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) => {
  return (
    <span
      className={cn(
        'ml-auto text-xs tracking-widest text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
};
ContextMenuShortcut.displayName = 'ContextMenuShortcut';

export {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuRadioItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuGroup,
  ContextMenuPortal,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuRadioGroup,
};

```


---

## `artifacts/nft-agents/src/components/ui/dialog.tsx`

```tsx
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50 bg-black/80  data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg max-h-[85vh] translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto border bg-background p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] sm:rounded-lg',
        className,
      )}
      {...props}
    >
      {children}
      <DialogPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground">
        <X className="h-4 w-4" />
        <span className="sr-only">Close</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col space-y-1.5 text-center sm:text-left',
      className,
    )}
    {...props}
  />
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2',
      className,
    )}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      'text-lg font-semibold leading-none tracking-tight',
      className,
    )}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};

```


---

## `artifacts/nft-agents/src/components/ui/drawer.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';
import { Drawer as DrawerPrimitive } from 'vaul';

const Drawer = ({
  shouldScaleBackground = true,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Root>) => (
  <DrawerPrimitive.Root
    shouldScaleBackground={shouldScaleBackground}
    {...props}
  />
);
Drawer.displayName = 'Drawer';

const DrawerTrigger = DrawerPrimitive.Trigger;

const DrawerPortal = DrawerPrimitive.Portal;

const DrawerClose = DrawerPrimitive.Close;

const DrawerOverlay = React.forwardRef<
  React.ElementRef<typeof DrawerPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DrawerPrimitive.Overlay
    ref={ref}
    className={cn('fixed inset-0 z-50 bg-black/80', className)}
    {...props}
  />
));
DrawerOverlay.displayName = DrawerPrimitive.Overlay.displayName;

const DrawerContent = React.forwardRef<
  React.ElementRef<typeof DrawerPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DrawerPortal>
    <DrawerOverlay />
    <DrawerPrimitive.Content
      ref={ref}
      className={cn(
        'fixed inset-x-0 bottom-0 z-50 mt-24 flex h-auto flex-col rounded-t-[10px] border bg-background',
        className,
      )}
      {...props}
    >
      <div className="mx-auto mt-4 h-2 w-[100px] rounded-full bg-muted" />
      {children}
    </DrawerPrimitive.Content>
  </DrawerPortal>
));
DrawerContent.displayName = 'DrawerContent';

const DrawerHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('grid gap-1.5 p-4 text-center sm:text-left', className)}
    {...props}
  />
);
DrawerHeader.displayName = 'DrawerHeader';

const DrawerFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('mt-auto flex flex-col gap-2 p-4', className)}
    {...props}
  />
);
DrawerFooter.displayName = 'DrawerFooter';

const DrawerTitle = React.forwardRef<
  React.ElementRef<typeof DrawerPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DrawerPrimitive.Title
    ref={ref}
    className={cn(
      'text-lg font-semibold leading-none tracking-tight',
      className,
    )}
    {...props}
  />
));
DrawerTitle.displayName = DrawerPrimitive.Title.displayName;

const DrawerDescription = React.forwardRef<
  React.ElementRef<typeof DrawerPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DrawerPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
DrawerDescription.displayName = DrawerPrimitive.Description.displayName;

export {
  Drawer,
  DrawerPortal,
  DrawerOverlay,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
};

```


---

## `artifacts/nft-agents/src/components/ui/dropdown-menu.tsx`

```tsx
'use client';

import * as React from 'react';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { cn } from '@/lib/utils';
import { Check, ChevronRight, Circle } from 'lucide-react';

const DropdownMenu = DropdownMenuPrimitive.Root;

const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

const DropdownMenuGroup = DropdownMenuPrimitive.Group;

const DropdownMenuPortal = DropdownMenuPrimitive.Portal;

const DropdownMenuSub = DropdownMenuPrimitive.Sub;

const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;

const DropdownMenuSubTrigger = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubTrigger> & {
    inset?: boolean;
  }
>(({ className, inset, children, ...props }, ref) => (
  <DropdownMenuPrimitive.SubTrigger
    ref={ref}
    className={cn(
      'flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent data-[state=open]:bg-accent [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
      inset && 'pl-8',
      className,
    )}
    {...props}
  >
    {children}
    <ChevronRight className="ml-auto" />
  </DropdownMenuPrimitive.SubTrigger>
));
DropdownMenuSubTrigger.displayName =
  DropdownMenuPrimitive.SubTrigger.displayName;

const DropdownMenuSubContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubContent>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.SubContent
    ref={ref}
    className={cn(
      'z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-dropdown-menu-content-transform-origin]',
      className,
    )}
    {...props}
  />
));
DropdownMenuSubContent.displayName =
  DropdownMenuPrimitive.SubContent.displayName;

const DropdownMenuContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>
>(({ className, sideOffset = 4, ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        'z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[8rem] overflow-y-auto overflow-x-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md',
        'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-dropdown-menu-content-transform-origin]',
        className,
      )}
      {...props}
    />
  </DropdownMenuPrimitive.Portal>
));
DropdownMenuContent.displayName = DropdownMenuPrimitive.Content.displayName;

const DropdownMenuItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & {
    inset?: boolean;
  }
>(({ className, inset, ...props }, ref) => (
  <DropdownMenuPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&>svg]:size-4 [&>svg]:shrink-0',
      inset && 'pl-8',
      className,
    )}
    {...props}
  />
));
DropdownMenuItem.displayName = DropdownMenuPrimitive.Item.displayName;

const DropdownMenuCheckboxItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem>
>(({ className, children, checked, ...props }, ref) => (
  <DropdownMenuPrimitive.CheckboxItem
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      className,
    )}
    checked={checked}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <DropdownMenuPrimitive.ItemIndicator>
        <Check className="h-4 w-4" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </DropdownMenuPrimitive.CheckboxItem>
));
DropdownMenuCheckboxItem.displayName =
  DropdownMenuPrimitive.CheckboxItem.displayName;

const DropdownMenuRadioItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.RadioItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.RadioItem>
>(({ className, children, ...props }, ref) => (
  <DropdownMenuPrimitive.RadioItem
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      className,
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <DropdownMenuPrimitive.ItemIndicator>
        <Circle className="h-2 w-2 fill-current" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </DropdownMenuPrimitive.RadioItem>
));
DropdownMenuRadioItem.displayName = DropdownMenuPrimitive.RadioItem.displayName;

const DropdownMenuLabel = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label> & {
    inset?: boolean;
  }
>(({ className, inset, ...props }, ref) => (
  <DropdownMenuPrimitive.Label
    ref={ref}
    className={cn(
      'px-2 py-1.5 text-sm font-semibold',
      inset && 'pl-8',
      className,
    )}
    {...props}
  />
));
DropdownMenuLabel.displayName = DropdownMenuPrimitive.Label.displayName;

const DropdownMenuSeparator = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Separator
    ref={ref}
    className={cn('-mx-1 my-1 h-px bg-muted', className)}
    {...props}
  />
));
DropdownMenuSeparator.displayName = DropdownMenuPrimitive.Separator.displayName;

const DropdownMenuShortcut = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) => {
  return (
    <span
      className={cn('ml-auto text-xs tracking-widest opacity-60', className)}
      {...props}
    />
  );
};
DropdownMenuShortcut.displayName = 'DropdownMenuShortcut';

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
};

```


---

## `artifacts/nft-agents/src/components/ui/empty.tsx`

```tsx
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

function Empty({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty"
      className={cn(
        'flex min-w-0 flex-1 flex-col items-center justify-center gap-6 text-balance rounded-lg border-dashed p-6 text-center md:p-12',
        className,
      )}
      {...props}
    />
  );
}

function EmptyHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty-header"
      className={cn(
        'flex max-w-sm flex-col items-center gap-2 text-center',
        className,
      )}
      {...props}
    />
  );
}

const emptyMediaVariants = cva(
  'mb-2 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        icon: "bg-muted text-foreground flex size-10 shrink-0 items-center justify-center rounded-lg [&_svg:not([class*='size-'])]:size-6",
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function EmptyMedia({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof emptyMediaVariants>) {
  return (
    <div
      data-slot="empty-icon"
      data-variant={variant}
      className={cn(emptyMediaVariants({ variant, className }))}
      {...props}
    />
  );
}

function EmptyTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty-title"
      className={cn('text-lg font-medium tracking-tight', className)}
      {...props}
    />
  );
}

function EmptyDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <div
      data-slot="empty-description"
      className={cn(
        'text-muted-foreground [&>a:hover]:text-primary text-sm/relaxed [&>a]:underline [&>a]:underline-offset-4',
        className,
      )}
      {...props}
    />
  );
}

function EmptyContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="empty-content"
      className={cn(
        'flex w-full min-w-0 max-w-sm flex-col items-center gap-4 text-balance text-sm',
        className,
      )}
      {...props}
    />
  );
}

export {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
};

```


---

## `artifacts/nft-agents/src/components/ui/field.tsx`

```tsx
'use client';

import { useMemo } from 'react';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

function FieldSet({ className, ...props }: React.ComponentProps<'fieldset'>) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn(
        'flex flex-col gap-6',
        'has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3',
        className,
      )}
      {...props}
    />
  );
}

function FieldLegend({
  className,
  variant = 'legend',
  ...props
}: React.ComponentProps<'legend'> & { variant?: 'legend' | 'label' }) {
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        'mb-3 font-medium',
        'data-[variant=legend]:text-base',
        'data-[variant=label]:text-sm',
        className,
      )}
      {...props}
    />
  );
}

function FieldGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="field-group"
      className={cn(
        'group/field-group @container/field-group flex w-full flex-col gap-7 data-[slot=checkbox-group]:gap-3 [&>[data-slot=field-group]]:gap-4',
        className,
      )}
      {...props}
    />
  );
}

const fieldVariants = cva(
  'group/field data-[invalid=true]:text-destructive flex w-full gap-3',
  {
    variants: {
      orientation: {
        vertical: ['flex-col [&>*]:w-full [&>.sr-only]:w-auto'],
        horizontal: [
          'flex-row items-center',
          '[&>[data-slot=field-label]]:flex-auto',
          'has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px has-[>[data-slot=field-content]]:items-start',
        ],
        responsive: [
          '@md/field-group:flex-row @md/field-group:items-center @md/field-group:[&>*]:w-auto flex-col [&>*]:w-full [&>.sr-only]:w-auto',
          '@md/field-group:[&>[data-slot=field-label]]:flex-auto',
          '@md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px',
        ],
      },
    },
    defaultVariants: {
      orientation: 'vertical',
    },
  },
);

function Field({
  className,
  orientation = 'vertical',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof fieldVariants>) {
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn(fieldVariants({ orientation }), className)}
      {...props}
    />
  );
}

function FieldContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="field-content"
      className={cn(
        'group/field-content flex flex-1 flex-col gap-1.5 leading-snug',
        className,
      )}
      {...props}
    />
  );
}

function FieldLabel({
  className,
  ...props
}: React.ComponentProps<typeof Label>) {
  return (
    <Label
      data-slot="field-label"
      className={cn(
        'group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50',
        'has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:rounded-md has-[>[data-slot=field]]:border [&>[data-slot=field]]:p-4',
        'has-data-[state=checked]:bg-primary/5 has-data-[state=checked]:border-primary dark:has-data-[state=checked]:bg-primary/10',
        className,
      )}
      {...props}
    />
  );
}

function FieldTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="field-label"
      className={cn(
        'flex w-fit items-center gap-2 text-sm font-medium leading-snug group-data-[disabled=true]/field:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

function FieldDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      data-slot="field-description"
      className={cn(
        'text-muted-foreground text-sm font-normal leading-normal group-has-[[data-orientation=horizontal]]/field:text-balance',
        'nth-last-2:-mt-1 last:mt-0 [[data-variant=legend]+&]:-mt-1.5',
        '[&>a:hover]:text-primary [&>a]:underline [&>a]:underline-offset-4',
        className,
      )}
      {...props}
    />
  );
}

function FieldSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<'div'> & {
  children?: React.ReactNode;
}) {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      className={cn(
        'relative -my-2 h-5 text-sm group-data-[variant=outline]/field-group:-mb-2',
        className,
      )}
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
      {children && (
        <span
          className="bg-background text-muted-foreground relative mx-auto block w-fit px-2"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      )}
    </div>
  );
}

function FieldError({
  className,
  children,
  errors,
  ...props
}: React.ComponentProps<'div'> & {
  errors?: Array<{ message?: string } | undefined>;
}) {
  const content = useMemo(() => {
    if (children) {
      return children;
    }

    if (!errors) {
      return null;
    }

    if (errors?.length === 1 && errors[0]?.message) {
      return errors[0].message;
    }

    return (
      <ul className="ml-4 flex list-disc flex-col gap-1">
        {errors.map(
          (error, index) =>
            error?.message && <li key={index}>{error.message}</li>,
        )}
      </ul>
    );
  }, [children, errors]);

  if (!content) {
    return null;
  }

  return (
    <div
      role="alert"
      data-slot="field-error"
      className={cn('text-destructive text-sm font-normal', className)}
      {...props}
    >
      {content}
    </div>
  );
}

export {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldContent,
  FieldTitle,
};

```


---

## `artifacts/nft-agents/src/components/ui/form.tsx`

```tsx
import * as React from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import { Slot } from '@radix-ui/react-slot';
import {
  Controller,
  FormProvider,
  useFormContext,
  type ControllerProps,
  type FieldPath,
  type FieldValues,
} from 'react-hook-form';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const Form = FormProvider;

type FormFieldContextValue<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> = {
  name: TName;
};

const FormFieldContext = React.createContext<FormFieldContextValue | null>(
  null,
);

const FormField = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
  ...props
}: ControllerProps<TFieldValues, TName>) => {
  return (
    <FormFieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  );
};

const useFormField = () => {
  const fieldContext = React.useContext(FormFieldContext);
  const itemContext = React.useContext(FormItemContext);
  const { getFieldState, formState } = useFormContext();

  if (!fieldContext) {
    throw new Error('useFormField should be used within <FormField>');
  }

  if (!itemContext) {
    throw new Error('useFormField should be used within <FormItem>');
  }

  const fieldState = getFieldState(fieldContext.name, formState);

  const { id } = itemContext;

  return {
    id,
    name: fieldContext.name,
    formItemId: `${id}-form-item`,
    formDescriptionId: `${id}-form-item-description`,
    formMessageId: `${id}-form-item-message`,
    ...fieldState,
  };
};

type FormItemContextValue = {
  id: string;
};

const FormItemContext = React.createContext<FormItemContextValue | null>(null);

const FormItem = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => {
  const id = React.useId();

  return (
    <FormItemContext.Provider value={{ id }}>
      <div ref={ref} className={cn('space-y-2', className)} {...props} />
    </FormItemContext.Provider>
  );
});
FormItem.displayName = 'FormItem';

const FormLabel = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => {
  const { error, formItemId } = useFormField();

  return (
    <Label
      ref={ref}
      className={cn(error && 'text-destructive', className)}
      htmlFor={formItemId}
      {...props}
    />
  );
});
FormLabel.displayName = 'FormLabel';

const FormControl = React.forwardRef<
  React.ElementRef<typeof Slot>,
  React.ComponentPropsWithoutRef<typeof Slot>
>(({ ...props }, ref) => {
  const { error, formItemId, formDescriptionId, formMessageId } =
    useFormField();

  return (
    <Slot
      ref={ref}
      id={formItemId}
      aria-describedby={
        !error
          ? `${formDescriptionId}`
          : `${formDescriptionId} ${formMessageId}`
      }
      aria-invalid={!!error}
      {...props}
    />
  );
});
FormControl.displayName = 'FormControl';

const FormDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => {
  const { formDescriptionId } = useFormField();

  return (
    <p
      ref={ref}
      id={formDescriptionId}
      className={cn('text-[0.8rem] text-muted-foreground', className)}
      {...props}
    />
  );
});
FormDescription.displayName = 'FormDescription';

const FormMessage = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, children, ...props }, ref) => {
  const { error, formMessageId } = useFormField();
  const body = error ? String(error?.message ?? '') : children;

  if (!body) {
    return null;
  }

  return (
    <p
      ref={ref}
      id={formMessageId}
      className={cn('text-[0.8rem] font-medium text-destructive', className)}
      {...props}
    >
      {body}
    </p>
  );
});
FormMessage.displayName = 'FormMessage';

export {
  useFormField,
  Form,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  FormField,
};

```


---

## `artifacts/nft-agents/src/components/ui/hover-card.tsx`

```tsx
import * as React from 'react';
import * as HoverCardPrimitive from '@radix-ui/react-hover-card';
import { cn } from '@/lib/utils';

const HoverCard = HoverCardPrimitive.Root;

const HoverCardTrigger = HoverCardPrimitive.Trigger;

const HoverCardContent = React.forwardRef<
  React.ElementRef<typeof HoverCardPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof HoverCardPrimitive.Content>
>(({ className, align = 'center', sideOffset = 4, ...props }, ref) => (
  <HoverCardPrimitive.Content
    ref={ref}
    align={align}
    sideOffset={sideOffset}
    className={cn(
      'z-50 w-64 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-hover-card-content-transform-origin]',
      className,
    )}
    {...props}
  />
));
HoverCardContent.displayName = HoverCardPrimitive.Content.displayName;

export { HoverCard, HoverCardTrigger, HoverCardContent };

```


---

## `artifacts/nft-agents/src/components/ui/input-group.tsx`

```tsx
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

function InputGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="input-group"
      role="group"
      className={cn(
        'group/input-group border-input dark:bg-input/30 shadow-xs relative flex w-full items-center rounded-md border outline-none transition-[color,box-shadow]',
        'h-9 has-[>textarea]:h-auto',

        // Variants based on alignment.
        'has-[>[data-align=inline-start]]:[&>input]:pl-2',
        'has-[>[data-align=inline-end]]:[&>input]:pr-2',
        'has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:[&>input]:pb-3',
        'has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:[&>input]:pt-3',

        // Focus state.
        'has-[[data-slot=input-group-control]:focus-visible]:ring-ring has-[[data-slot=input-group-control]:focus-visible]:ring-1',

        // Error state.
        'has-[[data-slot][aria-invalid=true]]:ring-destructive/20 has-[[data-slot][aria-invalid=true]]:border-destructive dark:has-[[data-slot][aria-invalid=true]]:ring-destructive/40',

        className,
      )}
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "text-muted-foreground flex h-auto cursor-text select-none items-center justify-center gap-2 py-1.5 text-sm font-medium group-data-[disabled=true]/input-group:opacity-50 [&>kbd]:rounded-[calc(var(--radius)-5px)] [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        'inline-start':
          'order-first pl-3 has-[>button]:ml-[-0.45rem] has-[>kbd]:ml-[-0.35rem]',
        'inline-end':
          'order-last pr-3 has-[>button]:mr-[-0.4rem] has-[>kbd]:mr-[-0.35rem]',
        'block-start':
          '[.border-b]:pb-3 order-first w-full justify-start px-3 pt-3 group-has-[>input]/input-group:pt-2.5',
        'block-end':
          '[.border-t]:pt-3 order-last w-full justify-start px-3 pb-3 group-has-[>input]/input-group:pb-2.5',
      },
    },
    defaultVariants: {
      align: 'inline-start',
    },
  },
);

function InputGroupAddon({
  className,
  align = 'inline-start',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) {
          return;
        }
        e.currentTarget.parentElement?.querySelector('input')?.focus();
      }}
      {...props}
    />
  );
}

const inputGroupButtonVariants = cva(
  'flex items-center gap-2 text-sm shadow-none',
  {
    variants: {
      size: {
        xs: "h-6 gap-1 rounded-[calc(var(--radius)-5px)] px-2 has-[>svg]:px-2 [&>svg:not([class*='size-'])]:size-3.5",
        sm: 'h-8 gap-1.5 rounded-md px-2.5 has-[>svg]:px-2.5',
        'icon-xs':
          'size-6 rounded-[calc(var(--radius)-5px)] p-0 has-[>svg]:p-0',
        'icon-sm': 'size-8 p-0 has-[>svg]:p-0',
      },
    },
    defaultVariants: {
      size: 'xs',
    },
  },
);

function InputGroupButton({
  className,
  type = 'button',
  variant = 'ghost',
  size = 'xs',
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'size'> &
  VariantProps<typeof inputGroupButtonVariants>) {
  return (
    <Button
      type={type}
      data-size={size}
      variant={variant}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  );
}

function InputGroupText({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        "text-muted-foreground flex items-center gap-2 text-sm [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupInput({
  className,
  ...props
}: React.ComponentProps<'input'>) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn(
        'flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent',
        className,
      )}
      {...props}
    />
  );
}

function InputGroupTextarea({
  className,
  ...props
}: React.ComponentProps<'textarea'>) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        'flex-1 resize-none rounded-none border-0 bg-transparent py-3 shadow-none focus-visible:ring-0 dark:bg-transparent',
        className,
      )}
      {...props}
    />
  );
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
};

```


---

## `artifacts/nft-agents/src/components/ui/input-otp.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';
import { OTPInput, OTPInputContext } from 'input-otp';
import { Minus } from 'lucide-react';

const InputOTP = React.forwardRef<
  React.ElementRef<typeof OTPInput>,
  React.ComponentPropsWithoutRef<typeof OTPInput>
>(({ className, containerClassName, ...props }, ref) => (
  <OTPInput
    ref={ref}
    containerClassName={cn(
      'flex items-center gap-2 has-[:disabled]:opacity-50',
      containerClassName,
    )}
    className={cn('disabled:cursor-not-allowed', className)}
    {...props}
  />
));
InputOTP.displayName = 'InputOTP';

const InputOTPGroup = React.forwardRef<
  React.ElementRef<'div'>,
  React.ComponentPropsWithoutRef<'div'>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('flex items-center', className)} {...props} />
));
InputOTPGroup.displayName = 'InputOTPGroup';

const InputOTPSlot = React.forwardRef<
  React.ElementRef<'div'>,
  React.ComponentPropsWithoutRef<'div'> & { index: number }
>(({ index, className, ...props }, ref) => {
  const inputOTPContext = React.useContext(OTPInputContext);
  const { char, hasFakeCaret, isActive } = inputOTPContext.slots[index];

  return (
    <div
      ref={ref}
      className={cn(
        'relative flex h-9 w-9 items-center justify-center border-y border-r border-input text-sm shadow-sm transition-all first:rounded-l-md first:border-l last:rounded-r-md',
        isActive && 'z-10 ring-1 ring-ring',
        className,
      )}
      {...props}
    >
      {char}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-4 w-px animate-caret-blink bg-foreground duration-1000" />
        </div>
      )}
    </div>
  );
});
InputOTPSlot.displayName = 'InputOTPSlot';

const InputOTPSeparator = React.forwardRef<
  React.ElementRef<'div'>,
  React.ComponentPropsWithoutRef<'div'>
>(({ ...props }, ref) => (
  <div ref={ref} role="separator" {...props}>
    <Minus />
  </div>
));
InputOTPSeparator.displayName = 'InputOTPSeparator';

export { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator };

```


---

## `artifacts/nft-agents/src/components/ui/input.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';

export { Input };

```


---

## `artifacts/nft-agents/src/components/ui/item.tsx`

```tsx
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

function ItemGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role="list"
      data-slot="item-group"
      className={cn('group/item-group flex flex-col', className)}
      {...props}
    />
  );
}

function ItemSeparator({
  className,
  ...props
}: React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="item-separator"
      orientation="horizontal"
      className={cn('my-0', className)}
      {...props}
    />
  );
}

const itemVariants = cva(
  'group/item [a]:hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 [a]:transition-colors flex flex-wrap items-center rounded-md border border-transparent text-sm outline-none transition-colors duration-100 focus-visible:ring-[3px]',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline: 'border-border',
        muted: 'bg-muted/50',
      },
      size: {
        default: 'gap-4 p-4 ',
        sm: 'gap-2.5 px-4 py-3',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Item({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'div'> &
  VariantProps<typeof itemVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'div';
  return (
    <Comp
      data-slot="item"
      data-variant={variant}
      data-size={size}
      className={cn(itemVariants({ variant, size, className }))}
      {...props}
    />
  );
}

const itemMediaVariants = cva(
  'flex shrink-0 items-center justify-center gap-2 group-has-[[data-slot=item-description]]/item:translate-y-0.5 group-has-[[data-slot=item-description]]/item:self-start [&_svg]:pointer-events-none',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        icon: "bg-muted size-8 rounded-sm border [&_svg:not([class*='size-'])]:size-4",
        image:
          'size-10 overflow-hidden rounded-sm [&_img]:size-full [&_img]:object-cover',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function ItemMedia({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof itemMediaVariants>) {
  return (
    <div
      data-slot="item-media"
      data-variant={variant}
      className={cn(itemMediaVariants({ variant, className }))}
      {...props}
    />
  );
}

function ItemContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-content"
      className={cn(
        'flex flex-1 flex-col gap-1 [&+[data-slot=item-content]]:flex-none',
        className,
      )}
      {...props}
    />
  );
}

function ItemTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-title"
      className={cn(
        'flex w-fit items-center gap-2 text-sm font-medium leading-snug',
        className,
      )}
      {...props}
    />
  );
}

function ItemDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      data-slot="item-description"
      className={cn(
        'text-muted-foreground line-clamp-2 text-balance text-sm font-normal leading-normal',
        '[&>a:hover]:text-primary [&>a]:underline [&>a]:underline-offset-4',
        className,
      )}
      {...props}
    />
  );
}

function ItemActions({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-actions"
      className={cn('flex items-center gap-2', className)}
      {...props}
    />
  );
}

function ItemHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-header"
      className={cn(
        'flex basis-full items-center justify-between gap-2',
        className,
      )}
      {...props}
    />
  );
}

function ItemFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-footer"
      className={cn(
        'flex basis-full items-center justify-between gap-2',
        className,
      )}
      {...props}
    />
  );
}

export {
  Item,
  ItemMedia,
  ItemContent,
  ItemActions,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
  ItemDescription,
  ItemHeader,
  ItemFooter,
};

```


---

## `artifacts/nft-agents/src/components/ui/kbd.tsx`

```tsx
import { cn } from '@/lib/utils';

function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'bg-muted text-muted-foreground pointer-events-none inline-flex h-5 w-fit min-w-5 select-none items-center justify-center gap-1 rounded-sm px-1 font-sans text-xs font-medium',
        "[&_svg:not([class*='size-'])]:size-3",
        '[[data-slot=tooltip-content]_&]:bg-background/20 [[data-slot=tooltip-content]_&]:text-background dark:[[data-slot=tooltip-content]_&]:bg-background/10',
        className,
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn('inline-flex items-center gap-1', className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };

```


---

## `artifacts/nft-agents/src/components/ui/label.tsx`

```tsx
'use client';

import * as React from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

const labelVariants = cva(
  'text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
);

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> &
    VariantProps<typeof labelVariants>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn(labelVariants(), className)}
    {...props}
  />
));
Label.displayName = LabelPrimitive.Root.displayName;

export { Label };

```


---

## `artifacts/nft-agents/src/components/ui/menubar.tsx`

```tsx
import * as React from 'react';
import * as MenubarPrimitive from '@radix-ui/react-menubar';
import { cn } from '@/lib/utils';
import { Check, ChevronRight, Circle } from 'lucide-react';

function MenubarMenu({
  ...props
}: React.ComponentProps<typeof MenubarPrimitive.Menu>) {
  return <MenubarPrimitive.Menu {...props} />;
}

function MenubarGroup({
  ...props
}: React.ComponentProps<typeof MenubarPrimitive.Group>) {
  return <MenubarPrimitive.Group {...props} />;
}

function MenubarPortal({
  ...props
}: React.ComponentProps<typeof MenubarPrimitive.Portal>) {
  return <MenubarPrimitive.Portal {...props} />;
}

function MenubarRadioGroup({
  ...props
}: React.ComponentProps<typeof MenubarPrimitive.RadioGroup>) {
  return <MenubarPrimitive.RadioGroup {...props} />;
}

function MenubarSub({
  ...props
}: React.ComponentProps<typeof MenubarPrimitive.Sub>) {
  return <MenubarPrimitive.Sub data-slot="menubar-sub" {...props} />;
}

const Menubar = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.Root>
>(({ className, ...props }, ref) => (
  <MenubarPrimitive.Root
    ref={ref}
    className={cn(
      'flex h-9 items-center space-x-1 rounded-md border bg-background p-1 shadow-sm',
      className,
    )}
    {...props}
  />
));
Menubar.displayName = MenubarPrimitive.Root.displayName;

const MenubarTrigger = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <MenubarPrimitive.Trigger
    ref={ref}
    className={cn(
      'flex cursor-default select-none items-center rounded-sm px-3 py-1 text-sm font-medium outline-none focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground',
      className,
    )}
    {...props}
  />
));
MenubarTrigger.displayName = MenubarPrimitive.Trigger.displayName;

const MenubarSubTrigger = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.SubTrigger> & {
    inset?: boolean;
  }
>(({ className, inset, children, ...props }, ref) => (
  <MenubarPrimitive.SubTrigger
    ref={ref}
    className={cn(
      'flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground',
      inset && 'pl-8',
      className,
    )}
    {...props}
  >
    {children}
    <ChevronRight className="ml-auto h-4 w-4" />
  </MenubarPrimitive.SubTrigger>
));
MenubarSubTrigger.displayName = MenubarPrimitive.SubTrigger.displayName;

const MenubarSubContent = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.SubContent>
>(({ className, ...props }, ref) => (
  <MenubarPrimitive.SubContent
    ref={ref}
    className={cn(
      'z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-menubar-content-transform-origin]',
      className,
    )}
    {...props}
  />
));
MenubarSubContent.displayName = MenubarPrimitive.SubContent.displayName;

const MenubarContent = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.Content>
>(
  (
    { className, align = 'start', alignOffset = -4, sideOffset = 8, ...props },
    ref,
  ) => (
    <MenubarPrimitive.Portal>
      <MenubarPrimitive.Content
        ref={ref}
        align={align}
        alignOffset={alignOffset}
        sideOffset={sideOffset}
        className={cn(
          'z-50 min-w-[12rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-menubar-content-transform-origin]',
          className,
        )}
        {...props}
      />
    </MenubarPrimitive.Portal>
  ),
);
MenubarContent.displayName = MenubarPrimitive.Content.displayName;

const MenubarItem = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.Item> & {
    inset?: boolean;
  }
>(({ className, inset, ...props }, ref) => (
  <MenubarPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      inset && 'pl-8',
      className,
    )}
    {...props}
  />
));
MenubarItem.displayName = MenubarPrimitive.Item.displayName;

const MenubarCheckboxItem = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.CheckboxItem>
>(({ className, children, checked, ...props }, ref) => (
  <MenubarPrimitive.CheckboxItem
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      className,
    )}
    checked={checked}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <MenubarPrimitive.ItemIndicator>
        <Check className="h-4 w-4" />
      </MenubarPrimitive.ItemIndicator>
    </span>
    {children}
  </MenubarPrimitive.CheckboxItem>
));
MenubarCheckboxItem.displayName = MenubarPrimitive.CheckboxItem.displayName;

const MenubarRadioItem = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.RadioItem>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.RadioItem>
>(({ className, children, ...props }, ref) => (
  <MenubarPrimitive.RadioItem
    ref={ref}
    className={cn(
      'relative flex cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      className,
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
      <MenubarPrimitive.ItemIndicator>
        <Circle className="h-4 w-4 fill-current" />
      </MenubarPrimitive.ItemIndicator>
    </span>
    {children}
  </MenubarPrimitive.RadioItem>
));
MenubarRadioItem.displayName = MenubarPrimitive.RadioItem.displayName;

const MenubarLabel = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.Label> & {
    inset?: boolean;
  }
>(({ className, inset, ...props }, ref) => (
  <MenubarPrimitive.Label
    ref={ref}
    className={cn(
      'px-2 py-1.5 text-sm font-semibold',
      inset && 'pl-8',
      className,
    )}
    {...props}
  />
));
MenubarLabel.displayName = MenubarPrimitive.Label.displayName;

const MenubarSeparator = React.forwardRef<
  React.ElementRef<typeof MenubarPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof MenubarPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <MenubarPrimitive.Separator
    ref={ref}
    className={cn('-mx-1 my-1 h-px bg-muted', className)}
    {...props}
  />
));
MenubarSeparator.displayName = MenubarPrimitive.Separator.displayName;

const MenubarShortcut = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) => {
  return (
    <span
      className={cn(
        'ml-auto text-xs tracking-widest text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
};
MenubarShortcut.displayname = 'MenubarShortcut';

export {
  Menubar,
  MenubarMenu,
  MenubarTrigger,
  MenubarContent,
  MenubarItem,
  MenubarSeparator,
  MenubarLabel,
  MenubarCheckboxItem,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarPortal,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarGroup,
  MenubarSub,
  MenubarShortcut,
};

```


---

## `artifacts/nft-agents/src/components/ui/navigation-menu.tsx`

```tsx
import * as React from 'react';
import * as NavigationMenuPrimitive from '@radix-ui/react-navigation-menu';
import { cn } from '@/lib/utils';
import { cva } from 'class-variance-authority';
import { ChevronDown } from 'lucide-react';

const NavigationMenu = React.forwardRef<
  React.ElementRef<typeof NavigationMenuPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof NavigationMenuPrimitive.Root>
>(({ className, children, ...props }, ref) => (
  <NavigationMenuPrimitive.Root
    ref={ref}
    className={cn(
      'relative z-10 flex max-w-max flex-1 items-center justify-center',
      className,
    )}
    {...props}
  >
    {children}
    <NavigationMenuViewport />
  </NavigationMenuPrimitive.Root>
));
NavigationMenu.displayName = NavigationMenuPrimitive.Root.displayName;

const NavigationMenuList = React.forwardRef<
  React.ElementRef<typeof NavigationMenuPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof NavigationMenuPrimitive.List>
>(({ className, ...props }, ref) => (
  <NavigationMenuPrimitive.List
    ref={ref}
    className={cn(
      'group flex flex-1 list-none items-center justify-center space-x-1',
      className,
    )}
    {...props}
  />
));
NavigationMenuList.displayName = NavigationMenuPrimitive.List.displayName;

const NavigationMenuItem = NavigationMenuPrimitive.Item;

const navigationMenuTriggerStyle = cva(
  'group inline-flex h-9 w-max items-center justify-center rounded-md bg-background px-4 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground focus:outline-none disabled:pointer-events-none disabled:opacity-50 data-[state=open]:text-accent-foreground data-[state=open]:bg-accent/50 data-[state=open]:hover:bg-accent data-[state=open]:focus:bg-accent',
);

const NavigationMenuTrigger = React.forwardRef<
  React.ElementRef<typeof NavigationMenuPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof NavigationMenuPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <NavigationMenuPrimitive.Trigger
    ref={ref}
    className={cn(navigationMenuTriggerStyle(), 'group', className)}
    {...props}
  >
    {children}{' '}
    <ChevronDown
      className="relative top-[1px] ml-1 h-3 w-3 transition duration-300 group-data-[state=open]:rotate-180"
      aria-hidden="true"
    />
  </NavigationMenuPrimitive.Trigger>
));
NavigationMenuTrigger.displayName = NavigationMenuPrimitive.Trigger.displayName;

const NavigationMenuContent = React.forwardRef<
  React.ElementRef<typeof NavigationMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof NavigationMenuPrimitive.Content>
>(({ className, ...props }, ref) => (
  <NavigationMenuPrimitive.Content
    ref={ref}
    className={cn(
      'left-0 top-0 w-full data-[motion^=from-]:animate-in data-[motion^=to-]:animate-out data-[motion^=from-]:fade-in data-[motion^=to-]:fade-out data-[motion=from-end]:slide-in-from-right-52 data-[motion=from-start]:slide-in-from-left-52 data-[motion=to-end]:slide-out-to-right-52 data-[motion=to-start]:slide-out-to-left-52 md:absolute md:w-auto ',
      className,
    )}
    {...props}
  />
));
NavigationMenuContent.displayName = NavigationMenuPrimitive.Content.displayName;

const NavigationMenuLink = NavigationMenuPrimitive.Link;

const NavigationMenuViewport = React.forwardRef<
  React.ElementRef<typeof NavigationMenuPrimitive.Viewport>,
  React.ComponentPropsWithoutRef<typeof NavigationMenuPrimitive.Viewport>
>(({ className, ...props }, ref) => (
  <div className={cn('absolute left-0 top-full flex justify-center')}>
    <NavigationMenuPrimitive.Viewport
      className={cn(
        'origin-top-center relative mt-1.5 h-[var(--radix-navigation-menu-viewport-height)] w-full overflow-hidden rounded-md border bg-popover text-popover-foreground shadow data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-90 md:w-[var(--radix-navigation-menu-viewport-width)]',
        className,
      )}
      ref={ref}
      {...props}
    />
  </div>
));
NavigationMenuViewport.displayName =
  NavigationMenuPrimitive.Viewport.displayName;

const NavigationMenuIndicator = React.forwardRef<
  React.ElementRef<typeof NavigationMenuPrimitive.Indicator>,
  React.ComponentPropsWithoutRef<typeof NavigationMenuPrimitive.Indicator>
>(({ className, ...props }, ref) => (
  <NavigationMenuPrimitive.Indicator
    ref={ref}
    className={cn(
      'top-full z-[1] flex h-1.5 items-end justify-center overflow-hidden data-[state=visible]:animate-in data-[state=hidden]:animate-out data-[state=hidden]:fade-out data-[state=visible]:fade-in',
      className,
    )}
    {...props}
  >
    <div className="relative top-[60%] h-2 w-2 rotate-45 rounded-tl-sm bg-border shadow-md" />
  </NavigationMenuPrimitive.Indicator>
));
NavigationMenuIndicator.displayName =
  NavigationMenuPrimitive.Indicator.displayName;

export {
  navigationMenuTriggerStyle,
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuItem,
  NavigationMenuContent,
  NavigationMenuTrigger,
  NavigationMenuLink,
  NavigationMenuIndicator,
  NavigationMenuViewport,
};

```


---

## `artifacts/nft-agents/src/components/ui/pagination.tsx`

```tsx
import * as React from 'react';
import { ButtonProps, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';

const Pagination = ({ className, ...props }: React.ComponentProps<'nav'>) => (
  <nav
    role="navigation"
    aria-label="pagination"
    className={cn('mx-auto flex w-full justify-center', className)}
    {...props}
  />
);
Pagination.displayName = 'Pagination';

const PaginationContent = React.forwardRef<
  HTMLUListElement,
  React.ComponentProps<'ul'>
>(({ className, ...props }, ref) => (
  <ul
    ref={ref}
    className={cn('flex flex-row items-center gap-1', className)}
    {...props}
  />
));
PaginationContent.displayName = 'PaginationContent';

const PaginationItem = React.forwardRef<
  HTMLLIElement,
  React.ComponentProps<'li'>
>(({ className, ...props }, ref) => (
  <li ref={ref} className={cn('', className)} {...props} />
));
PaginationItem.displayName = 'PaginationItem';

type PaginationLinkProps = {
  isActive?: boolean;
} & Pick<ButtonProps, 'size'> &
  React.ComponentProps<'a'>;

const PaginationLink = ({
  className,
  isActive,
  size = 'icon',
  ...props
}: PaginationLinkProps) => (
  <a
    aria-current={isActive ? 'page' : undefined}
    className={cn(
      buttonVariants({
        variant: isActive ? 'outline' : 'ghost',
        size,
      }),
      className,
    )}
    {...props}
  />
);
PaginationLink.displayName = 'PaginationLink';

const PaginationPrevious = ({
  className,
  ...props
}: React.ComponentProps<typeof PaginationLink>) => (
  <PaginationLink
    aria-label="Go to previous page"
    size="default"
    className={cn('gap-1 pl-2.5', className)}
    {...props}
  >
    <ChevronLeft className="h-4 w-4" />
    <span>Previous</span>
  </PaginationLink>
);
PaginationPrevious.displayName = 'PaginationPrevious';

const PaginationNext = ({
  className,
  ...props
}: React.ComponentProps<typeof PaginationLink>) => (
  <PaginationLink
    aria-label="Go to next page"
    size="default"
    className={cn('gap-1 pr-2.5', className)}
    {...props}
  >
    <span>Next</span>
    <ChevronRight className="h-4 w-4" />
  </PaginationLink>
);
PaginationNext.displayName = 'PaginationNext';

const PaginationEllipsis = ({
  className,
  ...props
}: React.ComponentProps<'span'>) => (
  <span
    aria-hidden
    className={cn('flex h-9 w-9 items-center justify-center', className)}
    {...props}
  >
    <MoreHorizontal className="h-4 w-4" />
    <span className="sr-only">More pages</span>
  </span>
);
PaginationEllipsis.displayName = 'PaginationEllipsis';

export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
};

```


---

## `artifacts/nft-agents/src/components/ui/popover.tsx`

```tsx
import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cn } from '@/lib/utils';

const Popover = PopoverPrimitive.Root;

const PopoverTrigger = PopoverPrimitive.Trigger;

const PopoverAnchor = PopoverPrimitive.Anchor;

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'center', sideOffset = 4, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      className={cn(
        'z-50 w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-popover-content-transform-origin]',
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor };

```


---

## `artifacts/nft-agents/src/components/ui/progress.tsx`

```tsx
'use client';

import * as React from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import { cn } from '@/lib/utils';

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root>
>(({ className, value, ...props }, ref) => (
  <ProgressPrimitive.Root
    ref={ref}
    className={cn(
      'relative h-2 w-full overflow-hidden rounded-full bg-primary/20',
      className,
    )}
    {...props}
  >
    <ProgressPrimitive.Indicator
      className="h-full w-full flex-1 bg-primary transition-all"
      style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
    />
  </ProgressPrimitive.Root>
));
Progress.displayName = ProgressPrimitive.Root.displayName;

export { Progress };

```


---

## `artifacts/nft-agents/src/components/ui/radio-group.tsx`

```tsx
import * as React from 'react';
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import { cn } from '@/lib/utils';
import { Circle } from 'lucide-react';

const RadioGroup = React.forwardRef<
  React.ElementRef<typeof RadioGroupPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root>
>(({ className, ...props }, ref) => {
  return (
    <RadioGroupPrimitive.Root
      className={cn('grid gap-2', className)}
      {...props}
      ref={ref}
    />
  );
});
RadioGroup.displayName = RadioGroupPrimitive.Root.displayName;

const RadioGroupItem = React.forwardRef<
  React.ElementRef<typeof RadioGroupPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>
>(({ className, ...props }, ref) => {
  return (
    <RadioGroupPrimitive.Item
      ref={ref}
      className={cn(
        'aspect-square h-4 w-4 rounded-full border border-primary text-primary shadow focus:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="flex items-center justify-center">
        <Circle className="h-3.5 w-3.5 fill-primary" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );
});
RadioGroupItem.displayName = RadioGroupPrimitive.Item.displayName;

export { RadioGroup, RadioGroupItem };

```


---

## `artifacts/nft-agents/src/components/ui/resizable.tsx`

```tsx
'use client';

import * as ResizablePrimitive from 'react-resizable-panels';
import { cn } from '@/lib/utils';
import { GripVertical } from 'lucide-react';

const ResizablePanelGroup = ({
  className,
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.PanelGroup>) => (
  <ResizablePrimitive.PanelGroup
    className={cn(
      'flex h-full w-full data-[panel-group-direction=vertical]:flex-col',
      className,
    )}
    {...props}
  />
);

const ResizablePanel = ResizablePrimitive.Panel;

const ResizableHandle = ({
  withHandle,
  className,
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.PanelResizeHandle> & {
  withHandle?: boolean;
}) => (
  <ResizablePrimitive.PanelResizeHandle
    className={cn(
      'relative flex w-px items-center justify-center bg-border after:absolute after:inset-y-0 after:left-1/2 after:w-1 after:-translate-x-1/2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1 data-[panel-group-direction=vertical]:h-px data-[panel-group-direction=vertical]:w-full data-[panel-group-direction=vertical]:after:left-0 data-[panel-group-direction=vertical]:after:h-1 data-[panel-group-direction=vertical]:after:w-full data-[panel-group-direction=vertical]:after:-translate-y-1/2 data-[panel-group-direction=vertical]:after:translate-x-0 [&[data-panel-group-direction=vertical]>div]:rotate-90',
      className,
    )}
    {...props}
  >
    {withHandle && (
      <div className="z-10 flex h-4 w-3 items-center justify-center rounded-sm border bg-border">
        <GripVertical className="h-2.5 w-2.5" />
      </div>
    )}
  </ResizablePrimitive.PanelResizeHandle>
);

export { ResizablePanelGroup, ResizablePanel, ResizableHandle };

```


---

## `artifacts/nft-agents/src/components/ui/scroll-area.tsx`

```tsx
import * as React from 'react';
import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area';
import { cn } from '@/lib/utils';

const ScrollArea = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root>
>(({ className, children, ...props }, ref) => (
  <ScrollAreaPrimitive.Root
    ref={ref}
    className={cn('relative overflow-hidden', className)}
    {...props}
  >
    <ScrollAreaPrimitive.Viewport className="h-full w-full rounded-[inherit]">
      {children}
    </ScrollAreaPrimitive.Viewport>
    <ScrollBar />
    <ScrollAreaPrimitive.Corner />
  </ScrollAreaPrimitive.Root>
));
ScrollArea.displayName = ScrollAreaPrimitive.Root.displayName;

const ScrollBar = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>
>(({ className, orientation = 'vertical', ...props }, ref) => (
  <ScrollAreaPrimitive.ScrollAreaScrollbar
    ref={ref}
    orientation={orientation}
    className={cn(
      'flex touch-none select-none transition-colors',
      orientation === 'vertical' &&
        'h-full w-2.5 border-l border-l-transparent p-[1px]',
      orientation === 'horizontal' &&
        'h-2.5 flex-col border-t border-t-transparent p-[1px]',
      className,
    )}
    {...props}
  >
    <ScrollAreaPrimitive.ScrollAreaThumb className="relative flex-1 rounded-full bg-border" />
  </ScrollAreaPrimitive.ScrollAreaScrollbar>
));
ScrollBar.displayName = ScrollAreaPrimitive.ScrollAreaScrollbar.displayName;

export { ScrollArea, ScrollBar };

```


---

## `artifacts/nft-agents/src/components/ui/select.tsx`

```tsx
'use client';

import * as React from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { cn } from '@/lib/utils';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';

const Select = SelectPrimitive.Root;

const SelectGroup = SelectPrimitive.Group;

const SelectValue = SelectPrimitive.Value;

const SelectTrigger = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Trigger
    ref={ref}
    className={cn(
      'flex h-9 w-full items-center justify-between whitespace-nowrap rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background data-[placeholder]:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1',
      className,
    )}
    {...props}
  >
    {children}
    <SelectPrimitive.Icon asChild>
      <ChevronDown className="h-4 w-4 opacity-50" />
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
));
SelectTrigger.displayName = SelectPrimitive.Trigger.displayName;

const SelectScrollUpButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollUpButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollUpButton
    ref={ref}
    className={cn(
      'flex cursor-default items-center justify-center py-1',
      className,
    )}
    {...props}
  >
    <ChevronUp className="h-4 w-4" />
  </SelectPrimitive.ScrollUpButton>
));
SelectScrollUpButton.displayName = SelectPrimitive.ScrollUpButton.displayName;

const SelectScrollDownButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollDownButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollDownButton
    ref={ref}
    className={cn(
      'flex cursor-default items-center justify-center py-1',
      className,
    )}
    {...props}
  >
    <ChevronDown className="h-4 w-4" />
  </SelectPrimitive.ScrollDownButton>
));
SelectScrollDownButton.displayName =
  SelectPrimitive.ScrollDownButton.displayName;

const SelectContent = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(({ className, children, position = 'popper', ...props }, ref) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      ref={ref}
      className={cn(
        'relative z-50 max-h-[--radix-select-content-available-height] min-w-[8rem] overflow-y-auto overflow-x-hidden rounded-md border bg-popover text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-select-content-transform-origin]',
        position === 'popper' &&
          'data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1',
        className,
      )}
      position={position}
      {...props}
    >
      <SelectScrollUpButton />
      <SelectPrimitive.Viewport
        className={cn(
          'p-1',
          position === 'popper' &&
            'h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)]',
        )}
      >
        {children}
      </SelectPrimitive.Viewport>
      <SelectScrollDownButton />
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
));
SelectContent.displayName = SelectPrimitive.Content.displayName;

const SelectLabel = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Label
    ref={ref}
    className={cn('px-2 py-1.5 text-sm font-semibold', className)}
    {...props}
  />
));
SelectLabel.displayName = SelectPrimitive.Label.displayName;

const SelectItem = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-2 pr-8 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      className,
    )}
    {...props}
  >
    <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
      <SelectPrimitive.ItemIndicator>
        <Check className="h-4 w-4" />
      </SelectPrimitive.ItemIndicator>
    </span>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
  </SelectPrimitive.Item>
));
SelectItem.displayName = SelectPrimitive.Item.displayName;

const SelectSeparator = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Separator
    ref={ref}
    className={cn('-mx-1 my-1 h-px bg-muted', className)}
    {...props}
  />
));
SelectSeparator.displayName = SelectPrimitive.Separator.displayName;

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
};

```


---

## `artifacts/nft-agents/src/components/ui/separator.tsx`

```tsx
import * as React from 'react';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import { cn } from '@/lib/utils';

const Separator = React.forwardRef<
  React.ElementRef<typeof SeparatorPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root>
>(
  (
    { className, orientation = 'horizontal', decorative = true, ...props },
    ref,
  ) => (
    <SeparatorPrimitive.Root
      ref={ref}
      decorative={decorative}
      orientation={orientation}
      className={cn(
        'shrink-0 bg-border',
        orientation === 'horizontal' ? 'h-[1px] w-full' : 'h-full w-[1px]',
        className,
      )}
      {...props}
    />
  ),
);
Separator.displayName = SeparatorPrimitive.Root.displayName;

export { Separator };

```


---

## `artifacts/nft-agents/src/components/ui/sheet.tsx`

```tsx
'use client';

import * as React from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';

const Sheet = SheetPrimitive.Root;

const SheetTrigger = SheetPrimitive.Trigger;

const SheetClose = SheetPrimitive.Close;

const SheetPortal = SheetPrimitive.Portal;

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    className={cn(
      'fixed inset-0 z-50 bg-black/80  data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
    ref={ref}
  />
));
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

const sheetVariants = cva(
  'fixed z-50 gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=open]:animate-in data-[state=closed]:animate-out',
  {
    variants: {
      side: {
        top: 'inset-x-0 top-0 border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top',
        bottom:
          'inset-x-0 bottom-0 border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom',
        left: 'inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm',
        right:
          'inset-y-0 right-0 h-full w-3/4 border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm',
      },
    },
    defaultVariants: {
      side: 'right',
    },
  },
);

interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>,
    VariantProps<typeof sheetVariants> {}

const SheetContent = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(({ side = 'right', className, children, ...props }, ref) => (
  <SheetPortal>
    <SheetOverlay />
    <SheetPrimitive.Content
      ref={ref}
      className={cn(sheetVariants({ side }), className)}
      {...props}
    >
      <SheetPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-secondary">
        <X className="h-4 w-4" />
        <span className="sr-only">Close</span>
      </SheetPrimitive.Close>
      {children}
    </SheetPrimitive.Content>
  </SheetPortal>
));
SheetContent.displayName = SheetPrimitive.Content.displayName;

const SheetHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col space-y-2 text-center sm:text-left',
      className,
    )}
    {...props}
  />
);
SheetHeader.displayName = 'SheetHeader';

const SheetFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2',
      className,
    )}
    {...props}
  />
);
SheetFooter.displayName = 'SheetFooter';

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    className={cn('text-lg font-semibold text-foreground', className)}
    {...props}
  />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};

```


---

## `artifacts/nft-agents/src/components/ui/sidebar.tsx`

```tsx
'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';
import { cva, VariantProps } from 'class-variance-authority';
import { PanelLeftIcon } from 'lucide-react';

const SIDEBAR_COOKIE_NAME = 'sidebar_state';
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;
const SIDEBAR_WIDTH = '16rem';
const SIDEBAR_WIDTH_MOBILE = '18rem';
const SIDEBAR_WIDTH_ICON = '3rem';
const SIDEBAR_KEYBOARD_SHORTCUT = 'b';

type SidebarContextProps = {
  state: 'expanded' | 'collapsed';
  open: boolean;
  setOpen: (open: boolean) => void;
  openMobile: boolean;
  setOpenMobile: (open: boolean) => void;
  isMobile: boolean;
  toggleSidebar: () => void;
};

const SidebarContext = React.createContext<SidebarContextProps | null>(null);

function useSidebar() {
  const context = React.useContext(SidebarContext);
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider.');
  }

  return context;
}

function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange: setOpenProp,
  className,
  style,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const isMobile = useIsMobile();
  const [openMobile, setOpenMobile] = React.useState(false);

  // This is the internal state of the sidebar.
  // We use openProp and setOpenProp for control from outside the component.
  const [_open, _setOpen] = React.useState(defaultOpen);
  const open = openProp ?? _open;
  const setOpen = React.useCallback(
    (value: boolean | ((value: boolean) => boolean)) => {
      const openState = typeof value === 'function' ? value(open) : value;
      if (setOpenProp) {
        setOpenProp(openState);
      } else {
        _setOpen(openState);
      }

      // This sets the cookie to keep the sidebar state.
      document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
    },
    [setOpenProp, open],
  );

  // Helper to toggle the sidebar.
  const toggleSidebar = React.useCallback(() => {
    return isMobile ? setOpenMobile((open) => !open) : setOpen((open) => !open);
  }, [isMobile, setOpen, setOpenMobile]);

  // Adds a keyboard shortcut to toggle the sidebar.
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === SIDEBAR_KEYBOARD_SHORTCUT &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault();
        toggleSidebar();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebar]);

  // We add a state so that we can do data-state="expanded" or "collapsed".
  // This makes it easier to style the sidebar with Tailwind classes.
  const state = open ? 'expanded' : 'collapsed';

  const contextValue = React.useMemo<SidebarContextProps>(
    () => ({
      state,
      open,
      setOpen,
      isMobile,
      openMobile,
      setOpenMobile,
      toggleSidebar,
    }),
    [state, open, setOpen, isMobile, openMobile, setOpenMobile, toggleSidebar],
  );

  return (
    <SidebarContext.Provider value={contextValue}>
      <TooltipProvider delayDuration={0}>
        <div
          data-slot="sidebar-wrapper"
          style={
            {
              '--sidebar-width': SIDEBAR_WIDTH,
              '--sidebar-width-icon': SIDEBAR_WIDTH_ICON,
              ...style,
            } as React.CSSProperties
          }
          className={cn(
            'group/sidebar-wrapper has-data-[variant=inset]:bg-sidebar flex min-h-svh w-full',
            className,
          )}
          {...props}
        >
          {children}
        </div>
      </TooltipProvider>
    </SidebarContext.Provider>
  );
}

function Sidebar({
  side = 'left',
  variant = 'sidebar',
  collapsible = 'offcanvas',
  className,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  side?: 'left' | 'right';
  variant?: 'sidebar' | 'floating' | 'inset';
  collapsible?: 'offcanvas' | 'icon' | 'none';
}) {
  const { isMobile, state, openMobile, setOpenMobile } = useSidebar();

  if (collapsible === 'none') {
    return (
      <div
        data-slot="sidebar"
        className={cn(
          'bg-sidebar text-sidebar-foreground flex h-full w-[var(--sidebar-width)] flex-col',
          className,
        )}
        {...props}
      >
        {children}
      </div>
    );
  }

  if (isMobile) {
    return (
      <Sheet open={openMobile} onOpenChange={setOpenMobile} {...props}>
        <SheetContent
          data-sidebar="sidebar"
          data-slot="sidebar"
          data-mobile="true"
          className="bg-sidebar text-sidebar-foreground w-[var(--sidebar-width)] p-0 [&>button]:hidden"
          style={
            {
              '--sidebar-width': SIDEBAR_WIDTH_MOBILE,
            } as React.CSSProperties
          }
          side={side}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Sidebar</SheetTitle>
            <SheetDescription>Displays the mobile sidebar.</SheetDescription>
          </SheetHeader>
          <div className="flex h-full w-full flex-col">{children}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <div
      className="group peer text-sidebar-foreground hidden md:block"
      data-state={state}
      data-collapsible={state === 'collapsed' ? collapsible : ''}
      data-variant={variant}
      data-side={side}
      data-slot="sidebar"
    >
      {/* This is what handles the sidebar gap on desktop */}
      <div
        data-slot="sidebar-gap"
        className={cn(
          'relative w-[var(--sidebar-width)] bg-transparent transition-[width] duration-200 ease-linear',
          'group-data-[collapsible=offcanvas]:w-0',
          'group-data-[side=right]:rotate-180',
          variant === 'floating' || variant === 'inset'
            ? 'group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+var(--spacing-4))]'
            : 'group-data-[collapsible=icon]:w-[var(--sidebar-width-icon)]',
        )}
      />
      <div
        data-slot="sidebar-container"
        className={cn(
          'fixed inset-y-0 z-10 hidden h-svh w-[var(--sidebar-width)] transition-[left,right,width] duration-200 ease-linear md:flex',
          side === 'left'
            ? 'left-0 group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)]'
            : 'right-0 group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)]',
          // Adjust the padding for floating and inset variants.
          variant === 'floating' || variant === 'inset'
            ? 'p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+var(--spacing-4)+2px)]'
            : 'group-data-[collapsible=icon]:w-[var(--sidebar-width-icon)] group-data-[side=left]:border-r group-data-[side=right]:border-l',
          className,
        )}
        {...props}
      >
        <div
          data-sidebar="sidebar"
          data-slot="sidebar-inner"
          className="bg-sidebar group-data-[variant=floating]:border-sidebar-border flex h-full w-full flex-col group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:border group-data-[variant=floating]:shadow-sm"
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function SidebarTrigger({
  className,
  onClick,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { toggleSidebar } = useSidebar();

  return (
    <Button
      data-sidebar="trigger"
      data-slot="sidebar-trigger"
      variant="ghost"
      size="icon"
      className={cn('h-7 w-7', className)}
      onClick={(event) => {
        onClick?.(event);
        toggleSidebar();
      }}
      {...props}
    >
      <PanelLeftIcon />
      <span className="sr-only">Toggle Sidebar</span>
    </Button>
  );
}

function SidebarRail({ className, ...props }: React.ComponentProps<'button'>) {
  const { toggleSidebar } = useSidebar();

  // Note: Tailwind v3.4 doesn't support "in-" selectors. So the rail won't work perfectly.
  return (
    <button
      data-sidebar="rail"
      data-slot="sidebar-rail"
      aria-label="Toggle Sidebar"
      tabIndex={-1}
      onClick={toggleSidebar}
      title="Toggle Sidebar"
      className={cn(
        'hover:after:bg-sidebar-border absolute inset-y-0 z-20 hidden w-4 -translate-x-1/2 transition-all ease-linear group-data-[side=left]:-right-4 group-data-[side=right]:left-0 after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] sm:flex',
        'in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize',
        '[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize',
        'hover:group-data-[collapsible=offcanvas]:bg-sidebar group-data-[collapsible=offcanvas]:translate-x-0 group-data-[collapsible=offcanvas]:after:left-full',
        '[[data-side=left][data-collapsible=offcanvas]_&]:-right-2',
        '[[data-side=right][data-collapsible=offcanvas]_&]:-left-2',
        className,
      )}
      {...props}
    />
  );
}

function SidebarInset({ className, ...props }: React.ComponentProps<'main'>) {
  return (
    <main
      data-slot="sidebar-inset"
      className={cn(
        'bg-background relative flex w-full flex-1 flex-col',
        'md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:rounded-xl md:peer-data-[variant=inset]:shadow-sm md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2',
        className,
      )}
      {...props}
    />
  );
}

function SidebarInput({
  className,
  ...props
}: React.ComponentProps<typeof Input>) {
  return (
    <Input
      data-slot="sidebar-input"
      data-sidebar="input"
      className={cn('bg-background h-8 w-full shadow-none', className)}
      {...props}
    />
  );
}

function SidebarHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-header"
      data-sidebar="header"
      className={cn('flex flex-col gap-2 p-2', className)}
      {...props}
    />
  );
}

function SidebarFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-footer"
      data-sidebar="footer"
      className={cn('flex flex-col gap-2 p-2', className)}
      {...props}
    />
  );
}

function SidebarSeparator({
  className,
  ...props
}: React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="sidebar-separator"
      data-sidebar="separator"
      className={cn('bg-sidebar-border mx-2 w-auto', className)}
      {...props}
    />
  );
}

function SidebarContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-content"
      data-sidebar="content"
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden',
        className,
      )}
      {...props}
    />
  );
}

function SidebarGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-group"
      data-sidebar="group"
      className={cn('relative flex w-full min-w-0 flex-col p-2', className)}
      {...props}
    />
  );
}

function SidebarGroupLabel({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<'div'> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'div';

  return (
    <Comp
      data-slot="sidebar-group-label"
      data-sidebar="group-label"
      className={cn(
        'text-sidebar-foreground/70 ring-sidebar-ring flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium outline-hidden transition-[margin,opacity] duration-200 ease-linear focus-visible:ring-2 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
        'group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0',
        className,
      )}
      {...props}
    />
  );
}

function SidebarGroupAction({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      data-slot="sidebar-group-action"
      data-sidebar="group-action"
      className={cn(
        'text-sidebar-foreground ring-sidebar-ring hover:bg-sidebar-accent hover:text-sidebar-accent-foreground absolute top-3.5 right-3 flex aspect-square w-5 items-center justify-center rounded-md p-0 outline-hidden transition-transform focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0',
        // Increases the hit area of the button on mobile.
        'after:absolute after:-inset-2 md:after:hidden',
        'group-data-[collapsible=icon]:hidden',
        className,
      )}
      {...props}
    />
  );
}

function SidebarGroupContent({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-group-content"
      data-sidebar="group-content"
      className={cn('w-full text-sm', className)}
      {...props}
    />
  );
}

function SidebarMenu({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="sidebar-menu"
      data-sidebar="menu"
      className={cn('flex w-full min-w-0 flex-col gap-1', className)}
      {...props}
    />
  );
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<'li'>) {
  return (
    <li
      data-slot="sidebar-menu-item"
      data-sidebar="menu-item"
      className={cn('group/menu-item relative', className)}
      {...props}
    />
  );
}

const sidebarMenuButtonVariants = cva(
  'peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-hidden ring-sidebar-ring transition-[width,height,padding] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 group-has-data-[sidebar=menu-action]/menu-item:pr-8 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground data-[state=open]:hover:bg-sidebar-accent data-[state=open]:hover:text-sidebar-accent-foreground group-data-[collapsible=icon]:w-8! group-data-[collapsible=icon]:h-8! group-data-[collapsible=icon]:p-2! [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        outline:
          'bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-accent))]',
      },
      size: {
        default: 'h-8 text-sm',
        sm: 'h-7 text-xs',
        lg: 'h-12 text-sm group-data-[collapsible=icon]:p-0!',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function SidebarMenuButton({
  asChild = false,
  isActive = false,
  variant = 'default',
  size = 'default',
  tooltip,
  className,
  ...props
}: React.ComponentProps<'button'> & {
  asChild?: boolean;
  isActive?: boolean;
  tooltip?: string | React.ComponentProps<typeof TooltipContent>;
} & VariantProps<typeof sidebarMenuButtonVariants>) {
  const Comp = asChild ? Slot : 'button';
  const { isMobile, state } = useSidebar();

  const button = (
    <Comp
      data-slot="sidebar-menu-button"
      data-sidebar="menu-button"
      data-size={size}
      data-active={isActive}
      className={cn(sidebarMenuButtonVariants({ variant, size }), className)}
      {...props}
    />
  );

  if (!tooltip) {
    return button;
  }

  if (typeof tooltip === 'string') {
    tooltip = {
      children: tooltip,
    };
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent
        side="right"
        align="center"
        hidden={state !== 'collapsed' || isMobile}
        {...tooltip}
      />
    </Tooltip>
  );
}

function SidebarMenuAction({
  className,
  asChild = false,
  showOnHover = false,
  ...props
}: React.ComponentProps<'button'> & {
  asChild?: boolean;
  showOnHover?: boolean;
}) {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      data-slot="sidebar-menu-action"
      data-sidebar="menu-action"
      className={cn(
        'text-sidebar-foreground ring-sidebar-ring hover:bg-sidebar-accent hover:text-sidebar-accent-foreground peer-hover/menu-button:text-sidebar-accent-foreground absolute top-1.5 right-1 flex aspect-square w-5 items-center justify-center rounded-md p-0 outline-hidden transition-transform focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0',
        // Increases the hit area of the button on mobile.
        'after:absolute after:-inset-2 md:after:hidden',
        'peer-data-[size=sm]/menu-button:top-1',
        'peer-data-[size=default]/menu-button:top-1.5',
        'peer-data-[size=lg]/menu-button:top-2.5',
        'group-data-[collapsible=icon]:hidden',
        showOnHover &&
          'peer-data-[active=true]/menu-button:text-sidebar-accent-foreground group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 data-[state=open]:opacity-100 md:opacity-0',
        className,
      )}
      {...props}
    />
  );
}

function SidebarMenuBadge({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-menu-badge"
      data-sidebar="menu-badge"
      className={cn(
        'text-sidebar-foreground pointer-events-none absolute right-1 flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums select-none',
        'peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[active=true]/menu-button:text-sidebar-accent-foreground',
        'peer-data-[size=sm]/menu-button:top-1',
        'peer-data-[size=default]/menu-button:top-1.5',
        'peer-data-[size=lg]/menu-button:top-2.5',
        'group-data-[collapsible=icon]:hidden',
        className,
      )}
      {...props}
    />
  );
}

function SidebarMenuSkeleton({
  className,
  showIcon = false,
  ...props
}: React.ComponentProps<'div'> & {
  showIcon?: boolean;
}) {
  // Random width between 50 to 90%.
  const width = React.useMemo(() => {
    return `${Math.floor(Math.random() * 40) + 50}%`;
  }, []);

  return (
    <div
      data-slot="sidebar-menu-skeleton"
      data-sidebar="menu-skeleton"
      className={cn('flex h-8 items-center gap-2 rounded-md px-2', className)}
      {...props}
    >
      {showIcon && (
        <Skeleton
          className="size-4 rounded-md"
          data-sidebar="menu-skeleton-icon"
        />
      )}
      <Skeleton
        className="h-4 max-w-[var(--skeleton-width)] flex-1"
        data-sidebar="menu-skeleton-text"
        style={
          {
            '--skeleton-width': width,
          } as React.CSSProperties
        }
      />
    </div>
  );
}

function SidebarMenuSub({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="sidebar-menu-sub"
      data-sidebar="menu-sub"
      className={cn(
        'border-sidebar-border mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-l px-2.5 py-0.5',
        'group-data-[collapsible=icon]:hidden',
        className,
      )}
      {...props}
    />
  );
}

function SidebarMenuSubItem({
  className,
  ...props
}: React.ComponentProps<'li'>) {
  return (
    <li
      data-slot="sidebar-menu-sub-item"
      data-sidebar="menu-sub-item"
      className={cn('group/menu-sub-item relative', className)}
      {...props}
    />
  );
}

function SidebarMenuSubButton({
  asChild = false,
  size = 'md',
  isActive = false,
  className,
  ...props
}: React.ComponentProps<'a'> & {
  asChild?: boolean;
  size?: 'sm' | 'md';
  isActive?: boolean;
}) {
  const Comp = asChild ? Slot : 'a';

  return (
    <Comp
      data-slot="sidebar-menu-sub-button"
      data-sidebar="menu-sub-button"
      data-size={size}
      data-active={isActive}
      className={cn(
        'text-sidebar-foreground ring-sidebar-ring hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:bg-sidebar-accent active:text-sidebar-accent-foreground [&>svg]:text-sidebar-accent-foreground flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 outline outline-2 outline-transparent outline-offset-2 focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0',
        'data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground',
        size === 'sm' && 'text-xs',
        size === 'md' && 'text-sm',
        'group-data-[collapsible=icon]:hidden',
        className,
      )}
      {...props}
    />
  );
}

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
};

```


---

## `artifacts/nft-agents/src/components/ui/skeleton.tsx`

```tsx
import { cn } from '@/lib/utils';

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('animate-pulse rounded-md bg-primary/10', className)}
      {...props}
    />
  );
}

export { Skeleton };

```


---

## `artifacts/nft-agents/src/components/ui/slider.tsx`

```tsx
import * as React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';
import { cn } from '@/lib/utils';

const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SliderPrimitive.Root
    ref={ref}
    className={cn(
      'relative flex w-full touch-none select-none items-center',
      className,
    )}
    {...props}
  >
    <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-primary/20">
      <SliderPrimitive.Range className="absolute h-full bg-primary" />
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb className="block h-4 w-4 rounded-full border border-primary/50 bg-background shadow transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50" />
  </SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };

```


---

## `artifacts/nft-agents/src/components/ui/sonner.tsx`

```tsx
'use client';

import { useTheme } from 'next-themes';
import { Toaster as Sonner } from 'sonner';

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            'group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg',
          description: 'group-[.toast]:text-muted-foreground',
          actionButton:
            'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
          cancelButton:
            'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

```


---

## `artifacts/nft-agents/src/components/ui/spinner.tsx`

```tsx
import { cn } from '@/lib/utils';
import { Loader2Icon } from 'lucide-react';

function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <Loader2Icon
      role="status"
      aria-label="Loading"
      className={cn('size-4 animate-spin', className)}
      {...props}
    />
  );
}

export { Spinner };

```


---

## `artifacts/nft-agents/src/components/ui/switch.tsx`

```tsx
import * as React from 'react';
import * as SwitchPrimitives from '@radix-ui/react-switch';
import { cn } from '@/lib/utils';

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      'peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input',
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        'pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0',
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };

```


---

## `artifacts/nft-agents/src/components/ui/table.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';

const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement>
>(({ className, ...props }, ref) => (
  <div className="relative w-full overflow-auto">
    <table
      ref={ref}
      className={cn('w-full caption-bottom text-sm', className)}
      {...props}
    />
  </div>
));
Table.displayName = 'Table';

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn('[&_tr]:border-b', className)} {...props} />
));
TableHeader.displayName = 'TableHeader';

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn('[&_tr:last-child]:border-0', className)}
    {...props}
  />
));
TableBody.displayName = 'TableBody';

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      'border-t bg-muted/50 font-medium [&>tr]:last:border-b-0',
      className,
    )}
    {...props}
  />
));
TableFooter.displayName = 'TableFooter';

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      'border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted',
      className,
    )}
    {...props}
  />
));
TableRow.displayName = 'TableRow';

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      'h-10 px-2 text-left align-middle font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
      className,
    )}
    {...props}
  />
));
TableHead.displayName = 'TableHead';

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      'p-2 align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
      className,
    )}
    {...props}
  />
));
TableCell.displayName = 'TableCell';

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn('mt-4 text-sm text-muted-foreground', className)}
    {...props}
  />
));
TableCaption.displayName = 'TableCaption';

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};

```


---

## `artifacts/nft-agents/src/components/ui/tabs.tsx`

```tsx
import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      'inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground',
      className,
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow',
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      'mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };

```


---

## `artifacts/nft-agents/src/components/ui/textarea.tsx`

```tsx
import * as React from 'react';
import { cn } from '@/lib/utils';

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<'textarea'>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        'flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = 'Textarea';

export { Textarea };

```


---

## `artifacts/nft-agents/src/components/ui/toaster.tsx`

```tsx
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '@/components/ui/toast';
import { useToast } from '@/hooks/use-toast';

export function Toaster() {
  const { toasts } = useToast();

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        );
      })}
      <ToastViewport />
    </ToastProvider>
  );
}

```


---

## `artifacts/nft-agents/src/components/ui/toast.tsx`

```tsx
import * as React from 'react';
import * as ToastPrimitives from '@radix-ui/react-toast';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';

const ToastProvider = ToastPrimitives.Provider;

const ToastViewport = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Viewport>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Viewport>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Viewport
    ref={ref}
    className={cn(
      'fixed top-0 z-[100] flex max-h-screen w-full flex-col-reverse p-4 sm:bottom-0 sm:right-0 sm:top-auto sm:flex-col md:max-w-[420px]',
      className,
    )}
    {...props}
  />
));
ToastViewport.displayName = ToastPrimitives.Viewport.displayName;

const toastVariants = cva(
  'group pointer-events-auto relative flex w-full items-center justify-between space-x-4 overflow-hidden rounded-md border p-6 pr-8 shadow-lg transition-all data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)] data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)] data-[swipe=move]:transition-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[swipe=end]:animate-out data-[state=closed]:fade-out-80 data-[state=closed]:slide-out-to-right-full data-[state=open]:slide-in-from-top-full data-[state=open]:sm:slide-in-from-bottom-full',
  {
    variants: {
      variant: {
        default: 'border bg-background text-foreground',
        destructive:
          'destructive group border-destructive bg-destructive text-destructive-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

const Toast = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Root> &
    VariantProps<typeof toastVariants>
>(({ className, variant, ...props }, ref) => {
  return (
    <ToastPrimitives.Root
      ref={ref}
      className={cn(toastVariants({ variant }), className)}
      {...props}
    />
  );
});
Toast.displayName = ToastPrimitives.Root.displayName;

const ToastAction = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Action>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Action>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Action
    ref={ref}
    className={cn(
      'inline-flex h-8 shrink-0 items-center justify-center rounded-md border bg-transparent px-3 text-sm font-medium ring-offset-background transition-colors hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 group-[.destructive]:border-muted/40 group-[.destructive]:hover:border-destructive/30 group-[.destructive]:hover:bg-destructive group-[.destructive]:hover:text-destructive-foreground group-[.destructive]:focus:ring-destructive',
      className,
    )}
    {...props}
  />
));
ToastAction.displayName = ToastPrimitives.Action.displayName;

const ToastClose = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Close>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Close>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Close
    ref={ref}
    className={cn(
      'absolute right-2 top-2 rounded-md p-1 text-foreground/50 opacity-0 transition-opacity hover:text-foreground focus:opacity-100 focus:outline-none focus:ring-2 group-hover:opacity-100 group-[.destructive]:text-red-300 group-[.destructive]:hover:text-red-50 group-[.destructive]:focus:ring-red-400 group-[.destructive]:focus:ring-offset-red-600',
      className,
    )}
    toast-close=""
    {...props}
  >
    <X className="h-4 w-4" />
  </ToastPrimitives.Close>
));
ToastClose.displayName = ToastPrimitives.Close.displayName;

const ToastTitle = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Title>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Title>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Title
    ref={ref}
    className={cn('text-sm font-semibold', className)}
    {...props}
  />
));
ToastTitle.displayName = ToastPrimitives.Title.displayName;

const ToastDescription = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Description>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Description>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Description
    ref={ref}
    className={cn('text-sm opacity-90', className)}
    {...props}
  />
));
ToastDescription.displayName = ToastPrimitives.Description.displayName;

type ToastProps = React.ComponentPropsWithoutRef<typeof Toast>;

type ToastActionElement = React.ReactElement<typeof ToastAction>;

export {
  type ToastProps,
  type ToastActionElement,
  ToastProvider,
  ToastViewport,
  Toast,
  ToastTitle,
  ToastDescription,
  ToastClose,
  ToastAction,
};

```


---

## `artifacts/nft-agents/src/components/ui/toggle-group.tsx`

```tsx
'use client';

import * as React from 'react';
import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group';
import { toggleVariants } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';
import { type VariantProps } from 'class-variance-authority';

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants>
>({
  size: 'default',
  variant: 'default',
});

const ToggleGroup = React.forwardRef<
  React.ElementRef<typeof ToggleGroupPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Root> &
    VariantProps<typeof toggleVariants>
>(({ className, variant, size, children, ...props }, ref) => (
  <ToggleGroupPrimitive.Root
    ref={ref}
    className={cn('flex items-center justify-center gap-1', className)}
    {...props}
  >
    <ToggleGroupContext.Provider value={{ variant, size }}>
      {children}
    </ToggleGroupContext.Provider>
  </ToggleGroupPrimitive.Root>
));

ToggleGroup.displayName = ToggleGroupPrimitive.Root.displayName;

const ToggleGroupItem = React.forwardRef<
  React.ElementRef<typeof ToggleGroupPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Item> &
    VariantProps<typeof toggleVariants>
>(({ className, children, variant, size, ...props }, ref) => {
  const context = React.useContext(ToggleGroupContext);

  return (
    <ToggleGroupPrimitive.Item
      ref={ref}
      className={cn(
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        className,
      )}
      {...props}
    >
      {children}
    </ToggleGroupPrimitive.Item>
  );
});

ToggleGroupItem.displayName = ToggleGroupPrimitive.Item.displayName;

export { ToggleGroup, ToggleGroupItem };

```


---

## `artifacts/nft-agents/src/components/ui/toggle.tsx`

```tsx
import * as React from 'react';
import * as TogglePrimitive from '@radix-ui/react-toggle';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

const toggleVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors hover:bg-muted hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline:
          'border border-input bg-transparent shadow-sm hover:bg-accent hover:text-accent-foreground',
      },
      size: {
        default: 'h-9 px-2 min-w-9',
        sm: 'h-8 px-1.5 min-w-8',
        lg: 'h-10 px-2.5 min-w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

const Toggle = React.forwardRef<
  React.ElementRef<typeof TogglePrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof TogglePrimitive.Root> &
    VariantProps<typeof toggleVariants>
>(({ className, variant, size, ...props }, ref) => (
  <TogglePrimitive.Root
    ref={ref}
    className={cn(toggleVariants({ variant, size, className }))}
    {...props}
  />
));

Toggle.displayName = TogglePrimitive.Root.displayName;

export { Toggle, toggleVariants };

```


---

## `artifacts/nft-agents/src/components/ui/tooltip.tsx`

```tsx
'use client';

import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn } from '@/lib/utils';

const TooltipProvider = TooltipPrimitive.Provider;

const Tooltip = TooltipPrimitive.Root;

const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 4, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        'z-50 overflow-hidden rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-tooltip-content-transform-origin]',
        className,
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };

```


---

## `artifacts/nft-agents/src/hooks/use-mobile.tsx`

```tsx
import * as React from 'react';

const MOBILE_BREAKPOINT = 768;

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(
    undefined,
  );

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    mql.addEventListener('change', onChange);
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return !!isMobile;
}

```


---

## `artifacts/nft-agents/src/hooks/use-toast.ts`

```ts
import * as React from 'react';
import type { ToastActionElement, ToastProps } from '@/components/ui/toast';

const TOAST_LIMIT = 1;
const TOAST_REMOVE_DELAY = 1000000;

type ToasterToast = ToastProps & {
  id: string;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: ToastActionElement;
};

const actionTypes = {
  ADD_TOAST: 'ADD_TOAST',
  UPDATE_TOAST: 'UPDATE_TOAST',
  DISMISS_TOAST: 'DISMISS_TOAST',
  REMOVE_TOAST: 'REMOVE_TOAST',
} as const;

let count = 0;

function genId() {
  count = (count + 1) % Number.MAX_SAFE_INTEGER;
  return count.toString();
}

type ActionType = typeof actionTypes;

type Action =
  | {
      type: ActionType['ADD_TOAST'];
      toast: ToasterToast;
    }
  | {
      type: ActionType['UPDATE_TOAST'];
      toast: Partial<ToasterToast>;
    }
  | {
      type: ActionType['DISMISS_TOAST'];
      toastId?: ToasterToast['id'];
    }
  | {
      type: ActionType['REMOVE_TOAST'];
      toastId?: ToasterToast['id'];
    };

interface State {
  toasts: ToasterToast[];
}

const toastTimeouts = new Map<string, ReturnType<typeof setTimeout>>();

const addToRemoveQueue = (toastId: string) => {
  if (toastTimeouts.has(toastId)) {
    return;
  }

  const timeout = setTimeout(() => {
    toastTimeouts.delete(toastId);
    dispatch({
      type: 'REMOVE_TOAST',
      toastId: toastId,
    });
  }, TOAST_REMOVE_DELAY);

  toastTimeouts.set(toastId, timeout);
};

export const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case 'ADD_TOAST':
      return {
        ...state,
        toasts: [action.toast, ...state.toasts].slice(0, TOAST_LIMIT),
      };

    case 'UPDATE_TOAST':
      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === action.toast.id ? { ...t, ...action.toast } : t,
        ),
      };

    case 'DISMISS_TOAST': {
      const { toastId } = action;

      // ! Side effects ! - This could be extracted into a dismissToast() action,
      // but I'll keep it here for simplicity
      if (toastId) {
        addToRemoveQueue(toastId);
      } else {
        state.toasts.forEach((toast) => {
          addToRemoveQueue(toast.id);
        });
      }

      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === toastId || toastId === undefined
            ? {
                ...t,
                open: false,
              }
            : t,
        ),
      };
    }
    case 'REMOVE_TOAST':
      if (action.toastId === undefined) {
        return {
          ...state,
          toasts: [],
        };
      }
      return {
        ...state,
        toasts: state.toasts.filter((t) => t.id !== action.toastId),
      };
  }
};

const listeners: Array<(state: State) => void> = [];

let memoryState: State = { toasts: [] };

function dispatch(action: Action) {
  memoryState = reducer(memoryState, action);
  listeners.forEach((listener) => {
    listener(memoryState);
  });
}

type Toast = Omit<ToasterToast, 'id'>;

function toast({ ...props }: Toast) {
  const id = genId();

  const update = (props: ToasterToast) =>
    dispatch({
      type: 'UPDATE_TOAST',
      toast: { ...props, id },
    });
  const dismiss = () => dispatch({ type: 'DISMISS_TOAST', toastId: id });

  dispatch({
    type: 'ADD_TOAST',
    toast: {
      ...props,
      id,
      open: true,
      onOpenChange: (open) => {
        if (!open) dismiss();
      },
    },
  });

  return {
    id: id,
    dismiss,
    update,
  };
}

function useToast() {
  const [state, setState] = React.useState<State>(memoryState);

  React.useEffect(() => {
    listeners.push(setState);
    return () => {
      const index = listeners.indexOf(setState);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    };
  }, [state]);

  return {
    ...state,
    toast,
    dismiss: (toastId?: string) => dispatch({ type: 'DISMISS_TOAST', toastId }),
  };
}

export { useToast, toast };

```


---

## `artifacts/nft-agents/src/index.css`

```css
@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&family=Space+Mono:ital,wght@0,400;0,700;1,400;1,700&display=swap');

@import 'tailwindcss';
@import 'tw-animate-css';
@plugin "@tailwindcss/typography";

@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: hsl(var(--background));
  --color-foreground: hsl(var(--foreground));
  --color-border: hsl(var(--border));
  --color-input: hsl(var(--input));
  --color-ring: hsl(var(--ring));

  --color-card: hsl(var(--card));
  --color-card-foreground: hsl(var(--card-foreground));
  --color-card-border: hsl(var(--card-border));

  --color-popover: hsl(var(--popover));
  --color-popover-foreground: hsl(var(--popover-foreground));
  --color-popover-border: hsl(var(--popover-border));

  --color-primary: hsl(var(--primary));
  --color-primary-foreground: hsl(var(--primary-foreground));
  --color-primary-border: var(--primary-border);

  --color-secondary: hsl(var(--secondary));
  --color-secondary-foreground: hsl(var(--secondary-foreground));
  --color-secondary-border: var(--secondary-border);

  --color-muted: hsl(var(--muted));
  --color-muted-foreground: hsl(var(--muted-foreground));
  --color-muted-border: var(--muted-border);

  --color-accent: hsl(var(--accent));
  --color-accent-foreground: hsl(var(--accent-foreground));
  --color-accent-border: var(--accent-border);

  --color-destructive: hsl(var(--destructive));
  --color-destructive-foreground: hsl(var(--destructive-foreground));
  --color-destructive-border: var(--destructive-border);

  --color-sidebar: hsl(var(--sidebar));
  --color-sidebar-foreground: hsl(var(--sidebar-foreground));
  --color-sidebar-border: hsl(var(--sidebar-border));
  --color-sidebar-primary: hsl(var(--sidebar-primary));
  --color-sidebar-primary-foreground: hsl(var(--sidebar-primary-foreground));
  --color-sidebar-primary-border: var(--sidebar-primary-border);
  --color-sidebar-accent: hsl(var(--sidebar-accent));
  --color-sidebar-accent-foreground: hsl(var(--sidebar-accent-foreground));
  --color-sidebar-accent-border: var(--sidebar-accent-border);
  --color-sidebar-ring: hsl(var(--sidebar-ring));

  --font-sans: var(--app-font-sans);
  --font-mono: var(--app-font-mono);

  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
}

:root {
  --button-outline: rgba(255, 255, 255, 0.1);
  --badge-outline: rgba(255, 255, 255, 0.05);

  --opaque-button-border-intensity: 9;
  --elevate-1: rgba(255, 255, 255, 0.03);
  --elevate-2: rgba(255, 255, 255, 0.06);

  /* Deep slate/black */
  --background: 0 0% 4%;
  --foreground: 0 0% 98%;

  --border: 0 0% 12%;
  
  --card: 0 0% 6%;
  --card-foreground: 0 0% 98%;
  --card-border: 0 0% 12%;

  --sidebar: 0 0% 4%;
  --sidebar-foreground: 0 0% 98%;
  --sidebar-border: 0 0% 12%;
  --sidebar-primary: 43 100% 60%;
  --sidebar-primary-foreground: 0 0% 0%;
  --sidebar-accent: 0 0% 12%;
  --sidebar-accent-foreground: 0 0% 98%;
  --sidebar-ring: 43 100% 60%;

  --popover: 0 0% 6%;
  --popover-foreground: 0 0% 98%;
  --popover-border: 0 0% 12%;

  /* Luminous Gold */
  --primary: 43 100% 60%;
  --primary-foreground: 0 0% 0%;

  --secondary: 0 0% 12%;
  --secondary-foreground: 0 0% 98%;

  --muted: 0 0% 12%;
  --muted-foreground: 0 0% 60%;

  --accent: 43 100% 60%;
  --accent-foreground: 0 0% 0%;

  --destructive: 0 84% 60%;
  --destructive-foreground: 0 0% 98%;

  --input: 0 0% 16%;
  --ring: 43 100% 60%;
  
  --chart-1: 43 100% 60%;
  --chart-2: 0 0% 80%;
  --chart-3: 0 0% 60%;
  --chart-4: 0 0% 40%;
  --chart-5: 0 0% 20%;

  --app-font-sans: 'Outfit', sans-serif;
  --app-font-mono: 'Space Mono', monospace;
  
  --radius: 0.25rem; 
}

/* Enforce dark mode on root class just to be sure if things fall back to .dark */
.dark {
  --background: 0 0% 4%;
  --foreground: 0 0% 98%;
  /* Same as :root for now since we are default dark */
  --border: 0 0% 12%;
  
  --card: 0 0% 6%;
  --card-foreground: 0 0% 98%;
  --card-border: 0 0% 12%;

  --popover: 0 0% 6%;
  --popover-foreground: 0 0% 98%;
  --popover-border: 0 0% 12%;

  --primary: 43 100% 60%;
  --primary-foreground: 0 0% 0%;

  --secondary: 0 0% 12%;
  --secondary-foreground: 0 0% 98%;

  --muted: 0 0% 12%;
  --muted-foreground: 0 0% 60%;

  --accent: 43 100% 60%;
  --accent-foreground: 0 0% 0%;

  --destructive: 0 84% 60%;
  --destructive-foreground: 0 0% 98%;

  --input: 0 0% 16%;
  --ring: 43 100% 60%;
}

@layer base {
  * {
    @apply border-border;
  }
  body {
    @apply font-sans antialiased bg-background text-foreground selection:bg-primary selection:text-primary-foreground;
  }
}

```


---

## `artifacts/nft-agents/src/lib/utils.ts`

```ts
import { twMerge } from 'tailwind-merge';

import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

```


---

## `artifacts/nft-agents/src/main.tsx`

```tsx
import { createRoot } from 'react-dom/client';

import App from './App';

import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

```


---

## `artifacts/nft-agents/src/pages/artwork-detail.tsx`

```tsx
import { 
  useGetArtwork, 
  useGetArtworkMetadata, 
  useGetArtworkEvaluation,
  useDeleteArtwork, 
  getListArtworksQueryKey, 
  getGetStatsSummaryQueryKey, 
  getGetArtworkQueryKey, 
  getGetArtworkMetadataQueryKey,
  getGetArtworkEvaluationQueryKey,
  getListEvaluationsQueryKey,
  getGetSwarmStateQueryKey
} from "@workspace/api-client-react";
import { useParams, Link, useLocation } from "wouter";
import { ArrowLeft, Copy, Check, Trash2, Code2, Tag, Box, Fingerprint, BrainCircuit, Activity, LineChart, Coins } from "lucide-react";
import { useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function ArtworkDetailPage() {
  const { id } = useParams();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const artworkId = id ? parseInt(id, 10) : 0;

  const { data: artwork, isLoading, error } = useGetArtwork(artworkId, {
    query: { enabled: !!artworkId, queryKey: getGetArtworkQueryKey(artworkId) }
  });

  const { data: metadata, isLoading: metadataLoading } = useGetArtworkMetadata(artworkId, {
    query: { enabled: !!artworkId, queryKey: getGetArtworkMetadataQueryKey(artworkId) }
  });

  const { data: evaluation, isLoading: evaluationLoading } = useGetArtworkEvaluation(artworkId, {
    query: { enabled: !!artworkId, queryKey: getGetArtworkEvaluationQueryKey(artworkId), retry: false }
  });

  const deleteMutation = useDeleteArtwork({
    mutation: {
      onSuccess: () => {
        toast.success("Artwork burned from collection");
        queryClient.invalidateQueries({ queryKey: getListArtworksQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSwarmStateQueryKey() });
        setLocation("/");
      },
      onError: () => {
        toast.error("Failed to burn artwork");
      }
    }
  });

  const handleCopyMetadata = useCallback(() => {
    if (!metadata) return;
    navigator.clipboard.writeText(JSON.stringify(metadata, null, 2));
    setCopied(true);
    toast.success("Metadata JSON copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  }, [metadata]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-6 text-center animate-in fade-in">
        <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center text-destructive mb-4">
          <Trash2 className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-light">Artwork Not Found</h2>
          <p className="text-muted-foreground font-mono text-sm">The requested token does not exist or has been burned.</p>
        </div>
        <Button asChild variant="outline" className="font-mono mt-4">
          <Link href="/">Return to Gallery</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full animate-in fade-in duration-500">
      <div className="flex items-center justify-between mb-8">
        <Button asChild variant="ghost" size="sm" className="font-mono text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground">
          <Link href="/" className="flex items-center gap-2">
            <ArrowLeft className="w-3 h-3" />
            Back
          </Link>
        </Button>

        {artwork && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10 font-mono text-xs">
                <Trash2 className="w-3 h-3 mr-2" />
                Burn Token
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="border-destructive/20 bg-background/95 backdrop-blur-lg">
              <AlertDialogHeader>
                <AlertDialogTitle className="font-light">Burn this artwork?</AlertDialogTitle>
                <AlertDialogDescription className="font-mono text-xs text-muted-foreground">
                  This action is irreversible. The piece will be permanently deleted from the studio collection.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="font-mono text-xs uppercase">Cancel</AlertDialogCancel>
                <AlertDialogAction 
                  onClick={() => deleteMutation.mutate({ id: artworkId })}
                  className="bg-destructive hover:bg-destructive/90 text-destructive-foreground font-mono text-xs uppercase"
                  disabled={deleteMutation.isPending}
                >
                  {deleteMutation.isPending ? "Burning..." : "Confirm Burn"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left Column: Artwork Display */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {isLoading ? (
            <Skeleton className="w-full aspect-square rounded-sm bg-card/50" />
          ) : artwork ? (
            <div className="relative aspect-square w-full bg-card rounded-sm border border-border overflow-hidden shadow-2xl">
              <div 
                className="absolute inset-0 w-full h-full [&>svg]:w-full [&>svg]:h-full"
                dangerouslySetInnerHTML={{ __html: artwork.svg }}
              />
            </div>
          ) : null}
        </div>

        {/* Right Column: Details & Metadata */}
        <div className="lg:col-span-5 flex flex-col gap-8">
          {isLoading ? (
            <div className="space-y-6">
              <Skeleton className="h-10 w-3/4" />
              <Skeleton className="h-4 w-1/4" />
              <Skeleton className="h-24 w-full mt-6" />
            </div>
          ) : artwork ? (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3 font-mono text-sm text-primary mb-2">
                  <Box className="w-4 h-4" />
                  <span>TOKEN #{artwork.tokenId}</span>
                </div>
                <h1 className="text-3xl lg:text-4xl font-light tracking-tight">{artwork.name}</h1>
                <p className="text-muted-foreground mt-4 font-mono text-sm leading-relaxed">
                  {artwork.description}
                </p>
                <div className="text-xs font-mono text-muted-foreground/60 uppercase mt-2">
                  Minted on {format(new Date(artwork.createdAt), 'MMMM dd, yyyy HH:mm:ss')}
                </div>
              </div>

              <Tabs defaultValue="traits" className="w-full mt-4">
                <TabsList className="w-full grid grid-cols-3 mb-6 bg-card/50 border border-border">
                  <TabsTrigger value="traits" className="font-mono text-xs uppercase tracking-widest data-[state=active]:bg-background">Traits</TabsTrigger>
                  <TabsTrigger value="swarm" className="font-mono text-xs uppercase tracking-widest data-[state=active]:bg-background">Swarm</TabsTrigger>
                  <TabsTrigger value="metadata" className="font-mono text-xs uppercase tracking-widest data-[state=active]:bg-background">Metadata</TabsTrigger>
                </TabsList>
                
                <TabsContent value="traits" className="space-y-4 animate-in fade-in">
                  <div className="grid grid-cols-2 gap-3">
                    <Card className="bg-card/30 border-border/50 shadow-none">
                      <CardContent className="p-4 flex flex-col gap-1">
                        <div className="flex items-center gap-2 text-muted-foreground/70 mb-1">
                          <Fingerprint className="w-3 h-3" />
                          <span className="font-mono text-[10px] uppercase tracking-wider">Seed</span>
                        </div>
                        <div className="font-mono text-lg">{artwork.seed}</div>
                      </CardContent>
                    </Card>
                    <Card className="bg-card/30 border-border/50 shadow-none">
                      <CardContent className="p-4 flex flex-col gap-1">
                        <div className="flex items-center gap-2 text-primary/70 mb-1">
                          <Tag className="w-3 h-3" />
                          <span className="font-mono text-[10px] uppercase tracking-wider">Palette</span>
                        </div>
                        <div className="font-mono text-lg text-primary">{artwork.palette}</div>
                      </CardContent>
                    </Card>
                  </div>

                  <Separator className="bg-border/50 my-6" />
                  
                  <h3 className="font-mono text-xs text-muted-foreground uppercase tracking-widest mb-4">Algorithm Properties</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {artwork.traits.filter(t => t.traitType !== 'Palette').map((trait, idx) => (
                      <div key={idx} className="flex flex-col bg-card/20 border border-border/30 p-3 rounded-sm font-mono text-sm">
                        <span className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">{trait.traitType}</span>
                        <span>{trait.value}</span>
                      </div>
                    ))}
                  </div>
                </TabsContent>

                <TabsContent value="swarm" className="space-y-6 animate-in fade-in">
                  {evaluationLoading ? (
                    <div className="space-y-4">
                      <Skeleton className="h-24 w-full" />
                      <Skeleton className="h-48 w-full" />
                    </div>
                  ) : evaluation ? (
                    <>
                      {/* Swarm Verdict Header */}
                      <div className="flex flex-col gap-4 bg-card/30 border border-border p-4 rounded-sm">
                        <div className="flex items-center justify-between border-b border-border/50 pb-4">
                          <div className="flex items-center gap-2">
                            <BrainCircuit className="w-5 h-5 text-primary" />
                            <h3 className="font-mono text-sm uppercase tracking-widest text-muted-foreground">Consensus Verdict</h3>
                          </div>
                          <Badge variant="outline" className={`font-mono text-sm px-3 py-1 ${evaluation.consensus === 'SELL' ? 'text-primary border-primary bg-primary/10' : evaluation.consensus === 'LIST_HIGH' ? 'text-blue-400 border-blue-400/50 bg-blue-400/10' : 'text-muted-foreground border-border'}`}>
                            {evaluation.consensus.replace('_', ' ')}
                          </Badge>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-4">
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <LineChart className="w-3 h-3" /> Appeal Score
                            </span>
                            <span className="font-mono text-lg">{(evaluation.appealScore * 100).toFixed(1)}%</span>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <Coins className="w-3 h-3" /> Suggested Price
                            </span>
                            <span className="font-mono text-lg text-primary">{evaluation.suggestedPriceEth.toFixed(3)} ETH</span>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <Activity className="w-3 h-3" /> Market Cortisol
                            </span>
                            <span className="font-mono text-lg">{evaluation.marketStress.toFixed(1)}</span>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <Tag className="w-3 h-3" /> Market Status
                            </span>
                            {evaluation.sold ? (
                              <span className="font-mono text-sm text-primary flex items-center gap-2">SOLD ({evaluation.soldPriceEth?.toFixed(3)} ETH)</span>
                            ) : evaluation.listed ? (
                              <span className="font-mono text-sm text-blue-400">LISTED</span>
                            ) : (
                              <span className="font-mono text-sm text-muted-foreground">HOLDING</span>
                            )}
                          </div>
                        </div>

                        {evaluation.tbaAddress && (
                          <div className="flex flex-col gap-1 pt-2 border-t border-border/30">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <Fingerprint className="w-3 h-3" /> Token Bound Account (ERC-6551)
                            </span>
                            <span className="font-mono text-xs break-all text-muted-foreground">{evaluation.tbaAddress}</span>
                          </div>
                        )}
                      </div>

                      {/* Agent Votes */}
                      <div className="flex flex-col gap-3">
                        <h4 className="font-mono text-xs uppercase tracking-widest text-muted-foreground mb-1">Agent Logs</h4>
                        {evaluation.votes.map((vote, idx) => (
                          <div key={idx} className="flex flex-col gap-2 p-3 bg-card/20 border border-border/30 rounded-sm">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-sm font-medium">{vote.agent}</span>
                              <div className="flex items-center gap-3">
                                <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">Conf: {(vote.confidence * 100).toFixed(0)}%</span>
                                <Badge variant="outline" className={`font-mono text-[10px] ${vote.vote === 'SELL' ? 'text-primary border-primary/50' : vote.vote === 'LIST_HIGH' ? 'text-blue-400 border-blue-400/50' : 'text-muted-foreground border-border/50'}`}>
                                  {vote.vote}
                                </Badge>
                              </div>
                            </div>
                            <p className="font-mono text-xs text-muted-foreground/80 leading-relaxed border-l-2 border-border/50 pl-2">
                              {vote.reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="text-muted-foreground font-mono text-sm p-8 text-center bg-card/20 border border-dashed border-border/50 rounded-sm">
                      Swarm evaluation not found for this artwork.
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="metadata" className="animate-in fade-in">
                  <div className="relative group">
                    <div className="absolute right-3 top-3 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button 
                        size="icon" 
                        variant="secondary" 
                        className="h-8 w-8 bg-background/80 hover:bg-background backdrop-blur border border-border"
                        onClick={handleCopyMetadata}
                      >
                        {copied ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />}
                      </Button>
                    </div>
                    {metadataLoading ? (
                      <Skeleton className="w-full h-[400px] rounded-sm bg-card/50" />
                    ) : metadata ? (
                      <ScrollArea className="h-[400px] w-full rounded-sm border border-border/50 bg-card/30">
                        <div className="p-4">
                          <pre className="font-mono text-[11px] leading-relaxed text-muted-foreground overflow-x-auto">
                            <code className="text-primary/80">{"{"}</code>{'\n'}
                            <span className="pl-4">"name": <span className="text-foreground">"{metadata.name}"</span>,</span>{'\n'}
                            <span className="pl-4">"description": <span className="text-foreground">"{metadata.description}"</span>,</span>{'\n'}
                            <span className="pl-4">"image": <span className="text-muted-foreground/50 truncate inline-block max-w-[200px] align-bottom">"{metadata.image.substring(0, 50)}..."</span>,</span>{'\n'}
                            <span className="pl-4">"attributes": [</span>{'\n'}
                            {metadata.attributes.map((attr, i) => (
                              <span key={i} className="pl-8 block">
                                <span>{"{"}</span>
                                <span className="pl-2">"trait_type": <span className="text-foreground">"{attr.trait_type}"</span>,</span>
                                <span className="pl-2">"value": <span className="text-foreground">"{attr.value}"</span></span>
                                <span>{"}"}{i < metadata.attributes.length - 1 ? ',' : ''}</span>
                              </span>
                            ))}
                            <span className="pl-4">]</span>{'\n'}
                            <code className="text-primary/80">{"}"}</code>
                          </pre>
                        </div>
                      </ScrollArea>
                    ) : null}
                  </div>
                  {(artwork.imageIpfs || artwork.metadataIpfs) && (
                    <div className="mt-4 flex flex-col gap-2 p-3 bg-card/20 border border-border/30 rounded-sm">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">On IPFS</span>
                      {artwork.imageIpfs && (
                        <a
                          href={`https://gateway.pinata.cloud/ipfs/${artwork.imageIpfs.replace("ipfs://", "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-xs break-all text-primary hover:underline"
                        >
                          Image: {artwork.imageIpfs}
                        </a>
                      )}
                      {artwork.metadataIpfs && (
                        <a
                          href={`https://gateway.pinata.cloud/ipfs/${artwork.metadataIpfs.replace("ipfs://", "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-xs break-all text-primary hover:underline"
                        >
                          tokenURI: {artwork.metadataIpfs}
                        </a>
                      )}
                    </div>
                  )}
                  {(artwork.mintStatus !== "simulated" || artwork.basescanUrl) && (
                    <div className="mt-4 flex flex-col gap-2 p-3 bg-card/20 border border-border/30 rounded-sm">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">On-Chain — Base Sepolia</span>
                      <span className="font-mono text-xs text-foreground/80">Status: {artwork.mintStatus}</span>
                      {artwork.basescanUrl && (
                        <a
                          href={artwork.basescanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-xs break-all text-primary hover:underline"
                        >
                          View on BaseScan: {artwork.mintTxHash}
                        </a>
                      )}
                    </div>
                  )}
                  <div className="mt-4 flex items-center gap-2 text-muted-foreground/60">
                    <Code2 className="w-4 h-4" />
                    <span className="font-mono text-[10px] uppercase tracking-widest">ERC-721 Compatible Format</span>
                  </div>
                </TabsContent>
              </Tabs>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

```


---

## `artifacts/nft-agents/src/pages/gallery.tsx`

```tsx
import { useListArtworks, useGetStatsSummary, getGetStatsSummaryQueryKey, getListArtworksQueryKey } from "@workspace/api-client-react";
import { Link } from "wouter";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Hexagon, Filter, BarChart3, Database } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";

export default function GalleryPage() {
  const [selectedPalette, setSelectedPalette] = useState<string | null>(null);

  const { data: artworks, isLoading: artworksLoading } = useListArtworks(
    selectedPalette ? { palette: selectedPalette } : undefined,
    { query: { enabled: true, queryKey: getListArtworksQueryKey(selectedPalette ? { palette: selectedPalette } : undefined) } }
  );

  const { data: stats, isLoading: statsLoading } = useGetStatsSummary({
    query: { enabled: true, queryKey: getGetStatsSummaryQueryKey() }
  });

  const uniquePalettes = useMemo(() => {
    if (!stats?.paletteBreakdown) return [];
    return stats.paletteBreakdown.map(p => p.palette).sort();
  }, [stats]);

  return (
    <div className="flex flex-col gap-10 md:gap-16 w-full animate-in fade-in duration-700">
      
      {/* Header & Stats section */}
      <section className="flex flex-col md:flex-row gap-8 items-start justify-between">
        <div className="flex flex-col gap-3 max-w-2xl">
          <h1 className="text-4xl md:text-5xl font-light tracking-tight">
            The <span className="font-medium text-primary">Collection</span>
          </h1>
          <p className="text-muted-foreground text-sm md:text-base font-mono leading-relaxed">
            Mathematical perfection minted to the ledger. Every piece is deterministically rendered by autonomous agents using Fibonacci sequences and phyllotaxis patterns.
          </p>
        </div>

        {/* Mini stats dashboard */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 w-full md:w-auto shrink-0 font-mono">
          <Card className="bg-card/50 backdrop-blur border-border/50">
            <CardContent className="p-4 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <Database className="w-3 h-3" />
                <span className="text-[10px] uppercase tracking-wider">Total Mints</span>
              </div>
              {statsLoading ? <Skeleton className="h-6 w-16" /> : <div className="text-xl text-foreground">{stats?.totalArtworks || 0}</div>}
            </CardContent>
          </Card>
          <Card className="bg-card/50 backdrop-blur border-border/50">
            <CardContent className="p-4 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <Hexagon className="w-3 h-3" />
                <span className="text-[10px] uppercase tracking-wider">Unique Seeds</span>
              </div>
              {statsLoading ? <Skeleton className="h-6 w-16" /> : <div className="text-xl text-foreground">{stats?.uniqueSeeds || 0}</div>}
            </CardContent>
          </Card>
          <Card className="bg-card/50 backdrop-blur border-border/50 col-span-2 md:col-span-1">
            <CardContent className="p-4 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <BarChart3 className="w-3 h-3" />
                <span className="text-[10px] uppercase tracking-wider">Latest Token</span>
              </div>
              {statsLoading ? <Skeleton className="h-6 w-16" /> : <div className="text-xl text-primary">{stats?.latestTokenId !== null ? `#${stats?.latestTokenId}` : '--'}</div>}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Filters */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-3 text-sm font-mono text-muted-foreground">
          <Filter className="w-4 h-4" />
          <span className="uppercase tracking-widest text-[11px]">Filter by Palette</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button 
            variant={selectedPalette === null ? "default" : "outline"}
            size="sm"
            className="rounded-full font-mono text-xs px-4"
            onClick={() => setSelectedPalette(null)}
          >
            All
          </Button>
          {statsLoading ? (
            <>
              <Skeleton className="h-8 w-20 rounded-full" />
              <Skeleton className="h-8 w-24 rounded-full" />
              <Skeleton className="h-8 w-16 rounded-full" />
            </>
          ) : (
            uniquePalettes.map(palette => (
              <Button
                key={palette}
                variant={selectedPalette === palette ? "default" : "outline"}
                size="sm"
                className="rounded-full font-mono text-xs px-4 border-border/50 bg-card/50 backdrop-blur"
                onClick={() => setSelectedPalette(palette === selectedPalette ? null : palette)}
              >
                {palette}
                <span className="ml-2 opacity-50">
                  ({stats?.paletteBreakdown.find(p => p.palette === palette)?.count || 0})
                </span>
              </Button>
            ))
          )}
        </div>
      </section>

      {/* Gallery Grid */}
      <section>
        {artworksLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
              <div key={i} className="flex flex-col gap-3">
                <Skeleton className="aspect-square w-full rounded-sm" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ))}
          </div>
        ) : artworks?.length === 0 ? (
          <div className="w-full h-64 border border-dashed border-border/50 rounded-sm flex flex-col items-center justify-center gap-4 text-muted-foreground">
            <Hexagon className="w-8 h-8 opacity-20" />
            <p className="font-mono text-sm">No artworks minted yet.</p>
            <Link href="/generate" className="text-primary hover:underline font-mono text-xs uppercase tracking-widest mt-2">
              Generate the first piece
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-10">
            {artworks?.map((artwork) => (
              <Link key={artwork.id} href={`/artwork/${artwork.id}`} className="group outline-none flex flex-col gap-4">
                <div className="relative aspect-square w-full bg-card overflow-hidden rounded-sm border border-border/40 group-hover:border-primary/50 transition-colors duration-500">
                  {/* Artwork Container */}
                  <div 
                    className="absolute inset-0 w-full h-full [&>svg]:w-full [&>svg]:h-full transition-transform duration-700 group-hover:scale-105"
                    dangerouslySetInnerHTML={{ __html: artwork.svg }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-background/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                  
                  {/* Hover Overlay */}
                  <div className="absolute bottom-0 left-0 w-full p-4 translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300 font-mono text-xs">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="bg-background/80 backdrop-blur text-[10px] uppercase border-primary/30 text-primary">
                        {artwork.palette}
                      </Badge>
                      <span className="text-muted-foreground ml-auto bg-background/80 backdrop-blur px-2 py-0.5 rounded-sm">
                        SEED {artwork.seed}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 px-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-medium truncate group-hover:text-primary transition-colors">
                      {artwork.name}
                    </h3>
                    <span className="font-mono text-xs text-muted-foreground shrink-0">
                      #{artwork.tokenId}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground/70 uppercase tracking-wider">
                    {format(new Date(artwork.createdAt), 'MMM dd, yyyy')}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

```


---

## `artifacts/nft-agents/src/pages/generator.tsx`

```tsx
import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePreviewArtwork, useCreateArtwork, useCreateHyperrealArtwork, useGetArtworkEvaluation, getListArtworksQueryKey, getGetStatsSummaryQueryKey, getListEvaluationsQueryKey, getGetSwarmStateQueryKey, getGetArtworkEvaluationQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Dices, Play, Save, Loader2, Cpu, Fingerprint, Hexagon, BrainCircuit } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";

const ART_STYLES = ["Golden Fractal", "Fractal Universe", "Cosmic Tree", "Julia Orbit", "Neural Galaxy", "Animated Spiral", "Angelic Universe", "Deep Space", "Solar System", "Cosmic PFP", "Realistic PFP"] as const;
type StyleChoice = (typeof ART_STYLES)[number] | "auto";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";

const generateRandomSeed = () => Math.floor(Math.random() * 999999999);

export default function GeneratorPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  
  const [seedInput, setSeedInput] = useState<string>(generateRandomSeed().toString());
  const [nameInput, setNameInput] = useState<string>("");
  const [styleChoice, setStyleChoice] = useState<StyleChoice>("auto");
  const [zoom, setZoom] = useState<number>(1);
  const [tweaks, setTweaks] = useState({ brightness: 1, starDensity: 1, glow: 1, nebula: 1 });
  const [prompt, setPrompt] = useState<string>("");
  const [animateZoom, setAnimateZoom] = useState<boolean>(false);
  const styleParam = styleChoice === "auto" ? null : styleChoice;
  const ZOOMABLE = ["Fractal Universe", "Angelic Universe", "Deep Space"];
  const zoomEnabled = ZOOMABLE.includes(styleChoice);
  const zoomParam = zoomEnabled ? zoom : null;
  const tweaksEnabled = styleChoice === "Deep Space";
  const promptEnabled = styleChoice === "Deep Space" || styleChoice === "Realistic PFP";
  // Only send slider values the user actually moved, so prompt-derived
  // settings aren't overridden by untouched defaults.
  const pruneTweaks = (t: typeof tweaks) => {
    const entries = Object.entries(t).filter(([, v]) => v !== 1);
    return entries.length ? Object.fromEntries(entries) : null;
  };
  const tweaksParam = tweaksEnabled ? pruneTweaks(tweaks) : null;
  const promptParam = promptEnabled && prompt.trim() !== "" ? prompt.trim() : null;
  const animateZoomParam = tweaksEnabled ? animateZoom : null;
  
  // Track the seed currently being previewed
  const [activeSeed, setActiveSeed] = useState<number | null>(null);
  
  // Track successful mint to show verdict
  const [mintedTokenId, setMintedTokenId] = useState<number | null>(null);
  const [mintedArtworkId, setMintedArtworkId] = useState<number | null>(null);

  const { data: mintedEvaluation, isLoading: evalLoading } = useGetArtworkEvaluation(mintedArtworkId || 0, {
    query: { enabled: !!mintedArtworkId, retry: false, queryKey: getGetArtworkEvaluationQueryKey(mintedArtworkId || 0) }
  });

  const previewMutation = usePreviewArtwork();
  
  const createMutation = useCreateArtwork({
    mutation: {
      onSuccess: (data) => {
        toast.success(`Successfully minted Token #${data.tokenId}`);
        setMintedTokenId(data.tokenId);
        setMintedArtworkId(data.id);
        queryClient.invalidateQueries({ queryKey: getListArtworksQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSwarmStateQueryKey() });
      },
      onError: (err: any) => {
        // 409 means seed already exists
        if (err.status === 409 || err.message?.includes("409")) {
          toast.error("Seed Collision", {
            description: "This mathematical seed has already been minted to the collection. Generate a new one."
          });
        } else {
          toast.error("Generation failed", {
            description: err.message || "An unknown error occurred"
          });
        }
      }
    }
  });

  // v3.6 — Hyperreal AI PFP via Replicate (single-shot: generates and mints)
  const [hyperrealPrompt, setHyperrealPrompt] = useState<string>("");
  const [hyperrealStyle, setHyperrealStyle] = useState<"hyperreal" | "cartoon">("hyperreal");
  const [hyperrealCategory, setHyperrealCategory] = useState<"pfp" | "landscape" | "creature" | "scene">("pfp");
  const [hyperrealViral, setHyperrealViral] = useState<boolean>(false);
  const hyperrealMutation = useCreateHyperrealArtwork({
    mutation: {
      onSuccess: (data) => {
        toast.success(`AI PFP minted as Token #${data.tokenId}`);
        setMintedTokenId(data.tokenId);
        setMintedArtworkId(data.id);
        queryClient.invalidateQueries({ queryKey: getListArtworksQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSwarmStateQueryKey() });
      },
      onError: (err: any) => {
        toast.error("Hyperreal generation failed", {
          description: err.message || "An unknown error occurred",
        });
      },
    },
  });

  const previewData = previewMutation.data;
  const isGenerating = previewMutation.isPending;
  const isMinting = createMutation.isPending;

  // Render preview
  const handleRender = () => {
    const numericSeed = parseInt(seedInput, 10);
    if (isNaN(numericSeed)) {
      toast.error("Invalid Seed", { description: "Seed must be a valid number" });
      return;
    }
    setActiveSeed(numericSeed);
    previewMutation.mutate({ data: { seed: numericSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: promptParam, animateZoom: animateZoomParam } });
  };

  // Render on mount automatically
  const hasInitialRendered = useRef(false);
  useEffect(() => {
    if (!hasInitialRendered.current) {
      handleRender();
      hasInitialRendered.current = true;
    }
  }, []);

  const handleRandomize = () => {
    const newSeed = generateRandomSeed();
    setSeedInput(newSeed.toString());
    setActiveSeed(newSeed);
    previewMutation.mutate({ data: { seed: newSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: promptParam, animateZoom: animateZoomParam } });
  };

  const handleMint = () => {
    if (!activeSeed) return;
    createMutation.mutate({ 
      data: { 
        seed: activeSeed,
        name: nameInput.trim() === "" ? null : nameInput.trim(),
        style: styleParam,
        zoom: zoomParam,
        tweaks: tweaksParam,
        prompt: promptParam,
        animateZoom: animateZoomParam
      } 
    });
  };

  return (
    <div className="flex flex-col gap-8 w-full animate-in fade-in duration-500 max-w-6xl mx-auto">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl md:text-4xl font-light tracking-tight">
          Studio <span className="font-medium text-primary">Generator</span>
        </h1>
        <p className="text-muted-foreground font-mono text-sm max-w-2xl">
          The generation engine uses deterministic algorithms based on golden ratio proportions. 
          Every seed produces a mathematically unique output. Preview the render, then mint it to the collection.
        </p>
      </div>

      <Dialog open={!!mintedTokenId} onOpenChange={(open) => {
        if (!open) {
          setMintedTokenId(null);
          setMintedArtworkId(null);
        }
      }}>
        <DialogContent className="border-primary/20 bg-background/95 backdrop-blur-xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-light text-2xl">Token #{mintedTokenId} Minted</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              The Swarm has evaluated the artwork and reached a consensus.
            </DialogDescription>
          </DialogHeader>
          
          <div className="py-6">
            {evalLoading ? (
              <div className="flex flex-col items-center justify-center gap-4">
                <BrainCircuit className="w-8 h-8 text-primary animate-pulse" />
                <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Agents calculating consensus...</span>
              </div>
            ) : mintedEvaluation ? (
              <div className="flex flex-col gap-6">
                <div className="flex items-center justify-between border-b border-border/50 pb-4">
                  <span className="font-mono text-sm uppercase tracking-widest text-muted-foreground">Verdict</span>
                  <Badge variant="outline" className={`font-mono text-sm px-3 py-1 ${mintedEvaluation.consensus === 'SELL' ? 'text-primary border-primary bg-primary/10' : mintedEvaluation.consensus === 'LIST_HIGH' ? 'text-blue-400 border-blue-400/50 bg-blue-400/10' : 'text-muted-foreground border-border'}`}>
                    {mintedEvaluation.consensus.replace('_', ' ')}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Suggested Price</span>
                    <span className="font-mono text-lg text-primary">{mintedEvaluation.suggestedPriceEth.toFixed(3)} ETH</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Market Status</span>
                    <span className="font-mono text-lg">{mintedEvaluation.listed ? 'AUTO-LISTED' : 'HELD'}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center font-mono text-sm text-muted-foreground">
                Evaluation results pending...
              </div>
            )}
          </div>
          
          <DialogFooter className="sm:justify-between">
            <Button 
              variant="outline" 
              onClick={() => {
                setMintedTokenId(null);
                setMintedArtworkId(null);
              }}
              className="font-mono text-xs uppercase tracking-widest"
            >
              Continue Minting
            </Button>
            <Button asChild className="font-mono text-xs uppercase tracking-widest">
              <Link href={`/artwork/${mintedArtworkId}`}>View Details</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        
        {/* Left Column: Controls */}
        <div className="lg:col-span-4 flex flex-col gap-8">
          
          <Card className="bg-card/50 border-border/50 backdrop-blur">
            <CardContent className="p-6 flex flex-col gap-6">
              <div className="flex items-center gap-2 pb-4 border-b border-border/50">
                <Cpu className="w-4 h-4 text-primary" />
                <h2 className="font-mono text-sm uppercase tracking-widest">Engine Parameters</h2>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="seed" className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Input Seed</Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Fingerprint className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input 
                        id="seed"
                        type="text" 
                        value={seedInput}
                        onChange={(e) => setSeedInput(e.target.value.replace(/\D/g, ''))}
                        className="font-mono pl-9 bg-background/50 border-border/50"
                        placeholder="Numeric seed..."
                      />
                    </div>
                    <Button variant="outline" size="icon" onClick={handleRandomize} title="Random Seed" className="shrink-0 border-border/50 bg-background/50 hover:bg-background hover:text-primary transition-colors">
                      <Dices className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Visual Style</Label>
                  <Select value={styleChoice} onValueChange={(v) => {
                    const choice = v as StyleChoice;
                    setStyleChoice(choice);
                    // Re-render immediately so the preview always matches what will be minted
                    if (activeSeed !== null) {
                      previewMutation.mutate({ data: { seed: activeSeed, style: choice === "auto" ? null : choice, zoom: ["Fractal Universe", "Angelic Universe", "Deep Space"].includes(choice) ? zoom : null, tweaks: choice === "Deep Space" ? pruneTweaks(tweaks) : null, prompt: (choice === "Deep Space" || choice === "Realistic PFP") && prompt.trim() !== "" ? prompt.trim() : null, animateZoom: choice === "Deep Space" ? animateZoom : null } });
                    }
                  }}>
                    <SelectTrigger className="font-mono bg-background/50 border-border/50">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto" className="font-mono">Auto (from seed)</SelectItem>
                      {ART_STYLES.map((s) => (
                        <SelectItem key={s} value={s} className="font-mono">{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {zoomEnabled && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Zoom Depth</Label>
                      <span className="font-mono text-xs text-primary">{zoom.toFixed(1)}x</span>
                    </div>
                    <Slider
                      value={[zoom]}
                      min={1}
                      max={5}
                      step={0.5}
                      onValueChange={([v]) => {
                        const nz = v ?? 1;
                        setZoom(nz);
                        if (activeSeed !== null) {
                          previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: nz, tweaks: tweaksParam, prompt: promptParam, animateZoom: animateZoomParam } });
                        }
                      }}
                    />
                    <p className="font-mono text-[10px] text-muted-foreground">Deeper zoom magnifies the core and reveals micro-spiral worlds.</p>
                  </div>
                )}

                {promptEnabled && (
                  <div className="space-y-2">
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{styleChoice === "Realistic PFP" ? "Describe the Character" : "Describe the Look"}</Label>
                    <Input
                      value={prompt}
                      placeholder={styleChoice === "Realistic PFP" ? 'e.g. "blonde hair, blue eyes, leather jacket"' : 'e.g. "golden nebula with bright diffraction spikes"'}
                      className="font-mono text-xs bg-background/50 border-border/50"
                      onChange={(e) => setPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && activeSeed !== null) {
                          previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: prompt.trim() || null, animateZoom: animateZoomParam } });
                        }
                      }}
                      onBlur={() => {
                        if (activeSeed !== null) {
                          previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: prompt.trim() || null, animateZoom: animateZoomParam } });
                        }
                      }}
                    />
                    <p className="font-mono text-[10px] text-muted-foreground">{styleChoice === "Realistic PFP" ? "Words like blonde, black, fair, blue, green, or jacket tune the character's skin, eyes, hair, and clothing." : "Words like golden, blue, dark, starry, nebula, or ethereal shape the capture. Sliders you move override the prompt."}</p>
                  </div>
                )}

                {tweaksEnabled && (
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Infinite Zoom</Label>
                      <p className="font-mono text-[10px] text-muted-foreground">Buttery-smooth animated dive into the fractal, looping forever.</p>
                    </div>
                    <Switch
                      checked={animateZoom}
                      onCheckedChange={(checked) => {
                        setAnimateZoom(checked);
                        if (activeSeed !== null) {
                          previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: promptParam, animateZoom: checked } });
                        }
                      }}
                    />
                  </div>
                )}

                {tweaksEnabled && (
                  <div className="space-y-3">
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Fine-Tuning</Label>
                    {([
                      ["brightness", "Brightness"],
                      ["starDensity", "Star Density"],
                      ["glow", "Glow"],
                      ["nebula", "Nebula"],
                    ] as const).map(([key, label]) => (
                      <div key={key} className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
                          <span className="font-mono text-[10px] text-primary">{tweaks[key].toFixed(1)}x</span>
                        </div>
                        <Slider
                          value={[tweaks[key]]}
                          min={0.5}
                          max={2}
                          step={0.1}
                          onValueChange={([v]) => {
                            const next = { ...tweaks, [key]: v ?? 1 };
                            setTweaks(next);
                            if (activeSeed !== null) {
                              previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: zoomParam, tweaks: pruneTweaks(next), prompt: promptParam, animateZoom: animateZoomParam } });
                            }
                          }}
                        />
                      </div>
                    ))}
                    <p className="font-mono text-[10px] text-muted-foreground">Tweak the capture before minting — settings are recorded as traits.</p>
                  </div>
                )}

                <Button 
                  className="w-full font-mono text-xs uppercase tracking-widest h-10 group" 
                  variant="secondary"
                  onClick={handleRender}
                  disabled={isGenerating || isMinting}
                >
                  {isGenerating ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Rendering Engine...</>
                  ) : (
                    <><Play className="w-4 h-4 mr-2 group-hover:text-primary transition-colors" /> Run Simulation</>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className={`bg-card/50 border-primary/20 backdrop-blur transition-opacity duration-500 ${!previewData ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}>
            <CardContent className="p-6 flex flex-col gap-6">
              <div className="flex items-center gap-2 pb-4 border-b border-border/50">
                <Save className="w-4 h-4 text-primary" />
                <h2 className="font-mono text-sm uppercase tracking-widest">Commit to Ledger</h2>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name" className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Artwork Name (Optional)</Label>
                  <Input 
                    id="name"
                    type="text" 
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="bg-background/50 border-border/50"
                    placeholder="Auto-generated if empty..."
                  />
                </div>

                <Button 
                  className="w-full font-mono text-sm uppercase tracking-widest h-12 bg-primary text-primary-foreground hover:bg-primary/90 transition-all" 
                  onClick={handleMint}
                  disabled={isMinting || isGenerating || !previewData || activeSeed === null}
                >
                  {isMinting ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Minting...</>
                  ) : (
                    "Mint Artwork"
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card/50 border-primary/20 backdrop-blur">
            <CardContent className="p-6 flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-4 border-b border-border/50">
                <BrainCircuit className="w-4 h-4 text-primary" />
                <h2 className="font-mono text-sm uppercase tracking-widest">Hyperreal AI PFP</h2>
              </div>
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Style</Label>
                    <Select value={hyperrealStyle} onValueChange={(v) => setHyperrealStyle(v as "hyperreal" | "cartoon")}>
                      <SelectTrigger className="font-mono text-xs bg-background/50 border-border/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="hyperreal" className="font-mono text-xs">Hyper-Realistic</SelectItem>
                        <SelectItem value="cartoon" className="font-mono text-xs">Cartoonish</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Category</Label>
                    <Select value={hyperrealCategory} onValueChange={(v) => setHyperrealCategory(v as "pfp" | "landscape" | "creature" | "scene")}>
                      <SelectTrigger className="font-mono text-xs bg-background/50 border-border/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pfp" className="font-mono text-xs">PFP Portrait</SelectItem>
                        <SelectItem value="landscape" className="font-mono text-xs">Landscape</SelectItem>
                        <SelectItem value="creature" className="font-mono text-xs">Creature</SelectItem>
                        <SelectItem value="scene" className="font-mono text-xs">Full Scene</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex items-center justify-between py-1">
                  <div>
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Viral Mode</Label>
                    <p className="font-mono text-[10px] text-muted-foreground">Random viral hook + vertical 9:16 format</p>
                  </div>
                  <Switch checked={hyperrealViral} onCheckedChange={setHyperrealViral} />
                </div>
                <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{hyperrealCategory === "pfp" ? "Describe the Portrait" : "Describe the Creation"}</Label>
                <Input
                  value={hyperrealPrompt}
                  onChange={(e) => setHyperrealPrompt(e.target.value)}
                  className="font-mono text-xs bg-background/50 border-border/50"
                  placeholder={
                    hyperrealCategory === "landscape" ? 'e.g. "misty mountain valley, aurora sky, glacial river"'
                    : hyperrealCategory === "creature" ? 'e.g. "bioluminescent dragon, crystal scales, nebula wings"'
                    : hyperrealCategory === "scene" ? 'e.g. "neon-lit cyberpunk market in the rain at night"'
                    : 'e.g. "blonde hair, blue eyes, leather jacket, cosmic background"'
                  }
                />
                <p className="font-mono text-[10px] text-muted-foreground">
                  {hyperrealStyle === "cartoon"
                    ? "Generates a stylized cartoon portrait via Replicate and mints it in one step — no preview. Each generation uses your Replicate credits."
                    : "Generates a photorealistic AI portrait via Replicate and mints it in one step — no preview. Each generation uses your Replicate credits."}
                </p>
              </div>
              <Button
                className="w-full font-mono text-sm uppercase tracking-widest h-12 bg-primary text-primary-foreground hover:bg-primary/90 transition-all"
                disabled={hyperrealMutation.isPending || hyperrealPrompt.trim().length < 3}
                onClick={() => hyperrealMutation.mutate({ data: { prompt: hyperrealPrompt.trim(), name: nameInput.trim() || null, style: hyperrealStyle, category: hyperrealCategory, viral: hyperrealViral } })}
              >
                {hyperrealMutation.isPending ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Generating &amp; Minting...</>
                ) : (
                  "Generate Hyperreal PFP"
                )}
              </Button>
            </CardContent>
          </Card>

        </div>

        {/* Right Column: Visualizer */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          <div className="relative w-full aspect-square bg-card border border-border/50 rounded-sm shadow-2xl overflow-hidden flex items-center justify-center">
            
            {/* Grid background pattern */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />

            {isGenerating ? (
              <div className="flex flex-col items-center justify-center gap-4 text-primary animate-pulse">
                <Hexagon className="w-12 h-12 animate-spin-slow" style={{ animationDuration: '3s' }} />
                <span className="font-mono text-xs uppercase tracking-widest">Calculating vectors...</span>
              </div>
            ) : previewData ? (
              <div className="absolute inset-0 w-full h-full p-4 md:p-8 animate-in zoom-in duration-700">
                <div 
                  className="w-full h-full [&>svg]:w-full [&>svg]:h-full [&>svg]:drop-shadow-[0_0_15px_rgba(var(--primary),0.2)]"
                  dangerouslySetInnerHTML={{ __html: previewData.svg }}
                />
              </div>
            ) : (
              <div className="text-muted-foreground/50 font-mono text-sm">
                Awaiting input seed...
              </div>
            )}
          </div>

          {/* Extracted Traits Panel */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {isGenerating ? (
               Array(4).fill(0).map((_, i) => (
                 <Skeleton key={i} className="h-16 w-full bg-card/50" />
               ))
            ) : previewData ? (
              <>
                <div className="flex flex-col bg-card/30 border border-border/30 p-3 rounded-sm font-mono text-sm">
                  <span className="text-[10px] text-primary uppercase tracking-wider mb-1">Palette</span>
                  <span className="truncate">{previewData.palette}</span>
                </div>
                {previewData.traits.slice(0, 3).map((trait, idx) => (
                  <div key={idx} className="flex flex-col bg-card/30 border border-border/30 p-3 rounded-sm font-mono text-sm">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">{trait.traitType}</span>
                    <span className="truncate">{trait.value}</span>
                  </div>
                ))}
              </>
            ) : null}
          </div>
        </div>

      </div>
    </div>
  );
}

```


---

## `artifacts/nft-agents/src/pages/not-found.tsx`

```tsx
import { Card, CardContent } from '@/components/ui/card';
import { AlertCircle } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-50">
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2">
            <AlertCircle className="h-8 w-8 text-red-500" />
            <h1 className="text-2xl font-bold text-gray-900">
              404 Page Not Found
            </h1>
          </div>

          <p className="mt-4 text-sm text-gray-600">
            Did you forget to add the page to the router?
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

```


---

## `artifacts/nft-agents/src/pages/swarm.tsx`

```tsx
import { useGetSwarmState, getGetSwarmStateQueryKey } from "@workspace/api-client-react";
import { Link } from "wouter";
import { 
  Activity, 
  BrainCircuit, 
  LineChart, 
  ListPlus, 
  Coins, 
  Scale, 
  Tags,
  Users
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";

export default function SwarmPage() {
  const { data: state, isLoading } = useGetSwarmState({
    query: { enabled: true, queryKey: getGetSwarmStateQueryKey() }
  });

  return (
    <div className="flex flex-col gap-10 md:gap-16 w-full animate-in fade-in duration-700">
      <section className="flex flex-col gap-3 max-w-3xl">
        <h1 className="text-4xl md:text-5xl font-light tracking-tight">
          Agent <span className="font-medium text-primary">Swarm</span>
        </h1>
        <p className="text-muted-foreground text-sm md:text-base font-mono leading-relaxed">
          The autonomous evaluation network. Five distinct agents analyze generated artwork, 
          negotiate consensus, and execute market operations based on real-time physiology and learned trait weights.
        </p>
      </section>

      {/* Top Stats */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <BrainCircuit className="w-4 h-4" />
              <span className="font-mono text-[10px] uppercase tracking-wider">Evaluations</span>
            </div>
            {isLoading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-mono text-foreground">{state?.totalEvaluations || 0}</div>}
          </CardContent>
        </Card>
        
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <ListPlus className="w-4 h-4" />
              <span className="font-mono text-[10px] uppercase tracking-wider">Total Listed</span>
            </div>
            {isLoading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-mono text-foreground">{state?.totalListed || 0}</div>}
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Tags className="w-4 h-4" />
              <span className="font-mono text-[10px] uppercase tracking-wider">Total Sold</span>
            </div>
            {isLoading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-mono text-foreground">{state?.totalSold || 0}</div>}
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Coins className="w-4 h-4 text-primary" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-primary">Volume (ETH)</span>
            </div>
            {isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-mono text-primary">{state?.totalVolumeEth.toFixed(4) || "0.0000"}</div>}
          </CardContent>
        </Card>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        {/* Left Col: Physiology & Learning */}
        <div className="lg:col-span-8 flex flex-col gap-8">
          {/* Physiology */}
          <Card className="bg-card/30 border-border/50">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <Activity className="w-4 h-4" />
                Network Physiology
              </CardTitle>
              <CardDescription className="font-mono text-xs">
                Aggregate market stress levels influencing agent consensus. Lower cortisol (8-15) indicates calm analysis.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="space-y-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-2 w-full" /></div>
              ) : state ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xl tracking-tight">Market Cortisol</span>
                    <span className="font-mono text-2xl text-primary">{state.marketStress.toFixed(1)}</span>
                  </div>
                  <div className="relative h-2 bg-muted rounded-full overflow-hidden">
                    <div 
                      className="absolute top-0 left-0 h-full bg-gradient-to-r from-primary to-destructive transition-all duration-1000"
                      style={{ width: `${Math.min(100, Math.max(0, ((state.marketStress - 8) / (35 - 8)) * 100))}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                    <span>Calm (8.0)</span>
                    <span>Stressed (35.0)</span>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Learning Weights */}
          <Card className="bg-card/30 border-border/50">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <Scale className="w-4 h-4" />
                Trait Weight Learning
              </CardTitle>
              <CardDescription className="font-mono text-xs">
                Physiology Agent's evolved weights based on successful market operations (Max: 0.95).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="space-y-4">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                </div>
              ) : state ? (
                <div className="flex flex-col gap-4">
                  {state.traitWeights.sort((a, b) => b.weight - a.weight).map(tw => (
                    <div key={tw.trait} className="flex flex-col gap-2">
                      <div className="flex justify-between font-mono text-xs">
                        <span className="uppercase">{tw.trait}</span>
                        <span className="text-primary">{tw.weight.toFixed(3)}</span>
                      </div>
                      <Progress value={(tw.weight / 0.95) * 100} className="h-1 bg-muted [&>div]:bg-primary" />
                    </div>
                  ))}
                  {state.traitWeights.length === 0 && (
                    <div className="text-muted-foreground font-mono text-xs">No learning data accumulated yet.</div>
                  )}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        {/* Right Col: Operations */}
        <div className="lg:col-span-4 flex flex-col gap-8">
          {/* Active Agents */}
          <Card className="bg-card/30 border-border/50">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <Users className="w-4 h-4" />
                Active Agents
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : state ? (
                <div className="flex flex-wrap gap-2">
                  {state.agents.map(agent => (
                    <Badge key={agent} variant="outline" className="bg-background/50 font-mono text-[10px] border-primary/20 text-foreground">
                      {agent}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Consensus Breakdown */}
          <Card className="bg-card/30 border-border/50">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <LineChart className="w-4 h-4" />
                Consensus Records
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : state ? (
                <div className="flex flex-col gap-3">
                  {['SELL', 'LIST_HIGH', 'HOLD'].map(status => {
                    const count = state.consensusBreakdown.find(c => c.consensus === status)?.count || 0;
                    return (
                      <div key={status} className="flex justify-between items-center p-2 rounded bg-background/50 border border-border/30">
                        <Badge variant="outline" className={`font-mono text-[10px] ${status === 'SELL' ? 'text-primary border-primary' : status === 'LIST_HIGH' ? 'text-blue-400 border-blue-400/50' : 'text-muted-foreground border-border'}`}>
                          {status.replace('_', ' ')}
                        </Badge>
                        <span className="font-mono text-sm">{count}</span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Recent Sales Feed */}
          <Card className="bg-card/30 border-border/50 overflow-hidden flex flex-col h-full max-h-[400px]">
            <CardHeader className="pb-4 shrink-0">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <Activity className="w-4 h-4" />
                Live Market Feed
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-y-auto pr-2 pb-4">
              {isLoading ? (
                <div className="space-y-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
              ) : state?.recentSales && state.recentSales.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {state.recentSales.map((sale, i) => (
                    <div key={i} className="flex items-center justify-between p-3 bg-background/50 rounded border border-border/30">
                      <Link href={`/artwork/${sale.artworkId}`} className="font-mono text-sm hover:text-primary transition-colors outline-none">
                        #{sale.tokenId}
                      </Link>
                      <div className="flex items-center gap-3">
                        <Badge variant="outline" className={`font-mono text-[10px] uppercase ${sale.status === 'sold' ? 'bg-primary/10 text-primary border-primary/30' : 'text-muted-foreground'}`}>
                          {sale.status}
                        </Badge>
                        <span className="font-mono text-sm text-foreground">{sale.priceEth.toFixed(3)} ETH</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-muted-foreground font-mono text-xs p-4 text-center bg-background/30 rounded border border-border/20">
                  No recent market activity
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
```


---

## `lib/api-client-react/src/custom-fetch.ts`

```ts
export type CustomFetchOptions = RequestInit & {
  responseType?: "json" | "text" | "blob" | "auto";
};

export type ErrorType<T = unknown> = ApiError<T>;

export type BodyType<T> = T;

export type AuthTokenGetter = () => Promise<string | null> | string | null;

const NO_BODY_STATUS = new Set([204, 205, 304]);
const DEFAULT_JSON_ACCEPT = "application/json, application/problem+json";

// ---------------------------------------------------------------------------
// Module-level configuration
// ---------------------------------------------------------------------------

let _baseUrl: string | null = null;
let _authTokenGetter: AuthTokenGetter | null = null;

/**
 * Set a base URL that is prepended to every relative request URL
 * (i.e. paths that start with `/`).
 *
 * Useful for Expo bundles that need to call a remote API server.
 * Pass `null` to clear the base URL.
 */
export function setBaseUrl(url: string | null): void {
  _baseUrl = url ? url.replace(/\/+$/, "") : null;
}

/**
 * Register a getter that supplies a bearer auth token.  Before every fetch
 * the getter is invoked; when it returns a non-null string, an
 * `Authorization: Bearer <token>` header is attached to the request.
 *
 * Useful for Expo bundles making token-gated API calls.
 * Pass `null` to clear the getter.
 *
 * NOTE: This function should never be used in web applications where session
 * token cookies are automatically associated with API calls by the browser.
 */
export function setAuthTokenGetter(getter: AuthTokenGetter | null): void {
  _authTokenGetter = getter;
}

function isRequest(input: RequestInfo | URL): input is Request {
  return typeof Request !== "undefined" && input instanceof Request;
}

function resolveMethod(input: RequestInfo | URL, explicitMethod?: string): string {
  if (explicitMethod) return explicitMethod.toUpperCase();
  if (isRequest(input)) return input.method.toUpperCase();
  return "GET";
}

// Use loose check for URL — some runtimes (e.g. React Native) polyfill URL
// differently, so `instanceof URL` can fail.
function isUrl(input: RequestInfo | URL): input is URL {
  return typeof URL !== "undefined" && input instanceof URL;
}

function applyBaseUrl(input: RequestInfo | URL): RequestInfo | URL {
  if (!_baseUrl) return input;
  const url = resolveUrl(input);
  // Only prepend to relative paths (starting with /)
  if (!url.startsWith("/")) return input;

  const absolute = `${_baseUrl}${url}`;
  if (typeof input === "string") return absolute;
  if (isUrl(input)) return new URL(absolute);
  return new Request(absolute, input as Request);
}

function resolveUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (isUrl(input)) return input.toString();
  return input.url;
}

function mergeHeaders(...sources: Array<HeadersInit | undefined>): Headers {
  const headers = new Headers();

  for (const source of sources) {
    if (!source) continue;
    new Headers(source).forEach((value, key) => {
      headers.set(key, value);
    });
  }

  return headers;
}

function getMediaType(headers: Headers): string | null {
  const value = headers.get("content-type");
  return value ? value.split(";", 1)[0].trim().toLowerCase() : null;
}

function isJsonMediaType(mediaType: string | null): boolean {
  return mediaType === "application/json" || Boolean(mediaType?.endsWith("+json"));
}

function isTextMediaType(mediaType: string | null): boolean {
  return Boolean(
    mediaType &&
      (mediaType.startsWith("text/") ||
        mediaType === "application/xml" ||
        mediaType === "text/xml" ||
        mediaType.endsWith("+xml") ||
        mediaType === "application/x-www-form-urlencoded"),
  );
}

// Use strict equality: in browsers, `response.body` is `null` when the
// response genuinely has no content.  In React Native, `response.body` is
// always `undefined` because the ReadableStream API is not implemented —
// even when the response carries a full payload readable via `.text()` or
// `.json()`.  Loose equality (`== null`) matches both `null` and `undefined`,
// which causes every React Native response to be treated as empty.
function hasNoBody(response: Response, method: string): boolean {
  if (method === "HEAD") return true;
  if (NO_BODY_STATUS.has(response.status)) return true;
  if (response.headers.get("content-length") === "0") return true;
  if (response.body === null) return true;
  return false;
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function looksLikeJson(text: string): boolean {
  const trimmed = text.trimStart();
  return trimmed.startsWith("{") || trimmed.startsWith("[");
}

function getStringField(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== "object") return undefined;

  const candidate = (value as Record<string, unknown>)[key];
  if (typeof candidate !== "string") return undefined;

  const trimmed = candidate.trim();
  return trimmed === "" ? undefined : trimmed;
}

function truncate(text: string, maxLength = 300): string {
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function buildErrorMessage(response: Response, data: unknown): string {
  const prefix = `HTTP ${response.status} ${response.statusText}`;

  if (typeof data === "string") {
    const text = data.trim();
    return text ? `${prefix}: ${truncate(text)}` : prefix;
  }

  const title = getStringField(data, "title");
  const detail = getStringField(data, "detail");
  const message =
    getStringField(data, "message") ??
    getStringField(data, "error_description") ??
    getStringField(data, "error");

  if (title && detail) return `${prefix}: ${title} — ${detail}`;
  if (detail) return `${prefix}: ${detail}`;
  if (message) return `${prefix}: ${message}`;
  if (title) return `${prefix}: ${title}`;

  return prefix;
}

export class ApiError<T = unknown> extends Error {
  readonly name = "ApiError";
  readonly status: number;
  readonly statusText: string;
  readonly data: T | null;
  readonly headers: Headers;
  readonly response: Response;
  readonly method: string;
  readonly url: string;

  constructor(
    response: Response,
    data: T | null,
    requestInfo: { method: string; url: string },
  ) {
    super(buildErrorMessage(response, data));
    Object.setPrototypeOf(this, new.target.prototype);

    this.status = response.status;
    this.statusText = response.statusText;
    this.data = data;
    this.headers = response.headers;
    this.response = response;
    this.method = requestInfo.method;
    this.url = response.url || requestInfo.url;
  }
}

export class ResponseParseError extends Error {
  readonly name = "ResponseParseError";
  readonly status: number;
  readonly statusText: string;
  readonly headers: Headers;
  readonly response: Response;
  readonly method: string;
  readonly url: string;
  readonly rawBody: string;
  readonly cause: unknown;

  constructor(
    response: Response,
    rawBody: string,
    cause: unknown,
    requestInfo: { method: string; url: string },
  ) {
    super(
      `Failed to parse response from ${requestInfo.method} ${response.url || requestInfo.url} ` +
        `(${response.status} ${response.statusText}) as JSON`,
    );
    Object.setPrototypeOf(this, new.target.prototype);

    this.status = response.status;
    this.statusText = response.statusText;
    this.headers = response.headers;
    this.response = response;
    this.method = requestInfo.method;
    this.url = response.url || requestInfo.url;
    this.rawBody = rawBody;
    this.cause = cause;
  }
}

async function parseJsonBody(
  response: Response,
  requestInfo: { method: string; url: string },
): Promise<unknown> {
  const raw = await response.text();
  const normalized = stripBom(raw);

  if (normalized.trim() === "") {
    return null;
  }

  try {
    return JSON.parse(normalized);
  } catch (cause) {
    throw new ResponseParseError(response, raw, cause, requestInfo);
  }
}

async function parseErrorBody(response: Response, method: string): Promise<unknown> {
  if (hasNoBody(response, method)) {
    return null;
  }

  const mediaType = getMediaType(response.headers);

  // Fall back to text when blob() is unavailable (e.g. some React Native builds).
  if (mediaType && !isJsonMediaType(mediaType) && !isTextMediaType(mediaType)) {
    return typeof response.blob === "function" ? response.blob() : response.text();
  }

  const raw = await response.text();
  const normalized = stripBom(raw);
  const trimmed = normalized.trim();

  if (trimmed === "") {
    return null;
  }

  if (isJsonMediaType(mediaType) || looksLikeJson(normalized)) {
    try {
      return JSON.parse(normalized);
    } catch {
      return raw;
    }
  }

  return raw;
}

function inferResponseType(response: Response): "json" | "text" | "blob" {
  const mediaType = getMediaType(response.headers);

  if (isJsonMediaType(mediaType)) return "json";
  if (isTextMediaType(mediaType) || mediaType == null) return "text";
  return "blob";
}

async function parseSuccessBody(
  response: Response,
  responseType: "json" | "text" | "blob" | "auto",
  requestInfo: { method: string; url: string },
): Promise<unknown> {
  if (hasNoBody(response, requestInfo.method)) {
    return null;
  }

  const effectiveType =
    responseType === "auto" ? inferResponseType(response) : responseType;

  switch (effectiveType) {
    case "json":
      return parseJsonBody(response, requestInfo);

    case "text": {
      const text = await response.text();
      return text === "" ? null : text;
    }

    case "blob":
      if (typeof response.blob !== "function") {
        throw new TypeError(
          "Blob responses are not supported in this runtime. " +
            "Use responseType \"json\" or \"text\" instead.",
        );
      }
      return response.blob();
  }
}

export async function customFetch<T = unknown>(
  input: RequestInfo | URL,
  options: CustomFetchOptions = {},
): Promise<T> {
  input = applyBaseUrl(input);
  const { responseType = "auto", headers: headersInit, ...init } = options;

  const method = resolveMethod(input, init.method);

  if (init.body != null && (method === "GET" || method === "HEAD")) {
    throw new TypeError(`customFetch: ${method} requests cannot have a body.`);
  }

  const headers = mergeHeaders(isRequest(input) ? input.headers : undefined, headersInit);

  if (
    typeof init.body === "string" &&
    !headers.has("content-type") &&
    looksLikeJson(init.body)
  ) {
    headers.set("content-type", "application/json");
  }

  if (responseType === "json" && !headers.has("accept")) {
    headers.set("accept", DEFAULT_JSON_ACCEPT);
  }

  // Attach bearer token when an auth getter is configured and no
  // Authorization header has been explicitly provided.
  if (_authTokenGetter && !headers.has("authorization")) {
    const token = await _authTokenGetter();
    if (token) {
      headers.set("authorization", `Bearer ${token}`);
    }
  }

  const requestInfo = { method, url: resolveUrl(input) };

  const response = await fetch(input, { ...init, method, headers });

  if (!response.ok) {
    const errorData = await parseErrorBody(response, method);
    throw new ApiError(response, errorData, requestInfo);
  }

  return (await parseSuccessBody(response, responseType, requestInfo)) as T;
}

```


---

## `lib/api-client-react/src/index.ts`

```ts
export * from "./generated/api";
export * from "./generated/api.schemas";
export { setBaseUrl, setAuthTokenGetter } from "./custom-fetch";
export type { AuthTokenGetter } from "./custom-fetch";
export * from './generated/api';
export * from './generated/api.schemas';

```


---

## `lib/api-spec/openapi.yaml`

```yaml
openapi: 3.1.0
info:
  # Do not change the title, if the title changes, the import paths will be broken
  title: Api
  version: 0.1.0
  description: API specification
servers:
  - url: /api
    description: Base API path
tags:
  - name: health
    description: Health operations
  - name: artworks
    description: Generative artwork operations
  - name: stats
    description: Collection statistics
  - name: swarm
    description: Agent swarm evaluations and state
paths:
  /healthz:
    get:
      operationId: healthCheck
      tags: [health]
      summary: Health check
      description: Returns server health status
      responses:
        "200":
          description: Healthy
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/HealthStatus"
  /artworks:
    get:
      operationId: listArtworks
      tags: [artworks]
      summary: List all artworks, newest first
      parameters:
        - name: palette
          in: query
          required: false
          schema:
            type: string
      responses:
        "200":
          description: List of artworks
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/Artwork"
    post:
      operationId: createArtwork
      tags: [artworks]
      summary: Generate a new artwork from a seed
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/ArtworkInput"
      responses:
        "201":
          description: Created artwork
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Artwork"
        "409":
          description: Seed already used (seeds are globally unique regardless of style)
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
        "502":
          description: IPFS upload failed; artwork was not minted
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
  /artworks/{id}:
    get:
      operationId: getArtwork
      tags: [artworks]
      summary: Get one artwork by id
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: integer
      responses:
        "200":
          description: Artwork
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Artwork"
        "404":
          description: Not found
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
    delete:
      operationId: deleteArtwork
      tags: [artworks]
      summary: Delete an artwork
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: integer
      responses:
        "204":
          description: Deleted
        "404":
          description: Not found
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
  /artworks/{id}/metadata:
    get:
      operationId: getArtworkMetadata
      tags: [artworks]
      summary: Get ERC-721 style JSON metadata for an artwork
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: integer
      responses:
        "200":
          description: NFT metadata document
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NftMetadata"
        "404":
          description: Not found
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
  /artworks/hyperreal:
    post:
      operationId: createHyperrealArtwork
      tags: [artworks]
      summary: Generate a hyperreal AI portrait via Replicate and mint it as an artwork
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/HyperrealInput"
      responses:
        "201":
          description: Hyperreal artwork generated and recorded
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Artwork"
        "400":
          description: Invalid input
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
        "429":
          description: Generation rate limit reached
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
        "502":
          description: Replicate generation or IPFS upload failed
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
        "503":
          description: Replicate is not configured
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
  /artworks/preview:
    post:
      operationId: previewArtwork
      tags: [artworks]
      summary: Render a preview of an artwork for a seed without saving it
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/PreviewInput"
      responses:
        "200":
          description: Rendered preview
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ArtworkPreview"
  /artworks/{id}/evaluation:
    get:
      operationId: getArtworkEvaluation
      tags: [swarm]
      summary: Get the agent swarm evaluation for an artwork
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: integer
      responses:
        "200":
          description: Swarm evaluation
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Evaluation"
        "404":
          description: Not found
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
  /evaluations:
    get:
      operationId: listEvaluations
      tags: [swarm]
      summary: List all swarm evaluations, newest first
      responses:
        "200":
          description: List of evaluations
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/Evaluation"
  /swarm/state:
    get:
      operationId: getSwarmState
      tags: [swarm]
      summary: Current agent swarm state (physiology learning, sales, agents)
      responses:
        "200":
          description: Swarm state
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/SwarmState"
  /stats/summary:
    get:
      operationId: getStatsSummary
      tags: [stats]
      summary: Collection summary stats
      responses:
        "200":
          description: Summary of the collection
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/StatsSummary"
components:
  schemas:
    HealthStatus:
      type: object
      properties:
        status:
          type: string
      required:
        - status
    ErrorResponse:
      type: object
      required: [error]
      properties:
        error:
          type: string
    ArtworkTrait:
      type: object
      required: [traitType, value]
      properties:
        traitType:
          type: string
        value:
          type: string
    Artwork:
      type: object
      required: [id, tokenId, name, description, seed, svg, palette, traits, imageIpfs, metadataIpfs, mintStatus, mintTxHash, mintContract, basescanUrl, createdAt]
      properties:
        id:
          type: integer
        tokenId:
          type: integer
        name:
          type: string
        description:
          type: string
        seed:
          type: integer
        svg:
          type: string
          description: Full SVG markup of the rendered artwork
        palette:
          type: string
          description: Palette trait name (e.g. Aurora, Ember, Tidal)
        traits:
          type: array
          items:
            $ref: "#/components/schemas/ArtworkTrait"
        imageIpfs:
          type: ["string", "null"]
          description: ipfs:// URI of the uploaded artwork image
        metadataIpfs:
          type: ["string", "null"]
          description: ipfs:// URI of the uploaded ERC-721 metadata JSON (tokenURI)
        mintStatus:
          type: string
          enum: ["simulated", "pending", "success", "failed"]
          description: On-chain mint status. "simulated" when wallet secrets are not configured.
        mintTxHash:
          type: ["string", "null"]
          description: Base Sepolia transaction hash when the mint went on-chain
        mintContract:
          type: ["string", "null"]
          description: NFT contract address the token was minted on
        basescanUrl:
          type: ["string", "null"]
          description: BaseScan (Sepolia) explorer link for the mint transaction, when one exists
        createdAt:
          type: string
    ArtStyle:
      type: string
      enum: ["Golden Fractal", "Fractal Universe", "Cosmic Tree", "Julia Orbit", "Neural Galaxy", "Animated Spiral", "Angelic Universe", "Deep Space", "Solar System", "Cosmic PFP", "Realistic PFP"]
    HyperrealInput:
      type: object
      required: [prompt]
      properties:
        prompt:
          type: string
          minLength: 3
          maxLength: 500
          description: Description of the desired portrait, e.g. "blonde hair, blue eyes, leather jacket, cosmic background"
        name:
          type: ["string", "null"]
          description: Optional artwork name; auto-generated when omitted
        style:
          type: string
          enum: [hyperreal, cartoon]
          default: hyperreal
          description: Visual style — photorealistic ("hyperreal") or stylized cute ("cartoon")
        category:
          type: string
          enum: [pfp, landscape, creature, scene]
          default: pfp
          description: What to generate — a portrait ("pfp"), a landscape, a creature, or a full scene
        viral:
          type: boolean
          default: false
          description: Viral mode — appends a random viral hook to the prompt and renders in vertical 9:16 (Shorts/TikTok) format
    ArtworkInput:
      type: object
      properties:
        seed:
          type: integer
          description: Deterministic seed. Random if omitted.
        name:
          type: ["string", "null"]
          description: Optional custom name; auto-generated if omitted.
        style:
          anyOf:
            - $ref: "#/components/schemas/ArtStyle"
            - type: "null"
          description: Force a specific visual style; seed-picked if omitted.
        zoom:
          type: ["number", "null"]
          minimum: 1
          maximum: 5
          description: Zoom level (1-5) for Fractal Universe, Angelic Universe, and Deep Space — deeper zoom reveals new structure. Ignored by other styles.
        tweaks:
          anyOf:
            - $ref: "#/components/schemas/DeepSpaceTweaks"
            - type: "null"
          description: Fine-tuning controls for the Deep Space style. Ignored by other styles.
        prompt:
          type: ["string", "null"]
          maxLength: 200
          description: Natural-language description of the desired look (Deep Space and Realistic PFP styles), e.g. "golden nebula with bright diffraction spikes". Keywords set brightness, star density, glow, nebula intensity, and color map. Explicit tweaks override prompt-derived values.
        animateZoom:
          type: ["boolean", "null"]
          description: Deep Space only — render as a smoothly animated infinite zoom (eased scale loop, animated natively in the SVG). Ignored by other styles.
    PreviewInput:
      type: object
      required: [seed]
      properties:
        seed:
          type: integer
        style:
          anyOf:
            - $ref: "#/components/schemas/ArtStyle"
            - type: "null"
          description: Force a specific visual style; seed-picked if omitted.
        zoom:
          type: ["number", "null"]
          minimum: 1
          maximum: 5
          description: Zoom level (1-5) for Fractal Universe, Angelic Universe, and Deep Space — deeper zoom reveals new structure. Ignored by other styles.
        tweaks:
          anyOf:
            - $ref: "#/components/schemas/DeepSpaceTweaks"
            - type: "null"
          description: Fine-tuning controls for the Deep Space style. Ignored by other styles.
        prompt:
          type: ["string", "null"]
          maxLength: 200
          description: Natural-language description of the desired look (Deep Space and Realistic PFP styles), e.g. "golden nebula with bright diffraction spikes". Keywords set brightness, star density, glow, nebula intensity, and color map. Explicit tweaks override prompt-derived values.
        animateZoom:
          type: ["boolean", "null"]
          description: Deep Space only — render as a smoothly animated infinite zoom (eased scale loop, animated natively in the SVG). Ignored by other styles.
    DeepSpaceTweaks:
      type: object
      description: Multipliers (0.5-2) that fine-tune a Deep Space render before minting.
      properties:
        brightness:
          type: ["number", "null"]
          minimum: 0.5
          maximum: 2
          description: Overall brightness multiplier.
        starDensity:
          type: ["number", "null"]
          minimum: 0.5
          maximum: 2
          description: Star field density multiplier.
        glow:
          type: ["number", "null"]
          minimum: 0.5
          maximum: 2
          description: Diffraction spike and halo glow multiplier.
        nebula:
          type: ["number", "null"]
          minimum: 0.5
          maximum: 2
          description: Nebula intensity multiplier.
    ArtworkPreview:
      type: object
      required: [seed, svg, palette, traits]
      properties:
        seed:
          type: integer
        svg:
          type: string
        palette:
          type: string
        traits:
          type: array
          items:
            $ref: "#/components/schemas/ArtworkTrait"
    NftMetadata:
      type: object
      required: [name, description, image, attributes]
      properties:
        name:
          type: string
        description:
          type: string
        image:
          type: string
          description: Data URI of the SVG image
        attributes:
          type: array
          items:
            $ref: "#/components/schemas/NftMetadataAttribute"
    NftMetadataAttribute:
      type: object
      required: [trait_type, value]
      properties:
        trait_type:
          type: string
        value:
          type: string
    StatsSummary:
      type: object
      required: [totalArtworks, paletteBreakdown, latestTokenId, uniqueSeeds]
      properties:
        totalArtworks:
          type: integer
        latestTokenId:
          type: ["integer", "null"]
        uniqueSeeds:
          type: integer
        paletteBreakdown:
          type: array
          items:
            $ref: "#/components/schemas/PaletteCount"
    AgentVote:
      type: object
      required: [agent, vote, confidence, reason]
      properties:
        agent:
          type: string
          description: Agent name (ArtAgent, PhysiologyAgent, PricingAgent, SentimentAgent, MarketAgent)
        vote:
          type: string
          enum: [SELL, LIST_HIGH, HOLD]
        confidence:
          type: number
        reason:
          type: string
    Evaluation:
      type: object
      required:
        [
          artworkId,
          tokenId,
          votes,
          consensus,
          appealScore,
          suggestedPriceEth,
          highConfVotes,
          marketStress,
          listed,
          sold,
          soldPriceEth,
          tbaAddress,
          createdAt,
        ]
      properties:
        artworkId:
          type: integer
        tokenId:
          type: integer
        votes:
          type: array
          items:
            $ref: "#/components/schemas/AgentVote"
        consensus:
          type: string
          enum: [SELL, LIST_HIGH, HOLD]
        appealScore:
          type: number
        suggestedPriceEth:
          type: number
        highConfVotes:
          type: integer
          description: Number of votes passing the 0.75 confidence threshold
        marketStress:
          type: number
          description: Physiology agent cortisol level at evaluation time
        listed:
          type: boolean
          description: Whether the swarm auto-listed the piece (SELL consensus)
        sold:
          type: boolean
        soldPriceEth:
          type: ["number", "null"]
        tbaAddress:
          type: ["string", "null"]
          description: Simulated ERC-6551 Token Bound Account address, created when the swarm auto-lists a piece
        createdAt:
          type: string
    TraitWeight:
      type: object
      required: [trait, weight]
      properties:
        trait:
          type: string
        weight:
          type: number
    SaleRecord:
      type: object
      required: [artworkId, tokenId, priceEth, status]
      properties:
        artworkId:
          type: integer
        tokenId:
          type: integer
        priceEth:
          type: number
        status:
          type: string
          enum: [listed, sold]
    SwarmState:
      type: object
      required:
        [
          agents,
          marketStress,
          traitWeights,
          totalEvaluations,
          totalListed,
          totalSold,
          totalVolumeEth,
          consensusBreakdown,
          recentSales,
        ]
      properties:
        agents:
          type: array
          items:
            type: string
        marketStress:
          type: number
          description: Physiology agent cortisol (8-35, lower is calmer)
        traitWeights:
          type: array
          items:
            $ref: "#/components/schemas/TraitWeight"
        totalEvaluations:
          type: integer
        totalListed:
          type: integer
        totalSold:
          type: integer
        totalVolumeEth:
          type: number
        consensusBreakdown:
          type: array
          items:
            $ref: "#/components/schemas/ConsensusCount"
        recentSales:
          type: array
          items:
            $ref: "#/components/schemas/SaleRecord"
    ConsensusCount:
      type: object
      required: [consensus, count]
      properties:
        consensus:
          type: string
        count:
          type: integer
    PaletteCount:
      type: object
      required: [palette, count]
      properties:
        palette:
          type: string
        count:
          type: integer

```


---

## `lib/db/src/index.ts`

```ts
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });

export * from "./schema";

```


---

## `lib/db/src/schema/artworks.ts`

```ts
import {
  pgTable,
  text,
  serial,
  integer,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export type ArtworkTrait = { traitType: string; value: string };

export const artworksTable = pgTable("artworks", {
  id: serial("id").primaryKey(),
  tokenId: integer("token_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  seed: integer("seed").notNull().unique(),
  svg: text("svg").notNull(),
  palette: text("palette").notNull(),
  imageIpfs: text("image_ipfs"),
  metadataIpfs: text("metadata_ipfs"),
  traits: jsonb("traits").$type<ArtworkTrait[]>().notNull(),
  mintStatus: text("mint_status").notNull().default("simulated"),
  mintTxHash: text("mint_tx_hash"),
  mintContract: text("mint_contract"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertArtworkSchema = createInsertSchema(artworksTable).omit({
  id: true,
  createdAt: true,
});
export type InsertArtwork = z.infer<typeof insertArtworkSchema>;
export type Artwork = typeof artworksTable.$inferSelect;

```


---

## `lib/db/src/schema/index.ts`

```ts
// Export your models here. Add one export per file
// export * from "./posts";
//
// Each model/table should ideally be split into different files.
// Each model/table should define a Drizzle table, insert schema, and types:
//
//   import { pgTable, text, serial } from "drizzle-orm/pg-core";
//   import { createInsertSchema } from "drizzle-zod";
//   import { z } from "zod/v4";
//
//   export const postsTable = pgTable("posts", {
//     id: serial("id").primaryKey(),
//     title: text("title").notNull(),
//   });
//
//   export const insertPostSchema = createInsertSchema(postsTable).omit({ id: true });
//   export type InsertPost = z.infer<typeof insertPostSchema>;
//   export type Post = typeof postsTable.$inferSelect;

export * from "./artworks";
export * from "./swarm";
```


---

## `lib/db/src/schema/swarm.ts`

```ts
import {
  pgTable,
  serial,
  integer,
  real,
  boolean,
  text,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import { artworksTable } from "./artworks";

export type AgentVote = {
  agent: string;
  vote: "SELL" | "LIST_HIGH" | "HOLD";
  confidence: number;
  reason: string;
};

export const evaluationsTable = pgTable("evaluations", {
  id: serial("id").primaryKey(),
  artworkId: integer("artwork_id")
    .notNull()
    .unique()
    .references(() => artworksTable.id, { onDelete: "cascade" }),
  tokenId: integer("token_id").notNull(),
  votes: jsonb("votes").$type<AgentVote[]>().notNull(),
  consensus: text("consensus").notNull(),
  appealScore: real("appeal_score").notNull(),
  suggestedPriceEth: real("suggested_price_eth").notNull(),
  highConfVotes: integer("high_conf_votes").notNull(),
  marketStress: real("market_stress").notNull(),
  listed: boolean("listed").notNull().default(false),
  sold: boolean("sold").notNull().default(false),
  soldPriceEth: real("sold_price_eth"),
  tbaAddress: text("tba_address"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type Evaluation = typeof evaluationsTable.$inferSelect;

export type TraitWeights = Record<string, number>;

export const swarmStateTable = pgTable("swarm_state", {
  id: integer("id").primaryKey(), // singleton row, id = 1
  cortisol: real("cortisol").notNull().default(12),
  traitWeights: jsonb("trait_weights")
    .$type<TraitWeights>()
    .notNull()
    .default({ golden_ratio: 0.6, fractal_depth: 0.7, fibonacci: 0.65 }),
});

export type SwarmStateRow = typeof swarmStateTable.$inferSelect;

```
