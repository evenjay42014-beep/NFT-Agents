---
name: Whop integration quirks
description: Non-obvious behaviors of the Whop connector and checkout flow in this project
---

- The Replit connection API's `connector_names=whop` filter returns 0 items for this connection; fetch all connections unfiltered and pick `connector_name === "whop"` (whopClient.ts does this).
- Whop rejects non-https `redirect_url`s — only pass the referer when it starts with `https://`.
- Purchase verification must bind the checkout session to the artwork via server-written session metadata AND enforce a unique index on `sale_payment_id`; a bare "any paid payment on this session" check is replayable across artworks.
- **Why:** review flagged that trusting a client-supplied checkoutConfigId alone lets one paid session mark multiple artworks sold.
- **How to apply:** any new paid flow should retrieve the checkout config server-side, compare metadata to the target entity, and consume payment ids uniquely.
