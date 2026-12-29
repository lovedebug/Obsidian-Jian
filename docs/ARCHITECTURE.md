# Jian (笺) — Architecture & Code Map

Jian uses a strict **Rust Core + Inlined WebAssembly + TypeScript Obsidian Host** architecture to keep Markdown planning portable. The host handles DOM matching and date-token expansion. The sync module extracts highlight records. It does not synchronize annotations.

## 1. High-Level Layers

```text
┌─────────────────────────────────────────────────────────────┐
│  Obsidian Plugin Host (TypeScript · apps/obsidian-plugin)   │
│  commands/ · ui/ · settings/ · services/ · data/            │
└──────────────────────────┬──────────────────────────────────┘
                           │ JSON over wasm-bindgen
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  WASM Boundary (Rust · bindings/jian-wasm)                │
│  Inlined into main.js via esbuild binary loader             │
└──────────────────────────┬──────────────────────────────────┘
                           │ Pure Rust API
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  Core Engine (Pure Rust · crates/jian-core)               │
│  Zero DOM / Zero Obsidian / Zero I/O                        │
│  markdown · highlight · anchor · block_id · dedup ·         │
│  template · daily_note · sync                               │
└─────────────────────────────────────────────────────────────┘
```

## 2. End-to-End Capture Data Flow

1. **Selection Resolution** (`services/capture-service.ts`):
   - *Editing / Live Preview*: Reads primary CodeMirror selection as UTF-16 offsets and raw Markdown text.
   - *Reading View*: Extracts a W3C `TextQuoteSelector` from live DOM (`services/excerpt-anchor.ts`), reads raw Markdown from the Vault, and calls Rust `locate_quote_json` to map back to exact UTF-16 offsets.
2. **Preflight Validation**:
   - Checks optional folder whitelist, blocks self-capture, and inspects target note / Daily Note (`services/daily-note-service.ts`) without mutating disk.
3. **Pure Planning in Rust WASM** (`jian-core::plan_capture`):
   - Converts UTF-16 → UTF-8 offsets, guards against YAML frontmatter and fenced code blocks.
   - Splits cross-paragraph selections into valid per-block `==...==` edits while preserving structural prefixes (`- `, `1. `, `> `, `## `) and merging overlapping highlights.
   - Builds `TextQuoteSelector` (or optional deterministic 6-char `^block-id`), renders custom excerpt template with multi-paragraph indentation, and merges idempotently into `## <section_heading>` → `### <title>`.
4. **Target-first write with best-effort compensation** (`services/capture-service.ts`):
   - Writes target note first (creating folders/file if needed), then applies source edits via `editor.transaction` (preserving undo stack) or `vault.process`.
   - If the source update fails after the target note was mutated, attempts to restore the prior target or trash the new note. The catch block suppresses recovery errors and reports the original error. No crash recovery or concurrent-edit protection is guaranteed.

## 3. Repository Code Map

### Rust Workspace
- `crates/jian-core/src/lib.rs` — Top-level `plan_capture` orchestrator & `obsidian://jian` URI builder.
- `crates/jian-core/src/markdown/mod.rs` — UTF-16/UTF-8 offsets, frontmatter, fenced code ranges, ATX headings, structural prefixes, visible-text projection.
- `crates/jian-core/src/highlight/mod.rs` — Cross-paragraph highlight planner, overlap merging, enclosing highlight detection.
- `crates/jian-core/src/anchor/mod.rs` — W3C `TextQuoteSelector` builder & context-disambiguated raw Markdown locator.
- `crates/jian-core/src/block_id/mod.rs` — Optional deterministic 6-char hex Block ID parser/generator.
- `crates/jian-core/src/template/mod.rs` — Custom excerpt template renderer with list/blockquote multi-paragraph continuation.
- `crates/jian-core/src/daily_note/mod.rs` — Section/subheading-aware Markdown merger.
- `crates/jian-core/src/dedup/mod.rs` — FNV-1a 64-bit content hashing & normalized same-note deduplication.
- `crates/jian-core/src/sync/mod.rs` — V2-ready highlight extraction & structured records.
- `bindings/jian-wasm/src/lib.rs` — `wasm-bindgen` JSON FFI exports.

### Obsidian Plugin Host (`apps/obsidian-plugin/src/`)
- `main.ts` — Plugin lifecycle, WASM warm-up, icon registration, protocol registration, versioned release-notes check.
- `commands/capture-commands.ts` — Commands and unified Editor/Reading View context menu registration.
- `services/capture-service.ts` — Capture and highlight-only orchestration. See [write boundaries](adr/0005-write-consistency.md).
- `services/daily-note-service.ts` — Core `.obsidian/daily-notes.json` reader, path builder, template renderer.
- `services/excerpt-anchor.ts` — Reading View DOM `TextQuoteSelector` capture/resolve & CSS Custom Highlight flash.
- `services/protocol-service.ts` — `obsidian://jian` URI handler for both Reading View and Editing mode.
- `services/wasm-bridge.ts` — Typed wrapper initializing inlined `jian_wasm_bg.wasm` bytes.
- `services/i18n.ts` — Auto-detected English/Chinese translations.
- `ui/icons.ts` — Monochrome `jian-seal` SVG icon registration.
- `ui/highlight-popover.ts` — Highlight-triggered 2-row split capture popover ([capture spec](specs/capture.md)).
- `ui/note-suggester.ts` — Fuzzy target note picker modal.
- `ui/release-notes-modal.ts` — In-app "What's new" modal.
- `settings/types.ts` & `settings/settings-tab.ts` — Settings schema, defaults, and progressive-disclosure Settings UI.
- `data/release-notes.ts` — Curated bilingual release notes synced with `manifest.json`.

### Build & Packaging
- `apps/obsidian-plugin/esbuild.config.mjs` — Bundles `src/main.ts` + inlined `.wasm` into `apps/obsidian-plugin/main.js` and copies to root `main.js` (`format: cjs`, `platform: browser`, external list also includes Electron, CodeMirror and Lezer, while the shipped bundle may only require `obsidian`).
- `scripts/sync-manifests.mjs` — Synchronizes `manifest.json`, `versions.json`, and `styles.css` from `apps/obsidian-plugin/` to repository root for Obsidian Community Store and BRAT compatibility.

### WASM rebuild constraints

Regenerating bindings requires the Rust `wasm32-unknown-unknown` target and `wasm-pack`. Keep [release metadata](../bindings/jian-wasm/Cargo.toml) at `wasm-opt = false` to avoid a separate Binaryen download in CI. The [esbuild binary loader](../apps/obsidian-plugin/esbuild.config.mjs) packages the bytes in the JS bundle. This increases bundle size but avoids runtime fetches and mobile-specific file loading. Historical bundle sizes are measurements of a particular build, not a release budget.
