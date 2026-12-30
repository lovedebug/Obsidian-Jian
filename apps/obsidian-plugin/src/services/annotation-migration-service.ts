import { App, TFile, TFolder } from 'obsidian';

import { AnnotationIndex } from './annotation-index';
import {
  JianWasmError,
  ensureWasmReady,
  mergeAnnotationDocsWasm,
  parseAnnotationDocSync,
  parseAnnotationDocWasm,
  serializeAnnotationDocSync,
  serializeAnnotationDocWasm,
  validateAnnotationPathWasm,
} from './wasm-bridge';

export interface MigrationResult {
  oldDir: string;
  newDir: string;
  migratedCount: number;
  skippedNonJian: number;
}

export interface MergeFilesResult {
  keptFilePath: string;
  trashedFilePaths: string[];
  conflictCopies: number;
}

/**
 * Migrates valid `*.jian.md` annotation files (protocol header verified) from `oldDir` to `newDir`
 * with read-back verification before switching and trashing verified originals (ADR-0006, AC-21..23).
 */
export async function migrateAnnotationDirectory(
  app: App,
  index: AnnotationIndex,
  oldDir: string,
  newDir: string,
): Promise<MigrationResult> {
  await ensureWasmReady();
  const oldValidated = await validateAnnotationPathWasm({ annotation_dir: oldDir });
  const newValidated = await validateAnnotationPathWasm({ annotation_dir: newDir });
  const normOld = oldValidated.normalized_dir;
  const normNew = newValidated.normalized_dir;

  if (normOld.toLowerCase() === normNew.toLowerCase()) {
    return { oldDir: normOld, newDir: normNew, migratedCount: 0, skippedNonJian: 0 };
  }

  const prefix = `${normOld.toLowerCase()}/`;
  const candidates = app.vault.getMarkdownFiles().filter((file) => {
    const lower = file.path.toLowerCase();
    if (!lower.startsWith(prefix) || !lower.endsWith('.jian.md')) return false;
    const rest = file.path.slice(normOld.length + 1);
    return !rest.includes('/');
  });

  const validFiles: Array<{ file: TFile; content: string; fileName: string }> = [];
  let skippedNonJian = 0;

  for (const file of candidates) {
    const content = await app.vault.cachedRead(file);
    try {
      await parseAnnotationDocWasm(content);
      const fileName = file.path.slice(normOld.length + 1);
      validFiles.push({ file, content, fileName });
    } catch (err) {
      if (err instanceof JianWasmError && err.code === 'not_jian_annotation_file') {
        skippedNonJian++;
        continue;
      }
      throw err;
    }
  }

  if (validFiles.length === 0) {
    return { oldDir: normOld, newDir: normNew, migratedCount: 0, skippedNonJian };
  }

  // Preflight collision check before mutating anything (AC-23)
  for (const item of validFiles) {
    const targetPath = `${normNew}/${item.fileName}`;
    const existing = app.vault.getAbstractFileByPath(targetPath);
    if (existing instanceof TFile) {
      const existingContent = await app.vault.cachedRead(existing);
      if (existingContent !== item.content) {
        throw new Error(`Target file conflict at '${targetPath}'. Migration aborted safely.`);
      }
    } else if (existing) {
      throw new Error(`Target path '${targetPath}' is occupied by a folder.`);
    }
  }

  await ensureFolderChain(app, normNew);

  // Copy & read-back verify every file before removing originals (AC-22)
  const verifiedCopies: Array<{ oldFile: TFile; targetPath: string }> = [];
  for (const item of validFiles) {
    const targetPath = `${normNew}/${item.fileName}`;
    const existing = app.vault.getAbstractFileByPath(targetPath);
    if (!(existing instanceof TFile)) {
      await app.vault.create(targetPath, item.content);
    }
    const created = app.vault.getAbstractFileByPath(targetPath);
    if (!(created instanceof TFile)) {
      throw new Error(`Failed to verify migrated file '${targetPath}'.`);
    }
    const readBack = await app.vault.cachedRead(created);
    if (readBack !== item.content) {
      throw new Error(`Read-back mismatch for '${targetPath}'. Old directory kept intact.`);
    }
    verifiedCopies.push({ oldFile: item.file, targetPath });
  }

  // All copies verified: trash old files and rebuild index on new directory
  for (const { oldFile } of verifiedCopies) {
    await app.fileManager.trashFile(oldFile);
  }

  await index.rebuild(app.vault, normNew);
  return {
    oldDir: normOld,
    newDir: normNew,
    migratedCount: verifiedCopies.length,
    skippedNonJian,
  };
}

