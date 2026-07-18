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
