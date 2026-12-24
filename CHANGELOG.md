# Changelog

All notable changes to **Jian (笺)** will be documented in this file.

## [0.1.0] - 2026-12-24

### Added
- One-action cross-paragraph highlight & capture powered by an inlined Rust/WebAssembly core (`jian-core` + `jian-wasm`).
- Full support for both **Editing / Live Preview** and **Reading View** via Command Palette, right-click context menu, and a distraction-free 2-row highlight popover (triggered only on right-clicking a highlight or immediately after highlighting).
- Clean source notes by default: writes `==highlight==` only (no `^block-id` clutter) while preserving native `[[file|title]]` backlinks and exact `obsidian://jian` W3C `TextQuoteSelector` jump-back.
- Optional native `^block-id` anchor mode for zero-plugin-dependency block links.
- Smart Daily Note integration plus configurable **Default target note** with an inline quick-switch picker.
- Customizable excerpt template with automatic multi-paragraph indentation and live preview in Settings.
- Custom Jian (笺) seal icon and automatic bilingual "What's new" modal on plugin updates.
