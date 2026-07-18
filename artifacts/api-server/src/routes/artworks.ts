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
  GetStatsSummaryResponse,
} from "@workspace/api-zod";
import {
  generateArt,
  artworkName,
  svgToDataUri,
} from "../lib/artGenerator";
import { evaluateArtwork } from "../lib/swarmEngine";
import { uploadToIpfs, buildErc721Metadata } from "../lib/ipfs";
import { mintOnBase, mintingConfigured } from "../lib/baseMinter";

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
          traits: art.traits,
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
      traits: art.traits.map((t) => ({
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
