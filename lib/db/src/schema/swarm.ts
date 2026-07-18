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
