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
  soldAt: timestamp("sold_at"),
  salePaymentId: text("sale_payment_id").unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertArtworkSchema = createInsertSchema(artworksTable).omit({
  id: true,
  createdAt: true,
});
export type InsertArtwork = z.infer<typeof insertArtworkSchema>;
export type Artwork = typeof artworksTable.$inferSelect;
