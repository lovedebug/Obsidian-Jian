# Changelog

All notable changes to **Jian (笺)** will be documented in this file.

## [2.0.2] - 2026-12-31

### 🇨🇳 中文更新说明
- 🪟 **弹出窗口（Popout Window）全面兼容**：全量改用 `activeDocument`、Obsidian 原生 `createSpan` / `createDiv` 及跨窗口安全的 `nodeType` 检测，确保在 Obsidian 独立弹出窗口中右键菜单、批注浮层与微标同样稳定工作。
- ✅ **ESLint + Stylelint 双边严格零警告合规**：修复 `eslint.config.mjs` 规则生效范围并启用 `--max-warnings 0`，规范声明 `@codemirror/state` / `@codemirror/view` 依赖，清零全部 24 项 Obsidian 官方审核告警与未使用导入。

### 🇬🇧 English Release Notes
- 🪟 **Full Popout Window Compatibility**: Migrated DOM helpers and event listeners to `activeDocument`, Obsidian's native `createSpan` / `createDiv`, and cross-window-safe `nodeType` checks so context menus, badges, and annotation popovers work reliably across popout windows.
- ✅ **Strict Zero-Warning ESLint & Stylelint Compliance**: Restored full `eslint-plugin-obsidianmd` rule execution with `--max-warnings 0`, declared `@codemirror/state` & `@codemirror/view` dependencies cleanly, and resolved all 24 Obsidian review warnings and unused imports.

## [2.0.1] - 2026-12-31

### 🇨🇳 中文更新说明
- 📖 **全面更新中英文 README 文档**：完整介绍 Jian (笺) 2.0 的跨段高亮、本地优先批注（`*.jian.md` 原生 Callout 卡片）、桌面端可拖动浮层与移动端原生编辑、3 套摘录预设与微标样式、以及 Rust/WASM 性能架构。
- 🎨 **全面符合 Obsidian 官方 CSS 审核规范（0 Warning）**：接入官方 `stylelint-config-obsidianmd`（`--max-warnings 0`），移除全部 `!important` 与浏览器部分兼容属性告警，改用更高权重作用域选择器与更兼容的虚线下划线样式。

### 🇬🇧 English Release Notes
- 📖 **Updated Bilingual README (`README.md` & `README.zh-CN.md`)**: Documented the complete Jian 2.0 feature set including cross-paragraph capture, local-first Callout-card annotations (`*.jian.md`), draggable desktop popover & native mobile editing, 3 excerpt presets & badge styles, and the Rust/WASM performance engine.
- 🎨 **Zero-Warning Obsidian CSS Compliance**: Integrated official `stylelint-config-obsidianmd` (`--max-warnings 0`), eliminated all `!important` declarations and partial-support CSS warnings, and standardized kebab-case badge classes.

## [2.0.0] - 2026-12-31

### Added
- **Local-First Annotations (`*.jian.md`)**: Attach multiple Markdown notes (supporting multi-paragraph prose, lists, and fenced code blocks) to any single- or cross-paragraph highlight. Notes are stored cleanly in `Annotations/<Note Name>.jian.md` using a comment-free, one-highlight-per-Callout-card layout (`> [!quote]`) with two-way `obsidian://jian` jump-back links.
- **Draggable Desktop Thread Popover & Native Mobile Editing**: Click any annotation badge beside a highlight or excerpt to view, add, edit, or delete notes inline in a draggable floating thread card on desktop; on mobile, creating a note jumps straight into Obsidian's native Markdown editor at the exact note line.
- **Context Menu & Highlight Management**: Added "Add annotation" to both Editing and Reading View right-click menus, plus one-click "Remove highlight" and "Remove highlight & delete annotations" actions.
- **Cross-Note Excerpt Badge Linking**: Excerpts written to Daily Notes or any target note automatically display live annotation count badges that open the full annotation thread in place.
- **Redesigned Excerpt Presets, Badge Styles & Live Settings Preview**: Built-in 3 excerpt presets ("Minimal inline", "Blockquote", "Callout card" with `{{section_link}}` support) plus customizable templates with a `[Preview | Source]` real-rendered preview in Settings, and 3 selectable annotation badge styles (Soft pill, Minimal dot, Inline text).

