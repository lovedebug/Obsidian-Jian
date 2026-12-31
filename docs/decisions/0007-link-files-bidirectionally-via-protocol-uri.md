---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 通过 `obsidian://jian` 身份参数与反向表维持跨文件双向关联

## Context and Problem Statement

源笔记中的选段（`sid`）、目标笔记中的摘录（`eid`）与批注文件中的批注（`note`）分散在不同文件中（[ADR-0003](0003-decouple-selection-excerpt-annotation-ids.md)）。在真实使用中，目标摘录笔记可能在 Obsidian 未启动的离线状态下改名且被用户手改正文；用户也可能使用省略了协议链接的自定义摘录模板（或开启 `block-id` 模式），或者在不创建任何批注文件的情况下仅使用普通摘录回跳。同时，摘录段落末尾唯一的 Obsidian `^block-id` 槽位必须留给用户自己使用。
我们应通过何种跨文件引用载体来持久化并自愈选段、摘录与批注之间的关联？

## Decision Drivers

* 原则 5（延伸至目标笔记）：不在用户摘录正文中插入 `<!-- ... -->` HTML 注释，也不抢占段落末尾唯一的 `^block-id` 槽位
* 原则 1：目标笔记离线重命名配合正文手改后仍能恢复关联；无批注文件时普通摘录链接必须自包含可跳转
* 必须向后兼容无 `sid`/`eid` 参数的既有 `obsidian://jian` 链接，并兜底自定义无协议链接模板

## Considered Options

* 在 `obsidian://jian` 协议查询参数中内嵌 `sid` / `eid` / `note`，并与批注文件内的反向摘录引用表双向协同
* 在目标笔记每条摘录末尾追加专用 `^jian-id` 块标识符或隐藏 HTML 注释
* 仅在批注文件内单向记录目标笔记路径与引文文本线索，不在摘录协议链接中写入身份参数

## Decision Outcome

Chosen option: "在 `obsidian://jian` 协议查询参数中内嵌 `sid` / `eid` / `note`，并与批注文件内的反向摘录引用表双向协同", because 它在不向用户可见正文与块 ID 槽位添加任何噪音的前提下，同时实现了 O(1) 选段定位、无批注自包含回退、无协议链接模板反向兜底以及离线改名后的路径自动自愈。

### Consequences

* Good, because 用户笔记可见文本零新增标记，保留 `file + quote` 参数使未建批注或删掉批注文件后的摘录依然能独立跳回原文
* Good, because 在线改名由 `Vault.on('rename')` 实时同步路径，离线错过改名事件时只需打开该摘录笔记即可凭 URI 中的 `sid` 与 `eid` 自动修复反向表路径
* Bad, because `obsidian://jian` 的参数键名成为持久化在用户库中的长期公共协议契约，后续只能向后兼容扩展；用户手动复制摘录块会产生重复 `eid`，需结合目标路径识别隔离

### Confirmation

通过规格验收用例 `AC-26`、`P1-INV-6` 与 [`annotation-phase1.test.ts`](../../tests/integration/annotation-phase1.test.ts) 验证：（1）离线改名并手改摘录文字后打开笔记可凭 `sid`/`eid` 恢复批注展示并修复反向路径；（2）`block-id` 或无协议链接模板下由反向表兜底恢复关联；（3）无 `sid`/`eid` 的旧链接 100% 兼容跳转。

## Pros and Cons of the Options

### 在 `obsidian://jian` 协议查询参数中内嵌 `sid` / `eid` / `note`，并与批注文件内的反向摘录引用表双向协同

插件固定注册 `obsidian://jian` 协议处理器；正向靠摘录链接 URI 参数指向 `sid`/`eid`，反向靠 `*.jian.md` 选段记录已关联 `excerpts` 列表。

* Good, because 正反向互为冗余备份，任何一端单独受限（如自定义模板省去链接，或目标文件离线改名）都不会永久断链
* Good, because 点击带 `sid` 的回跳链接优先按选段身份精准定位，不会误跳同篇另一处相同句子
* Bad, because 需同时维护 URI 编解码与反向表同步逻辑

### 在目标笔记每条摘录末尾追加专用 `^jian-id` 块标识符或隐藏 HTML 注释

* Good, because 在单文件内即可直观扫描摘录身份
* Bad, because Obsidian 每段仅允许一个 `^block-id`，占用后用户无法自己块引用该条摘录；HTML 注释在编辑模式下破坏阅读体验

### 仅在批注文件内单向记录目标笔记路径与引文文本线索，不在摘录协议链接中写入身份参数

* Good, because 无需扩展 `obsidian://jian` 参数结构
* Bad, because 一旦用户在外部文件管理器或另一台离线设备重命名了目标摘录笔记并顺手编辑了摘录文字，单向路径与文本线索同时失效，关联永久无法自愈

## More Information

* 协议 URI 编解码实现见 [`crates/jian-core/src/lib.rs`](../../crates/jian-core/src/lib.rs) 与 [`protocol-service.ts`](../../apps/obsidian-plugin/src/services/protocol-service.ts)
