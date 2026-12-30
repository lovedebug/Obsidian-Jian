import { App, Component, MarkdownRenderer, Menu, Modal, Notice, TFile } from 'obsidian';

import { t } from '../services/i18n';
import { promptForTargetNote } from './note-suggester';

export type ExcerptDestinationOption = 'none' | 'daily' | 'default' | 'custom';

export interface AnnotationEditorSubmitPayload {
  body: string;
  excerptDestination: ExcerptDestinationOption;
  customTargetFile?: TFile | null;
}

export interface AnnotationEditorOptions {
  mode: 'create' | 'edit';
  quotePreview: string;
  initialBody?: string;
  sourceFilePath?: string;
  defaultNoteName?: string | null;
  /** Basenames of notes that already have a linked excerpt for this highlight. */
  linkedExcerptNames?: string[];
  /** Optional handler to save any draft and open the `*.jian.md` file in Obsidian's native Live Preview editor. */
  onOpenInNote?: (draftBody: string) => Promise<void>;
  onSubmit: (payload: AnnotationEditorSubmitPayload) => Promise<void>;
}

/**
 * Unified desktop + mobile Modal editor for Jian annotations (ADR-0006/0007).
 * Route 3: lightweight Markdown toolbar, Enter auto-list continuation, Ctrl/Cmd+B/I,
 * [Edit | Preview] native Obsidian MarkdownRenderer toggle, and direct jump to `*.jian.md`.
 */
export class AnnotationEditorModal extends Modal {
  private textareaEl: HTMLTextAreaElement | null = null;
  private previewEl: HTMLElement | null = null;
  private previewComponent: Component | null = null;
  private previewSeq = 0;
  private editorMode: 'edit' | 'preview' = 'edit';
  private saveBtnEl: HTMLButtonElement | null = null;
  private excerptRowEl: HTMLElement | null = null;
  private selectedDestination: ExcerptDestinationOption = 'none';
  private customTargetFile: TFile | null = null;
  private submitting = false;

