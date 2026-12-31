import { App, Component, MarkdownRenderer, Modal, Notice } from 'obsidian';

import { t } from '../services/i18n';

export interface AnnotationEditorSubmitPayload {
  body: string;
}

export interface AnnotationEditorOptions {
  mode: 'create' | 'edit';
  quotePreview: string;
  initialBody?: string;
  sourceFilePath?: string;
  /** Optional handler to save any draft and open the `*.jian.md` file in Obsidian's native Live Preview editor. */
  onOpenInNote?: (draftBody: string) => Promise<void>;
  onSubmit: (payload: AnnotationEditorSubmitPayload) => Promise<void>;
}

/**
 * Expanded Markdown editor modal for Jian annotations (ADR-0003/0011, opened via `⤢` from the inline popover or sidebar).
 * Supports Ctrl/Cmd+B/I, Enter auto-list continuation, [Edit | Preview], and direct jump to `*.jian.md`.
 */
export class AnnotationEditorModal extends Modal {
  private textareaEl: HTMLTextAreaElement | null = null;
  private previewEl: HTMLElement | null = null;
  private previewComponent: Component | null = null;
  private previewSeq = 0;
  private editorMode: 'edit' | 'preview' = 'edit';
  private saveBtnEl: HTMLButtonElement | null = null;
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

    // Editor box: compact header ([Edit | Preview]) + Textarea / Rendered Preview
    const editorBox = contentEl.createDiv({ cls: 'jian-ann-editor-box' });
    const toolbar = editorBox.createDiv({ cls: 'jian-ann-editor-toolbar' });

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
      await this.options.onSubmit({ body });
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
