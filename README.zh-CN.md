<p align="center">
  <img src="https://raw.githubusercontent.com/lovedebug/Obsidian-Jian/main/docs/assets/jian-icon.png" alt="笺 (Jian)" width="112" />
</p>

<h1 align="center">笺（Jian）</h1>

<p align="center">
  <strong>留存灵感，保留出处。</strong><br />
  本地优先的 Obsidian 高亮、摘录与批注插件——让每一次阅读的思考都有处安放，一键直达原文精确位置。
</p>

<p align="center">
  <a href="https://github.com/lovedebug/Obsidian-Jian/blob/main/README.md">English</a> · <strong>简体中文</strong>
</p>

---

> **为什么叫「笺」？** “笺”（jiān）原指古人写批注、记心得所用的小幅信笺，也有“笺注”（依附原文、旁注己见）之意——让每一次阅读留下的灵感，都能回到原文出处。

## ✨ 核心功能

### 🖍️ 高亮与结构化摘录
- **跨段落一键高亮**：无论是单句话，还是跨多段、列表、引用块，都能一次干净包裹 `==高亮==`，不破坏原文 Markdown 结构。
- **原文干干净净**：默认只在原文写入原生 `==高亮==`，不塞入杂乱的 `^a83f21` 块 ID（设置页也提供可选的原生 `^block-id` 锚定模式）。
- **精准回跳原文**：每条摘录自带精简 `↗` 回链（基于 W3C `TextQuoteSelector` 与 `obsidian://jian` 协议），点击直接打开原文并滚动定位到对应段落。
- **智能日记与任意目标笔记**：自动跟随 Obsidian 内置日记设置，支持将常用笔记设为**默认目标笔记**一键归档，并在同分区内自动防重。
- **3 套摘录预设 + 自定义模板**：内置 **极简行尾**、**引用块**、**Callout 卡片**（支持 `{{section_link}}` 章节回链），并支持自定义模板；设置页提供 **`[预览 | 源码]`** 实时真实渲染效果切换。

### 📝 本地优先批注系统（`*.jian.md`）
- **多条 Markdown 批注**：支持为任意高亮添加多条独立批注，完整保留多段落、有序/无序列表与围栏代码块。
- **一高亮一原生 Callout 卡片**：批注集中保存在 `Annotations/<笔记名>.jian.md`，采用无 HTML 注释的原生 `> [!quote]` 卡片 + 紧凑列表（`> - <批注> · [MM-DD HH:mm](<...>)`）排版，高亮归属清晰分明，桌面端与移动端阅读同样美观。
- **桌面端可拖动批注浮层**：点击高亮或摘录旁的批注微标，即可在原地打开可拖动线程卡片，随时浏览、新增、编辑或删除全部历史批注，无需打断阅读心流。
- **移动端直连原生编辑器**：在 iOS / Android 上新建批注时，自动创建占位项并跳转至 Obsidian 原生编辑器对应行，告别小键盘遮挡，流畅输入 Markdown。
- **跨笔记批注联动**：写入日记或目标笔记的摘录旁同样自动显示实时批注数量微标，点击即可跨文件打开该高亮的全部批注。
- **3 种批注微标样式**：可在设置中自由切换 **居中柔和胶囊**（默认）、**极简圆章**、**融入文字** 三种外观。

### ⚡ 性能与全平台支持
- **内联 Rust / WebAssembly 核心**：底层解析、单次扫描批量选段重定位（Batch Relocation）与高亮计算由 Rust（`jian-core` + `jian-wasm`）编译并内联至 `main.js`，零 Node.js 依赖（`isDesktopOnly: false`）。
- **原生 CodeMirror 6 行内微标**：实时预览模式使用 CM6 `Decoration.widget` 直接在文本流内渲染微标，绝不遮挡正文、绝不随滚动/缩放/全屏漂移。
- **全场景通用**：同时支持编辑/实时预览与阅读视图，桌面端与移动端通用，界面语言自动跟随 Obsidian 切换中英文。

---

## 🚀 使用指南

### 1. 绑定顺手的快捷键（推荐）

