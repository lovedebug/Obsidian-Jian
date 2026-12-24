# Margin (笺) — UX & Interaction Specification

## 1. Brand & Visual Identity

- **Brand Emblem**: Vermilion Chinese seal stamp (`docs/assets/margin-icon.png`) featuring carved white strokes of **笺** with a vertical left margin rule—evoking classical bookplates (藏书章 / 眉批) and page margins.
- **In-App Obsidian Icon**: Registered via `addIcon('margin-jian', ...)` in `apps/obsidian-plugin/src/ui/icons.ts` using pure monochrome `currentColor` SVG (`viewBox="0 0 100 100"`), automatically adapting to every Obsidian light/dark community theme.

## 2. Capture Entry Points

Margin provides three complementary triggers that work identically across **Editing / Live Preview** and **Reading View**:

1. **Command Palette / Hotkey**:
   - `Capture highlight to daily note` (recommended user binding: `Ctrl+Shift+H` / `Cmd+Shift+H` to replace manual highlighting).
   - `Capture highlight to note` (opens fuzzy vault note picker).
   - `Highlight selection` (cross-paragraph safe `==...==` only).
   - `Show release notes` (re-opens the version changelog modal).
   - Per Obsidian Community Plugin guidelines, **no default hotkeys are hardcoded**; Settings provides a one-click **Open hotkeys** button pre-filtered to `Margin`.
2. **Right-Click Context Menu**:
   - Editor (`editor-menu`) and Reading View (`contextmenu` on non-collapsed prose selection) share a unified menu builder with three actions:
     - Capture to daily note (`YYYY-MM-DD`)
     - Capture to note...
     - Highlight only
3. **Floating Selection Popup** (toggleable, enabled by default):
   - Appears 180 ms after selecting prose in either Editing or Reading View, positioned smartly below or above the selection within viewport bounds.
   - Dismisses cleanly on `Escape`, outside click, scroll, or window resize.

## 3. Jump-Back Experience (`obsidian://margin`)

Clicking a captured link opens the source note in an existing or new leaf and locates the exact cross-paragraph passage:

- **Reading View**: Resolves the W3C `TextQuoteSelector` against rendered prose, smoothly scrolls into view, and applies a 4.5-second non-destructive flash via the CSS Custom Highlight API (`::highlight(margin-excerpt-target)`), falling back to temporary DOM selection on older WebViews.
- **Editing / Live Preview**: Calls Rust `locate_quote_json` against raw Markdown, selects the exact UTF-16 range in CodeMirror, and scrolls it into center view.
- **Fallback**: If the quoted text was heavily rewritten, falls back to the nearest recorded `section` heading and shows a clear notice if still unlocatable.

## 4. Settings Hierarchy (Progressive Disclosure)

To prevent cognitive overload, `MarginSettingTab` splits settings into two tiers:

- **General (5 everyday controls always visible)**:
  1. Shortcut key (1-click jump to Hotkeys)
  2. Floating selection popup (toggle)
  3. Auto-create daily note (toggle)
  4. Target heading (default `Reading Highlights`)
  5. Excerpt format (textarea + reset button + live Rust WASM preview)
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
