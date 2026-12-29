# Jian (笺) — UX & Interaction Specification

## 1. Brand & Visual Identity

- **Brand Emblem**: Vermilion Chinese seal stamp (`docs/assets/jian-icon.png`) featuring carved white strokes of **笺** with a vertical left margin rule—evoking classical bookplates (藏书章 / 眉批) and page margins.
- **In-App Obsidian Icon**: Registered via `addIcon('jian-seal', ...)` in `apps/obsidian-plugin/src/ui/icons.ts` using pure monochrome `currentColor` SVG (`viewBox="0 0 100 100"`), automatically adapting to every Obsidian light/dark community theme.

## 2. Capture Entry Points

Jian provides three complementary triggers that work across **Editing / Live Preview** and **Reading View** without interfering with normal text selection or typing:

1. **Command Palette / Hotkey**:
   - `Capture highlight to daily note` (recommended user binding: `Ctrl+Shift+H` / `Cmd+Shift+H` for silent 1-click highlight + archive).
   - `Highlight selection` (applies cross-paragraph `==...==` highlight and immediately opens the 2-row capture popover near the highlighted text).
   - `Capture highlight to note` (opens fuzzy vault note picker).
   - `Show release notes` (re-opens the version changelog modal).
   - Per Obsidian Community Plugin guidelines, **no default hotkeys are hardcoded**; the shortcut control tries to open Hotkeys and prefill `Jian` when the host exposes search.
2. **Highlight-Triggered 2-Row Capture Popover** (see [capture spec](specs/capture.md)):
   - With the popover enabled and the source allowed, Jian can show it after highlighting or on a context click on an existing highlight. The editor also detects some newly completed `==` ranges. See [trigger conditions and pending review](specs/capture.md).
   - Ordinary selection and left-click editing alone do not open it. A handled context click inside a highlight replaces the normal menu. Copy shortcuts remain available.
   - The current implementation uses a seal header, two action rows, a 9px radius and a 110ms entrance (see [styles](../styles.css)).
   - Row 1 uses a calendar icon and opens capture to today's daily note.
   - Row 2 shows the usable default note with a pin and a separate switch button for a one-off selection. Without a usable default, the main button selects a target once. The trailing pin saves a new default and then attempts capture. Its tooltip and accessible name should communicate both actions (see [C5](specs/capture.md)).
   - Escape, outside pointer-down, resize or scroll dismisses the menu. Scroll events within 250ms of opening are ignored.
3. **Standard Context Menu**:
   - The editor adds Jian actions to the host menu. In Reading View, right-clicking with a valid selection inside the allowed preview currently opens a separate Jian menu and prevents the default menu. See [capture review](specs/capture.md).

## 3. Jump-Back Experience (`obsidian://jian`)

Clicking a captured link opens the source note in an existing or new leaf and locates the exact cross-paragraph passage:

- **Reading View**: Resolves the W3C `TextQuoteSelector` against rendered prose, smoothly scrolls to the upper-third (~28%) reading zone, and applies a 4.5-second non-destructive flash via the CSS Custom Highlight API (`::highlight(jian-excerpt-target)`), falling back to temporary DOM selection on older WebViews.
- **Editing / Live Preview**: Calls Rust `locate_quote_json` against raw Markdown, selects the exact UTF-16 range in CodeMirror, and scrolls it into center view.
- **Fallback**: If matching fails and a recorded `section` is present, Jian requests a heading jump without checking that the heading still exists. With a selector but no section, it shows a failure notice.

## 4. Settings Hierarchy (Progressive Disclosure)

`MarginSettingTab` opens with a **Brand Header Banner** (Jian seal icon + `Jian · 笺` + tagline + clickable version pill opening release notes), followed by two tiers:

- **General (everyday controls always visible)**:
  1. Shortcut key (1-click jump to Hotkeys)
  2. Highlight action popover (toggle)
  3. Default target note (native Markdown file control, empty by default)
  4. Auto-create daily note (toggle)
  5. Target heading (default `Reading Highlights`)
  6. Excerpt format (textarea + reset button + live Rust WASM preview card)
- **Advanced settings (separate settings page)**:
  - Jump-back link style (`Clean highlight + exact jump` vs `Native block ID`)
  - Include native `[[file]]` backlink toggle
  - Jump link label override
  - Daily note folder / date format / template overrides (empty = follow Obsidian built-in Daily Notes)
  - Use note `title` property toggle
  - Only enable in folders (whitelist)
  - Show release notes after updates toggle + manual `View release notes` button

## 5. Update Notification UX

- On `workspace.onLayoutReady`, Jian compares `manifest.version` with `settings.lastSeenVersion`.
- If the version strings differ (and `showReleaseNotesOnUpdate` is enabled), `ReleaseNotesModal` displays once in the user's detected Obsidian language (`en` or `zh`), with the Jian seal icon, concise bullet highlights, a shortcut setup button, and a link to the GitHub Release tag.
