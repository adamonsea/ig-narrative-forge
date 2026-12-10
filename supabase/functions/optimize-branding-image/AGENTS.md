# Branding optimisation
- `processing.ts` owns format sniffing and contain-only resize rules; preserve SVG vectors, transparency and originals to keep owner artwork intact.
- Store immutable originals and resized files; primary URLs must not be larger solely for compression, and app consumers must not add per-visit timestamps so caches can be reused.
- Existing-image processing is system/admin only, restricted to the feed's storage path; normal uploads require topic-manager access.
