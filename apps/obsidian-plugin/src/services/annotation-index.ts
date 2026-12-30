import type { TFile, Vault } from 'obsidian';

import {
  AnnotationDocument,
  DuplicateEidConflict,
  JianWasmError,
  SelectionGroup,
  mergeAnnotationDocsWasm,
  parseAnnotationDocWasm,
  validateAnnotationPathWasm,
} from './wasm-bridge';

export interface IndexedAnnotationFile {
  filePath: string;
  document: AnnotationDocument;
}

export interface CorruptAnnotationFile {
  filePath: string;
  code: string;
  message: string;
}

export interface EidLookupEntry {
  sourcePath: string;
  sid: string;
  targetPath: string;
  annotationFilePath: string;
}

export interface NoteLookupEntry {
  sourcePath: string;
  sid: string;
  noteId: string;
  annotationFilePath: string;
}

/**
 * Pure in-memory rebuildable annotation index (ADR-0006, Phase 1).
 * Stores zero authoritative state of its own; deleting and rebuilding from `*.jian.md`
 * files produces identical lookup tables, dual-file aggregations, and duplicate-eid reports.
 */
export class AnnotationIndex {
  private filesByPath = new Map<string, AnnotationDocument>();
  private corruptFiles = new Map<string, CorruptAnnotationFile>();
  private filesBySourcePath = new Map<string, IndexedAnnotationFile[]>();
  private aggregatedBySourcePath = new Map<string, AnnotationDocument>();
  private byEid = new Map<string, EidLookupEntry[]>();
  private byNoteId = new Map<string, NoteLookupEntry>();
  private duplicateEids: DuplicateEidConflict[] = [];

  clear(): void {
    this.filesByPath.clear();
    this.corruptFiles.clear();
    this.filesBySourcePath.clear();
    this.aggregatedBySourcePath.clear();
    this.byEid.clear();
    this.byNoteId.clear();
    this.duplicateEids = [];
  }

  /** Rebuilds the entire in-memory index from all flat `*.jian.md` files in `annotationDir`. */
  async rebuild(vault: Vault, annotationDir: string): Promise<void> {
    this.clear();
    const { normalized_dir: normDir } = await validateAnnotationPathWasm({
      annotation_dir: annotationDir,
    });

    const prefix = `${normDir.toLowerCase()}/`;
    const candidates = vault.getMarkdownFiles().filter((file: TFile) => {
      const lower = file.path.toLowerCase();
      if (!lower.startsWith(prefix) || !lower.endsWith('.jian.md')) {
        return false;
      }
      // Single-level flat directory only (ADR-0006 2A)
      const rest = file.path.slice(normDir.length + 1);
      return !rest.includes('/');
    });

    for (const file of candidates) {
      const content = await vault.cachedRead(file);
      await this.parseAndStore(file.path, content);
    }

    await this.recomputeDerivedMaps();
  }

  /** Incrementally parses and updates a single `*.jian.md` file in memory. */
  async upsertFile(filePath: string, content: string): Promise<void> {
    await this.parseAndStore(filePath, content);
    await this.recomputeDerivedMaps();
  }

  /** Removes a deleted `*.jian.md` file from the in-memory index. */
  async removeFile(filePath: string): Promise<void> {
    this.filesByPath.delete(filePath);
    this.corruptFiles.delete(filePath);
    await this.recomputeDerivedMaps();
  }

  /** Returns the aggregated `AnnotationDocument` for a source note (merging dual files read-only). */
  getBySourcePath(sourcePath: string): AnnotationDocument | null {
    return this.aggregatedBySourcePath.get(normalizePathKey(sourcePath)) ?? null;
  }

  /** Looks up a single selection group by `(sourcePath, sid)`. */
  getGroupBySid(sourcePath: string, sid: string): SelectionGroup | null {
    const doc = this.getBySourcePath(sourcePath);
    if (!doc) return null;
    return doc.groups.find((g) => g.sid === sid) ?? null;
  }

  /** Looks up all indexed excerpt occurrences for an `eid`. */
  getByEid(eid: string): EidLookupEntry[] {
    return this.byEid.get(eid) ?? [];
  }

