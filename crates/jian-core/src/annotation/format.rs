use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::annotation::path::normalize_vault_path;
use crate::annotation::{
    is_valid_eid, is_valid_note_id, is_valid_sid, is_valid_source_tag, AnnotationDocument,
    AnnotationNote, AnnotationParseError, ExcerptRef, SelectionGroup, ANNOTATION_PROTOCOL_VERSION,
};
use crate::strip_md_extension;

const ANCHOR_COMMENT_PREFIX: &str = "<!-- jian:anchor ";
const NOTE_COMMENT_PREFIX: &str = "<!-- jian:note ";
const COMMENT_SUFFIX: &str = " -->";
const MAX_HEADING_SUMMARY_CHARS: usize = 24;

#[derive(Debug, Serialize, Deserialize)]
struct AnchorCommentPayload {
    sid: String,
    #[serde(default)]
    prefix: String,
    #[serde(default)]
    suffix: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    excerpts: Vec<ExcerptRef>,
    #[serde(default, skip_serializing_if = "is_false")]
    orphaned: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    archived: bool,
}

#[derive(Debug, Serialize, Deserialize)]
struct NoteCommentPayload {
    id: String,
    created: String,
    updated: String,
}

fn is_false(b: &bool) -> bool {
    !*b
}

/// Escapes `-->` inside serialized JSON so an HTML comment can never be prematurely closed.
fn encode_json_for_html_comment<T: Serialize>(value: &T) -> Result<String, AnnotationParseError> {
    let raw = serde_json::to_string(value)
        .map_err(|e| AnnotationParseError::InvalidDocument(e.to_string()))?;
    Ok(raw.replace("-->", r"\u002d\u002d>"))
}

fn format_heading_summary(exact: &str) -> String {
    let first_non_empty = exact
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("选段");
    let single_line = first_non_empty.replace('\t', " ");
    let chars: Vec<char> = single_line.chars().collect();
    if chars.len() <= MAX_HEADING_SUMMARY_CHARS {
        single_line
    } else {
        let mut s: String = chars.into_iter().take(MAX_HEADING_SUMMARY_CHARS).collect();
        s.push('…');
        s
    }
}

fn format_note_heading_time(created: &str) -> String {
    // Turn ISO-8601 `2026-12-30T10:15:00+09:00` into readable `2026-12-30 10:15`.
    let trimmed = created.trim();
    if trimmed.len() >= 16 && (trimmed.as_bytes()[10] == b'T' || trimmed.as_bytes()[10] == b' ') {
        return format!("{} {}", &trimmed[..10], &trimmed[11..16]);
    }
    if trimmed.is_empty() {
        "批注".to_string()
    } else {
        trimmed.to_string()
    }
}

fn default_source_title(source_path: &str) -> String {
    let norm = normalize_vault_path(source_path);
    let basename = norm.rsplit('/').next().unwrap_or(&norm);
    strip_md_extension(basename).to_string()
}

