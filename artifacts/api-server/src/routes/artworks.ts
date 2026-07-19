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
  CreateArtworkCheckoutParams,
  CreateArtworkCheckoutResponse,
  ConfirmArtworkPurchaseParams,
  ConfirmArtworkPurchaseBody,
  ConfirmArtworkPurchaseResponse,
} from "@workspace/api-zod";
import { getWhopClient, whopConfigured } from "../lib/whopClient";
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

function toApi<T extends { createdAt: Date; soldAt?: Date | null; mintTxHash?: string | null }>(row: T) {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    soldAt: row.soldAt ? row.soldAt.toISOString() : null,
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

// v3.7 — Buy with Whop: create a hosted-checkout session for one artwork.
router.post("/artworks/:id/checkout", async (req, res): Promise<void> => {
  const params = CreateArtworkCheckoutParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!whopConfigured()) {
    res.status(503).json({ error: "Payments are not configured (missing Whop plan)" });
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
  if (row.soldAt) {
    res.status(409).json({ error: "This artwork has already been sold" });
    return;
  }

  try {
    const client = await getWhopClient();
    const config = await client.checkoutConfigurations.create({
      plan_id: process.env.WHOP_PLAN_ID!,
      mode: "payment",
      metadata: { artworkId: row.id, tokenId: row.tokenId, name: row.name },
      // Send the buyer back to the artwork page they started from after paying.
      // Whop requires https URLs, so skip plain-http referers (e.g. local curl).
      redirect_url: req.get("referer")?.startsWith("https://") ? req.get("referer") : null,
    });
    res.json(
      CreateArtworkCheckoutResponse.parse({
        checkoutUrl: config.purchase_url.startsWith("http")
          ? config.purchase_url
          : `https://whop.com${config.purchase_url}`,
        checkoutConfigId: config.id,
      }),
    );
  } catch (err) {
    res.status(502).json({
      error: `Could not create checkout: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

// Verify with Whop (source of truth) that the checkout session was paid, then
// mark the artwork sold. Never trusts client-side redirect state alone.
router.post("/artworks/:id/confirm-purchase", async (req, res): Promise<void> => {
  const params = ConfirmArtworkPurchaseParams.safeParse(req.params);
  const body = ConfirmArtworkPurchaseBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: (params.success ? body : params).error?.message ?? "Invalid request" });
    return;
  }
  if (!whopConfigured()) {
    res.status(503).json({ error: "Payments are not configured (missing Whop plan)" });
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
  if (row.soldAt) {
    res.json(ConfirmArtworkPurchaseResponse.parse({ status: "sold" }));
    return;
  }

  try {
    const client = await getWhopClient();

    // Bind the checkout session to this exact artwork: the session's metadata
    // was written server-side at creation time and cannot be forged by clients.
    const config = await client.checkoutConfigurations.retrieve(body.data.checkoutConfigId);
    const meta = (config.metadata ?? {}) as { artworkId?: unknown };
    if (Number(meta.artworkId) !== row.id) {
      res.status(400).json({ error: "Checkout session does not belong to this artwork" });
      return;
    }

    const payments = await client.payments.list({
      company_id: process.env.WHOP_COMPANY_ID,
      checkout_configuration_ids: [body.data.checkoutConfigId],
      first: 10,
    });
    const paid = payments.data?.find(
      (p) => p.status === "paid" || p.substatus === "succeeded",
    );
    if (!paid) {
      res.json(ConfirmArtworkPurchaseResponse.parse({ status: "pending" }));
      return;
    }
    // sale_payment_id has a DB unique index, so a payment consumed by another
    // artwork can never be replayed here — the update fails with 23505.
    try {
      await db
        .update(artworksTable)
        .set({ soldAt: new Date(), salePaymentId: paid.id })
        .where(eq(artworksTable.id, row.id));
    } catch (updateErr) {
      if ((updateErr as { code?: string }).code === "23505") {
        res.status(409).json({ error: "This payment has already been used for another artwork" });
        return;
      }
      throw updateErr;
    }
    res.json(ConfirmArtworkPurchaseResponse.parse({ status: "sold" }));
  } catch (err) {
    res.status(502).json({
      error: `Could not verify payment: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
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
