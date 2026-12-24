# Changelog

All notable changes to **Jian (笺)** will be documented in this file.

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
