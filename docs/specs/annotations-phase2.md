# 批注 · 第 2 期实施规格（重定位、选段级去重、三级写入与重叠/旧摘录）

- Status: Implemented（2026-12-30 · 已通过 Rust 37 项单元测试、Vitest 23 项集成测试、typecheck、lint 与 WASM 构建）
- 更新日期：2026-12-30 · 目标阶段：批注第 2 期（核心读写与定位引擎层，暂不接入第 3 期 UI 装饰）
- 前置依赖：[第 1 期实施规格](annotations-phase1.md)（Implemented）
- 关联文档：[总规格](annotations.md)（Implemented）· [ADR-0003](../decisions/0003-decouple-selection-excerpt-annotation-ids.md) · [ADR-0004](../decisions/0004-preserve-annotations-on-unlink.md) · [ADR-0005](../decisions/0005-anchor-sources-with-text-quotes.md) · [ADR-0006](../decisions/0006-isolate-excerpt-snapshots-from-source-edits.md) · [ADR-0008](../decisions/0008-deduplicate-excerpts-by-selection-per-section.md) · [ADR-0013](../decisions/0013-order-multi-file-writes-with-callback-merge.md)

---

## 1. 目标与非目标

### 本期目标（Phase 2）
1. **严格原文重定位与改写识别（Rust `jian-core`）**：
   - 区分 4 种明确结果：`ExactMatch`（精确命中）、`RewrittenInHighlight`（原处微改，供顶部逐条一键更新快照）、`Ambiguous`（多候选歧义，拒绝瞎猜）、`Unmatched`（原句缺失/上下文完全冲突，防止误挂另一处同文，`AC-03`、`AC-04`）。
2. **单条选段级去重（Rust `jian-core`）**：
   - 落地 [ADR-0008](../decisions/0008-deduplicate-excerpts-by-selection-per-section.md) 确立的 `source_path + sid` 单条摘录级去重，彻底消除同篇两处同文、跨目录同名笔记、长句包含短句的误判（`AC-08`），同时保持既有 V1 测试 100% 兼容。
3. **选区归属、部分重叠与取消高亮规划（Rust `jian-core`）**：
   - 实现 `AC-15` 全部 5 类选区规则（完整归入已有 `sid`、单段闭合 `==...==` 外扩、部分越界自动扩展合并并更新锚点、跨多个无批注高亮合并、跨多个不同 `sid` 批注高亮拒绝并提示）。
   - 提供纯 Rust `plan_remove_highlight_edits`（仅剥离 `==...==` 标记，保留原文字句与列表/引用/标题结构，为 `AC-12` 提供底层编辑计划）。
4. **三级顺序写入协调器与空壳自动清理（TypeScript 宿主服务）**：
   - 实现 `AnnotationWriteService`：接入防套娃校验、按需创建 `Annotations/`（首次失败且目录为空才回收，`AC-19`）、1/2/3 文件三级顺序写入（批注先落盘 + 同步 WASM 在 `Vault.process` 回调内基于磁盘最新正文局部合并 + 按 `eid` 幂等重试，`AC-06`）。
   - 实现删除批注/摘录后的空选段与空文件自动清理（仍有关联摘录时保留选段壳；既无批注也无摘录则删空选段；整文件清空走 `FileManager.trashFile`）。
5. **V1 历史旧摘录按需识别（Rust + 宿主服务）**：
   - 不全库扫描；打开笔记时提取无 `sid`/`eid` 的旧 `obsidian://jian` 链接，O(1) 查内存索引，仅在精确无歧义命中某 `sid` 时返回待用户确认的绑定候选，确认后补写链接 `sid`/`eid` 与批注反向表。

### 明确非目标（留待第 3 期）
- 不实现行内微型角标（Badge）、桌面右侧边栏 / 手机底部 Sheet、Modal 编辑器、浮层扩展。
- 不实现设置页「批注存储目录」配置项与跨目录迁移 UI（`AC-21`–`AC-25` 的 UI/迁移协调在第 3 期）。
- 不接入 `main.ts` 的主动事件流或改变现有用户交互入口。

