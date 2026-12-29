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

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0006-rename-brand-to-jian.md)。
- 2026-12-29 · 保留公共标识的兼容性取舍，品牌视觉移交 UX。 [合并前工作稿](history/pre-merge.md)
