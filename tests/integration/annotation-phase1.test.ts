import { describe, expect, it } from 'vitest';
import type { TFile, Vault } from 'obsidian';

import {
  formatLocalIsoTimestamp,
  generateEid,
  generateNoteId,
  generateSid,
  generateSourceTag,
} from '../../apps/obsidian-plugin/src/services/annotation-id';
import { AnnotationIndex } from '../../apps/obsidian-plugin/src/services/annotation-index';
import {
  AnnotationDocument,
  JianWasmError,
  buildJianUriWasm,
  mergeAnnotationDocsWasm,
  parseAnnotationDocWasm,
  parseJianUriWasm,
  serializeAnnotationDocWasm,
  validateAnnotationPathWasm,
} from '../../apps/obsidian-plugin/src/services/wasm-bridge';

function createMockVault(files: Record<string, string>): Vault {
  const entries = Object.entries(files).map(([path, content]) => ({
    file: { path, basename: path.split('/').pop() ?? path } as unknown as TFile,
    content,
  }));
  const contentMap = new Map(entries.map((e) => [e.file.path, e.content]));

  return {
    getMarkdownFiles: () => entries.map((e) => e.file),
    cachedRead: (file: TFile) => Promise.resolve(contentMap.get(file.path) ?? ''),
  } as unknown as Vault;
}

