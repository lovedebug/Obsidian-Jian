# 0002: Default to Clean Highlights + TextQuote Anchors Over Mandatory Block IDs

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: lovedebug

## Context

The initial V1 design proposed appending a native Obsidian Block ID (`^a83f21`) to every highlighted paragraph and linking via `[[Clippings/Note#^a83f21|原文]]`. During design review, two UX issues surfaced:
1. Visible `^a83f21` suffixes clutter source Markdown notes (especially in Source mode or external editors).
2. Obsidian's native `^block-id` can only anchor a single paragraph and cannot highlight or pinpoint an exact cross-paragraph selection.

## Options Considered

1. **Native `==highlight==` + mandatory `^block-id`**:
   - *Pros*: 100% Obsidian-native; works even if plugin is uninstalled; native Backlinks/Graph/rename tracking.
   - *Cons*: Clutters source notes with `^xxxxxx`; cross-paragraph jumps only land on the first paragraph.
2. **Non-destructive URL-only (`obsidian://margin?...` with no `==highlight==` and no `[[file]]`)**:
   - *Pros*: Zero edits to source notes; exact cross-paragraph jump-back.
   - *Cons*: Source notes show no visual highlight history when re-reading; breaks Obsidian Backlinks and Graph View.
3. **Clean `==highlight==` (no `^block-id`) + Hybrid Source Link (`[[file|title]] · [Locate](<obsidian://margin?...>)`), with optional `block-id` mode in Advanced settings**:
   - *Pros*: Source notes stay clean with native `==...==` highlights only; exact cross-paragraph jump-back in both Reading View (CSS Custom Highlight API) and Editing mode (Rust `TextQuoteSelector` lookup); native `[[file|title]]` preserves Backlinks, Graph View, and rename tracking; power users who want zero-plugin links can still toggle `block-id` mode.
   - *Cons*: The `[Locate]` link requires Margin to be enabled (while the adjacent `[[file|title]]` remains permanently valid).

## Decision

Adopt **Option 3** as the default (`anchorMode: 'text-quote'`, `includeFileLink: true`), while keeping `anchorMode: 'block-id'` available under Advanced settings.

## Consequences

- **Positive**: Achieves clean source Markdown, exact cross-paragraph jump-back, and native Obsidian graph/backlink integrity simultaneously.
- **Negative / Trade-offs**: Source line in target notes is slightly longer in raw Markdown due to the percent-encoded `TextQuoteSelector` URI (renders cleanly as `[Locate]` / `[定位原文]` in Live Preview and Reading View).
