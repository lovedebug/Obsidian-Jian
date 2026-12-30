import {
  App,
  Component,
  ItemView,
  MarkdownRenderer,
  Modal,
  Notice,
  TFile,
  WorkspaceLeaf,
  setIcon,
} from 'obsidian';

import { AnnotationIndex } from '../services/annotation-index';
import { mergeDuplicateAnnotationFilesForSource } from '../services/annotation-migration-service';
import { AnnotationWriteService } from '../services/annotation-write-service';
import { t } from '../services/i18n';
import {
  AnnotationDocument,
  AnnotationNote,
  RelocationResult,
  SelectionGroup,
  relocateAnnotationGroupsBatchWasm,
} from '../services/wasm-bridge';
import { AnnotationEditorModal } from './annotation-editor-modal';
import { JIAN_ICON_ID } from './icons';

export const JIAN_ANNOTATIONS_VIEW_TYPE = 'jian-annotations-view';

export interface AnnotationViewDeps {
  app: App;
  index: AnnotationIndex;
  writer: AnnotationWriteService;
  getAnnotationDir: () => string;
  onRefreshViews: () => void;
}

interface RenderOptions {
  container: HTMLElement;
  component: Component;
  deps: AnnotationViewDeps;
  sourcePath: string;
  focusSid?: string;
  orphanedOnly?: boolean;
  onDidMutate: () => void;
}

/**
 * Shared renderer used by both Desktop Side Panel (`JianAnnotationSideView`) and
 * Mobile Bottom Sheet / Modal (`AnnotationSheetModal`). Zero `innerHTML`; uses `MarkdownRenderer`.
 */
async function renderAnnotationCards(opts: RenderOptions): Promise<void> {
  const { container, component, deps, sourcePath, focusSid, orphanedOnly, onDidMutate } = opts;
  container.empty();

  const files = deps.index.getFilesForSource(sourcePath);
  const doc = deps.index.getBySourcePath(sourcePath);

  // Dual-file conflict merge banner (ADR-0006, AC-24)
  if (files.length > 1) {
    const banner = container.createDiv({ cls: 'jian-ann-banner jian-ann-banner-warn' });
    banner.createSpan({
      text: t('annotation.panel.dualFileNotice', { count: String(files.length) }),
    });
    const mergeBtn = banner.createEl('button', {
      cls: 'mod-cta jian-ann-btn-sm',
      text: t('annotation.panel.mergeFiles'),
      attr: { type: 'button' },
    });
    mergeBtn.addEventListener('click', () => {
      void (async () => {
        await mergeDuplicateAnnotationFilesForSource(deps.app, deps.index, sourcePath);
        new Notice(t('notice.filesMerged'));
        onDidMutate();
        deps.onRefreshViews();
      })();
    });
  }

  if (!doc || doc.groups.length === 0) {
    container.createDiv({
      cls: 'jian-ann-empty',
      text: orphanedOnly ? t('annotation.panel.orphanedEmpty') : t('annotation.panel.empty'),
    });
    return;
  }

  const sourceAbstract = deps.app.vault.getAbstractFileByPath(sourcePath);
  const sourceFile = sourceAbstract instanceof TFile ? sourceAbstract : null;
  const sourceMarkdown = sourceFile ? await deps.app.vault.cachedRead(sourceFile) : null;

  let groups = doc.groups;
  if (focusSid) {
    groups = groups.filter((g) => g.sid === focusSid);
  }
  if (orphanedOnly) {
    groups = groups.filter((g) => g.orphaned && !g.archived);
  }

  if (groups.length === 0) {
    container.createDiv({
      cls: 'jian-ann-empty',
      text: orphanedOnly ? t('annotation.panel.orphanedEmpty') : t('annotation.panel.empty'),
    });
    return;
  }

  const primaryAnnPath = files[0]?.filePath;
  const primaryAnnAbstract = primaryAnnPath
    ? deps.app.vault.getAbstractFileByPath(primaryAnnPath)
    : null;
  const primaryAnnFile = primaryAnnAbstract instanceof TFile ? primaryAnnAbstract : null;

  const relocations: RelocationResult[] =
    sourceMarkdown !== null
      ? await relocateAnnotationGroupsBatchWasm(sourceMarkdown, groups)
      : [];

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    const relocation = sourceMarkdown !== null ? (relocations[i] ?? null) : null;
    await renderGroupCard({
      container,
      component,
      deps,
      doc,
      group,
      relocation,
      primaryAnnFile,
      sourceFile,
      onDidMutate,
    });
  }
}

