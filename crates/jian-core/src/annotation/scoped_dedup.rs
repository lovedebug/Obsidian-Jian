use serde::{Deserialize, Serialize};

use crate::anchor::normalize_visible_whitespace;
use crate::annotation::path::normalize_vault_path;
use crate::daily_note::MergeResult;
use crate::dedup::normalize_for_dedup;
use crate::markdown::{
    fenced_code_ranges, frontmatter_end_offset, is_offset_in_ranges, parse_atx_heading,
};
use crate::parse_jian_protocol_uri;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExcerptIdentity {
    pub source_path: String,
    #[serde(default)]
    pub sid: Option<String>,
    #[serde(default)]
    pub eid: Option<String>,
    #[serde(default)]
    pub prefix: Option<String>,
    #[serde(default)]
    pub suffix: Option<String>,
}

/// Merges a rendered excerpt into a target note using per-excerpt `source_path + sid` / `eid`
/// deduplication (ADR-0004 approved extension, AC-08).
/// Prevents false duplicates on same-text different-location passages, same-name notes in
/// different folders, and short phrases contained inside longer excerpts.
pub fn merge_excerpt_into_note_scoped(
    note_content: &str,
    section_heading: &str,
    article_heading: &str,
    rendered_excerpt: &str,
    raw_excerpt: &str,
    identity: &ExcerptIdentity,
) -> MergeResult {
    let section_title = section_heading.trim();
    let article_title = article_heading.trim();
    let excerpt_block = rendered_excerpt.trim();

    if excerpt_block.is_empty() {
        return MergeResult {
            content: note_content.to_string(),
            added: false,
            duplicate: false,
        };
    }

    if section_title.is_empty() {
        return merge_within_region_scoped(
            note_content,
            0,
            note_content.len(),
            article_title,
            excerpt_block,
            raw_excerpt,
            identity,
        );
    }

    if let Some((sec_body_start, sec_end)) = find_heading_region(note_content, 2, section_title) {
        merge_within_region_scoped(
            note_content,
            sec_body_start,
            sec_end,
            article_title,
            excerpt_block,
            raw_excerpt,
            identity,
        )
    } else {
        let mut out = note_content.trim_end_matches(&['\r', '\n'][..]).to_string();
        if !out.is_empty() {
            out.push_str("\n\n");
        }
        out.push_str(&format!("## {section_title}\n\n"));
        if !article_title.is_empty() {
            out.push_str(&format!("### {article_title}\n\n"));
        }
        out.push_str(excerpt_block);
        out.push('\n');
        MergeResult {
            content: out,
            added: true,
            duplicate: false,
        }
    }
}

fn merge_within_region_scoped(
    note_content: &str,
    region_start: usize,
    region_end: usize,
    article_title: &str,
    excerpt_block: &str,
    raw_excerpt: &str,
    identity: &ExcerptIdentity,
) -> MergeResult {
    let region = &note_content[region_start..region_end];

    if !article_title.is_empty() {
        if let Some((sub_body_start, sub_end)) =
            find_heading_region_in_slice(region, 3, article_title)
        {
            let sub_slice = &region[sub_body_start..sub_end];
            if is_duplicate_scoped(sub_slice, excerpt_block, raw_excerpt, identity) {
                return MergeResult {
                    content: note_content.to_string(),
                    added: false,
                    duplicate: true,
                };
            }

            let abs_insert_end = region_start + sub_end;
            let before = note_content[..abs_insert_end].trim_end_matches(&['\r', '\n'][..]);
            let after = note_content[abs_insert_end..].trim_start_matches(&['\r', '\n'][..]);

            let mut out = String::with_capacity(note_content.len() + excerpt_block.len() + 8);
            out.push_str(before);
            out.push_str("\n\n");
            out.push_str(excerpt_block);
            if after.is_empty() {
                out.push('\n');
            } else {
                out.push_str("\n\n");
                out.push_str(after);
            }
            return MergeResult {
                content: out,
                added: true,
                duplicate: false,
            };
        }

        // Create new `### <article_title>` subsection at end of region
        let before = note_content[..region_end].trim_end_matches(&['\r', '\n'][..]);
        let after = note_content[region_end..].trim_start_matches(&['\r', '\n'][..]);

        let mut out = String::with_capacity(note_content.len() + excerpt_block.len() + 32);
        out.push_str(before);
        if !before.is_empty() {
            out.push_str("\n\n");
        }
        out.push_str(&format!("### {article_title}\n\n{excerpt_block}"));
        if after.is_empty() {
            out.push('\n');
        } else {
            out.push_str("\n\n");
            out.push_str(after);
        }
        return MergeResult {
            content: out,
            added: true,
            duplicate: false,
        };
    }

    // No article subheading: deduplicate directly against region
    if is_duplicate_scoped(region, excerpt_block, raw_excerpt, identity) {
        return MergeResult {
            content: note_content.to_string(),
            added: false,
            duplicate: true,
        };
    }

    let before = note_content[..region_end].trim_end_matches(&['\r', '\n'][..]);
    let after = note_content[region_end..].trim_start_matches(&['\r', '\n'][..]);
    let mut out = String::with_capacity(note_content.len() + excerpt_block.len() + 8);
    out.push_str(before);
    if !before.is_empty() {
        out.push_str("\n\n");
    }
    out.push_str(excerpt_block);
    if after.is_empty() {
        out.push('\n');
    } else {
        out.push_str("\n\n");
        out.push_str(after);
    }
    MergeResult {
        content: out,
        added: true,
        duplicate: false,
    }
}

