use std::collections::HashSet;

use crate::anchor::TextQuoteSelector;
use crate::annotation::path::normalize_vault_path;
use crate::annotation::{
    is_valid_eid, is_valid_note_id, is_valid_sid, is_valid_source_tag, AnnotationDocument,
    AnnotationNote, AnnotationParseError, ExcerptRef, SelectionGroup, ANNOTATION_PROTOCOL_VERSION,
};
use crate::{build_jian_protocol_uri_with_ids, parse_jian_protocol_uri, strip_md_extension};

fn format_note_heading_time(created: &str) -> String {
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

fn build_anchor_uri(source_path: &str, group: &SelectionGroup) -> Result<String, AnnotationParseError> {
    let selector = TextQuoteSelector {
        selector_type: "TextQuoteSelector".to_string(),
        exact: group.exact.clone(),
        prefix: if group.prefix.is_empty() {
            None
        } else {
            Some(group.prefix.clone())
        },
        suffix: if group.suffix.is_empty() {
            None
        } else {
            Some(group.suffix.clone())
        },
    };
    let mut uri = build_jian_protocol_uri_with_ids(
        "",
        source_path,
        Some(&selector),
        None,
        Some(&group.sid),
        None,
    );
    if !group.excerpts.is_empty() {
        let json = serde_json::to_string(&group.excerpts)
            .map_err(|e| AnnotationParseError::InvalidDocument(e.to_string()))?;
        uri.push_str("&excerpts=");
        uri.push_str(&percent_encode(&json));
    }
    if group.orphaned {
        uri.push_str("&orphaned=1");
    }
    if group.archived {
        uri.push_str("&archived=1");
    }
    Ok(uri)
}

fn build_note_meta_uri(source_path: &str, sid: &str, note: &AnnotationNote) -> String {
    format!(
        "obsidian://jian?note={}&file={}&sid={}&c={}&u={}",
        percent_encode(&note.id),
        percent_encode(source_path),
        percent_encode(sid),
        percent_encode(&note.created),
        percent_encode(&note.updated)
    )
}

/// Serializes an `AnnotationDocument` into Scheme A Markdown:
/// `> [!quote] [↗](<obsidian://jian?...>)` callout cards + top-level `###### [time](<...>)` notes.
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

    let mut out = String::new();
    out.push_str("---\n");
    out.push_str(&format!("jian_annotation_version: {}\n", doc.version));
    out.push_str(&format!(
        "source_path: {}\n",
        yaml_scalar(&norm_source_path)
    ));
    out.push_str(&format!("source_tag: {}\n", doc.source_tag));
    out.push_str("---\n");

    for group in &doc.groups {
        out.push('\n');
        let anchor_uri = build_anchor_uri(&norm_source_path, group)?;
        out.push_str(&format!("> [!quote] [↗](<{anchor_uri}>)\n"));

        for line in group.exact.split('\n') {
            if line.is_empty() {
                out.push_str(">\n");
            } else {
                out.push_str(&format!("> {line}\n"));
            }
        }

        for note in &group.notes {
            let time_label = format_note_heading_time(&note.created);
            let note_uri = build_note_meta_uri(&norm_source_path, &group.sid, note);
            out.push_str(&format!("\n###### [{time_label}](<{note_uri}>)\n"));

            let body_trimmed = note.body.trim_end_matches(&['\r', '\n'][..]);
            if !body_trimmed.is_empty() {
                out.push('\n');
                out.push_str(body_trimmed);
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

/// Parses a Scheme A `*.jian.md` file into a structured `AnnotationDocument`.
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

    let source_title = default_source_title(&src_path);
    let mut groups: Vec<SelectionGroup> = Vec::new();
    let mut current_group: Option<SelectionGroup> = None;
    let mut current_quote_lines: Vec<String> = Vec::new();

    struct ActiveNote {
        id: String,
        created: String,
        updated: String,
        skip_leading_blank: bool,
        lines: Vec<String>,
    }

    let mut current_note: Option<ActiveNote> = None;
    let mut active_fence: Option<(char, usize)> = None;

    let flush_note = |group: &mut SelectionGroup, note_slot: &mut Option<ActiveNote>| {
        if let Some(mut n) = note_slot.take() {
            while n.lines.last().map(|l| l.is_empty()).unwrap_or(false) {
                n.lines.pop();
            }
            group.notes.push(AnnotationNote {
                id: n.id,
                created: n.created,
                updated: n.updated,
                body: n.lines.join("\n"),
            });
        }
    };

    let flush_group = |groups: &mut Vec<SelectionGroup>,
                       group_slot: &mut Option<SelectionGroup>,
                       quote_lines: &mut Vec<String>,
                       note_slot: &mut Option<ActiveNote>| {
        if let Some(mut g) = group_slot.take() {
            flush_note(&mut g, note_slot);
            if !quote_lines.is_empty() {
                g.exact = quote_lines.join("\n");
            }
            quote_lines.clear();
            groups.push(g);
        }
    };

    for (idx, &raw_line) in lines.iter().enumerate().skip(fm_end + 1) {
        let line_no = idx + 1;

        // Track fenced code blocks inside note bodies so pseudo-headers inside code are never split
        if let Some(ref mut note) = current_note {
            if let Some((fence_ch, fence_len)) = active_fence {
                note.skip_leading_blank = false;
                note.lines.push(raw_line.to_string());
                if is_closing_fence(raw_line, fence_ch, fence_len) {
                    active_fence = None;
                }
                continue;
            } else if let Some(opening) = detect_opening_fence(raw_line) {
                note.skip_leading_blank = false;
                active_fence = Some(opening);
                note.lines.push(raw_line.to_string());
                continue;
            }
        }

        // Selection group callout header: `> [!quote] [↗](<obsidian://jian?...>)`
        if raw_line.trim_start().starts_with("> [!quote]") {
            flush_group(
                &mut groups,
                &mut current_group,
                &mut current_quote_lines,
                &mut current_note,
            );
            let mut new_group = SelectionGroup {
                sid: String::new(),
                exact: String::new(),
                prefix: String::new(),
                suffix: String::new(),
                excerpts: Vec::new(),
                orphaned: false,
                archived: false,
                notes: Vec::new(),
            };
            apply_anchor_uri_to_group(&mut new_group, raw_line, line_no)?;
            current_group = Some(new_group);
            continue;
        }

        let Some(ref mut group) = current_group else {
            continue;
        };

        // Quote lines before notes begin
        if current_note.is_none() {
            if let Some(rest) = raw_line.strip_prefix("> ") {
                current_quote_lines.push(rest.to_string());
                continue;
            } else if raw_line == ">" {
                current_quote_lines.push(String::new());
                continue;
            }
        }

        // Note header: `###### [YYYY-MM-DD HH:mm](<obsidian://jian?note=...>)`
        if let Some(h6_rest) = raw_line.strip_prefix("###### ") {
            if h6_rest.contains("obsidian://jian?") {
                flush_note(group, &mut current_note);
                let (note_id, created, updated) = parse_note_header_uri(h6_rest, line_no)?;
                current_note = Some(ActiveNote {
                    id: note_id,
                    created,
                    updated,
                    skip_leading_blank: true,
                    lines: Vec::new(),
                });
                continue;
            }
        }

        // Body lines inside current note
        if let Some(ref mut note) = current_note {
            if note.skip_leading_blank {
                note.skip_leading_blank = false;
                if raw_line.trim().is_empty() {
                    continue;
                }
            }
            if raw_line.trim().is_empty() {
                note.lines.push(String::new());
            } else {
                note.lines.push(raw_line.to_string());
            }
        }
    }

    flush_group(
        &mut groups,
        &mut current_group,
        &mut current_quote_lines,
        &mut current_note,
    );

    Ok(AnnotationDocument {
        version: ver,
        source_path: src_path,
        source_tag: src_tag,
        source_title,
        groups,
    })
}

fn apply_anchor_uri_to_group(
    group: &mut SelectionGroup,
    raw_line: &str,
    line_no: usize,
) -> Result<(), AnnotationParseError> {
    let uri = extract_obsidian_jian_uri(raw_line).ok_or_else(|| {
        AnnotationParseError::CorruptSyntax {
            line: line_no,
            message: "selection group missing obsidian://jian anchor URI".into(),
        }
    })?;
    let parsed = parse_jian_protocol_uri(uri).ok_or_else(|| {
        AnnotationParseError::CorruptSyntax {
            line: line_no,
            message: "failed to decode anchor obsidian://jian URI".into(),
        }
    })?;
    let sid = parsed.sid.unwrap_or_default();
    if !is_valid_sid(&sid) {
        return Err(AnnotationParseError::CorruptSyntax {
            line: line_no,
            message: format!("invalid sid '{sid}'"),
        });
    }
    group.sid = sid;
    if let Some(q) = parsed.quote {
        group.exact = q.exact;
        group.prefix = q.prefix.unwrap_or_default();
        group.suffix = q.suffix.unwrap_or_default();
    }
    if let Some(excerpts_json) = extract_query_param(uri, "excerpts") {
        let parsed_excerpts: Vec<ExcerptRef> = serde_json::from_str(&excerpts_json)
            .map_err(|e| AnnotationParseError::CorruptSyntax {
                line: line_no,
                message: format!("invalid excerpts JSON in anchor URI: {e}"),
            })?;
        group.excerpts = parsed_excerpts;
    }
    group.orphaned = extract_query_param(uri, "orphaned").as_deref() == Some("1");
    group.archived = extract_query_param(uri, "archived").as_deref() == Some("1");
    Ok(())
}

fn parse_note_header_uri(
    h6_rest: &str,
    line_no: usize,
) -> Result<(String, String, String), AnnotationParseError> {
    let uri = extract_obsidian_jian_uri(h6_rest).ok_or_else(|| {
        AnnotationParseError::CorruptSyntax {
            line: line_no,
            message: "note header missing obsidian://jian?note=... metadata link".into(),
        }
    })?;
    let note_id = extract_query_param(uri, "note").ok_or_else(|| {
        AnnotationParseError::CorruptSyntax {
            line: line_no,
            message: "note URI missing 'note' id parameter".into(),
        }
    })?;
    if !is_valid_note_id(&note_id) {
        return Err(AnnotationParseError::CorruptSyntax {
            line: line_no,
            message: format!("invalid note id '{note_id}'"),
        });
    }
    let created = extract_query_param(uri, "c").unwrap_or_default();
    let updated = extract_query_param(uri, "u").unwrap_or_else(|| created.clone());
    Ok((note_id, created, updated))
}

fn extract_obsidian_jian_uri(line: &str) -> Option<&str> {
    let start = line.find("obsidian://jian?")?;
    let bytes = line.as_bytes();
    let mut end = start;
    while end < bytes.len() {
        let b = bytes[end];
        if b.is_ascii_whitespace() || matches!(b, b'>' | b')' | b']' | b'"' | b'\'') {
            break;
        }
        end += 1;
    }
    Some(&line[start..end])
}

fn extract_query_param(uri: &str, target_key: &str) -> Option<String> {
    let query = uri.strip_prefix("obsidian://jian?")?;
    for pair in query.split('&') {
        let (k, v) = pair.split_once('=')?;
        if k == target_key {
            return percent_decode(v);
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

fn percent_encode(input: &str) -> String {
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::with_capacity(input.len() * 2);
    for &b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => {
                out.push('%');
                out.push(HEX[(b >> 4) as usize] as char);
                out.push(HEX[(b & 0x0f) as usize] as char);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_callout_and_h6_format_with_lists_and_code_blocks() {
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
                notes: vec![
                    AnnotationNote {
                        id: "n-261230-3q8vn".into(),
                        created: "2026-12-30T10:15:00+09:00".into(),
                        updated: "2026-12-30T10:20:00+09:00".into(),
                        body: "第一段想法。\n\n1. tet\n2. test\n\n```ts\n> [!quote] 伪选段\n###### 伪批注\n```"
                            .into(),
                    },
                    AnnotationNote {
                        id: "n-261230-8k2pq".into(),
                        created: "2026-12-30T11:00:00+09:00".into(),
                        updated: "2026-12-30T11:00:00+09:00".into(),
                        body: "1. 第一条\n2. 第二条".into(),
                    },
                ],
            }],
        };

        let serialized = serialize_annotation_document(&doc).unwrap();
        assert!(!serialized.contains("<!--"));
        assert!(!serialized.contains("## [s-261230-k7m2a]"));
        assert!(!serialized.contains("1. 1."));
        assert!(serialized.contains("> [!quote] [↗](<obsidian://jian?"));
        assert!(serialized.contains("###### [2026-12-30 10:15](<obsidian://jian?note=n-261230-3q8vn"));
        assert!(serialized.contains("\n1. 第一条\n2. 第二条\n"));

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
            parse_annotation_document(
                "---\njian_annotation_version: 99\nsource_path: a.md\nsource_tag: k7m2\n---\n"
            ),
            Err(AnnotationParseError::UnsupportedVersion(99))
        );
        let corrupt = "---\njian_annotation_version: 1\nsource_path: a.md\nsource_tag: k7m2\n---\n\n> [!quote] [↗](<obsidian://jian?sid=bad-sid>)\n> 原句\n";
        assert!(matches!(
            parse_annotation_document(corrupt),
            Err(AnnotationParseError::CorruptSyntax { .. })
        ));
    }
}