/// Serializes an `AnnotationDocument` into human-readable Markdown with hidden JSON metadata comments.
pub fn serialize_annotation_document(
    doc: &AnnotationDocument,
) -> Result<String, AnnotationParseError> {
    if doc.version != ANNOTATION_PROTOCOL_VERSION {
        return Err(AnnotationParseError::UnsupportedVersion(doc.version));
    }
    let norm_source_path = normalize_vault_path(&doc.source_path);
    if norm_source_path.is_empty() {
        return Err(AnnotationParseError::InvalidDocument(
            "source_path cannot be empty".into(),
        ));
    }
    if !is_valid_source_tag(&doc.source_tag) {
        return Err(AnnotationParseError::InvalidDocument(format!(
            "invalid source_tag '{}'",
            doc.source_tag
        )));
    }

    let mut seen_sids = HashSet::new();
    for group in &doc.groups {
        if !is_valid_sid(&group.sid) {
            return Err(AnnotationParseError::InvalidDocument(format!(
                "invalid sid '{}'",
                group.sid
            )));
        }
        if !seen_sids.insert(group.sid.as_str()) {
            return Err(AnnotationParseError::InvalidDocument(format!(
                "duplicate sid '{}' in document",
                group.sid
            )));
        }
        for ex in &group.excerpts {
            if !is_valid_eid(&ex.eid) {
                return Err(AnnotationParseError::InvalidDocument(format!(
                    "invalid eid '{}'",
                    ex.eid
                )));
            }
        }
        let mut seen_note_ids = HashSet::new();
        for note in &group.notes {
            if !is_valid_note_id(&note.id) {
                return Err(AnnotationParseError::InvalidDocument(format!(
                    "invalid note id '{}'",
                    note.id
                )));
            }
            if !seen_note_ids.insert(note.id.as_str()) {
                return Err(AnnotationParseError::InvalidDocument(format!(
                    "duplicate note id '{}' in group '{}'",
                    note.id, group.sid
                )));
            }
        }
    }

    let title = if doc.source_title.trim().is_empty() {
        default_source_title(&norm_source_path)
    } else {
        doc.source_title.trim().to_string()
    };
    let link_target = strip_md_extension(&norm_source_path);

    let mut out = String::new();
    out.push_str("---\n");
    out.push_str(&format!("jian_annotation_version: {}\n", doc.version));
    out.push_str(&format!(
        "source_path: {}\n",
        yaml_scalar(&norm_source_path)
    ));
    out.push_str(&format!("source_tag: {}\n", doc.source_tag));
    out.push_str("---\n\n");
    out.push_str(&format!("# 批注 · [[{link_target}|{title}]]\n"));

    for group in &doc.groups {
        out.push('\n');
        out.push_str(&format!("## {}\n", format_heading_summary(&group.exact)));
        let anchor_payload = AnchorCommentPayload {
            sid: group.sid.clone(),
            prefix: group.prefix.clone(),
            suffix: group.suffix.clone(),
            excerpts: group.excerpts.clone(),
            orphaned: group.orphaned,
            archived: group.archived,
        };
        let anchor_json = encode_json_for_html_comment(&anchor_payload)?;
        out.push_str(&format!(
            "{ANCHOR_COMMENT_PREFIX}{anchor_json}{COMMENT_SUFFIX}\n"
        ));

        // Render multi-line quote cleanly
        for line in group.exact.split('\n') {
            if line.is_empty() {
                out.push_str(">\n");
            } else {
                out.push_str(&format!("> {line}\n"));
            }
        }

        for note in &group.notes {
            out.push('\n');
            out.push_str(&format!("### {}\n", format_note_heading_time(&note.created)));
            let note_payload = NoteCommentPayload {
                id: note.id.clone(),
                created: note.created.clone(),
                updated: note.updated.clone(),
            };
            let note_json = encode_json_for_html_comment(&note_payload)?;
            out.push_str(&format!(
                "{NOTE_COMMENT_PREFIX}{note_json}{COMMENT_SUFFIX}\n"
            ));
            let trimmed_end = note.body.trim_end_matches(&['\r', '\n'][..]);
            if !trimmed_end.is_empty() {
                out.push_str(trimmed_end);
                out.push('\n');
            }
        }
    }

    Ok(out)
}

fn yaml_scalar(value: &str) -> String {
    let needs_quote = value.is_empty()
        || value.starts_with(' ')
        || value.ends_with(' ')
        || value.contains(':')
        || value.contains('#')
        || value.contains('"')
        || value.contains('\'')
        || value.contains('\n');
    if needs_quote {
        serde_json::to_string(value).unwrap_or_else(|_| format!("\"{value}\""))
    } else {
        value.to_string()
    }
}

fn unquote_yaml_scalar(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.starts_with('"') && trimmed.ends_with('"') && trimmed.len() >= 2 {
        if let Ok(parsed) = serde_json::from_str::<String>(trimmed) {
            return parsed;
        }
    }
    if trimmed.starts_with('\'') && trimmed.ends_with('\'') && trimmed.len() >= 2 {
        return trimmed[1..trimmed.len() - 1].replace("''", "'");
    }
    trimmed.to_string()
}

