# 批注 · 第 1 期实施规格（格式往返、`sid`/`eid` 协议与纯内存索引）

- Status: Implemented（2026-12-30 · 已通过 Rust 29 项单元测试、Vitest 17 项集成测试、typecheck、lint 与 WASM 构建）
- 更新日期：2026-12-30 · 目标阶段：批注第 1 期（基础数据层，不改动现有用户可见行为）
- 关联文档：[总规格](annotations.md)（Implemented）· [ADR-0001](../decisions/0001-isolate-pure-logic-in-rust-core.md) · [ADR-0003](../decisions/0003-decouple-selection-excerpt-annotation-ids.md) · [ADR-0007](../decisions/0007-link-files-bidirectionally-via-protocol-uri.md) · [ADR-0009](../decisions/0009-store-annotations-in-visible-vault-folder.md) · [ADR-0010](../decisions/0010-group-annotations-into-flat-per-source-files.md) · [ADR-0011](../decisions/0011-encode-annotation-metadata-in-markdown-uris.md) · [ADR-0012](../decisions/0012-keep-runtime-index-purely-derived-in-memory.md)

---

## 1. 目标与非目标

### 本期目标（Phase 1）
1. **零新增外部依赖**在 `crates/jian-core` 内落地批注核心纯 Rust 模块：
   - `*.jian.md` 人类可读 Markdown 的**无损解析与序列化**（现行定稿为 Scheme A `> [!quote]` Callout + `######` 时间戳标题格式，支持多段落、列表、围栏代码块与 `created`/`updated` 时间戳）。
   - `obsidian://jian` 协议链接的 `sid`/`eid` 参数编解码（100% 向后兼容既有 `file`/`vault`/`section`/`quote`）。
   - 批注目录路径校验（拒绝 `.` 开头隐藏目录段与库外路径）、防套娃硬规则与单层扁平文件名构造（`<清洗后源笔记名>--<4位base36>.jian.md`）。
   - 同源多份 `*.jian.md` 的读时聚合与一键合并算法，以及跨目标路径重复 `eid` 的检测与隔离。
2. 在 `bindings/jian-wasm` 暴露对应 JSON FFI，并在 `apps/obsidian-plugin` 中补齐：
   - `wasm-bridge.ts` 类型封装与 `crypto.getRandomValues` 高熵 ID 生成器。
   - 纯内存 `AnnotationIndex` 服务（支持从 `Vault` 扫描当前批注目录重建、增量更新单文件、按 `source_path` / `sid` / `eid` 查询，**第 1 期暂不接入 UI 装饰**）。
3. 用全新测试文件验证 `AC-05`、`AC-18`、`AC-20`（纯逻辑部分）、`AC-21`（路径校验）、`AC-26`（`sid`/`eid` 编解码与反向表恢复）。

### 明确非目标（留待第 2–3 期）
- 不修改现有 `plan_capture` 的用户可见摘录行为与既有测试文件。
- 不实现部分重叠选区、改写重定位阈值、三级写入协调器（第 2 期）。
- 不实现行内角标、浮层扩展、Modal 编辑器、设置页新项或目录迁移 UI（第 3 期）。

---

## 2. 约束与不变量

| 约束 ID | 必须始终成立的条件 | 依据 | 验收 ID |
| --- | --- | --- | --- |
| P1-INV-1 | `crates/jian-core` 零 Obsidian/DOM/IO 依赖、零新增第三方 crate（仅 `serde`/`serde_json`），所有算法确定性可测 | ADR-0001、原则 7 | P1-AC-01..06 |
| P1-INV-2 | 任意含 `|`、`,`、`"`、`-->`、多段落、嵌套列表及含伪标题的围栏代码块正文，经序列化 → 解析往返后数据 100% 一致 | ADR-0011、原则 1 | P1-AC-01 |
| P1-INV-3 | 损坏或非 Jian 协议头的 Markdown 绝不静默丢弃或覆写：非协议文件返回 `NotJianAnnotationFile`，损坏文件返回结构化错误/告警 | ADR-0010/0011、原则 1 | P1-AC-02 |
| P1-INV-4 | 路径校验一律拒绝含 `.` 开头目录段、空路径、绝对路径与 `..` 逃逸；防套娃硬规则拦截当前批注目录内及任意 `*.jian.md` 路径 | ADR-0009/0010 | P1-AC-04 |
| P1-INV-5 | 删除并重建纯内存索引后，来源、`sid`、`eid`、批注正文、时间戳、双文件聚合与重复 `eid` 冲突状态完全一致 | ADR-0012、INV-4 | P1-AC-05 |
| P1-INV-6 | 既有 `obsidian://jian` 链接无 `sid`/`eid` 时保持完全兼容；新增可选参数不影响现有 `plan_capture` 默认输出 | ADR-0007、原则 1 | P1-AC-03 |

