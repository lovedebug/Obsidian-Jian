use serde::{Deserialize, Serialize};

/// Converts a UTF-16 code unit offset (as used by JavaScript / CodeMirror)
/// into a valid UTF-8 byte offset in `text`.
pub fn utf16_to_utf8_offset(text: &str, utf16_offset: usize) -> Option<usize> {
    if utf16_offset == 0 {
        return Some(0);
    }
    let mut utf16_count = 0usize;
    for (byte_idx, ch) in text.char_indices() {
        if utf16_count == utf16_offset {
            return Some(byte_idx);
        }
        utf16_count += ch.len_utf16();
        if utf16_count > utf16_offset {
            // Offset fell in the middle of a surrogate pair; clamp to start of char.
            return Some(byte_idx);
        }
    }
    if utf16_count == utf16_offset {
        Some(text.len())
    } else {
        None
    }
}

/// Converts a UTF-8 byte offset in `text` into a UTF-16 code unit offset.
pub fn utf8_to_utf16_offset(text: &str, utf8_offset: usize) -> usize {
    let clamped = utf8_offset.min(text.len());
    text[..clamped].encode_utf16().count()
}

/// Returns the byte offset immediately after YAML frontmatter if present at the top of the note.
pub fn frontmatter_end_offset(text: &str) -> usize {
    let bytes = text.as_bytes();
    let start_offset = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        3
    } else {
        0
    };
    let rest = &text[start_offset..];
    let first_line_end = match rest.find('\n') {
        Some(idx) => idx + 1,
        None => return 0,
    };
    let first_line = rest[..first_line_end].trim_end_matches(&['\r', '\n'][..]);
    if first_line.trim() != "---" {
        return 0;
    }

    let mut cursor = start_offset + first_line_end;
    while cursor < text.len() {
        let next_nl = text[cursor..]
            .find('\n')
            .map(|i| cursor + i + 1)
            .unwrap_or(text.len());
        let line = text[cursor..next_nl].trim_end_matches(&['\r', '\n'][..]);
        let trimmed = line.trim();
        if trimmed == "---" || trimmed == "..." {
            return next_nl;
        }
        cursor = next_nl;
    }
    0
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ByteRange {
    pub start: usize,
    pub end: usize,
}

/// Detects all fenced code block ranges (``` or ~~~) outside YAML frontmatter.
pub fn fenced_code_ranges(text: &str) -> Vec<ByteRange> {
    let fm_end = frontmatter_end_offset(text);
    let mut ranges = Vec::new();
    let mut cursor = fm_end;
    let mut open_fence: Option<(char, usize, usize)> = None; // (fence_char, len, start_byte)

    while cursor < text.len() {
        let line_end = text[cursor..]
            .find('\n')
            .map(|i| cursor + i + 1)
            .unwrap_or(text.len());
        let line_no_nl = text[cursor..line_end].trim_end_matches(&['\r', '\n'][..]);
        let trimmed_start = line_no_nl.trim_start_matches(' ');
        let leading_spaces = line_no_nl.len() - trimmed_start.len();

        if leading_spaces <= 3 {
            if let Some((fence_ch, fence_len, start_byte)) = open_fence {
                let count = trimmed_start
                    .chars()
                    .take_while(|&c| c == fence_ch)
                    .count();
                if count >= fence_len && trimmed_start[count..].trim().is_empty() {
                    ranges.push(ByteRange {
                        start: start_byte,
                        end: line_end,
                    });
                    open_fence = None;
                }
            } else if trimmed_start.starts_with("```") || trimmed_start.starts_with("~~~") {
                let fence_ch = trimmed_start.chars().next().unwrap_or('`');
                let count = trimmed_start
                    .chars()
                    .take_while(|&c| c == fence_ch)
                    .count();
                // Backtick info strings cannot contain backticks per CommonMark.
                let info = &trimmed_start[count..];
                if fence_ch != '`' || !info.contains('`') {
                    open_fence = Some((fence_ch, count, cursor));
                }
            }
        }

        cursor = line_end;
    }

    if let Some((_, _, start_byte)) = open_fence {
        ranges.push(ByteRange {
            start: start_byte,
            end: text.len(),
        });
    }

    ranges
}

