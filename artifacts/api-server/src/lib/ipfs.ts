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
