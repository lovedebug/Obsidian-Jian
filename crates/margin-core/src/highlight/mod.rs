use serde::{Deserialize, Serialize};

use crate::block_id::{
    collect_existing_block_ids, generate_block_id, strip_trailing_block_id,
};
use crate::markdown::{
    fenced_code_ranges, find_enclosing_highlight, find_highlight_spans_in_slice,
    frontmatter_end_offset, is_offset_in_ranges, is_range_fully_in_ranges,
    line_structural_prefix_len, utf16_to_utf8_offset, utf8_to_utf16_offset, ByteRange,
};
use crate::MarginError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum AnchorMode {
    /// Default mode: writes `==highlight==` only (no `^block-id`), anchors via `obsidian://margin` + TextQuoteSelector.
    #[default]
    TextQuote,
    /// Optional native mode: writes `==highlight==` + trailing `^xxxxxx` block ID on the first highlighted block.
    BlockId,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TextEdit {
    pub start_utf16: usize,
    pub end_utf16: usize,
    pub replacement: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HighlightPlan {
    pub updated_markdown: String,
    pub edits: Vec<TextEdit>,
    pub extracted_text: String,
    pub already_highlighted: bool,
    pub selection_start_utf8: usize,
    pub selection_end_utf8: usize,
    pub block_id: Option<String>,
}

/// Plans cross-paragraph `==...==` highlight edits (and optional Block ID attachment)
/// without breaking Markdown structural prefixes, blank lines, trailing block IDs, or existing highlights.
pub fn plan_highlight_edits(
    markdown: &str,
    source_path: &str,
    start_utf16: usize,
    end_utf16: usize,
    anchor_mode: AnchorMode,
) -> Result<HighlightPlan, MarginError> {
    let (sel_start_u16, sel_end_u16) = if start_utf16 <= end_utf16 {
        (start_utf16, end_utf16)
    } else {
        (end_utf16, start_utf16)
    };

    let raw_start = utf16_to_utf8_offset(markdown, sel_start_u16)
        .ok_or_else(|| MarginError::InvalidRange("Selection start is out of bounds".into()))?;
    let raw_end = utf16_to_utf8_offset(markdown, sel_end_u16)
        .ok_or_else(|| MarginError::InvalidRange("Selection end is out of bounds".into()))?;

    let fm_end = frontmatter_end_offset(markdown);
    let fences = fenced_code_ranges(markdown);

    // Support collapsed cursor inside an existing `==...==` highlight span.
    let (sel_start, sel_end) = if raw_start == raw_end {
        if let Some(enclosing) = find_enclosing_highlight(markdown, raw_start) {
            (enclosing.start, enclosing.end)
        } else {
            return Err(MarginError::EmptySelection);
        }
    } else {
        (raw_start, raw_end)
    };

    if sel_start < fm_end {
        return Err(MarginError::InsideFrontmatter);
    }
    if is_range_fully_in_ranges(sel_start, sel_end, &fences) {
        return Err(MarginError::InsideCodeBlock);
    }

    let selected_slice = &markdown[sel_start..sel_end];
    if selected_slice.trim().is_empty() {
        return Err(MarginError::EmptySelection);
    }

    // Walk every line intersecting [sel_start, sel_end), grouping contiguous soft-wrapped
    // plain paragraph lines into single highlight segments while splitting across blank lines,
    // list items, blockquotes, headings, and fenced code blocks.
    let line_infos = collect_intersecting_lines(markdown, sel_start, sel_end, &fences);
    let segments = build_highlight_segments(markdown, &line_infos);

    if segments.is_empty() {
        return Err(MarginError::EmptySelection);
    }

    // Build byte-level replacements for each highlight segment (merging overlapping `==...==`).
    let mut byte_edits: Vec<(usize, usize, String)> = Vec::new();
    let mut extracted_paragraphs: Vec<String> = Vec::new();
    let mut all_already_highlighted = true;

    for seg in &segments {
        let seg_slice = &markdown[seg.content_start..seg.content_end];
        let clean_text = strip_highlight_markers(seg_slice).trim().to_string();
        if !clean_text.is_empty() {
            extracted_paragraphs.push(clean_text);
        }

        let (edit_opt, already_hl) = compute_segment_highlight_edit(markdown, seg);
        if !already_hl {
            all_already_highlighted = false;
        }
        if let Some(edit) = edit_opt {
            byte_edits.push(edit);
        }
    }

    let extracted_text = extracted_paragraphs.join("\n\n");
    if extracted_text.trim().is_empty() {
        return Err(MarginError::EmptySelection);
    }

    // Optional Block ID mode: attach or reuse a block ID on the first touched block's end line.
    let mut resolved_block_id: Option<String> = None;
    if anchor_mode == AnchorMode::BlockId {
        let first_seg = &segments[0];
        let block_line_start = first_seg.block_end_line_start;
        let block_line_content_end = first_seg.block_end_line_content_end;
        let block_line = &markdown[block_line_start..block_line_content_end];
        let (_, existing_id) = strip_trailing_block_id(block_line);
        if let Some(id) = existing_id {
            resolved_block_id = Some(id.to_string());
        } else {
            let existing_ids = collect_existing_block_ids(markdown);
            let new_id = generate_block_id(source_path, &extracted_text, &existing_ids);
            byte_edits.push((
                block_line_content_end,
                block_line_content_end,
                format!(" ^{new_id}"),
            ));
            resolved_block_id = Some(new_id);
        }
    }

    // Sort and merge non-overlapping byte edits cleanly.
    byte_edits.sort_by_key(|(s, e, _)| (*s, *e));
    let merged_edits = coalesce_byte_edits(byte_edits);

    let updated_markdown = apply_byte_edits(markdown, &merged_edits);
    let utf16_edits: Vec<TextEdit> = merged_edits
        .iter()
        .map(|(s, e, rep)| TextEdit {
            start_utf16: utf8_to_utf16_offset(markdown, *s),
            end_utf16: utf8_to_utf16_offset(markdown, *e),
            replacement: rep.clone(),
        })
        .collect();

    Ok(HighlightPlan {
        updated_markdown,
        edits: utf16_edits,
        extracted_text,
        already_highlighted: all_already_highlighted,
        selection_start_utf8: sel_start,
        selection_end_utf8: sel_end,
        block_id: resolved_block_id,
    })
}

#[derive(Debug, Clone)]
struct IntersectingLine {
    line_start: usize,
    line_content_end: usize,
    prefix_len: usize,
    usable_start: usize,
    usable_end: usize,
    is_blank: bool,
    in_code_fence: bool,
    has_structural_prefix: bool,
    is_horizontal_rule: bool,
    is_table_separator: bool,
}

#[derive(Debug, Clone)]
struct HighlightSegment {
    /// Start byte of the segment's enclosing block (for detecting overlapping `==...==`).
    block_start: usize,
    /// End byte of the segment's enclosing block (excluding trailing block ID).
    block_end: usize,
    /// Clamped highlight content start byte.
    content_start: usize,
    /// Clamped highlight content end byte.
    content_end: usize,
    /// Line start of the last line of this block (used for optional Block ID attachment).
    block_end_line_start: usize,
    /// Line content end (before `\r\n` / `\n`) of the last line of this block.
    block_end_line_content_end: usize,
}

fn collect_intersecting_lines(
    markdown: &str,
    sel_start: usize,
    sel_end: usize,
    fences: &[ByteRange],
) -> Vec<IntersectingLine> {
    let first_line_start = markdown[..sel_start].rfind('\n').map(|i| i + 1).unwrap_or(0);
    let mut lines = Vec::new();
    let mut cursor = first_line_start;

    while cursor < markdown.len() {
        let line_end = markdown[cursor..]
            .find('\n')
            .map(|i| cursor + i + 1)
            .unwrap_or(markdown.len());
        let line_content_end = cursor
            + markdown[cursor..line_end]
                .trim_end_matches(&['\r', '\n'][..])
                .len();

        if cursor >= sel_end && !lines.is_empty() {
            break;
        }

        let raw_line = &markdown[cursor..line_content_end];
        let is_blank = raw_line.trim().is_empty();
        let in_code_fence = is_offset_in_ranges(cursor, fences);
        let prefix_len = line_structural_prefix_len(raw_line);
        let has_structural_prefix = prefix_len > 0 && !raw_line[..prefix_len].trim().is_empty();

        let (without_id, _) = strip_trailing_block_id(raw_line);
        let content_limit = cursor + without_id.len();
        let content_begin = (cursor + prefix_len).min(content_limit);

        let usable_start = sel_start.max(content_begin).min(content_limit);
        let usable_end = sel_end.min(content_limit).max(usable_start);

        let trimmed = raw_line.trim();
        let is_horizontal_rule = is_hr_line(trimmed);
        let is_table_separator = is_table_sep_line(trimmed);

        lines.push(IntersectingLine {
            line_start: cursor,
            line_content_end,
            prefix_len,
            usable_start,
            usable_end,
            is_blank,
            in_code_fence,
            has_structural_prefix,
            is_horizontal_rule,
            is_table_separator,
        });

        cursor = line_end;
        if cursor >= sel_end {
            break;
        }
    }

    lines
}

fn is_hr_line(trimmed: &str) -> bool {
    if trimmed.len() < 3 {
        return false;
    }
    let non_space: Vec<char> = trimmed.chars().filter(|c| !c.is_whitespace()).collect();
    if non_space.len() < 3 {
        return false;
    }
    let first = non_space[0];
    (first == '-' || first == '*' || first == '_') && non_space.iter().all(|&c| c == first)
}

fn is_table_sep_line(trimmed: &str) -> bool {
    trimmed.contains('|')
        && trimmed
            .chars()
            .all(|c| matches!(c, '|' | '-' | ':' | ' ' | '\t'))
}

fn build_highlight_segments(
    markdown: &str,
    lines: &[IntersectingLine],
) -> Vec<HighlightSegment> {
    let mut segments: Vec<HighlightSegment> = Vec::new();
    let mut current: Option<HighlightSegment> = None;

    for line in lines {
        let skippable = line.is_blank
            || line.in_code_fence
            || line.is_horizontal_rule
            || line.is_table_separator
            || line.usable_start >= line.usable_end
            || markdown[line.usable_start..line.usable_end].trim().is_empty();

        if skippable {
            if let Some(seg) = current.take() {
                segments.push(seg);
            }
            continue;
        }

        // Trim leading/trailing whitespace within this line's usable slice.
        let slice = &markdown[line.usable_start..line.usable_end];
        let lead_ws = slice.len() - slice.trim_start().len();
        let trail_ws = slice.len() - slice.trim_end().len();
        let trimmed_start = line.usable_start + lead_ws;
        let trimmed_end = line.usable_end.saturating_sub(trail_ws);
        if trimmed_start >= trimmed_end {
            continue;
        }

        let (without_id, _) = strip_trailing_block_id(&markdown[line.line_start..line.line_content_end]);
        let line_block_start = line.line_start + line.prefix_len;
        let line_block_end = line.line_start + without_id.len();

        // Merge with previous line only if BOTH are plain soft-wrapped paragraph lines
        // without structural prefixes (lists, quotes, headings each get their own `==...==`).
        let can_merge = !line.has_structural_prefix
            && current
                .as_ref()
                .is_some_and(|prev| {
                    let prev_line = &markdown[prev.block_end_line_start..prev.block_end_line_content_end];
                    let prev_prefix = line_structural_prefix_len(prev_line);
                    let prev_has_struct =
                        prev_prefix > 0 && !prev_line[..prev_prefix].trim().is_empty();
                    !prev_has_struct
                });

        if can_merge {
            if let Some(prev) = current.as_mut() {
                prev.content_end = trimmed_end;
                prev.block_end = line_block_end;
                prev.block_end_line_start = line.line_start;
                prev.block_end_line_content_end = line.line_content_end;
            }
        } else {
            if let Some(seg) = current.take() {
                segments.push(seg);
            }
            current = Some(HighlightSegment {
                block_start: line_block_start,
                block_end: line_block_end,
                content_start: trimmed_start,
                content_end: trimmed_end,
                block_end_line_start: line.line_start,
                block_end_line_content_end: line.line_content_end,
            });
        }
    }

    if let Some(seg) = current {
        segments.push(seg);
    }

    // For Block ID attachment, advance block_end_line to the true end of the first paragraph
    // if the selection ended mid-paragraph on a soft-wrapped paragraph.
    if let Some(first) = segments.first_mut() {
        let mut line_start = first.block_end_line_start;
        let mut line_content_end = first.block_end_line_content_end;
        let first_line = &markdown[line_start..line_content_end];
        let first_prefix = line_structural_prefix_len(first_line);
        let first_has_struct = first_prefix > 0 && !first_line[..first_prefix].trim().is_empty();

        if !first_has_struct {
            loop {
                let next_nl = markdown[line_content_end..].find('\n');
                let Some(rel_nl) = next_nl else { break };
                let next_start = line_content_end + rel_nl + 1;
                if next_start >= markdown.len() {
                    break;
                }
                let next_end = markdown[next_start..]
                    .find('\n')
                    .map(|i| next_start + i)
                    .unwrap_or(markdown.len());
                let next_line = markdown[next_start..next_end].trim_end_matches('\r');
                if next_line.trim().is_empty() {
                    break;
                }
                let next_prefix = line_structural_prefix_len(next_line);
                if next_prefix > 0 && !next_line[..next_prefix].trim().is_empty() {
                    break;
                }
                line_start = next_start;
                line_content_end = next_start + next_line.len();
            }
            first.block_end_line_start = line_start;
            first.block_end_line_content_end = line_content_end;
        }
    }

    segments
}

/// Computes the exact non-destructive `==...==` edit for a single highlight segment.
/// Handles already-highlighted spans and partial overlaps without producing unbalanced `====`.
fn compute_segment_highlight_edit(
    markdown: &str,
    seg: &HighlightSegment,
) -> (Option<(usize, usize, String)>, bool) {
    let block = &markdown[seg.block_start..seg.block_end];
    let rel_start = seg.content_start.saturating_sub(seg.block_start);
    let rel_end = seg.content_end.saturating_sub(seg.block_start);

    let existing_spans = find_highlight_spans_in_slice(block);

    // Case 1: Selection sits completely inside (or exactly equals) an existing `==...==` span.
    for span in &existing_spans {
        if rel_start >= span.start && rel_end <= span.end {
            return (None, true);
        }
    }

    // Case 2: Selection overlaps or encloses one or more existing `==...==` spans.
    // Merge cleanly into one unified `==...==` span covering the union.
    let mut merged_start = rel_start;
    let mut merged_end = rel_end;
    let mut has_overlap = false;

    for span in &existing_spans {
        if span.end >= merged_start && span.start <= merged_end {
            merged_start = merged_start.min(span.start);
            merged_end = merged_end.max(span.end);
            has_overlap = true;
        }
    }

    let abs_start = seg.block_start + merged_start;
    let abs_end = seg.block_start + merged_end;
    let raw = &markdown[abs_start..abs_end];

    let inner = if has_overlap {
        strip_highlight_markers(raw)
    } else {
        raw.to_string()
    };

    let replacement = format!("=={inner}==");
    if replacement == raw {
        (None, true)
    } else {
        (Some((abs_start, abs_end, replacement)), false)
    }
}

pub fn strip_highlight_markers(text: &str) -> String {
    text.replace("==", "")
}

fn coalesce_byte_edits(edits: Vec<(usize, usize, String)>) -> Vec<(usize, usize, String)> {
    let mut result: Vec<(usize, usize, String)> = Vec::new();
    for (s, e, rep) in edits {
        if let Some(last) = result.last_mut() {
            if last.0 == s && last.1 == e {
                last.2.push_str(&rep);
                continue;
            }
        }
        result.push((s, e, rep));
    }
    result
}

fn apply_byte_edits(original: &str, edits: &[(usize, usize, String)]) -> String {
    let mut out = String::with_capacity(original.len() + 64);
    let mut cursor = 0usize;
    for (start, end, replacement) in edits {
        if *start >= cursor && *end <= original.len() {
            out.push_str(&original[cursor..*start]);
            out.push_str(replacement);
            cursor = *end;
        }
    }
    out.push_str(&original[cursor..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn highlights_cross_paragraph_without_block_id_by_default() {
        let md = "前面文字 先发新模型，展示几个惊为天人的 Demo。\n\n尤其当我们还忙着消化新模型，安全报告又刷屏了。 后面文字";
        let start = utf8_to_utf16_offset(md, md.find("先发新模型").unwrap());
        let end = utf8_to_utf16_offset(md, md.find("刷屏了。").unwrap() + "刷屏了。".len());

        let plan = plan_highlight_edits(md, "Clippings/AI.md", start, end, AnchorMode::TextQuote)
            .unwrap();

        assert_eq!(
            plan.updated_markdown,
            "前面文字 ==先发新模型，展示几个惊为天人的 Demo。==\n\n==尤其当我们还忙着消化新模型，安全报告又刷屏了。== 后面文字"
        );
        assert_eq!(plan.block_id, None);
        assert_eq!(
            plan.extracted_text,
            "先发新模型，展示几个惊为天人的 Demo。\n\n尤其当我们还忙着消化新模型，安全报告又刷屏了。"
        );
        assert!(!plan.already_highlighted);
    }

    #[test]
    fn preserves_list_blockquote_and_heading_prefixes() {
        let md = "## Heading\n\n- First item\n- Second item\n\n> Quoted line";
        let end = utf8_to_utf16_offset(md, md.len());
        let plan =
            plan_highlight_edits(md, "Clippings/List.md", 0, end, AnchorMode::TextQuote).unwrap();

        assert_eq!(
            plan.updated_markdown,
            "## ==Heading==\n\n- ==First item==\n- ==Second item==\n\n> ==Quoted line=="
        );
    }

    #[test]
    fn avoids_double_wrapping_and_merges_overlapping_highlights() {
        let md = "Before ==already== after";
        let start = utf8_to_utf16_offset(md, md.find("already").unwrap());
        let end = utf8_to_utf16_offset(md, md.find("already").unwrap() + "already".len());
        let plan =
            plan_highlight_edits(md, "Clippings/A.md", start, end, AnchorMode::TextQuote).unwrap();
        assert!(plan.already_highlighted);
        assert!(plan.edits.is_empty());
        assert_eq!(plan.updated_markdown, md);

        // Partial overlap merges cleanly
        let ov_start = utf8_to_utf16_offset(md, md.find("Before").unwrap());
        let ov_end = utf8_to_utf16_offset(md, md.find("after").unwrap() + "after".len());
        let merged =
            plan_highlight_edits(md, "Clippings/A.md", ov_start, ov_end, AnchorMode::TextQuote)
                .unwrap();
        assert_eq!(merged.updated_markdown, "==Before already after==");
    }

    #[test]
    fn captures_when_cursor_is_inside_existing_highlight() {
        let md = "Intro ==important insight== outro";
        let cursor = utf8_to_utf16_offset(md, md.find("insight").unwrap());
        let plan = plan_highlight_edits(md, "Clippings/A.md", cursor, cursor, AnchorMode::TextQuote)
            .unwrap();
        assert!(plan.already_highlighted);
        assert_eq!(plan.extracted_text, "important insight");
        assert!(plan.edits.is_empty());
    }

    #[test]
    fn optional_block_id_mode_attaches_and_reuses_block_id() {
        let md = "First paragraph here.\n\nSecond paragraph here.";
        let end = utf8_to_utf16_offset(md, md.len());
        let plan =
            plan_highlight_edits(md, "Clippings/A.md", 0, end, AnchorMode::BlockId).unwrap();
        let id = plan.block_id.as_ref().unwrap();
        assert_eq!(id.len(), 6);
        assert!(plan
            .updated_markdown
            .starts_with(&format!("==First paragraph here.== ^{id}\n\n==Second paragraph here.==")));

        // Re-running on a paragraph that already has a custom block ID reuses it
        let with_custom = "Custom paragraph text. ^my-id";
        let custom_end = utf8_to_utf16_offset(with_custom, with_custom.len());
        let plan2 = plan_highlight_edits(
            with_custom,
            "Clippings/A.md",
            0,
            custom_end,
            AnchorMode::BlockId,
        )
        .unwrap();
        assert_eq!(plan2.block_id.as_deref(), Some("my-id"));
        assert_eq!(plan2.updated_markdown, "==Custom paragraph text.== ^my-id");
    }

    #[test]
    fn rejects_frontmatter_and_code_blocks() {
        let md = "---\ntitle: Test\n---\n\n```js\nconst x = 1;\n```\n";
        assert!(matches!(
            plan_highlight_edits(md, "A.md", 4, 12, AnchorMode::TextQuote),
            Err(MarginError::InsideFrontmatter)
        ));
        let code_start = utf8_to_utf16_offset(md, md.find("const").unwrap());
        let code_end = utf8_to_utf16_offset(md, md.find("1;").unwrap() + 2);
        assert!(matches!(
            plan_highlight_edits(md, "A.md", code_start, code_end, AnchorMode::TextQuote),
            Err(MarginError::InsideCodeBlock)
        ));
    }
}