  /** Looks up `(sourcePath, sid)` for a note timestamp URI by `noteId`. */
  getByNoteId(noteId: string): NoteLookupEntry | null {
    return this.byNoteId.get(noteId) ?? null;
  }

  /** Returns all underlying `*.jian.md` files mapped to `sourcePath` (>1 indicates offline dual-file split). */
  getFilesForSource(sourcePath: string): IndexedAnnotationFile[] {
    return this.filesBySourcePath.get(normalizePathKey(sourcePath)) ?? [];
  }

  /** Returns all `source_path` keys that currently have more than one `*.jian.md` file. */
  getDuplicateSourceFiles(): Map<string, IndexedAnnotationFile[]> {
    const result = new Map<string, IndexedAnnotationFile[]>();
    for (const [sourcePath, files] of this.filesBySourcePath.entries()) {
      if (files.length > 1) {
        result.set(sourcePath, files);
      }
    }
    return result;
  }

  /** Returns all duplicate `eid` conflicts across indexed annotation documents. */
  getDuplicateEids(): DuplicateEidConflict[] {
    return this.duplicateEids;
  }

  /** Returns files inside the annotation directory that failed protocol parsing (preserved untouched). */
  getCorruptFiles(): CorruptAnnotationFile[] {
    return Array.from(this.corruptFiles.values());
  }

  private async parseAndStore(filePath: string, content: string): Promise<void> {
    try {
      const doc = await parseAnnotationDocWasm(content);
      this.filesByPath.set(filePath, doc);
      this.corruptFiles.delete(filePath);
    } catch (err: unknown) {
      this.filesByPath.delete(filePath);
      if (err instanceof JianWasmError) {
        // Non-Jian user files are ignored per hard protocol-header rule (ADR-0006).
        if (err.code === 'not_jian_annotation_file') {
          this.corruptFiles.delete(filePath);
          return;
        }
        this.corruptFiles.set(filePath, {
          filePath,
          code: err.code,
          message: err.message,
        });
      } else {
        this.corruptFiles.set(filePath, {
          filePath,
          code: 'unknown_error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  private async recomputeDerivedMaps(): Promise<void> {
    this.filesBySourcePath.clear();
    this.aggregatedBySourcePath.clear();
    this.byEid.clear();
    this.byNoteId.clear();

    const sortedEntries = Array.from(this.filesByPath.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );

    for (const [filePath, document] of sortedEntries) {
      const key = normalizePathKey(document.source_path);
      const list = this.filesBySourcePath.get(key) ?? [];
      list.push({ filePath, document });
      this.filesBySourcePath.set(key, list);

      for (const group of document.groups) {
        for (const ex of group.excerpts) {
          const eidList = this.byEid.get(ex.eid) ?? [];
          eidList.push({
            sourcePath: document.source_path,
            sid: group.sid,
            targetPath: ex.target_path,
            annotationFilePath: filePath,
          });
          this.byEid.set(ex.eid, eidList);
        }
        for (const note of group.notes) {
          if (!this.byNoteId.has(note.id)) {
            this.byNoteId.set(note.id, {
              sourcePath: document.source_path,
              sid: group.sid,
              noteId: note.id,
              annotationFilePath: filePath,
            });
          }
        }
      }
    }

    for (const [key, files] of this.filesBySourcePath.entries()) {
      let merged = files[0].document;
      for (let i = 1; i < files.length; i++) {
        const res = await mergeAnnotationDocsWasm(merged, files[i].document);
        merged = res.document;
      }
      this.aggregatedBySourcePath.set(key, merged);
    }

    const conflicts: DuplicateEidConflict[] = [];
    for (const [eid, entries] of this.byEid.entries()) {
      if (entries.length > 1) {
        conflicts.push({
          eid,
          occurrences: entries.map((e) => ({
            source_path: normalizePathKey(e.sourcePath),
            sid: e.sid,
            target_path: normalizePathKey(e.targetPath),
          })),
        });
      }
    }
    conflicts.sort((a, b) => (a.eid < b.eid ? -1 : a.eid > b.eid ? 1 : 0));
    this.duplicateEids = conflicts;
  }
}

function normalizePathKey(path: string): string {
  return path.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}
