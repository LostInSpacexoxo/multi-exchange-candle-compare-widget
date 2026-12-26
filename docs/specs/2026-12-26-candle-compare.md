# Candle comparison v0.1.0

## Goal
Compare aligned public OHLCV for one market on ten venues in an embeddable widget, a Node ESM library and a CLI.

## Decisions
- Use the ten named SDKs with their default attribution. Keep them on the server. Serve plain bundled JS with a Shadow DOM element, demo and iframe. Allow an explicit static JSON source.
- Use UTC closed candles and a fixed grid. Preserve gaps, show coverage, and document price units, return baselines, spread, basis, range and correlation definitions. Identify proxy markets and individual venue failures.
- Accept only public comparison options. Never accept credentials or expose trading. Isolate attribution checks in offline tests.
- Use TypeScript with strict checks and npm packaging for Node 20+.

## Acceptance criteria
All ten adapters read public candles. The chart supports three modes, keyboard and pointer inspection, venue toggles and light/dark themes. Tables and snapshots expose comparable metrics and freshness. CLI supports snapshot, serve, exchanges and offline help. Installed package includes browser assets, types and executable.

## Test plan
Test numeric edge cases and formatting, every adapter and SDK attribution on loopback, DOM interactions, routes and package installation. Run lint, typecheck, build, offline tests and package verification. Check the live suite refuses to run without explicit opt-in. Production calls are excluded from this development run.
