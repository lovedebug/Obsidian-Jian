# Margin (笺)

> Capture thoughts. Preserve context.

**Margin (笺)** is a local-first knowledge capture plugin for Obsidian powered by a **Rust + WebAssembly** core engine (`margin-core` + `margin-wasm`). Select any passage—even spanning multiple paragraphs—and highlight + capture it into your Daily Note or any target note in one action.

## Features (V1)

- **Cross-paragraph highlighting without clutter**: Automatically wraps each selected paragraph/list/blockquote cleanly with Obsidian native `==highlight==` syntax without polluting source notes with `^block-id` markers by default.
- **Exact jump-back (`obsidian://margin`) + native links**: Default source link combines a native `[[file|title]]` link (preserving Backlinks, Graph View, and rename tracking) with an exact `obsidian://margin?...` W3C `TextQuoteSelector` jump link that scrolls to and highlights the exact cross-paragraph passage in both **Reading View** and **Live Preview / Source mode**.
- **Optional native Block ID mode**: Prefer zero-plugin-dependency `[[path#^a83f21|Source]]` links? Switch anchor mode to `Native block ID` in settings.
- **Works in Editing & Reading View**: Trigger via Command Palette (bind `Ctrl+Shift+H` / `Cmd+Shift+H` directly from Settings → Hotkeys), right-click context menu, or the toggleable **floating selection popup**.
- **Smart Daily Note integration**: Follows Obsidian's core Daily Notes configuration (folder, date format, template) with optional overrides, or capture to any note via the fuzzy note picker.
- **Customizable templates with multi-paragraph indentation**: Supports `{{content}}`, `{{source_link}}`, `{{file_link}}`, `{{excerpt_link}}`, `{{title}}`, `{{section}}`, `{{block_id}}`, `{{date}}`, `{{date:FORMAT}}`, `{{time}}`, `{{time:FORMAT}}` with live preview in settings.
- **Idempotent & atomic**: Duplicate captures in the same target note are safely skipped, and failed writes roll back cleanly.
- **Desktop & Mobile (`isDesktopOnly: false`)**: Rust WebAssembly core is inlined into `main.js` with zero external files or network requests.

## Recommended Hotkey Setup

Per Obsidian Community Plugin guidelines, Margin does not hardcode a default hotkey. Open **Settings → Margin → Open hotkeys** (or **Settings → Hotkeys** and search `Margin`) and bind `Ctrl+Shift+H` (Windows/Linux) or `Cmd+Shift+H` (macOS) to **Capture highlight to daily note**.

## Development

### Prerequisites

- Rust (`rustup target add wasm32-unknown-unknown`)
- [`wasm-pack`](https://rustwasm.github.io/wasm-pack/installer/)
- Node.js 22+

### Commands

```bash
npm install
npm run build        # Builds margin-wasm, bundles inline WASM into main.js, syncs root manifests
npm run typecheck    # Strict TypeScript check
npm run lint         # ESLint + eslint-plugin-obsidianmd
npm test             # Runs Rust cargo test + Vitest unit & WASM integration tests
```

## License

[MIT](LICENSE)
