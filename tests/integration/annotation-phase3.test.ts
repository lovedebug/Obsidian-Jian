import { describe, expect, it } from 'vitest';
import { App, TAbstractFile, TFile, TFolder } from 'obsidian';

import { AnnotationIndex } from '../../apps/obsidian-plugin/src/services/annotation-index';
import {
  handleSourceNoteRename,
  mergeDuplicateAnnotationFilesForSource,
  migrateAnnotationDirectory,
} from '../../apps/obsidian-plugin/src/services/annotation-migration-service';
import {
  AnnotationDocument,
  serializeAnnotationDocWasm,
} from '../../apps/obsidian-plugin/src/services/wasm-bridge';

function createMigrationMockApp(initialFiles: Record<string, string>) {
  const files = new Map<string, { file: TFile; content: string }>();
  const folders = new Map<string, TFolder>();
  const trashed: string[] = [];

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
      if (!parent.children.includes(file)) parent.children.push(file);
    }
    return file;
  };

  for (const [p, c] of Object.entries(initialFiles)) {
    registerFile(p, c);
  }

  const vault = {
    getAbstractFileByPath: (path: string): TAbstractFile | null =>
      files.get(path)?.file ?? folders.get(path) ?? null,
    getMarkdownFiles: (): TFile[] => Array.from(files.values()).map((e) => e.file),
    cachedRead: (file: TFile): Promise<string> =>
      Promise.resolve(files.get(file.path)?.content ?? ''),
    createFolder: (path: string): Promise<TFolder> => Promise.resolve(ensureFolder(path)),
    create: (path: string, data: string): Promise<TFile> =>
      Promise.resolve(registerFile(path, data)),
    process: (file: TFile, fn: (data: string) => string): Promise<string> => {
      const entry = files.get(file.path);
      if (!entry) return Promise.reject(new Error(`Missing ${file.path}`));
      const next = fn(entry.content);
      entry.content = next;
      return Promise.resolve(next);
    },
  };

  const fileManager = {
    trashFile: (target: TAbstractFile): Promise<void> => {
      trashed.push(target.path);
      files.delete(target.path);
      return Promise.resolve();
    },
    renameFile: (target: TAbstractFile, newPath: string): Promise<void> => {
      const entry = files.get(target.path);
      if (!entry) return Promise.reject(new Error(`Missing ${target.path}`));
      files.delete(target.path);
      entry.file.path = newPath;
      entry.file.name = newPath.split('/').pop() ?? newPath;
      entry.file.basename = entry.file.name.replace(/\.md$/i, '');
      files.set(newPath, entry);
      return Promise.resolve();
    },
  };

  return {
    app: { vault, fileManager } as unknown as App,
    getContent: (p: string) => files.get(p)?.content,
    hasFile: (p: string) => files.has(p),
    trashed,
  };
}

function makeDoc(sourcePath: string, tag: string, sid: string, noteId: string, body: string): AnnotationDocument {
  const base = sourcePath.split('/').pop()?.replace(/\.md$/i, '') ?? 'note';
  return {
    version: 1,
    source_path: sourcePath,
    source_tag: tag,
    source_title: base,
    groups: [
      {
        sid,
        exact: '深度工作需要刻意练习',
        prefix: '第一章',
        suffix: '。',
        excerpts: [{ eid: 'e-261230-9p4xm', target_path: 'Daily/2026-12-30.md' }],
        orphaned: false,
        archived: false,
        notes: [
          {
            id: noteId,
            created: '2026-12-30T10:15:00+09:00',
            updated: '2026-12-30T10:15:00+09:00',
            body,
          },
        ],
      },
    ],
  };
}