pub fn is_offset_in_ranges(offset: usize, ranges: &[ByteRange]) -> bool {
    ranges.iter().any(|r| offset >= r.start && offset < r.end)
}

pub fn is_range_fully_in_ranges(start: usize, end: usize, ranges: &[ByteRange]) -> bool {
    ranges.iter().any(|r| start >= r.start && end <= r.end)
}

/// Parses an ATX heading line (e.g., `## Reading Highlights`) into `(level, title)`.
pub fn parse_atx_heading(line: &str) -> Option<(usize, String)> {
    let trimmed = line.trim_start_matches(' ');
    let leading_spaces = line.len() - trimmed.len();
    if leading_spaces > 3 {
        return None;
    }
    let level = trimmed.chars().take_while(|&c| c == '#').count();
    if level == 0 || level > 6 {
        return None;
    }
    let after = &trimmed[level..];
    if !after.is_empty() && !after.starts_with(' ') && !after.starts_with('\t') {
        return None;
    }
    let mut title = after.trim();
    // Strip optional closing ATX hashes (` ##`)
    if let Some(stripped) = title.strip_suffix('#') {
        let without_hashes = stripped.trim_end_matches('#');
        if without_hashes.is_empty() || without_hashes.ends_with(' ') || without_hashes.ends_with('\t') {
            title = without_hashes.trim();
        }
    }
    if title.is_empty() {
        return None;
    }
    Some((level, title.to_string()))
}

/// Returns the nearest ATX heading text preceding `byte_offset`.
pub fn nearest_heading(text: &str, byte_offset: usize) -> Option<String> {
    let fm_end = frontmatter_end_offset(text);
    let fences = fenced_code_ranges(text);
    let limit = byte_offset.min(text.len());
    let mut cursor = fm_end;
    let mut last_heading: Option<String> = None;

    while cursor < limit {
        let line_end = text[cursor..]
            .find('\n')
            .map(|i| cursor + i + 1)
            .unwrap_or(text.len());
        if cursor >= limit {
            break;
        }
        if !is_offset_in_ranges(cursor, &fences) {
            let line = text[cursor..line_end].trim_end_matches(&['\r', '\n'][..]);
            if let Some((_, title)) = parse_atx_heading(line) {
                last_heading = Some(title);
            }
        }
        cursor = line_end;
    }
    last_heading
}

/// Computes the byte length of structural Markdown prefixes at the start of a line
/// that must remain outside `==...==` highlight delimiters:
/// leading whitespace, blockquote markers (`> `), list markers (`- `, `1. `),
/// task checkboxes (`[ ] `), and ATX heading markers (`## `).
pub fn line_structural_prefix_len(line: &str) -> usize {
    let mut idx = 0usize;
    let bytes = line.as_bytes();

    // Repeated leading whitespace + blockquote markers
    loop {
        while idx < bytes.len() && (bytes[idx] == b' ' || bytes[idx] == b'\t') {
            idx += 1;
        }
        if idx < bytes.len() && bytes[idx] == b'>' {
            idx += 1;
            if idx < bytes.len() && bytes[idx] == b' ' {
                idx += 1;
            }
            continue;
        }
        break;
    }

    let rest = &line[idx..];

    // ATX heading prefix (`## `)
    let hashes = rest.chars().take_while(|&c| c == '#').count();
    if (1..=6).contains(&hashes) {
        let after = &rest[hashes..];
        if after.starts_with(' ') || after.starts_with('\t') {
            let ws = after
                .bytes()
                .take_while(|&b| b == b' ' || b == b'\t')
                .count();
            return idx + hashes + ws;
        }
    }

    // Unordered list marker (`- `, `* `, `+ `)
    if (rest.starts_with("- ") || rest.starts_with("* ") || rest.starts_with("+ "))
        || (rest.starts_with("-\t") || rest.starts_with("*\t") || rest.starts_with("+\t"))
    {
        idx += 2;
        idx += task_checkbox_len(&line[idx..]);
        return idx;
    }

    // Ordered list marker (`1. `, `1) `)
    let digits = rest.bytes().take_while(|b| b.is_ascii_digit()).count();
    if digits > 0 && digits <= 9 {
        let after_digits = &rest[digits..];
        if after_digits.starts_with(". ")
            || after_digits.starts_with(") ")
            || after_digits.starts_with(".\t")
            || after_digits.starts_with(")\t")
        {
            idx += digits + 2;
            idx += task_checkbox_len(&line[idx..]);
            return idx;
        }
    }

    idx
}

