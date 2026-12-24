import { afterEach, describe, expect, it } from 'vitest';

import {
  expandCustomDateTimeTokens,
  isPathAllowedByWhitelist,
} from '../../apps/obsidian-plugin/src/services/capture-service';
import {
  buildDailyNotePath,
  renderDailyNoteTemplate,
} from '../../apps/obsidian-plugin/src/services/daily-note-service';
import { setLocaleOverride, t } from '../../apps/obsidian-plugin/src/services/i18n';

afterEach(() => {
  setLocaleOverride(null);
});

describe('Daily Note, whitelist, template tokens, and i18n services', () => {
  const fixedClock = {
    format(pattern: string): string {
      const table: Record<string, string> = {
        'YYYY-MM-DD': '2026-12-24',
        'YYYY/MM/DD': '2026/12/24',
        'HH:mm': '08:30',
        'HH:mm:ss': '08:30:45',
      };
      return table[pattern] ?? pattern;
    },
  };

  it('builds normalized Daily Note paths across folder and nested date formats', () => {
    expect(
      buildDailyNotePath({ folder: 'Daily', format: 'YYYY-MM-DD', template: '' }, fixedClock),
    ).toBe('Daily/2026-12-24.md');

    expect(
      buildDailyNotePath({ folder: '', format: 'YYYY/MM/DD', template: '' }, fixedClock),
    ).toBe('2026/12/24.md');
  });

  it('renders daily note template tokens and custom excerpt date/time tokens', () => {
    expect(
      renderDailyNoteTemplate(
        '# {{title}}\nCreated: {{date:YYYY/MM/DD}} {{time}}',
        '2026-12-24',
        fixedClock,
      ),
    ).toBe('# 2026-12-24\nCreated: 2026/12/24 08:30');

    expect(
      expandCustomDateTimeTokens(
        '- {{content}} ({{date:YYYY/MM/DD}} {{time:HH:mm:ss}})',
        fixedClock as never,
      ),
    ).toBe('- {{content}} (2026/12/24 08:30:45)');
  });

  it('evaluates optional source folder whitelists safely', () => {
    expect(isPathAllowedByWhitelist('Anything/Note.md', '')).toBe(true);
    expect(isPathAllowedByWhitelist('Clippings/AI.md', 'Clippings')).toBe(true);
    expect(isPathAllowedByWhitelist('Clippings/Sub/AI.md', 'Clippings\nArticles')).toBe(true);
    expect(isPathAllowedByWhitelist('ClippingsExtra/AI.md', 'Clippings')).toBe(false);
    expect(isPathAllowedByWhitelist('Daily/2026-12-24.md', 'Clippings, Reading')).toBe(false);
  });

  it('switches cleanly between English and Chinese locales', () => {
    setLocaleOverride('en');
    expect(t('command.captureDaily')).toBe('Capture highlight to daily note');
    expect(t('notice.capturedTo', { name: '2026-12-24' })).toBe(
      'Captured highlight to 2026-12-24.',
    );

    setLocaleOverride('zh');
    expect(t('command.captureDaily')).toBe('高亮并摘录到今日日记');
    expect(t('notice.capturedTo', { name: '2026-12-24' })).toBe('已摘录到 2026-12-24。');
  });

  it('keeps in-app release notes synchronized with manifest.json version', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const { RELEASE_NOTES } = await import('../../apps/obsidian-plugin/src/data/release-notes');

    const manifest = JSON.parse(
      readFileSync(resolve(__dirname, '../../manifest.json'), 'utf8'),
    ) as { version: string };
    const entry = RELEASE_NOTES.find((item) => item.version === manifest.version);
    expect(entry).toBeDefined();
    expect(entry?.highlights.en.length).toBeGreaterThan(0);
    expect(entry?.highlights.zh.length).toBeGreaterThan(0);
  });
});
