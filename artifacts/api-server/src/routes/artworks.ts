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

const router: IRouter = Router();

function toApi<T extends { createdAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString() };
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

  const [{ maxToken }] = await db
    .select({ maxToken: sql<number | null>`max(${artworksTable.tokenId})` })
    .from(artworksTable);
  const tokenId = (maxToken ?? 0) + 1;

  const art = generateArt(seed, parsed.data.style ?? undefined, parsed.data.zoom ?? 1, parsed.data.tweaks ?? undefined, parsed.data.prompt ?? null, parsed.data.animateZoom ?? false);
  const name = parsed.data.name?.trim() || artworkName(tokenId, art.style);

  // Real IPFS uploads (image + ERC-721 metadata) — done before the DB
  // transaction so a network failure never leaves a half-minted record.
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
    res.status(502).json({
      error: `IPFS upload failed — artwork was not minted. ${err instanceof Error ? err.message : String(err)}`,
    });
    return;
  }

  // Mint + swarm evaluation succeed or fail as one unit
  const row = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(artworksTable)
      .values({
        tokenId,
        name,
        description: art.description,
        seed,
        svg: art.svg,
        palette: art.palette,
        traits: art.traits,
        imageIpfs,
        metadataIpfs,
      })
      .returning();

    await evaluateArtwork(tx, inserted!.id, tokenId);
    return inserted!;
  });

  res.status(201).json(CreateArtworkResponse.parse(toApi(row)));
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