---

## 3. 数据结构与文件格式契约

### 3.1 身份标识规则（由宿主生成、Rust 校验）
- 为保持 `jian-core` 确定性且不引入 `getrandom` WASM 胶水，ID 由 TypeScript 宿主基于本地日期与标准 Web Crypto `crypto.getRandomValues` 生成，Rust 侧做零正则字节校验并在当前文档内检查唯一性（纯 ASCII `a-z0-9-`，在 `obsidian://jian` URI 中免百分号转义）：
  - `source_tag`：4 位小写 base36（`0-9a-z`），如 `k7m2`（167 万空间，文件名 `<清洗后源笔记名>--k7m2.jian.md`）
  - `sid`（选段 ID）：`s-YYMMDD-<5位base36>`，如 `s-261230-k7m2a`（14 字节，单日 6046 万空间，可读且天然按天有序）
  - `eid`（摘录 ID）：`e-YYMMDD-<5位base36>`，如 `e-261230-9p4xm`
  - `note.id`（批注 ID）：`n-YYMMDD-<5位base36>`，如 `n-261230-3q8vn`

### 3.2 Rust 核心模型（`crates/jian-core/src/annotation/mod.rs`）

```rust
pub const ANNOTATION_PROTOCOL_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnnotationDocument {
    pub version: u32,                // 必须 == 1
    pub source_path: String,         // 规范化库内相对路径，如 "阅读/深度工作.md"
    pub source_tag: String,          // 固定 4 位小写 base36（兼容读取历史 4–8 位字母数字）
    pub source_title: String,        // 仅用于渲染顶栏 `# 批注 · [[...|title]]`，可随改名更新
    pub groups: Vec<SelectionGroup>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SelectionGroup {
    pub sid: String,
    pub exact: String,               // 原句快照（可多行）
    pub prefix: String,
    pub suffix: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub excerpts: Vec<ExcerptRef>,
    #[serde(default)]
    pub orphaned: bool,              // 全部关联失效标记（用于视图标注）
    #[serde(default)]
    pub archived: bool,              // 失效后用户选择归档
    pub notes: Vec<AnnotationNote>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExcerptRef {
    pub eid: String,
    pub target_path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snapshot_hint: Option<String>, // 兜底兼容 block-id 或无协议链接自定义模板
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnnotationNote {
    pub id: String,
    pub created: String,             // ISO-8601 字符串，如 "2026-12-30T10:15:00+09:00"
    pub updated: String,             // ISO-8601 字符串
    pub body: String,                // 任意多段落/列表/代码块 Markdown
}
```

### 3.3 `*.jian.md` 序列化与解析细节（`annotation/format.rs`）

标准样例：
~~~markdown
---
jian_annotation_version: 1
source_path: 阅读/深度工作.md
source_tag: k7m2
---

# 批注 · [[阅读/深度工作|深度工作]]

## 深度工作需要刻意练习
<!-- jian:anchor {"sid":"s-261230-k7m2a","prefix":"第一章指出","suffix":"，否则难以持续产出。","excerpts":[{"eid":"e-261230-9p4xm","target_path":"日记/2026-12-30.md"}]} -->
> 深度工作需要刻意练习

### 2026-12-30 10:15
<!-- jian:note {"id":"n-261230-3q8vn","created":"2026-12-30T10:15:00+09:00","updated":"2026-12-30T10:20:00+09:00"} -->
每天尝试两小时不被打断的深度工作。

- 上午 9:00–11:00 关闭消息通知
- 用计时器记录有效时长

```ts
## 代码块里的伪标题不会被误解析
const focusHours = 2;
```
~~~

关键解析/序列化规则：
1. **防 HTML 注释提前闭合**：序列化 `<!-- jian:... JSON -->` 时，将 JSON 字符串内出现的 `-->` 转义为 `\u002d\u002d>`（标准 JSON 合法转义，`serde_json::from_str` 自动还原为 `-->`），确保任意用户输入绝不会破坏注释边界。
2. **围栏代码块感知**：解析器追踪 `` ``` `` 与 `~~~` 围栏状态（复用或对齐 `markdown/mod.rs` 的围栏规则），代码块内部的 `##`、`###` 与 `<!-- jian:... -->` 一律作为普通正文保留。
3. **原句多行引用**：`exact` 含换行时按 Markdown 引用格式每行前缀 `> `（空行写 `>`）；解析时还原为原始多行 `exact`。
4. **标题易读性**：`## <摘要>` 取 `exact` 首行去换行截断（最多 24 字符，超长加 `…`）；解析时 `##` 标题仅作人类可读展示，权威 `exact` 来自紧随的 `>` 引用块，权威 `sid` 来自 `<!-- jian:anchor ... -->`。
5. **非 Jian 文件与损坏处理**：
   - 缺少 frontmatter 或无 `jian_annotation_version` → 返回 `AnnotationParseError::NotJianAnnotationFile`（供迁移/重建硬规则跳过）。
   - `jian_annotation_version > 1` → 返回 `AnnotationParseError::UnsupportedVersion(v)`。
   - JSON 注释语法损坏或缺少必填 `sid`/`id` → 返回 `AnnotationParseError::CorruptSyntax { line, detail }`，宿主保留原文件并提示，绝不自动覆盖。

### 3.4 协议 URI 扩展（`crates/jian-core/src/lib.rs`）
- 新增：
  - `build_jian_protocol_uri_with_ids(vault_name, source_path, quote, section, sid: Option<&str>, eid: Option<&str>) -> String`
  - 原 `build_jian_protocol_uri(...)` 保持签名不变，内部委托传 `None, None`。
  - `parse_jian_protocol_uri(uri: &str) -> Option<ParsedJianUri>`：严格解码 `vault`、`file`、`section`、`quote`（JSON 解析为 `TextQuoteSelector`）、`sid`、`eid`，供单条去重、协议跳转与离线改名自愈共用。

### 3.5 路径校验、命名与防套娃（`annotation/path.rs`）
- `validate_annotation_dir(dir: &str) -> Result<String, PathError>`：
  - 规范化反斜杠为 `/`，去除首尾 `/`；空路径、绝对路径（如 `/etc`、`C:\`）、含 `..` 段、或**任意段以 `.` 开头**（如 `.annotations`、`Notes/.hidden`）全部拒绝。
- `is_protected_annotation_file(file_path: &str, annotation_dir: &str) -> bool`：
  - 满足以下任一即返回 `true`（防套娃硬规则）：
    1. 文件名大小写无关以 `.jian.md` 结尾；
    2. 规范化路径位于 `annotation_dir/` 下。
- `build_annotation_filename(source_path: &str, source_tag: &str) -> String`：
  - 取 `source_path` 的 basename（去 `.md`），替换非法文件系统字符（`/\:*?"<>|` 与控制字符）为空格并折叠，截断至最多 60 字符（空则回退 `note`），输出 `<sanitized>--<source_tag>.jian.md`。

### 3.6 双文件聚合、合并与重复 `eid` 隔离（`annotation/merge.rs`）
- `merge_annotation_documents(primary: &AnnotationDocument, secondary: &AnnotationDocument) -> MergeDocumentsResult`：
  - 要求两者规范化 `source_path` 相同（否则返回错误）。
  - 按 `sid` 合并 `SelectionGroup`：同 `sid` 下按 `note.id` 去重（同 ID 且正文不同时保留 `updated` 较新者并把旧版保留为冲突副本，绝不静默丢正文）；`excerpts` 按 `(eid, target_path)` 去重。
  - 返回合并后的 `AnnotationDocument` 及合并统计（新增选段数、合并批注数、冲突数）。
- `detect_duplicate_eids(docs: &[AnnotationDocument]) -> Vec<DuplicateEidConflict>`：
  - 扫描全部文档中的 `ExcerptRef`，同一 `eid` 映射到多个不同 `(source_path, sid)` 或多个 `target_path` 时报告冲突并隔离，不覆盖用户笔记。

---

## 4. WASM 边界与宿主服务接口

### 4.1 `bindings/jian-wasm/src/lib.rs` 新增导出
全部沿用现有 `{ ok, data, error }` JSON 信封：
1. `parse_annotation_doc_json(markdown: &str) -> String`
2. `serialize_annotation_doc_json(doc_json: &str) -> String`
3. `merge_annotation_docs_json(request_json: &str) -> String`
4. `parse_jian_uri_json(uri: &str) -> String`
5. `validate_annotation_path_json(request_json: &str) -> String`（含目录校验、防套娃判定与文件名生成）

> 注：修改 `crates/` 或 `bindings/` 后须执行 `npm run build:wasm && npm run build` 并提交生成的 `apps/obsidian-plugin/src/wasm-pkg/` 与 `main.js`（见 `project-goals`）。

### 4.2 TypeScript 宿主（`apps/obsidian-plugin/src/services/`）
1. `wasm-bridge.ts`：新增上述 5 个函数的强类型包装，不破坏现有函数签名。
2. `annotation-id.ts`：基于 `crypto.getRandomValues` 生成 `source_tag`、`sid`、`eid`、`note.id`。
3. `annotation-index.ts`：纯内存索引类 `AnnotationIndex`：
   - `rebuild(vault, annotationDir)`：列举 `annotationDir` 下单层 `*.jian.md`，调用 `parse_annotation_doc_json` 过滤非协议文件、记录损坏文件告警、按 `source_path` 聚合（标记多文件冲突）、构建 `bySourcePath` / `bySid` / `byEid` 内存 Map 与重复 `eid` 冲突表。
   - `upsertFile(path, content)` / `removeFile(path)`：单文件增量更新。
   - 查询接口：`getBySourcePath(sourcePath)`、`getGroupBySid(sourcePath, sid)`、`getByEid(eid)`、`getDuplicateFilesForSource(sourcePath)`、`getDuplicateEids()`、`getCorruptFiles()`。
   - **本期不接入 `main.ts` 的 UI 生命周期，不改变插件启动耗时与现有行为**（第 2–3 期接入）。

---

## 5. 验收与交付计划

所有新增测试放入**新测试文件**，不修改已有测试文件：
- Rust 单元测试：`crates/jian-core/src/annotation/` 内联 `#[cfg(test)]`
- 真实 WASM 集成测试：`tests/integration/annotation-phase1.test.ts`

| 编号 | 给定条件与操作 | 可观察结果 | 映射总规格 |
| --- | --- | --- | --- |
| P1-AC-01 | 构造含多段落、嵌套列表、代码块（含 `##`/`###` 与 `-->`）、`created`/`updated`、`excerpts` 的文档并往返序列化/解析 | 往返结构体 100% 相等；输出不含未转义 `-->` 且阅读视图标题可读 | AC-05、第 1 期门槛 |
| P1-AC-02 | 输入普通 Markdown（无协议头）、高版本协议头（v99）、损坏 JSON 注释 | 分别返回 `NotJianAnnotationFile`、`UnsupportedVersion(99)`、`CorruptSyntax`，绝不 panic 或静默丢内容 | AC-18、AC-22 |
| P1-AC-03 | 编解码带与不带 `sid`/`eid` 的 `obsidian://jian` URI（含中文路径、特殊符号、JSON `quote`） | 双向编解码精确还原；旧 URI 无 `sid`/`eid` 正常解析为 `None` | AC-26 |
| P1-AC-04 | 测试 `.annotations`、`Notes/.hidden`、`../outside`、`/abs`、`Annotations`、`Jian/Notes`；测试防套娃与长/特殊字符文件名 | 隐藏/越界目录全部拒绝；`Annotations/*` 与任意 `*.jian.md` 均被防套娃拦截；文件名合法且带 `--<6hex>.jian.md` | AC-18、AC-21 |
| P1-AC-05 | 模拟同源双 `.jian.md`（含同 `sid` 不同批注与同 `note.id` 冲突）与跨目标重复 `eid`，清空并重建 `AnnotationIndex` | 读时聚合完整；一键合并无正文丢失；重复 `eid` 被准确报告并隔离；重建前后结果完全一致 | AC-05、AC-24、AC-26 |
| P1-AC-06 | 运行 `npm run build:wasm && npm run build` 与 `bash .agents/skills/project-goals/scripts/verify` | Rust + Vitest 全绿、0 lint/typecheck 错误、`main.js` 零联网调用、根目录清单一致 | project-goals |

---

## 6. 退出标准与回退

- **退出标准**：`P1-AC-01` 至 `P1-AC-06` 全部通过，且 `verify` 输出全绿。
- **回退方案**：第 1 期不触碰现有捕获与 UI 路径，仅新增模块与测试，可直接 `git revert` 零影响回退。
