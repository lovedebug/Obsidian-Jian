import { App, Editor, TFile, TFolder } from 'obsidian';

import {
  formatLocalIsoTimestamp,
  generateEid,
  generateNoteId,
  generateSid,
  generateSourceTag,
} from './annotation-id';
import { AnnotationIndex } from './annotation-index';
import {
  AnnotationDocument,
  AnnotationNote,
  ExcerptRef,
  LegacyBindCandidate,
  SelectionGroup,
  SelectionResolution,
  TextEdit,
  ensureWasmReady,
  mergeExcerptScopedSync,
  parseAnnotationDocSync,
  patchLegacyExcerptUriSync,
  relocateAnnotationGroupsBatchWasm,
  resolveAnnotationSelectionWasm,
  serializeAnnotationDocSync,
  validateAnnotationPathWasm,
} from './wasm-bridge';

const SELF_WRITE_WINDOW_MS = 800;

export interface SaveAnnotationParams {
  sourceFile: TFile;
  sourceTitle: string;
  sourceMarkdown: string;
  selectionStartUtf16: number;
  selectionEndUtf16: number;
  noteBody: string;
  annotationDir: string;
  editor?: Editor | null;
  /** Optional caller-supplied sid when pre-rendering a Tier 3 excerpt link for a new group. */
  preferredSid?: string;
  /** Optional Tier 3 target excerpt write (only when user explicitly chooses to also excerpt). */
  excerptTarget?: {
    targetFile: TFile;
    sectionHeading: string;
    articleHeading: string;
    renderedExcerptBuilder: (sid: string, eid: string, exact: string) => string;
    /** Optional caller-supplied eid for idempotent retry after a partial Tier 3 failure. */
    retryEid?: string;
  };
  /** Allows creating an empty `> -  · [time]` placeholder note when opening `*.jian.md` directly in Obsidian's native editor (e.g. mobile). */
  allowEmptyBody?: boolean;
}

export interface SaveAnnotationResult {
  tier: 1 | 2 | 3;
  annotationFilePath: string;
  sid: string;
  noteId: string;
  eid?: string;
  excerptAdded?: boolean;
  excerptDuplicate?: boolean;
  resolution: SelectionResolution;
}

export interface DeleteMutationResult {
  removedGroup: boolean;
  trashedFile: boolean;
}

/**
 * Coordinates 1/2/3-file tiered sequential writes for Jian annotations (ADR-0009/0010/0013).
 * Uses pre-warmed sync WASM inside `Vault.process` callbacks to merge against the latest
 * on-disk text without overwriting concurrent edits, and suppresses self-write reload loops.
 */
export class AnnotationWriteService {
  private recentSelfWrites = new Map<string, number>();

  constructor(
    private readonly app: App,
    private readonly index: AnnotationIndex,
  ) {}

  /** Returns true if `filePath` was written by Jian within the suppression window. */
  isRecentSelfWrite(filePath: string): boolean {
    const ts = this.recentSelfWrites.get(filePath);
    if (ts === undefined) return false;
    if (Date.now() - ts <= SELF_WRITE_WINDOW_MS) {
      return true;
    }
    this.recentSelfWrites.delete(filePath);
    return false;
  }

  private markSelfWrite(filePath: string): void {
    this.recentSelfWrites.set(filePath, Date.now());
  }

