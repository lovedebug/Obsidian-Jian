use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::anchor::{normalize_visible_whitespace, LocatedRange};
use crate::annotation::SelectionGroup;
use crate::markdown::{
    fenced_code_ranges, find_highlight_spans_in_slice, frontmatter_end_offset,
    is_offset_in_ranges, project_markdown_to_visible_text,
};

/// Minimum context length (in normalized chars) required before enforcing zero-overlap rejection
/// on a unique exact match (prevents AC-04 mis-attachment after deleting one of two identical phrases).
pub const MIN_STRICT_CONTEXT_CHARS: usize = 4;

/// Minimum boundary context overlap (chars OR ratio) to consider a highlighted block at the same location.
pub const MIN_REWRITE_CONTEXT_CHARS: usize = 4;
pub const MIN_REWRITE_CONTEXT_RATIO: f64 = 0.40;

/// Minimum character bigram Sørensen–Dice similarity for rewrite detection inside an existing highlight.
pub const MIN_REWRITE_SIMILARITY: f64 = 0.45;
pub const SHORT_TEXT_MAX_CHARS: usize = 4;
pub const SHORT_TEXT_MIN_SIMILARITY: f64 = 0.50;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum RelocationResult {
    ExactMatch {
        range: LocatedRange,
    },
    RewrittenInHighlight {
        range: LocatedRange,
        current_text: String,
        similarity: f64,
    },
    Ambiguous {
        candidate_count: usize,
    },
    Unmatched,
}

/// Pre-projected source document reused across multiple `SelectionGroup` relocations.
/// Avoids repeating Markdown projection, UTF-16 offset scanning, and highlight span extraction.
pub struct PreparedSource<'a> {
    source_markdown: &'a str,
    projected: crate::markdown::ProjectedText,
    proj_chars: Vec<char>,
    proj_byte_to_char: Vec<(u32, u32)>,
    src_byte_to_utf16: Vec<(u32, u32)>,
    fm_end: usize,
    fences: Vec<crate::markdown::ByteRange>,
    highlight_spans: Vec<crate::markdown::ByteRange>,
}

impl<'a> PreparedSource<'a> {
    pub fn new(source_markdown: &'a str) -> Self {
        let projected = project_markdown_to_visible_text(source_markdown);

        let mut proj_chars = Vec::with_capacity(projected.char_spans.len());
        let mut proj_byte_to_char = Vec::with_capacity(projected.char_spans.len() + 1);
        for (idx, (b, ch)) in projected.text.char_indices().enumerate() {
            proj_chars.push(ch);
            proj_byte_to_char.push((b as u32, idx as u32));
        }
        proj_byte_to_char.push((projected.text.len() as u32, proj_chars.len() as u32));

        let mut src_byte_to_utf16 = Vec::with_capacity(source_markdown.len() / 2 + 1);
        let mut u16_pos = 0u32;
        for (b, ch) in source_markdown.char_indices() {
            src_byte_to_utf16.push((b as u32, u16_pos));
            u16_pos += ch.len_utf16() as u32;
        }
        src_byte_to_utf16.push((source_markdown.len() as u32, u16_pos));

        let fm_end = frontmatter_end_offset(source_markdown);
        let fences = fenced_code_ranges(source_markdown);
        let highlight_spans = find_highlight_spans_in_slice(&source_markdown[fm_end..]);

        Self {
            source_markdown,
            projected,
            proj_chars,
            proj_byte_to_char,
            src_byte_to_utf16,
            fm_end,
            fences,
            highlight_spans,
        }
    }

    fn proj_byte_to_char_idx(&self, byte_pos: usize) -> usize {
        let key = byte_pos as u32;
        match self.proj_byte_to_char.binary_search_by_key(&key, |&(b, _)| b) {
            Ok(idx) => self.proj_byte_to_char[idx].1 as usize,
            Err(idx) => self.proj_byte_to_char[idx.saturating_sub(1)].1 as usize,
        }
    }

    fn src_utf8_to_utf16(&self, utf8_offset: usize) -> usize {
        let clamped = utf8_offset.min(self.source_markdown.len()) as u32;
        match self
            .src_byte_to_utf16
            .binary_search_by_key(&clamped, |&(b, _)| b)
        {
            Ok(idx) => self.src_byte_to_utf16[idx].1 as usize,
            Err(idx) => self.src_byte_to_utf16[idx.saturating_sub(1)].1 as usize,
        }
    }

    fn char_window_to_located_range(&self, start_char: usize, end_char: usize) -> Option<LocatedRange> {
        let char_spans = &self.projected.char_spans;
        if start_char >= end_char || end_char > char_spans.len() {
            return None;
        }
        let start_utf8 = char_spans[start_char].0;
        let end_utf8 = char_spans[end_char - 1].1;
        Some(LocatedRange {
            start_utf16: self.src_utf8_to_utf16(start_utf8),
            end_utf16: self.src_utf8_to_utf16(end_utf8),
            start_utf8,
            end_utf8,
        })
    }