describe('annotations phase 1 (real WASM)', () => {
  it('P1-AC-01: round-trips readable *.jian.md with multiline notes, lists, code blocks, and --> escaping', async () => {
    const fixedDate = new Date('2026-12-30T10:15:00+09:00');
    const doc: AnnotationDocument = {
      version: 1,
      source_path: '阅读/深度工作.md',
      source_tag: generateSourceTag(),
      source_title: '深度工作',
      groups: [
        {
          sid: generateSid(fixedDate),
          exact: '深度工作需要刻意练习。\n\n否则难以持续产出。',
          prefix: '第一章 | 箭头 --> 前文',
          suffix: '后文, 包含 @ 与 "引号"',
          excerpts: [
            {
              eid: generateEid(fixedDate),
              target_path: '日记/2026-12-30, 周三.md',
              snapshot_hint: '深度工作需要刻意练习。',
            },
          ],
          orphaned: false,
          archived: false,
          notes: [
            {
              id: generateNoteId(fixedDate),
              created: formatLocalIsoTimestamp(fixedDate),
              updated: formatLocalIsoTimestamp(fixedDate),
              body: [
                '第一段想法。',
                '',
                '- 要点 1',
                '- 要点 2',
                '',
                '```ts',
                '## 伪选段标题',
                '### 伪批注标题',
                'const arrow = "-->";',
                '```',
              ].join('\n'),
            },
          ],
        },
      ],
    };

    expect(doc.source_tag).toMatch(/^[0-9a-z]{4}$/);
    expect(doc.groups[0].sid).toMatch(/^s-\d{6}-[0-9a-z]{5}$/);
    expect(doc.groups[0].excerpts[0].eid).toMatch(/^e-\d{6}-[0-9a-z]{5}$/);
    expect(doc.groups[0].notes[0].id).toMatch(/^n-\d{6}-[0-9a-z]{5}$/);

    const serialized = await serializeAnnotationDocWasm(doc);
    expect(serialized).not.toContain('<!--');
    expect(serialized).not.toContain('# [[');
    expect(serialized).not.toContain('> — [↗ 定位原文]');
    expect(serialized).not.toContain(`## [${doc.groups[0].sid}]`);
    expect(serialized).toContain('> [!quote] 深度工作需要刻意练习。… [↗](<obsidian://jian?');

    const parsed = await parseAnnotationDocWasm(serialized);
    expect(parsed).toEqual(doc);
  });

  it('P1-AC-02: distinguishes non-Jian markdown, unsupported versions, and corrupt syntax', async () => {
    await expect(parseAnnotationDocWasm('# 普通笔记\n\n没有协议头。')).rejects.toMatchObject({
      name: 'JianWasmError',
      code: 'not_jian_annotation_file',
    });

    await expect(
      parseAnnotationDocWasm(
        '---\njian_annotation_version: 99\nsource_path: a.md\nsource_tag: k7m2\n---\n',
      ),
    ).rejects.toMatchObject({
      name: 'JianWasmError',
      code: 'unsupported_version',
    });

    const corrupt = [
      '---',
      'jian_annotation_version: 1',
      'source_path: a.md',
      'source_tag: k7m2',
      '---',
      '',
      '> [!quote] [↗](<obsidian://jian?sid=not-valid>)',
      '> 原句',
    ].join('\n');

    await expect(parseAnnotationDocWasm(corrupt)).rejects.toBeInstanceOf(JianWasmError);
    await expect(parseAnnotationDocWasm(corrupt)).rejects.toMatchObject({
      code: 'corrupt_syntax',
    });
  });

  it('P1-AC-03: encodes and decodes obsidian://jian URIs with and without sid/eid', async () => {
    const uriWithIds = await buildJianUriWasm({
      vault_name: 'My Vault',
      source_path: '阅读/深度工作.md',
      section: '第一章',
      sid: 's-261230-k7m2a',
      eid: 'e-261230-9p4xm',
      quote: {
        type: 'TextQuoteSelector',
        exact: '深度工作需要刻意练习',
        prefix: '第一章指出',
        suffix: '，否则难以持续产出。',
      },
    });
    expect(uriWithIds).toContain('sid=s-261230-k7m2a');
    expect(uriWithIds).toContain('eid=e-261230-9p4xm');

    const parsed = await parseJianUriWasm(`<${uriWithIds}>`);
    expect(parsed).toEqual({
      vault: 'My Vault',
      file: '阅读/深度工作.md',
      section: '第一章',
      sid: 's-261230-k7m2a',
      eid: 'e-261230-9p4xm',
      quote: {
        type: 'TextQuoteSelector',
        exact: '深度工作需要刻意练习',
        prefix: '第一章指出',
        suffix: '，否则难以持续产出。',
      },
    });

    const legacyUri = await buildJianUriWasm({
      vault_name: 'My Vault',
      source_path: 'Reading/Legacy.md',
    });
    const parsedLegacy = await parseJianUriWasm(legacyUri);
    expect(parsedLegacy).toEqual({
      vault: 'My Vault',
      file: 'Reading/Legacy.md',
      section: null,
      sid: null,
      eid: null,
      quote: null,
    });
  });

  it('P1-AC-04: rejects hidden/escaping directories, enforces anti-nesting, and builds flat filenames', async () => {
    for (const badDir of ['.annotations', 'Notes/.hidden', '../outside', '/abs/path', '   ']) {
      await expect(
        validateAnnotationPathWasm({ annotation_dir: badDir }),
      ).rejects.toBeInstanceOf(JianWasmError);
    }

    const ok = await validateAnnotationPathWasm({
      annotation_dir: 'Jian/Annotations/',
      file_path: 'Jian/Annotations/深度工作--k7m2.jian.md',
      source_path: '阅读/深度工作.md',
      source_tag: 'k7m2',
    });
    expect(ok).toEqual({
      normalized_dir: 'Jian/Annotations',
      is_protected: true,
      filename: '深度工作.jian.md',
    });

    const movedJianFile = await validateAnnotationPathWasm({
      annotation_dir: 'Annotations',
      file_path: 'Elsewhere/moved--k7m2.JIAN.MD',
    });
    expect(movedJianFile.is_protected).toBe(true);

    const normalNote = await validateAnnotationPathWasm({
      annotation_dir: 'Annotations',
      file_path: 'Reading/深度工作.md',
    });
    expect(normalNote.is_protected).toBe(false);
  });

  it('P1-AC-05: rebuilds pure in-memory index, aggregates dual files, preserves conflicts, and detects duplicate eids', async () => {
    const docA: AnnotationDocument = {
      version: 1,
      source_path: '阅读/深度工作.md',
      source_tag: 'k7m2',
      source_title: '深度工作',
      groups: [
        {
          sid: 's-261230-k7m2a',
          exact: '深度工作需要刻意练习',
          prefix: '第一章',
          suffix: '。',
          excerpts: [
            { eid: 'e-261230-9p4xm', target_path: 'Daily/2026-12-30.md' },
          ],
          orphaned: false,
          archived: false,
          notes: [
            {
              id: 'n-261230-3q8vn',
              created: '2026-12-30T10:00:00+09:00',
              updated: '2026-12-30T10:05:00+09:00',
              body: '设备 A 的批注',
            },
          ],
        },
      ],
    };

    const docB: AnnotationDocument = {
      version: 1,
      source_path: '阅读/深度工作.md',
      source_tag: 'x9p1',
      source_title: '深度工作',
      groups: [
        {
          sid: 's-261230-k7m2a',
          exact: '深度工作需要刻意练习',
          prefix: '第一章',
          suffix: '。',
          excerpts: [
            { eid: 'e-261230-9p4xm', target_path: 'Reviews/Copy.md' },
          ],
          orphaned: false,
          archived: false,
          notes: [
            {
              id: 'n-261230-3q8vn',
              created: '2026-12-30T10:00:00+09:00',
              updated: '2026-12-30T10:10:00+09:00',
              body: '设备 B 的更新批注',
            },
          ],
        },
      ],
    };

    const mdA = await serializeAnnotationDocWasm(docA);
    const mdB = await serializeAnnotationDocWasm(docB);

    const vault = createMockVault({
      'Annotations/深度工作--k7m2.jian.md': mdA,
      'Annotations/深度工作--x9p1.jian.md': mdB,
      'Annotations/无关用户笔记.jian.md': '# 我只是普通笔记，没有协议头',
      'Annotations/nested/should-ignore--abcd.jian.md': mdA,
      'Annotations/corrupt--bad1.jian.md':
        '---\njian_annotation_version: 1\nsource_path: a.md\nsource_tag: bad1\n---\n\n> [!quote] [↗](<obsidian://jian?sid=bad>)\n',
    });

    const index = new AnnotationIndex();
    await index.rebuild(vault, 'Annotations');

    // Dual-file detection & read-only aggregation
    expect(index.getFilesForSource('阅读/深度工作.md')).toHaveLength(2);
    expect(index.getDuplicateSourceFiles().size).toBe(1);

    const aggregated = index.getBySourcePath('阅读/深度工作.md');
    expect(aggregated).not.toBeNull();
    expect(aggregated!.groups[0].notes).toHaveLength(2);
    expect(aggregated!.groups[0].notes.map((n) => n.body)).toContain('设备 A 的批注');
    expect(aggregated!.groups[0].notes.map((n) => n.body)).toContain('设备 B 的更新批注');

    // Duplicate eid detection across targets
    const dupEids = index.getDuplicateEids();
    expect(dupEids).toHaveLength(1);
    expect(dupEids[0].eid).toBe('e-261230-9p4xm');
    expect(dupEids[0].occurrences).toHaveLength(2);

    // Corrupt file reported, non-Jian file ignored
    expect(index.getCorruptFiles()).toHaveLength(1);
    expect(index.getCorruptFiles()[0].filePath).toBe('Annotations/corrupt--bad1.jian.md');

    // Clear and rebuild produces identical results (INV-4)
    const snapshotBefore = JSON.stringify(aggregated);
    index.clear();
    expect(index.getBySourcePath('阅读/深度工作.md')).toBeNull();
    await index.rebuild(vault, 'Annotations');
    expect(JSON.stringify(index.getBySourcePath('阅读/深度工作.md'))).toBe(snapshotBefore);

    // Explicit one-click merge matches aggregated result
    const merged = await mergeAnnotationDocsWasm(docA, docB);
    expect(merged.conflict_copies).toBe(1);
    expect(merged.document.groups[0].excerpts).toHaveLength(2);
  });
});
