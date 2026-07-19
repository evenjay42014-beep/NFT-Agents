---
name: On-chain mint flow ordering
description: Required ordering/atomicity for the Base Sepolia mint path in api-server
---
Rule: the create-artwork flow must keep this order — atomic tokenId reservation (max+1 subquery inside the INSERT, retry on 23505), then IPFS, then on-chain mint, then commit mint outcome (status/txHash/contract) BEFORE running swarm evaluation in its own transaction.

**Why:** an architect review found that minting before reserving the tokenId allows duplicate on-chain mints under concurrency, and bundling mint finalization with evaluation can roll back a recorded on-chain tx. baseMinter must preserve txHash on post-broadcast failures (receipt timeouts) for reconciliation.

Contract: a minimal ERC-721 lives in api-server's contracts/ dir with a solc+viem deploy script in scripts/. If it's ever redeployed, update the shared CONTRACT_ADDRESS env and restart the API server. ERC-721 spec requires reverts on approve(current owner) and setApprovalForAll(self) — strict marketplaces check this; the first deploy failed review for omitting them.

**How to apply:** any refactor of POST /artworks or baseMinter.ts must keep reservation-first ordering and never make mint fields depend on evaluation success. Minting is real only when PRIVATE_KEY + CONTRACT_ADDRESS secrets exist; otherwise status stays "simulated".
