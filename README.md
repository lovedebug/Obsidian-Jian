<p align="center">
  <img src="https://raw.githubusercontent.com/lovedebug/Obsidian-Jian/main/docs/assets/jian-icon.png" alt="Jian (笺)" width="112" />
</p>

<h1 align="center">Jian (笺)</h1>

<p align="center">
  <strong>Capture thoughts. Preserve context.</strong><br />
  Highlight passages while reading in Obsidian and save them to your daily note or any note—with a one-click link back to the exact spot.
</p>

<p align="center">
  <strong>English</strong> · <a href="https://github.com/lovedebug/Obsidian-Jian/blob/main/README.zh-CN.md">简体中文</a>
</p>

---

> **Why "Jian (笺)"?** In Chinese, *Jiān* (笺) refers to fine note paper and classical marginalia (*笺注*)—notes written alongside a source text to capture insights while keeping the original context intact.

## What It Does

When you read articles, clippings, or books in Obsidian, **Jian** lets you turn any selected text into a highlight and collect it in one place:

- **Highlight across paragraphs**: Select a single sentence or several paragraphs at once—lists and quotes included. Jian highlights each part cleanly without breaking your formatting.
- **Keep original notes clean**: Only adds standard `==highlights==` to your source note—no messy `^a83f21` codes appended everywhere.
- **Jump right back to the source**: Every saved excerpt includes a link back to the original note, scrolling straight to the exact passage you highlighted.
- **No duplicates**: Capturing the same passage twice into the same note won't create duplicate copies.
- **Works everywhere**: Supports both Editing and Reading modes, on Desktop and Mobile, with automatic English and Chinese interface switching.

## How to Use

### 1. Set a Shortcut Key (Recommended)

Open **Settings → Jian → Open hotkeys**, then bind `Ctrl + Shift + H` (or `Cmd + Shift + H` on Mac) to whichever style you prefer:

- **Capture highlight to daily note** — one press highlights the text and saves it straight to today's daily note.
- **Highlight selection** — highlights the text and pops up a small menu so you can pick **Daily note** or another note.

### 2. Use the Quick Popover

To keep normal editing and copying distraction-free, Jian's small capture menu only appears when you:

- **Right-click an existing highlight**, or
- **Run the "Highlight selection" command**.

Inside the menu:
- Click **Daily note** to append to today's daily note.
- Click **Choose note** to pick any note in your vault.
- Click the **pin icon** on the right to set a **Default target note** for one-click saving (and click the **switch icon** anytime to pick a different note).

### 3. What Your Daily Note Looks Like

```markdown
## Reading Highlights

### AI Agent Architecture

- The ability to use tools effectively is a fundamental characteristic of an autonomous agent.

  Source: [[Clippings/AI Agent Architecture|AI Agent Architecture]] · [Locate](<obsidian://jian?...>)
```

Click **Locate** to jump directly back to the exact highlighted passage. You can customize the heading and excerpt format anytime in **Settings → Jian**.

## Installation

### From Obsidian Community Plugins (Recommended)

1. Open [Jian on Obsidian Community Plugins](https://community.obsidian.md/plugins/jian), or go to **Settings → Community plugins → Browse** inside Obsidian and search for **Jian**.
2. Click **Install**, then **Enable**.

### From GitHub Releases (Manual Install)

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/lovedebug/Obsidian-Jian/releases/latest).
2. Copy all three files into `<Your Vault>/.obsidian/plugins/jian/`.
3. Restart Obsidian and enable **Jian** under **Settings → Community plugins**.

### Using BRAT

1. Install the **BRAT** plugin from Obsidian Community Plugins.
2. Add beta plugin repository: `lovedebug/Obsidian-Jian`.

## Privacy & WebAssembly

Jian is 100% local-first and makes **zero network requests**. Its core Markdown parsing and highlighting engine (`apps/obsidian-plugin/src/wasm-pkg/jian_wasm_bg.wasm`) is compiled directly from the open-source Rust crates in this repository ([`crates/jian-core`](https://github.com/lovedebug/Obsidian-Jian/tree/main/crates/jian-core) and [`bindings/jian-wasm`](https://github.com/lovedebug/Obsidian-Jian/tree/main/bindings/jian-wasm)) and inlined into `main.js`. Anyone can reproduce it from source with `npm run build:all`.

## License

Licensed under the [MIT + No Capture License (MITNC-1.1)](https://github.com/lovedebug/Obsidian-Jian/blob/main/LICENSE).
