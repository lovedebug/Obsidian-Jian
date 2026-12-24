# 0005: Highlight-Triggered Capture Popover and Default Target Note

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: lovedebug

## Context

In V1 (`0.1.0`, see [ADR 0004](0004-obsidian-standards-and-ux.md)), the floating selection popup appeared on **every** text selection in Editing and Reading View. In daily use, this creates two UX problems:

1. **Editing noise**: Selecting text just to copy, delete, or format repeatedly triggers a floating toolbar that obscures surrounding lines.
2. **Repeated note picking**: Users who regularly archive reading highlights into a specific project/book note (in addition to their Daily Note) must search and pick the same target note every time.

## Options Considered

1. **Keep selection-triggered popup with a toggle**:
   - *Pros*: Zero extra trigger learning curve.
   - *Cons*: Still noisy during normal editing whenever enabled.
2. **Trigger popup on left-click of any `==highlight==`**:
   - *Pros*: Very fast to trigger on existing highlights.
   - *Cons*: Interferes with placing the cursor inside a highlighted span in Live Preview to edit text or fix typos.
3. **Trigger focused 2-row popover ONLY on (a) right-clicking an existing `==highlight==`, or (b) immediately after running the "Highlight selection" command; add a configurable Default Target Note with an inline quick-switch icon**:
   - *Pros*: Zero interference with normal text selection or left-click editing; popover stays ultra-compact (2 rows); supports 1-click capture to Daily Note, 1-click capture to Default Target Note, and 1-click override to pick any other note via a compact trailing icon button.
   - *Cons*: Right-clicking directly inside a highlighted span opens the Margin popover instead of the generic copy/paste menu (keyboard shortcuts `Ctrl/Cmd+C` still work, and right-clicking outside highlights retains the normal Obsidian menu).

## Decision

Adopt **Option 3**:

1. **Trigger Rules**:
   - Remove the "popup on arbitrary text selection" behavior.
   - Show the floating capture popover **only** in two moments (when `showSelectionPopup` is enabled):
     - **Immediately after running `Highlight selection`** (including cross-paragraph highlights): displays near the newly highlighted passage and remembers the exact cross-paragraph range so clicking an action captures the entire highlighted passage.
     - **Right-clicking an existing highlight** (`<mark>` in Reading View, `.cm-highlight` in Live Preview / Source mode): displays at the pointer and captures that enclosing highlight span (or the active selection if it spans multiple highlighted paragraphs).
   - **Never** trigger on ordinary left-click inside highlighted text so editing remains frictionless.

2. **Popover Layout & Visual Polish (Strict 2-Row Split-Action Design)**:
   - Compact rounded card (`10px` radius, subtle `120ms` fade/translate entrance, Obsidian native theme variables).
   - **Row 1**: `[margin-jian icon]` (accent-colored) + concise **Capture to daily note** / **摘录到今日日记** (no trailing date).
   - **Row 2 (when `defaultTargetNote` is configured)**:
     - Main button: `[file-text icon]` + **Capture to: `<Note Name>`** / **摘录到：`<笔记名>`** (1-click capture directly into the default note).
     - Subtle vertical divider + trailing compact icon button (`arrow-left-right`, tooltip `Choose another note...` / `选择其他笔记...`): opens the fuzzy note picker to capture to a different note on the fly without changing Settings.
   - **Row 2 (when `defaultTargetNote` is empty)**:
     - Single full-width button: `[file-plus icon]` + **Capture to note...** / **摘录到指定笔记...** (opens the fuzzy note picker).

3. **Settings & Commands**:
   - Add a clean **Brand Header Banner** at the top of `MarginSettingTab` (Margin seal icon + `Margin · 笺` + tagline + clickable version pill opening release notes).
   - Add **Default target note** (`defaultTargetNote: string`, empty by default) in **General** settings, paired with a **Choose** button (reusing `TargetNoteSuggestModal`) and a **Clear** button so users never need to type vault paths manually.
   - Keep both primary commands so users can choose their preferred `Ctrl+Shift+H` workflow:
     - `Capture highlight to daily note` — silent 1-click highlight + archive to Daily Note.
     - `Highlight selection` — applies cross-paragraph `==...==` highlight and immediately opens the 2-row capture popover.

## Consequences

- **Positive**: Eliminates visual clutter during everyday writing/copying while making 2-destination archiving (Daily Note + Default Note) a true 1-click workflow with refined Obsidian-native aesthetics.
- **Negative / Trade-offs**: Replaces the previous selection-triggered popup (reuses the `showSelectionPopup` setting key for backward-compatible user preferences).
- **Follow-up**: Updated [docs/UX.md](../UX.md) and [docs/adr/README.md](README.md).
