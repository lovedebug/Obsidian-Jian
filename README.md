<p align="center">
  <img src="https://raw.githubusercontent.com/lovedebug/Obsidian-Jian/main/docs/assets/jian-icon.png" alt="Jian (笺)" width="112" />
</p>

<h1 align="center">Jian (笺)</h1>

<p align="center">
  <strong>Capture thoughts. Preserve context.</strong><br />
  Local-first highlighting, structured excerpts, and marginalia annotations for Obsidian—with exact two-way jump-back links.
</p>

<p align="center">
  <strong>English</strong> · <a href="https://github.com/lovedebug/Obsidian-Jian/blob/main/README.zh-CN.md">简体中文</a>
</p>

---

> **Why "Jian (笺)"?** In Chinese, *Jiān* (笺) refers to fine note paper and classical marginalia (*笺注*)—notes written alongside a source text to capture insights while keeping the original context intact.

## ✨ Features

### 🖍️ Highlight & Capture
- **Cross-paragraph highlighting**: Select a single phrase, multiple paragraphs, lists, or blockquotes at once. Jian wraps each block cleanly with standard `==highlights==` without breaking Markdown structure.
- **Clean source notes by default**: Writes only `==highlights==`—no cluttered `^a83f21` block IDs scattered through your reading notes (optional native `^block-id` mode is also available in Settings).
- **Exact source jump-back**: Every excerpt includes a compact `↗` link powered by W3C `TextQuoteSelector` (`obsidian://jian?...`), scrolling straight back to the exact highlighted passage.
- **Smart Daily Note & any target note**: Automatically follows Obsidian's built-in Daily Notes settings, supports pinning a **Default target note** for one-click capture, and prevents duplicate excerpts within the same section.
- **3 Excerpt Presets + Custom Templates**: Choose from **Minimal inline**, **Blockquote**, or **Callout card** (with `{{section_link}}` support), or write your own template with a real-rendered **`[Preview | Source]`** toggle in Settings.

### 📝 Local-First Annotations (`*.jian.md`)
- **Multi-note Markdown marginalia**: Attach multiple notes—supporting multi-paragraph prose, nested lists, and fenced code blocks—to any highlight.
- **Clean Callout-card storage**: Annotations are stored in `Annotations/<Note Name>.jian.md` as comment-free, **one-highlight-per-Callout cards** (`> [!quote]`) with compact timestamped bullets (`> - <note> · [MM-DD HH:mm](<...>)`) and two-way links back to the source passage.
- **Draggable desktop thread popover**: Click any annotation badge beside a highlight or excerpt to view, add, edit, or delete notes inline in a draggable floating card without leaving your note.
- **Native mobile editing**: On iOS and Android, creating a new annotation jumps straight into Obsidian's native Markdown editor at the exact note line for effortless mobile typing.
- **Cross-note badge linking**: Excerpts saved to your Daily Note or target notes automatically show live annotation count badges so you can open the full annotation thread from anywhere.
- **3 Badge styles**: Switch between **Soft pill** (default), **Minimal dot**, or **Inline text** in Settings.

### ⚡ Performance & Cross-Platform
- **Inlined Rust / WebAssembly core**: Single-pass batch relocation and Markdown parsing compiled from Rust (`jian-core` + `jian-wasm`), zero Node.js dependencies (`isDesktopOnly: false`).
- **Native CodeMirror 6 inline badges**: Live Preview badges render as native CM6 `Decoration.widget` elements in the text flow—zero text overlap, zero scroll jitter, and zero fullscreen/resize drift.
- **Works everywhere**: Supports Editing / Live Preview and Reading View on Desktop and Mobile, with automatic English and Chinese UI switching.

---

## 🚀 How to Use

### 1. Bind a Shortcut Key (Recommended)

Open **Settings → Jian → Open hotkeys**, then bind `Ctrl + Shift + H` (or `Cmd + Shift + H` on Mac) to your preferred workflow:

- **Capture highlight to daily note** — highlights the selection and saves it straight to today's daily note.
- **Highlight selection** — highlights the selection and opens the compact action popover.
- **Add annotation** — highlights (if needed) and immediately opens the annotation input.

### 2. Distraction-Free Popover & Context Menu

Normal text selection and copying stay 100% uncluttered. Jian's action menu appears only when you:

- **Right-click a selection or existing highlight** (available in both Editing and Reading View), or
- **Run the "Highlight selection" command**.

From the menu you can:
- **Daily note** / **Choose note** (or pin a **Default target note** for one-click capture);
- **Add / view annotations** on the highlight;
- **Remove highlight** (keep annotations) or **Remove highlight & delete annotations**.

### 3. What Your Notes Look Like

#### Excerpt in Daily Note / Target Note (Default Preset)

```markdown
## Reading Highlights

### AI Agent Architecture

- The ability to use tools effectively is a fundamental characteristic of an autonomous agent. [↗](<obsidian://jian?...>)
```

*(Prefer Blockquote or Callout card style? Switch presets with one click in **Settings → Jian** and preview live.)*

#### Annotation Document (`Annotations/AI Agent Architecture.jian.md`)

```markdown
---
jian_annotation_version: 1
source_path: Clippings/AI Agent Architecture.md
source_tag: k7m2
---

> [!quote] The ability to use tools effectively is a fundamental characteristic of an autonomous agent. [↗](<obsidian://jian?...>)
> - Key distinction between a chatbot and an agentic loop. · [12-31 12:20](<obsidian://jian?note=...>)
> - Follow up with tool-use benchmarks next week. · [12-31 12:25](<obsidian://jian?note=...>)
```

Click `↗` or any timestamp link to jump straight back to the source passage and open its annotation thread.

---

## 📦 Installation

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

---

## 🔒 Privacy & WebAssembly

Jian is 100% local-first and makes **zero network requests**. Its core Markdown parsing, batch relocation, and highlighting engine (`apps/obsidian-plugin/src/wasm-pkg/jian_wasm_bg.wasm`) is compiled directly from the open-source Rust crates in this repository ([`crates/jian-core`](https://github.com/lovedebug/Obsidian-Jian/tree/main/crates/jian-core) and [`bindings/jian-wasm`](https://github.com/lovedebug/Obsidian-Jian/tree/main/bindings/jian-wasm)) and inlined into `main.js`. Anyone can reproduce it from source with `npm run build:all`.

## 📄 License

Licensed under the [MIT + No Capture License (MITNC-1.1)](https://github.com/lovedebug/Obsidian-Jian/blob/main/LICENSE).
