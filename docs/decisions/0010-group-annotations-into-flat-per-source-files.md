---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 按源笔记聚合为单层扁平 `*.jian.md` 文件

## Context and Problem Statement

确定将批注存放在库内可见目录（[ADR-0009](0009-store-annotations-in-visible-vault-folder.md)）后，需要决定文件组织粒度与命名规则。如果在可见目录下镜像创建与源笔记同名的 `.md` 子目录树（如 `Annotations/阅读/深度工作.md`），会直接与源笔记发生 Obsidian 最短路径双链 `[[深度工作]]` 撞名污染，且源笔记跨目录移动时需递归搬移与清理空目录；如果每条批注单独存为一个碎文件，则会导致文件数量急剧膨胀且脱离插件阅读时支离破碎。
可见批注目录内的文件应采用何种聚合粒度、目录层级与文件命名方案？

## Decision Drivers

* 原则 5 与原则 6：批注文件在可见目录下绝不能污染或劫持用户对源笔记的 `[[源笔记名]]` 最短路径 Wiki 双链解析
* 停用插件后直接打开批注文件时，同一篇源笔记的全部引文与批注应集中成篇、连续可读
* 源笔记频繁移动目录或重命名时，批注文件的维护与索引扫描应尽可能轻量，并严格隔离目录内可能混入的普通用户文件

## Considered Options

* 按源笔记聚合为单层扁平 `<清洗后源笔记名>--<source_tag>.jian.md`（配合防套娃与 frontmatter 协议头识别硬规则）
* 在批注目录内镜像源笔记的多级子目录结构并使用同名 `.md` 文件
* 每条批注（`note`）单独保存为一个独立的 `<note-id>.md` 小文件
* 全库所有批注集中保存在单一巨型 `annotations.md` 文件中

## Decision Outcome

Chosen option: "按源笔记聚合为单层扁平 `<清洗后源笔记名>--<source_tag>.jian.md`（配合防套娃与 frontmatter 协议头识别硬规则）", because 它消除了嵌套空目录维护和跨目录同名碰撞，用 `.jian.md` 复合后缀彻底避开了 `[[源笔记名]]` 双链撞名，并兼顾了整篇集中阅读体验与单文件局部更新粒度。

### Consequences

* Good, because 源笔记仅移动目录时只需更新文件内 `source_path` 字段而无需搬移文件；源笔记改文件名时仅同目录平级更新前缀并保留固定 `source_tag`
* Good, because 防套娃硬规则禁止对批注目录内或 `*.jian.md` 触发捕获/批注；协议头硬规则确保索引与迁移绝不触碰普通用户笔记
* Bad, because 两台设备离线同时为同一篇新源笔记首次创建批注时会生成两个不同 `source_tag` 的 `*.jian.md` 文件，需在读取层聚合展示并提供一键合并（见 [ADR-0012](0012-keep-runtime-index-purely-derived-in-memory.md)）

### Confirmation

通过 [`crates/jian-core/src/annotation/path.rs`](../../crates/jian-core/src/annotation/path.rs)、[`annotation-migration-service.ts`](../../apps/obsidian-plugin/src/services/annotation-migration-service.ts) 与规格验收用例 `AC-11`、`AC-18`、`AC-20`、`AC-22` 验证：（1）`.jian.md` 不与 `[[源笔记名]]` 最短双链撞名；（2）对 `*.jian.md` 触发捕获/批注被拦截；（3）无 `jian_annotation_version` 协议头的普通文件在扫描与迁移中保持原样不动。

## Pros and Cons of the Options

### 按源笔记聚合为单层扁平 `<清洗后源笔记名>--<source_tag>.jian.md`（配合防套娃与 frontmatter 协议头识别硬规则）

* Good, because 单层目录一次列举即可定位所有批注文件，零空子目录残留，文件名兼具人类可读性与短标识唯一性
* Good, because 脱离插件打开单份文件即可完整通读某本书/文章的全部摘录引文与批注思考
* Bad, because 需处理离线多端首次并发建档产生的同 `source_path` 双文件合并

### 在批注目录内镜像源笔记的多级子目录结构并使用同名 `.md` 文件

* Good, because 目录层级与源目录直观对应
* Bad, because 在可见目录下立刻造成 `[[深度工作]]` 双链歧义撞名，且源目录重命名时需递归移动目录树并清理残留空文件夹

### 每条批注（`note`）单独保存为一个独立的 `<note-id>.md` 小文件

* Good, because 多端并发新增不同批注几乎不会触碰同一文件
* Bad, because 数千条批注会产生数千个碎文件拖慢同步与扫描，且脱离插件后用户无法按文章连续阅读自己的批注

### 全库所有批注集中保存在单一巨型 `annotations.md` 文件中

* Good, because 只需管理一个文件
* Bad, because 任何一处微小的批注增删都要重写整库大文件，多端同步极易发生大范围文本合并冲突

## More Information

* `source_tag` 生成规则与文件名清洗细节见 [`docs/specs/annotations-phase1.md`](../specs/annotations-phase1.md)
* `*.jian.md` 文件内部的元数据承载决策见 [ADR-0011](0011-encode-annotation-metadata-in-markdown-uris.md)
