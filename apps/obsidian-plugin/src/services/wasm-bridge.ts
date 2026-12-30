import {
  build_jian_uri_json,
  detect_duplicate_eids_json,
  extract_highlights_json,
  find_legacy_excerpt_candidates_json,
  initSync,
  locate_quote_json,
  merge_annotation_docs_json,
  merge_excerpt_scoped_json,
  parse_annotation_doc_json,
  parse_jian_uri_json,
  patch_legacy_excerpt_uri_json,
  plan_capture_json,
  plan_highlight_only_json,
  plan_remove_highlight_json,
  relocate_annotation_group_json,
  relocate_annotation_groups_batch_json,
  render_template_preview_json,
  resolve_annotation_selection_json,
  serialize_annotation_doc_json,
  validate_annotation_path_json,
} from '../wasm-pkg/jian_wasm';
import wasmBytes from '../wasm-pkg/jian_wasm_bg.wasm';

import type { AnchorMode } from '../settings/types';
import type { TextQuoteSelector } from './excerpt-anchor';

export interface TextEdit {
  start_utf16: number;
  end_utf16: number;
  replacement: string;
}

export interface CaptureRequestPayload {
  source_markdown: string;
  source_path: string;
  source_title: string;
  vault_name: string;
  selection_start_utf16: number;
  selection_end_utf16: number;
  target_markdown: string;
  section_heading: string;
  excerpt_template: string;
  link_alias: string;
  anchor_mode: AnchorMode;
  include_file_link: boolean;
  date_str: string;
  time_str: string;
}

export interface CapturePlanResult {
  updated_source_markdown: string;
  source_edits: TextEdit[];
  updated_target_markdown: string;
  rendered_excerpt: string;
  extracted_text: string;
  content_hash: string;
  nearest_section: string | null;
  block_id: string | null;
  quote_selector: TextQuoteSelector | null;
  added_to_target: boolean;
  duplicate: boolean;
  already_highlighted: boolean;
}

export interface HighlightOnlyPlanResult {
  updated_markdown: string;
  edits: TextEdit[];
  extracted_text: string;
  already_highlighted: boolean;
  selection_start_utf8: number;
  selection_end_utf8: number;
  block_id: string | null;
}

export interface LocatedMarkdownRange {
  start_utf16: number;
  end_utf16: number;
  start_utf8: number;
  end_utf8: number;
}

export interface HighlightRecord {
  text: string;
  content_hash: string;
  start_utf8: number;
  end_utf8: number;
  block_id: string | null;
}

export interface TemplatePreviewContext {
  content: string;
  source_link: string;
  file_link: string;
  excerpt_link: string;
  title: string;
  section: string;
  block_id: string;
  date: string;
  time: string;
}

export interface ExcerptRef {
  eid: string;
  target_path: string;
  snapshot_hint?: string | null;
}

export interface AnnotationNote {
  id: string;
  created: string;
  updated: string;
  body: string;
}

export interface SelectionGroup {
  sid: string;
  exact: string;
  prefix: string;
  suffix: string;
  excerpts: ExcerptRef[];
  orphaned: boolean;
  archived: boolean;
  notes: AnnotationNote[];
}

export interface AnnotationDocument {
  version: number;
  source_path: string;
  source_tag: string;
  source_title: string;
  groups: SelectionGroup[];
}

export interface MergeAnnotationDocsResult {
  document: AnnotationDocument;
  added_groups: number;
  merged_notes: number;
  conflict_copies: number;
}

export interface DuplicateEidOccurrence {
  source_path: string;
  sid: string;
  target_path: string;
}

export interface DuplicateEidConflict {
  eid: string;
  occurrences: DuplicateEidOccurrence[];
}

export interface ParsedJianUri {
  vault: string | null;
  file: string;
  section: string | null;
  quote: TextQuoteSelector | null;
  sid: string | null;
  eid: string | null;
}

export interface ValidateAnnotationPathRequest {
  annotation_dir: string;
  file_path?: string;
  source_path?: string;
  source_tag?: string;
}

export interface ValidateAnnotationPathResult {
  normalized_dir: string;
  is_protected?: boolean;
  filename?: string;
}

interface WasmEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export class JianWasmError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'JianWasmError';
  }
}

let initPromise: Promise<void> | null = null;

/** Initializes the inlined Rust WebAssembly core once (zero external files or network requests). */
export async function ensureWasmReady(): Promise<void> {
  if (!initPromise) {
    // esbuild inlines `.wasm` imports as `Uint8Array` via `loader: { '.wasm': 'binary' }`.
    const binary = wasmBytes as unknown as BufferSource;
    initPromise = WebAssembly.compile(binary).then((compiled) => {
      initSync({ module: compiled });
    });
  }
  await initPromise;
}

