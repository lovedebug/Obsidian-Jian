# 0002 插件身份与公共协议

- Status: Accepted
- 适用范围：现行规则。下方协议参数扩展与来源改名策略已确认（待实现）。
- [协议注册](../../apps/obsidian-plugin/src/main.ts) · [UX](../UX.md) · [批注规格](../specs/annotations.md)

## Context

Margin 名称及标识存在冲突。用户笔记会长期保存协议链接。

## Options Considered

保留 Margin 并为 ID 添加后缀可缩小改名范围，却使品牌和技术标识分离。

## Decision

统一使用 Jian（笺）、插件 ID jian、协议 obsidian://jian 和 jian-core、jian-wasm 等组件名。已保存的 obsidian://jian 链接依赖该注册名。

## Consequences

降低名称歧义。旧目录、旧链接和外部集成可能需要迁移。早期文档中的 Margin 是历史名称，不据此推定存在旧协议兼容层。

## 协议参数扩展与来源改名 · 已确认（待实现）

### Context

同一篇原文可能包含多处相同句子，目标摘录笔记也可能在离线状态下改名或被手改摘录文本。仅靠 `file + quote` 在删除原句后可能误跳另一处同文，仅靠批注文件反向记录目标路径在离线改名后可能断链。

### Options Considered

在摘录段末追加 `^jian-id` 或注释会抢占 Obsidian 唯一块 ID 槽位并增加源码噪音。纯靠批注文件反向表不改链接，但离线改名且手改文字后难以自愈。复用 `obsidian://jian` 协议查询参数携带身份标识同时配合批注文件反向表，可兼顾视觉干净与双向恢复。

### Decision

Agent recommendation: 将选段标识 `sid` 与摘录标识 `eid` 纳入 `obsidian://jian` 标准查询参数，与批注文件内的反向摘录表组成双向关联（方案 1C）。点击跳转优先按 `sid` 走批注索引精准定位，批注记录缺失时回退 `file + quote`；宿主通过 `Vault.on('rename')` 追踪源笔记与摘录笔记改名，离线错过事件时在打开摘录笔记时凭 `eid` 与 `sid` 自动修复反向路径。 依据设计原则 1、5、8。

审批结果：2026-12-30 · 维护者确认采用方案 1C，将 `sid`、`eid` 定为 `obsidian://jian` 标准参数并与批注文件反向记录配合，不向摘录正文插入额外块 ID 或注释。

### Consequences

用户笔记可见文本保持零新增符号。保留 `file + quote` 参数使批注文件缺失或未建批注的普通摘录仍可自包含跳转。自定义模板省略协议链接或启用 `block-id` 模式时，由批注文件反向表兜底维护关联（见 [0006](0006-annotation-storage.md)）。

## 实现核对 · f90279a

[清单](../../manifest.json) 和 [注册入口](../../apps/obsidian-plugin/src/main.ts) 使用 jian。当前 [URI 构造器](../../crates/jian-core/src/lib.rs) 写入 file，按需加入 vault、section 和 JSON 编码的 quote，尚未写入 `sid` 与 `eid`。[处理器](../../apps/obsidian-plugin/src/services/protocol-service.ts) 按字典读取查询参数并在当前库按路径查找（自动忽略未知参数），尚未接入批注索引跳转。没有注册 margin 别名。内部 MarginSettings 等旧命名不表示存在旧协议支持。

[Vault.on](https://docs.obsidian.md/Reference/TypeScript+API/Vault/on('rename')) 的 rename 事件自 0.9.7 提供旧路径和文件对象。目录移动需核对受影响子路径，重复通知应幂等。离线错过事件或同名重建时不能仅凭名字重绑，也不自动改写已写入用户笔记的旧链接文本。

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0006-rename-brand-to-jian.md)。
- 2026-12-29 · 保留公共标识的兼容性取舍，品牌视觉移交 UX。 [合并前工作稿](history/pre-merge.md)
- 2026-12-29 · 补充协议字段、路径解析及更名兼容边界。
- 2026-12-29 · 记录路径跟踪可行性，未批准更改旧协议。
- 2026-12-30 · 维护者确认方案 1C：批准在 `obsidian://jian` 协议中正式加入 `sid`、`eid` 参数，与批注文件反向表协同实现精准跳转和离线改名自愈。