async function renderGroupCard(params: {
  container: HTMLElement;
  component: Component;
  deps: AnnotationViewDeps;
  doc: AnnotationDocument;
  group: SelectionGroup;
  relocation: RelocationResult | null;
  primaryAnnFile: TFile | null;
  sourceFile: TFile | null;
  onDidMutate: () => void;
}): Promise<void> {
  const { container, component, deps, group, relocation, primaryAnnFile, sourceFile, onDidMutate } =
    params;

  const card = container.createDiv({ cls: 'jian-ann-group-card' });

  // Quote header
  const quoteEl = card.createEl('blockquote', { cls: 'jian-ann-group-quote' });
  quoteEl.setText(group.exact);

  // Orphaned badge + Archive/Delete actions (ADR-0007)
  if (group.orphaned || relocation?.status === 'unmatched') {
    const statusRow = card.createDiv({ cls: 'jian-ann-banner jian-ann-banner-muted' });
    statusRow.createSpan({
      cls: 'jian-ann-orphan-pill',
      text: t('annotation.panel.orphanedBadge'),
    });
  }

  // Rewrite diff banner (ADR-0003: per-item one-click snapshot update)
  if (relocation?.status === 'rewritten_in_highlight' && primaryAnnFile) {
    const diffBanner = card.createDiv({ cls: 'jian-ann-banner jian-ann-banner-info' });
    const diffText = diffBanner.createDiv({ cls: 'jian-ann-diff-text' });
    diffText.createSpan({ text: `${t('annotation.panel.rewriteNotice')} ` });
    diffText.createSpan({ cls: 'jian-ann-diff-new', text: relocation.current_text });

    const diffActions = diffBanner.createDiv({ cls: 'jian-ann-diff-actions' });
    const updateBtn = diffActions.createEl('button', {
      cls: 'mod-cta jian-ann-btn-sm',
      text: t('annotation.panel.updateSnapshot'),
      attr: { type: 'button' },
    });
    updateBtn.addEventListener('click', () => {
      void (async () => {
        await deps.writer.updateSnapshot(
          primaryAnnFile,
          group.sid,
          relocation.current_text,
          group.prefix,
          group.suffix,
        );
        new Notice(t('notice.snapshotUpdated'));
        onDidMutate();
        deps.onRefreshViews();
      })();
    });

    const ignoreBtn = diffActions.createEl('button', {
      cls: 'clickable-icon jian-thread-text-btn',
      text: t('annotation.panel.ignore'),
      attr: { type: 'button' },
    });
    ignoreBtn.addEventListener('click', () => {
      diffBanner.remove();
    });
  }

  // Notes list
  for (const note of group.notes) {
    await renderNoteItem({
      card,
      component,
      deps,
      group,
      note,
      primaryAnnFile,
      onDidMutate,
    });
  }

  // Add another note to this group
  if (sourceFile && primaryAnnFile) {
    const footer = card.createDiv({ cls: 'jian-ann-group-footer' });
    const addBtn = footer.createEl('button', {
      cls: 'clickable-icon jian-thread-text-btn',
      text: `+ ${t('annotation.panel.add')}`,
      attr: { type: 'button' },
    });
    addBtn.addEventListener('click', () => {
      new AnnotationEditorModal(deps.app, {
        mode: 'create',
        quotePreview: group.exact,
        sourceFilePath: sourceFile.path,
        onOpenInNote: async (draftBody) => {
          if (draftBody) {
            const md = await deps.app.vault.cachedRead(sourceFile);
            const rangeStart =
              relocation &&
              (relocation.status === 'exact_match' ||
                relocation.status === 'rewritten_in_highlight')
                ? relocation.range.start_utf16
                : 0;
            const rangeEnd =
              relocation &&
              (relocation.status === 'exact_match' ||
                relocation.status === 'rewritten_in_highlight')
                ? relocation.range.end_utf16
                : 0;
            if (rangeEnd > rangeStart) {
              await deps.writer.saveAnnotation({
                sourceFile,
                sourceTitle: sourceFile.basename,
                sourceMarkdown: md,
                selectionStartUtf16: rangeStart,
                selectionEndUtf16: rangeEnd,
                noteBody: draftBody,
                annotationDir: deps.getAnnotationDir(),
              });
              onDidMutate();
              deps.onRefreshViews();
            }
          }
          await deps.app.workspace.openLinkText(primaryAnnFile.path, '', false);
        },
        onSubmit: async ({ body }) => {
          const md = await deps.app.vault.cachedRead(sourceFile);
          const rangeStart =
            relocation &&
            (relocation.status === 'exact_match' || relocation.status === 'rewritten_in_highlight')
              ? relocation.range.start_utf16
              : 0;
          const rangeEnd =
            relocation &&
            (relocation.status === 'exact_match' || relocation.status === 'rewritten_in_highlight')
              ? relocation.range.end_utf16
              : 0;
          if (rangeEnd > rangeStart) {
            await deps.writer.saveAnnotation({
              sourceFile,
              sourceTitle: sourceFile.basename,
              sourceMarkdown: md,
              selectionStartUtf16: rangeStart,
              selectionEndUtf16: rangeEnd,
              noteBody: body,
              annotationDir: deps.getAnnotationDir(),
            });
            new Notice(t('notice.annotationSaved'));
            onDidMutate();
            deps.onRefreshViews();
          }
        },
      }).open();
    });
  }
}

