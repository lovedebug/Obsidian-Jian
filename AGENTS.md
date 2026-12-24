# AGENTS.md — Margin (笺) Engineering Contract

This repository implements **Margin (笺)**, a local-first Obsidian knowledge capture plugin using a **Rust Core + Inlined WebAssembly + TypeScript Obsidian Host** architecture.

## Read First

Before proposing or implementing non-trivial changes, consult:

1. [`docs/PRD.md`](docs/PRD.md) — product scope, V1 shipped features, V2/V3 roadmap.
2. [`docs/UX.md`](docs/UX.md) — interaction surfaces, settings hierarchy, icon & release-notes rules.
3. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Rust/WASM/Obsidian layer boundaries and code map.
4. [`docs/adr/README.md`](docs/adr/README.md) — immutable Architecture Decision Records explaining *why* key decisions were made.

## Commands

```bash
npm run build        # Compile margin-wasm, bundle inline WASM into main.js, sync root manifests
npm run typecheck    # Strict TypeScript check (apps/obsidian-plugin)
npm run lint         # ESLint + official eslint-plugin-obsidianmd rules
npm test             # Rust cargo test --workspace + Vitest unit & real-WASM integration tests
```

## Non-Negotiable Rules

- **Strict layer separation**: `crates/margin-core` must NEVER depend on Obsidian APIs, DOM, or browser globals. All Markdown parsing, highlighting, anchoring, templating, deduplication, and sync logic lives in Rust so it stays reusable for `margin-wasm` and future `margin-cli`.
- **Single-file inlined WASM (`isDesktopOnly: false`)**: `main.js` must inline the `.wasm` binary via esbuild (`loader: { '.wasm': 'binary' }`), contain zero Node.js built-in imports, and require only `obsidian`.
- **Obsidian Community Plugin compliance**:
  - Never hardcode default hotkeys on commands.
  - Never use `innerHTML` / unsanitized HTML injection or undocumented network telemetry.
  - Keep root `manifest.json`, `versions.json`, and `styles.css` synchronized with `apps/obsidian-plugin/` (via `scripts/sync-manifests.mjs`).
  - Always pass `npm run lint` (`eslint-plugin-obsidianmd`) with 0 errors.
- **ADR-driven changes**: For any significant architectural, data-format, or UX decision, draft a new `docs/adr/NNNN-short-title.md` (`Status: Proposed`) using `docs/adr/0000-template.md` before coding, mark it `Accepted` upon approval, and update the corresponding living doc under `docs/`.
- **Release synchronization**: Any version bump must update `manifest.json`, `apps/obsidian-plugin/manifest.json`, `versions.json`, `CHANGELOG.md`, and `apps/obsidian-plugin/src/data/release-notes.ts` together (verified by Vitest).
