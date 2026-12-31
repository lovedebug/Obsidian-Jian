pub mod anchor;
pub mod annotation;
pub mod block_id;
pub mod daily_note;
pub mod dedup;
pub mod highlight;
pub mod markdown;
pub mod sync;
pub mod template;

use serde::{Deserialize, Serialize};

use crate::anchor::{build_text_quote, TextQuoteSelector};
use crate::daily_note::merge_excerpt_into_note;
use crate::dedup::content_hash;
use crate::highlight::{plan_highlight_edits, AnchorMode, TextEdit};
use crate::markdown::nearest_heading;
use crate::template::{render_excerpt_template, TemplateContext};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "code", content = "message", rename_all = "snake_case")]
pub enum JianError {
    EmptySelection,
    InsideFrontmatter,
    InsideCodeBlock,
    InvalidRange(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CaptureRequest {
    pub source_markdown: String,
    pub source_path: String,
    pub source_title: String,
    pub vault_name: String,
    pub selection_start_utf16: usize,
    pub selection_end_utf16: usize,
    pub target_markdown: String,
    pub section_heading: String,
    pub excerpt_template: String,
    pub link_alias: String,
    pub anchor_mode: AnchorMode,
    pub include_file_link: bool,
    pub date_str: String,
    pub time_str: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapturePlan {
    pub updated_source_markdown: String,
    pub source_edits: Vec<TextEdit>,
    pub updated_target_markdown: String,
    pub rendered_excerpt: String,
    pub extracted_text: String,
    pub content_hash: String,
    pub nearest_section: Option<String>,
    pub block_id: Option<String>,
    pub quote_selector: Option<TextQuoteSelector>,
    pub added_to_target: bool,
    pub duplicate: bool,
    pub already_highlighted: bool,
}

/// Pure end-to-end capture planner: validates selection, computes cross-paragraph highlights,
/// builds W3C TextQuoteSelector (or optional Block ID), renders the custom excerpt template,
/// and merges idempotently into the target note without touching any I/O.
pub fn plan_capture(req: &CaptureRequest) -> Result<CapturePlan, JianError> {
    let hl = plan_highlight_edits(
        &req.source_markdown,
        &req.source_path,
        req.selection_start_utf16,
        req.selection_end_utf16,
        req.anchor_mode,
    )?;

    let quote_selector = build_text_quote(
        &req.source_markdown,
        hl.selection_start_utf8,
        hl.selection_end_utf8,
    );
    let section = nearest_heading(&req.source_markdown, hl.selection_start_utf8);

    let path_without_ext = strip_md_extension(&req.source_path);
    let alias = if req.link_alias.trim().is_empty() {
        "Source"
    } else {
        req.link_alias.trim()
    };

    let file_link = format!("[[{path_without_ext}|{}]]", req.source_title);
    let excerpt_uri = build_jian_protocol_uri(
        &req.vault_name,
        &req.source_path,
        quote_selector.as_ref(),
        section.as_deref(),
    );
    let excerpt_link = format!("[{alias}](<{excerpt_uri}>)");

    let source_link = match req.anchor_mode {
        AnchorMode::BlockId => {
            if let Some(ref id) = hl.block_id {
                format!("[[{path_without_ext}#^{id}|{alias}]]")
            } else {
                file_link.clone()
            }
        }
        AnchorMode::TextQuote => {
            if req.include_file_link {
                format!("{file_link} · {excerpt_link}")
            } else {
                excerpt_link.clone()
            }
        }
    };

    let tpl_ctx = TemplateContext {
        content: hl.extracted_text.clone(),
        source_link,
        file_link,
        excerpt_link,
        title: req.source_title.clone(),
        section: section.clone().unwrap_or_default(),
        block_id: hl
            .block_id
            .as_ref()
            .map(|id| format!("^{id}"))
            .unwrap_or_default(),
        date: req.date_str.clone(),
        time: req.time_str.clone(),
    };

    let rendered_excerpt = render_excerpt_template(&req.excerpt_template, &tpl_ctx);

    let merge = merge_excerpt_into_note(
        &req.target_markdown,
        &req.section_heading,
        &req.source_title,
        &rendered_excerpt,
        &hl.extracted_text,
    );

    let hash = content_hash(&hl.extracted_text);

    Ok(CapturePlan {
        updated_source_markdown: hl.updated_markdown,
        source_edits: hl.edits,
        updated_target_markdown: merge.content,
        rendered_excerpt,
        extracted_text: hl.extracted_text,
        content_hash: hash,
        nearest_section: section,
        block_id: hl.block_id,
        quote_selector,
        added_to_target: merge.added,
        duplicate: merge.duplicate,
        already_highlighted: hl.already_highlighted,
    })
}

pub fn strip_md_extension(path: &str) -> &str {
    path.strip_suffix(".md")
        .or_else(|| path.strip_suffix(".MD"))
        .unwrap_or(path)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedJianUri {
    pub vault: Option<String>,
    pub file: String,
    pub section: Option<String>,
    pub quote: Option<TextQuoteSelector>,
    pub sid: Option<String>,
    pub eid: Option<String>,
}

/// Builds a strictly percent-encoded `obsidian://jian?...` URI carrying the vault,
/// source file path, optional nearest heading, and W3C TextQuoteSelector payload.
pub fn build_jian_protocol_uri(
    vault_name: &str,
    source_path: &str,
    quote: Option<&TextQuoteSelector>,
    section: Option<&str>,
) -> String {
    build_jian_protocol_uri_with_ids(vault_name, source_path, quote, section, None, None)
}

/// Builds an `obsidian://jian?...` URI with optional `sid` (selection ID) and `eid` (excerpt ID).
pub fn build_jian_protocol_uri_with_ids(
    vault_name: &str,
    source_path: &str,
    quote: Option<&TextQuoteSelector>,
    section: Option<&str>,
    sid: Option<&str>,
    eid: Option<&str>,
) -> String {
    let mut params = Vec::new();
    if !vault_name.is_empty() {
        params.push(format!("vault={}", percent_encode(vault_name)));
    }
    if let Some(s) = sid.map(str::trim).filter(|s| !s.is_empty()) {
        params.push(format!("sid={}", percent_encode(s)));
    }
    if let Some(e) = eid.map(str::trim).filter(|e| !e.is_empty()) {
        params.push(format!("eid={}", percent_encode(e)));
    }
    params.push(format!("file={}", percent_encode(source_path)));
    if let Some(sec) = section {
        let trimmed = sec.trim();
        if !trimmed.is_empty() {
            params.push(format!("section={}", percent_encode(trimmed)));
        }
    }
    if let Some(q) = quote {
        if let Ok(json) = serde_json::to_string(q) {
            params.push(format!("quote={}", percent_encode(&json)));
        }
    }
    format!("obsidian://jian?{}", params.join("&"))
}

/// Parses an `obsidian://jian?...` URI (with or without surrounding `<...>` angle brackets).
pub fn parse_jian_protocol_uri(uri: &str) -> Option<ParsedJianUri> {
    let trimmed = uri
        .trim()
        .strip_prefix('<')
        .and_then(|s| s.strip_suffix('>'))
        .unwrap_or(uri.trim());

    let query = trimmed
        .strip_prefix("obsidian://jian?")
        .or_else(|| trimmed.strip_prefix("OBSIDIAN://JIAN?"))?;

    let mut vault = None;
    let mut file = None;
    let mut section = None;
    let mut quote = None;
    let mut sid = None;
    let mut eid = None;

    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (raw_k, raw_v) = pair.split_once('=').unwrap_or((pair, ""));
        let key = percent_decode(raw_k)?;
        let val = percent_decode(raw_v)?;
        match key.as_str() {
            "vault" if !val.is_empty() => vault = Some(val),
            "file" if !val.is_empty() => file = Some(val),
            "section" if !val.is_empty() => section = Some(val),
            "sid" if !val.is_empty() => sid = Some(val),
            "eid" if !val.is_empty() => eid = Some(val),
            "quote" if !val.is_empty() => {
                quote = serde_json::from_str::<TextQuoteSelector>(&val).ok();
            }
            _ => {}
        }
    }

    Some(ParsedJianUri {
        vault,
        file: file?,
        section,
        quote,
        sid,
        eid,
    })
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for &b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => {
                out.push('%');
                out.push(HEX_UPPER[(b >> 4) as usize] as char);
                out.push(HEX_UPPER[(b & 0x0f) as usize] as char);
            }
        }
    }
    out
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let hi = hex_val(bytes[i + 1])?;
            let lo = hex_val(bytes[i + 2])?;
            out.push((hi << 4) | lo);
            i += 3;
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

const HEX_UPPER: &[u8; 16] = b"0123456789ABCDEF";

#[cfg(test)]
mod tests {
    use super::*;
    use crate::markdown::utf8_to_utf16_offset;
    use crate::template::DEFAULT_EXCERPT_TEMPLATE;

    #[test]
    fn full_capture_plan_cross_paragraph_text_quote_default() {
        let source = "# AI Agent Architecture\n\n## Core Tools\n\nThe ability to use tools effectively is a fundamental characteristic.\n\nTool orchestration enables multi-step autonomy.\n";
        let start = utf8_to_utf16_offset(source, source.find("The ability").unwrap());
        let end = utf8_to_utf16_offset(source, source.find("autonomy.").unwrap() + "autonomy.".len());

        let req = CaptureRequest {
            source_markdown: source.into(),
            source_path: "Clippings/AI Agent Architecture.md".into(),
            source_title: "AI Agent Architecture".into(),
            vault_name: "MyVault".into(),
            selection_start_utf16: start,
            selection_end_utf16: end,
            target_markdown: "# 2026-12-24\n".into(),
            section_heading: "Reading Highlights".into(),
            excerpt_template: DEFAULT_EXCERPT_TEMPLATE.into(),
            link_alias: "定位原文".into(),
            anchor_mode: AnchorMode::TextQuote,
            include_file_link: true,
            date_str: "2026-12-24".into(),
            time_str: "08:40".into(),
        };

        let plan = plan_capture(&req).unwrap();
        assert!(plan.added_to_target);
        assert!(!plan.duplicate);
        assert_eq!(plan.block_id, None);
        assert_eq!(plan.nearest_section.as_deref(), Some("Core Tools"));
        assert!(plan.updated_source_markdown.contains(
            "==The ability to use tools effectively is a fundamental characteristic.==\n\n==Tool orchestration enables multi-step autonomy.=="
        ));
        assert!(!plan.updated_source_markdown.contains('^'));
        assert!(plan.updated_target_markdown.contains("## Reading Highlights"));
        assert!(plan.updated_target_markdown.contains("### AI Agent Architecture"));
        assert!(plan
            .updated_target_markdown
            .contains("[[Clippings/AI Agent Architecture|AI Agent Architecture]] · [定位原文](<obsidian://jian?"));

        // Running again on the updated notes is strictly idempotent
        let mut req2 = req;
        req2.source_markdown = plan.updated_source_markdown.clone();
        req2.target_markdown = plan.updated_target_markdown.clone();
        let start2 = utf8_to_utf16_offset(
            &req2.source_markdown,
            req2.source_markdown.find("==The ability").unwrap(),
        );
        let end2 = utf8_to_utf16_offset(
            &req2.source_markdown,
            req2.source_markdown.find("autonomy.==").unwrap() + "autonomy.==".len(),
        );
        req2.selection_start_utf16 = start2;
        req2.selection_end_utf16 = end2;

        let plan2 = plan_capture(&req2).unwrap();
        assert!(!plan2.added_to_target);
        assert!(plan2.duplicate);
        assert!(plan2.already_highlighted);
        assert_eq!(plan2.updated_target_markdown, plan.updated_target_markdown);
    }
}
