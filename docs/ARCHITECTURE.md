# Margin Architecture

Margin (**笺**) uses a strict two-layer **TypeScript Host + Rust Core (WebAssembly)** architecture so that all Markdown parsing, cross-paragraph highlighting, anchoring, templating, and deduplication logic stays 100% independent of the Obsidian API.

## Layer Responsibilities

### 1. Rust Core (`crates/margin-core`)
Pure Rust library with zero DOM or Obsidian dependencies (reusable for future `margin-cli` and AI Agent workflows):
- `markdown`: UTF-16 ↔ UTF-8 offset conversion, YAML frontmatter & fenced code block detection, ATX heading resolution (`{{section}}`), structural line prefix analysis (`- `, `1. `, `> `, `## `), and visible-text projection for Reading View round-trips.
- `highlight`: Cross-paragraph `==...==` planner that splits multi-paragraph selections safely across blank lines, preserves list/blockquote/heading prefixes and trailing `^block-id`s, merges overlapping highlights without broken `====`, and captures when the cursor rests inside an existing `==...==` span.
- `anchor`: W3C `TextQuoteSelector` (`exact`, `prefix`, `suffix`) builder and raw Markdown locator for both Reading View capture and `obsidian://margin` jump-back.
- `block_id`: Optional deterministic 6-char hex Block ID generator and parser (preserves existing user-written IDs).
- `dedup`: FNV-1a content hashing and normalized idempotency checks inside target note sections.
- `template`: Customizable excerpt template renderer with automatic list/blockquote continuation indentation across multi-paragraph selections.
- `daily_note`: Section-aware Markdown merger (`## Reading Highlights` → `### Title`) that preserves surrounding sections cleanly.
- `sync`: V2-ready highlight extraction and structured record types.

### 2. WebAssembly Binding (`bindings/margin-wasm`)
Thin `wasm-bindgen` JSON boundary compiled via `wasm-pack --target web --release`.

### 3. Obsidian Plugin Host (`apps/obsidian-plugin`)
- **Single-file Inlined WASM**: `esbuild` bundles `margin_wasm_bg.wasm` inline into `main.js` (`loader: { '.wasm': 'binary' }`), eliminating external `.wasm` files and network requests so `isDesktopOnly: false` works on Desktop, iOS, and Android.
- **Atomic Capture Flow**: Preflight validation → Pure Rust WASM planning → Target note write → Source note update with automatic rollback on failure.
- **Protocol Handler**: Registers `obsidian://margin` via `Plugin.registerObsidianProtocolHandler`, highlighting exact cross-paragraph ranges via CSS Custom Highlight API (`::highlight(margin-excerpt-target)`) in Reading View and CodeMirror selection in Editing/Live Preview.