function unwrapEnvelope<T>(rawJson: string): T {
  const parsed = JSON.parse(rawJson) as WasmEnvelope<T>;
  if (!parsed.ok) {
    throw new JianWasmError(
      parsed.error?.code ?? 'unknown_error',
      parsed.error?.message ?? 'Unknown WASM error',
    );
  }
  return parsed.data as T;
}

export async function planCaptureWasm(
  request: CaptureRequestPayload,
): Promise<CapturePlanResult> {
  await ensureWasmReady();
  return unwrapEnvelope<CapturePlanResult>(plan_capture_json(JSON.stringify(request)));
}

export async function planHighlightOnlyWasm(request: {
  source_markdown: string;
  source_path: string;
  selection_start_utf16: number;
  selection_end_utf16: number;
  anchor_mode?: AnchorMode;
}): Promise<HighlightOnlyPlanResult> {
  await ensureWasmReady();
  return unwrapEnvelope<HighlightOnlyPlanResult>(
    plan_highlight_only_json(JSON.stringify(request)),
  );
}

export async function locateQuoteInMarkdownWasm(
  markdown: string,
  selector: TextQuoteSelector,
): Promise<LocatedMarkdownRange | null> {
  await ensureWasmReady();
  return unwrapEnvelope<LocatedMarkdownRange | null>(
    locate_quote_json(JSON.stringify({ markdown, selector })),
  );
}

export async function renderTemplatePreviewWasm(
  template: string,
  context: TemplatePreviewContext,
): Promise<string> {
  await ensureWasmReady();
  return unwrapEnvelope<string>(
    render_template_preview_json(JSON.stringify({ template, context })),
  );
}

export async function extractHighlightsWasm(markdown: string): Promise<HighlightRecord[]> {
  await ensureWasmReady();
  return unwrapEnvelope<HighlightRecord[]>(extract_highlights_json(markdown));
}

export async function parseAnnotationDocWasm(markdown: string): Promise<AnnotationDocument> {
  await ensureWasmReady();
  return unwrapEnvelope<AnnotationDocument>(parse_annotation_doc_json(markdown));
}

export async function serializeAnnotationDocWasm(doc: AnnotationDocument): Promise<string> {
  await ensureWasmReady();
  return unwrapEnvelope<string>(serialize_annotation_doc_json(JSON.stringify(doc)));
}

export async function mergeAnnotationDocsWasm(
  primary: AnnotationDocument,
  secondary: AnnotationDocument,
): Promise<MergeAnnotationDocsResult> {
  await ensureWasmReady();
  return unwrapEnvelope<MergeAnnotationDocsResult>(
    merge_annotation_docs_json(JSON.stringify({ primary, secondary })),
  );
}

export async function detectDuplicateEidsWasm(
  docs: AnnotationDocument[],
): Promise<DuplicateEidConflict[]> {
  await ensureWasmReady();
  return unwrapEnvelope<DuplicateEidConflict[]>(
    detect_duplicate_eids_json(JSON.stringify(docs)),
  );
}

export async function buildJianUriWasm(request: {
  vault_name: string;
  source_path: string;
  quote?: TextQuoteSelector | null;
  section?: string | null;
  sid?: string | null;
  eid?: string | null;
}): Promise<string> {
  await ensureWasmReady();
  return unwrapEnvelope<string>(build_jian_uri_json(JSON.stringify(request)));
}

export async function parseJianUriWasm(uri: string): Promise<ParsedJianUri | null> {
  await ensureWasmReady();
  return unwrapEnvelope<ParsedJianUri | null>(parse_jian_uri_json(uri));
}

export async function validateAnnotationPathWasm(
  request: ValidateAnnotationPathRequest,
): Promise<ValidateAnnotationPathResult> {
  await ensureWasmReady();
  return unwrapEnvelope<ValidateAnnotationPathResult>(
    validate_annotation_path_json(JSON.stringify(request)),
  );
}

// --- Phase 2 Types & Wrappers ---

export type RelocationResult =
  | { status: 'exact_match'; range: LocatedMarkdownRange }
  | {
      status: 'rewritten_in_highlight';
      range: LocatedMarkdownRange;
      current_text: string;
      similarity: number;
    }
  | { status: 'ambiguous'; candidate_count: number }
  | { status: 'unmatched' };

export type SelectionResolution =
  | {
      action: 'reuse_existing_group';
      sid: string;
      range: LocatedMarkdownRange;
      exact: string;
      prefix: string;
      suffix: string;
    }
  | {
      action: 'expand_existing_group';
      sid: string;
      highlight_plan: HighlightOnlyPlanResult;
      exact: string;
      prefix: string;
      suffix: string;
    }
  | {
      action: 'create_new_group';
      highlight_plan: HighlightOnlyPlanResult;
      exact: string;
      prefix: string;
      suffix: string;
    }
  | {
      action: 'reject_cross_annotated_groups';
      conflicting_sids: string[];
    };

