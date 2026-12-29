# 0002 插件身份与公共协议

- Status: Accepted
- 适用范围：现行规则。
- [协议注册](../../apps/obsidian-plugin/src/main.ts) · [UX](../UX.md)

## Context

Margin 名称及标识存在冲突。用户笔记会长期保存协议链接。

## Options Considered

保留 Margin 并为 ID 添加后缀可缩小改名范围，却使品牌和技术标识分离。

## Decision

统一使用 Jian（笺）、插件 ID jian、协议 obsidian://jian 和 jian-core、jian-wasm 等组件名。已保存的 obsidian://jian 链接依赖该注册名。

## Consequences

降低名称歧义。旧目录、旧链接和外部集成可能需要迁移。早期文档中的 Margin 是历史名称，不据此推定存在旧协议兼容层。

## 实现核对 · f90279a

[清单](../../manifest.json) 和 [注册入口](../../apps/obsidian-plugin/src/main.ts) 使用 jian。当前 [URI 构造器](../../crates/jian-core/src/lib.rs) 写入 file，按需加入 vault、section 和 JSON 编码的 quote。[处理器](../../apps/obsidian-plugin/src/services/protocol-service.ts) 在当前库按路径查找，必要时补 .md，不按批注 ID 找文件。没有注册 margin 别名。内部 MarginSettings 等旧命名不表示存在旧协议支持。

原生 wiki 链接被更新时不能假定编码的 file 参数也更新。未来的稳定关联需要兼顾已写入笔记的链接，未批准更改 URI 格式。

## 批注来源改名 · 候选方案

[Vault.on](https://docs.obsidian.md/Reference/TypeScript+API/Vault/on('rename')) 的 rename 事件自 0.9.7 提供旧路径和文件对象。核对旧路径与来源身份后，使用 file.path 更新持久记录与可重建索引。目录移动需核对受影响子路径，重复通知应幂等。离线错过事件或同名重建时不能仅凭名字重绑。已写入笔记的旧 URI 仍携带旧路径，需另评估迁移或重定向，不自动改写用户笔记。

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0006-rename-brand-to-jian.md)。
- 2026-12-29 · 保留公共标识的兼容性取舍，品牌视觉移交 UX。 [合并前工作稿](history/pre-merge.md)
- 2026-12-29 · 补充协议字段、路径解析及更名兼容边界。
- 2026-12-29 · 记录路径跟踪可行性，未批准更改旧协议。
