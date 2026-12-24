/* tslint:disable */
/* eslint-disable */

/**
 * Extracts all highlights from a Markdown document (foundation for V2 sync).
 */
export function extract_highlights_json(markdown: string): string;

/**
 * Resolves a W3C TextQuoteSelector back to exact UTF-16 character offsets in raw Markdown.
 */
export function locate_quote_json(request_json: string): string;

/**
 * Computes an atomic cross-paragraph capture plan (source edits + target note merge).
 */
export function plan_capture_json(request_json: string): string;

/**
 * Computes cross-paragraph `==...==` highlight edits without modifying any target note.
 */
export function plan_highlight_only_json(request_json: string): string;

/**
 * Renders an excerpt template preview (used in the Settings UI).
 */
export function render_template_preview_json(request_json: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly extract_highlights_json: (a: number, b: number) => [number, number];
    readonly locate_quote_json: (a: number, b: number) => [number, number];
    readonly plan_capture_json: (a: number, b: number) => [number, number];
    readonly plan_highlight_only_json: (a: number, b: number) => [number, number];
    readonly render_template_preview_json: (a: number, b: number) => [number, number];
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
