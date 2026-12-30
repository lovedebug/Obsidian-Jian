import { describe, expect, it } from 'vitest';

import { AnnotationIndex } from '../../apps/obsidian-plugin/src/services/annotation-index';
import {
  AnnotationDocument,
  SelectionGroup,
  detectDuplicateEidsWasm,
  relocateAnnotationGroupWasm,
  relocateAnnotationGroupsBatchWasm,
  serializeAnnotationDocWasm,
} from '../../apps/obsidian-plugin/src/services/wasm-bridge';

describe('Annotation batch relocation & stateless duplicate-eid equivalence', () => {
  it('batch relocation matches single-group relocation identically on a 68KB CJK+emoji+blockquote article', async () => {
    const para = '这是一段用于性能与等价性测试的中文段落，包含 **加粗**、[[双链]] 和 😀 表情。\n\n';
    let longMd = '# 🚀 长文等价性测试\n\n';
    const groups: SelectionGroup[] = [];

    for (let i = 0; i < 50; i++) {
      longMd += para.repeat(10);
      const exact = `第 ${i} 处被高亮的核心观点句子 🚀，用于测试批量重定位。`;
      if (i % 10 === 0) {
        longMd += `> ==${exact}==\n\n`;
      } else if (i === 25) {
        // Minor rewrite inside highlight with distinct surrounding context
        longMd += `第二十五章独特前导 ==第 25 处被高亮的已改写核心观点句子 🚀，用于测试批量重定位。== 第二十五章独特后续。\n\n`;
      } else {
        longMd += `前导说明文字 ==${exact}== 后续说明文字。\n\n`;
      }
      groups.push({
        sid: `s-261230-${i.toString(36).padStart(5, '0')}`,
        exact,
        prefix:
          i % 10 === 0
            ? '和 😀 表情。 '
            : i === 25
              ? '第二十五章独特前导 '
              : '前导说明文字 ',
        suffix:
          i % 10 === 0
            ? ' 这是一段用于性能与等价性测试的中文段落'
            : i === 25
              ? ' 第二十五章独特后续。'
              : ' 后续说明文字。',
        excerpts: [],
        orphaned: false,
        archived: false,
        notes: [],
      });
    }

    // Add an unmatched group too
    groups.push({
      sid: 's-261230-unm01',
      exact: '完全不存在的一段高亮文本。',
      prefix: '不存在的前文',
      suffix: '不存在的后文',
      excerpts: [],
      orphaned: false,
      archived: false,
      notes: [],
    });

    const batchResults = await relocateAnnotationGroupsBatchWasm(longMd, groups);
    const singleResults = [];
    for (const g of groups) {
      singleResults.push(await relocateAnnotationGroupWasm(longMd, g));
    }

    expect(batchResults).toEqual(singleResults);
    expect(batchResults[0].status).toBe('exact_match');
    expect(batchResults[25].status).toBe('rewritten_in_highlight');
    expect(batchResults[50].status).toBe('unmatched');
  });

  it('stateless AnnotationIndex duplicateEids matches detectDuplicateEidsWasm across upserts and deletes', async () => {
    const docA: AnnotationDocument = {
      version: 1,
      source_path: 'Books/Alpha.md',
      source_tag: 'aaa1',
      source_title: 'Alpha',
      groups: [
        {
          sid: 's-261230-aaa01',
          exact: 'Alpha quote',
          prefix: '',
          suffix: '',
          excerpts: [
            { eid: 'e-261230-dup01', target_path: 'Daily/2026-12-30.md', snapshot_hint: 'Alpha' },
            { eid: 'e-261230-unq01', target_path: 'Daily/2026-12-30.md', snapshot_hint: 'Alpha' },
          ],
          orphaned: false,
          archived: false,
          notes: [],
        },
      ],
    };

    const docB: AnnotationDocument = {
      version: 1,
      source_path: 'Books/Beta.md',
      source_tag: 'bbb2',
      source_title: 'Beta',
      groups: [
        {
          sid: 's-261230-bbb01',
          exact: 'Beta quote',
          prefix: '',
          suffix: '',
          excerpts: [
            { eid: 'e-261230-dup01', target_path: 'Daily/2026-12-31.md', snapshot_hint: 'Beta' },
          ],
          orphaned: false,
          archived: false,
          notes: [],
        },
      ],
    };

    const mdA = await serializeAnnotationDocWasm(docA);
    const mdB = await serializeAnnotationDocWasm(docB);

    const index = new AnnotationIndex();
    await index.upsertFile('Annotations/Alpha--aaa1.jian.md', mdA);
    await index.upsertFile('Annotations/Beta--bbb2.jian.md', mdB);

    const wasmConflicts = await detectDuplicateEidsWasm([docA, docB]);
    expect(index.getDuplicateEids()).toEqual(wasmConflicts);
    expect(index.getDuplicateEids()).toHaveLength(1);
    expect(index.getDuplicateEids()[0].eid).toBe('e-261230-dup01');

    // Removing Beta clears the duplicate conflict cleanly
    await index.removeFile('Annotations/Beta--bbb2.jian.md');
    expect(index.getDuplicateEids()).toEqual(await detectDuplicateEidsWasm([docA]));
    expect(index.getDuplicateEids()).toHaveLength(0);
  });
});
