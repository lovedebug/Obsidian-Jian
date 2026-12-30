import { describe, expect, it } from 'vitest';
import { App, TAbstractFile, TFile, TFolder } from 'obsidian';

import { AnnotationIndex } from '../../apps/obsidian-plugin/src/services/annotation-index';
import {
  AnnotationWriteService,
  applyUtf16EditsToString,
} from '../../apps/obsidian-plugin/src/services/annotation-write-service';
import {
  SelectionGroup,
  buildJianUriWasm,
  findLegacyExcerptCandidatesWasm,
  mergeExcerptScopedWasm,
  planRemoveHighlightWasm,
  relocateAnnotationGroupWasm,
  resolveAnnotationSelectionWasm,
} from '../../apps/obsidian-plugin/src/services/wasm-bridge';

/** Minimal in-memory Obsidian App mock supporting `TFile`, `TFolder`, `Vault.process`, and `FileManager.trashFile`. */
function createMockApp(initialFiles: Record<string, string>, failCreatePath?: string) {
  const files = new Map<string, { file: TFile; content: string }>();
  const folders = new Map<string, TFolder>();
  const trashedPaths: string[] = [];

  const ensureFolder = (folderPath: string): TFolder => {
    const existing = folders.get(folderPath);
    if (existing) return existing;
    const folder = new (TFolder as unknown as new (p: string) => TFolder)(folderPath);
    folder.path = folderPath;
    folder.name = folderPath.split('/').pop() ?? folderPath;
    folder.children = [];
    folders.set(folderPath, folder);
    return folder;
  };

  const registerFile = (path: string, content: string): TFile => {
    const file = new (TFile as unknown as new (p: string) => TFile)(path);
    file.path = path;
    file.name = path.split('/').pop() ?? path;
    file.basename = file.name.replace(/\.md$/i, '');
    files.set(path, { file, content });
    const slash = path.lastIndexOf('/');
    if (slash > 0) {
      const parent = ensureFolder(path.slice(0, slash));
      if (!parent.children.includes(file)) {
        parent.children.push(file);
      }
    }
    return file;
  };

  for (const [p, c] of Object.entries(initialFiles)) {
    registerFile(p, c);
  }

  const vault = {
    getAbstractFileByPath: (path: string): TAbstractFile | null => {
      const f = files.get(path);
      if (f) return f.file;
      return folders.get(path) ?? null;
    },
    getMarkdownFiles: (): TFile[] => Array.from(files.values()).map((e) => e.file),
    cachedRead: (file: TFile): Promise<string> =>
      Promise.resolve(files.get(file.path)?.content ?? ''),
    createFolder: (path: string): Promise<TFolder> => Promise.resolve(ensureFolder(path)),
    create: (path: string, data: string): Promise<TFile> => {
      if (failCreatePath && path === failCreatePath) {
        return Promise.reject(new Error('Simulated disk write failure'));
      }
      return Promise.resolve(registerFile(path, data));
    },
    process: (file: TFile, fn: (data: string) => string): Promise<string> => {
      const entry = files.get(file.path);
      if (!entry) return Promise.reject(new Error(`Missing file ${file.path}`));
      const next = fn(entry.content);
      entry.content = next;
      return Promise.resolve(next);
    },
  };

  const fileManager = {
    trashFile: (target: TAbstractFile): Promise<void> => {
      trashedPaths.push(target.path);
      if (target instanceof TFile) {
        files.delete(target.path);
        const slash = target.path.lastIndexOf('/');
        if (slash > 0) {
          const parent = folders.get(target.path.slice(0, slash));
          if (parent) {
            parent.children = parent.children.filter((c) => c.path !== target.path);
          }
        }
      } else if (target instanceof TFolder) {
        folders.delete(target.path);
      }
      return Promise.resolve();
    },
  };

  const app = { vault, fileManager } as unknown as App;
  return {
    app,
    getContent: (path: string) => files.get(path)?.content,
    getFile: (path: string) => files.get(path)?.file,
    hasFolder: (path: string) => folders.has(path),
    trashedPaths,
  };
}

