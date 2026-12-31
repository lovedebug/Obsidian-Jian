---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 无跨文件事务下按数据价值顺序写入并在回调内局部合并

## Context and Problem Statement

Obsidian 的 `Vault` API 仅提供针对单个文件的原子读改写原语（`Vault.process`），不提供跨多份文件的原子事务。而 Jian 的常规摘录需跨 2 份文件（目标笔记 + 源笔记高亮），批注并摘录最多需跨 3 份文件（`*.jian.md` 批注文件 + 源笔记补高亮 + 目标笔记写摘录）。在任意两步之间都可能发生 I/O 报错、外部同步并发修改甚至进程退出；若用异步等待前预计算的整篇文本直接覆盖写入，还会静默冲掉并发手改。
在缺乏跨文件原子事务的宿主环境中，我们应如何编排多文件写入顺序、并发合并与失败恢复？

## Decision Drivers

* 原则 1：用户刚输入的原创批注与手改内容绝不能丢，也不能用过期快照覆盖外部并发修改；写不完整时需尽力回滚或安全保留可幂等重试的状态
* 原则 3：仅使用跨桌面与移动端通用的标准 `Vault` / `Editor` API，避免引入易引发同步冲突的复杂持久化事务日志文件

## Considered Options

* 按数据价值分级顺序写入（原创批注优先落盘；常规摘录先目标后源并失败补偿），利用同步 WASM 在 `Vault.process` 回调内基于最新磁盘文本局部合并，并在失败时保留输入按 ID 幂等重试
* 先修改源笔记写入高亮，最后再落盘批注文件或目标摘录笔记
* 引入独立的持久化预写操作日志（WAL 状态机文件）记录跨文件事务并在重启后自动重放

## Decision Outcome

Chosen option: "按数据价值分级顺序写入（原创批注优先落盘；常规摘录先目标后源并失败补偿），利用同步 WASM 在 `Vault.process` 回调内基于最新磁盘文本局部合并，并在失败时保留输入按 ID 幂等重试", because 它在不引入额外 WAL 状态损坏面与同步冲突的前提下，确保不可再生的用户原创输入最先安全落盘、杜绝过期全文快照覆盖并发修改，并使错误重试严格幂等。

### Consequences

* Good, because 常规读写异常与并发同步场景下既不丢失编辑器内的批注草稿，也不覆盖磁盘上的外部手改，重试至多产生一次目标摘录
* Good, because 已高亮选段仅添加/修改批注时收敛为单文件 `Vault.process`，彻底消除跨文件不一致窗口
* Bad, because 若在多文件写入的几十毫秒夹缝间遭遇极端进程强杀或断电，可能留下“批注已落盘但源高亮或目标摘录尚未补写”的中间态（正文不丢，需后续手动补高亮或重新摘录）

### Confirmation

通过 [`capture-service.ts`](../../apps/obsidian-plugin/src/services/capture-service.ts)、[`annotation-write-service.ts`](../../apps/obsidian-plugin/src/services/annotation-write-service.ts) 与规格验收用例 `C3`、`AC-06`、`AC-19`、`P2-AC-04` 验证：（1）常规摘录源写入失败时回滚目标变更；（2）`Vault.process` 期间注入并发磁盘手改不被覆盖；（3）第 3 步失败后按同一 `eid` 重试不产生重复摘录。

## Pros and Cons of the Options

### 按数据价值分级顺序写入（原创批注优先落盘；常规摘录先目标后源并失败补偿），利用同步 WASM 在 `Vault.process` 回调内基于最新磁盘文本局部合并，并在失败时保留输入按 ID 幂等重试

依托同步预热的内嵌 WASM（[ADR-0002](0002-inline-wasm-with-sync-init.md)），在 `Vault.process(file, (latest) => ...)` 同步回调中即时计算合并文本。

* Good, because 充分利用了 Obsidian 单文件串行锁与同步 WASM 的组合优势，零额外状态文件
* Good, because 失败不关弹窗、不丢输入，结合 `sid`/`eid` 去重（[ADR-0008](0008-deduplicate-excerpts-by-selection-per-section.md)）实现安全一键重试
* Bad, because 不承诺跨进程强杀的自动后台重放

### 先修改源笔记写入高亮，最后再落盘批注文件或目标摘录笔记

* Good, because 直观贴近“先标重点再记笔记”的顺序
* Bad, because 若后续目标或批注落盘失败，源笔记已留下孤立高亮，且最宝贵的用户长段批注尚未持久化，风险倒置

### 引入独立的持久化预写操作日志（WAL 状态机文件）记录跨文件事务并在重启后自动重放

* Good, because 理论上可在进程闪退重启后自动检测并补完剩余步骤
* Bad, because 若 WAL 存于 `data.json` 或库内，多端同步会导致另一台设备误重放或配置冲突；若存于 `localStorage`，清缓存即失效且状态机恢复交互极重

## More Information

* 进程强杀窗口的后续可选演进方案单独追踪于 [`docs/issues/annotation-crash-recovery-log.md`](../issues/annotation-crash-recovery-log.md)，仅在真实移动端观测到高频强杀半完成反馈时再触发重评
