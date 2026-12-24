declare module '../wasm-pkg/jian_wasm' {
  export interface InitInput {
    module_or_path: BufferSource | WebAssembly.Module;
  }

  export default function initWasm(input: InitInput): Promise<unknown>;
  export function plan_capture_json(request_json: string): string;
  export function plan_highlight_only_json(request_json: string): string;
  export function locate_quote_json(request_json: string): string;
  export function render_template_preview_json(request_json: string): string;
  export function extract_highlights_json(markdown: string): string;
}