/// Checks per-excerpt duplication inside an article section (ADR-0004).
pub fn is_duplicate_scoped(
    article_section: &str,
    rendered_excerpt: &str,
    raw_excerpt: &str,
    identity: &ExcerptIdentity,
) -> bool {
    let blocks = split_excerpt_blocks(article_section);
    let norm_incoming_source = normalize_vault_path(&identity.source_path);
    let incoming_raw_norm = normalize_for_dedup(raw_excerpt);
    let incoming_rendered_trimmed = rendered_excerpt.trim();

    for block in blocks {
        let block_trimmed = block.trim();
        if block_trimmed.is_empty() {
            continue;
        }

        // Extract all obsidian://jian URIs inside this individual excerpt block
        let uris = extract_jian_uris_from_block(block_trimmed);

        if !uris.is_empty() {
            for parsed in uris {
                // 1. Exact `eid` match (idempotent retry protection)
                if let (Some(inc_eid), Some(ex_eid)) =
                    (identity.eid.as_deref(), parsed.eid.as_deref())
                {
                    if inc_eid == ex_eid {
                        return true;
                    }
                }

                let norm_ex_file = normalize_vault_path(&parsed.file);
                if norm_ex_file != norm_incoming_source {
                    // Different source file path (same basename in different folder) -> NOT duplicate
                    continue;
                }

                // 2. Both have `sid`: authoritative per-selection identity
                if let (Some(inc_sid), Some(ex_sid)) =
                    (identity.sid.as_deref(), parsed.sid.as_deref())
                {
                    if inc_sid == ex_sid {
                        return true;
                    }
                    // Different sid in same source file -> NOT duplicate even if exact text matches
                    continue;
                }

                // 3. Legacy block (same source_path, no sid): require full normalized body equality + non-contradictory context
                if let Some(ref q) = parsed.quote {
                    let q_exact = normalize_for_dedup(&q.exact);
                    if !incoming_raw_norm.is_empty() && q_exact == incoming_raw_norm {
                        if !context_contradicts(identity.prefix.as_deref(), q.prefix.as_deref())
                            && !context_contradicts(
                                identity.suffix.as_deref(),
                                q.suffix.as_deref(),
                            )
                        {
                            return true;
                        }
                    }
                } else {
                    let body_only = strip_source_metadata_lines(block_trimmed);
                    if !incoming_raw_norm.is_empty()
                        && normalize_for_dedup(&body_only) == incoming_raw_norm
                    {
                        return true;
                    }
                }
            }
            continue;
        }

        // 4. Custom template without obsidian://jian URI: require exact rendered block OR exact single-block body match
        if !incoming_rendered_trimmed.is_empty() && block_trimmed == incoming_rendered_trimmed {
            return true;
        }
        let body_only = strip_source_metadata_lines(block_trimmed);
        if !incoming_raw_norm.is_empty() && normalize_for_dedup(&body_only) == incoming_raw_norm {
            return true;
        }
    }

    false
}

