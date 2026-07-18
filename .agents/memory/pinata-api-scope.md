---
name: Pinata API key scope
description: Which Pinata upload endpoint works with the user's key
---
The user's PINATA_JWT passes `data/testAuthentication` but returns 401 on the v3 files API (`uploads.pinata.cloud/v3/files`). It is scoped to legacy pinning.

**Why:** Pinata keys created with limited scopes only authorize legacy pinning endpoints; the v3 files API needs broader scope.

**How to apply:** Use `https://api.pinata.cloud/pinning/pinFileToIPFS` (response field `IpfsHash`) for uploads unless the user issues a broader key. Verify with a tiny test upload after any key change.