打开 **设置 → Jian → 打开快捷键设置**，将 `Ctrl + Shift + H`（Mac 为 `Cmd + Shift + H`）绑定到常用命令：

- **高亮并摘录到今日日记**：按一下，直接高亮原文并静默归档到今日日记。
- **仅高亮选中内容**：按一下，高亮原文并在旁边弹出极简快捷菜单。
- **添加批注**：直接为选中内容（或光标所在高亮）添加批注。

### 2. 零打扰的快捷弹框与右键菜单

平时划选文字复制、编辑不会弹出任何遮挡菜单。只有在以下场景才会触发：

- **右键点击选中文本或已有高亮**（编辑视图与阅读视图均支持）；
- **执行「仅高亮选中内容」命令后**。

在弹框 / 右键菜单中可以一键完成：
- **今日日记** / **指定笔记**（点右侧图钉可设为「默认笔记」，一点直达）；
- **添加 / 查看批注**；
- **取消高亮**（保留批注）或 **取消高亮并删除批注**。

### 3. 实际排版效果

#### 日记 / 目标笔记中的摘录（默认极简行尾预设）

```markdown
## Reading Highlights

### AI Agent Architecture

- The ability to use tools effectively is a fundamental characteristic of an autonomous agent. [↗](<obsidian://jian?...>)
```

*（喜欢引用块或 Callout 卡片？在 **设置 → Jian** 一键切换预设并实时预览。）*

#### 批注文档（`Annotations/AI Agent Architecture.jian.md`）

```markdown
---
jian_annotation_version: 1
source_path: Clippings/AI Agent Architecture.md
source_tag: k7m2
---

> [!quote] The ability to use tools effectively is a fundamental characteristic of an autonomous agent. [↗](<obsidian://jian?...>)
> - 这是区分普通对话模型与 Agent 闭环的核心特征。 · [12-31 12:20](<obsidian://jian?note=...>)
> - 下周结合工具调用评测集进一步验证。 · [12-31 12:25](<obsidian://jian?note=...>)
```

点击卡片右上角 `↗` 或任意一条批注后的时间戳链接，均可直接跳回原文高亮处并打开批注线程。

---

## 📦 如何安装

### 方式一：从 Obsidian 社区插件商店安装（推荐）

1. 直接访问 [Obsidian 插件商店 — Jian](https://community.obsidian.md/plugins/jian)，或在 Obsidian 中打开 **设置 → 第三方插件 → 浏览**，搜索 **Jian**。
2. 点击 **安装**，然后 **启用** 即可。

### 方式二：通过 GitHub Release 手动安装

1. 前往 [GitHub Releases](https://github.com/lovedebug/Obsidian-Jian/releases/latest) 下载最新版本的 `main.js`、`manifest.json`、`styles.css` 三个文件。
2. 将它们放到你的库目录：`<你的 Vault>/.obsidian/plugins/jian/`。
3. 重启 Obsidian，在 **设置 → 第三方插件** 中启用 **Jian** 即可。

### 方式三：通过 BRAT 安装

1. 在 Obsidian 社区插件市场安装 **BRAT**。
2. 在 BRAT 中添加测试仓库：`lovedebug/Obsidian-Jian`。

---

## 🔒 隐私与 WebAssembly 说明

笺（Jian）100% 本地运行，**不发起任何网络请求**。插件内置的 WebAssembly 核心模块（`apps/obsidian-plugin/src/wasm-pkg/jian_wasm_bg.wasm`）由本仓库开源的 Rust 代码（[`crates/jian-core`](https://github.com/lovedebug/Obsidian-Jian/tree/main/crates/jian-core) 与 [`bindings/jian-wasm`](https://github.com/lovedebug/Obsidian-Jian/tree/main/bindings/jian-wasm)）直接编译而来并内联至 `main.js`，仅用于本地 Markdown 解析、批量重定位、跨段高亮与防重计算，任何人均可通过 `npm run build:all` 从源码本地复现。

## 📄 开源协议

本项目采用 [MIT + No Capture License (MITNC-1.1)](https://github.com/lovedebug/Obsidian-Jian/blob/main/LICENSE) 协议。