  /**
   * Saves a new annotation note using Tier 1/2/3 sequential writes:
   * - Tier 1 (already highlighted, note-only): single `Vault.process` on `*.jian.md`
   * - Tier 2 (unhighlighted, note-only): write `*.jian.md` first -> apply source highlight
   * - Tier 3 (note + excerpt): write `*.jian.md` (with `eid`) -> source highlight -> `Vault.process` target note
   */
  async saveAnnotation(params: SaveAnnotationParams): Promise<SaveAnnotationResult> {
    const body = params.noteBody.trim();
    if (!body && !params.allowEmptyBody) {
      throw new Error('Annotation body cannot be empty.');
    }

    await ensureWasmReady();

    // 1. Validate annotation directory & enforce hard anti-nesting rules (ADR-0009/0010)
    const dirCheck = await validateAnnotationPathWasm({
      annotation_dir: params.annotationDir,
      file_path: params.sourceFile.path,
    });
    if (dirCheck.is_protected) {
      throw new Error('Cannot annotate a Jian annotation data file.');
    }
    const normDir = dirCheck.normalized_dir;

    if (params.excerptTarget) {
      const targetCheck = await validateAnnotationPathWasm({
        annotation_dir: normDir,
        file_path: params.excerptTarget.targetFile.path,
      });
      if (targetCheck.is_protected) {
        throw new Error('Cannot capture excerpts into a Jian annotation data file.');
      }
      if (params.excerptTarget.targetFile.path === params.sourceFile.path) {
        throw new Error('Cannot capture a note into itself.');
      }
    }

    // 2. Resolve selection against existing groups & native highlights (AC-15)
    const existingDoc = this.index.getBySourcePath(params.sourceFile.path);
    const existingGroups = existingDoc?.groups ?? [];
    const resolution = await resolveAnnotationSelectionWasm({
      source_markdown: params.sourceMarkdown,
      source_path: params.sourceFile.path,
      selection_start_utf16: params.selectionStartUtf16,
      selection_end_utf16: params.selectionEndUtf16,
      existing_groups: existingGroups,
    });

    if (resolution.action === 'reject_cross_annotated_groups') {
      throw new Error(
        `Selection crosses multiple annotated highlights (${resolution.conflicting_sids.join(', ')}).`,
      );
    }

    const now = new Date();
    const isoNow = formatLocalIsoTimestamp(now);
    const noteId = generateNoteId(now);
    const newNote: AnnotationNote = {
      id: noteId,
      created: isoNow,
      updated: isoNow,
      body,
    };

    const sid =
      resolution.action === 'create_new_group'
        ? params.preferredSid ?? generateSid(now)
        : resolution.sid;
    const exact = resolution.exact;
    const prefix = resolution.prefix;
    const suffix = resolution.suffix;

    const sourceEdits: TextEdit[] =
      resolution.action === 'reuse_existing_group' ? [] : resolution.highlight_plan.edits;

    const eid = params.excerptTarget
      ? params.excerptTarget.retryEid ?? generateEid(now)
      : undefined;
    const newExcerptRef: ExcerptRef | undefined =
      params.excerptTarget && eid
        ? {
            eid,
            target_path: params.excerptTarget.targetFile.path,
            snapshot_hint: exact.slice(0, 80),
          }
        : undefined;

    const tier: 1 | 2 | 3 = params.excerptTarget ? 3 : sourceEdits.length > 0 ? 2 : 1;

    // Determine document-order insertion anchor when creating a brand-new SelectionGroup
    let insertBeforeSid: string | undefined;
    if (resolution.action === 'create_new_group' && existingGroups.length > 0) {
      const targetOffset = Math.min(params.selectionStartUtf16, params.selectionEndUtf16);
      const locations = await relocateAnnotationGroupsBatchWasm(
        params.sourceMarkdown,
        existingGroups,
      );
      for (let i = 0; i < existingGroups.length; i++) {
        const loc = locations[i];
        if (
          loc &&
          (loc.status === 'exact_match' || loc.status === 'rewritten_in_highlight') &&
          loc.range.start_utf16 > targetOffset
        ) {
          insertBeforeSid = existingGroups[i].sid;
          break;
        }
      }
    }

    // 3. Step 1 of write order: persist annotation file FIRST so user's thought is never lost
    const existingFiles = this.index.getFilesForSource(params.sourceFile.path);
    let annotationFilePath: string;
    let sourceTag: string;

    if (existingFiles.length > 0) {
      annotationFilePath = existingFiles[0].filePath;
      sourceTag = existingFiles[0].document.source_tag;
    } else {
      sourceTag = generateSourceTag();
      const nameCheck = await validateAnnotationPathWasm({
        annotation_dir: normDir,
        source_path: params.sourceFile.path,
        source_tag: sourceTag,
      });
      const baseFilename = nameCheck.filename ?? 'note.jian.md';
      let candidate = `${normDir}/${baseFilename}`;
      if (this.app.vault.getAbstractFileByPath(candidate)) {
        const stem = baseFilename.replace(/\.jian\.md$/i, '');
        let seq = 2;
        while (this.app.vault.getAbstractFileByPath(`${normDir}/${stem} (${seq}).jian.md`)) {
          seq += 1;
        }
        candidate = `${normDir}/${stem} (${seq}).jian.md`;
      }
      annotationFilePath = candidate;
    }

    const createdDirs = await this.ensureDirExists(normDir);
    let updatedAnnotationContent = '';

    try {
      const existingAbstract = this.app.vault.getAbstractFileByPath(annotationFilePath);
      if (existingAbstract instanceof TFile) {
        this.markSelfWrite(annotationFilePath);
        updatedAnnotationContent = await this.app.vault.process(
          existingAbstract,
          (latestOnDisk) => {
            const doc = parseAnnotationDocSync(latestOnDisk);
            upsertGroupAndNote(
              doc,
              sid,
              exact,
              prefix,
              suffix,
              newNote,
              newExcerptRef,
              insertBeforeSid,
            );
            return serializeAnnotationDocSync(doc);
          },
        );
      } else if (existingAbstract) {
        throw new Error(`Path collision: ${annotationFilePath} is not a file.`);
      } else {
        const freshDoc: AnnotationDocument = {
          version: 1,
          source_path: params.sourceFile.path,
          source_tag: sourceTag,
          source_title: params.sourceTitle,
          groups: [],
        };
        upsertGroupAndNote(
          freshDoc,
          sid,
          exact,
          prefix,
          suffix,
          newNote,
          newExcerptRef,
          insertBeforeSid,
        );
        updatedAnnotationContent = serializeAnnotationDocSync(freshDoc);
        this.markSelfWrite(annotationFilePath);
        await this.app.vault.create(annotationFilePath, updatedAnnotationContent);
      }
    } catch (err) {
      // AC-19: Only reclaim newly created directory if it is still empty
      await this.rollbackEmptyCreatedDirs(createdDirs);
      throw err;
    }

    await this.index.upsertFile(annotationFilePath, updatedAnnotationContent);

    // 4. Step 2 (Tier 2 / Tier 3): apply source highlight edits if needed
    if (sourceEdits.length > 0) {
      if (params.editor) {
        params.editor.transaction({
          changes: sourceEdits.map((edit) => ({
            from: params.editor!.offsetToPos(edit.start_utf16),
            to: params.editor!.offsetToPos(edit.end_utf16),
            text: edit.replacement,
          })),
        });
      } else {
        this.markSelfWrite(params.sourceFile.path);
        await this.app.vault.process(params.sourceFile, (latestSource) =>
          applyUtf16EditsToString(latestSource, sourceEdits),
        );
      }
    }

    // 5. Step 3 (Tier 3): merge excerpt into target note inside `Vault.process` callback using sync WASM
    let excerptAdded: boolean | undefined;
    let excerptDuplicate: boolean | undefined;
    if (params.excerptTarget && eid) {
      const renderedExcerpt = params.excerptTarget.renderedExcerptBuilder(sid, eid, exact);
      this.markSelfWrite(params.excerptTarget.targetFile.path);
      await this.app.vault.process(params.excerptTarget.targetFile, (latestTarget) => {
        const merge = mergeExcerptScopedSync({
          note_content: latestTarget,
          section_heading: params.excerptTarget!.sectionHeading,
          article_heading: params.excerptTarget!.articleHeading,
          rendered_excerpt: renderedExcerpt,
          raw_excerpt: exact,
          identity: {
            source_path: params.sourceFile.path,
            sid,
            eid,
            prefix,
            suffix,
          },
        });
        excerptAdded = merge.added;
        excerptDuplicate = merge.duplicate;
        return merge.content;
      });
    }

    return {
      tier,
      annotationFilePath,
      sid,
      noteId,
      eid,
      excerptAdded,
      excerptDuplicate,
      resolution,
    };
  }

