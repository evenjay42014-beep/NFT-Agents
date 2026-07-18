/**
 * Real Base Sepolia minting (v3.5) — port of the source script's NFTMinter.
 *
 * When PRIVATE_KEY and CONTRACT_ADDRESS secrets are configured, sends a real
 * `mint(address to, uint256 tokenId)` transaction on Base Sepolia and waits
 * for the receipt. Without them, minting stays explicitly "simulated" —
 * exactly like the source script's fallback.
 */
import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { logger } from "./logger";

const RPC_URL = process.env["RPC_URL"] || "https://sepolia.base.org";

const MINT_ABI = [
  {
    inputs: [
      { internalType: "address", name: "to", type: "address" },
      { internalType: "uint256", name: "tokenId", type: "uint256" },
    ],
    name: "mint",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;

export type MintResult = {
  status: "simulated" | "success" | "failed";
  txHash: string | null;
  contract: string | null;
  error?: string;
};

export function mintingConfigured(): boolean {
  return Boolean(process.env["PRIVATE_KEY"] && process.env["CONTRACT_ADDRESS"]);
}

export async function mintOnBase(tokenId: number): Promise<MintResult> {
  const privateKey = process.env["PRIVATE_KEY"];
  const contractAddress = process.env["CONTRACT_ADDRESS"];

  if (!privateKey || !contractAddress) {
    return { status: "simulated", txHash: null, contract: null };
  }
  if (!isAddress(contractAddress)) {
    return {
      status: "failed",
      txHash: null,
      contract: contractAddress,
      error: "CONTRACT_ADDRESS is not a valid address",
    };
  }

  try {
    const key = (privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`) as Hex;
    const account = privateKeyToAccount(key);
    const transport = http(RPC_URL);
    const publicClient = createPublicClient({ chain: baseSepolia, transport });
    const walletClient = createWalletClient({ account, chain: baseSepolia, transport });

    logger.info(`Minting #${tokenId} on Base Sepolia from ${account.address}...`);
    let txHash: Hex | null = null;
    try {
      txHash = await walletClient.writeContract({
        address: contractAddress,
        abi: MINT_ABI,
        functionName: "mint",
        args: [account.address, BigInt(tokenId)],
        gas: 250_000n,
      });
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
        timeout: 120_000,
      });
      if (receipt.status !== "success") {
        return {
          status: "failed",
          txHash,
          contract: contractAddress,
          error: "Transaction reverted on-chain",
        };
      }
      logger.info(`Minted #${tokenId} — tx ${txHash}`);
      return { status: "success", txHash, contract: contractAddress };
    } catch (err) {
      // Preserve the tx hash when the failure happened after broadcast
      // (e.g. receipt timeout) so the mint can be reconciled on-chain later.
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Mint failed for #${tokenId}: ${message}`);
      return { status: "failed", txHash, contract: contractAddress, error: message };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error(`Mint setup failed for #${tokenId}: ${message}`);
    return { status: "failed", txHash: null, contract: contractAddress, error: message };
  }
}