fn task_checkbox_len(s: &str) -> usize {
    let bytes = s.as_bytes();
    if bytes.len() >= 4
        && bytes[0] == b'['
        && bytes[2] == b']'
        && (bytes[3] == b' ' || bytes[3] == b'\t')
    {
        4
    } else {
        0
    }
}

/// Finds an enclosing `==...==` highlight span containing `byte_offset` on the same block.
/// Returns `(outer_start_byte, outer_end_byte)` including the `==` delimiters.
pub fn find_enclosing_highlight(text: &str, byte_offset: usize) -> Option<ByteRange> {
    let fm_end = frontmatter_end_offset(text);
    if byte_offset < fm_end || byte_offset > text.len() {
        return None;
    }
    let fences = fenced_code_ranges(text);
    if is_offset_in_ranges(byte_offset, &fences) {
        return None;
    }

    // Restrict search to the current paragraph (bounded by blank lines).
    let (block_start, block_end) = paragraph_bounds(text, byte_offset);
    let block = &text[block_start..block_end];
    let rel_offset = byte_offset.saturating_sub(block_start);

    for span in find_highlight_spans_in_slice(block) {
        if rel_offset >= span.start && rel_offset <= span.end {
            return Some(ByteRange {
                start: block_start + span.start,
                end: block_start + span.end,
            });
        }
    }
    None
}

/// Finds all balanced `==...==` highlight spans inside a block slice.
pub fn find_highlight_spans_in_slice(slice: &str) -> Vec<ByteRange> {
    let bytes = slice.as_bytes();
    let mut spans = Vec::new();
    let mut i = 0usize;
    let mut in_inline_code = false;
    let mut open_pos: Option<usize> = None;

    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            i += 2;
            continue;
        }
        if bytes[i] == b'`' {
            in_inline_code = !in_inline_code;
            i += 1;
            continue;
        }
        if !in_inline_code && i + 1 < bytes.len() && bytes[i] == b'=' && bytes[i + 1] == b'=' {
            if let Some(start) = open_pos {
                if i > start + 2 {
                    spans.push(ByteRange { start, end: i + 2 });
                    open_pos = None;
                } else {
                    open_pos = Some(i);
                }
            } else {
                open_pos = Some(i);
            }
            i += 2;
            continue;
        }
        i += 1;
    }
    spans
}

