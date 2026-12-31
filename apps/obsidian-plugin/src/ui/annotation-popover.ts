import { Component, MarkdownRenderer, Notice, TFile, setIcon } from 'obsidian';

import { t } from '../services/i18n';
import {
  AnnotationNote,
  RelocationResult,
  SelectionGroup,
  relocateAnnotationGroupWasm,
} from '../services/wasm-bridge';
import { AnnotationEditorModal } from './annotation-editor-modal';
import type { AnnotationViewDeps } from './annotation-view';

export interface AnnotationPopoverOpenOptions {
  sourcePath: string;
  sid: string;
  anchorRect?: DOMRect | null;
  onOpenSidebar: (sourcePath: string) => void;
}

export interface AnnotationPopoverCreateOptions {
  sourcePath: string;
  quotePreview: string;
  anchorRect?: DOMRect | null;
  onOpenInNote?: (draftBody: string) => Promise<void>;
  onSubmit: (body: string) => Promise<void>;
}

/**
 * Desktop inline annotation thread popover (Scheme A).
 * Unified entry for BOTH first-time annotation creation and reading/appending existing threads:
 * anchors near the highlight, supports dragging, inline edit/delete, and optional `⤢` modal expand.
 */
export class AnnotationThreadPopover {
  private containerEl: HTMLElement | null = null;
  private renderComponent: Component | null = null;
  private activeOpts: AnnotationPopoverOpenOptions | null = null;
  private editingNoteId: string | null = null;
  private renderSeq = 0;
  private draggedPos: { left: number; top: number } | null = null;
  private outsideClickHandler: ((ev: MouseEvent) => void) | null = null;
  private keydownHandler: ((ev: KeyboardEvent) => void) | null = null;

  constructor(private readonly deps: AnnotationViewDeps) {}

  isOpen(): boolean {
    return this.containerEl !== null;
  }

  /** Opens the lightweight draggable popover for creating a first annotation on a selection. */
  openForCreate(opts: AnnotationPopoverCreateOptions): void {
    this.hide();
    this.draggedPos = null;

    const el = document.createElement('div');
    el.className = 'jian-ann-thread-popover';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', t('annotation.modal.newTitle'));
    document.body.appendChild(el);
    this.containerEl = el;

    const inner = el.createDiv({ cls: 'jian-thread-inner' });
    const header = inner.createDiv({ cls: 'jian-thread-header' });
    this.bindHeaderDrag(header);
    const titleWrap = header.createDiv({ cls: 'jian-thread-title-wrap' });
    titleWrap.createSpan({ cls: 'jian-thread-title', text: t('annotation.modal.newTitle') });

    const headerActions = header.createDiv({ cls: 'jian-thread-header-actions' });
    const expandBtn = headerActions.createEl('button', {
      cls: 'clickable-icon jian-ann-icon-btn',
      attr: {
        type: 'button',
        'aria-label': t('annotation.popover.expandEditor'),
        title: t('annotation.popover.expandEditor'),
      },
    });
    setIcon(expandBtn, 'maximize-2');

    const closeBtn = headerActions.createEl('button', {
      cls: 'clickable-icon jian-ann-icon-btn',
      attr: {
        type: 'button',
        'aria-label': t('annotation.popover.close'),
        title: t('annotation.popover.close'),
      },
    });
    setIcon(closeBtn, 'x');
    closeBtn.addEventListener('click', () => this.hide());

    const bodyWrap = inner.createDiv({ cls: 'jian-thread-create-body' });
    const textarea = bodyWrap.createEl('textarea', {
      cls: 'jian-thread-create-textarea',
      attr: {
        rows: '3',
        placeholder: t('annotation.modal.placeholder'),
      },
    });

    let submitting = false;
    const submitDraft = async (): Promise<void> => {
      if (submitting) return;
      const body = textarea.value.trim();
      if (!body) {
        new Notice(t('annotation.modal.placeholder'));
        textarea.focus();
        return;
      }
      submitting = true;
      saveBtn.disabled = true;
      try {
        await opts.onSubmit(body);
        this.hide();
      } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : String(err);
        new Notice(t('notice.captureFailed', { reason }));
      } finally {
        submitting = false;
        saveBtn.disabled = false;
      }
    };

