import { App, Editor, MarkdownView, Notice, TFile, normalizePath } from 'obsidian';

import type { MarginSettings } from '../settings/types';
import { generateEid } from './annotation-id';
import type { AnnotationIndex } from './annotation-index';
import type { AnnotationWriteService } from './annotation-write-service';
import {
  DateFormatter,
  createNoteAtPath,
  currentClock,
  prepareDailyNote,
} from './daily-note-service';
import { captureTextQuoteFromDom } from './excerpt-anchor';
import { t } from './i18n';
import {
  JianWasmError,
  TextEdit,
  locateQuoteInMarkdownWasm,
  planCaptureWasm,
  planHighlightOnlyWasm,
  resolveAnnotationSelectionWasm,
} from './wasm-bridge';

export interface CaptureAnnotationBridge {
  index: AnnotationIndex;
  writer: AnnotationWriteService;
}

let captureAnnotationBridge: CaptureAnnotationBridge | null = null;

/** Connects capture-service with the active AnnotationIndex/Writer so excerpting annotated highlights links sid/eid automatically. */
export function setCaptureAnnotationBridge(bridge: CaptureAnnotationBridge | null): void {
  captureAnnotationBridge = bridge;
}

export interface Utf16Range {
  start: number;
  end: number;
}

export interface ActiveSelectionContext {
  file: TFile;
  view: MarkdownView;
  mode: 'editor' | 'reading';
  sourceMarkdown: string;
  startUtf16: number;
  endUtf16: number;
}

export interface HighlightOnlyResult {
  ok: boolean;
  alreadyHighlighted: boolean;
  utf16Range?: Utf16Range;
}

/** Checks whether `filePath` is allowed by the optional comma/newline-separated folder whitelist. */
export function isPathAllowedByWhitelist(filePath: string, whitelistRaw: string): boolean {
  const entries = whitelistRaw
    .split(/[\n,]/)
    .map((entry) => normalizePath(entry.trim()).replace(/^\/+|\/+$/g, ''))
    .filter((entry) => entry.length > 0 && entry !== '.');

  if (entries.length === 0) return true;

  const normalizedFile = normalizePath(filePath);
  return entries.some(
    (folder) => normalizedFile === folder || normalizedFile.startsWith(`${folder}/`),
  );
}

/** Resolves the configured default target note to a live vault TFile (if present). */
export function resolveDefaultTargetFile(app: App, settings: MarginSettings): TFile | null {
  const raw = settings.defaultTargetNote.trim();
  if (!raw) return null;
  const normalized = normalizePath(raw);
  const direct = app.vault.getAbstractFileByPath(normalized);
  if (direct instanceof TFile) return direct;
  if (!normalized.endsWith('.md')) {
    const withExt = app.vault.getAbstractFileByPath(`${normalized}.md`);
    if (withExt instanceof TFile) return withExt;
  }
  return null;
}

/** Resolves the display title for a source note (frontmatter title if enabled, else file basename). */
export function resolveSourceTitle(app: App, file: TFile, useFrontmatterTitle: boolean): string {
  if (useFrontmatterTitle) {
    const cache = app.metadataCache.getFileCache(file);
    const fmTitle: unknown = cache?.frontmatter?.title;
    if (typeof fmTitle === 'string' && fmTitle.trim()) {
      return fmTitle.trim();
    }
  }
  return file.basename;
}

/** Pre-expands parameterized Moment.js tokens like `{{date:YYYY/MM/DD}}` and `{{time:HH:mm:ss}}`. */
export function expandCustomDateTimeTokens(
  template: string,
  now: DateFormatter = currentClock(),
): string {
  return template
    .replace(/\{\{\s*date:([^}]+)\s*\}\}/gi, (_m, fmt: string) => now.format(fmt.trim()))
    .replace(/\{\{\s*time:([^}]+)\s*\}\}/gi, (_m, fmt: string) => now.format(fmt.trim()));
}

function resolveLinkAlias(settings: MarginSettings): string {
  const custom = settings.linkAlias.trim();
  if (custom) return custom;
  return settings.anchorMode === 'block-id' ? t('link.source') : t('link.locate');
}

function showWasmErrorNotice(error: JianWasmError): void {
  switch (error.code) {
    case 'empty_selection':
      new Notice(t('notice.emptySelection'));
      return;
    case 'inside_frontmatter':
      new Notice(t('notice.insideFrontmatter'));
      return;
    case 'inside_code_block':
      new Notice(t('notice.insideCodeBlock'));
      return;
    default:
      new Notice(t('notice.captureFailed', { reason: error.message }));
  }
}

