use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

use jian_core::anchor::{locate_quote_in_markdown, TextQuoteSelector};
use jian_core::annotation::format::{parse_annotation_document, serialize_annotation_document};
use jian_core::annotation::legacy::{find_legacy_excerpt_candidates, patch_legacy_excerpt_uri};
use jian_core::annotation::merge::{detect_duplicate_eids, merge_annotation_documents};
use jian_core::annotation::path::{
    build_annotation_filename, is_protected_annotation_file, validate_annotation_dir,
};
use jian_core::annotation::relocate::relocate_selection_group;
use jian_core::annotation::scoped_dedup::{merge_excerpt_into_note_scoped, ExcerptIdentity};
use jian_core::annotation::selection::{plan_remove_highlight_edits, resolve_annotation_selection};
use jian_core::annotation::{
    AnnotationDocument, AnnotationParseError, PathError, SelectionGroup,
};
use jian_core::highlight::{plan_highlight_edits, AnchorMode};
use jian_core::sync::extract_highlights;
use jian_core::template::{render_excerpt_template, TemplateContext};
use jian_core::{
    build_jian_protocol_uri_with_ids, parse_jian_protocol_uri, plan_capture, CaptureRequest,
    JianError,
};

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

fn jian_error_to_json(err: JianError) -> String {
    match err {
        JianError::EmptySelection => err_json("empty_selection", "Please select text to capture."),
        JianError::InsideFrontmatter => err_json(
            "inside_frontmatter",
            "Cannot highlight or capture inside YAML frontmatter.",
        ),
        JianError::InsideCodeBlock => err_json(
            "inside_code_block",
            "Cannot highlight inside a fenced code block.",
        ),
        JianError::InvalidRange(msg) => err_json("invalid_range", msg),
    }
}

fn annotation_error_to_json(err: AnnotationParseError) -> String {
    match err {
        AnnotationParseError::NotJianAnnotationFile => {
            err_json("not_jian_annotation_file", "Not a Jian annotation file.")
        }
        AnnotationParseError::UnsupportedVersion(v) => err_json(
            "unsupported_version",
            format!("Unsupported jian_annotation_version: {v}"),
        ),
        AnnotationParseError::CorruptSyntax { line, message } => {
            err_json("corrupt_syntax", format!("Line {line}: {message}"))
        }
        AnnotationParseError::InvalidDocument(msg) => err_json("invalid_document", msg),
    }
}

