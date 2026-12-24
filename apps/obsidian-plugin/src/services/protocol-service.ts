import { App, MarkdownView, Notice, ObsidianProtocolData, TFile, WorkspaceLeaf, normalizePath } from 'obsidian';

import { highlightTextQuoteInDom, parseTextQuote } from './excerpt-anchor';
import { t } from './i18n';
import { locateQuoteInMarkdownWasm } from './wasm-bridge';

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
 * Handles `obsidian://margin?vault=...&file=...&section=...&quote=...` URIs registered via
 * `Plugin.registerObsidianProtocolHandler('margin', ...)`.
 */
export async function handleMarginProtocolUri(
  app: App,
  params: ObsidianProtocolData,
): Promise<void> {
  const rawFile = params.file?.trim();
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

  // Give Obsidian's renderer / CodeMirror a brief frame to mount content.
  await waitTick(120);

  if (selector) {
    if (view.getMode() === 'preview') {
      const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
      if (previewRoot && highlightTextQuoteInDom(previewRoot, previewRoot, selector)) {
        return;
      }
      // Retry once after deferred preview rendering settles.
      await waitTick(220);
      if (previewRoot && highlightTextQuoteInDom(previewRoot, previewRoot, selector)) {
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
        return;
      }
    }
  }

  // Fallback: jump to nearest heading if exact quote text was heavily edited.
  if (section) {
    await app.workspace.openLinkText(`${target.path}#${section}`, '', false);
    return;
  }

  if (selector) {
    new Notice(t('notice.excerptNotLocated'));
  }
}
