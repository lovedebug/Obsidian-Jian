use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

use margin_core::anchor::{locate_quote_in_markdown, TextQuoteSelector};
use margin_core::highlight::{plan_highlight_edits, AnchorMode};
use margin_core::sync::extract_highlights;
use margin_core::template::{render_excerpt_template, TemplateContext};
use margin_core::{plan_capture, CaptureRequest};

#[derive(Serialize)]
struct WasmResponse<T: Serialize> {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    data: Option<T>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<WasmError>,
}

#[derive(Serialize)]
struct WasmError {
    code: String,
    message: String,
}

fn ok_json<T: Serialize>(data: T) -> String {
    serde_json::to_string(&WasmResponse {
        ok: true,
        data: Some(data),
        error: None,
    })
    .unwrap_or_else(|e| {
        format!(
            r#"{{"ok":false,"error":{{"code":"serialization_error","message":"{}"}}}}"#,
            e
        )
    })
}

fn err_json(code: impl Into<String>, message: impl Into<String>) -> String {
    serde_json::to_string(&WasmResponse::<()> {
        ok: false,
        data: None,
        error: Some(WasmError {
            code: code.into(),
            message: message.into(),
        }),
    })
    .unwrap_or_else(|_| {
        r#"{"ok":false,"error":{"code":"internal_error","message":"failed to encode error"}}"#
            .to_string()
    })
}

fn margin_error_to_json(err: margin_core::MarginError) -> String {
    match err {
        margin_core::MarginError::EmptySelection => {
            err_json("empty_selection", "Please select text to capture.")
        }
        margin_core::MarginError::InsideFrontmatter => err_json(
            "inside_frontmatter",
            "Cannot highlight or capture inside YAML frontmatter.",
        ),
        margin_core::MarginError::InsideCodeBlock => err_json(
            "inside_code_block",
            "Cannot highlight inside a fenced code block.",
        ),
        margin_core::MarginError::InvalidRange(msg) => err_json("invalid_range", msg),
    }
}

#[derive(Deserialize)]
struct HighlightOnlyRequest {
    source_markdown: String,
    source_path: String,
    selection_start_utf16: usize,
    selection_end_utf16: usize,
    #[serde(default)]
    anchor_mode: AnchorMode,
}

#[derive(Deserialize)]
struct LocateQuoteRequest {
    markdown: String,
    selector: TextQuoteSelector,
}

#[derive(Deserialize)]
struct RenderTemplateRequest {
    template: String,
    context: TemplateContext,
}

/// Computes an atomic cross-paragraph capture plan (source edits + target note merge).
#[wasm_bindgen]
pub fn plan_capture_json(request_json: &str) -> String {
    let req: CaptureRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    match plan_capture(&req) {
        Ok(plan) => ok_json(plan),
        Err(err) => margin_error_to_json(err),
    }
}

/// Computes cross-paragraph `==...==` highlight edits without modifying any target note.
#[wasm_bindgen]
pub fn plan_highlight_only_json(request_json: &str) -> String {
    let req: HighlightOnlyRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    match plan_highlight_edits(
        &req.source_markdown,
        &req.source_path,
        req.selection_start_utf16,
        req.selection_end_utf16,
        req.anchor_mode,
    ) {
        Ok(plan) => ok_json(plan),
        Err(err) => margin_error_to_json(err),
    }
}

/// Resolves a W3C TextQuoteSelector back to exact UTF-16 character offsets in raw Markdown.
#[wasm_bindgen]
pub fn locate_quote_json(request_json: &str) -> String {
    let req: LocateQuoteRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    ok_json(locate_quote_in_markdown(&req.markdown, &req.selector))
}

/// Renders an excerpt template preview (used in the Settings UI).
#[wasm_bindgen]
pub fn render_template_preview_json(request_json: &str) -> String {
    let req: RenderTemplateRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    ok_json(render_excerpt_template(&req.template, &req.context))
}

/// Extracts all highlights from a Markdown document (foundation for V2 sync).
#[wasm_bindgen]
pub fn extract_highlights_json(markdown: &str) -> String {
    ok_json(extract_highlights(markdown))
}