export interface ExcerptIdentityPayload {
  source_path: string;
  sid?: string | null;
  eid?: string | null;
  prefix?: string | null;
  suffix?: string | null;
}

export interface ScopedMergeResult {
  content: string;
  added: boolean;
  duplicate: boolean;
}

export interface LegacyBindCandidate {
  link_start_utf16: number;
  link_end_utf16: number;
  source_path: string;
  sid: string;
  exact: string;
}

export async function relocateAnnotationGroupWasm(
  sourceMarkdown: string,
  group: SelectionGroup,
): Promise<RelocationResult> {
  await ensureWasmReady();
  return unwrapEnvelope<RelocationResult>(
    relocate_annotation_group_json(
      JSON.stringify({ source_markdown: sourceMarkdown, group }),
    ),
  );
}

export async function relocateAnnotationGroupsBatchWasm(
  sourceMarkdown: string,
  groups: SelectionGroup[],
): Promise<RelocationResult[]> {
  if (groups.length === 0) return [];
  await ensureWasmReady();
  return unwrapEnvelope<RelocationResult[]>(
    relocate_annotation_groups_batch_json(
      JSON.stringify({ source_markdown: sourceMarkdown, groups }),
    ),
  );
}

export async function resolveAnnotationSelectionWasm(request: {
  source_markdown: string;
  source_path: string;
  selection_start_utf16: number;
  selection_end_utf16: number;
  existing_groups: SelectionGroup[];
}): Promise<SelectionResolution> {
  await ensureWasmReady();
  return unwrapEnvelope<SelectionResolution>(
    resolve_annotation_selection_json(JSON.stringify(request)),
  );
}

export async function planRemoveHighlightWasm(request: {
  source_markdown: string;
  selection_start_utf16: number;
  selection_end_utf16: number;
}): Promise<TextEdit[]> {
  await ensureWasmReady();
  return unwrapEnvelope<TextEdit[]>(plan_remove_highlight_json(JSON.stringify(request)));
}

export async function mergeExcerptScopedWasm(request: {
  note_content: string;
  section_heading: string;
  article_heading: string;
  rendered_excerpt: string;
  raw_excerpt: string;
  identity: ExcerptIdentityPayload;
}): Promise<ScopedMergeResult> {
  await ensureWasmReady();
  return unwrapEnvelope<ScopedMergeResult>(merge_excerpt_scoped_json(JSON.stringify(request)));
}

export async function findLegacyExcerptCandidatesWasm(
  targetMarkdown: string,
  indexedDocs: AnnotationDocument[],
): Promise<LegacyBindCandidate[]> {
  await ensureWasmReady();
  return unwrapEnvelope<LegacyBindCandidate[]>(
    find_legacy_excerpt_candidates_json(
      JSON.stringify({ target_markdown: targetMarkdown, indexed_docs: indexedDocs }),
    ),
  );
}

export async function patchLegacyExcerptUriWasm(request: {
  target_markdown: string;
  link_start_utf16: number;
  link_end_utf16: number;
  sid: string;
  eid: string;
}): Promise<TextEdit> {
  await ensureWasmReady();
  return unwrapEnvelope<TextEdit>(patch_legacy_excerpt_uri_json(JSON.stringify(request)));
}

// --- Sync WASM helpers (call ONLY after `await ensureWasmReady()`, e.g. inside `Vault.process`) ---

export function parseAnnotationDocSync(markdown: string): AnnotationDocument {
  return unwrapEnvelope<AnnotationDocument>(parse_annotation_doc_json(markdown));
}

export function serializeAnnotationDocSync(doc: AnnotationDocument): string {
  return unwrapEnvelope<string>(serialize_annotation_doc_json(JSON.stringify(doc)));
}

export function mergeExcerptScopedSync(request: {
  note_content: string;
  section_heading: string;
  article_heading: string;
  rendered_excerpt: string;
  raw_excerpt: string;
  identity: ExcerptIdentityPayload;
}): ScopedMergeResult {
  return unwrapEnvelope<ScopedMergeResult>(merge_excerpt_scoped_json(JSON.stringify(request)));
}

export function patchLegacyExcerptUriSync(request: {
  target_markdown: string;
  link_start_utf16: number;
  link_end_utf16: number;
  sid: string;
  eid: string;
}): TextEdit {
  return unwrapEnvelope<TextEdit>(patch_legacy_excerpt_uri_json(JSON.stringify(request)));
}