---

## 2. 约束与不变量

| 约束 ID | 必须始终成立的条件 | 依据 | 验收 ID |
| --- | --- | --- | --- |
| P2-INV-1 | 两处相同短句删除第一处后，唯一剩余同文若与原 `prefix`/`suffix` 完全矛盾，绝不自动挂载 | ADR-0005、AC-04 | P2-AC-01 |
| P2-INV-2 | 被动重定位与改写识别是纯计算（零磁盘写入）；仅在用户主动更新快照或编辑批注时才落盘 | ADR-0006、原则 1 | P2-AC-01 |
| P2-INV-3 | 同篇同文不同 `sid`、跨目录同名笔记、长句含短句均不被误判重复；同 `source_path + sid` 重复摘录严格幂等 | ADR-0008、AC-08 | P2-AC-02 |
| P2-INV-4 | 选区横跨 ≥2 个不同已有 `sid` 批注高亮时必须拒绝，绝不静默合并不同身份 | ADR-0003、原则 1 | P2-AC-03 |
| P2-INV-5 | `Vault.process` 回调内基于磁盘最新正文执行同步 WASM 合并，不以过期的预计算全文覆盖并发手改 | ADR-0013、AC-06 | P2-AC-04 |
| P2-INV-6 | 删空选段时若仍有关联摘录必须保留选段壳；空文件删除必须走 `FileManager.trashFile` 进回收站 | ADR-0004/0009 | P2-AC-04 |

---

## 3. 核心算法与接口设计

### 3.1 严格原文重定位与改写识别（`crates/jian-core/src/annotation/relocate.rs`）

```rust
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum RelocationResult {
    ExactMatch {
        range: LocatedRange,
    },
    RewrittenInHighlight {
        range: LocatedRange,
        current_text: String,
        similarity: f64, // 0.0..=1.0
    },
    Ambiguous {
        candidate_count: usize,
    },
    Unmatched,
}
```

判定流程（零外部依赖，纯 Rust）：
1. **阶段 1：精确引文匹配（防删除误挂）**
   - 在可见文本投影上收集全部归一化 `exact` 命中候选。
   - **单候选校验（核心防误挂规则）**：若仅有 1 个命中，且原锚点同时具备有效 `prefix`（归一化 ≥ 4 字符）和 `suffix`（归一化 ≥ 4 字符），检查候选位置的实际前后文重叠率（边界公共字符长度 / 原上下文长度）。若**前后文重叠率均为 0**（例如两处“同意”删掉了第一处，剩下的第二处上下文完全无关），拒绝挂载，进入阶段 2（最终返回 `Unmatched`）。
   - **多候选消歧**：计算每个候选的 `prefix` 尾部重叠 + `suffix` 头部重叠总分；仅当最高分唯一且 > 0 时返回 `ExactMatch`，否则返回 `Ambiguous`。
2. **阶段 2：原处微改识别（结合 `==...==` 高亮块 + 上下文 + 相似度）**
   - 仅当阶段 1 未精确命中时执行。
   - 枚举源 Markdown 中所有闭合 `==...==` 高亮跨度（跳过 frontmatter 与围栏代码块），对其可见文本计算：
     - **上下文锚定分**：高亮块前后实际文本与原 `prefix`/`suffix` 的边界重叠字符数（要求至少一侧重叠 ≥ 4 字符或占该侧长度 ≥ 40%）；
     - **内容相似度**：基于字符 bigram（2-gram）的 Sørensen–Dice 系数（对中英文均友好，O(N) 线性时间，无外部依赖），默认阈值 **`similarity >= 0.45`**（对极短句 ≤ 4 字要求上下文两侧均匹配且相似度 ≥ `0.50`）。
   - 仅当满足条件的候选高亮块**唯一**时返回 `RewrittenInHighlight { range, current_text, similarity }`；若 ≥ 2 个返回 `Ambiguous`；否则返回 `Unmatched`。