async function renderNoteItem(params: {
  card: HTMLElement;
  component: Component;
  deps: AnnotationViewDeps;
  group: SelectionGroup;
  note: AnnotationNote;
  primaryAnnFile: TFile | null;
  onDidMutate: () => void;
}): Promise<void> {
  const { card, component, deps, group, note, primaryAnnFile, onDidMutate } = params;
  const item = card.createDiv({ cls: 'jian-ann-note-item' });

  const bodyEl = item.createDiv({ cls: 'jian-ann-note-body' });
  await MarkdownRenderer.render(deps.app, note.body, bodyEl, primaryAnnFile?.path ?? '', component);

  const meta = item.createDiv({ cls: 'jian-ann-note-meta' });
  const displayTime =
    note.created.length >= 16
      ? `${note.created.slice(0, 10)} ${note.created.slice(11, 16)}`
      : note.created;
  meta.createSpan({ cls: 'jian-ann-note-time', text: displayTime });

  if (primaryAnnFile) {
    const actions = meta.createDiv({ cls: 'jian-ann-note-actions jian-ann-hover-actions' });
    const editBtn = actions.createEl('button', {
      cls: 'clickable-icon jian-ann-icon-btn',
      attr: {
        type: 'button',
        'aria-label': t('annotation.panel.edit'),
        title: t('annotation.panel.edit'),
      },
    });
    setIcon(editBtn, 'pencil');
    editBtn.addEventListener('click', () => {
      new AnnotationEditorModal(deps.app, {
        mode: 'edit',
        quotePreview: group.exact,
        initialBody: note.body,
        sourceFilePath: primaryAnnFile.path,
        onOpenInNote: async (draftBody) => {
          if (draftBody && draftBody !== note.body.trim()) {
            await deps.writer.updateNote(primaryAnnFile, group.sid, note.id, draftBody);
            onDidMutate();
            deps.onRefreshViews();
          }
          await deps.app.workspace.openLinkText(primaryAnnFile.path, '', false);
        },
        onSubmit: async ({ body }) => {
          await deps.writer.updateNote(primaryAnnFile, group.sid, note.id, body);
          new Notice(t('notice.annotationUpdated'));
          onDidMutate();
          deps.onRefreshViews();
        },
      }).open();
    });

    const delBtn = actions.createEl('button', {
      cls: 'clickable-icon jian-ann-icon-btn jian-ann-icon-btn-danger',
      attr: {
        type: 'button',
        'aria-label': t('annotation.panel.delete'),
        title: t('annotation.panel.delete'),
      },
    });
    setIcon(delBtn, 'trash-2');
    delBtn.addEventListener('click', () => {
      void (async () => {
        await deps.writer.deleteNote(primaryAnnFile, group.sid, note.id);
        new Notice(t('notice.annotationDeleted'));
        onDidMutate();
        deps.onRefreshViews();
      })();
    });
  }
}

