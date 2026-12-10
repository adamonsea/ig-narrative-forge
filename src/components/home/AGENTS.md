# Homepage scenes

- Homepage scenes follow docs/motion.md, and `BlendScene` is the reference scene; one motion system keeps every scene consistent.
- `BlendScene` renders directly in its homepage section and manages its own playback (not via `HomeSceneLoop`), so marketing additions never alter the explainer's duration.