/** Applies Rust-computed UTF-16 text edits atomically to an active Obsidian Editor (preserving undo history). */
function applyEditsToEditor(editor: Editor, edits: TextEdit[]): void {
  if (edits.length === 0) return;
  editor.transaction({
    changes: edits.map((edit) => ({
      from: editor.offsetToPos(edit.start_utf16),
      to: editor.offsetToPos(edit.end_utf16),
      text: edit.replacement,
    })),
  });
}

function computePostEditUtf16Range(original: Utf16Range, edits: TextEdit[]): Utf16Range {
  if (edits.length === 0) return original;
  let totalDelta = 0;
  for (const edit of edits) {
    totalDelta += edit.replacement.length - (edit.end_utf16 - edit.start_utf16);
  }
  const start = Math.min(original.start, edits[0].start_utf16);
  const lastEdit = edits[edits.length - 1];
  const end = Math.max(original.end, lastEdit.end_utf16) + totalDelta;
  return { start, end: Math.max(start, end) };
}

/** Resolves the active selection from either Editing/Live Preview or Reading View. */
export async function resolveActiveSelection(
  app: App,
  view: MarkdownView,
  options: {
    explicitDomRange?: Range;
    explicitUtf16Range?: Utf16Range;
  } = {},
): Promise<ActiveSelectionContext | null> {
  const file = view.file;
  if (!file) return null;

  if (options.explicitUtf16Range) {
    const isEditor = view.getMode() === 'source';
    const sourceMarkdown = isEditor ? view.editor.getValue() : await app.vault.read(file);
    return {
      file,
      view,
      mode: isEditor ? 'editor' : 'reading',
      sourceMarkdown,
      startUtf16: options.explicitUtf16Range.start,
      endUtf16: options.explicitUtf16Range.end,
    };
  }

  if (view.getMode() === 'source') {
    const editor = view.editor;
    const selections = editor.listSelections();
    if (!selections.length) return null;

    const primary = selections[0];
    const anchorOffset = editor.posToOffset(primary.anchor);
    const headOffset = editor.posToOffset(primary.head);
    const startUtf16 = Math.min(anchorOffset, headOffset);
    const endUtf16 = Math.max(anchorOffset, headOffset);

    return {
      file,
      view,
      mode: 'editor',
      sourceMarkdown: editor.getValue(),
      startUtf16,
      endUtf16,
    };
  }

  // Reading View: extract a W3C TextQuoteSelector from DOM and resolve exact UTF-16 offsets in Rust.
  const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
  const domSelection = view.containerEl.ownerDocument.getSelection();
  const range =
    options.explicitDomRange ??
    (domSelection && domSelection.rangeCount > 0 && !domSelection.isCollapsed
      ? domSelection.getRangeAt(0)
      : undefined);

  if (!previewRoot || !range) {
    new Notice(t('notice.emptySelection'));
    return null;
  }

  const quote = captureTextQuoteFromDom(previewRoot, range);
  if (!quote) {
    new Notice(t('notice.emptySelection'));
    return null;
  }

  const sourceMarkdown = await app.vault.read(file);
  const located = await locateQuoteInMarkdownWasm(sourceMarkdown, quote);
  if (!located) {
    new Notice(t('notice.cannotLocateInSource'));
    return null;
  }

  return {
    file,
    view,
    mode: 'reading',
    sourceMarkdown,
    startUtf16: located.start_utf16,
    endUtf16: located.end_utf16,
  };
}

/**
 * Atomic capture pipeline:
 * 1. Validates whitelist, selection, and target note availability before touching disk.
 * 2. Computes cross-paragraph highlight edits & target note merge purely in Rust WASM.
 * 3. Writes target note and source note with full rollback if the second write fails.
 */
