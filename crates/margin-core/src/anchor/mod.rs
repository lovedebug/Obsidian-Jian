use serde::{Deserialize, Serialize};

use crate::markdown::{project_markdown_to_visible_text, utf8_to_utf16_offset};

/// W3C Web Annotation Data Model TextQuoteSelector.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TextQuoteSelector {
    #[serde(rename = "type")]
    pub selector_type: String,
    pub exact: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prefix: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub suffix: Option<String>,
}

const CONTEXT_CHARS: usize = 32;

/// Normalizes visible text by collapsing whitespace runs into a single ASCII space and trimming.
pub fn normalize_visible_whitespace(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_ws = false;
    for ch in input.chars() {
        if ch.is_whitespace() {
            if !out.is_empty() && !in_ws {
                out.push(' ');
                in_ws = true;
            }
        } else {
            out.push(ch);
            in_ws = false;
        }
    }
    if out.ends_with(' ') {
        out.pop();
    }
    out
}

/// Builds a W3C TextQuoteSelector from a byte selection in raw Markdown.
pub fn build_text_quote(
    markdown: &str,
    start_utf8: usize,
    end_utf8: usize,
) -> Option<TextQuoteSelector> {
    let projected = project_markdown_to_visible_text(markdown);
    if projected.char_spans.is_empty() {
        return None;
    }

    let first_idx = projected
        .char_spans
        .iter()
        .position(|&(_, span_end)| span_end > start_utf8)?;
    let last_idx = projected
        .char_spans
        .iter()
        .rposition(|&(span_start, _)| span_start < end_utf8)?;
    if first_idx > last_idx {
        return None;
    }

    let chars: Vec<char> = projected.text.chars().collect();
    // Trim leading/trailing normalized space inside the captured char window.
    let mut sel_start = first_idx;
    let mut sel_end = last_idx + 1;
    while sel_start < sel_end && chars[sel_start].is_whitespace() {
        sel_start += 1;
    }
    while sel_end > sel_start && chars[sel_end - 1].is_whitespace() {
        sel_end -= 1;
    }
    if sel_start >= sel_end {
        return None;
    }

    let exact: String = chars[sel_start..sel_end].iter().collect();
    if exact.trim().is_empty() {
        return None;
    }

    let prefix_start = sel_start.saturating_sub(CONTEXT_CHARS);
    let prefix_str: String = chars[prefix_start..sel_start].iter().collect();
    let suffix_end = (sel_end + CONTEXT_CHARS).min(chars.len());
    let suffix_str: String = chars[sel_end..suffix_end].iter().collect();

    Some(TextQuoteSelector {
        selector_type: "TextQuoteSelector".to_string(),
        exact,
        prefix: if prefix_str.is_empty() {
            None
        } else {
            Some(prefix_str)
        },
        suffix: if suffix_str.is_empty() {
            None
        } else {
            Some(suffix_str)
        },
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LocatedRange {
    pub start_utf16: usize,
    pub end_utf16: usize,
    pub start_utf8: usize,
    pub end_utf8: usize,
}

/// Resolves a TextQuoteSelector back to its exact UTF-8 & UTF-16 range inside raw Markdown.
/// Uses `prefix` and `suffix` context to disambiguate repeated passages and refuses unresolved ambiguity.
pub fn locate_quote_in_markdown(
    markdown: &str,
    selector: &TextQuoteSelector,
) -> Option<LocatedRange> {
    let exact = normalize_visible_whitespace(&selector.exact);
    if exact.is_empty() {
        return None;
    }

    let projected = project_markdown_to_visible_text(markdown);
    if projected.text.is_empty() {
        return None;
    }

    let proj_chars: Vec<char> = projected.text.chars().collect();
    let exact_chars: Vec<char> = exact.chars().collect();
    if exact_chars.len() > proj_chars.len() {
        return None;
    }

    // Collect all exact candidate char-index windows.
    let mut candidates: Vec<usize> = Vec::new();
    for start in 0..=(proj_chars.len() - exact_chars.len()) {
        if proj_chars[start..start + exact_chars.len()] == exact_chars[..] {
            candidates.push(start);
        }
    }

    if candidates.is_empty() {
        return None;
    }

    let chosen_char_start = if candidates.len() == 1 {
        let start = candidates[0];
        // Even for a single candidate, verify provided context isn't completely contradictory
        // only when both prefix and suffix are long and completely absent? No: tolerate minor edits
        // around a unique match, while using context to disambiguate multiple matches.
        // Wait: if prefix/suffix are provided AND there are multiple candidates, disambiguate strictly.
        start
    } else {
        let prefix_norm = selector
            .prefix
            .as_deref()
            .map(normalize_visible_whitespace)
            .unwrap_or_default();
        let suffix_norm = selector
            .suffix
            .as_deref()
            .map(normalize_visible_whitespace)
            .unwrap_or_default();

        if prefix_norm.is_empty() && suffix_norm.is_empty() {
            return None;
        }

        let prefix_chars: Vec<char> = prefix_norm.chars().collect();
        let suffix_chars: Vec<char> = suffix_norm.chars().collect();

        let mut scored: Vec<(usize, usize)> = candidates
            .iter()
            .map(|&start| {
                let end = start + exact_chars.len();
                let pre_score = common_suffix_len(&proj_chars[..start], &prefix_chars);
                let suf_score = common_prefix_len(&proj_chars[end..], &suffix_chars);
                (start, pre_score + suf_score)
            })
            .collect();

        scored.sort_by(|a, b| b.1.cmp(&a.1));
        if scored[0].1 == 0 {
            return None;
        }
        if scored.len() > 1 && scored[0].1 == scored[1].1 {
            return None;
        }
        scored[0].0
    };

    let chosen_char_end = chosen_char_start + exact_chars.len() - 1;
    let start_utf8 = projected.char_spans[chosen_char_start].0;
    let end_utf8 = projected.char_spans[chosen_char_end].1;

    Some(LocatedRange {
        start_utf16: utf8_to_utf16_offset(markdown, start_utf8),
        end_utf16: utf8_to_utf16_offset(markdown, end_utf8),
        start_utf8,
        end_utf8,
    })
}

fn common_suffix_len(haystack: &[char], needle: &[char]) -> usize {
    let h_trimmed = trim_trailing_ws(haystack);
    let n_trimmed = trim_trailing_ws(needle);
    let mut count = 0usize;
    let mut hi = h_trimmed.len();
    let mut ni = n_trimmed.len();
    while hi > 0 && ni > 0 && h_trimmed[hi - 1] == n_trimmed[ni - 1] {
        count += 1;
        hi -= 1;
        ni -= 1;
    }
    count
}

fn common_prefix_len(haystack: &[char], needle: &[char]) -> usize {
    let h_trimmed = trim_leading_ws(haystack);
    let n_trimmed = trim_leading_ws(needle);
    let mut count = 0usize;
    let limit = h_trimmed.len().min(n_trimmed.len());
    while count < limit && h_trimmed[count] == n_trimmed[count] {
        count += 1;
    }
    count
}

fn trim_trailing_ws(slice: &[char]) -> &[char] {
    let mut end = slice.len();
    while end > 0 && slice[end - 1].is_whitespace() {
        end -= 1;
    }
    &slice[..end]
}

fn trim_leading_ws(slice: &[char]) -> &[char] {
    let mut start = 0;
    while start < slice.len() && slice[start].is_whitespace() {
        start += 1;
    }
    &slice[start..]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_cross_paragraph_chinese_and_inline_markup() {
        let md = "# 标题\n\n第一段 **重点** 文字。\n\n第二段 ==已高亮== 内容在这里。";
        let start = md.find("**重点**").unwrap();
        let end = md.find("内容").unwrap() + "内容".len();

        let quote = build_text_quote(md, start, end).unwrap();
        assert_eq!(quote.exact, "重点 文字。 第二段 已高亮 内容");

        let located = locate_quote_in_markdown(md, &quote).unwrap();
        assert!(located.start_utf8 <= md.find("重点").unwrap());
        assert!(located.end_utf8 >= end);
    }

    #[test]
    fn disambiguates_repeated_text_using_prefix_and_suffix() {
        let md = "Before A target after A.\n\nBefore B target after B.";
        let second_start = md.rfind("target").unwrap();
        let second_end = second_start + "target".len();

        let quote = build_text_quote(md, second_start, second_end).unwrap();
        let located = locate_quote_in_markdown(md, &quote).unwrap();
        assert_eq!(located.start_utf8, second_start);
        assert_eq!(located.end_utf8, second_end);

        // Unqualified ambiguity returns None
        let ambiguous = TextQuoteSelector {
            selector_type: "TextQuoteSelector".into(),
            exact: "target".into(),
            prefix: None,
            suffix: None,
        };
        assert_eq!(locate_quote_in_markdown(md, &ambiguous), None);
    }
}
