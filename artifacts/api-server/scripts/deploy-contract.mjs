/**
 * Compile contracts/NFTAgents.sol with solc and deploy it to Base Sepolia
 * using the PRIVATE_KEY secret. Prints the deployed contract address.
 *
 * Usage: node scripts/deploy-contract.mjs
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import solc from "solc";
import { createPublicClient, createWalletClient, http, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const __dirname = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(__dirname, "../contracts/NFTAgents.sol"), "utf8");

const input = {
  language: "Solidity",
  sources: { "NFTAgents.sol": { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (output.errors || []).filter((e) => e.severity === "error");
if (errors.length) {
  for (const e of errors) console.error(e.formattedMessage);
  process.exit(1);
}
const contract = output.contracts["NFTAgents.sol"].NFTAgents;
const abi = contract.abi;
const bytecode = "0x" + contract.evm.bytecode.object;
console.log(`Compiled NFTAgents.sol (${(bytecode.length - 2) / 2} bytes of bytecode)`);

const raw = (process.env.PRIVATE_KEY || "").trim();
if (!raw) {
  console.error("PRIVATE_KEY is not set");
  process.exit(1);
}
const account = privateKeyToAccount(raw.startsWith("0x") ? raw : `0x${raw}`);
const transport = http(process.env.RPC_URL || "https://sepolia.base.org");
const publicClient = createPublicClient({ chain: baseSepolia, transport });
const walletClient = createWalletClient({ account, chain: baseSepolia, transport });

const balance = await publicClient.getBalance({ address: account.address });
console.log(`Deployer ${account.address} — balance ${formatEther(balance)} ETH`);
if (balance === 0n) {
  console.error("Wallet has no Base Sepolia ETH. Fund it via a faucet first.");
  process.exit(1);
}

console.log("Deploying to Base Sepolia...");
const hash = await walletClient.deployContract({ abi, bytecode });
console.log(`Deploy tx: ${hash}`);
const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
if (receipt.status !== "success" || !receipt.contractAddress) {
  console.error("Deployment failed:", receipt.status);
  process.exit(1);
}
console.log(`CONTRACT_ADDRESS=${receipt.contractAddress}`);
console.log(`Explorer: https://sepolia.basescan.org/address/${receipt.contractAddress}`);
