# 0001: Rust Core with Single-File Inlined WebAssembly

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: lovedebug

## Context

Margin's long-term roadmap spans three deliverables: an Obsidian plugin (Desktop + Mobile), a standalone CLI (`margin-cli`), and future AI Agent workflows. Meanwhile, Obsidian's community plugin distribution expects only three release assets (`main.js`, `manifest.json`, `styles.css`), and mobile plugins (`isDesktopOnly: false`) cannot rely on Node.js `fs` or external binary downloads.

## Options Considered

1. **Pure TypeScript inside Obsidian plugin**:
   - *Pros*: Simplest initial setup.
   - *Cons*: Tightly couples core logic to the Obsidian plugin; future CLI or Agent integration would require duplicating or rewriting Markdown/sync engines.
2. **Rust Core + external `.wasm` file loaded via `fetch()` / `fs.readFile`**:
   - *Pros*: Shared Rust core.
   - *Cons*: Breaks Obsidian's 3-file release model (`main.js`, `manifest.json`, `styles.css`), fails or requires fragile path hacks on iOS/Android, and complicates BRAT / Community Store installation.
3. **Rust Core (`margin-core`) + `margin-wasm` inlined into `main.js` via esbuild `binary` loader**:
   - *Pros*: Strict separation of core engine from Obsidian host; zero external files or network requests; works identically on Desktop, iOS, and Android; tested end-to-end with both `cargo test` and Vitest.
   - *Cons*: Slightly larger `main.js` (~393 KB) and requires Rust + `wasm-pack` in CI/dev environments.

## Decision

Adopt **Option 3**: keep all Obsidian-independent Markdown, highlight, anchor, template, dedup, and sync logic in `crates/margin-core`, expose a JSON boundary via `bindings/margin-wasm`, and inline the compiled `.wasm` binary directly into `main.js` using esbuild (`loader: { '.wasm': 'binary' }`, `platform: 'browser'`).

## Consequences

- **Positive**: `margin-core` is 100% portable to `margin-cli` in V2; single-file `main.js` satisfies Obsidian's mobile and store distribution model with zero Node built-ins (`require("obsidian")` only).
- **Negative / Trade-offs**: Developers building from source need `rustup target add wasm32-unknown-unknown` and `wasm-pack`.
- **Follow-up**: Keep `bindings/margin-wasm/Cargo.toml` pinned with `wasm-opt = false` in release metadata to avoid flaky external Binaryen downloads in CI.