/// Parses a `*.jian.md` file into a structured `AnnotationDocument`.
/// Non-Jian files return `NotJianAnnotationFile`; malformed metadata returns `CorruptSyntax`.
pub fn parse_annotation_document(markdown: &str) -> Result<AnnotationDocument, AnnotationParseError> {
    let stripped = markdown.strip_prefix('\u{feff}').unwrap_or(markdown);
    let normalized = stripped.replace("\r\n", "\n");
    let lines: Vec<&str> = normalized.split('\n').collect();

    // 1. Parse YAML frontmatter
    if lines.first().map(|l| l.trim()) != Some("---") {
        return Err(AnnotationParseError::NotJianAnnotationFile);
    }

    let mut fm_end_line: Option<usize> = None;
    let mut version: Option<u32> = None;
    let mut source_path: Option<String> = None;
    let mut source_tag: Option<String> = None;

    for (idx, line) in lines.iter().enumerate().skip(1) {
        let trimmed = line.trim();
        if trimmed == "---" {
            fm_end_line = Some(idx);
            break;
        }
        if let Some((key, val)) = trimmed.split_once(':') {
            let k = key.trim();
            let v = unquote_yaml_scalar(val);
            match k {
                "jian_annotation_version" => {
                    let parsed_v = v.parse::<u32>().map_err(|_| {
                        AnnotationParseError::CorruptSyntax {
                            line: idx + 1,
                            message: format!("invalid jian_annotation_version '{v}'"),
                        }
                    })?;
                    version = Some(parsed_v);
                }
                "source_path" => source_path = Some(normalize_vault_path(&v)),
                "source_tag" => source_tag = Some(v),
                _ => {}
            }
        }
    }

    let fm_end = fm_end_line.ok_or(AnnotationParseError::NotJianAnnotationFile)?;
    let ver = version.ok_or(AnnotationParseError::NotJianAnnotationFile)?;
    if ver != ANNOTATION_PROTOCOL_VERSION {
        return Err(AnnotationParseError::UnsupportedVersion(ver));
    }

    let src_path = source_path
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AnnotationParseError::CorruptSyntax {
            line: 1,
            message: "missing required frontmatter field 'source_path'".into(),
        })?;
    let src_tag = source_tag
        .filter(|t| is_valid_source_tag(t))
        .ok_or_else(|| AnnotationParseError::CorruptSyntax {
            line: 1,
            message: "missing or invalid frontmatter field 'source_tag'".into(),
        })?;

    // 2. Scan body with fenced code block awareness
    let mut source_title = default_source_title(&src_path);
    let mut groups: Vec<SelectionGroup> = Vec::new();

    enum State {
        Preamble,
        InGroupHeader,
        InNoteBody,
    }

    let mut state = State::Preamble;
    let mut current_group: Option<SelectionGroup> = None;
    let mut current_quote_lines: Vec<String> = Vec::new();
    let mut has_anchor_comment = false;

    let mut current_note_meta: Option<NoteCommentPayload> = None;
    let mut current_note_body_lines: Vec<String> = Vec::new();

    let mut active_fence: Option<(char, usize)> = None;

    let flush_note = |group: &mut SelectionGroup,
                      meta_slot: &mut Option<NoteCommentPayload>,
                      body_lines: &mut Vec<String>| {
        if let Some(meta) = meta_slot.take() {
            // Trim leading/trailing empty lines introduced by Markdown spacing
            while body_lines.last().map(|l| l.is_empty()).unwrap_or(false) {
                body_lines.pop();
            }
            let body = body_lines.join("\n");
            body_lines.clear();
            group.notes.push(AnnotationNote {
                id: meta.id,
                created: meta.created,
                updated: meta.updated,
                body,
            });
        } else {
            body_lines.clear();
        }
    };

    let flush_group = |groups: &mut Vec<SelectionGroup>,
                       group_slot: &mut Option<SelectionGroup>,
                       quote_lines: &mut Vec<String>,
                       meta_slot: &mut Option<NoteCommentPayload>,
                       body_lines: &mut Vec<String>,
                       anchor_seen: &mut bool,
                       line_no: usize|
     -> Result<(), AnnotationParseError> {
        if let Some(mut g) = group_slot.take() {
            if !*anchor_seen {
                return Err(AnnotationParseError::CorruptSyntax {
                    line: line_no,
                    message: "selection group missing <!-- jian:anchor ... --> metadata".into(),
                });
            }
            flush_note(&mut g, meta_slot, body_lines);
            g.exact = quote_lines.join("\n");
            quote_lines.clear();
            *anchor_seen = false;
            groups.push(g);
        }
        Ok(())
    };

    for (idx, &raw_line) in lines.iter().enumerate().skip(fm_end + 1) {
        let line_no = idx + 1;

        // Track fenced code blocks inside note bodies
        if matches!(state, State::InNoteBody) {
            if let Some((fence_ch, fence_len)) = active_fence {
                current_note_body_lines.push(raw_line.to_string());
                if is_closing_fence(raw_line, fence_ch, fence_len) {
                    active_fence = None;
                }
                continue;
            } else if let Some(opening) = detect_opening_fence(raw_line) {
                active_fence = Some(opening);
                current_note_body_lines.push(raw_line.to_string());
                continue;
            }
        }

        // Top-level H1 title (`# 批注 · [[...|title]]`)
        if matches!(state, State::Preamble) && raw_line.starts_with("# ") {
            if let Some(extracted) = extract_title_from_h1(raw_line) {
                source_title = extracted;
            }
            continue;
        }

        // New selection group (`## ...`)
        if raw_line.starts_with("## ") {
            flush_group(
                &mut groups,
                &mut current_group,
                &mut current_quote_lines,
                &mut current_note_meta,
                &mut current_note_body_lines,
                &mut has_anchor_comment,
                line_no,
            )?;
            current_group = Some(SelectionGroup {
                sid: String::new(),
                exact: String::new(),
                prefix: String::new(),
                suffix: String::new(),
                excerpts: Vec::new(),
                orphaned: false,
                archived: false,
                notes: Vec::new(),
            });
            state = State::InGroupHeader;
            continue;
        }

        // New note (`### ...`)
        if raw_line.starts_with("### ") {
            if let Some(ref mut g) = current_group {
                if !has_anchor_comment {
                    return Err(AnnotationParseError::CorruptSyntax {
                        line: line_no,
                        message: "note started before <!-- jian:anchor ... --> metadata".into(),
                    });
                }
                flush_note(g, &mut current_note_meta, &mut current_note_body_lines);
                state = State::InNoteBody;
                continue;
            }
        }

        match state {
            State::Preamble => {}
            State::InGroupHeader => {
                let trimmed = raw_line.trim();
                if let Some(json_str) = extract_comment_json(trimmed, ANCHOR_COMMENT_PREFIX) {
                    let payload: AnchorCommentPayload =
                        serde_json::from_str(json_str).map_err(|e| {
                            AnnotationParseError::CorruptSyntax {
                                line: line_no,
                                message: format!("invalid jian:anchor JSON: {e}"),
                            }
                        })?;
                    if !is_valid_sid(&payload.sid) {
                        return Err(AnnotationParseError::CorruptSyntax {
                            line: line_no,
                            message: format!("invalid sid '{}'", payload.sid),
                        });
                    }
                    if let Some(ref mut g) = current_group {
                        g.sid = payload.sid;
                        g.prefix = payload.prefix;
                        g.suffix = payload.suffix;
                        g.excerpts = payload.excerpts;
                        g.orphaned = payload.orphaned;
                        g.archived = payload.archived;
                        has_anchor_comment = true;
                    }
                } else if let Some(rest) = raw_line.strip_prefix("> ") {
                    current_quote_lines.push(rest.to_string());
                } else if raw_line == ">" {
                    current_quote_lines.push(String::new());
                }
            }
            State::InNoteBody => {
                let trimmed = raw_line.trim();
                if current_note_meta.is_none() {
                    if let Some(json_str) = extract_comment_json(trimmed, NOTE_COMMENT_PREFIX) {
                        let payload: NoteCommentPayload =
                            serde_json::from_str(json_str).map_err(|e| {
                                AnnotationParseError::CorruptSyntax {
                                    line: line_no,
                                    message: format!("invalid jian:note JSON: {e}"),
                                }
                            })?;
                        if !is_valid_note_id(&payload.id) {
                            return Err(AnnotationParseError::CorruptSyntax {
                                line: line_no,
                                message: format!("invalid note id '{}'", payload.id),
                            });
                        }
                        current_note_meta = Some(payload);
                        continue;
                    } else if !trimmed.is_empty() {
                        return Err(AnnotationParseError::CorruptSyntax {
                            line: line_no,
                            message: "note missing <!-- jian:note ... --> metadata".into(),
                        });
                    }
                } else {
                    current_note_body_lines.push(raw_line.to_string());
                }
            }
        }
    }

    // Flush final group
    flush_group(
        &mut groups,
        &mut current_group,
        &mut current_quote_lines,
        &mut current_note_meta,
        &mut current_note_body_lines,
        &mut has_anchor_comment,
        lines.len(),
    )?;

    Ok(AnnotationDocument {
        version: ver,
        source_path: src_path,
        source_tag: src_tag,
        source_title,
        groups,
    })
}