    pub fn relocate(&self, group: &SelectionGroup) -> RelocationResult {
        let exact_norm = normalize_visible_whitespace(&group.exact);
        if exact_norm.is_empty() || self.projected.text.is_empty() {
            return RelocationResult::Unmatched;
        }

        let exact_chars: Vec<char> = exact_norm.chars().collect();
        let prefix_chars: Vec<char> = normalize_visible_whitespace(&group.prefix)
            .chars()
            .collect();
        let suffix_chars: Vec<char> = normalize_visible_whitespace(&group.suffix)
            .chars()
            .collect();

        // Stage 1: Exact normalized visible-text candidates via stdlib Two-Way UTF-8 search
        let mut candidates: Vec<usize> = Vec::new();
        for (byte_pos, _) in self.projected.text.match_indices(&exact_norm) {
            candidates.push(self.proj_byte_to_char_idx(byte_pos));
        }

        if candidates.len() == 1 {
            let start = candidates[0];
            let end = start + exact_chars.len();
            let (p_ov, s_ov) =
                boundary_overlap(&self.proj_chars, start, end, &prefix_chars, &suffix_chars);

            // AC-04 anti-misattach guard: if both recorded prefix and suffix are substantial
            // and NEITHER has meaningful (>= 2 char) boundary overlap with the lone remaining match
            // (ignoring coincidental single punctuation like `，` or `.`), refuse to attach.
            let both_ctx_substantial = prefix_chars.len() >= MIN_STRICT_CONTEXT_CHARS
                && suffix_chars.len() >= MIN_STRICT_CONTEXT_CHARS;
            if !(both_ctx_substantial && p_ov < 2 && s_ov < 2) {
                if let Some(range) = self.char_window_to_located_range(start, end) {
                    return RelocationResult::ExactMatch { range };
                }
            }
        } else if candidates.len() > 1 {
            let mut best_score = 0usize;
            let mut best_indices: Vec<usize> = Vec::new();
            for &start in &candidates {
                let end = start + exact_chars.len();
                let (p_ov, s_ov) =
                    boundary_overlap(&self.proj_chars, start, end, &prefix_chars, &suffix_chars);
                let score = p_ov + s_ov;
                if score > best_score {
                    best_score = score;
                    best_indices.clear();
                    best_indices.push(start);
                } else if score == best_score {
                    best_indices.push(start);
                }
            }

            if best_score > 0 && best_indices.len() == 1 {
                let start = best_indices[0];
                let end = start + exact_chars.len();
                if let Some(range) = self.char_window_to_located_range(start, end) {
                    return RelocationResult::ExactMatch { range };
                }
            }

            return RelocationResult::Ambiguous {
                candidate_count: candidates.len(),
            };
        }

        // Stage 2: Detect in-place rewrites inside existing `==...==` highlight spans
        self.detect_rewrite_in_highlights(&exact_chars, &prefix_chars, &suffix_chars)
    }

    fn detect_rewrite_in_highlights(
        &self,
        exact_chars: &[char],
        prefix_chars: &[char],
        suffix_chars: &[char],
    ) -> RelocationResult {
        let char_spans = &self.projected.char_spans;
        let proj_chars = &self.proj_chars;
        let fm_end = self.fm_end;
        let fences = &self.fences;
        let spans = &self.highlight_spans;

        let is_short = exact_chars.len() <= SHORT_TEXT_MAX_CHARS;
        let min_sim = if is_short {
            SHORT_TEXT_MIN_SIMILARITY
        } else {
            MIN_REWRITE_SIMILARITY
        };

        struct RewriteCandidate {
            range: LocatedRange,
            current_text: String,
            similarity: f64,
        }

        let mut matches: Vec<RewriteCandidate> = Vec::new();

        for rel_span in spans {
            let abs_start = fm_end + rel_span.start;
            let abs_end = fm_end + rel_span.end;
            if is_offset_in_ranges(abs_start, fences) {
                continue;
            }

            // Map highlight byte span onto projected visible char indices
            let first_idx = match char_spans.iter().position(|&(_, e)| e > abs_start) {
                Some(i) => i,
                None => continue,
            };
            let last_idx = match char_spans.iter().rposition(|&(s, _)| s < abs_end) {
                Some(i) if i >= first_idx => i,
                _ => continue,
            };

            let hl_start = first_idx;
            let hl_end = last_idx + 1;
            let cand_chars = &proj_chars[hl_start..hl_end];
            if cand_chars.is_empty() {
                continue;
            }

            let (p_ov, s_ov) =
                boundary_overlap(proj_chars, hl_start, hl_end, prefix_chars, suffix_chars);
            let p_ok = context_side_matches(p_ov, prefix_chars.len());
            let s_ok = context_side_matches(s_ov, suffix_chars.len());

            let context_ok = if is_short {
                // Short phrases require both sides (when present) to match
                (prefix_chars.is_empty() || p_ok)
                    && (suffix_chars.is_empty() || s_ok)
                    && (p_ok || s_ok)
            } else {
                p_ok || s_ok
            };
            if !context_ok {
                continue;
            }

            let sim = dice_bigram_similarity(exact_chars, cand_chars);
            if sim < min_sim {
                continue;
            }

            if let Some(range) = self.char_window_to_located_range(hl_start, hl_end) {
                let current_text: String = cand_chars.iter().collect();
                matches.push(RewriteCandidate {
                    range,
                    current_text,
                    similarity: (sim * 1000.0).round() / 1000.0,
                });
            }
        }

        match matches.len() {
            0 => RelocationResult::Unmatched,
            1 => {
                let m = matches.remove(0);
                RelocationResult::RewrittenInHighlight {
                    range: m.range,
                    current_text: m.current_text,
                    similarity: m.similarity,
                }
            }
            n => RelocationResult::Ambiguous { candidate_count: n },
        }
    }
}

