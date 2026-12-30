/**
 * Builds an `obsidian://jian?...` URI carrying optional `sid` and `eid`.
 */
export function build_jian_uri_json(request_json: string): string;

/**
 * Detects duplicate `eid` occurrences across a list of `AnnotationDocument`s.
 */
export function detect_duplicate_eids_json(docs_json: string): string;

/**
 * Extracts all highlights from a Markdown document (foundation for V2 sync).
 */
export function extract_highlights_json(markdown: string): string;

/**
 * Scans an opened note for unambiguous V1 legacy `obsidian://jian` links matching indexed annotations.
 */
export function find_legacy_excerpt_candidates_json(request_json: string): string;

/**
 * Resolves a W3C TextQuoteSelector back to exact UTF-16 character offsets in raw Markdown.
 */
export function locate_quote_json(request_json: string): string;

/**
 * Merges two `AnnotationDocument` files sharing the same `source_path` without losing text.
 */
export function merge_annotation_docs_json(request_json: string): string;

/**
 * Merges a rendered excerpt into a target note using per-excerpt `source_path + sid` / `eid` deduplication (AC-08).
 */
export function merge_excerpt_scoped_json(request_json: string): string;

/**
 * Parses a `*.jian.md` annotation document.
 */
export function parse_annotation_doc_json(markdown: string): string;

/**
 * Parses an `obsidian://jian?...` URI into structured fields including `sid` and `eid`.
 */
export function parse_jian_uri_json(uri: string): string;

/**
 * Computes a surgical UTF-16 edit to upgrade a legacy `obsidian://jian` link with `sid` and `eid`.
 */
export function patch_legacy_excerpt_uri_json(request_json: string): string;

/**
 * Computes an atomic cross-paragraph capture plan (source edits + target note merge).
 */
export function plan_capture_json(request_json: string): string;

/**
 * Computes cross-paragraph `==...==` highlight edits without modifying any target note.
 */
export function plan_highlight_only_json(request_json: string): string;

/**
 * Computes minimal UTF-16 edits to strip `==...==` highlight markers while preserving text (AC-12).
 */
export function plan_remove_highlight_json(request_json: string): string;

/**
 * Strictly relocates an annotation SelectionGroup in source Markdown (exact, rewritten, ambiguous, or unmatched).
 */
export function relocate_annotation_group_json(request_json: string): string;

/**
 * Relocates a batch of SelectionGroups against one source Markdown, projecting once.
 */
export function relocate_annotation_groups_batch_json(request_json: string): string;

/**
 * Renders an excerpt template preview (used in the Settings UI).
 */
export function render_template_preview_json(request_json: string): string;

/**
 * Resolves a selection against existing annotation groups and native highlights (AC-15).
 */
export function resolve_annotation_selection_json(request_json: string): string;

/**
 * Serializes an `AnnotationDocument` into human-readable `*.jian.md` Markdown.
 */
export function serialize_annotation_doc_json(doc_json: string): string;

/**
 * Validates an annotation directory, checks anti-nesting protection, and optionally builds a flat filename.
 */
export function validate_annotation_path_json(request_json: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly build_jian_uri_json: (a: number, b: number) => [number, number];
    readonly detect_duplicate_eids_json: (a: number, b: number) => [number, number];
    readonly extract_highlights_json: (a: number, b: number) => [number, number];
    readonly find_legacy_excerpt_candidates_json: (a: number, b: number) => [number, number];
    readonly locate_quote_json: (a: number, b: number) => [number, number];
    readonly merge_annotation_docs_json: (a: number, b: number) => [number, number];
    readonly merge_excerpt_scoped_json: (a: number, b: number) => [number, number];
    readonly parse_annotation_doc_json: (a: number, b: number) => [number, number];
    readonly parse_jian_uri_json: (a: number, b: number) => [number, number];
    readonly patch_legacy_excerpt_uri_json: (a: number, b: number) => [number, number];
    readonly plan_capture_json: (a: number, b: number) => [number, number];
    readonly plan_highlight_only_json: (a: number, b: number) => [number, number];
    readonly plan_remove_highlight_json: (a: number, b: number) => [number, number];
    readonly relocate_annotation_group_json: (a: number, b: number) => [number, number];
    readonly relocate_annotation_groups_batch_json: (a: number, b: number) => [number, number];
    readonly render_template_preview_json: (a: number, b: number) => [number, number];
    readonly resolve_annotation_selection_json: (a: number, b: number) => [number, number];
    readonly serialize_annotation_doc_json: (a: number, b: number) => [number, number];
    readonly validate_annotation_path_json: (a: number, b: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
