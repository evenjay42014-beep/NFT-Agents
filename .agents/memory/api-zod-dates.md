---
name: Drizzle Date vs generated Zod response schemas
description: Serialize timestamps to ISO strings before parsing responses with @workspace/api-zod schemas
---

Generated `@workspace/api-zod` response schemas type date fields as plain strings, but Drizzle returns JS `Date` objects for `timestamp` columns — `Response.parse(row)` then throws "Expected string, received date" at runtime (typecheck passes).

**Why:** Hit this on the first artworks build; all POSTs 500'd after inserting fine.

**How to apply:** In api-server routes, map rows with a `toApi` helper (`createdAt: row.createdAt.toISOString()`) before any generated Zod `.parse` of a response.