/// Splits an article subsection into individual excerpt blocks (top-level list items or blockquote blocks).
fn split_excerpt_blocks(section: &str) -> Vec<String> {
    let mut blocks: Vec<String> = Vec::new();
    let mut current: Vec<&str> = Vec::new();
    let mut prev_blank = true;

    for line in section.lines() {
        let is_blank = line.trim().is_empty();
        let starts_top_list = is_top_level_list_item(line);
        let starts_new_quote = prev_blank && line.starts_with('>');

        if (starts_top_list || starts_new_quote) && !current.is_empty() {
            let joined = current.join("\n").trim().to_string();
            if !joined.is_empty() {
                blocks.push(joined);
            }
            current.clear();
        }

        if !is_blank || !current.is_empty() {
            current.push(line);
        }
        prev_blank = is_blank;
    }

    if !current.is_empty() {
        let joined = current.join("\n").trim().to_string();
        if !joined.is_empty() {
            blocks.push(joined);
        }
    }

    blocks
}

fn is_top_level_list_item(line: &str) -> bool {
    if line.starts_with(' ') || line.starts_with('\t') {
        return false;
    }
    if line.starts_with("- ") || line.starts_with("* ") || line.starts_with("+ ") {
        return true;
    }
    let digits = line.bytes().take_while(|b| b.is_ascii_digit()).count();
    digits > 0 && (line[digits..].starts_with(". ") || line[digits..].starts_with(") "))
}

fn extract_jian_uris_from_block(block: &str) -> Vec<crate::ParsedJianUri> {
    let mut uris = Vec::new();
    let mut cursor = 0usize;
    while let Some(rel) = block[cursor..].find("obsidian://jian?") {
        let start = cursor + rel;
        let bytes = block.as_bytes();
        let mut end = start;
        while end < bytes.len() {
            let b = bytes[end];
            if b.is_ascii_whitespace() || matches!(b, b'>' | b')' | b']' | b'"' | b'\'') {
                break;
            }
            end += 1;
        }
        if let Some(parsed) = parse_jian_protocol_uri(&block[start..end]) {
            uris.push(parsed);
        }
        cursor = end;
    }
    uris
}