fn path_error_to_json(err: PathError) -> String {
    match err {
        PathError::EmptyPath => err_json("empty_path", "Annotation directory cannot be empty."),
        PathError::AbsolutePath(p) => {
            err_json("absolute_path", format!("Absolute path is not allowed: {p}"))
        }
        PathError::ParentTraversal(p) => err_json(
            "parent_traversal",
            format!("Parent directory traversal is not allowed: {p}"),
        ),
        PathError::HiddenSegment(seg) => err_json(
            "hidden_segment",
            format!("Hidden dot-prefixed directory is not allowed: {seg}"),
        ),
        PathError::InvalidSourceTag(tag) => {
            err_json("invalid_source_tag", format!("Invalid source_tag: {tag}"))
        }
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

#[derive(Deserialize)]
struct MergeAnnotationDocsRequest {
    primary: AnnotationDocument,
    secondary: AnnotationDocument,
}

#[derive(Deserialize)]
struct BuildJianUriRequest {
    vault_name: String,
    source_path: String,
    quote: Option<TextQuoteSelector>,
    section: Option<String>,
    sid: Option<String>,
    eid: Option<String>,
}

#[derive(Deserialize)]
struct ValidateAnnotationPathRequest {
    annotation_dir: String,
    #[serde(default)]
    file_path: Option<String>,
    #[serde(default)]
    source_path: Option<String>,
    #[serde(default)]
    source_tag: Option<String>,
}

#[derive(Serialize)]
struct ValidateAnnotationPathResponse {
    normalized_dir: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    is_protected: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    filename: Option<String>,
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
        Err(err) => jian_error_to_json(err),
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
        Err(err) => jian_error_to_json(err),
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

/// Parses a `*.jian.md` annotation document.
#[wasm_bindgen]
pub fn parse_annotation_doc_json(markdown: &str) -> String {
    match parse_annotation_document(markdown) {
        Ok(doc) => ok_json(doc),
        Err(err) => annotation_error_to_json(err),
    }
}

/// Serializes an `AnnotationDocument` into human-readable `*.jian.md` Markdown.
#[wasm_bindgen]
pub fn serialize_annotation_doc_json(doc_json: &str) -> String {
    let doc: AnnotationDocument = match serde_json::from_str(doc_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    match serialize_annotation_document(&doc) {
        Ok(md) => ok_json(md),
        Err(err) => annotation_error_to_json(err),
    }
}

/// Merges two `AnnotationDocument` files sharing the same `source_path` without losing text.
#[wasm_bindgen]
pub fn merge_annotation_docs_json(request_json: &str) -> String {
    let req: MergeAnnotationDocsRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    match merge_annotation_documents(&req.primary, &req.secondary) {
        Ok(res) => ok_json(res),
        Err(err) => annotation_error_to_json(err),
    }
}

/// Detects duplicate `eid` occurrences across a list of `AnnotationDocument`s.
#[wasm_bindgen]
pub fn detect_duplicate_eids_json(docs_json: &str) -> String {
    let docs: Vec<AnnotationDocument> = match serde_json::from_str(docs_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    ok_json(detect_duplicate_eids(&docs))
}

/// Builds an `obsidian://jian?...` URI carrying optional `sid` and `eid`.
#[wasm_bindgen]
pub fn build_jian_uri_json(request_json: &str) -> String {
    let req: BuildJianUriRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    ok_json(build_jian_protocol_uri_with_ids(
        &req.vault_name,
        &req.source_path,
        req.quote.as_ref(),
        req.section.as_deref(),
        req.sid.as_deref(),
        req.eid.as_deref(),
    ))
}

/// Parses an `obsidian://jian?...` URI into structured fields including `sid` and `eid`.
#[wasm_bindgen]
pub fn parse_jian_uri_json(uri: &str) -> String {
    ok_json(parse_jian_protocol_uri(uri))
}

/// Validates an annotation directory, checks anti-nesting protection, and optionally builds a flat filename.
#[wasm_bindgen]
pub fn validate_annotation_path_json(request_json: &str) -> String {
    let req: ValidateAnnotationPathRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    let normalized_dir = match validate_annotation_dir(&req.annotation_dir) {
        Ok(d) => d,
        Err(err) => return path_error_to_json(err),
    };
    let is_protected = req
        .file_path
        .as_deref()
        .map(|p| is_protected_annotation_file(p, &normalized_dir));
    let filename = match (req.source_path.as_deref(), req.source_tag.as_deref()) {
        (Some(sp), Some(tag)) => match build_annotation_filename(sp, tag) {
            Ok(name) => Some(name),
            Err(err) => return path_error_to_json(err),
        },
        _ => None,
    };
    ok_json(ValidateAnnotationPathResponse {
        normalized_dir,
        is_protected,
        filename,
    })
}

#[derive(Deserialize)]
struct RelocateGroupRequest {
    source_markdown: String,
    group: SelectionGroup,
}

#[derive(Deserialize)]
struct ResolveSelectionRequest {
    source_markdown: String,
    source_path: String,
    selection_start_utf16: usize,
    selection_end_utf16: usize,
    #[serde(default)]
    existing_groups: Vec<SelectionGroup>,
}

#[derive(Deserialize)]
struct RemoveHighlightRequest {
    source_markdown: String,
    selection_start_utf16: usize,
    selection_end_utf16: usize,
}

#[derive(Deserialize)]
struct MergeExcerptScopedRequest {
    note_content: String,
    section_heading: String,
    article_heading: String,
    rendered_excerpt: String,
    raw_excerpt: String,
    identity: ExcerptIdentity,
}

#[derive(Deserialize)]
struct FindLegacyCandidatesRequest {
    target_markdown: String,
    indexed_docs: Vec<AnnotationDocument>,
}

#[derive(Deserialize)]
struct PatchLegacyUriRequest {
    target_markdown: String,
    link_start_utf16: usize,
    link_end_utf16: usize,
    sid: String,
    eid: String,
}

#[derive(Deserialize)]
struct RelocateGroupsBatchRequest {
    source_markdown: String,
    #[serde(default)]
    groups: Vec<SelectionGroup>,
}

/// Strictly relocates an annotation SelectionGroup in source Markdown (exact, rewritten, ambiguous, or unmatched).
#[wasm_bindgen]
pub fn relocate_annotation_group_json(request_json: &str) -> String {
    let req: RelocateGroupRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    ok_json(relocate_selection_group(&req.source_markdown, &req.group))
}

/// Relocates a batch of SelectionGroups against one source Markdown, projecting once.
#[wasm_bindgen]
pub fn relocate_annotation_groups_batch_json(request_json: &str) -> String {
    let req: RelocateGroupsBatchRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    ok_json(jian_core::annotation::relocate::relocate_selection_groups_batch(
        &req.source_markdown,
        &req.groups,
    ))
}

/// Resolves a selection against existing annotation groups and native highlights (AC-15).
#[wasm_bindgen]
pub fn resolve_annotation_selection_json(request_json: &str) -> String {
    let req: ResolveSelectionRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    match resolve_annotation_selection(
        &req.source_markdown,
        &req.source_path,
        req.selection_start_utf16,
        req.selection_end_utf16,
        &req.existing_groups,
    ) {
        Ok(res) => ok_json(res),
        Err(err) => jian_error_to_json(err),
    }
}

/// Computes minimal UTF-16 edits to strip `==...==` highlight markers while preserving text (AC-12).
#[wasm_bindgen]
pub fn plan_remove_highlight_json(request_json: &str) -> String {
    let req: RemoveHighlightRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    match plan_remove_highlight_edits(
        &req.source_markdown,
        req.selection_start_utf16,
        req.selection_end_utf16,
    ) {
        Ok(edits) => ok_json(edits),
        Err(err) => jian_error_to_json(err),
    }
}

/// Merges a rendered excerpt into a target note using per-excerpt `source_path + sid` / `eid` deduplication (AC-08).
#[wasm_bindgen]
pub fn merge_excerpt_scoped_json(request_json: &str) -> String {
    let req: MergeExcerptScopedRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    ok_json(merge_excerpt_into_note_scoped(
        &req.note_content,
        &req.section_heading,
        &req.article_heading,
        &req.rendered_excerpt,
        &req.raw_excerpt,
        &req.identity,
    ))
}

/// Scans an opened note for unambiguous V1 legacy `obsidian://jian` links matching indexed annotations.
#[wasm_bindgen]
pub fn find_legacy_excerpt_candidates_json(request_json: &str) -> String {
    let req: FindLegacyCandidatesRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    ok_json(find_legacy_excerpt_candidates(
        &req.target_markdown,
        &req.indexed_docs,
    ))
}

/// Computes a surgical UTF-16 edit to upgrade a legacy `obsidian://jian` link with `sid` and `eid`.
#[wasm_bindgen]
pub fn patch_legacy_excerpt_uri_json(request_json: &str) -> String {
    let req: PatchLegacyUriRequest = match serde_json::from_str(request_json) {
        Ok(v) => v,
        Err(e) => return err_json("invalid_request", e.to_string()),
    };
    match patch_legacy_excerpt_uri(
        &req.target_markdown,
        req.link_start_utf16,
        req.link_end_utf16,
        &req.sid,
        &req.eid,
    ) {
        Ok(edit) => ok_json(edit),
        Err(err) => annotation_error_to_json(err),
    }
}