/**
 * Updates annotation files when a source note is moved or renamed (ADR-0006 2A, AC-11):
 * - Folder move only (same basename): updates `source_path` in place, does NOT rename `*.jian.md`.
 * - Filename rename: updates `source_path` + `source_title` and flat-renames `<newName>--<tag>.jian.md`.
 */
export async function handleSourceNoteRename(
  app: App,
  index: AnnotationIndex,
  annotationDir: string,
  oldSourcePath: string,
  newSourcePath: string,
  newSourceTitle: string,
): Promise<boolean> {
  const indexedFiles = index.getFilesForSource(oldSourcePath);
  if (indexedFiles.length === 0) return false;

  await ensureWasmReady();
  const { normalized_dir: normDir } = await validateAnnotationPathWasm({
    annotation_dir: annotationDir,
  });

  const oldBase = extractBasename(oldSourcePath);
  const newBase = extractBasename(newSourcePath);
  const renamedFilename = oldBase !== newBase;

  for (const entry of indexedFiles) {
    const abstract = app.vault.getAbstractFileByPath(entry.filePath);
    if (!(abstract instanceof TFile)) continue;

    const updatedContent = await app.vault.process(abstract, (latest) => {
      const doc = parseAnnotationDocSync(latest);
      doc.source_path = newSourcePath;
      doc.source_title = newSourceTitle;
      return serializeAnnotationDocSync(doc);
    });

    let finalPath = entry.filePath;
    if (renamedFilename) {
      const nameCheck = await validateAnnotationPathWasm({
        annotation_dir: normDir,
        source_path: newSourcePath,
        source_tag: entry.document.source_tag,
      });
      if (nameCheck.filename) {
        const candidatePath = `${normDir}/${nameCheck.filename}`;
        if (candidatePath !== entry.filePath && !app.vault.getAbstractFileByPath(candidatePath)) {
          await app.fileManager.renameFile(abstract, candidatePath);
          finalPath = candidatePath;
        }
      }
    }

    if (finalPath !== entry.filePath) {
      await index.removeFile(entry.filePath);
    }
    await index.upsertFile(finalPath, updatedContent);
  }

  return true;
}

/**
 * Merges multiple `*.jian.md` files sharing the same `source_path` (e.g. from offline dual creation)
 * into the primary file and trashes redundant copies via `FileManager.trashFile` (ADR-0006, AC-24).
 */
export async function mergeDuplicateAnnotationFilesForSource(
  app: App,
  index: AnnotationIndex,
  sourcePath: string,
): Promise<MergeFilesResult | null> {
  const files = index.getFilesForSource(sourcePath);
  if (files.length < 2) return null;

  await ensureWasmReady();
  let mergedDoc = files[0].document;
  let totalConflicts = 0;

  for (let i = 1; i < files.length; i++) {
    const res = await mergeAnnotationDocsWasm(mergedDoc, files[i].document);
    mergedDoc = res.document;
    totalConflicts += res.conflict_copies;
  }

  const primaryPath = files[0].filePath;
  const primaryFile = app.vault.getAbstractFileByPath(primaryPath);
  if (!(primaryFile instanceof TFile)) {
    throw new Error(`Primary annotation file not found: ${primaryPath}`);
  }

  const serialized = await serializeAnnotationDocWasm(mergedDoc);
  await app.vault.process(primaryFile, () => serialized);
  await index.upsertFile(primaryPath, serialized);

  const trashedFilePaths: string[] = [];
  for (let i = 1; i < files.length; i++) {
    const redundantPath = files[i].filePath;
    const redundant = app.vault.getAbstractFileByPath(redundantPath);
    if (redundant instanceof TFile) {
      await app.fileManager.trashFile(redundant);
      trashedFilePaths.push(redundantPath);
    }
    await index.removeFile(redundantPath);
  }

  return {
    keptFilePath: primaryPath,
    trashedFilePaths,
    conflictCopies: totalConflicts,
  };
}

async function ensureFolderChain(app: App, dirPath: string): Promise<void> {
  const parts = dirPath.split('/').filter(Boolean);
  let current = '';
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    const existing = app.vault.getAbstractFileByPath(current);
    if (!existing) {
      await app.vault.createFolder(current);
    } else if (!(existing instanceof TFolder)) {
      throw new Error(`Path '${current}' exists and is not a folder.`);
    }
  }
}

function extractBasename(path: string): string {
  const norm = path.replace(/\\/g, '/');
  const last = norm.split('/').pop() ?? norm;
  return last.replace(/\.md$/i, '');
}
