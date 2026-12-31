# 版本更新提示

- Status: Implemented，按 [main.ts](../../apps/obsidian-plugin/src/main.ts) 的 maybeShowReleaseNotes 回溯。交互见 [UX §5](../UX.md)。

|条件|行为与回归断言|
|---|---|
|已记录版本等于当前版本|直接返回，不自动打开|
|版本不同且允许提示|先保存当前版本，再打开弹窗。再次启动不重复|
|版本不同且关闭提示|仍保存当前版本，同版本重新开启后不补弹|
|用户主动查看|通过命令或设置查看，不受自动提示开关限制|

判断条件为字符串不等。首次加载或降级也需覆盖，不能假设仅升级时触发。发布时按 [工程约定](../../AGENTS.md) 检查版本、更新日志与插件内说明。本轮未运行 UI 回归。

## 发布检查边界

[现有 Vitest 用例](../../tests/integration/daily-note-and-whitelist.test.ts) 查根 manifest 当前版本是否存在对应条目，以及中英文 highlights 是否非空。它不比较更新日志、GitHub Release 与两种语言的内容是否一致。发布时另行核对两份 manifest、versions.json、CHANGELOG.md、应用内更新说明与发布页面。快捷键设置入口在宿主支持时预填 Jian，否则可能仅打开快捷键页或提示手动查找，见 [设置页](../../apps/obsidian-plugin/src/settings/settings-tab.ts)。
