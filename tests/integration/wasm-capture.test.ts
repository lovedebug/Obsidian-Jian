import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  extractHighlightsWasm,
  locateQuoteInMarkdownWasm,
  MarginWasmError,
  planCaptureWasm,
  planHighlightOnlyWasm,
  renderTemplatePreviewWasm,
} from '../../apps/obsidian-plugin/src/services/wasm-bridge';
import { DEFAULT_EXCERPT_TEMPLATE } from '../../apps/obsidian-plugin/src/settings/types';

const fixtureSource = readFileSync(resolve(__dirname, '../fixtures/ai-agent.md'), 'utf8');
const fixtureDaily = readFileSync(resolve(__dirname, '../fixtures/daily-2026-12-24.md'), 'utf8');

describe('margin-wasm integration', () => {
  it('captures cross-paragraph selection without inserting ^block-id by default', async () => {
    const start = fixtureSource.indexOf('先发新模型');
    const end = fixtureSource.indexOf('又刷屏了。') + '又刷屏了。'.length;

    const plan = await planCaptureWasm({
      source_markdown: fixtureSource,
      source_path: 'Clippings/AI Agent Architecture.md',
      source_title: 'AI Agent Architecture',
      vault_name: 'DemoVault',
      selection_start_utf16: start,
      selection_end_utf16: end,
      target_markdown: fixtureDaily,
      section_heading: 'Reading Highlights',
      excerpt_template: DEFAULT_EXCERPT_TEMPLATE,
      link_alias: '定位原文',
      anchor_mode: 'text-quote',
      include_file_link: true,
      date_str: '2026-12-24',
      time_str: '08:30',
    });

    expect(plan.added_to_target).toBe(true);
    expect(plan.duplicate).toBe(false);
    expect(plan.block_id).toBeNull();
    expect(plan.nearest_section).toBe('Tool Use');

    // Source markdown wraps each paragraph individually without any ^block-id noise
    expect(plan.updated_source_markdown).toContain(
      '==先发新模型，展示几个惊为天人的 Demo，再透露自己还有更强的内部模型，最后表示暂时不能让大伙用。==\n\n==尤其当我们还忙着消化新模型，两家公司相关的安全报告又刷屏了。==',
    );
    expect(plan.updated_source_markdown).not.toContain('^');

    // Target note preserves ## Tasks below ## Reading Highlights and renders native link + obsidian://margin URI
    expect(plan.updated_target_markdown).toContain('### AI Agent Architecture');
    expect(plan.updated_target_markdown).toContain(
      '- 先发新模型，展示几个惊为天人的 Demo，再透露自己还有更强的内部模型，最后表示暂时不能让大伙用。\n\n  尤其当我们还忙着消化新模型，两家公司相关的安全报告又刷屏了。',
    );
    expect(plan.updated_target_markdown).toContain(
      '[[Clippings/AI Agent Architecture|AI Agent Architecture]] · [定位原文](<obsidian://margin?',
    );
    expect(plan.updated_target_markdown.trimEnd().endsWith('- [ ] Review daily highlights')).toBe(
      true,
    );

    // Round-trip: locate_quote_in_markdown finds the exact highlighted range back in updated source
    expect(plan.quote_selector).not.toBeNull();
    const located = await locateQuoteInMarkdownWasm(
      plan.updated_source_markdown,
      plan.quote_selector!,
    );
    expect(located).not.toBeNull();
    const matchedRaw = plan.updated_source_markdown.slice(located!.start_utf16, located!.end_utf16);
    expect(matchedRaw).toContain('先发新模型');
    expect(matchedRaw).toContain('又刷屏了。');

    // Idempotent second run produces zero duplicate entries and zero double-highlights
    const start2 = plan.updated_source_markdown.indexOf('==先发新模型');
    const end2 = plan.updated_source_markdown.indexOf('又刷屏了。==') + '又刷屏了。=='.length;
    const secondPlan = await planCaptureWasm({
      source_markdown: plan.updated_source_markdown,
      source_path: 'Clippings/AI Agent Architecture.md',
      source_title: 'AI Agent Architecture',
      vault_name: 'DemoVault',
      selection_start_utf16: start2,
      selection_end_utf16: end2,
      target_markdown: plan.updated_target_markdown,
      section_heading: 'Reading Highlights',
      excerpt_template: DEFAULT_EXCERPT_TEMPLATE,
      link_alias: '定位原文',
      anchor_mode: 'text-quote',
      include_file_link: true,
      date_str: '2026-12-24',
      time_str: '09:00',
    });
    expect(secondPlan.duplicate).toBe(true);
    expect(secondPlan.added_to_target).toBe(false);
    expect(secondPlan.already_highlighted).toBe(true);
    expect(secondPlan.updated_target_markdown).toBe(plan.updated_target_markdown);
  });

  it('supports optional native block-id mode cleanly', async () => {
    const start = fixtureSource.indexOf('Technology adoption');
    const end = fixtureSource.indexOf('with the user.') + 'with the user.'.length;

    const plan = await planCaptureWasm({
      source_markdown: fixtureSource,
      source_path: 'Clippings/AI Agent Architecture.md',
      source_title: 'AI Agent Architecture',
      vault_name: 'DemoVault',
      selection_start_utf16: start,
      selection_end_utf16: end,
      target_markdown: fixtureDaily,
      section_heading: 'Reading Highlights',
      excerpt_template: DEFAULT_EXCERPT_TEMPLATE,
      link_alias: '原文',
      anchor_mode: 'block-id',
      include_file_link: true,
      date_str: '2026-12-24',
      time_str: '08:30',
    });

    expect(plan.block_id).toMatch(/^[0-9a-f]{6}$/);
    expect(plan.updated_source_markdown).toContain(
      `- ==Technology adoption requires continuous evaluation.== ^${plan.block_id}`,
    );
    expect(plan.updated_source_markdown).toContain(
      '- ==Local-first storage keeps ownership with the user.==',
    );
    expect(plan.updated_target_markdown).toContain(
      `[[Clippings/AI Agent Architecture#^${plan.block_id}|原文]]`,
    );
  });

  it('supports highlight-only, template preview, highlight extraction, and structured errors', async () => {
    const start = fixtureSource.indexOf('Technology adoption');
    const end = start + 'Technology adoption'.length;
    const hl = await planHighlightOnlyWasm({
      source_markdown: fixtureSource,
      source_path: 'Clippings/AI Agent Architecture.md',
      selection_start_utf16: start,
      selection_end_utf16: end,
    });
    expect(hl.updated_markdown).toContain('- ==Technology adoption== requires');

    const extracted = await extractHighlightsWasm(hl.updated_markdown);
    expect(extracted).toHaveLength(1);
    expect(extracted[0].text).toBe('Technology adoption');

    const preview = await renderTemplatePreviewWasm('> {{content}}\n>\n> — {{title}} ({{section}})', {
      content: 'Para one.\n\nPara two.',
      source_link: '[[A|A]]',
      file_link: '[[A|A]]',
      excerpt_link: '[Locate](<obsidian://margin?file=A.md>)',
      title: 'A',
      section: 'Intro',
      block_id: '',
      date: '2026-12-24',
      time: '08:30',
    });
    expect(preview).toBe('> Para one.\n>\n> Para two.\n>\n> — A (Intro)');

    await expect(
      planHighlightOnlyWasm({
        source_markdown: fixtureSource,
        source_path: 'Clippings/AI Agent Architecture.md',
        selection_start_utf16: 5,
        selection_end_utf16: 12,
      }),
    ).rejects.toMatchObject<Partial<MarginWasmError>>({
      code: 'inside_frontmatter',
    });
  });
});
