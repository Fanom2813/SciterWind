# Benchmarks (macOS, SciterAgent)

All timings are the best of N with `flushPaint()` (style + layout + paint). Compare variants interleaved; wall-clock
numbers swing 2-3x on a busy machine.

- `./run.sh [page.htm]` load, memory, resize, theme toggle, class toggle, scroll, idle CPU
- `PROBE=$PWD/heavy.js bun ab.mjs 2 before=/path/old/index.htm after=/path/new/index.htm` one heavy SciterCN page
  (default dashboard-01; edit PAGES for another)
- `bun selectors.mjs` marginal restyle cost of selector shapes

Real memory: measure `scapp` with `vmmap --summary <pid>` (physical footprint), not the harness's resident size.