/// Strictly relocates an annotation `SelectionGroup` inside `source_markdown`.
/// Pure computation: never mutates disk or source text.
pub fn relocate_selection_group(
    source_markdown: &str,
    group: &SelectionGroup,
) -> RelocationResult {
    PreparedSource::new(source_markdown).relocate(group)
}

/// Relocates a batch of `SelectionGroup`s against `source_markdown`, projecting the source once.
pub fn relocate_selection_groups_batch(
    source_markdown: &str,
    groups: &[SelectionGroup],
) -> Vec<RelocationResult> {
    if groups.is_empty() {
        return Vec::new();
    }
    let prepared = PreparedSource::new(source_markdown);
    groups.iter().map(|g| prepared.relocate(g)).collect()
}

fn context_side_matches(overlap: usize, total: usize) -> bool {
    if total == 0 || overlap == 0 {
        return false;
    }
    overlap >= MIN_REWRITE_CONTEXT_CHARS || (overlap as f64 / total as f64) >= MIN_REWRITE_CONTEXT_RATIO
}

/// Computes suffix-of-prefix and prefix-of-suffix boundary overlap lengths around `[start, end)`.
/// Skips normalized whitespace right at the `[start, end)` boundary so full-paragraph or
/// blockquote highlights match trimmed `prefix_chars`/`suffix_chars` accurately.
fn boundary_overlap(
    proj_chars: &[char],
    start: usize,
    end: usize,
    prefix_chars: &[char],
    suffix_chars: &[char],
) -> (usize, usize) {
    let mut p_ov = 0usize;
    if !prefix_chars.is_empty() && start > 0 {
        let mut p_i = prefix_chars.len();
        let mut c_i = start;
        while c_i > 0 && proj_chars[c_i - 1].is_whitespace() {
            c_i -= 1;
        }
        while p_i > 0 && c_i > 0 && prefix_chars[p_i - 1] == proj_chars[c_i - 1] {
            p_ov += 1;
            p_i -= 1;
            c_i -= 1;
        }
    }

    let mut s_ov = 0usize;
    if !suffix_chars.is_empty() && end < proj_chars.len() {
        let mut c_end = end;
        while c_end < proj_chars.len() && proj_chars[c_end].is_whitespace() {
            c_end += 1;
        }
        let max_s = suffix_chars.len().min(proj_chars.len() - c_end);
        for k in 0..max_s {
            if suffix_chars[k] == proj_chars[c_end + k] {
                s_ov += 1;
            } else {
                break;
            }
        }
    }

    (p_ov, s_ov)
}

