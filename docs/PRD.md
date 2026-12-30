# Jian (笺) — Product Requirements Document (PRD)

> **Capture thoughts. Preserve context.**

## 1. Product Positioning

**Jian (笺)** is a local-first knowledge capture plugin for Obsidian. It lets readers turn any selected passage—single-line or cross-paragraph—into a clean native highlight and a structured, source-linked excerpt in their Daily Note (or any target note) in a single action.

### Core Principles

- **Local-first**: 100% of data stays in the user's local Markdown Vault; zero external servers or telemetry.
- **Source-aware**: Every excerpt links back to its exact origin in the source note.
- **Non-destructive**: Preserves original Markdown structure (lists, blockquotes, headings, frontmatter, code fences) and never loses content.
- **Idempotent**: Re-capturing the same passage into the same target note never creates duplicate entries or broken `====` double highlights.
- **Agent-ready**: Produces clean, predictable Markdown and keeps core logic in a standalone Rust crate (`jian-core`) for future CLI and AI Agent workflows.

## 2. V1 Scope (Shipped)

| Capability | Status | Implementation Notes |
| --- | --- | --- |
| Cross-paragraph one-action capture | Shipped | Wraps each paragraph/list/blockquote cleanly in `==...==` while preserving structural prefixes. |
| Clean source notes (no `^block-id` by default) | Shipped | Default `text-quote` mode writes `==...==` only; links via `[[file|title]] · [Locate](<obsidian://jian?...>)`. |
| Optional native Block ID mode | Shipped | Deterministic 6-char hex `^xxxxxx` attached to the first touched block; reuses existing user Block IDs. |
| Editing / Live Preview & Reading View support | Shipped | Editor uses UTF-16 CodeMirror offsets; Reading View captures W3C `TextQuoteSelector` and resolves offsets in Rust. |
| Multiple capture triggers | Shipped | Command Palette (user binds `Ctrl+Shift+H` / `Cmd+Shift+H`), right-click context menu, and toggleable highlight popover ([trigger details](specs/capture.md)). |
| Smart Daily Note & arbitrary note targets | Shipped | Auto-reads `.obsidian/daily-notes.json` with optional overrides; fuzzy note picker for any vault note. |
| Scoped deduplication & write recovery | Shipped | Compare excerpts within the target section. If the source edit throws after writing the target, attempt to undo the target change. See [limits](specs/capture.md). |
| Customizable excerpt template | Shipped | Multi-paragraph list/blockquote continuation indentation + live WASM preview in Settings. |
| Bilingual UI & in-app release notes | Shipped | Auto-detects Obsidian language (`en` / `zh`); optionally shows the changelog on a version mismatch. |
| Desktop & Mobile (`isDesktopOnly: false`) | Shipped | Single-file inlined WASM bundle with zero Node.js built-ins. |

### V1 Guardrails (Intentional Constraints)

- Refuses captures inside YAML frontmatter or fenced code blocks with clear user notices.
- Refuses capturing a note into itself.
- Supports collapsed cursor inside an existing `==...==` span (captures without re-wrapping).

## 3. Roadmap

### V2 — Connect (Synchronization & CLI)
- Event-driven Markdown sync: detect highlight edits, deletions (mark stale rather than silently deleting user notes), and source file renames.
- Annotation index persistence (conditional): start with an in-memory index rebuilt from `Annotations/*.jian.md`; if 500/5000-record real-device benchmarks show slow cold starts, add a rebuildable persistent local cache.
- `jian-cli`: standalone binary compiled from `jian-core` for terminal and AI Agent automation.
- Batch export / backlink audit commands.

### V3 — Understand (AI & Knowledge Synthesis)
- Local/configurable AI classification, tagging, and cross-note linking over structured highlights.
- Automated weekly and monthly knowledge digests built on captured excerpts.