  /** Updates an existing annotation note's body & updated timestamp in place via `Vault.process`. */
  async updateNote(
    annotationFile: TFile,
    sid: string,
    noteId: string,
    newBody: string,
  ): Promise<void> {
    const trimmed = newBody.trim();
    if (!trimmed) {
      throw new Error('Annotation body cannot be empty.');
    }
    await ensureWasmReady();
    const updatedTs = formatLocalIsoTimestamp(new Date());
    this.markSelfWrite(annotationFile.path);
    const nextContent = await this.app.vault.process(annotationFile, (latest) => {
      const doc = parseAnnotationDocSync(latest);
      const group = doc.groups.find((g) => g.sid === sid);
      if (!group) throw new Error(`Selection group '${sid}' not found.`);
      const note = group.notes.find((n) => n.id === noteId);
      if (!note) throw new Error(`Annotation note '${noteId}' not found.`);
      note.body = trimmed;
      note.updated = updatedTs;
      return serializeAnnotationDocSync(doc);
    });
    await this.index.upsertFile(annotationFile.path, nextContent);
  }

  /**
   * Deletes an annotation note.
   * Per ADR-0004: if the group has no remaining notes AND no linked excerpts, removes the empty
   * group; if the document has no remaining groups, trashes the file via `FileManager.trashFile`.
   */
  async deleteNote(
    annotationFile: TFile,
    sid: string,
    noteId: string,
  ): Promise<DeleteMutationResult> {
    await ensureWasmReady();
    let removedGroup = false;
    let shouldTrash = false;
    let nextContent = '';

    this.markSelfWrite(annotationFile.path);
    nextContent = await this.app.vault.process(annotationFile, (latest) => {
      const doc = parseAnnotationDocSync(latest);
      const groupIdx = doc.groups.findIndex((g) => g.sid === sid);
      if (groupIdx === -1) return latest;
      const group = doc.groups[groupIdx];
      group.notes = group.notes.filter((n) => n.id !== noteId);

      if (group.notes.length === 0 && group.excerpts.length === 0) {
        doc.groups.splice(groupIdx, 1);
        removedGroup = true;
      }

      if (doc.groups.length === 0) {
        shouldTrash = true;
        return latest;
      }

      return serializeAnnotationDocSync(doc);
    });

    if (shouldTrash) {
      this.markSelfWrite(annotationFile.path);
      await this.app.fileManager.trashFile(annotationFile);
      await this.index.removeFile(annotationFile.path);
      return { removedGroup: true, trashedFile: true };
    }

    await this.index.upsertFile(annotationFile.path, nextContent);
    return { removedGroup, trashedFile: false };
  }

