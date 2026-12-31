import { App, MarkdownView, Notice, Platform, TFile } from 'obsidian';

import type { MarginSettings } from '../settings/types';
import { AnnotationIndex } from './annotation-index';
import {
  AnnotationWriteService,
  applyUtf16EditsToString,
} from './annotation-write-service';
import {
  Utf16Range,
  expandCustomDateTimeTokens,
  resolveDefaultTargetFile,
  resolveSourceTitle,
} from './capture-service';
import { createNoteAtPath, currentClock, prepareDailyNote } from './daily-note-service';
import { captureTextQuoteFromDom } from './excerpt-anchor';
import { t } from './i18n';
import {
  buildJianUriWasm,
  locateQuoteInMarkdownWasm,
  planRemoveHighlightWasm,
  relocateAnnotationGroupWasm,
  renderTemplatePreviewWasm,
  resolveAnnotationSelectionWasm,
  validateAnnotationPathWasm,
} from './wasm-bridge';
import { AnnotationEditorModal } from '../ui/annotation-editor-modal';
import { promptRemoveHighlightChoice } from '../ui/remove-highlight-modal';

export interface SelectionTargetHint {
  explicitUtf16Range?: Utf16Range;
  explicitDomRange?: Range;
}

async function resolveUtf16SelectionForView(
  app: App,
  view: MarkdownView,
  hint?: SelectionTargetHint,
): Promise<{ file: TFile; markdown: string; start: number; end: number } | null> {
  const file = view.file;
  if (!file) return null;

  if (hint?.explicitUtf16Range) {
    const markdown =
      view.getMode() === 'source' ? view.editor.getValue() : await app.vault.cachedRead(file);
    return {
      file,
      markdown,
      start: hint.explicitUtf16Range.start,
      end: hint.explicitUtf16Range.end,
    };
  }

  if (view.getMode() === 'source') {
    const editor = view.editor;
    const selections = editor.listSelections();
    const primary = selections[0];
    if (!primary) return null;
    const a = editor.posToOffset(primary.anchor);
    const b = editor.posToOffset(primary.head);
    return {
      file,
      markdown: editor.getValue(),
      start: Math.min(a, b),
      end: Math.max(a, b),
    };
  }

  const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
  if (!previewRoot) return null;
  const selector = captureTextQuoteFromDom(previewRoot, hint?.explicitDomRange);
  if (!selector) {
    new Notice(t('notice.emptySelection'));
    return null;
  }
  const markdown = await app.vault.cachedRead(file);
  const located = await locateQuoteInMarkdownWasm(markdown, selector);
  if (!located) {
    new Notice(t('notice.cannotLocateInSource'));
    return null;
  }
  return { file, markdown, start: located.start_utf16, end: located.end_utf16 };
}

/**
 * Opens the unified Modal editor for the active selection / highlight and persists
 * via Tier 1/2/3 sequential writes (AC-01, AC-10, AC-14, AC-15).
 */
