# Curatr motion

Single source for how everything in Curatr moves. Tokens in src/lib/motion.ts, haptics in src/lib/haptics.ts. Reference scene: src/components/home/BlendScene.tsx (copy its patterns for every new scene).

Use only motion.ts tokens; never hard-code durations, easings or springs. Bespoke scenes and key animations come from Adam/Claude; don't invent new ones.
- Quiet (workspace, feed chrome): fade + max 12px rise, snap spring, 120–400ms, no overshoot. Workspace signature "flow": live-pulse (anything live; the only loop allowed anywhere), flow-draw, settle-in.
- Expressive (shop-window scenes, key moments): real springs (glide, dock, pop), draw-ons, arrivals whose direction means something (the past rises from below, the present arrives from the right). No rotation. At most one small bump per scene; no knock-on nudges.
- Pacing for human eyes: 0.15s breath first; one thing moves at a time; arrivals gather pace; 0.5s still hold before the ending; lines draw while a card settles; composition complete within 5s (story scenes, which tell one small story in beats, may take up to 6s).
- Scene ending: no frame. After a 0.5s hold, one soft reflection sweeps across each of the scene's own surfaces in turn, then rest. Never loops.
- Play Mode is the one scene that may tilt (a fanned deck and a swipe), because the swipe is the feature.
- Scenes play when 40% in view, replay on re-entry or tap, pause off-screen. No text hints or pause buttons.
- Scene look: glass, as on the Features page: soft gradient surfaces with slight translucency, a 1px light edge and a deep soft shadow, in the hero's purples (--scene-* tokens, hue ~250), one mint accent, one mint accent, placeholder text as 3 lines in one tone (last line shorter, length varies), Lucide icons filled solid in a left column, odd numbers of things.
- Colours: the hero's purples for scene surfaces, brand mint #57FFB9 as the one accent, a soft brand-purple glow behind each scene (.hs-glow). No blue-grey.
- Scenes sit directly on the page: no box, border or background behind them. The focus stroke is the only frame.
- Haptics via haptics.ts (tick, confirm, success) on direct touch only, never on autoplay or scroll.
- Reduced motion: fades only. Animate transform, opacity and SVG stroke only.

## Events and timed pinning

- Events follows the archive on the homepage. Three sources deliver listings, each date remains visible, the day advances, a finished event leaves and today's listing rises. Source credits stay on the surviving cards.
- Pinning has its own Features chapter. A person chooses the pin and a real duration (1h, 3h, 24h, 2d, 7d), the story rises, then an explicit “24 hours later” jump shows it returning to its normal place. Never imply multiple pinned stories or events.
- Both use the homepage scene engine, measured card positions, the shared beat/reveal/UI tokens and glide/dock springs. Each beat has a visible cause; the payoff holds before the reflection. Reduced motion shows the completed composition and final labels. Listings, dates and story titles are illustrative, not live content.
