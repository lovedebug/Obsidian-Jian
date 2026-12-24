import type { Locale } from '../services/i18n';

export interface ReleaseNoteEntry {
  version: string;
  date: string;
  highlights: Record<Locale, string[]>;
}

/**
 * Curated bilingual release notes shown once inside Obsidian after updating Jian (笺).
 * Keep the top entry synchronized with `manifest.json` and `CHANGELOG.md`.
 */
export const RELEASE_NOTES: ReleaseNoteEntry[] = [
  {
    version: '0.1.0',
    date: '2026-12-24',
    highlights: {
      en: [
        'One-action cross-paragraph highlight & capture powered by an inlined Rust/WebAssembly core.',
        'Works in both Editing / Live Preview and Reading View via Command Palette, right-click menu, or the compact 2-row highlight popover.',
        'Clean source notes by default: writes ==highlight== only (no ^block-id clutter) while preserving native [[file]] backlinks and exact obsidian://jian jump-back.',
        'Smart Daily Note integration plus a configurable Default Target Note with an inline quick-switch button.',
        'Customizable excerpt template with automatic multi-paragraph indentation and live preview in Settings.',
        'Custom Jian (笺) seal icon and automatic "What\'s new" popup on future updates.',
      ],
      zh: [
        '基于内联 Rust/WebAssembly 核心引擎，实现跨段落一键高亮与摘录，桌面端与移动端通用。',
        '同时支持编辑/实时预览与阅读模式，可通过命令面板（推荐绑定 Ctrl+Shift+H）、右键菜单或「仅高亮触发」2 行快捷弹框操作。',
        '默认保持原文整洁：仅写入 ==高亮==（不生成 ^block-id），同时保留原生 [[文件]] 反向链接与 obsidian://jian 跨段精准回跳。',
        '自动跟随 Obsidian 内置日记设置，并支持设置「默认目标笔记」一键写入与行内临时切换笔记。',
        '支持自定义摘录模板、多段落自动续行缩进，并在设置页提供实时预览。',
        '全新「笺」印章风格图标，并支持版本更新后自动弹出更新记录。',
      ],
    },
  },
];

export function getReleaseNoteForVersion(version: string): ReleaseNoteEntry | undefined {
  return RELEASE_NOTES.find((entry) => entry.version === version) ?? RELEASE_NOTES[0];
}
