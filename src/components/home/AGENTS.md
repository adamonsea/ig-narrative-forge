# Homepage scenes

- Homepage scenes follow docs/motion.md, and `BlendScene` is the reference scene; one motion system keeps every scene consistent.
- Homepage scenes come from `HomeScenes.tsx` (each manages its own playback, not via `HomeSceneLoop`); `BlendScene` is kept as the motion reference but no page renders it.
