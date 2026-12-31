// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { App, MarkdownView, TAbstractFile, TFile, TFolder } from 'obsidian';

vi.mock('../../apps/obsidian-plugin/src/ui/note-suggester', () => ({
  promptForTargetNote: vi.fn(),
}));

import { AnnotationIndex } from '../../apps/obsidian-plugin/src/services/annotation-index';
import { AnnotationWriteService } from '../../apps/obsidian-plugin/src/services/annotation-write-service';
import {
  AnnotationDocument,
  parseAnnotationDocWasm,
  serializeAnnotationDocWasm,
} from '../../apps/obsidian-plugin/src/services/wasm-bridge';
import {
  normalizeInlineText,
  refreshEditorAnnotationBadges,
} from '../../apps/obsidian-plugin/src/ui/annotation-badges';
import { HighlightPopoverController } from '../../apps/obsidian-plugin/src/ui/highlight-popover';
import { DEFAULT_SETTINGS } from '../../apps/obsidian-plugin/src/settings/types';

function createSimpleMockApp(initialFiles: Record<string, string>) {
  const files = new Map<string, { file: TFile; content: string }>();
  const folders = new Map<string, TFolder>();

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

  for (const [p, c] of Object.entries(initialFiles)) registerFile(p, c);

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
      files.delete(target.path);
      return Promise.resolve();
    },
  };

  return {
    app: { vault, fileManager } as unknown as App,
    getContent: (p: string) => files.get(p)?.content,
    getFile: (p: string) => files.get(p)?.file,
  };
}