export async function executeCapture(
  app: App,
  settings: MarginSettings,
  view: MarkdownView,
  options: {
    targetFile?: TFile | null;
    explicitDomRange?: Range;
    explicitUtf16Range?: Utf16Range;
  } = {},
): Promise<boolean> {
  const sourceFile = view.file;
  if (!sourceFile) return false;

  if (!isPathAllowedByWhitelist(sourceFile.path, settings.sourceFolderWhitelist)) {
    new Notice(t('notice.folderNotAllowed'));
    return false;
  }

  const selectionCtx = await resolveActiveSelection(app, view, {
    explicitDomRange: options.explicitDomRange,
    explicitUtf16Range: options.explicitUtf16Range,
  });
  if (!selectionCtx) return false;

  const now = currentClock();

  // Resolve target note (explicit note or today's Daily Note) WITHOUT mutating disk yet.
  let targetFile: TFile | null = options.targetFile ?? null;
  let targetPath = targetFile?.path ?? '';
  let targetInitialContent = '';
  let targetNeedsCreation = false;

  if (targetFile) {
    if (targetFile.path === sourceFile.path) {
      new Notice(t('notice.sameFileBlocked'));
      return false;
    }
    targetInitialContent = await app.vault.read(targetFile);
  } else {
    const daily = await prepareDailyNote(app, settings, now);
    targetPath = daily.path;
    if (targetPath === sourceFile.path) {
      new Notice(t('notice.sameFileBlocked'));
      return false;
    }
    if (daily.needsCreation && !settings.autoCreateDailyNote) {
      new Notice(t('notice.dailyNoteMissing', { path: targetPath }));
      return false;
    }
    targetFile = daily.file;
    targetInitialContent = daily.initialContent;
    targetNeedsCreation = daily.needsCreation;
  }

  const sourceTitle = resolveSourceTitle(app, sourceFile, settings.useFrontmatterTitle);
  const expandedTemplate = expandCustomDateTimeTokens(settings.excerptTemplate, now);

  let plan;
  try {
    plan = await planCaptureWasm({
      source_markdown: selectionCtx.sourceMarkdown,
      source_path: sourceFile.path,
      source_title: sourceTitle,
      vault_name: app.vault.getName(),
      selection_start_utf16: selectionCtx.startUtf16,
      selection_end_utf16: selectionCtx.endUtf16,
      target_markdown: targetInitialContent,
      section_heading: settings.sectionHeading,
      excerpt_template: expandedTemplate,
      link_alias: resolveLinkAlias(settings),
      anchor_mode: settings.anchorMode,
      include_file_link: settings.includeFileLink,
      date_str: now.format('YYYY-MM-DD'),
      time_str: now.format('HH:mm'),
    });
  } catch (error) {
    if (error instanceof JianWasmError) {
      showWasmErrorNotice(error);
    } else {
      new Notice(
        t('notice.captureFailed', {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
    return false;
  }

  const targetDisplayName =
    targetFile?.basename ?? targetPath.split('/').pop()?.replace(/\.md$/i, '') ?? targetPath;

  if (plan.duplicate && plan.source_edits.length === 0) {
    new Notice(t('notice.alreadyCaptured', { name: targetDisplayName }));
    return false;
  }

  // If this highlight already belongs to an existing annotation group (`sid`), link the new excerpt automatically.
  let linkedAnnotation: {
    sid: string;
    eid: string;
    annotationFile: TFile;
    snapshotHint: string;
  } | null = null;
  let finalTargetMarkdown = plan.updated_target_markdown;

  if (plan.added_to_target && captureAnnotationBridge) {
    const existingDoc = captureAnnotationBridge.index.getBySourcePath(sourceFile.path);
    const existingFiles = captureAnnotationBridge.index.getFilesForSource(sourceFile.path);
    if (existingDoc && existingDoc.groups.length > 0 && existingFiles.length > 0) {
      try {
        const res = await resolveAnnotationSelectionWasm({
          source_markdown: selectionCtx.sourceMarkdown,
          source_path: sourceFile.path,
          selection_start_utf16: selectionCtx.startUtf16,
          selection_end_utf16: selectionCtx.endUtf16,
          existing_groups: existingDoc.groups,
        });
        if (res.action === 'reuse_existing_group' || res.action === 'expand_existing_group') {
          const annAbstract = app.vault.getAbstractFileByPath(existingFiles[0].filePath);
          if (annAbstract instanceof TFile) {
            const eid = generateEid();
            const patchedRendered = injectSidEidIntoJianUri(plan.rendered_excerpt, res.sid, eid);
            if (patchedRendered !== plan.rendered_excerpt) {
              const idx = finalTargetMarkdown.lastIndexOf(plan.rendered_excerpt);
              if (idx !== -1) {
                finalTargetMarkdown =
                  finalTargetMarkdown.slice(0, idx) +
                  patchedRendered +
                  finalTargetMarkdown.slice(idx + plan.rendered_excerpt.length);
                linkedAnnotation = {
                  sid: res.sid,
                  eid,
                  annotationFile: annAbstract,
                  snapshotHint: res.exact.slice(0, 80),
                };
              }
            }
          }
        }
      } catch {
        // Non-fatal: proceed with standard excerpt capture even if annotation link lookup fails
      }
    }
  }

  // Step 1: Write target note (if new excerpt was added).
  let createdTargetFile: TFile | null = null;
  let targetMutated = false;

  try {
    if (plan.added_to_target) {
      if (targetNeedsCreation) {
        createdTargetFile = await createNoteAtPath(app, targetPath, finalTargetMarkdown);
        targetFile = createdTargetFile;
      } else if (targetFile) {
        await app.vault.process(targetFile, () => finalTargetMarkdown);
      }
      targetMutated = true;
    }

    // Step 2: Apply source highlights (and optional Block ID) atomically.
    if (plan.source_edits.length > 0) {
      if (selectionCtx.mode === 'editor') {
        applyEditsToEditor(selectionCtx.view.editor, plan.source_edits);
      } else {
        await app.vault.process(sourceFile, () => plan.updated_source_markdown);
      }
    }
  } catch (error) {
    // Rollback target note if source update failed so no partial state remains.
    if (targetMutated) {
      try {
        if (createdTargetFile) {
          await app.fileManager.trashFile(createdTargetFile);
        } else if (targetFile) {
          await app.vault.process(targetFile, () => targetInitialContent);
        }
      } catch {
        // Best-effort rollback; surface the primary failure below.
      }
    }
    new Notice(
      t('notice.captureFailed', {
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
    return false;
  }

  if (linkedAnnotation && captureAnnotationBridge) {
    try {
      await captureAnnotationBridge.writer.addExcerptRef(
        linkedAnnotation.annotationFile,
        linkedAnnotation.sid,
        {
          eid: linkedAnnotation.eid,
          target_path: targetPath,
          snapshot_hint: linkedAnnotation.snapshotHint,
        },
      );
    } catch {
      // Excerpt is already safely written with sid/eid; reverse ref will self-heal on open.
    }
  }

  if (plan.duplicate) {
    new Notice(t('notice.alreadyCaptured', { name: targetDisplayName }));
  } else {
    new Notice(t('notice.capturedTo', { name: targetDisplayName }));
  }
  return true;
}

function injectSidEidIntoJianUri(renderedExcerpt: string, sid: string, eid: string): string {
  const marker = 'obsidian://jian?';
  const idx = renderedExcerpt.indexOf(marker);
  if (idx === -1) return renderedExcerpt;
  const prefix = renderedExcerpt.slice(0, idx + marker.length);
  const rest = renderedExcerpt.slice(idx + marker.length);
  if (rest.startsWith('sid=') || rest.includes('&sid=')) return renderedExcerpt;
  return `${prefix}sid=${encodeURIComponent(sid)}&eid=${encodeURIComponent(eid)}&${rest}`;
}

/**
 * Applies cross-paragraph `==...==` highlight edits only without touching any target note,
 * returning the post-edit UTF-16 range so the caller can immediately open the 2-row capture popover.
 */
export async function executeHighlightOnly(
  app: App,
  view: MarkdownView,
  explicitDomRange?: Range,
  options: { silentNotice?: boolean } = {},
): Promise<HighlightOnlyResult> {
  const selectionCtx = await resolveActiveSelection(app, view, { explicitDomRange });
  if (!selectionCtx) return { ok: false, alreadyHighlighted: false };

  try {
    const plan = await planHighlightOnlyWasm({
      source_markdown: selectionCtx.sourceMarkdown,
      source_path: selectionCtx.file.path,
      selection_start_utf16: selectionCtx.startUtf16,
      selection_end_utf16: selectionCtx.endUtf16,
      anchor_mode: 'text-quote',
    });

    const originalRange: Utf16Range = {
      start: selectionCtx.startUtf16,
      end: selectionCtx.endUtf16,
    };

    if (plan.already_highlighted || plan.edits.length === 0) {
      if (!options.silentNotice) {
        new Notice(t('notice.alreadyHighlighted'));
      }
      return { ok: true, alreadyHighlighted: true, utf16Range: originalRange };
    }

    if (selectionCtx.mode === 'editor') {
      applyEditsToEditor(selectionCtx.view.editor, plan.edits);
    } else {
      await app.vault.process(selectionCtx.file, () => plan.updated_markdown);
    }

    if (!options.silentNotice) {
      new Notice(t('notice.highlightedOnly'));
    }

    return {
      ok: true,
      alreadyHighlighted: false,
      utf16Range: computePostEditUtf16Range(originalRange, plan.edits),
    };
  } catch (error) {
    if (error instanceof JianWasmError) {
      showWasmErrorNotice(error);
    } else {
      new Notice(
        t('notice.captureFailed', {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
    return { ok: false, alreadyHighlighted: false };
  }
}
