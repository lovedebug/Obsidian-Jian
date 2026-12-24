use serde::{Deserialize, Serialize};

use crate::dedup::is_duplicate_in_article_section;
use crate::markdown::{
    fenced_code_ranges, frontmatter_end_offset, is_offset_in_ranges, parse_atx_heading,
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MergeResult {
    pub content: String,
    pub added: bool,
    pub duplicate: bool,
}

/// Merges a rendered excerpt into a Daily Note or arbitrary target note under
/// `## <section_heading>` -> `### <article_heading>`, with same-note idempotent deduplication.
pub fn merge_excerpt_into_note(
    note_content: &str,
    section_heading: &str,
    article_heading: &str,
    rendered_excerpt: &str,
    raw_excerpt: &str,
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

    // If section heading is empty, merge directly at top level under `### <article_title>`
    // (or append directly if article_title is also empty).
    if section_title.is_empty() {
        return merge_within_region(
            note_content,
            0,
            note_content.len(),
            article_title,
            excerpt_block,
            raw_excerpt,
        );
    }

    if let Some((sec_body_start, sec_end)) = find_heading_region(note_content, 2, section_title) {
        merge_within_region(
            note_content,
            sec_body_start,
            sec_end,
            article_title,
            excerpt_block,
            raw_excerpt,
        )
    } else {
        // Section does not exist yet: append cleanly at end of note.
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

fn merge_within_region(
    note_content: &str,
    region_start: usize,
    region_end: usize,
    article_title: &str,
    excerpt_block: &str,
    raw_excerpt: &str,
) -> MergeResult {
    let region = &note_content[region_start..region_end];

    if !article_title.is_empty() {
        if let Some((sub_body_start, sub_end)) =
            find_heading_region_in_slice(region, 3, article_title)
        {
            let sub_slice = &region[sub_body_start..sub_end];
            if is_duplicate_in_article_section(sub_slice, excerpt_block, raw_excerpt) {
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
    } else if is_duplicate_in_article_section(region, excerpt_block, raw_excerpt) {
        return MergeResult {
            content: note_content.to_string(),
            added: false,
            duplicate: true,
        };
    }

    // Article subheading not found inside region: append new `### <article_title>` at end of region.
    let before = note_content[..region_end].trim_end_matches(&['\r', '\n'][..]);
    let after = note_content[region_end..].trim_start_matches(&['\r', '\n'][..]);

    let mut out = String::with_capacity(note_content.len() + excerpt_block.len() + 64);
    out.push_str(before);
    if !before.is_empty() {
        out.push_str("\n\n");
    }
    if !article_title.is_empty() {
        out.push_str(&format!("### {article_title}\n\n"));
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

/// Finds a heading of exact `level` matching `target_title` in `text`, returning
/// `(body_start_byte, region_end_byte)` where `region_end_byte` stops before the next heading
/// of level `<= level` (or EOF).
fn find_heading_region(text: &str, level: usize, target_title: &str) -> Option<(usize, usize)> {
    let fm_end = frontmatter_end_offset(text);
    let sub = &text[fm_end..];
    let (s, e) = find_heading_region_in_slice(sub, level, target_title)?;
    Some((fm_end + s, fm_end + e))
}

fn find_heading_region_in_slice(
    slice: &str,
    level: usize,
    target_title: &str,
) -> Option<(usize, usize)> {
    let fences = fenced_code_ranges(slice);
    let mut cursor = 0usize;
    let mut found_body_start: Option<usize> = None;

    while cursor < slice.len() {
        let line_end = slice[cursor..]
            .find('\n')
            .map(|i| cursor + i + 1)
            .unwrap_or(slice.len());

        if !is_offset_in_ranges(cursor, &fences) {
            let line = slice[cursor..line_end].trim_end_matches(&['\r', '\n'][..]);
            if let Some((h_level, h_title)) = parse_atx_heading(line) {
                if let Some(body_start) = found_body_start {
                    if h_level <= level {
                        return Some((body_start, cursor));
                    }
                } else if h_level == level && heading_matches(&h_title, target_title) {
                    found_body_start = Some(line_end);
                }
            }
        }
        cursor = line_end;
    }

    found_body_start.map(|start| (start, slice.len()))
}

fn heading_matches(existing: &str, target: &str) -> bool {
    if existing.eq_ignore_ascii_case(target) {
        return true;
    }
    // Also recognize wikilinked headings like `[[Clippings/Title|Title]]` matching `Title`.
    if let Some(inner) = existing.strip_prefix("[[").and_then(|s| s.strip_suffix("]]")) {
        let display = inner.split('|').next_back().unwrap_or(inner).trim();
        if display.eq_ignore_ascii_case(target) {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inserts_under_reading_highlights_before_subsequent_sections() {
        let daily = "# 2026-12-24\n\n## Reading Highlights\n\n### AI Agent Architecture\n\n- Existing highlight.\n\n  Source: [[Clippings/AI Agent Architecture|AI Agent Architecture]]\n\n## Tasks\n\n- [ ] Ship Margin\n";

        let merged = merge_excerpt_into_note(
            daily,
            "Reading Highlights",
            "Technology Radar",
            "- Technology adoption requires continuous evaluation.\n\n  Source: [[Clippings/Technology Radar|Technology Radar]]",
            "Technology adoption requires continuous evaluation.",
        );

        assert!(merged.added);
        assert!(!merged.duplicate);
        assert!(merged.content.contains("### Technology Radar\n\n- Technology adoption"));
        assert!(merged.content.ends_with("## Tasks\n\n- [ ] Ship Margin\n"));
    }

    #[test]
    fn appends_to_existing_article_group_and_deduplicates() {
        let daily = "# 2026-12-24\n\n## Reading Highlights\n\n### AI Agent Architecture\n\n- First quote.\n\n  Source: [[Clippings/AI Agent Architecture|AI Agent Architecture]]\n";

        // Duplicate is ignored
        let dup = merge_excerpt_into_note(
            daily,
            "Reading Highlights",
            "AI Agent Architecture",
            "- First quote.\n\n  Source: [[Clippings/AI Agent Architecture|AI Agent Architecture]]",
            "First quote.",
        );
        assert!(!dup.added);
        assert!(dup.duplicate);
        assert_eq!(dup.content, daily);

        // Second unique quote appends under same ### heading
        let second = merge_excerpt_into_note(
            daily,
            "Reading Highlights",
            "AI Agent Architecture",
            "- Second quote.\n\n  Source: [[Clippings/AI Agent Architecture|AI Agent Architecture]]",
            "Second quote.",
        );
        assert!(second.added);
        assert_eq!(second.content.matches("### AI Agent Architecture").count(), 1);
        assert!(second.content.contains("- First quote."));
        assert!(second.content.contains("- Second quote."));
    }
}