  constructor(
    app: App,
    private readonly options: AnnotationEditorOptions,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.modalEl.addClass('jian-annotation-modal');

    this.previewComponent?.unload();
    this.previewComponent = new Component();
    this.previewComponent.load();

    // Header row: Title + optional "Edit in note ↗"
    const headerRow = contentEl.createDiv({ cls: 'jian-ann-modal-header' });
    headerRow.createEl('h3', {
      cls: 'jian-annotation-modal-title',
      text:
        this.options.mode === 'edit'
          ? t('annotation.modal.editTitle')
          : t('annotation.modal.newTitle'),
    });
    if (this.options.onOpenInNote) {
      const openDocBtn = headerRow.createEl('button', {
        cls: 'clickable-icon jian-thread-text-btn',
        text: t('annotation.modal.openDoc'),
        attr: { type: 'button' },
      });
      openDocBtn.addEventListener('click', () => {
        if (this.submitting) return;
        const draft = this.textareaEl?.value.trim() ?? '';
        this.submitting = true;
        void this.options
          .onOpenInNote?.(draft)
          .then(() => {
            this.close();
          })
          .catch((err: unknown) => {
            const reason = err instanceof Error ? err.message : String(err);
            new Notice(t('notice.captureFailed', { reason }));
          })
          .finally(() => {
            this.submitting = false;
          });
      });
    }

    if (this.options.quotePreview.trim()) {
      const quoteEl = contentEl.createEl('blockquote', {
        cls: 'jian-annotation-quote-preview',
      });
      const preview =
        this.options.quotePreview.length > 220
          ? `${this.options.quotePreview.slice(0, 220)}…`
          : this.options.quotePreview;
      quoteEl.setText(preview);
    }

    // Editor box: Toolbar ([B I • 1. </>] + [Edit | Preview]) + Textarea / Rendered Preview
    const editorBox = contentEl.createDiv({ cls: 'jian-ann-editor-box' });
    const toolbar = editorBox.createDiv({ cls: 'jian-ann-editor-toolbar' });

    const fmtGroup = toolbar.createDiv({ cls: 'jian-ann-editor-tb-group' });
    const fmtButtons: { label: string; title: string; cls?: string; action: () => void }[] = [
      {
        label: 'B',
        title: t('annotation.modal.tbBold'),
        cls: 'jian-ann-tb-bold',
        action: () => this.wrapSelection('**', '**', 'text'),
      },
      {
        label: 'I',
        title: t('annotation.modal.tbItalic'),
        cls: 'jian-ann-tb-italic',
        action: () => this.wrapSelection('*', '*', 'text'),
      },
      {
        label: '•',
        title: t('annotation.modal.tbUl'),
        action: () => this.prefixCurrentLine('- '),
      },
      {
        label: '1.',
        title: t('annotation.modal.tbOl'),
        action: () => this.prefixCurrentLine('1. '),
      },
      {
        label: '</>',
        title: t('annotation.modal.tbCode'),
        cls: 'jian-ann-tb-code',
        action: () => this.wrapSelection('`', '`', 'code'),
      },
    ];
    for (const def of fmtButtons) {
      const btn = fmtGroup.createEl('button', {
        cls: `clickable-icon jian-ann-tb-btn ${def.cls ?? ''}`.trim(),
        text: def.label,
        attr: { type: 'button', title: def.title, 'aria-label': def.title },
      });
      btn.addEventListener('click', () => def.action());
    }

    const modeToggle = toolbar.createDiv({ cls: 'jian-tpl-mode-toggle' });
    const editTabBtn = modeToggle.createEl('button', {
      cls: 'clickable-icon jian-tpl-mode-btn is-active',
      text: t('annotation.modal.editTab'),
      attr: { type: 'button' },
    });
    const previewTabBtn = modeToggle.createEl('button', {
      cls: 'clickable-icon jian-tpl-mode-btn',
      text: t('annotation.modal.previewTab'),
      attr: { type: 'button' },
    });

    const textarea = editorBox.createEl('textarea', {
      cls: 'jian-annotation-textarea',
      attr: {
        rows: '6',
        placeholder: t('annotation.modal.placeholder'),
      },
    });
    textarea.value = this.options.initialBody ?? '';
    this.textareaEl = textarea;

    const previewEl = editorBox.createDiv({
      cls: 'jian-ann-editor-preview markdown-rendered is-hidden',
    });
    this.previewEl = previewEl;

    const setMode = (next: 'edit' | 'preview'): void => {
      this.editorMode = next;
      const isEdit = next === 'edit';
      editTabBtn.toggleClass('is-active', isEdit);
      previewTabBtn.toggleClass('is-active', !isEdit);
      textarea.toggleClass('is-hidden', !isEdit);
      previewEl.toggleClass('is-hidden', isEdit);
      if (isEdit) {
        textarea.focus();
      } else {
        void this.renderPreview();
      }
    };

    editTabBtn.addEventListener('click', () => setMode('edit'));
    previewTabBtn.addEventListener('click', () => setMode('preview'));

    textarea.addEventListener('keydown', (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
        ev.preventDefault();
        void this.handleSubmit();
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'b') {
        ev.preventDefault();
        this.wrapSelection('**', '**', 'text');
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'i') {
        ev.preventDefault();
        this.wrapSelection('*', '*', 'text');
        return;
      }
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        if (this.tryContinueList(textarea)) {
          ev.preventDefault();
        }
      }
    });

    if (this.options.mode === 'create') {
      this.excerptRowEl = contentEl.createDiv({ cls: 'jian-annotation-excerpt-row' });
      this.renderSmartExcerptRow();
    }

    const actions = contentEl.createDiv({ cls: 'jian-annotation-modal-actions' });
    const cancelBtn = actions.createEl('button', {
      text: t('annotation.modal.cancel'),
      attr: { type: 'button' },
    });
    cancelBtn.addEventListener('click', () => this.close());

    const saveBtn = actions.createEl('button', {
      cls: 'mod-cta',
      text: t('annotation.modal.save'),
      attr: { type: 'button' },
    });
    saveBtn.addEventListener('click', () => {
      void this.handleSubmit();
    });
    this.saveBtnEl = saveBtn;

    window.setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }, 20);
  }

  onClose(): void {
    this.previewSeq += 1;
    this.previewComponent?.unload();
    this.previewComponent = null;
    this.previewEl = null;
    this.textareaEl = null;
    this.contentEl.empty();
  }

  private async renderPreview(): Promise<void> {
    const previewEl = this.previewEl;
    const component = this.previewComponent;
    if (!previewEl || !component) return;
    const seq = ++this.previewSeq;
    const md = this.textareaEl?.value.trim() ?? '';
    previewEl.empty();
    if (!md) {
      previewEl.createDiv({
        cls: 'jian-ann-empty',
        text: t('annotation.modal.previewEmpty'),
      });
      return;
    }
    await MarkdownRenderer.render(
      this.app,
      md,
      previewEl,
      this.options.sourceFilePath ?? '',
      component,
    );
    if (seq !== this.previewSeq) return;
  }

  private wrapSelection(before: string, after: string, placeholder: string): void {
    const textarea = this.textareaEl;
    if (!textarea) return;
    if (this.editorMode !== 'edit') {
      this.editorMode = 'edit';
      textarea.removeClass('is-hidden');
      this.previewEl?.addClass('is-hidden');
    }
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? start;
    const selected = textarea.value.slice(start, end) || placeholder;
    textarea.value =
      textarea.value.slice(0, start) + before + selected + after + textarea.value.slice(end);
    textarea.focus();
    textarea.setSelectionRange(start + before.length, start + before.length + selected.length);
  }

  private prefixCurrentLine(prefix: string): void {
    const textarea = this.textareaEl;
    if (!textarea) return;
    if (this.editorMode !== 'edit') {
      this.editorMode = 'edit';
      textarea.removeClass('is-hidden');
      this.previewEl?.addClass('is-hidden');
    }
    const pos = textarea.selectionStart ?? textarea.value.length;
    const lineStart = textarea.value.lastIndexOf('\n', pos - 1) + 1;
    textarea.value =
      textarea.value.slice(0, lineStart) + prefix + textarea.value.slice(lineStart);
    textarea.focus();
    textarea.setSelectionRange(pos + prefix.length, pos + prefix.length);
  }

  private tryContinueList(textarea: HTMLTextAreaElement): boolean {
    const pos = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? pos;
    if (pos !== end) return false;
    const lineStart = textarea.value.lastIndexOf('\n', pos - 1) + 1;
    const line = textarea.value.slice(lineStart, pos);

    const ol = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (ol) {
      const isEmptyItem = ol[3].trim().length === 0;
      const insert = isEmptyItem ? '\n' : `\n${ol[1]}${Number(ol[2]) + 1}. `;
      const replaceFrom = isEmptyItem ? lineStart : pos;
      textarea.value =
        textarea.value.slice(0, replaceFrom) + insert + textarea.value.slice(pos);
      const nextPos = replaceFrom + insert.length;
      textarea.setSelectionRange(nextPos, nextPos);
      return true;
    }

    const ul = line.match(/^(\s*)([-*])\s+(.*)$/);
    if (ul) {
      const isEmptyItem = ul[3].trim().length === 0;
      const insert = isEmptyItem ? '\n' : `\n${ul[1]}${ul[2]} `;
      const replaceFrom = isEmptyItem ? lineStart : pos;
      textarea.value =
        textarea.value.slice(0, replaceFrom) + insert + textarea.value.slice(pos);
      const nextPos = replaceFrom + insert.length;
      textarea.setSelectionRange(nextPos, nextPos);
      return true;
    }
    return false;
  }

  private renderSmartExcerptRow(): void {
    const row = this.excerptRowEl;
    if (!row) return;
    row.empty();

    const linkedNames = this.options.linkedExcerptNames ?? [];
    if (linkedNames.length > 0) {
      row.createSpan({
        cls: 'jian-annotation-linked-hint',
        text: t('annotation.modal.linkedTo', { names: linkedNames.join('、') }),
      });
    }

    if (this.selectedDestination !== 'none') {
      const targetLabel =
        this.selectedDestination === 'daily'
          ? t('annotation.modal.excerptDaily')
          : this.selectedDestination === 'default' && this.options.defaultNoteName
            ? this.options.defaultNoteName
            : this.customTargetFile?.basename ?? '';

      const chip = row.createDiv({ cls: 'jian-annotation-excerpt-chip' });
      chip.createSpan({
        text: t('annotation.modal.willExcerptTo', { name: targetLabel }),
      });
      const clearBtn = chip.createEl('button', {
        cls: 'clickable-icon jian-ann-icon-btn',
        text: '×',
        attr: { type: 'button', 'aria-label': t('annotation.modal.cancel') },
      });
      clearBtn.addEventListener('click', () => {
        this.selectedDestination = 'none';
        this.customTargetFile = null;
        this.renderSmartExcerptRow();
      });
      return;
    }

    const pickBtn = row.createEl('button', {
      cls: 'clickable-icon jian-thread-text-btn',
      text:
        linkedNames.length > 0
          ? t('annotation.modal.addAnotherExcerpt')
          : t('annotation.modal.addExcerpt'),
      attr: { type: 'button' },
    });

    pickBtn.addEventListener('click', (ev) => {
      const menu = new Menu();
      menu.addItem((item) => {
        item.setTitle(t('annotation.modal.excerptDaily')).setIcon('calendar').onClick(() => {
          this.selectedDestination = 'daily';
          this.customTargetFile = null;
          this.renderSmartExcerptRow();
        });
      });
      if (this.options.defaultNoteName) {
        menu.addItem((item) => {
          item
            .setTitle(
              t('annotation.modal.excerptDefault', { name: this.options.defaultNoteName! }),
            )
            .setIcon('file-text')
            .onClick(() => {
              this.selectedDestination = 'default';
              this.customTargetFile = null;
              this.renderSmartExcerptRow();
            });
        });
      }
      menu.addItem((item) => {
        item.setTitle(t('annotation.modal.pickOtherNote')).setIcon('search').onClick(() => {
          void promptForTargetNote(this.app, this.options.sourceFilePath ?? null).then((picked) => {
            if (!picked) return;
            this.selectedDestination = 'custom';
            this.customTargetFile = picked;
            this.renderSmartExcerptRow();
          });
        });
      });
      menu.showAtMouseEvent(ev);
    });
  }

  private async handleSubmit(): Promise<void> {
    if (this.submitting || !this.textareaEl) return;
    const body = this.textareaEl.value.trim();
    if (!body) {
      new Notice(t('annotation.modal.placeholder'));
      this.textareaEl.focus();
      return;
    }

    this.submitting = true;
    if (this.saveBtnEl) this.saveBtnEl.disabled = true;

    try {
      await this.options.onSubmit({
        body,
        excerptDestination: this.selectedDestination,
        customTargetFile: this.customTargetFile,
      });
      this.close();
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err);
      new Notice(t('notice.captureFailed', { reason }));
      // Keep modal open and preserve user input on error (AC-01, AC-18)
    } finally {
      this.submitting = false;
      if (this.saveBtnEl) this.saveBtnEl.disabled = false;
    }
  }
}