/** Desktop right-sidebar ItemView displaying annotations for the active note. */
export class JianAnnotationSideView extends ItemView {
  private currentSourcePath: string | null = null;
  private focusSid: string | undefined;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly deps: AnnotationViewDeps,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return JIAN_ANNOTATIONS_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('annotation.panel.title');
  }

  getIcon(): string {
    return JIAN_ICON_ID;
  }

  async onOpen(): Promise<void> {
    const active = this.app.workspace.getActiveFile();
    this.currentSourcePath = active?.path ?? null;
    await this.render();
  }

  async setSource(sourcePath: string | null, focusSid?: string): Promise<void> {
    this.currentSourcePath = sourcePath;
    this.focusSid = focusSid;
    await this.render();
  }

  async render(): Promise<void> {
    const root = this.containerEl.children[1] as HTMLElement | undefined;
    if (!root) return;
    root.empty();
    root.addClass('jian-ann-side-view');

    const header = root.createDiv({ cls: 'jian-ann-side-header' });
    header.createSpan({ cls: 'jian-ann-side-title', text: t('annotation.panel.title') });

    const listEl = root.createDiv({ cls: 'jian-ann-side-list' });
    if (!this.currentSourcePath) {
      listEl.createDiv({ cls: 'jian-ann-empty', text: t('annotation.panel.empty') });
      return;
    }

    await renderAnnotationCards({
      container: listEl,
      component: this,
      deps: this.deps,
      sourcePath: this.currentSourcePath,
      focusSid: this.focusSid,
      onDidMutate: () => {
        void this.render();
      },
    });
  }
}

/** Mobile-friendly bottom sheet / modal viewer for focused selection annotations. */
export class AnnotationSheetModal extends Modal {
  private readonly renderComponent = new Component();

  constructor(
    private readonly deps: AnnotationViewDeps,
    private readonly sourcePath: string,
    private readonly focusSid?: string,
  ) {
    super(deps.app);
  }

  onOpen(): void {
    this.renderComponent.load();
    this.modalEl.addClass('jian-ann-sheet-modal');
    void this.render();
  }

  onClose(): void {
    this.renderComponent.unload();
    this.contentEl.empty();
  }

  private async render(): Promise<void> {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h3', {
      cls: 'jian-annotation-modal-title',
      text: t('annotation.panel.title'),
    });
    const listEl = contentEl.createDiv({ cls: 'jian-ann-sheet-list' });
    await renderAnnotationCards({
      container: listEl,
      component: this.renderComponent,
      deps: this.deps,
      sourcePath: this.sourcePath,
      focusSid: this.focusSid,
      onDidMutate: () => {
        void this.render();
      },
    });
  }
}
