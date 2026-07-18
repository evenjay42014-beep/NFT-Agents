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
