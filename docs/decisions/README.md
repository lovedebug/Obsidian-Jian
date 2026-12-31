# Decisions

For new Architectural Decision Records (ADRs), please use `npm run adr:new -- <title-with-dashes>` or copy one of the following official [MADR 4.0.0](https://adr.github.io/madr/) templates:

* [adr-template.md](adr-template.md) has all sections, with explanations about them.
* [adr-template-minimal.md](adr-template-minimal.md) only contains mandatory sections, with explanations about them.
* [adr-template-bare.md](adr-template-bare.md) has all sections, which are empty (no explanations).
* [adr-template-bare-minimal.md](adr-template-bare-minimal.md) has the mandatory sections, without explanations.

The MADR documentation is available at <https://adr.github.io/madr/> while general information about ADRs is available at <https://adr.github.io/>.

## Decision Index

<!-- adr-index:start -->
| ID | Decision | Status |
| --- | --- | --- |
| [ADR-0000](0000-use-markdown-architectural-decision-records.md) | 采用 MADR 4.0.0 记录单一职责的架构决策 | accepted |
| [ADR-0001](0001-isolate-pure-logic-in-rust-core.md) | 将宿主无关纯逻辑隔离在零 I/O 的 Rust 核心中 | accepted |
| [ADR-0002](0002-inline-wasm-with-sync-init.md) | 将 WebAssembly 单文件内联至 `main.js` 并同步初始化 | accepted |
| [ADR-0003](0003-decouple-selection-excerpt-annotation-ids.md) | 解耦选段、摘录与批注的三元实体身份 | accepted |
| [ADR-0004](0004-preserve-annotations-on-unlink.md) | 引用移除或原文失联时保留批注（非级联删除） | accepted |
| [ADR-0005](0005-anchor-sources-with-text-quotes.md) | 默认以清洁高亮与引文上下文锚定原文 | accepted |
| [ADR-0006](0006-isolate-excerpt-snapshots-from-source-edits.md) | 将摘录快照与原文演进隔离 | accepted |
| [ADR-0007](0007-link-files-bidirectionally-via-protocol-uri.md) | 通过 `obsidian://jian` 身份参数与反向表维持跨文件双向关联 | accepted |
| [ADR-0008](0008-deduplicate-excerpts-by-selection-per-section.md) | 在目标来源分区内按单条选段身份去重 | accepted |
| [ADR-0009](0009-store-annotations-in-visible-vault-folder.md) | 将批注存放在库内可见目录（禁止 `.` 隐藏目录） | accepted |
| [ADR-0010](0010-group-annotations-into-flat-per-source-files.md) | 按源笔记聚合为单层扁平 `*.jian.md` 文件 | accepted |
| [ADR-0011](0011-encode-annotation-metadata-in-markdown-uris.md) | 用标准 Markdown 协议链接承载批注元数据（零 HTML 注释） | accepted |
| [ADR-0012](0012-keep-runtime-index-purely-derived-in-memory.md) | 运行时采用零独有状态的纯内存可重建派生索引 | accepted |
| [ADR-0013](0013-order-multi-file-writes-with-callback-merge.md) | 无跨文件事务下按数据价值顺序写入并在回调内局部合并 | accepted |
<!-- adr-index:end -->