fn extract_comment_json<'a>(trimmed_line: &'a str, prefix: &str) -> Option<&'a str> {
    let rest = trimmed_line.strip_prefix(prefix)?;
    rest.strip_suffix(COMMENT_SUFFIX)
}

fn extract_title_from_h1(line: &str) -> Option<String> {
    let start = line.find("[[")? + 2;
    let end = line[start..].find("]]")? + start;
    let inner = &line[start..end];
    if let Some((_, alias)) = inner.split_once('|') {
        let trimmed = alias.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    None
}

fn detect_opening_fence(line: &str) -> Option<(char, usize)> {
    let trimmed = line.trim_start();
    let first = trimmed.chars().next()?;
    if first != '`' && first != '~' {
        return None;
    }
    let count = trimmed.chars().take_while(|&c| c == first).count();
    if count >= 3 {
        Some((first, count))
    } else {
        None
    }
}

fn is_closing_fence(line: &str, fence_ch: char, min_len: usize) -> bool {
    let trimmed = line.trim();
    let count = trimmed.chars().take_while(|&c| c == fence_ch).count();
    count >= min_len && trimmed.chars().all(|c| c == fence_ch)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_complex_multiline_markdown_and_special_chars() {
        let doc = AnnotationDocument {
            version: ANNOTATION_PROTOCOL_VERSION,
            source_path: "阅读/深度工作.md".into(),
            source_tag: "k7m2".into(),
            source_title: "深度工作".into(),
            groups: vec![SelectionGroup {
                sid: "s-261230-k7m2a".into(),
                exact: "深度工作需要刻意练习。\n\n否则难以持续产出。".into(),
                prefix: "第一章 | 注释测试 --> 前文".into(),
                suffix: "后文, 包含 @ 与 \"引号\"".into(),
                excerpts: vec![ExcerptRef {
                    eid: "e-261230-9p4xm".into(),
                    target_path: "日记/2026-12-30, 周三.md".into(),
                    snapshot_hint: Some("深度工作需要刻意练习".into()),
                }],
                orphaned: false,
                archived: false,
                notes: vec![AnnotationNote {
                    id: "n-261230-3q8vn".into(),
                    created: "2026-12-30T10:15:00+09:00".into(),
                    updated: "2026-12-30T10:20:00+09:00".into(),
                    body: "第一段想法。\n\n- 要点 1\n- 要点 2\n\n```ts\n## 伪选段标题\n### 伪批注标题\nconst arrow = \"-->\";\n```"
                        .into(),
                }],
            }],
        };

        let serialized = serialize_annotation_document(&doc).unwrap();
        // Readable title & hidden JSON without raw `-->` inside the comment payload
        assert!(serialized.contains("# 批注 · [[阅读/深度工作|深度工作]]"));
        assert!(serialized.contains("## 深度工作需要刻意练习。"));
        assert!(serialized.contains(r"\u002d\u002d>"));

        let parsed = parse_annotation_document(&serialized).unwrap();
        assert_eq!(parsed, doc);
    }

    #[test]
    fn rejects_non_jian_and_unsupported_or_corrupt_files() {
        assert_eq!(
            parse_annotation_document("# Just a normal note\n\nHello world."),
            Err(AnnotationParseError::NotJianAnnotationFile)
        );
        assert_eq!(
            parse_annotation_document("---\njian_annotation_version: 99\nsource_path: a.md\nsource_tag: k7m2\n---\n"),
            Err(AnnotationParseError::UnsupportedVersion(99))
        );
        let corrupt = "---\njian_annotation_version: 1\nsource_path: a.md\nsource_tag: k7m2\n---\n\n## 标题\n<!-- jian:anchor {bad json} -->\n> 原句\n";
        assert!(matches!(
            parse_annotation_document(corrupt),
            Err(AnnotationParseError::CorruptSyntax { .. })
        ));
    }
}