> **可调阈值说明**：`0.45`（Dice 系数）与 `4 字符 / 40%` 上下文边界作为首版默认常量集中在 `relocate.rs` 顶部，方便基于真实笔记样本微调，无需改接口。

### 3.2 单条选段级去重（`crates/jian-core/src/dedup/mod.rs` + `daily_note/mod.rs`）

- 保留既有 `merge_excerpt_into_note` 签名与行为不变（保证所有 V1 既有测试零改动通过）。
- 新增 `ExcerptIdentity` 与 `merge_excerpt_into_note_scoped`：
  ```rust
  pub struct ExcerptIdentity<'a> {
      pub source_path: &'a str,
      pub sid: Option<&'a str>,
      pub eid: Option<&'a str>,
      pub prefix: Option<&'a str>,
      pub suffix: Option<&'a str>,
  }
  ```
- 分区切分与单条判定规则：
  1. 在匹配的 `### <article_title>` 子分区内，将正文切分为**独立摘录块**（按顶层列表项 `- ` / `* ` / `+ ` / `1. ` 或非缩进引用块 `> ` 分界）。
  2. 对每个已有块扫描 `obsidian://jian?...` URI 并调用 `parse_jian_protocol_uri`：
     - **命中 `eid`**：若新摘录携带 `eid` 且已有块含相同 `eid` → 直接判重（保障三级写入重试幂等）。
     - **命中 `source_path + sid`**：若新旧均带 `sid`，仅当 `normalize_vault_path(existing.file) == normalize_vault_path(incoming.source_path)` 且 `existing.sid == incoming.sid` 才判重；**不同 `sid` 即使同文也放行**。
     - **已有块带 `file` 但无 `sid`（V1 旧摘录）**：`file` 路径不同直接放行（修复跨目录同名碰撞）；`file` 相同则要求该单条块去掉来源行后的归一化正文**与新摘录整条相等**（而非子串包含，修复长句含短句误拦截）且上下文不矛盾才判重。
     - **无协议链接（自定义模板）**：按单条块归一化正文**整条相等**判重（不再做整分区子串包含）。

### 3.3 选区归属、部分重叠与取消高亮（`crates/jian-core/src/annotation/selection.rs`）

```rust
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum SelectionResolution {
    /// 归入已有选段，无需修改原文高亮
    ReuseExistingGroup {
        sid: String,
        range: LocatedRange,
        exact: String,
        prefix: String,
        suffix: String,
    },
    /// 部分越界已有已批注高亮：扩展合并高亮并更新该 sid 的锚点快照
    ExpandExistingGroup {
        sid: String,
        highlight_plan: HighlightPlan,
        exact: String,
        prefix: String,
        suffix: String,
    },
    /// 选中未高亮文本、单个未批注高亮内部、或跨多个未批注高亮：新建选段
    CreateNewGroup {
        highlight_plan: HighlightPlan,
        exact: String,
        prefix: String,
        suffix: String,
    },
    /// 横跨 >=2 个不同已有 sid 批注高亮：拒绝并提示
    RejectCrossAnnotatedGroups {
        conflicting_sids: Vec<String>,
    },
}
```

规则映射（覆盖 `AC-15`）：
1. 先用 `relocate` 计算文档内已有 `SelectionGroup` 的当前字节范围。
2. 找出与用户选区 `[sel_start, sel_end)` 相交的所有已有 `sid`：
   - **相交 ≥ 2 个不同 `sid`** → 返回 `RejectCrossAnnotatedGroups`。
   - **相交 1 个 `sid`**：
     - 若选区完全落在其范围内 → `ReuseExistingGroup`（不改原文，不重复包裹）。
     - 若选区部分越界 → 取两者并集范围调用 `plan_highlight_edits` 合并成干净的 `==...==` → `ExpandExistingGroup`（复用原 `sid`，返回新 `exact`/`prefix`/`suffix`）。
   - **相交 0 个 `sid`**：
     - 若选区完全落在某个未批注的闭合 `==...==` 内（无论光标折叠还是选中其中子串）→ 外扩至整处 `==...==` 范围 → `CreateNewGroup`（`already_highlighted = true`，零源编辑）。
     - 否则（未高亮、部分越界未批注高亮、或跨多个未批注高亮）→ 调用 `plan_highlight_edits` 自动合并成干净 `==...==` → `CreateNewGroup`。