/// Finds the start and end byte offsets of the paragraph containing `byte_offset`.
pub fn paragraph_bounds(text: &str, byte_offset: usize) -> (usize, usize) {
    let pos = byte_offset.min(text.len());

    // Walk backward line-by-line until a blank line or start of text.
    let mut start = pos;
    // Move to start of current line
    start = text[..start].rfind('\n').map(|i| i + 1).unwrap_or(0);
    while start > 0 {
        let prev_line_end = start - 1; // index of '\n'
        let prev_line_start = text[..prev_line_end]
            .rfind('\n')
            .map(|i| i + 1)
            .unwrap_or(0);
        let prev_line = text[prev_line_start..prev_line_end].trim_end_matches('\r');
        if prev_line.trim().is_empty() {
            break;
        }
        start = prev_line_start;
    }

    // Walk forward line-by-line until a blank line or end of text.
    let mut end = text[pos..].find('\n').map(|i| pos + i).unwrap_or(text.len());
    while end < text.len() {
        let next_line_start = end + 1;
        if next_line_start >= text.len() {
            break;
        }
        let next_line_end = text[next_line_start..]
            .find('\n')
            .map(|i| next_line_start + i)
            .unwrap_or(text.len());
        let next_line = text[next_line_start..next_line_end].trim_end_matches('\r');
        if next_line.trim().is_empty() {
            break;
        }
        end = next_line_end;
    }

    (start, end)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectedText {
    /// Normalized visible prose text (single spaces, no Markdown markers).
    pub text: String,
    /// For each char in `text`, the inclusive start and exclusive end UTF-8 byte range in raw Markdown.
    pub char_spans: Vec<(usize, usize)>,
}

/// Projects raw Markdown into normalized visible text while keeping a mapping from every
/// visible character back to its original UTF-8 byte span in the Markdown source.
/// This enables exact round-trip matching from Reading View DOM selections and TextQuoteSelectors.
pub fn project_markdown_to_visible_text(markdown: &str) -> ProjectedText {
    let fm_end = frontmatter_end_offset(markdown);
    let fences = fenced_code_ranges(markdown);

    let mut out = String::new();
    let mut spans: Vec<(usize, usize)> = Vec::new();
    let mut pending_space_span: Option<(usize, usize)> = None;

    let mut cursor = fm_end;
    while cursor < markdown.len() {
        let line_end = markdown[cursor..]
            .find('\n')
            .map(|i| cursor + i + 1)
            .unwrap_or(markdown.len());
        let line_content_end = markdown[cursor..line_end]
            .trim_end_matches(&['\r', '\n'][..])
            .len()
            + cursor;

        if is_offset_in_ranges(cursor, &fences) {
            // Treat fenced code lines as plain content (skip fence delimiter lines).
            let raw_line = &markdown[cursor..line_content_end];
            let trimmed = raw_line.trim();
            if !(trimmed.starts_with("```") || trimmed.starts_with("~~~")) {
                emit_plain_segment(
                    markdown,
                    cursor,
                    line_content_end,
                    &mut out,
                    &mut spans,
                    &mut pending_space_span,
                );
                if !out.is_empty() {
                    pending_space_span = Some((line_content_end, line_end));
                }
            }
            cursor = line_end;
            continue;
        }

        let raw_line = &markdown[cursor..line_content_end];
        if raw_line.trim().is_empty() {
            if !out.is_empty() {
                pending_space_span = Some((cursor, line_end));
            }
            cursor = line_end;
            continue;
        }

        // Skip structural line prefixes and trailing `^block-id`.
        let prefix_len = line_structural_prefix_len(raw_line);
        let content_start = cursor + prefix_len;
        let (without_id, _) = crate::block_id::strip_trailing_block_id(&markdown[content_start..line_content_end]);
        let content_end = content_start + without_id.len();

        emit_inline_markdown_segment(
            markdown,
            content_start,
            content_end,
            &mut out,
            &mut spans,
            &mut pending_space_span,
        );

        if !out.is_empty() {
            pending_space_span = Some((content_end, line_end));
        }
        cursor = line_end;
    }

    ProjectedText {
        text: out,
        char_spans: spans,
    }
}

fn push_visible_char(
    ch: char,
    byte_start: usize,
    byte_end: usize,
    out: &mut String,
    spans: &mut Vec<(usize, usize)>,
    pending_space_span: &mut Option<(usize, usize)>,
) {
    if ch.is_whitespace() {
        if !out.is_empty() && pending_space_span.is_none() {
            *pending_space_span = Some((byte_start, byte_end));
        }
        return;
    }
    if let Some(sp) = pending_space_span.take() {
        out.push(' ');
        spans.push(sp);
    }
    out.push(ch);
    spans.push((byte_start, byte_end));
}

fn emit_plain_segment(
    markdown: &str,
    start: usize,
    end: usize,
    out: &mut String,
    spans: &mut Vec<(usize, usize)>,
    pending_space_span: &mut Option<(usize, usize)>,
) {
    for (rel, ch) in markdown[start..end].char_indices() {
        let abs = start + rel;
        push_visible_char(ch, abs, abs + ch.len_utf8(), out, spans, pending_space_span);
    }
}

fn emit_inline_markdown_segment(
    markdown: &str,
    start: usize,
    end: usize,
    out: &mut String,
    spans: &mut Vec<(usize, usize)>,
    pending_space_span: &mut Option<(usize, usize)>,
) {
    let bytes = markdown.as_bytes();
    let mut i = start;

    while i < end {
        // Escaped character (`\*`, `\[`, etc.)
        if bytes[i] == b'\\' && i + 1 < end {
            if let Some(ch) = markdown[i + 1..end].chars().next() {
                push_visible_char(ch, i, i + 1 + ch.len_utf8(), out, spans, pending_space_span);
                i += 1 + ch.len_utf8();
                continue;
            }
        }

        // Wikilink `[[target|alias]]` or `[[target]]`
        if i + 1 < end && bytes[i] == b'[' && bytes[i + 1] == b'[' {
            if let Some(close_rel) = markdown[i + 2..end].find("]]") {
                let inner_start = i + 2;
                let inner_end = inner_start + close_rel;
                let inner = &markdown[inner_start..inner_end];
                let (disp_start, disp_end) = if let Some(pipe_rel) = inner.find('|') {
                    (inner_start + pipe_rel + 1, inner_end)
                } else {
                    (inner_start, inner_end)
                };
                emit_plain_segment(markdown, disp_start, disp_end, out, spans, pending_space_span);
                i = inner_end + 2;
                continue;
            }
        }

        // Markdown link `[label](url)`
        if bytes[i] == b'[' {
            if let Some(close_bracket_rel) = markdown[i + 1..end].find("](") {
                let label_start = i + 1;
                let label_end = label_start + close_bracket_rel;
                if let Some(close_paren_rel) = markdown[label_end + 2..end].find(')') {
                    emit_inline_markdown_segment(
                        markdown,
                        label_start,
                        label_end,
                        out,
                        spans,
                        pending_space_span,
                    );
                    i = label_end + 2 + close_paren_rel + 1;
                    continue;
                }
            }
        }

        // Two-char inline formatting tokens: ==, **, __, ~~
        if i + 1 < end {
            let pair = &bytes[i..i + 2];
            if pair == b"==" || pair == b"**" || pair == b"__" || pair == b"~~" {
                i += 2;
                continue;
            }
        }

        // Single-char inline formatting tokens: *, _, `
        if bytes[i] == b'*' || bytes[i] == b'_' || bytes[i] == b'`' {
            i += 1;
            continue;
        }

        let ch = markdown[i..end].chars().next().unwrap();
        push_visible_char(ch, i, i + ch.len_utf8(), out, spans, pending_space_span);
        i += ch.len_utf8();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utf16_utf8_roundtrip_cjk_and_emoji() {
        let s = "中文 😀 test";
        // '中'(1) '文'(1) ' '(1) '😀'(2) ' '(1) 't'(1)
        assert_eq!(utf16_to_utf8_offset(s, 0), Some(0));
        assert_eq!(utf16_to_utf8_offset(s, 2), Some("中文".len()));
        assert_eq!(utf16_to_utf8_offset(s, 5), Some("中文 😀".len()));
        assert_eq!(utf8_to_utf16_offset(s, "中文 😀".len()), 5);
    }

    #[test]
    fn detects_frontmatter_and_fences() {
        let doc = "---\ntitle: Demo\n---\n\n# Heading\n\n```rust\nfn main() {}\n```\n\nBody";
        assert_eq!(frontmatter_end_offset(doc), "---\ntitle: Demo\n---\n".len());
        let fences = fenced_code_ranges(doc);
        assert_eq!(fences.len(), 1);
        assert!(doc[fences[0].start..fences[0].end].starts_with("```rust"));
        assert_eq!(nearest_heading(doc, doc.len()), Some("Heading".to_string()));
    }

    #[test]
    fn detects_structural_prefixes() {
        assert_eq!(line_structural_prefix_len("Plain text"), 0);
        assert_eq!(line_structural_prefix_len("- list item"), 2);
        assert_eq!(line_structural_prefix_len("  - [x] task item"), 8);
        assert_eq!(line_structural_prefix_len("> > quoted"), 4);
        assert_eq!(line_structural_prefix_len("12. ordered"), 4);
        assert_eq!(line_structural_prefix_len("### Heading"), 4);
    }

    #[test]
    fn finds_enclosing_highlight() {
        let doc = "Before ==hello world== after";
        let pos = doc.find("world").unwrap();
        let span = find_enclosing_highlight(doc, pos).unwrap();
        assert_eq!(&doc[span.start..span.end], "==hello world==");
    }
}
