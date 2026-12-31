---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 用标准 Markdown 协议链接承载批注元数据（零 HTML 注释）

## Context and Problem Statement

每份 `*.jian.md` 批注文件（[ADR-0010](0010-group-annotations-into-flat-per-source-files.md)）既要能被用户在 Obsidian 编辑/实时预览/阅读视图下直接当作清爽的原生 Markdown 笔记阅读（包括停用插件后），又必须无损持久化选段 `sid`、前后文 `prefix`/`suffix`、反向摘录表 `excerpts`、失效/归档标记以及每条批注的 `note` ID、创建与更新时间戳和含多段落/嵌套列表/围栏代码块的正文。若在正文中嵌入 `<!-- jian:{...} -->` HTML 注释，Obsidian 编辑与实时预览视图下会裸露刺眼的源码注释块，且当用户批注正文自身包含 `-->` 时还会引发转义歧义。
我们应在 `*.jian.md` 内部采用何种机制同时承载人类可读正文与结构化机器元数据？

## Decision Drivers

* 原则 1：支持任意包含多段落、列表、特殊符号（`|`、`-->`）及含伪标题围栏代码块的批注正文 100% 无损往返解析
* 停用插件后或直接在 Obsidian 编辑器打开 `*.jian.md` 时，界面应零 HTML 注释源码噪点、直接呈现干净的原生格式与可点击跳转链接
* 元数据编码需复用现有协议基础设施，不引入额外的重型解析库依赖

## Considered Options

* YAML frontmatter 协议头配合挂载在标准 Markdown 链接上的 `obsidian://jian` URI 查询参数（零 HTML 注释）
* 在每个选段与批注块旁插入 `<!-- jian:{...} -->` 隐藏 JSON HTML 注释
* 使用纯 JSON / JSONL 格式存储批注文件（放弃原生 Markdown 阅读体验）
* 将全部选段与批注正文塞入顶部巨型 YAML frontmatter 数组中

## Decision Outcome

Chosen option: "YAML frontmatter 协议头配合挂载在标准 Markdown 链接上的 `obsidian://jian` URI 查询参数（零 HTML 注释）", because 它将机器元数据自然隐藏在 Obsidian 原生渲染为清爽紧凑链接的 `[↗](<obsidian://jian?...>)` 与时间戳链接中，彻底消除了编辑视图下的 HTML 注释噪点与 `-->` 转义冲突，同时赋予链接原生点击直达原文与批注气泡的交互能力。

### Consequences

* Good, because Live Preview 与阅读视图下只看到干净的引文与可点击的时间戳/跳转图标，无任何裸露 JSON 注释，且代码块追踪保证任意复杂 Markdown 正文无损往返
* Good, because 直接复用 `jian-core` 已有的 `obsidian://jian` URI 百分号编解码器，零新增第三方 crate 依赖
* Bad, because 用户在源码模式下手改 `*.jian.md` 若误删选段跳转链接或时间戳链接会破坏该条元数据（需通过监听文件修改给出温和的撤销提示，绝不静默覆写用户内容）

### Confirmation

通过 [`crates/jian-core/src/annotation/format.rs`](../../crates/jian-core/src/annotation/format.rs) 往返解析测试与 [`annotation-format-and-ui.test.ts`](../../tests/integration/annotation-format-and-ui.test.ts)（`P1-INV-2`、`P1-INV-3`）验证：序列化产物不含 `<!--`，含多段落、嵌套列表、`-->` 与伪标题围栏代码块的文档经 `serialize -> parse` 往返 100% 一致；手改损坏文件返回结构化错误而不静默丢弃。

## Pros and Cons of the Options

### YAML frontmatter 协议头配合挂载在标准 Markdown 链接上的 `obsidian://jian` URI 查询参数（零 HTML 注释）

文件顶部 frontmatter 仅存 `jian_annotation_version`、`source_path`、`source_tag`；选段级与批注级元数据百分号编码于标准 Markdown 链接的 `obsidian://jian?...` URI 参数内。

* Good, because 兼具原生 Markdown 视觉美感、可点击跳转交互与百分号编码的零转义歧义安全性
* Bad, because 切换到纯 Source Mode 查看原始文本时，链接括号内的 URI 字符串较长

### 在每个选段与批注块旁插入 `<!-- jian:{...} -->` 隐藏 JSON HTML 注释

* Good, because JSON 字段拼装直观
* Bad, because Obsidian Live Preview 在光标靠近或编辑时会直接展开大段 `<!-- jian:... -->` 乱码式源码，视觉干扰极强，且正文含 `-->` 时需额外转义

### 使用纯 JSON / JSONL 格式存储批注文件（放弃原生 Markdown 阅读体验）

* Good, because 机器序列化最简单
* Bad, because 停用插件后用户在 Obsidian 内无法直接作为格式化富文本笔记阅读，违背本地 Markdown 资产可读性初衷

### 将全部选段与批注正文塞入顶部巨型 YAML frontmatter 数组中

* Good, because 正文区可留空
* Bad, because 多行 Markdown 与代码块在 YAML 缩进字符串中极易损坏且无法利用 Obsidian 原生 Markdown 渲染引擎展示

## More Information

* 现行具体的行级 Markdown 排版语法（Scheme A：`> [!quote]` Callout 选段卡片 + 顶层 `######` 时间戳标题）定义于 [`docs/specs/annotations.md`](../specs/annotations.md)