3. **`plan_remove_highlight_edits(markdown, start_utf16, end_utf16)`**：
   - 找到目标范围覆盖的所有 `==...==` 标记对，仅生成剥离 `==` 的最小 UTF-16 `TextEdit`（保留原文字句与段落结构），若选区内无高亮返回空编辑列表。

### 3.4 V1 历史旧摘录按需识别（`crates/jian-core/src/annotation/legacy.rs`）

- `find_legacy_excerpt_candidates(target_markdown, target_path, indexed_docs) -> Vec<LegacyBindCandidate>`：
  - 扫描 `target_markdown` 中所有 `obsidian://jian?...` 链接，仅过滤出 **`sid.is_none() && eid.is_none()`** 的旧链接。
  - 在 `indexed_docs` 中按规范化 `file` 查找对应的 `AnnotationDocument`（O(1) / 仅查目标文件涉及的来源，零全库扫描）。
  - 对该文档内每个 `SelectionGroup`，比对归一化 `exact`（完全相等）及上下文（无矛盾）：仅当**唯一匹配** 1 个 `sid` 时输出 `LegacyBindCandidate { link_start_utf16, link_end_utf16, source_path, sid, exact }`。
- 配套 `patch_legacy_excerpt_uri(markdown, link_start_utf16, link_end_utf16, sid, eid) -> Result<TextEdit, ...>`：精准替换该链接，补写 `sid` 与 `eid` 参数，不改动周围用户手改文本。

### 3.5 三级顺序写入协调器（`apps/obsidian-plugin/src/services/annotation-write-service.ts`）

同步 WASM 回调能力：在 `wasm-bridge.ts` 新增同步入口（前提：写入前 `await ensureWasmReady()` 已完成预热），使得 `Vault.process(file, (latestOnDisk) => ...)` 回调内部可直接同步调用 Rust WASM 进行局部合并，彻底避免预计算覆盖并发手改！

写入接口：
1. **`saveAnnotation(params)`**：
   - 前置校验：拒绝 `is_protected_annotation_file(sourcePath)` 及 `targetPath`（防套娃硬规则）；校验 `annotationDir`。
   - **Tier 1（已高亮 + 仅批注）**：按需建目录 → `vault.process`（或首次 `vault.create`）写入 `*.jian.md` → 更新内存 `AnnotationIndex` → 若首次建目录后写文件抛错且目录仍为空，仅回收该新建空目录（`AC-19`）。
   - **Tier 2（未高亮 + 仅批注）**：先写 `*.jian.md`（保正文）→ 再对源笔记应用 `highlight_plan.edits`（编辑视图走 `editor.transaction`，否则 `vault.process`）。
   - **Tier 3（批注 + 同时摘录）**：生成稳定 `eid` → 先写 `*.jian.md`（带该 `eid` 反向记录）→ 再写源笔记高亮（若需）→ 最后在目标笔记 `vault.process` 回调内用同步 WASM `merge_excerpt_scoped` 按 `source_path + sid` / `eid` 幂等合入摘录。
2. **`updateNote(filePath, sid, noteId, newBody)` / `deleteNote(filePath, sid, noteId)`**：
   - 在 `vault.process` 回调内更新或移除指定 `noteId`。
   - 删除后若该 `sid` 既无批注也无 `excerpts`，自动移除该空 `SelectionGroup`；若整份文档 `groups` 为空，走 `app.fileManager.trashFile(file)` 移入回收站。
