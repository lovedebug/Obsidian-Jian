import { describe, expect, it } from 'vitest';

import { AnnotationIndex } from '../../apps/obsidian-plugin/src/services/annotation-index';
import {
  AnnotationDocument,
  parseAnnotationDocWasm,
  relocateAnnotationGroupWasm,
  resolveAnnotationSelectionWasm,
  serializeAnnotationDocWasm,
} from '../../apps/obsidian-plugin/src/services/wasm-bridge';

describe('Annotation blockquote relocation and clickable note timestamp URI', () => {
  it('relocates a full blockquote paragraph highlight as exact_match without false unmatched', async () => {
    const sourceMd = [
      '## 1. 95% 的工作在 Projects 里完成，5% 用 Tag',
      '',
      '> 过去，我会开一堆终端标签页，在同一个代码仓库的多个本地检出目录之间来回切换，好让各个 Claude 都不卡住、持续干活。',
      '',
      'Projects（项目）正好解决了这个问题，也是我眼下最喜欢的写代码方式。',
    ].join('\n');

    const quoteStart = sourceMd.indexOf('过去，我会开一堆终端标签页');
    const quoteEnd = sourceMd.indexOf('持续干活。') + '持续干活。'.length;

    const resolved = await resolveAnnotationSelectionWasm({
      source_markdown: sourceMd,
      source_path: 'Clippings/Boris.md',
      selection_start_utf16: quoteStart,
      selection_end_utf16: quoteEnd,
      existing_groups: [],
    });

    expect(resolved.action).toBe('create_new_group');
    if (resolved.action !== 'create_new_group') return;

    const relocated = await relocateAnnotationGroupWasm(
      resolved.highlight_plan.updated_markdown,
      {
        sid: 's-261230-bq001',
        exact: resolved.exact,
        prefix: resolved.prefix,
        suffix: resolved.suffix,
        excerpts: [],
        orphaned: false,
        archived: false,
        notes: [],
      },
    );

    expect(relocated.status).toBe('exact_match');
  });

  it('serializes note timestamp links with file & sid and resolves noteId via AnnotationIndex', async () => {
    const doc: AnnotationDocument = {
      version: 1,
      source_path: 'Clippings/Boris.md',
      source_tag: 'k7m2',
      source_title: 'Boris',
      groups: [
        {
          sid: 's-261230-bq001',
          exact: '过去，我会开一堆终端标签页。',
          prefix: '1. 95% 的工作在 Projects 里完成 ',
          suffix: ' Projects（项目）正好解决了这个问题。',
          excerpts: [],
          orphaned: false,
          archived: false,
          notes: [
            {
              id: 'n-261230-nt001',
              created: '2026-12-30T16:22:00+08:00',
              updated: '2026-12-30T16:22:00+08:00',
              body: '这是什么呀',
            },
          ],
        },
      ],
    };

    const md = await serializeAnnotationDocWasm(doc);
    expect(md).toContain(
      '[2026-12-30 16:22](<obsidian://jian?note=n-261230-nt001&file=Clippings%2FBoris.md&sid=s-261230-bq001&',
    );

    const parsed = await parseAnnotationDocWasm(md);
    expect(parsed.groups[0].notes[0].id).toBe('n-261230-nt001');
    expect(parsed.groups[0].notes[0].body).toBe('这是什么呀');

    const index = new AnnotationIndex();
    await index.upsertFile('Jian/Annotations/Boris--k7m2.jian.md', md);
    expect(index.getByNoteId('n-261230-nt001')).toEqual({
      sourcePath: 'Clippings/Boris.md',
      sid: 's-261230-bq001',
      noteId: 'n-261230-nt001',
      annotationFilePath: 'Jian/Annotations/Boris--k7m2.jian.md',
    });
  });
});