fn strip_source_metadata_lines(block: &str) -> String {
    block
        .lines()
        .filter(|line| {
            let t = line.trim();
            !(t.starts_with("Source:") || t.starts_with("来源：") || t.contains("obsidian://jian?"))
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn context_contradicts(a: Option<&str>, b: Option<&str>) -> bool {
    let a_norm = a.map(normalize_visible_whitespace).unwrap_or_default();
    let b_norm = b.map(normalize_visible_whitespace).unwrap_or_default();
    if a_norm.len() < 4 || b_norm.len() < 4 {
        return false;
    }
    !(a_norm.contains(&b_norm) || b_norm.contains(&a_norm))
}

// --- Heading region helpers (mirroring daily_note/mod.rs) ---

fn find_heading_region(content: &str, level: usize, title: &str) -> Option<(usize, usize)> {
    let fm_end = frontmatter_end_offset(content);
    let fences = fenced_code_ranges(content);
    find_heading_region_inner(content, fm_end, content.len(), level, title, &fences)
}

fn find_heading_region_in_slice(slice: &str, level: usize, title: &str) -> Option<(usize, usize)> {
    let fences = fenced_code_ranges(slice);
    find_heading_region_inner(slice, 0, slice.len(), level, title, &fences)
}

fn find_heading_region_inner(
    content: &str,
    start_offset: usize,
    end_offset: usize,
    target_level: usize,
    target_title: &str,
    fences: &[crate::markdown::ByteRange],
) -> Option<(usize, usize)> {
    let norm_target = normalize_heading_title(target_title);
    let mut offset = start_offset;
    let mut matched_body_start: Option<usize> = None;

    for raw_line in content[start_offset..end_offset].split_inclusive('\n') {
        let line_start = offset;
        let line_end = offset + raw_line.len();
        offset = line_end;

        if is_offset_in_ranges(line_start, fences) {
            continue;
        }
        let line_no_nl = raw_line.trim_end_matches(&['\r', '\n'][..]);
        if let Some((lvl, heading_text)) = parse_atx_heading(line_no_nl) {
            if let Some(body_start) = matched_body_start {
                if lvl <= target_level {
                    return Some((body_start, line_start));
                }
            } else if lvl == target_level
                && normalize_heading_title(&heading_text) == norm_target
            {
                matched_body_start = Some(line_end);
            }
        }
    }

    matched_body_start.map(|body_start| (body_start, end_offset))
}

fn normalize_heading_title(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(inner) = trimmed.strip_prefix("[[").and_then(|s| s.strip_suffix("]]")) {
        if let Some((_, alias)) = inner.split_once('|') {
            return alias.trim().to_ascii_lowercase();
        }
        return inner.trim().to_ascii_lowercase();
    }
    trimmed.to_ascii_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::build_jian_protocol_uri_with_ids;

    #[test]
    fn allows_same_text_different_sid_and_different_folder_same_name_and_short_phrase() {
        let uri1 = build_jian_protocol_uri_with_ids(
            "Notes",
            "工作/深度工作.md",
            None,
            None,
            Some("s-261230-aaaaa"),
            Some("e-261230-11111"),
        );
        let existing_note = format!(
            "## Reading Highlights\n\n### 深度工作\n\n- 同意。长句里还包含其他说明。\n\n  Source: [[工作/深度工作|深度工作]] · [定位原文](<{uri1}>)\n"
        );

        // 1. Same text, same file, DIFFERENT sid -> allowed
        let uri2 = build_jian_protocol_uri_with_ids(
            "Notes",
            "工作/深度工作.md",
            None,
            None,
            Some("s-261230-bbbbb"),
            Some("e-261230-22222"),
        );
        let rendered2 = format!(
            "- 同意\n\n  Source: [[工作/深度工作|深度工作]] · [定位原文](<{uri2}>)"
        );
        let res_diff_sid = merge_excerpt_into_note_scoped(
            &existing_note,
            "Reading Highlights",
            "深度工作",
            &rendered2,
            "同意",
            &ExcerptIdentity {
                source_path: "工作/深度工作.md".into(),
                sid: Some("s-261230-bbbbb".into()),
                eid: Some("e-261230-22222".into()),
                prefix: None,
                suffix: None,
            },
        );
        assert!(res_diff_sid.added);
        assert!(!res_diff_sid.duplicate);

        // 2. Same text, DIFFERENT folder with same basename -> allowed
        let uri3 = build_jian_protocol_uri_with_ids(
            "Notes",
            "生活/深度工作.md",
            None,
            None,
            Some("s-261230-aaaaa"),
            Some("e-261230-33333"),
        );
        let rendered3 = format!(
            "- 同意。长句里还包含其他说明。\n\n  Source: [[生活/深度工作|深度工作]] · [定位原文](<{uri3}>)"
        );
        let res_diff_folder = merge_excerpt_into_note_scoped(
            &existing_note,
            "Reading Highlights",
            "深度工作",
            &rendered3,
            "同意。长句里还包含其他说明。",
            &ExcerptIdentity {
                source_path: "生活/深度工作.md".into(),
                sid: Some("s-261230-aaaaa".into()),
                eid: Some("e-261230-33333".into()),
                prefix: None,
                suffix: None,
            },
        );
        assert!(res_diff_folder.added);
        assert!(!res_diff_folder.duplicate);

        // 3. Same source_path + same sid -> deduplicated idempotently
        let res_same_sid = merge_excerpt_into_note_scoped(
            &existing_note,
            "Reading Highlights",
            "深度工作",
            &rendered2,
            "同意",
            &ExcerptIdentity {
                source_path: "工作/深度工作.md".into(),
                sid: Some("s-261230-aaaaa".into()),
                eid: Some("e-261230-99999".into()),
                prefix: None,
                suffix: None,
            },
        );
        assert!(!res_same_sid.added);
        assert!(res_same_sid.duplicate);
    }
}