3. **`updateSnapshot(filePath, sid, newExact, newPrefix, newSuffix)`**（逐条一键更新快照）：
   - 仅更新该 `sid` 的锚点快照与 `##` 摘要标题，绝不修改任何目标摘录正文。
4. **`bindLegacyExcerpt(targetFile, candidate, newEid)`**：
   - 在批注文件 `vault.process` 写入 `ExcerptRef` + 在目标笔记 `vault.process` 补写链接 `sid`/`eid`。
5. **自身写入防循环**：维护 `Map<string, number>`（路径 → 写入时间戳窗口 800ms），供第 3 期 `Vault.on('modify')` 过滤自身写入。

---

## 4. WASM 新增导出

在 `bindings/jian-wasm/src/lib.rs` 新增：
1. `relocate_annotation_group_json(request_json: &str) -> String`
2. `resolve_annotation_selection_json(request_json: &str) -> String`
3. `plan_remove_highlight_json(request_json: &str) -> String`
4. `merge_excerpt_scoped_json(request_json: &str) -> String`
5. `find_legacy_excerpt_candidates_json(request_json: &str) -> String`
6. `patch_legacy_excerpt_uri_json(request_json: &str) -> String`

---

## 5. 验收与交付计划

全部新增测试放在**新测试文件**（`crates/jian-core/src/annotation/*.rs` 单元测试 + `tests/integration/annotation-phase2.test.ts`），**不修改已有测试文件**：

| 编号 | 给定条件与操作 | 可观察结果 | 映射总规格 |
| --- | --- | --- | --- |
| P2-AC-01 | ① 两处“同意”删第一处后重定位；② 原句微改 2 字保留高亮块后重定位；③ 相同上下文两处重复句重定位 | ① 返回 `Unmatched`（绝不误挂第二处）；② 返回 `RewrittenInHighlight` 且提供当前原文与相似度；③ 返回 `Ambiguous` | AC-03、AC-04 |
| P2-AC-02 | 同篇两处同文不同 `sid`、跨目录同名笔记、长句含短句、以及同 `sid` / 同 `eid` 重复写入 | 前三者全部正常写入不被误拦；同 `sid` / 同 `eid` 严格判重幂等 | AC-08 |
| P2-AC-03 | `AC-15` 全 5 类选区（已有 `sid` 内、单段未批注高亮内、部分越界、跨两普通高亮、跨两不同 `sid` 批注高亮）+ 剥离高亮测试 | 前 4 类按规则复用/扩展/新建且无 `====`；跨两不同 `sid` 被拒绝并列出冲突 `sid`；剥离高亮保留原文字句与列表/引用前缀 | AC-12、AC-15 |
| P2-AC-04 | 模拟 Tier 1/2/3 写入、磁盘并发手改、第 3 步失败后按同 `eid` 重试、首次建目录失败回收、删空选段（有/无摘录）与空文件进回收站 | 并发手改不被覆盖；重试至多写一次摘录；首次建目录失败仅回收新建空目录；有摘录保留壳、无摘录删壳、空文件进回收站 | AC-06、AC-13、AC-19 |
| P2-AC-05 | 目标笔记含 V1 无 `sid`/`eid` 旧链接（唯一匹配 vs 同文歧义），执行按需识别与一键绑定 | 唯一匹配返回候选并精准补写 `sid`/`eid` 不动周边手改；歧义项不返回自动绑定候选 | ADR-0003/0007 |
| P2-AC-06 | 运行 `npm run build:wasm && npm run build` 与 `bash .agents/skills/project-goals/scripts/verify` | Rust + Vitest 全绿、0 lint/typecheck 错误、新旧标准均通过 | project-goals |

---

## 6. 退出标准与回退

- **退出标准**：`P2-AC-01` 至 `P2-AC-06` 全部通过且 `verify` 全绿。
- **回退方案**：第 2 期新增模块与独立服务，不改既有 V1 捕获主流程，可按 commit 完整回退。