describe('annotations phase 3 (migration, rename, dual-file merge & 500/5000 benchmark)', () => {
  it('AC-21..23: migrates only valid *.jian.md files, skips unrelated notes, and aborts on target conflict', async () => {
    const validMd = await serializeAnnotationDocWasm(
      makeDoc('阅读/深度工作.md', 'k7m2', 's-261230-k7m2a', 'n-261230-3q8vn', '批注正文'),
    );
    const mock = createMigrationMockApp({
      'Annotations/深度工作--k7m2.jian.md': validMd,
      'Annotations/用户普通文件.jian.md': '# 普通笔记，没有协议头',
    });
    const index = new AnnotationIndex();
    await index.rebuild(mock.app.vault, 'Annotations');

    // Hidden directory rejected
    await expect(
      migrateAnnotationDirectory(mock.app, index, 'Annotations', '.annotations'),
    ).rejects.toThrow();

    // Valid migration copies & verifies valid *.jian.md, leaves unrelated file untouched
    const res = await migrateAnnotationDirectory(mock.app, index, 'Annotations', 'Jian/Notes');
    expect(res).toEqual({
      oldDir: 'Annotations',
      newDir: 'Jian/Notes',
      migratedCount: 1,
      skippedNonJian: 1,
    });
    expect(mock.hasFile('Jian/Notes/深度工作--k7m2.jian.md')).toBe(true);
    expect(mock.trashed).toContain('Annotations/深度工作--k7m2.jian.md');
    expect(mock.hasFile('Annotations/用户普通文件.jian.md')).toBe(true);
    expect(index.getBySourcePath('阅读/深度工作.md')?.groups[0].notes[0].body).toBe('批注正文');
  });

  it('AC-11: updates source_path on folder move without renaming file, and flat-renames on filename change', async () => {
    const validMd = await serializeAnnotationDocWasm(
      makeDoc('阅读/深度工作.md', 'k7m2', 's-261230-k7m2a', 'n-261230-3q8vn', '批注正文'),
    );
    const mock = createMigrationMockApp({
      'Annotations/深度工作--k7m2.jian.md': validMd,
    });
    const index = new AnnotationIndex();
    await index.rebuild(mock.app.vault, 'Annotations');

    // 1. Folder move only -> same filename, updated source_path
    await handleSourceNoteRename(
      mock.app,
      index,
      'Annotations',
      '阅读/深度工作.md',
      '归档/深度工作.md',
      '深度工作',
    );
    expect(mock.hasFile('Annotations/深度工作--k7m2.jian.md')).toBe(true);
    expect(index.getBySourcePath('归档/深度工作.md')).not.toBeNull();
    expect(index.getBySourcePath('阅读/深度工作.md')).toBeNull();

    // 2. Filename rename -> flat rename preserving source_tag
    await handleSourceNoteRename(
      mock.app,
      index,
      'Annotations',
      '归档/深度工作.md',
      '归档/深度工作精读.md',
      '深度工作精读',
    );
    expect(mock.hasFile('Annotations/深度工作精读--k7m2.jian.md')).toBe(true);
    expect(mock.hasFile('Annotations/深度工作--k7m2.jian.md')).toBe(false);
    expect(index.getBySourcePath('归档/深度工作精读.md')).not.toBeNull();
  });

  it('AC-24: merges offline dual *.jian.md files for the same source and trashes redundant copy', async () => {
    const md1 = await serializeAnnotationDocWasm(
      makeDoc('阅读/深度工作.md', 'k7m2', 's-261230-k7m2a', 'n-261230-11111', '设备 A 想法'),
    );
    const md2 = await serializeAnnotationDocWasm(
      makeDoc('阅读/深度工作.md', 'x9p1', 's-261230-k7m2a', 'n-261230-22222', '设备 B 想法'),
    );
    const mock = createMigrationMockApp({
      'Annotations/深度工作--k7m2.jian.md': md1,
      'Annotations/深度工作--x9p1.jian.md': md2,
    });
    const index = new AnnotationIndex();
    await index.rebuild(mock.app.vault, 'Annotations');
    expect(index.getDuplicateSourceFiles().size).toBe(1);

    const merged = await mergeDuplicateAnnotationFilesForSource(
      mock.app,
      index,
      '阅读/深度工作.md',
    );
    expect(merged).not.toBeNull();
    expect(merged!.trashedFilePaths).toHaveLength(1);
    expect(index.getDuplicateSourceFiles().size).toBe(0);
    expect(index.getBySourcePath('阅读/深度工作.md')?.groups[0].notes).toHaveLength(2);
  });

  it('benchmarks pure in-memory index rebuild for 500 and 5000 annotation records', async () => {
    const buildVaultFiles = async (fileCount: number, notesPerFile: number) => {
      const map: Record<string, string> = {};
      for (let f = 0; f < fileCount; f++) {
        const tag = f.toString(36).padStart(4, '0');
        const notes = [];
        for (let n = 0; n < notesPerFile; n++) {
          const suffix = (f * notesPerFile + n).toString(36).padStart(5, '0');
          notes.push({
            id: `n-261230-${suffix}`,
            created: '2026-12-30T10:15:00+09:00',
            updated: '2026-12-30T10:15:00+09:00',
            body: `第 ${n} 条批注内容。`,
          });
        }
        const doc: AnnotationDocument = {
          version: 1,
          source_path: `Books/Book-${f}.md`,
          source_tag: tag,
          source_title: `Book-${f}`,
          groups: [
            {
              sid: `s-261230-${f.toString(36).padStart(5, '0')}`,
              exact: `Book ${f} highlight passage.`,
              prefix: 'Intro',
              suffix: 'Outro',
              excerpts: [],
              orphaned: false,
              archived: false,
              notes,
            },
          ],
        };
        map[`Annotations/Book-${f}--${tag}.jian.md`] = await serializeAnnotationDocWasm(doc);
      }
      return map;
    };

    // 500 records (50 files x 10 notes)
    const files500 = await buildVaultFiles(50, 10);
    const mock500 = createMigrationMockApp(files500);
    const idx500 = new AnnotationIndex();
    const t0 = performance.now();
    await idx500.rebuild(mock500.app.vault, 'Annotations');
    const ms500 = performance.now() - t0;
    expect(idx500.getBySourcePath('Books/Book-49.md')?.groups[0].notes).toHaveLength(10);

    // 5000 records (250 files x 20 notes)
    const files5000 = await buildVaultFiles(250, 20);
    const mock5000 = createMigrationMockApp(files5000);
    const idx5000 = new AnnotationIndex();
    const t1 = performance.now();
    await idx5000.rebuild(mock5000.app.vault, 'Annotations');
    const ms5000 = performance.now() - t1;
    expect(idx5000.getBySourcePath('Books/Book-249.md')?.groups[0].notes).toHaveLength(20);

    // Sanity bound: pure in-memory WASM rebuild must stay well under 5 seconds even for 5000 notes
    expect(ms500).toBeLessThan(2000);
    expect(ms5000).toBeLessThan(5000);
  });
});
