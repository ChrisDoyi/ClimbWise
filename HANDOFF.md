# Handoff log (Claude <-> Codex)
Newest at the top. Each entry: who, date, what changed, how to run, what's next.

## Claude, 2026-12-17
- Switched route color matching to Lab a*b* (fixes lit/shadowed holds on plain walls).
- Dropped huge/ragged blobs (paint). Not enough for painted multicolor walls; that's Codex task 1.
- Replaced grade formula with a linear model fit on 13.5k MoonBoard problems (see TESTING.md).
- Next for Claude: board mode (Kilter/MoonBoard fixed layouts), wall-angle calibration,
  better move sequencing (alternate hands, feet), physics-based pull direction using wall angle.
