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
