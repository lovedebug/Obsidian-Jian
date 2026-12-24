# 0003: Cross-Paragraph Highlighting, Same-Note Dedup, and Atomic Rollback

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: lovedebug

## Context

Users frequently select passages spanning multiple paragraphs, list items, or blockquotes while reading articles. In Markdown, `==...==` cannot span blank lines or wrap structural prefixes (`- `, `1. `, `> `, `## `) without breaking rendering. Furthermore, capturing modifies two files (target note + source note), creating a risk of partial writes if either step fails.

## Options Considered

1. **Restrict V1 to single plain paragraphs**:
   - *Pros*: Minimal parser logic.
   - *Cons*: Fails on real-world reading selections that cross paragraph boundaries or include lists/quotes.
2. **Per-block cross-paragraph planner in Rust + same-note normalized dedup + two-phase commit with rollback**:
   - *Pros*: Handles arbitrary multi-paragraph, list, blockquote, and heading selections cleanly; merges overlapping `==...==` spans without producing broken `====`; supports capturing when the cursor rests inside an existing highlight; guarantees no partial state on write failure.
   - *Cons*: Requires careful UTF-16 ↔ UTF-8 offset conversion and structural prefix analysis.

## Decision

Adopt **Option 2**:
- Split cross-paragraph selections into per-block `==...==` edits in `crates/margin-core/src/highlight/mod.rs`, skipping blank lines, horizontal rules, table separators, and rejecting frontmatter/fenced code blocks.
- Deduplicate within the target note's matching article subsection (`### <title>`) using normalized text comparison (so template timestamps like `{{time}}` do not defeat idempotency).
- Execute target write before source edit and roll back the target note (restore previous content or trash newly created file) if source mutation fails.

## Consequences

- **Positive**: Matches natural reading behavior across paragraphs without corrupting Markdown or leaving half-written captures.
- **Negative / Trade-offs**: Capturing the same passage on *different* days is intentionally allowed (same-day / same-note scope rather than vault-wide history scan), keeping capture latency O(target note size).