    textarea.addEventListener('keydown', (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
        ev.preventDefault();
        void submitDraft();
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'b') {
        ev.preventDefault();
        const s = textarea.selectionStart ?? textarea.value.length;
        const e = textarea.selectionEnd ?? s;
        const sel = textarea.value.slice(s, e) || 'text';
        textarea.value = `${textarea.value.slice(0, s)}**${sel}**${textarea.value.slice(e)}`;
        textarea.setSelectionRange(s + 2, s + 2 + sel.length);
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'i') {
        ev.preventDefault();
        const s = textarea.selectionStart ?? textarea.value.length;
        const e = textarea.selectionEnd ?? s;
        const sel = textarea.value.slice(s, e) || 'text';
        textarea.value = `${textarea.value.slice(0, s)}*${sel}*${textarea.value.slice(e)}`;
        textarea.setSelectionRange(s + 1, s + 1 + sel.length);
        return;
      }
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        const pos = textarea.selectionStart ?? 0;
        const end = textarea.selectionEnd ?? pos;
        if (pos === end) {
          const lineStart = textarea.value.lastIndexOf('\n', pos - 1) + 1;
          const line = textarea.value.slice(lineStart, pos);
          const ol = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
          const ul = line.match(/^(\s*)([-*])\s+(.*)$/);
          const m = ol ?? ul;
          if (m) {
            ev.preventDefault();
            const isEmpty = m[3].trim().length === 0;
            const insert = isEmpty
              ? '\n'
              : ol
                ? `\n${ol[1]}${Number(ol[2]) + 1}. `
                : `\n${ul![1]}${ul![2]} `;
            const from = isEmpty ? lineStart : pos;
            textarea.value = textarea.value.slice(0, from) + insert + textarea.value.slice(pos);
            textarea.setSelectionRange(from + insert.length, from + insert.length);
          }
        }
      }
    });

    expandBtn.addEventListener('click', () => {
      const draft = textarea.value;
      this.hide();
      new AnnotationEditorModal(this.deps.app, {
        mode: 'create',
        quotePreview: opts.quotePreview,
        initialBody: draft,
        sourceFilePath: opts.sourcePath,
        onOpenInNote: opts.onOpenInNote,
        onSubmit: async ({ body }) => {
          await opts.onSubmit(body);
        },
      }).open();
    });

    const footer = inner.createDiv({ cls: 'jian-thread-create-footer' });
    const saveBtn = footer.createEl('button', {
      cls: 'mod-cta jian-ann-btn-sm',
      text: t('annotation.modal.save'),
      attr: { type: 'button' },
    });
    saveBtn.addEventListener('click', () => {
      void submitDraft();
    });

    this.position(opts.anchorRect ?? null);
    this.attachGlobalListeners();
    window.setTimeout(() => textarea.focus(), 20);
  }

  async open(opts: AnnotationPopoverOpenOptions): Promise<void> {
    // Toggle closed if clicking the exact same badge while already open
    if (
      this.containerEl &&
      this.activeOpts?.sourcePath === opts.sourcePath &&
      this.activeOpts?.sid === opts.sid
    ) {
      this.hide();
      return;
    }

    this.hide();
    this.activeOpts = opts;
    this.editingNoteId = null;
    this.draggedPos = null;

    const el = document.createElement('div');
    el.className = 'jian-ann-thread-popover';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', t('annotation.popover.title'));
    document.body.appendChild(el);
    this.containerEl = el;

    this.renderComponent = new Component();
    this.renderComponent.load();

    await this.render();
    this.position(opts.anchorRect ?? null);
    this.attachGlobalListeners();
  }

  async refreshIfOpen(): Promise<void> {
    if (!this.containerEl || !this.activeOpts) return;
    await this.render();
    this.position(this.activeOpts.anchorRect ?? null);
  }

  hide(): void {
    this.renderSeq += 1;
    this.detachGlobalListeners();
    if (this.renderComponent) {
      this.renderComponent.unload();
      this.renderComponent = null;
    }
    if (this.containerEl) {
      this.containerEl.remove();
      this.containerEl = null;
    }
    this.activeOpts = null;
    this.editingNoteId = null;
    this.draggedPos = null;
  }

  private attachGlobalListeners(): void {
    this.outsideClickHandler = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (!target || !this.containerEl) return;
      if (this.containerEl.contains(target)) return;
      if (target instanceof HTMLElement) {
        // Keep popover alive while a modal (e.g. expanded multi-line editor) is open
        if (target.closest('.modal-container') || target.closest('.jian-ann-badge')) {
          return;
        }
      }
      this.hide();
    };

    this.keydownHandler = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (this.editingNoteId) {
          this.editingNoteId = null;
          void this.render();
          ev.stopPropagation();
          return;
        }
        this.hide();
      }
    };

    window.setTimeout(() => {
      if (this.outsideClickHandler) {
        document.addEventListener('mousedown', this.outsideClickHandler, true);
      }
      if (this.keydownHandler) {
        document.addEventListener('keydown', this.keydownHandler, true);
      }
    }, 0);
  }

  private detachGlobalListeners(): void {
    if (this.outsideClickHandler) {
      document.removeEventListener('mousedown', this.outsideClickHandler, true);
      this.outsideClickHandler = null;
    }
    if (this.keydownHandler) {
      document.removeEventListener('keydown', this.keydownHandler, true);
      this.keydownHandler = null;
    }
  }

  private position(anchorRect: DOMRect | null): void {
    const el = this.containerEl;
    if (!el) return;

    const margin = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popWidth = Math.min(el.offsetWidth || 344, vw - margin * 2);
    const popHeight = Math.min(el.offsetHeight || 280, vh - margin * 2);

    if (this.draggedPos) {
      const clampedLeft = Math.max(margin, Math.min(this.draggedPos.left, vw - popWidth - margin));
      const clampedTop = Math.max(margin, Math.min(this.draggedPos.top, vh - popHeight - margin));
      this.draggedPos = { left: clampedLeft, top: clampedTop };
      el.style.setProperty('--jian-thread-x', `${Math.round(clampedLeft)}px`);
      el.style.setProperty('--jian-thread-y', `${Math.round(clampedTop)}px`);
      return;
    }

    let left: number;
    let top: number;

    if (anchorRect && (anchorRect.width > 0 || anchorRect.height > 0)) {
      left = anchorRect.left;
      if (left + popWidth > vw - margin) {
        left = vw - popWidth - margin;
      }
      if (left < margin) {
        left = margin;
      }

      const spaceBelow = vh - anchorRect.bottom - margin;
      const spaceAbove = anchorRect.top - margin;
      if (spaceBelow >= popHeight || spaceBelow >= spaceAbove) {
        top = Math.min(anchorRect.bottom + 8, vh - popHeight - margin);
      } else {
        top = Math.max(margin, anchorRect.top - popHeight - 8);
      }
    } else {
      left = Math.max(margin, Math.round((vw - popWidth) / 2));
      top = Math.max(margin, Math.round(vh * 0.18));
    }

    el.style.setProperty('--jian-thread-x', `${Math.round(left)}px`);
    el.style.setProperty('--jian-thread-y', `${Math.round(top)}px`);
  }

  private bindHeaderDrag(header: HTMLElement): void {
    header.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest('button, input, textarea')) return;
      const el = this.containerEl;
      if (!el) return;

      ev.preventDefault();
      const rect = el.getBoundingClientRect();
      const offsetX = ev.clientX - rect.left;
      const offsetY = ev.clientY - rect.top;
      el.classList.add('is-dragging');

      const onMove = (moveEv: PointerEvent) => {
        const margin = 8;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const width = el.offsetWidth || 344;
        const height = el.offsetHeight || 280;
        const nextLeft = Math.max(margin, Math.min(moveEv.clientX - offsetX, vw - width - margin));
        const nextTop = Math.max(margin, Math.min(moveEv.clientY - offsetY, vh - height - margin));
        this.draggedPos = { left: nextLeft, top: nextTop };
        el.style.setProperty('--jian-thread-x', `${Math.round(nextLeft)}px`);
        el.style.setProperty('--jian-thread-y', `${Math.round(nextTop)}px`);
      };

      const onUp = () => {
        el.classList.remove('is-dragging');
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
      };

      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onUp, true);
    });
  }

  private async render(): Promise<void> {
    const seq = ++this.renderSeq;
    const el = this.containerEl;
    const opts = this.activeOpts;
    const component = this.renderComponent;
    if (!el || !opts || !component) return;

    const files = this.deps.index.getFilesForSource(opts.sourcePath);
    const doc = this.deps.index.getBySourcePath(opts.sourcePath);
    const group = doc?.groups.find((g) => g.sid === opts.sid) ?? null;

    if (!group) {
      this.hide();
      return;
    }

    const sourceAbstract = this.deps.app.vault.getAbstractFileByPath(opts.sourcePath);
    const sourceFile = sourceAbstract instanceof TFile ? sourceAbstract : null;
    const primaryAnnPath = files[0]?.filePath;
    const primaryAnnAbstract = primaryAnnPath
      ? this.deps.app.vault.getAbstractFileByPath(primaryAnnPath)
      : null;
    const primaryAnnFile = primaryAnnAbstract instanceof TFile ? primaryAnnAbstract : null;

    let relocation: RelocationResult | null = null;
    if (sourceFile) {
      const sourceMarkdown = await this.deps.app.vault.cachedRead(sourceFile);
      if (seq !== this.renderSeq) return;
      relocation = await relocateAnnotationGroupWasm(sourceMarkdown, group);
      if (seq !== this.renderSeq) return;
    }

    const staging = document.createElement('div');
    staging.className = 'jian-thread-inner';

    // 1. Header (draggable handle: count + ghost "Full sidebar" + Close; no redundant quote repetition)
    const header = staging.createDiv({ cls: 'jian-thread-header' });
    this.bindHeaderDrag(header);
    const titleWrap = header.createDiv({ cls: 'jian-thread-title-wrap' });
    titleWrap.createSpan({ cls: 'jian-thread-title', text: t('annotation.popover.title') });
    titleWrap.createSpan({ cls: 'jian-thread-count', text: String(group.notes.length) });

    const headerActions = header.createDiv({ cls: 'jian-thread-header-actions' });
    const sidebarBtn = headerActions.createEl('button', {
      cls: 'clickable-icon jian-thread-text-btn',
      text: `↗ ${t('annotation.popover.openSidebar')}`,
      attr: { type: 'button', title: t('annotation.popover.openSidebar') },
    });
    sidebarBtn.addEventListener('click', () => {
      const targetPath = opts.sourcePath;
      this.hide();
      opts.onOpenSidebar(targetPath);
    });

    const closeBtn = headerActions.createEl('button', {
      cls: 'clickable-icon jian-ann-icon-btn',
      attr: {
        type: 'button',
        'aria-label': t('annotation.popover.close'),
        title: t('annotation.popover.close'),
      },
    });
    setIcon(closeBtn, 'x');
    closeBtn.addEventListener('click', () => this.hide());

    // 2. Optional status banners (orphan / rewrite diff)
    if (group.orphaned || relocation?.status === 'unmatched') {
      const banner = staging.createDiv({ cls: 'jian-ann-banner jian-ann-banner-muted jian-thread-banner' });
      banner.createSpan({
        cls: 'jian-ann-orphan-pill',
        text: t('annotation.panel.orphanedBadge'),
      });
    }

    if (relocation?.status === 'rewritten_in_highlight' && primaryAnnFile) {
      const diffBanner = staging.createDiv({ cls: 'jian-ann-banner jian-ann-banner-info jian-thread-banner' });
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
          await this.deps.writer.updateSnapshot(
            primaryAnnFile,
            group.sid,
            relocation.current_text,
            group.prefix,
            group.suffix,
          );
          new Notice(t('notice.snapshotUpdated'));
          this.deps.onRefreshViews();
        })();
      });
      const ignoreBtn = diffActions.createEl('button', {
        cls: 'clickable-icon jian-thread-text-btn',
        text: t('annotation.panel.ignore'),
        attr: { type: 'button' },
      });
      ignoreBtn.addEventListener('click', () => diffBanner.remove());
    }

    // 3. Scrollable notes list
    const listEl = staging.createDiv({ cls: 'jian-thread-list' });
    for (const note of group.notes) {
      await this.renderNoteRow(listEl, component, group, note, primaryAnnFile);
      if (seq !== this.renderSeq) return;
    }

    // 4. Footer: quick single-line add + expand to multi-line modal
    if (sourceFile && primaryAnnFile) {
      this.renderQuickAddFooter(staging, sourceFile, group, relocation);
    }

    if (seq !== this.renderSeq || !this.containerEl) return;
    el.replaceChildren(staging);
  }

  private async renderNoteRow(
    listEl: HTMLElement,
    component: Component,
    group: SelectionGroup,
    note: AnnotationNote,
    primaryAnnFile: TFile | null,
  ): Promise<void> {
    const row = listEl.createDiv({ cls: 'jian-thread-note' });

    if (this.editingNoteId === note.id && primaryAnnFile) {
      const textarea = row.createEl('textarea', {
        cls: 'jian-thread-edit-input',
        attr: { rows: '3' },
      });
      textarea.value = note.body;

      const actions = row.createDiv({ cls: 'jian-thread-edit-actions' });
      const cancelBtn = actions.createEl('button', {
        cls: 'clickable-icon jian-thread-text-btn',
        text: t('annotation.modal.cancel'),
        attr: { type: 'button' },
      });
      cancelBtn.addEventListener('click', () => {
        this.editingNoteId = null;
        void this.render();
      });

      const saveEdit = async (): Promise<void> => {
        const nextBody = textarea.value.trim();
        if (!nextBody) return;
        await this.deps.writer.updateNote(primaryAnnFile, group.sid, note.id, nextBody);
        new Notice(t('notice.annotationUpdated'));
        this.editingNoteId = null;
        this.deps.onRefreshViews();
      };

      const saveBtn = actions.createEl('button', {
        cls: 'mod-cta jian-ann-btn-sm',
        text: t('annotation.modal.save'),
        attr: { type: 'button' },
      });
      saveBtn.addEventListener('click', () => void saveEdit());
      textarea.addEventListener('keydown', (ev) => {
        if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
          ev.preventDefault();
          void saveEdit();
        }
      });

      window.setTimeout(() => textarea.focus(), 0);
      return;
    }

    const bodyEl = row.createDiv({ cls: 'jian-ann-note-body jian-thread-note-body' });
    await MarkdownRenderer.render(
      this.deps.app,
      note.body,
      bodyEl,
      primaryAnnFile?.path ?? '',
      component,
    );

    const meta = row.createDiv({ cls: 'jian-thread-note-meta' });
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
        this.editingNoteId = note.id;
        void this.render();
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
          const res = await this.deps.writer.deleteNote(primaryAnnFile, group.sid, note.id);
          new Notice(t('notice.annotationDeleted'));
          if (res.removedGroup || res.trashedFile) {
            this.hide();
          }
          this.deps.onRefreshViews();
        })();
      });
    }
  }

  private renderQuickAddFooter(
    el: HTMLElement,
    sourceFile: TFile,
    group: SelectionGroup,
    relocation: RelocationResult | null,
  ): void {
    const footer = el.createDiv({ cls: 'jian-thread-footer' });
    const input = footer.createEl('input', {
      cls: 'jian-thread-quick-input',
      attr: {
        type: 'text',
        placeholder: t('annotation.popover.quickPlaceholder'),
      },
    });

    const submitQuick = async (bodyText: string): Promise<void> => {
      const trimmed = bodyText.trim();
      if (!trimmed) return;
      const md = await this.deps.app.vault.cachedRead(sourceFile);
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
      if (rangeEnd <= rangeStart) return;

      await this.deps.writer.saveAnnotation({
        sourceFile,
        sourceTitle: sourceFile.basename,
        sourceMarkdown: md,
        selectionStartUtf16: rangeStart,
        selectionEndUtf16: rangeEnd,
        noteBody: trimmed,
        annotationDir: this.deps.getAnnotationDir(),
      });
      new Notice(t('notice.annotationSaved'));
      this.deps.onRefreshViews();
    };

    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        const val = input.value;
        input.value = '';
        void submitQuick(val);
      }
    });

    const expandBtn = footer.createEl('button', {
      cls: 'clickable-icon jian-ann-icon-btn',
      attr: {
        type: 'button',
        'aria-label': t('annotation.popover.expandEditor'),
        title: t('annotation.popover.expandEditor'),
      },
    });
    setIcon(expandBtn, 'maximize-2');
    expandBtn.addEventListener('click', () => {
      const draft = input.value;
      const annFilePath = this.deps.index.getFilesForSource(sourceFile.path)[0]?.filePath ?? null;
      new AnnotationEditorModal(this.deps.app, {
        mode: 'create',
        quotePreview: group.exact,
        initialBody: draft,
        sourceFilePath: sourceFile.path,
        onOpenInNote: annFilePath
          ? async (draftBody) => {
              if (draftBody) {
                input.value = '';
                await submitQuick(draftBody);
              }
              await this.deps.app.workspace.openLinkText(annFilePath, '', false);
            }
          : undefined,
        onSubmit: async ({ body }) => {
          input.value = '';
          await submitQuick(body);
        },
      }).open();
    });

    const addBtn = footer.createEl('button', {
      cls: 'mod-cta jian-ann-btn-sm',
      text: t('annotation.popover.addBtn'),
      attr: { type: 'button' },
    });
    addBtn.addEventListener('click', () => {
      const val = input.value;
      input.value = '';
      void submitQuick(val);
    });
  }
}