  /** Registers a reverse `ExcerptRef` on an existing `SelectionGroup` without duplicating entries. */
  async addExcerptRef(
    annotationFile: TFile,
    sid: string,
    ref: ExcerptRef,
  ): Promise<void> {
    await ensureWasmReady();
    this.markSelfWrite(annotationFile.path);
    const nextContent = await this.app.vault.process(annotationFile, (latest) => {
      const doc = parseAnnotationDocSync(latest);
      const group = doc.groups.find((g) => g.sid === sid);
      if (!group) return latest;
      const exists = group.excerpts.some(
        (ex) => ex.eid === ref.eid && ex.target_path === ref.target_path,
      );
      if (exists) return latest;
      group.excerpts.push(ref);
      return serializeAnnotationDocSync(doc);
    });
    await this.index.upsertFile(annotationFile.path, nextContent);
  }

  /** Removes a linked excerpt reference and applies the same empty-group/empty-file cleanup rule. */
  async removeExcerptRef(
    annotationFile: TFile,
    sid: string,
    eid: string,
    targetPath?: string,
  ): Promise<DeleteMutationResult> {
    await ensureWasmReady();
    let removedGroup = false;
    let shouldTrash = false;

    this.markSelfWrite(annotationFile.path);
    const nextContent = await this.app.vault.process(annotationFile, (latest) => {
      const doc = parseAnnotationDocSync(latest);
      const groupIdx = doc.groups.findIndex((g) => g.sid === sid);
      if (groupIdx === -1) return latest;
      const group = doc.groups[groupIdx];
      group.excerpts = group.excerpts.filter((ex) => {
        if (ex.eid !== eid) return true;
        if (targetPath && ex.target_path !== targetPath) return true;
        return false;
      });

      if (group.notes.length === 0 && group.excerpts.length === 0) {
        doc.groups.splice(groupIdx, 1);
        removedGroup = true;
      }

      if (doc.groups.length === 0) {
        shouldTrash = true;
        return latest;
      }

      return serializeAnnotationDocSync(doc);
    });

    if (shouldTrash) {
      this.markSelfWrite(annotationFile.path);
      await this.app.fileManager.trashFile(annotationFile);
      await this.index.removeFile(annotationFile.path);
      return { removedGroup: true, trashedFile: true };
    }

    await this.index.upsertFile(annotationFile.path, nextContent);
    return { removedGroup, trashedFile: false };
  }

  /** Updates a selection group's anchor snapshot on explicit user confirmation (never touches excerpts). */
  async updateSnapshot(
    annotationFile: TFile,
    sid: string,
    newExact: string,
    newPrefix: string,
    newSuffix: string,
  ): Promise<void> {
    await ensureWasmReady();
    this.markSelfWrite(annotationFile.path);
    const nextContent = await this.app.vault.process(annotationFile, (latest) => {
      const doc = parseAnnotationDocSync(latest);
      const group = doc.groups.find((g) => g.sid === sid);
      if (!group) throw new Error(`Selection group '${sid}' not found.`);
      group.exact = newExact;
      group.prefix = newPrefix;
      group.suffix = newSuffix;
      group.orphaned = false;
      return serializeAnnotationDocSync(doc);
    });
    await this.index.upsertFile(annotationFile.path, nextContent);
  }

