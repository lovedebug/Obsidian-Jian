use serde::{Deserialize, Serialize};

use crate::block_id::strip_trailing_block_id;
use crate::dedup::content_hash;
use crate::markdown::{
    fenced_code_ranges, find_highlight_spans_in_slice, frontmatter_end_offset, is_offset_in_ranges,
};

/// Structured highlight span extracted from a Markdown document (foundation for V2 real-time sync & CLI).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HighlightRecord {
    pub text: String,
    pub content_hash: String,
    pub start_utf8: usize,
    pub end_utf8: usize,
    pub block_id: Option<String>,
}

/// Extracts all `==...==` highlights from a Markdown document outside frontmatter and fenced code blocks.
pub fn extract_highlights(markdown: &str) -> Vec<HighlightRecord> {
    let fm_end = frontmatter_end_offset(markdown);
    let fences = fenced_code_ranges(markdown);
    let mut records = Vec::new();
    let mut cursor = fm_end;

    while cursor < markdown.len() {
        let line_end = markdown[cursor..]
            .find('\n')
            .map(|i| cursor + i + 1)
            .unwrap_or(markdown.len());
        if !is_offset_in_ranges(cursor, &fences) {
            let line = markdown[cursor..line_end].trim_end_matches(&['\r', '\n'][..]);
            let (_, block_id) = strip_trailing_block_id(line);
            for span in find_highlight_spans_in_slice(line) {
                let inner = &line[span.start + 2..span.end - 2];
                if !inner.trim().is_empty() {
                    records.push(HighlightRecord {
                        text: inner.to_string(),
                        content_hash: content_hash(inner),
                        start_utf8: cursor + span.start,
                        end_utf8: cursor + span.end,
                        block_id: block_id.map(str::to_string),
                    });
                }
            }
        }
        cursor = line_end;
    }

    records
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_highlights_for_v2_sync_foundation() {
        let md = "---\ntitle: A\n---\n\nText ==one== and ==two== ^abc123\n\n```\n==ignored==\n```\n";
        let records = extract_highlights(md);
        assert_eq!(records.len(), 2);
        assert_eq!(records[0].text, "one");
        assert_eq!(records[0].block_id.as_deref(), Some("abc123"));
        assert_eq!(records[1].text, "two");
    }
}