describe('annotations phase 2 (real WASM)', () => {
  it('P2-AC-01: prevents mis-attachment after deletion, detects in-highlight rewrites, and flags ambiguity', async () => {
    const deletedFirstGroup: SelectionGroup = {
      sid: 's-261230-k7m2a',
      exact: '同意',
      prefix: '第一章关于架构权衡的结论我非常',
      suffix: '，值得团队反复阅读。',
      excerpts: [],
      orphaned: false,
      archived: false,
      notes: [],
    };
    const mdAfterDelete =
      '第一章背景介绍。\n\n第八章关于工程实践的总结我完全==同意==，尤其是自动化测试部分。';
    expect(await relocateAnnotationGroupWasm(mdAfterDelete, deletedFirstGroup)).toEqual({
      status: 'unmatched',
    });

    const rewriteGroup: SelectionGroup = {
      sid: 's-261230-k7m2a',
      exact: '深度工作需要刻意练习',
      prefix: '第一章指出',
      suffix: '，否则难以持续产出高质量作品。',
      excerpts: [],
      orphaned: false,
      archived: false,
      notes: [],
    };
    const mdRewritten =
      '第一章指出==深度工作需要长期刻意练习==，否则难以持续产出高质量作品。';
    const rewriteRes = await relocateAnnotationGroupWasm(mdRewritten, rewriteGroup);
    expect(rewriteRes.status).toBe('rewritten_in_highlight');
    if (rewriteRes.status === 'rewritten_in_highlight') {
      expect(rewriteRes.current_text).toBe('深度工作需要长期刻意练习');
      expect(rewriteRes.similarity).toBeGreaterThanOrEqual(0.45);
    }

    const dupMd = '结论：==同意==。\n\n结论：==同意==。';
    const ambigGroup: SelectionGroup = {
      sid: 's-261230-k7m2a',
      exact: '同意',
      prefix: '结论：',
      suffix: '。',
      excerpts: [],
      orphaned: false,
      archived: false,
      notes: [],
    };
    expect(await relocateAnnotationGroupWasm(dupMd, ambigGroup)).toEqual({
      status: 'ambiguous',
      candidate_count: 2,
    });
  });

  it('P2-AC-02: performs per-excerpt source_path + sid / eid deduplication without false positives', async () => {
    const uriA = await buildJianUriWasm({
      vault_name: 'Notes',
      source_path: '工作/深度工作.md',
      sid: 's-261230-aaaaa',
      eid: 'e-261230-11111',
    });
    const note = `## Reading Highlights\n\n### 深度工作\n\n- 同意。长句里还有更多内容。\n\n  Source: [[工作/深度工作|深度工作]] · [定位原文](<${uriA}>)\n`;

    // 1. Different sid in same file + shorter phrase -> allowed
    const uriB = await buildJianUriWasm({
      vault_name: 'Notes',
      source_path: '工作/深度工作.md',
      sid: 's-261230-bbbbb',
      eid: 'e-261230-22222',
    });
    const diffSid = await mergeExcerptScopedWasm({
      note_content: note,
      section_heading: 'Reading Highlights',
      article_heading: '深度工作',
      rendered_excerpt: `- 同意\n\n  Source: [[工作/深度工作|深度工作]] · [定位原文](<${uriB}>)`,
      raw_excerpt: '同意',
      identity: {
        source_path: '工作/深度工作.md',
        sid: 's-261230-bbbbb',
        eid: 'e-261230-22222',
      },
    });
    expect(diffSid.added).toBe(true);
    expect(diffSid.duplicate).toBe(false);

    // 2. Same basename in different folder -> allowed
    const uriC = await buildJianUriWasm({
      vault_name: 'Notes',
      source_path: '生活/深度工作.md',
      sid: 's-261230-aaaaa',
      eid: 'e-261230-33333',
    });
    const diffFolder = await mergeExcerptScopedWasm({
      note_content: note,
      section_heading: 'Reading Highlights',
      article_heading: '深度工作',
      rendered_excerpt: `- 同意。长句里还有更多内容。\n\n  Source: [[生活/深度工作|深度工作]] · [定位原文](<${uriC}>)`,
      raw_excerpt: '同意。长句里还有更多内容。',
      identity: {
        source_path: '生活/深度工作.md',
        sid: 's-261230-aaaaa',
        eid: 'e-261230-33333',
      },
    });
    expect(diffFolder.added).toBe(true);

    // 3. Same source_path + sid -> idempotent duplicate
    const sameSid = await mergeExcerptScopedWasm({
      note_content: note,
      section_heading: 'Reading Highlights',
      article_heading: '深度工作',
      rendered_excerpt: `- 同意\n\n  Source: [[工作/深度工作|深度工作]] · [定位原文](<${uriA}>)`,
      raw_excerpt: '同意',
      identity: {
        source_path: '工作/深度工作.md',
        sid: 's-261230-aaaaa',
        eid: 'e-261230-99999',
      },
    });
    expect(sameSid.added).toBe(false);
    expect(sameSid.duplicate).toBe(true);
  });

  it('P2-AC-03: resolves all AC-15 selection overlap cases and plans non-destructive highlight removal', async () => {
    const md = '专注是一种==稀缺的能力==，需要刻意练习。';
    const existing: SelectionGroup[] = [
      {
        sid: 's-261230-k7m2a',
        exact: '稀缺的能力',
        prefix: '专注是一种',
        suffix: '，需要刻意练习。',
        excerpts: [],
        orphaned: false,
        archived: false,
        notes: [],
      },
    ];

    // Partial overlap expands existing highlight & keeps sid
    const partialStart = md.indexOf('是一种==稀缺');
    const partialEnd = partialStart + '是一种==稀缺'.length;
    const expanded = await resolveAnnotationSelectionWasm({
      source_markdown: md,
      source_path: '阅读/深度工作.md',
      selection_start_utf16: partialStart,
      selection_end_utf16: partialEnd,
      existing_groups: existing,
    });
    expect(expanded.action).toBe('expand_existing_group');
    if (expanded.action === 'expand_existing_group') {
      expect(expanded.sid).toBe('s-261230-k7m2a');
      expect(expanded.highlight_plan.updated_markdown).toBe(
        '专注==是一种稀缺的能力==，需要刻意练习。',
      );
    }

    // Crossing two distinct annotated highlights is rejected
    const mdTwo = '==专注==是一种==稀缺的能力==。';
    const twoGroups: SelectionGroup[] = [
      {
        sid: 's-261230-aaaaa',
        exact: '专注',
        prefix: '',
        suffix: '是一种稀缺的能力。',
        excerpts: [],
        orphaned: false,
        archived: false,
        notes: [],
      },
      {
        sid: 's-261230-bbbbb',
        exact: '稀缺的能力',
        prefix: '专注是一种',
        suffix: '。',
        excerpts: [],
        orphaned: false,
        archived: false,
        notes: [],
      },
    ];
    const rejected = await resolveAnnotationSelectionWasm({
      source_markdown: mdTwo,
      source_path: '阅读/深度工作.md',
      selection_start_utf16: 0,
      selection_end_utf16: mdTwo.length,
      existing_groups: twoGroups,
    });
    expect(rejected).toEqual({
      action: 'reject_cross_annotated_groups',
      conflicting_sids: ['s-261230-aaaaa', 's-261230-bbbbb'],
    });

    // AC-12 highlight removal preserves prefixes and text
    const listMd = '- ==重点一==\n\n> ==重点二==\n';
    const edits = await planRemoveHighlightWasm({
      source_markdown: listMd,
      selection_start_utf16: 0,
      selection_end_utf16: listMd.length,
    });
    expect(applyUtf16EditsToString(listMd, edits)).toBe('- 重点一\n\n> 重点二\n');
  });

  it('P2-AC-04: executes Tier 1/2/3 writes, preserves concurrent edits, retries idempotently, and cleans up empty groups/files', async () => {
    const mock = createMockApp({
      '阅读/深度工作.md': '第一章指出深度工作需要刻意练习，否则难以持续产出。',
      'Daily/2026-12-30.md': '# 2026-12-30\n\n## Tasks\n- [ ] 手写待办\n',
    });
    const index = new AnnotationIndex();
    const writer = new AnnotationWriteService(mock.app, index);

    const sourceFile = mock.getFile('阅读/深度工作.md')!;
    const dailyFile = mock.getFile('Daily/2026-12-30.md')!;
    const sourceMd = mock.getContent('阅读/深度工作.md')!;
    const start = sourceMd.indexOf('深度工作需要刻意练习');
    const end = start + '深度工作需要刻意练习'.length;

    // Tier 3: unhighlighted selection + note + excerpt
    const res = await writer.saveAnnotation({
      sourceFile,
      sourceTitle: '深度工作',
      sourceMarkdown: sourceMd,
      selectionStartUtf16: start,
      selectionEndUtf16: end,
      noteBody: '每天固定两小时。',
      annotationDir: 'Annotations',
      excerptTarget: {
        targetFile: dailyFile,
        sectionHeading: 'Reading Highlights',
        articleHeading: '深度工作',
        renderedExcerptBuilder: (sid, eid, exact) =>
          `- ${exact}\n\n  Source: [[阅读/深度工作|深度工作]] · [定位原文](<obsidian://jian?vault=Notes&sid=${sid}&eid=${eid}&file=%E9%98%85%E8%AF%BB%2F%E6%B7%B1%E5%BA%A6%E5%B7%A5%E4%BD%9C.md>)`,
      },
    });

    expect(res.tier).toBe(3);
    expect(res.excerptAdded).toBe(true);
    expect(mock.getContent('阅读/深度工作.md')).toContain('==深度工作需要刻意练习==');
    expect(mock.getContent('Daily/2026-12-30.md')).toContain('sid=' + res.sid);
    expect(mock.getContent('Daily/2026-12-30.md')).toContain('- [ ] 手写待办');
    expect(writer.isRecentSelfWrite(res.annotationFilePath)).toBe(true);

    // Retry with same eid is strictly idempotent
    const retryRes = await writer.saveAnnotation({
      sourceFile,
      sourceTitle: '深度工作',
      sourceMarkdown: mock.getContent('阅读/深度工作.md')!,
      selectionStartUtf16: mock.getContent('阅读/深度工作.md')!.indexOf('深度工作'),
      selectionEndUtf16: mock.getContent('阅读/深度工作.md')!.indexOf('深度工作') + 4,
      noteBody: '第二条想法。',
      annotationDir: 'Annotations',
      excerptTarget: {
        targetFile: dailyFile,
        sectionHeading: 'Reading Highlights',
        articleHeading: '深度工作',
        retryEid: res.eid,
        renderedExcerptBuilder: (sid, eid, exact) =>
          `- ${exact}\n\n  Source: [[阅读/深度工作|深度工作]] · [定位原文](<obsidian://jian?vault=Notes&sid=${sid}&eid=${eid}&file=%E9%98%85%E8%AF%BB%2F%E6%B7%B1%E5%BA%A6%E5%B7%A5%E4%BD%9C.md>)`,
      },
    });
    expect(retryRes.sid).toBe(res.sid);
    expect(retryRes.excerptAdded).toBe(false);
    expect(retryRes.excerptDuplicate).toBe(true);

    // Delete both notes while excerpt still exists -> group shell preserved, file NOT trashed
    const annFile = mock.getFile(res.annotationFilePath)!;
    const del1 = await writer.deleteNote(annFile, res.sid, res.noteId);
    expect(del1).toEqual({ removedGroup: false, trashedFile: false });
    const del2 = await writer.deleteNote(annFile, res.sid, retryRes.noteId);
    expect(del2).toEqual({ removedGroup: false, trashedFile: false });
    expect(index.getGroupBySid('阅读/深度工作.md', res.sid)).not.toBeNull();

    // Remove the last excerpt ref -> empty group removed AND empty file trashed via FileManager.trashFile
    const remEx = await writer.removeExcerptRef(annFile, res.sid, res.eid!);
    expect(remEx).toEqual({ removedGroup: true, trashedFile: true });
    expect(mock.trashedPaths).toContain(res.annotationFilePath);
    expect(index.getBySourcePath('阅读/深度工作.md')).toBeNull();
  });

  it('P2-AC-04b: reclaims newly created empty annotation directory on first-write failure (AC-19)', async () => {
    const mock = createMockApp(
      { '阅读/深度工作.md': '==深度工作需要刻意练习==' },
      // Force failure on any new create inside Annotations/ by matching exact path via monkey-patch
    );
    const origCreate = mock.app.vault.create.bind(mock.app.vault);
    mock.app.vault.create = (path: string, data: string) => {
      if (path.startsWith('Annotations/')) {
        return Promise.reject(new Error('Simulated ENOSPC'));
      }
      return origCreate(path, data);
    };

    const index = new AnnotationIndex();
    const writer = new AnnotationWriteService(mock.app, index);
    await expect(
      writer.saveAnnotation({
        sourceFile: mock.getFile('阅读/深度工作.md')!,
        sourceTitle: '深度工作',
        sourceMarkdown: '==深度工作需要刻意练习==',
        selectionStartUtf16: 2,
        selectionEndUtf16: 12,
        noteBody: '测试失败回滚空目录',
        annotationDir: 'Annotations',
      }),
    ).rejects.toThrow('Simulated ENOSPC');

    expect(mock.hasFolder('Annotations')).toBe(false);
    expect(mock.trashedPaths).toContain('Annotations');
  });

  it('P2-AC-05: discovers unambiguous V1 legacy excerpt links on demand and patches sid/eid surgically', async () => {
    const legacyUri = await buildJianUriWasm({
      vault_name: 'Notes',
      source_path: '阅读/深度工作.md',
      section: '第一章',
      quote: {
        type: 'TextQuoteSelector',
        exact: '深度工作需要刻意练习',
        prefix: '第一章指出',
        suffix: '，否则难以持续产出。',
      },
    });
    const oldDailyMd = `# 2026-12-24\n\n- 我手改过的摘录内容\n\n  Source: [[阅读/深度工作|深度工作]] · [定位原文](<${legacyUri}>)\n`;

    const mock = createMockApp({
      '阅读/深度工作.md': '第一章指出==深度工作需要刻意练习==，否则难以持续产出。',
      'Daily/2026-12-24.md': oldDailyMd,
    });
    const index = new AnnotationIndex();
    const writer = new AnnotationWriteService(mock.app, index);

    // Save note on source first (Tier 1)
    const saved = await writer.saveAnnotation({
      sourceFile: mock.getFile('阅读/深度工作.md')!,
      sourceTitle: '深度工作',
      sourceMarkdown: mock.getContent('阅读/深度工作.md')!,
      selectionStartUtf16: 7,
      selectionEndUtf16: 17,
      noteBody: '值得实践',
      annotationDir: 'Annotations',
    });

    const doc = index.getBySourcePath('阅读/深度工作.md')!;
    const candidates = await findLegacyExcerptCandidatesWasm(oldDailyMd, [doc]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].sid).toBe(saved.sid);

    const eid = await writer.bindLegacyExcerpt(
      mock.getFile(saved.annotationFilePath)!,
      mock.getFile('Daily/2026-12-24.md')!,
      candidates[0],
    );

    const patchedDaily = mock.getContent('Daily/2026-12-24.md')!;
    expect(patchedDaily).toContain('- 我手改过的摘录内容');
    expect(patchedDaily).toContain(`sid=${saved.sid}`);
    expect(patchedDaily).toContain(`eid=${eid}`);
    expect(index.getByEid(eid)).toHaveLength(1);
  });
});