  /** Upgrades a confirmed V1 legacy excerpt link with `sid`/`eid` and records the reverse excerpt ref. */
  async bindLegacyExcerpt(
    annotationFile: TFile,
    targetFile: TFile,
    candidate: LegacyBindCandidate,
    eid: string = generateEid(),
  ): Promise<string> {
    await ensureWasmReady();

    // 1. Add reverse ExcerptRef to annotation file first
    this.markSelfWrite(annotationFile.path);
    const nextAnnotation = await this.app.vault.process(annotationFile, (latest) => {
      const doc = parseAnnotationDocSync(latest);
      const group = doc.groups.find((g) => g.sid === candidate.sid);
      if (!group) throw new Error(`Selection group '${candidate.sid}' not found.`);
      const alreadyExists = group.excerpts.some(
        (ex) => ex.eid === eid && ex.target_path === targetFile.path,
      );
      if (!alreadyExists) {
        group.excerpts.push({
          eid,
          target_path: targetFile.path,
          snapshot_hint: candidate.exact.slice(0, 80),
        });
      }
      return serializeAnnotationDocSync(doc);
    });
    await this.index.upsertFile(annotationFile.path, nextAnnotation);

    // 2. Patch legacy URI in target note without touching user-edited surrounding text
    this.markSelfWrite(targetFile.path);
    await this.app.vault.process(targetFile, (latestTarget) => {
      const edit = patchLegacyExcerptUriSync({
        target_markdown: latestTarget,
        link_start_utf16: candidate.link_start_utf16,
        link_end_utf16: candidate.link_end_utf16,
        sid: candidate.sid,
        eid,
      });
      return applyUtf16EditsToString(latestTarget, [edit]);
    });

    return eid;
  }

  private async ensureDirExists(dirPath: string): Promise<string[]> {
    const parts = dirPath.split('/').filter(Boolean);
    const created: string[] = [];
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (!existing) {
        await this.app.vault.createFolder(current);
        created.push(current);
      } else if (!(existing instanceof TFolder)) {
        throw new Error(`Cannot create folder '${current}': a file with the same name exists.`);
      }
    }
    return created;
  }

  private async rollbackEmptyCreatedDirs(createdDirs: string[]): Promise<void> {
    // Reclaim deepest newly created directories first, ONLY if still empty (AC-19).
    for (let i = createdDirs.length - 1; i >= 0; i--) {
      const dirPath = createdDirs[i];
      const abstract = this.app.vault.getAbstractFileByPath(dirPath);
      if (abstract instanceof TFolder && abstract.children.length === 0) {
        try {
          await this.app.fileManager.trashFile(abstract);
        } catch {
          // Best-effort empty directory cleanup; preserve original error
        }
      }
    }
  }
}

function upsertGroupAndNote(
  doc: AnnotationDocument,
  sid: string,
  exact: string,
  prefix: string,
  suffix: string,
  note: AnnotationNote,
  excerptRef?: ExcerptRef,
  insertBeforeSid?: string,
): void {
  let group = doc.groups.find((g) => g.sid === sid);
  if (!group) {
    group = {
      sid,
      exact,
      prefix,
      suffix,
      excerpts: [],
      orphaned: false,
      archived: false,
      notes: [],
    };
    const insertIdx = insertBeforeSid
      ? doc.groups.findIndex((g) => g.sid === insertBeforeSid)
      : -1;
    if (insertIdx >= 0) {
      doc.groups.splice(insertIdx, 0, group);
    } else {
      doc.groups.push(group);
    }
  } else {
    // Update anchor if partial overlap expanded it
    group.exact = exact;
    group.prefix = prefix;
    group.suffix = suffix;
    group.orphaned = false;
  }

  if (!group.notes.some((n) => n.id === note.id)) {
    group.notes.push(note);
  }

  if (excerptRef) {
    const exists = group.excerpts.some(
      (ex) => ex.eid === excerptRef.eid && ex.target_path === excerptRef.target_path,
    );
    if (!exists) {
      group.excerpts.push(excerptRef);
    }
  }
}

/** Applies UTF-16 `TextEdit`s cleanly to a JS string (which is natively UTF-16). */
export function applyUtf16EditsToString(text: string, edits: TextEdit[]): string {
  if (edits.length === 0) return text;
  const sorted = [...edits].sort((a, b) => b.start_utf16 - a.start_utf16);
  let out = text;
  for (const edit of sorted) {
    out = out.slice(0, edit.start_utf16) + edit.replacement + out.slice(edit.end_utf16);
  }
  return out;
}
