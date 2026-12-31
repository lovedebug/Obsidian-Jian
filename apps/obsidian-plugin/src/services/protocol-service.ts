import { App, MarkdownView, Notice, ObsidianProtocolData, TFile, WorkspaceLeaf, normalizePath } from 'obsidian';

import type { AnnotationIndex } from './annotation-index';
import { highlightTextQuoteInDom, parseTextQuote } from './excerpt-anchor';
import { t } from './i18n';
import { locateQuoteInMarkdownWasm, relocateAnnotationGroupWasm } from './wasm-bridge';

function findOrCreateLeafForFile(app: App, file: TFile): WorkspaceLeaf {
  const existing = app.workspace.getLeavesOfType('markdown').find((leaf) => {
    const view = leaf.view;
    return view instanceof MarkdownView && view.file?.path === file.path;
  });
  if (existing) {
    app.workspace.setActiveLeaf(existing, { focus: true });
    return existing;
  }
  return app.workspace.getLeaf(false);
}

function waitTick(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * Handles `obsidian://jian?vault=...&sid=...&eid=...&note=...&file=...&section=...&quote=...` URIs
 * registered via `Plugin.registerObsidianProtocolHandler('jian', ...)`.
 */
export async function handleJianProtocolUri(
  app: App,
  params: ObsidianProtocolData,
  annotationIndex?: AnnotationIndex,
  onOpenAnnotations?: (sourcePath: string, sid?: string) => void | Promise<void>,
): Promise<void> {
  const noteId = params.note?.trim();
  let rawFile = params.file?.trim();
  let sid = params.sid?.trim();

  if (noteId && annotationIndex && (!rawFile || !sid)) {
    const entry = annotationIndex.getByNoteId(noteId);
    if (entry) {
      rawFile = rawFile || entry.sourcePath;
      sid = sid || entry.sid;
    }
  }

  if (!rawFile) return;

  const normalized = normalizePath(rawFile);
  let target = app.vault.getAbstractFileByPath(normalized);
  if (!(target instanceof TFile) && !normalized.endsWith('.md')) {
    target = app.vault.getAbstractFileByPath(`${normalized}.md`);
  }
  if (!(target instanceof TFile)) {
    new Notice(t('notice.sourceNotFound', { path: normalized }));
    return;
  }

  const leaf = findOrCreateLeafForFile(app, target);
  await leaf.openFile(target, { active: true });

  const view = leaf.view;
  if (!(view instanceof MarkdownView)) return;

  const selector = parseTextQuote(params.quote);
  const section = params.section?.trim();
  const shouldOpenPanel = Boolean(noteId && onOpenAnnotations);

  // Give Obsidian's renderer / CodeMirror a brief frame to mount content.
  await waitTick(120);

  // 1. Prioritize `sid` lookup via AnnotationIndex + strict relocation (AC-04, AC-26)
  if (sid && annotationIndex) {
    const group = annotationIndex.getGroupBySid(target.path, sid);
    if (group) {
      const sourceText =
        view.getMode() === 'source'
          ? view.editor.getValue()
          : await app.vault.cachedRead(target);
      const relocated = await relocateAnnotationGroupWasm(sourceText, group);
      if (relocated.status === 'exact_match' || relocated.status === 'rewritten_in_highlight') {
        if (view.getMode() === 'source') {
          const from = view.editor.offsetToPos(relocated.range.start_utf16);
          const to = view.editor.offsetToPos(relocated.range.end_utf16);
          view.editor.setSelection(from, to);
          view.editor.scrollIntoView({ from, to }, true);
          view.editor.focus();
          if (shouldOpenPanel) {
            await onOpenAnnotations?.(target.path, sid);
          }
          return;
        }
        const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
        const effectiveSelector = {
          type: 'TextQuoteSelector' as const,
          exact:
            relocated.status === 'rewritten_in_highlight'
              ? relocated.current_text
              : group.exact,
          prefix: group.prefix || undefined,
          suffix: group.suffix || undefined,
        };
        if (previewRoot && highlightTextQuoteInDom(previewRoot, previewRoot, effectiveSelector)) {
          if (shouldOpenPanel) {
            await onOpenAnnotations?.(target.path, sid);
          }
          return;
        }
      } else {
        // Refused mis-attachment on deleted/ambiguous passage (AC-04)
        new Notice(t('notice.excerptNotLocated'));
        if (shouldOpenPanel) {
          await onOpenAnnotations?.(target.path, sid);
        }
        return;
      }
    }
  }

  if (selector) {
    if (view.getMode() === 'preview') {
      const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
      if (previewRoot && highlightTextQuoteInDom(previewRoot, previewRoot, selector)) {
        if (shouldOpenPanel) {
          await onOpenAnnotations?.(target.path, sid);
        }
        return;
      }
      // Retry once after deferred preview rendering settles.
      await waitTick(220);
      if (previewRoot && highlightTextQuoteInDom(previewRoot, previewRoot, selector)) {
        if (shouldOpenPanel) {
          await onOpenAnnotations?.(target.path, sid);
        }
        return;
      }
    } else {
      const editor = view.editor;
      const located = await locateQuoteInMarkdownWasm(editor.getValue(), selector);
      if (located) {
        const from = editor.offsetToPos(located.start_utf16);
        const to = editor.offsetToPos(located.end_utf16);
        editor.setSelection(from, to);
        editor.scrollIntoView({ from, to }, true);
        editor.focus();
        if (shouldOpenPanel) {
          await onOpenAnnotations?.(target.path, sid);
        }
        return;
      }
    }
  }

  // Fallback: jump to nearest heading if exact quote text was heavily edited.
  if (section) {
    await app.workspace.openLinkText(`${target.path}#${section}`, '', false);
    if (shouldOpenPanel) {
      await onOpenAnnotations?.(target.path, sid);
    }
    return;
  }

  if (shouldOpenPanel) {
    await onOpenAnnotations?.(target.path, sid);
    return;
  }

  if (selector) {
    new Notice(t('notice.excerptNotLocated'));
  }
}
