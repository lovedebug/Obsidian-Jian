# Architecture Decision Records (ADRs)

This directory records significant architectural, data-format, and UX decisions for **Jian (笺)**.

## How We Use ADRs

- **Living docs** (`docs/PRD.md`, `docs/UX.md`, `docs/ARCHITECTURE.md`) describe *what the system is today*.
- **ADRs** (`docs/adr/NNNN-*.md`) record *why a decision was made* and *what alternatives were rejected*.
- Once an ADR is `Accepted`, its body is **immutable**. If a later decision replaces it, add a new ADR and update the old ADR's status to `Superseded by NNNN`.

## Status Lifecycle

`Proposed` → `Accepted` → (`Deprecated` | `Superseded by NNNN`)

## Index

| ID | Title | Status | Date |
| --- | --- | --- | --- |
| [0000](0000-template.md) | ADR Template | Reference | 2026-12-24 |
| [0001](0001-rust-core-inlined-wasm.md) | Rust Core with Single-File Inlined WebAssembly | Accepted | 2026-12-24 |
| [0002](0002-text-quote-anchor-over-block-id.md) | Default to Clean Highlights + TextQuote Anchors Over Mandatory Block IDs | Accepted | 2026-12-24 |
| [0003](0003-cross-paragraph-atomic-capture.md) | Cross-Paragraph Highlighting, Same-Note Dedup, and Atomic Rollback | Accepted | 2026-12-24 |
| [0004](0004-obsidian-standards-and-ux.md) | Obsidian Compliance, Dual-View Triggers, Streamlined Settings, and Update Modal | Accepted | 2026-12-24 |
| [0005](0005-highlight-triggered-popover-and-default-note.md) | Highlight-Triggered Capture Popover and Default Target Note | Accepted | 2026-12-24 |
| [0006](0006-rename-brand-to-jian.md) | Rename Brand and Plugin ID from Margin to Jian | Accepted | 2026-12-24 |
