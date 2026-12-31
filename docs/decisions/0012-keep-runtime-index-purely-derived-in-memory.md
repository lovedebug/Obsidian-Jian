---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 运行时采用零独有状态的纯内存可重建派生索引

## Context and Problem Statement

渲染原文与摘录处的批注微角标、点击协议链接跳转、检测重复 `eid` 以及聚合多端离线并发首次建档产生的同源双 `*.jian.md` 文件，都需要高频按 `source_path`、`sid`、`eid` 和 `note` ID 进行 O(1) 查询。与此同时，用户随时可能清空本地缓存、重装插件或将 Markdown 笔记库同步到一台全新设备上。
运行时查询索引与磁盘持久化文件之间应保持何种权威性关系，首版应采用何种索引存储策略？

## Decision Drivers

* 原则 1 与原则 2：换机、清缓存或卸载重装绝不能丢失任何批注正文或关联关系；全部数据留在本地
* 在真实测量证明存在冷启动瓶颈之前，遵循实证原则避免引入跨端时钟漂移、`mtime` 缓存失效与二级缓存损坏等过早优化复杂度
* 多端离线并发建档产生同 `source_path` 的两份 `*.jian.md` 时，必须无损展示全部批注且不得后台静默删改同步文件

## Considered Options

* 权威状态 100% 驻留库内 Markdown，运行时采用零独有数据的纯内存可重建索引（支持同源多文件读时无损聚合）
* 首版即在 `.obsidian/plugins/jian/` 或 IndexedDB 中维护持久化二级索引缓存文件
* 以本地嵌入式数据库（SQLite / IndexedDB）作为批注关联关系的主存储

## Decision Outcome

Chosen option: "权威状态 100% 驻留库内 Markdown，运行时采用零独有数据的纯内存可重建索引（支持同源多文件读时无损聚合）", because 它从架构上根除了“缓存失效或换机导致关联丢失”的可能性，单层扫描复杂度仅与有批注的源笔记数成正比，并在多端并发建档冲突时确保零数据静默覆盖。

### Consequences

* Good, because 任意时刻清空内存或在新设备同步完 Markdown 文件后重建索引，所得选段、摘录关联、批注与冲突状态 100% 一致
* Good, because 启动只需单层列举 `Annotations/*.jian.md`，无需全库扫描成千上万篇无批注的普通笔记；运行期通过 `Vault` 事件单文件增量更新
* Bad, because 插件每次冷启动需要读取并解析现有的 `*.jian.md` 文件；在初次构建完成前，任何清理操作不得将“未查到索引”视为零引用

### Confirmation

通过 [`annotation-index.ts`](../../apps/obsidian-plugin/src/services/annotation-index.ts) 与规格验收用例 `AC-05`、`AC-24`、`P1-INV-5`（含 500/5000 条基准测试 [`annotation-phase3.test.ts`](../../tests/integration/annotation-phase3.test.ts)）验证：销毁并重建 `AnnotationIndex` 后所有查询结果与合并前双文件聚合视图逐项完全一致。

## Pros and Cons of the Options

### 权威状态 100% 驻留库内 Markdown，运行时采用零独有数据的纯内存可重建索引（支持同源多文件读时无损聚合）

* Good, because 零缓存一致性 Bug，零本地数据库迁移负担，换机即用
* Good, because 离线双 `*.jian.md` 读时自动合并视图，将是否物理合并冗余文件的决定权安全交给用户显式点击（冗余文件进回收站）
* Bad, because 当未来单库 `*.jian.md` 增长至数千份规模时，移动端冷启动全量解析耗时可能上升

### 首版即在 `.obsidian/plugins/jian/` 或 IndexedDB 中维护持久化二级索引缓存文件

* Good, because 未变更文件可跳过二次解析
* Bad, because 引入缓存格式版本失效、跨设备同步 `mtime` 漂移误判以及插件目录同步写冲突，在中小规模库下收益远低于维护风险

### 以本地嵌入式数据库（SQLite / IndexedDB）作为批注关联关系的主存储

* Good, because 本地关系查询灵活
* Bad, because 二进制库或浏览器存储无法随 Markdown 同步工具安全合并，一旦损坏即永久丢失关联，直接违反原则 1

## More Information

* 重评条件：当真机（尤其移动端）在数千份 `*.jian.md` 大库实测冷启动偏慢时，按 [`docs/PRD.md`](../PRD.md) V2 路线图先评估“当前打开笔记优先索引 + 后台分批懒加载”，仍不足时再立新 ADR 评估基于内容指纹的可重建本地缓存