describe('comment-free URI format, document-order insertion, overlay badges, and popover history view', () => {
  it('serializes zero HTML comments and round-trips multi-paragraph URI format cleanly', async () => {
    const doc: AnnotationDocument = {
      version: 1,
      source_path: 'Clippings/Boris.md',
      source_tag: 'k7m2',
      source_title: 'Boris',
      groups: [
        {
          sid: 's-261230-mio7q',
          exact: '距我上次分享自己怎么用 Claude Code，已经发生了很多变化。',
          prefix: '前文',
          suffix: '后文',
          excerpts: [{ eid: 'e-261230-9p4xm', target_path: 'Daily/2026-12-30.md' }],
          orphaned: false,
          archived: false,
          notes: [
            {
              id: 'n-261230-mixav',
              created: '2026-12-30T15:42:06+08:00',
              updated: '2026-12-30T15:42:06+08:00',
              body: '我认同这种方式\n\n- 要点 1\n- 要点 2',
            },
          ],
        },
      ],
    };

    const md = await serializeAnnotationDocWasm(doc);
    expect(md).not.toContain('<!--');
    expect(md).not.toContain('> — [↗ 定位原文]');
    expect(md).not.toContain('## [s-261230-mio7q]');
    expect(md).not.toContain('###### ');
    expect(md).toContain(
      '> [!quote] 距我上次分享自己怎么用 Claude Code，已经发生了很多变化。 [↗](<obsidian://jian?',
    );
    expect(md).toContain('> - 我认同这种方式 · [12-30 15:42](<obsidian://jian?note=n-261230-mixav');

    const parsed = await parseAnnotationDocWasm(md);
    expect(parsed).toEqual(doc);
  });

  it('normalizes inline Markdown formatting inside highlights so bold/code/link highlights match badges', () => {
    expect(normalizeInlineText('**企业级 Harness**')).toBe('企业级 Harness');
    expect(normalizeInlineText('*italic* and `code` and ~~strike~~')).toBe('italic and code and strike');
    expect(normalizeInlineText('[[Note|别名]]与[外链](https://example.com)')).toBe('别名与外链');
    expect(normalizeInlineText('foo_bar_baz')).toBe('foo_bar_baz');
  });

  it('inserts newly created selection groups in source document order without shuffling existing groups', async () => {
    const sourceMd = '第一段重点内容。\n\n第二段重点内容。\n\n第三段重点内容。';
    const mock = createSimpleMockApp({ 'Books/Order.md': sourceMd });
    const index = new AnnotationIndex();
    const writer = new AnnotationWriteService(mock.app, index);
    const sourceFile = mock.getFile('Books/Order.md')!;

    // Annotate paragraph 3 first
    const p3Start = sourceMd.indexOf('第三段重点内容。');
    const r3 = await writer.saveAnnotation({
      sourceFile,
      sourceTitle: 'Order',
      sourceMarkdown: mock.getContent('Books/Order.md')!,
      selectionStartUtf16: p3Start,
      selectionEndUtf16: p3Start + '第三段重点内容。'.length,
      noteBody: '第三段批注',
      annotationDir: 'Annotations',
    });

    // Then annotate paragraph 1 -> should be inserted BEFORE paragraph 3 in *.jian.md!
    const mdAfterP3 = mock.getContent('Books/Order.md')!;
    const p1Start = mdAfterP3.indexOf('第一段重点内容。');
    const r1 = await writer.saveAnnotation({
      sourceFile,
      sourceTitle: 'Order',
      sourceMarkdown: mdAfterP3,
      selectionStartUtf16: p1Start,
      selectionEndUtf16: p1Start + '第一段重点内容。'.length,
      noteBody: '第一段批注',
      annotationDir: 'Annotations',
    });

    const doc = index.getBySourcePath('Books/Order.md')!;
    expect(doc.groups.map((g) => g.sid)).toEqual([r1.sid, r3.sid]);
  });

  it('renders Style A badges in an overlay OUTSIDE .cm-content so CodeMirror text is never mutated', async () => {
    const doc: AnnotationDocument = {
      version: 1,
      source_path: 'Clippings/Boris.md',
      source_tag: 'k7m2',
      source_title: 'Boris',
      groups: [
        {
          sid: 's-261230-mio7q',
          exact: '距我上次分享自己怎么用 Claude Code，已经发生了很多变化。',
          prefix: '',
          suffix: '',
          excerpts: [],
          orphaned: false,
          archived: false,
          notes: [
            {
              id: 'n-261230-mixav',
              created: '2026-12-30T15:42:06+08:00',
              updated: '2026-12-30T15:42:06+08:00',
              body: '我认同这种方式',
            },
          ],
        },
      ],
    };
    const index = new AnnotationIndex();
    await index.upsertFile('Annotations/Boris--k7m2.jian.md', await serializeAnnotationDocWasm(doc));

    // Install Obsidian DOM helpers on jsdom so createDiv / createSpan work in tests
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    const makeChild = function (
      this: HTMLElement,
      tag: string,
      opts?: { cls?: string; text?: string; attr?: Record<string, string> },
    ): HTMLElement {
      const el = this.ownerDocument.createElement(tag);
      if (opts?.cls) el.className = opts.cls;
      if (opts?.text) el.textContent = opts.text;
      if (opts?.attr) {
        for (const [k, v] of Object.entries(opts.attr)) el.setAttribute(k, v);
      }
      this.appendChild(el);
      return el;
    };
    proto.createDiv = function (this: HTMLElement, opts?: { cls?: string; text?: string; attr?: Record<string, string> }) {
      return makeChild.call(this, 'div', opts);
    };
    proto.createSpan = function (this: HTMLElement, opts?: { cls?: string; text?: string; attr?: Record<string, string> }) {
      return makeChild.call(this, 'span', opts);
    };
    (globalThis as unknown as Record<string, unknown>).createSpan = (
      opts?: { cls?: string; text?: string; attr?: Record<string, string> },
    ) => {
      const el = document.createElement('span');
      if (opts?.cls) el.className = opts.cls;
      if (opts?.text) el.textContent = opts.text;
      if (opts?.attr) {
        for (const [k, v] of Object.entries(opts.attr)) el.setAttribute(k, v);
      }
      return el;
    };

    // Build minimal CodeMirror DOM structure
    const container = document.createElement('div');
    const scroller = document.createElement('div');
    scroller.className = 'cm-scroller';
    const content = document.createElement('div');
    content.className = 'cm-content';
    const line = document.createElement('div');
    line.className = 'cm-line';
    const hl = document.createElement('span');
    hl.className = 'cm-highlight';
    hl.textContent = '距我上次分享自己怎么用 Claude Code，已经发生了很多变化。';
    line.appendChild(hl);
    content.appendChild(line);
    scroller.appendChild(content);
    container.appendChild(scroller);

    const mockView = {
      file: { path: 'Clippings/Boris.md' },
      getMode: () => 'source',
      containerEl: container,
    } as unknown as MarkdownView;

    const onClick = vi.fn();
    refreshEditorAnnotationBadges(mockView, index, onClick);

    // CRITICAL: .cm-content text must remain 100% untouched (no stray "1" injected!)
    expect(content.textContent).toBe('距我上次分享自己怎么用 Claude Code，已经发生了很多变化。');
    expect(content.querySelector('.jian-ann-badge')).toBeNull();

    // Badge must exist inside .jian-ann-overlay outside .cm-content
    const overlayBadge = scroller.querySelector<HTMLElement>('.jian-ann-overlay .jian-ann-badge');
    expect(overlayBadge).not.toBeNull();
    expect(overlayBadge!.textContent).toBe('1');
    overlayBadge!.click();
    expect(onClick).toHaveBeenCalledWith('Clippings/Boris.md', 's-261230-mio7q');
  });

  it('routes popover Row 3 click to history viewer when count > 0, and to blank editor when count === 0', async () => {
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    const makeEl = function (
      this: HTMLElement,
      tag: string,
      opts?: { cls?: string; text?: string; attr?: Record<string, string> },
    ): HTMLElement {
      const el = this.ownerDocument.createElement(tag);
      if (opts?.cls) el.className = opts.cls;
      if (opts?.text) el.textContent = opts.text;
      if (opts?.attr) {
        for (const [k, v] of Object.entries(opts.attr)) el.setAttribute(k, v);
      }
      this.appendChild(el);
      return el;
    };
    proto.createDiv = function (this: HTMLElement, opts?: { cls?: string; text?: string; attr?: Record<string, string> }) {
      return makeEl.call(this, 'div', opts);
    };
    proto.createSpan = function (this: HTMLElement, opts?: { cls?: string; text?: string; attr?: Record<string, string> }) {
      return makeEl.call(this, 'span', opts);
    };
    proto.setCssProps = function (this: HTMLElement, props: Record<string, string>) {
      for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v);
    };

    const onAnnotate = vi.fn().mockResolvedValue(undefined);
    const onViewAnnotations = vi.fn().mockResolvedValue(undefined);
    const onRemoveHighlight = vi.fn().mockResolvedValue(undefined);

    const mockApp = {
      vault: { getAbstractFileByPath: () => null },
    } as unknown as App;

    const mockView = {
      file: { path: 'Clippings/Boris.md', basename: 'Boris' },
      getMode: () => 'source',
      containerEl: document.createElement('div'),
    } as unknown as MarkdownView;

    let currentCount = 2;
    const controller = new HighlightPopoverController(
      mockApp,
      () => ({ ...DEFAULT_SETTINGS }),
      () => Promise.resolve(),
      {
        onAnnotate,
        onViewAnnotations,
        onRemoveHighlight,
        getAnnotationCount: () => currentCount,
      },
    );

    // Case 1: count === 2 -> clicking Row 3 opens history viewer (NOT blank editor)
    controller.showForHighlight(
      document,
      mockView,
      { left: 100, right: 200, top: 100, bottom: 120 },
      { explicitUtf16Range: { start: 0, end: 10 } },
    );
    const items1 = Array.from(document.querySelectorAll<HTMLElement>('.jian-popover-item'));
    const row3Btn1 = items1[items1.length - 1];
    expect(row3Btn1.textContent).toContain('2');
    row3Btn1.click();
    await Promise.resolve();
    expect(onViewAnnotations).toHaveBeenCalledTimes(1);
    expect(onAnnotate).not.toHaveBeenCalled();

    // Case 2: count === 0 -> clicking Row 3 opens blank editor
    currentCount = 0;
    controller.showForHighlight(
      document,
      mockView,
      { left: 100, right: 200, top: 100, bottom: 120 },
      { explicitUtf16Range: { start: 0, end: 10 } },
    );
    const items2 = Array.from(document.querySelectorAll<HTMLElement>('.jian-popover-item'));
    const row3Btn2 = items2[items2.length - 1];
    row3Btn2.click();
    await Promise.resolve();
    expect(onAnnotate).toHaveBeenCalledTimes(1);
  });
});