export async function promptAddAnnotationForView(
  app: App,
  settings: MarginSettings,
  index: AnnotationIndex,
  writer: AnnotationWriteService,
  view: MarkdownView,
  hint: SelectionTargetHint | undefined,
  onDidMutate: () => void,
): Promise<void> {
  const file = view.file;
  if (!file) return;

  const pathCheck = await validateAnnotationPathWasm({
    annotation_dir: settings.annotationDir,
    file_path: file.path,
  });
  if (pathCheck.is_protected) {
    new Notice(t('notice.annotationProtected'));
    return;
  }

  const sel = await resolveUtf16SelectionForView(app, view, hint);
  if (!sel) return;

  const existingGroups = index.getBySourcePath(file.path)?.groups ?? [];
  const resolution = await resolveAnnotationSelectionWasm({
    source_markdown: sel.markdown,
    source_path: file.path,
    selection_start_utf16: sel.start,
    selection_end_utf16: sel.end,
    existing_groups: existingGroups,
  });

  if (resolution.action === 'reject_cross_annotated_groups') {
    new Notice(
      t('notice.captureFailed', {
        reason: `Selection crosses multiple annotated highlights (${resolution.conflicting_sids.join(', ')})`,
      }),
    );
    return;
  }

  const defaultNote = resolveDefaultTargetFile(app, settings);
  const usableDefault = defaultNote && defaultNote.path !== file.path ? defaultNote : null;
  const sourceTitle = resolveSourceTitle(app, file, settings.useFrontmatterTitle);
  const matchedGroup =
    resolution.action === 'reuse_existing_group' || resolution.action === 'expand_existing_group'
      ? existingGroups.find((g) => g.sid === resolution.sid) ?? null
      : null;
  const linkedExcerptNames = matchedGroup
    ? Array.from(
        new Set(
          matchedGroup.excerpts.map((ex) =>
            ex.target_path.split('/').pop()?.replace(/\.md$/i, '') ?? ex.target_path,
          ),
        ),
      )
    : [];

  const existingAnnPath = index.getFilesForSource(file.path)[0]?.filePath ?? null;

  // On mobile, invoke Obsidian's native editor directly on `*.jian.md` so users get
  // the native soft-keyboard toolbar with zero modal overlap.
  if (Platform.isMobile) {
    try {
      const res = await writer.saveAnnotation({
        sourceFile: file,
        sourceTitle,
        sourceMarkdown: sel.markdown,
        selectionStartUtf16: sel.start,
        selectionEndUtf16: sel.end,
        noteBody: '',
        annotationDir: settings.annotationDir,
        allowEmptyBody: true,
      });
      onDidMutate();
      await openAnnotationFileAtNote(app, res.annotationFilePath, res.noteId);
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err);
      new Notice(t('notice.captureFailed', { reason }));
    }
    return;
  }

  new AnnotationEditorModal(app, {
    mode: 'create',
    quotePreview: resolution.exact,
    sourceFilePath: file.path,
    defaultNoteName: usableDefault?.basename ?? null,
    linkedExcerptNames,
    onOpenInNote: async (draftBody) => {
      let openPath = existingAnnPath;
      if (draftBody) {
        const res = await writer.saveAnnotation({
          sourceFile: file,
          sourceTitle,
          sourceMarkdown: sel.markdown,
          selectionStartUtf16: sel.start,
          selectionEndUtf16: sel.end,
          noteBody: draftBody,
          annotationDir: settings.annotationDir,
        });
        openPath = res.annotationFilePath;
        onDidMutate();
      }
      if (openPath) {
        await app.workspace.openLinkText(openPath, '', false);
      }
    },
    onSubmit: async ({ body, excerptDestination, customTargetFile }) => {
      let targetFile: TFile | null = null;
      if (excerptDestination === 'daily') {
        const daily = await prepareDailyNote(app, settings);
        if (daily.file) {
          targetFile = daily.file;
        } else if (settings.autoCreateDailyNote) {
          targetFile = await createNoteAtPath(app, daily.path, daily.initialContent);
        } else {
          throw new Error(t('notice.dailyNoteMissing', { path: daily.path }));
        }
      } else if (excerptDestination === 'default' && usableDefault) {
        targetFile = usableDefault;
      } else if (excerptDestination === 'custom' && customTargetFile) {
        targetFile = customTargetFile;
      }

      const now = currentClock();
      const alias = settings.linkAlias.trim() || t('link.locate');
      const expandedTemplate = expandCustomDateTimeTokens(settings.excerptTemplate, now);
      const pathNoExt = file.path.replace(/\.md$/i, '');
      const fileLink = `[[${pathNoExt}|${sourceTitle}]]`;

      let renderedTemplateCache: string | null = null;
      const buildRendered = async (sid: string, eid: string, exact: string): Promise<string> => {
        const uri = await buildJianUriWasm({
          vault_name: app.vault.getName(),
          source_path: file.path,
          sid,
          eid,
          quote: {
            type: 'TextQuoteSelector',
            exact,
            prefix: resolution.prefix || undefined,
            suffix: resolution.suffix || undefined,
          },
        });
        const excerptLink = `[${alias}](<${uri}>)`;
        const sourceLink = settings.includeFileLink
          ? `${fileLink} · ${excerptLink}`
          : excerptLink;
        return renderTemplatePreviewWasm(expandedTemplate, {
          content: exact,
          source_link: sourceLink,
          file_link: fileLink,
          excerpt_link: excerptLink,
          title: sourceTitle,
          section: '',
          block_id: '',
          date: now.format('YYYY-MM-DD'),
          time: now.format('HH:mm'),
        });
      };

      // Pre-render template if Tier 3 excerpt is requested so Vault.process callback stays synchronous
      if (targetFile) {
        // Reserve stable rendering using a dummy build check after sid/eid are allocated via wrapper
        renderedTemplateCache = expandedTemplate;
      }

      let preparedExcerptText = '';
      if (targetFile && renderedTemplateCache !== null) {
        const { generateEid, generateSid } = await import('./annotation-id');
        const preSid =
          resolution.action === 'create_new_group' ? generateSid() : resolution.sid;
        const preEid = generateEid();
        preparedExcerptText = await buildRendered(preSid, preEid, resolution.exact);
        await writer.saveAnnotation({
          sourceFile: file,
          sourceTitle,
          sourceMarkdown: sel.markdown,
          selectionStartUtf16: sel.start,
          selectionEndUtf16: sel.end,
          noteBody: body,
          annotationDir: settings.annotationDir,
          editor: view.getMode() === 'source' ? view.editor : null,
          preferredSid: preSid,
          excerptTarget: {
            targetFile,
            sectionHeading: settings.sectionHeading,
            articleHeading: sourceTitle,
            retryEid: preEid,
            renderedExcerptBuilder: () => preparedExcerptText,
          },
        });
      } else {
        await writer.saveAnnotation({
          sourceFile: file,
          sourceTitle,
          sourceMarkdown: sel.markdown,
          selectionStartUtf16: sel.start,
          selectionEndUtf16: sel.end,
          noteBody: body,
          annotationDir: settings.annotationDir,
          editor: view.getMode() === 'source' ? view.editor : null,
        });
      }

      new Notice(t('notice.annotationSaved'));
      onDidMutate();
    },
  }).open();
}

