---
name: SVG id namespacing
description: Why generated artwork SVG ids must be namespaced per artwork
---
The gallery, detail, and preview pages render artwork SVGs inline (`dangerouslySetInnerHTML`), so multiple SVGs share one DOM document.

**Why:** Duplicate gradient/filter ids (e.g. `glow`, `bg`) resolve against the first match in the document, contaminating other artworks' colors.

**How to apply:** `generateArt` post-processes the final SVG string, suffixing every `id="..."` and `url(#...)` with a seed/style/zoom-derived namespace. Any new renderer's defs are covered automatically — do not remove this pass. Legacy DB rows were patched once with an `-lg<id>` suffix.