/// Sørensen–Dice similarity over character bigrams (works cleanly for both CJK and Latin).
pub fn dice_bigram_similarity(a: &[char], b: &[char]) -> f64 {
    if a.is_empty() && b.is_empty() {
        return 1.0;
    }
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    if a == b {
        return 1.0;
    }
    if a.len() < 2 || b.len() < 2 {
        let mut common = 0usize;
        let mut counts: HashMap<char, usize> = HashMap::new();
        for &c in a {
            *counts.entry(c).or_insert(0) += 1;
        }
        for &c in b {
            if let Some(cnt) = counts.get_mut(&c) {
                if *cnt > 0 {
                    *cnt -= 1;
                    common += 1;
                }
            }
        }
        return (2.0 * common as f64) / (a.len() + b.len()) as f64;
    }

    let mut bigrams: HashMap<(char, char), usize> = HashMap::with_capacity(a.len());
    for win in a.windows(2) {
        *bigrams.entry((win[0], win[1])).or_insert(0) += 1;
    }
    let mut intersection = 0usize;
    for win in b.windows(2) {
        if let Some(cnt) = bigrams.get_mut(&(win[0], win[1])) {
            if *cnt > 0 {
                *cnt -= 1;
                intersection += 1;
            }
        }
    }
    let total = (a.len() - 1) + (b.len() - 1);
    (2.0 * intersection as f64) / total as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    fn group(exact: &str, prefix: &str, suffix: &str) -> SelectionGroup {
        SelectionGroup {
            sid: "s-261230-k7m2a".into(),
            exact: exact.into(),
            prefix: prefix.into(),
            suffix: suffix.into(),
            excerpts: vec![],
            orphaned: false,
            archived: false,
            notes: vec![],
        }
    }

    #[test]
    fn refuses_misattach_when_first_identical_phrase_is_deleted() {
        // Original had two "同意" passages; first one was deleted, only second remains.
        let md = "第一章讨论了背景。\n\n第八章关于工程实践的总结我完全==同意==，尤其是自动化测试部分。";
        let g = group("同意", "第一章关于架构权衡的结论我非常", "，值得团队反复阅读。");
        assert_eq!(relocate_selection_group(md, &g), RelocationResult::Unmatched);
    }

    #[test]
    fn detects_minor_rewrite_inside_existing_highlight() {
        let md = "第一章指出==深度工作需要长期刻意练习==，否则难以持续产出高质量作品。";
        let g = group(
            "深度工作需要刻意练习",
            "第一章指出",
            "，否则难以持续产出高质量作品。",
        );
        match relocate_selection_group(md, &g) {
            RelocationResult::RewrittenInHighlight {
                current_text,
                similarity,
                ..
            } => {
                assert_eq!(current_text, "深度工作需要长期刻意练习");
                assert!(similarity >= MIN_REWRITE_SIMILARITY);
            }
            other => panic!("expected RewrittenInHighlight, got {other:?}"),
        }
    }

    #[test]
    fn returns_ambiguous_for_identical_context_duplicates() {
        let md = "结论：==同意==。\n\n结论：==同意==。";
        let g = group("同意", "结论：", "。");
        assert_eq!(
            relocate_selection_group(md, &g),
            RelocationResult::Ambiguous { candidate_count: 2 }
        );
    }

    #[test]
    fn relocates_full_blockquote_paragraph_across_boundary_spaces() {
        let md = "## 1. 95% 的工作在 Projects 里完成，5% 用 Tag\n\n> ==过去，我会开一堆终端标签页，在同一个代码仓库的多个本地检出目录之间来回切换。==\n\nProjects（项目）正好解决了这个问题。";
        let g = group(
            "过去，我会开一堆终端标签页，在同一个代码仓库的多个本地检出目录之间来回切换。",
            "1. 95% 的工作在 Projects 里完成，5% 用 Tag ",
            " Projects（项目）正好解决了这个问题。",
        );
        match relocate_selection_group(md, &g) {
            RelocationResult::ExactMatch { range } => {
                assert!(range.end_utf16 > range.start_utf16);
            }
            other => panic!("expected ExactMatch for full blockquote paragraph, got {other:?}"),
        }
    }

    #[test]
    fn batch_relocation_matches_single_relocation_with_emoji_and_rewrites() {
        let md = "# 🚀 标题\n\n前导文字 😀 ==中文高亮句子== 后续文字。\n\n> ==整段引用高亮内容。==\n\n改写前导 ==深度工作需要长期刻意练习== 改写后续。";
        let groups = vec![
            group("中文高亮句子", "前导文字 😀 ", " 后续文字。"),
            group("整段引用高亮内容。", "后续文字。 ", " 改写前导"),
            group("深度工作需要刻意练习", "改写前导 ", " 改写后续。"),
            group("完全不存在的句子", "前文", "后文"),
        ];
        let batch = relocate_selection_groups_batch(md, &groups);
        let singles: Vec<RelocationResult> = groups
            .iter()
            .map(|g| relocate_selection_group(md, g))
            .collect();
        assert_eq!(batch, singles);
        // Verify UTF-16 offset accounts for surrogate pair emoji 🚀 (2 UTF-16 units) and 😀 (2 UTF-16 units)
        if let RelocationResult::ExactMatch { range } = &batch[0] {
            let expected_u16 = md[..range.start_utf8].encode_utf16().count();
            assert_eq!(range.start_utf16, expected_u16);
        } else {
            panic!("expected ExactMatch for emoji-preceded highlight");
        }
    }
}
