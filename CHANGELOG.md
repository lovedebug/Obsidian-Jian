# Changelog

All notable changes to **Margin (笺)** will be documented in this file.

## [0.1.0] - 2026-12-24

### Added
- One-action cross-paragraph highlight & capture powered by an inlined Rust/WebAssembly core (`margin-core` + `margin-wasm`).
- Full support for both **Editing / Live Preview** and **Reading View** via Command Palette, right-click context menu, and floating selection popup.
- Clean source notes by default: writes `==highlight==` only (no `^block-id` clutter) while preserving native `[[file|title]]` backlinks and exact `obsidian://margin` W3C `TextQuoteSelector` jump-back.
- Optional native `^block-id` anchor mode for zero-plugin-dependency block links.
- Smart Daily Note integration (automatically follows Obsidian's core Daily Notes configuration with optional overrides) plus fuzzy note picker to capture into any note.
- Customizable excerpt template with automatic multi-paragraph indentation and live preview in Settings.
- Custom Margin (笺) seal icon and automatic bilingual "What's new" modal on plugin updates.
