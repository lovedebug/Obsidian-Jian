# Margin (笺) — UX & Interaction Specification

## 1. Brand & Visual Identity

- **Brand Emblem**: Vermilion Chinese seal stamp (`docs/assets/margin-icon.png`) featuring carved white strokes of **笺** with a vertical left margin rule—evoking classical bookplates (藏书章 / 眉批) and page margins.
- **In-App Obsidian Icon**: Registered via `addIcon('margin-jian', ...)` in `apps/obsidian-plugin/src/ui/icons.ts` using pure monochrome `currentColor` SVG (`viewBox="0 0 100 100"`), automatically adapting to every Obsidian light/dark community theme.

## 2. Capture Entry Points

Margin provides three complementary triggers that work across **Editing / Live Preview** and **Reading View** without interfering with normal text selection or typing:

1. **Command Palette / Hotkey**:
   - `Capture highlight to daily note` (recommended user binding: `Ctrl+Shift+H` / `Cmd+Shift+H` for silent 1-click highlight + archive).
   - `Highlight selection` (applies cross-paragraph `==...==` highlight and immediately opens the 2-row capture popover near the highlighted text).
   - `Capture highlight to note` (opens fuzzy vault note picker).
   - `Show release notes` (re-opens the version changelog modal).
   - Per Obsidian Community Plugin guidelines, **no default hotkeys are hardcoded**; Settings provides a one-click **Open hotkeys** button pre-filtered to `Margin`.
2. **Highlight-Triggered 2-Row Capture Popover** (see [ADR 0005](adr/0005-highlight-triggered-popover-and-default-note.md)):
   - Appears **only** when (a) right-clicking an existing highlight (`<mark>` in Reading View, `.cm-highlight` in Editing/Live Preview), or (b) immediately after running `Highlight selection`.
   - **Never** triggers on ordinary text selection or left-click editing.
   - Strict 2-row compact card (`10px` radius, `120ms` subtle entrance, theme-native styling):
     - **Row 1**: `[margin-jian]` Capture to daily note (no trailing date).
     - **Row 2 (Default target note set)**: `[file-text]` Capture to: `<Note Name>` | `[⇄]` (compact icon button to pick another note on the fly).
     - **Row 2 (No default note)**: `[file-plus]` Capture to note...
   - Dismisses cleanly on `Escape`, outside click, scroll, or window resize.
3. **Standard Context Menu**:
   - Right-clicking non-highlighted prose in Editor or Reading View retains the standard Obsidian menu with Margin capture actions appended cleanly.

## 3. Jump-Back Experience (`obsidian://margin`)

Clicking a captured link opens the source note in an existing or new leaf and locates the exact cross-paragraph passage:

- **Reading View**: Resolves the W3C `TextQuoteSelector` against rendered prose, smoothly scrolls to the upper-third (~28%) reading zone, and applies a 4.5-second non-destructive flash via the CSS Custom Highlight API (`::highlight(margin-excerpt-target)`), falling back to temporary DOM selection on older WebViews.
- **Editing / Live Preview**: Calls Rust `locate_quote_json` against raw Markdown, selects the exact UTF-16 range in CodeMirror, and scrolls it into center view.
- **Fallback**: If the quoted text was heavily rewritten, falls back to the nearest recorded `section` heading and shows a clear notice if still unlocatable.

## 4. Settings Hierarchy (Progressive Disclosure)

`MarginSettingTab` opens with a refined **Brand Header Banner** (Margin seal icon + `Margin · 笺` + tagline + clickable version pill opening release notes), followed by two tiers:

- **General (everyday controls always visible)**:
  1. Shortcut key (1-click jump to Hotkeys)
  2. Highlight action popover (toggle)
  3. Default target note (displays chosen note with **Choose** picker and **Clear** button)
  4. Auto-create daily note (toggle)
  5. Target heading (default `Reading Highlights`)
  6. Excerpt format (textarea + reset button + live Rust WASM preview card)
- **Advanced settings (collapsed `<details>` drawer by default)**:
  - Jump-back link style (`Clean highlight + exact jump` vs `Native block ID`)
  - Include native `[[file]]` backlink toggle
  - Jump link label override
  - Daily note folder / date format / template overrides (empty = follow Obsidian built-in Daily Notes)
  - Use note `title` property toggle
  - Only enable in folders (whitelist)
  - Show release notes after updates toggle + manual `View release notes` button

## 5. Update Notification UX

- On `workspace.onLayoutReady`, Margin compares `manifest.version` with `settings.lastSeenVersion`.
- If upgraded (and `showReleaseNotesOnUpdate` is enabled), `ReleaseNotesModal` displays once in the user's detected Obsidian language (`en` or `zh`), with the Margin seal icon, concise bullet highlights, a shortcut setup button, and a link to the GitHub Release tag.
