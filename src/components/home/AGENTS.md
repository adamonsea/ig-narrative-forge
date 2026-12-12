# Homepage scenes

- Homepage scenes follow docs/motion.md, and `BlendScene` is the reference scene; one motion system keeps every scene consistent.
- Homepage scenes come from `HomeScenes.tsx` (each manages its own playback, not via `HomeSceneLoop`); `BlendScene` is kept as the motion reference but no page renders it.
- Events and timed-pinning marketing scenes share the `HomeScenes.tsx` playback engine; Features renders `PinningScene` directly so replay, visibility and reduced-motion behaviour cannot drift. Their fixed example content never reads or writes live feed data.
- Homepage composition stays in `CommercialUses`, `ReaderExperience` and scoped `HomepageLayout.css`; manual Embla navigation leaves scene playback untouched and page-only sizing cannot affect Features or landing pages.
- Commercial use cases use a manual mobile Embla rail and a desktop three-card grid; Lucide icons and shared motion tokens keep interaction consistent without autoplay or another icon library.