/**
 * Removes `==...==` highlight markers at the active selection/highlight with ADR-0007
 * 3-option safety confirmation whenever annotations or excerpts are linked (AC-12).
 */
export async function removeHighlightForView(
  app: App,
  index: AnnotationIndex,
  writer: AnnotationWriteService,
  view: MarkdownView,
  hint: SelectionTargetHint | undefined,
  onDidMutate: () => void,
): Promise<void> {
  const sel = await resolveUtf16SelectionForView(app, view, hint);
  if (!sel) return;

  const edits = await planRemoveHighlightWasm({
    source_markdown: sel.markdown,
    selection_start_utf16: sel.start,
    selection_end_utf16: sel.end,
  });
  if (edits.length === 0) return;

  // Check for linked annotations / excerpts intersecting this range
  const doc = index.getBySourcePath(sel.file.path);
  const matchingGroups = [];
  if (doc) {
    for (const g of doc.groups) {
      const loc = await relocateAnnotationGroupWasm(sel.markdown, g);
      if (loc.status === 'exact_match' || loc.status === 'rewritten_in_highlight') {
        const intersects =
          sel.start === sel.end
            ? sel.start >= loc.range.start_utf16 && sel.start <= loc.range.end_utf16
            : sel.start < loc.range.end_utf16 && loc.range.start_utf16 < sel.end;
        if (intersects) {
          matchingGroups.push(g);
        }
      }
    }
  }

  const totalNotes = matchingGroups.reduce((sum, g) => sum + g.notes.length, 0);
  const totalExcerpts = matchingGroups.reduce((sum, g) => sum + g.excerpts.length, 0);

  let deleteNotes = false;
  if (totalNotes > 0 || totalExcerpts > 0) {
    const choice = await promptRemoveHighlightChoice(app, totalNotes, totalExcerpts);
    if (choice === 'cancel') return;
    deleteNotes = choice === 'highlight-and-delete';
  }

  if (view.getMode() === 'source') {
    view.editor.transaction({
      changes: edits.map((edit) => ({
        from: view.editor.offsetToPos(edit.start_utf16),
        to: view.editor.offsetToPos(edit.end_utf16),
        text: edit.replacement,
      })),
    });
  } else {
    await app.vault.process(sel.file, (latest) => applyUtf16EditsToString(latest, edits));
  }

  if (deleteNotes) {
    const annFiles = index.getFilesForSource(sel.file.path);
    const primaryPath = annFiles[0]?.filePath;
    const primaryAbstract = primaryPath ? app.vault.getAbstractFileByPath(primaryPath) : null;
    if (primaryAbstract instanceof TFile) {
      for (const g of matchingGroups) {
        for (const n of g.notes) {
          await writer.deleteNote(primaryAbstract, g.sid, n.id);
        }
      }
    }
  }

  new Notice(t('notice.highlightRemoved'));
  onDidMutate();
}

async function openAnnotationFileAtNote(
  app: App,
  annotationFilePath: string,
  noteId: string,
): Promise<void> {
  await app.workspace.openLinkText(annotationFilePath, '', false);
  const view = app.workspace.getActiveViewOfType(MarkdownView);
  if (!view || view.file?.path !== annotationFilePath || view.getMode() !== 'source') return;

  const editor = view.editor;
  const content = editor.getValue();
  const marker = `note=${noteId}`;
  const idx = content.indexOf(marker);
  if (idx === -1) return;

  const headingPos = editor.offsetToPos(idx);
  const nextLine = headingPos.line + 1;
  if (nextLine >= editor.lineCount()) {
    const endOfHeading = editor.getLine(headingPos.line).length;
    editor.replaceRange('\n\n', { line: headingPos.line, ch: endOfHeading });
    editor.setCursor({ line: headingPos.line + 2, ch: 0 });
  } else {
    editor.setCursor({ line: nextLine, ch: 0 });
  }
  editor.focus();
}
