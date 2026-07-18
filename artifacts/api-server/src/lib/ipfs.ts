/**
 * Real IPFS uploads via Pinata (v3 files API), ported from
 * GenerativeArtAgent.upload_to_ipfs in the original script.
 *
 * Fails loudly when PINATA_JWT is missing or the upload errors —
 * no silent fallbacks.
 */

const PINATA_UPLOAD_URL = "https://uploads.pinata.cloud/v3/files";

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
  // Public network so the CID is retrievable via public IPFS gateways
  form.append("network", "public");

  const res = await fetch(PINATA_UPLOAD_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: form,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Pinata upload failed (${res.status}): ${body.slice(0, 300)}`);
  }

  const json = (await res.json()) as { data?: { cid?: string }; cid?: string };
  const cid = json.data?.cid ?? json.cid;
  if (!cid) {
    throw new Error("Pinata upload succeeded but no CID returned");
  }
  return `ipfs://${cid}`;
}

/** ERC-721 metadata JSON matching create_metadata in the original script */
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
  };
}
