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
