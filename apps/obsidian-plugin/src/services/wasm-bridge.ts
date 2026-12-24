import {
  extract_highlights_json,
  initSync,
  locate_quote_json,
  plan_capture_json,
  plan_highlight_only_json,
  render_template_preview_json,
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