### Performance
- **Single-Pass Rust/WASM Batch Relocation**: Replaced per-highlight repeated full-document scans with a single-pass batch relocation algorithm in `jian-core`, dramatically reducing relocation and indexing overhead on long notes.
- **Native CodeMirror 6 Inline Widget Badges**: Migrated Live Preview badges from absolute DOM overlays to CM6 `ViewPlugin` + `Decoration.widget`, eliminating scroll/resize relayout jitter, fullscreen drift, and text overlap.
- **Incremental In-Memory Annotation Index**: Maintains `AnnotationIndex` incrementally on `Vault` file events without re-reading untouched annotation files from disk, and fixes inline Markdown normalization (bold/italic/code/links inside `==...==`) for accurate badge matching.

### Changed
- **Breaking (Pre-release `*.jian.md` Format)**: Finalized `*.jian.md` on the clean Callout-card format without HTML comments. Any early pre-release test `*.jian.md` files should be regenerated; all V1 Daily Note / target note excerpt links remain fully compatible.

## [0.1.5] - 2026-12-24

### Changed
- Updated plugin description in `manifest.json` to include `(笺)` for Chinese discoverability in Obsidian Community Plugins.
- Added an introduction to the meaning of **Jian (笺)** in `README.md` and `README.zh-CN.md`.

## [0.1.4] - 2026-12-24

### Changed
- Switched WebAssembly initialization to `WebAssembly.compile(wasmBytes)` + `initSync({ module })`, allowing esbuild to tree-shake `wasm-bindgen`'s unused `fetch()` URL loader so `main.js` contains zero network request calls.
- Documented the open-source Rust/WebAssembly module (`jian_wasm_bg.wasm`) and offline-only behavior in `README.md` and `README.zh-CN.md`.

## [0.1.3] - 2026-12-24

### Fixed
- Stripped `wasm-bindgen`'s auto-generated `/* eslint-disable */` and `/* tslint:disable */` header comments from committed `.d.ts` files (`src/wasm-pkg/*.d.ts`) to satisfy Obsidian Community Directory's strict ESLint directive policy.

## [0.1.2] - 2026-12-24

### Changed
- Committed generated WebAssembly bindings (`src/wasm-pkg/`) and decoupled `npm run build` (pure Node/esbuild) from `npm run build:wasm` so Obsidian's automated scanner resolves full TypeScript types and reproduces `main.js` byte-for-byte.
- Replaced deprecated `.instanceOf(HTMLElement)` calls with cross-window-safe `nodeType === Node.ELEMENT_NODE` checks to eliminate all Obsidian 1.16+ deprecation recommendations.

## [0.1.1] - 2026-12-24

### Changed
- Adopted Obsidian 1.13+ declarative settings API (`getSettingDefinitions()`) with native file/folder pickers so all Jian settings are indexed in Obsidian's global Settings Search.
- Updated `minAppVersion` to `1.13.0` to align with modern Obsidian APIs (`getLanguage()`, `fileManager.trashFile()`, and declarative settings).
- Hardened cross-window DOM type checks (`.instanceOf(HTMLElement)`) and strict TypeScript typing for Obsidian Community Directory compliance.
- Added GitHub build provenance artifact attestations (`actions/attest-build-provenance`) to automated releases.

## [0.1.0] - 2026-12-24

### Added
- One-action cross-paragraph highlight & capture powered by an inlined Rust/WebAssembly core (`jian-core` + `jian-wasm`).
- Full support for both **Editing / Live Preview** and **Reading View** via Command Palette, right-click context menu, and a distraction-free 2-row highlight popover (triggered only on right-clicking a highlight or immediately after highlighting).
- Clean source notes by default: writes `==highlight==` only (no `^block-id` clutter) while preserving native `[[file|title]]` backlinks and exact `obsidian://jian` W3C `TextQuoteSelector` jump-back.
- Optional native `^block-id` anchor mode for zero-plugin-dependency block links.
- Smart Daily Note integration plus configurable **Default target note** with an inline quick-switch picker.
- Customizable excerpt template with automatic multi-paragraph indentation and live preview in Settings.
- Custom Jian (笺) seal icon and automatic bilingual "What's new" modal on plugin updates.
