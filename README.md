<p align="center">
  <img src="docs/assets/jian-icon.png" alt="Jian (笺)" width="128" />
</p>

<h1 align="center">Jian (笺)</h1>

<p align="center">
  <strong>Capture thoughts. Preserve context.</strong><br />
  Local-first knowledge capture plugin for Obsidian, powered by Rust &amp; WebAssembly.
</p>

## Features (V1)

- **Cross-paragraph highlighting without clutter**: Automatically wraps each selected paragraph, list item, or blockquote cleanly with Obsidian native `==highlight==` syntax without polluting source notes with `^block-id` markers by default.
- **Exact jump-back (`obsidian://jian`) + native links**: Default source link combines a native `[[file|title]]` link (preserving Backlinks, Graph View, and rename tracking) with an exact `obsidian://jian?...` W3C `TextQuoteSelector` jump link that scrolls to and highlights the exact cross-paragraph passage in both **Reading View** and **Live Preview / Source mode**.
- **Optional native Block ID mode**: Prefer zero-plugin-dependency `[[path#^a83f21|Source]]` links? Switch jump-back link style to `Native block ID` under **Advanced settings**.
- **Distraction-free highlight popover**: Never interrupts normal text selection or left-click editing. Appears as a compact 2-row popover only when right-clicking an existing highlight or immediately after running **Highlight selection**, with 1-click **Capture to daily note**, 1-click **Default target note**, and an inline quick-switch button for any other note.
- **Smart Daily Note integration**: Automatically follows Obsidian's core Daily Notes configuration (folder, date format, template) with optional overrides.
- **Customizable excerpt format with live preview**: Supports `{{content}}`, `{{source_link}}`, `{{file_link}}`, `{{excerpt_link}}`, `{{title}}`, `{{section}}`, `{{block_id}}`, `{{date}}`, `{{date:FORMAT}}`, `{{time}}`, `{{time:FORMAT}}` with automatic multi-paragraph indentation.
- **In-app release notes**: Shows a concise bilingual "What's new" summary once whenever Jian updates.
- **Desktop & Mobile (`isDesktopOnly: false`)**: Rust WebAssembly core is inlined into `main.js` with zero external files or network requests.

## Recommended Hotkey Setup

Per Obsidian Community Plugin guidelines, Jian does not hardcode a default hotkey. Open **Settings → Jian → Open hotkeys** (or **Settings → Hotkeys** and search `Jian`) and bind `Ctrl+Shift+H` (Windows/Linux) or `Cmd+Shift+H` (macOS) to **Capture highlight to daily note** (or **Highlight selection**).

## Development

### Prerequisites

- Rust (`rustup target add wasm32-unknown-unknown`)
- [`wasm-pack`](https://rustwasm.github.io/wasm-pack/installer/)
- Node.js 22+

### Commands

```bash
npm install
npm run build        # Builds jian-wasm, bundles inline WASM into main.js, syncs root manifests
npm run typecheck    # Strict TypeScript check
npm run lint         # ESLint + eslint-plugin-obsidianmd
npm test             # Runs Rust cargo test + Vitest unit & WASM integration tests
```

## License

[MIT](LICENSE)
