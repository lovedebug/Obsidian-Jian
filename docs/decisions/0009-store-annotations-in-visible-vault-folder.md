---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 将批注存放在库内可见目录（禁止 `.` 隐藏目录）

## Context and Problem Statement

批注数据需要在桌面端与移动端之间通过用户自选的同步方案（Obsidian Sync、iCloud Drive、Git、第三方网盘）可靠同步，并在停用或卸载插件后依然能让用户在双端直接浏览阅读。在 Obsidian 架构中，以 `.` 开头的隐藏目录（如 `.annotations/` 或 `.obsidian/plugins/jian/`）默认被 Obsidian Sync 排除在同步范围之外，在移动端文件树中不可见，且不被纳入标准 `Vault` 文件树（无 `TFile`、无 `Vault.on` 事件、无法调用 `FileManager.trashFile` 移入回收站）。
批注数据文件应存放在仓库内的哪一类目录路径下？

## Decision Drivers

* 原则 1：换机、坏盘或跨端同步时绝不能因同步服务默认排除隐藏目录而丢失用户批注，删除操作必须能进回收站兜底
* 原则 2 与原则 3：纯本地存储，桌面与移动端均能使用标准 Obsidian `Vault` API 读写监听，且停用插件后双端文件树直接可见可读
* 原则 8：安装、仅高亮或仅摘录时不应提前污染用户文件树，仅在实际产生批注时按需建目录

## Considered Options

* 强制使用库内可见目录（默认库根 `Annotations/`，首次保存批注时按需延迟创建，严禁任何含 `.` 开头隐藏目录段或库外路径）
* 存放在库根隐藏点目录（如 `.annotations/`）
* 存放在插件配置目录（`.obsidian/plugins/jian/`）或浏览器本地 IndexedDB

## Decision Outcome

Chosen option: "强制使用库内可见目录（默认库根 `Annotations/`，首次保存批注时按需延迟创建，严禁任何含 `.` 开头隐藏目录段或库外路径）", because 它使 Obsidian Sync、iCloud 与 Git 全部开箱零配置同步，停用插件后双端直接可见，并让所有文件操作统一享受标准 `Vault.process`、`Vault.on` 事件与回收站安全保护。

### Consequences

* Good, because 彻底消除隐藏目录在 Obsidian Sync 下静默漏传丢数据的致命隐患，无需维护脆弱的 `DataAdapter` 双后端与轮询
* Good, because 高级设置支持更改为库内其他可见相对路径，并在本机回读校验通过后自动安全迁移
* Bad, because 首次保存批注后左侧文件树会出现可见的 `Annotations/` 目录（不希望其出现在全局搜索或关系图谱的用户可在 Obsidian 原生“排除文件”中添加该目录，不影响任何同步服务）

### Confirmation

通过 [`crates/jian-core/src/annotation/path.rs`](../../crates/jian-core/src/annotation/path.rs) 路径校验测试与规格验收用例 `AC-18` 至 `AC-25` 验证：（1）仅高亮/摘录不建目录；（2）`.annotations`、`Notes/.hidden`、`../outside` 均被拒绝；（3）全部读写与删除仅调用标准 `Vault` 与 `FileManager.trashFile` API。

## Pros and Cons of the Options

### 强制使用库内可见目录（默认库根 `Annotations/`，首次保存批注时按需延迟创建，严禁任何含 `.` 开头隐藏目录段或库外路径）

* Good, because 所有主流同步工具 100% 默认覆盖，移动端停用插件后仍可直接在 Obsidian 内打开阅读
* Good, because 单一标准 `Vault` API 后端，具备完整的并发串行化、重命名/修改事件与回收站保护
* Bad, because 目录在文件树可见（通过按需延迟创建避免无批注用户的目录噪音）

### 存放在库根隐藏点目录（如 `.annotations/`）

* Good, because 左侧文件树默认不展示该目录
* Bad, because Obsidian Sync 默认忽略所有 `.` 开头目录导致跨端丢数据；移动端无外部文件管理器时停用插件即无法查看；无 `TFile` 与 `Vault.on` 事件，必须绕过 `Vault` 直接操作底层 `DataAdapter`

### 存放在插件配置目录（`.obsidian/plugins/jian/`）或浏览器本地 IndexedDB

* Good, because 完全与用户笔记目录物理隔离
* Bad, because 卸载插件、清理 WebView 缓存或未开启“同步插件设置”时用户创作的批注会永久丢失，严重违背原则 1

## More Information

* 目录校验与跨设备迁移保护细则见 [`docs/specs/annotations.md`](../specs/annotations.md)（`AC-18`–`AC-25`）
* 目录内部的文件划分与命名拓扑见 [ADR-0010](0010-group-annotations-into-flat-per-source-files.md)
