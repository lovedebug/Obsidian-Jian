<p align="center">
  <img src="https://raw.githubusercontent.com/lovedebug/Obsidian-Jian/main/docs/assets/jian-icon.png" alt="笺 (Jian)" width="112" />
</p>

<h1 align="center">笺（Jian）</h1>

<p align="center">
  <strong>留存灵感，保留出处。</strong><br />
  在 Obsidian 里阅读文章时，一键高亮并摘录到今日日记或指定笔记，随时点一下就能跳回原文精确位置。
</p>

<p align="center">
  <a href="https://github.com/lovedebug/Obsidian-Jian/blob/main/README.md">English</a> · <strong>简体中文</strong>
</p>

---

> **为什么叫「笺」？** “笺”（jiān）原指古人写批注、记心得所用的小幅信笺，也有“笺注”（依附原文、旁注己见）之意——让每一次阅读留下的灵感，都能回到原文出处。

## 它是做什么的？

当你在 Obsidian 里阅读剪藏文章、读书笔记或资料时，**笺（Jian）** 可以帮你顺手把好内容存下来：

- **支持跨段高亮**：不管选中一句话，还是跨好几段、列表、引用块，都能一次干净高亮，不破坏原文排版。
- **原文干干净净**：默认只在原文加上普通 `==高亮==`，不会到处塞入碍眼的 `^a83f21` 编号。
- **一键跳回原文**：每条摘录都会附带来源链接，点击「定位原文」就能直接打开原文章并定位到你当初划的那几段。
- **自动防重复**：同一段内容在当天不小心摘录两次，不会产生重复记录。
- **全场景可用**：编辑模式、阅读模式都支持；电脑端和手机端通用；界面语言自动跟随 Obsidian 切换中英文。

## 怎么用？

### 1. 绑定一个顺手的快捷键（推荐）

打开 **设置 → Jian → 打开快捷键设置**，把 `Ctrl + Shift + H`（Mac 为 `Cmd + Shift + H`）绑定到你喜欢的命令：

- **高亮并摘录到今日日记**：按一下，直接高亮原文并静默写入今日日记。
- **仅高亮选中内容**：按一下，高亮原文并在旁边弹出极简小菜单，让你选存到今日日记还是其他笔记。

### 2. 零打扰的快捷小弹框

平时划选文字复制、删改都不会弹窗打扰。只有在下面两种情况才会弹出极简菜单：

- **右键点击已有的高亮文字**；
- **执行「仅高亮选中内容」命令后**。

在弹框里：
- 点 **今日日记**，直接归档到今天的日记（自动跟随你的 Obsidian 内置日记设置）。
- 点 **指定笔记**，搜索并选择任意一篇笔记写入。
- 点右侧的 **图钉图标**，可以把常用笔记设为「默认笔记」，以后一点直达；随时点右侧的 **切换图标** 也能临时换别的笔记。

### 3. 写入后的效果

```markdown
## Reading Highlights

### AI Agent Architecture

- The ability to use tools effectively is a fundamental characteristic of an autonomous agent.

  Source: [[Clippings/AI Agent Architecture|AI Agent Architecture]] · [定位原文](<obsidian://jian?...>)
```

点击 **定位原文** 即可直接跳回原文高亮处；你还可以在 **设置 → Jian** 中自由修改归档标题和摘录排版模板，并实时预览效果。

## 如何安装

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

## 隐私与 WebAssembly 说明

笺（Jian）完全本地运行，**不发起任何网络请求**。插件内置的 WebAssembly 核心模块（`apps/obsidian-plugin/src/wasm-pkg/jian_wasm_bg.wasm`）由本仓库开源的 Rust 代码（[`crates/jian-core`](https://github.com/lovedebug/Obsidian-Jian/tree/main/crates/jian-core) 与 [`bindings/jian-wasm`](https://github.com/lovedebug/Obsidian-Jian/tree/main/bindings/jian-wasm)）直接编译而来并内联至 `main.js`，仅用于本地 Markdown 文本解析、跨段高亮与防重计算，任何人均可通过 `npm run build:all` 从源码本地复现。

## 开源协议

本项目采用 [MIT + No Capture License (MITNC-1.1)](https://github.com/lovedebug/Obsidian-Jian/blob/main/LICENSE) 协议。
