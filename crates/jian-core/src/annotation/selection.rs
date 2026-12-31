use serde::{Deserialize, Serialize};

use crate::anchor::{build_text_quote, LocatedRange};
use crate::annotation::relocate::{PreparedSource, RelocationResult};
use crate::annotation::SelectionGroup;
use crate::highlight::{plan_highlight_edits, AnchorMode, HighlightPlan, TextEdit};
use crate::markdown::{
    fenced_code_ranges, find_enclosing_highlight, find_highlight_spans_in_slice,
    frontmatter_end_offset, is_offset_in_ranges, is_range_fully_in_ranges, utf16_to_utf8_offset,
    utf8_to_utf16_offset,
};
use crate::JianError;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum SelectionResolution {
    ReuseExistingGroup {
        sid: String,
        range: LocatedRange,
        exact: String,
        prefix: String,
        suffix: String,
    },
    ExpandExistingGroup {
        sid: String,
        highlight_plan: HighlightPlan,
        exact: String,
        prefix: String,
        suffix: String,
    },
    CreateNewGroup {
        highlight_plan: HighlightPlan,
        exact: String,
        prefix: String,
        suffix: String,
    },
    RejectCrossAnnotatedGroups {
        conflicting_sids: Vec<String>,
    },
}

/// Resolves a user selection against existing annotation groups and native `==...==` highlights (AC-15).
pub fn resolve_annotation_selection(
    source_markdown: &str,
    source_path: &str,
    start_utf16: usize,
    end_utf16: usize,
    existing_groups: &[SelectionGroup],
) -> Result<SelectionResolution, JianError> {
    let (sel_start_u16, sel_end_u16) = if start_utf16 <= end_utf16 {
        (start_utf16, end_utf16)
    } else {
        (end_utf16, start_utf16)
    };

    let raw_start = utf16_to_utf8_offset(source_markdown, sel_start_u16)
        .ok_or_else(|| JianError::InvalidRange("Selection start is out of bounds".into()))?;
    let raw_end = utf16_to_utf8_offset(source_markdown, sel_end_u16)
        .ok_or_else(|| JianError::InvalidRange("Selection end is out of bounds".into()))?;

    let fm_end = frontmatter_end_offset(source_markdown);
    let fences = fenced_code_ranges(source_markdown);

    let (eff_start, eff_end) = if raw_start == raw_end {
        if let Some(enclosing) = find_enclosing_highlight(source_markdown, raw_start) {
            (enclosing.start, enclosing.end)
        } else {
            return Err(JianError::EmptySelection);
        }
    } else {
        (raw_start, raw_end)
    };

    if eff_start < fm_end {
        return Err(JianError::InsideFrontmatter);
    }
    if is_range_fully_in_ranges(eff_start, eff_end, &fences) {
        return Err(JianError::InsideCodeBlock);
    }
    if source_markdown[eff_start..eff_end].trim().is_empty() {
        return Err(JianError::EmptySelection);
    }

    // 1. Relocate all existing SelectionGroups in this source note (project source once)
    let mut located_groups: Vec<(&SelectionGroup, LocatedRange)> = Vec::new();
    if !existing_groups.is_empty() {
        let prepared = PreparedSource::new(source_markdown);
        for g in existing_groups {
            match prepared.relocate(g) {
                RelocationResult::ExactMatch { range }
                | RelocationResult::RewrittenInHighlight { range, .. } => {
                    located_groups.push((g, range));
                }
                _ => {}
            }
        }
    }

    // 2. Find existing groups whose byte range intersects [eff_start, eff_end)
    let intersecting: Vec<(&SelectionGroup, LocatedRange)> = located_groups
        .into_iter()
        .filter(|(_, r)| ranges_intersect(eff_start, eff_end, r.start_utf8, r.end_utf8))
        .collect();

    if intersecting.len() >= 2 {
        let conflicting_sids = intersecting
            .into_iter()
            .map(|(g, _)| g.sid.clone())
            .collect();
        return Ok(SelectionResolution::RejectCrossAnnotatedGroups { conflicting_sids });
    }

    if intersecting.len() == 1 {
        let (group, group_range) = &intersecting[0];
        let fully_inside = eff_start >= group_range.start_utf8 && eff_end <= group_range.end_utf8;
        if fully_inside {
            let quote = build_text_quote(
                source_markdown,
                group_range.start_utf8,
                group_range.end_utf8,
            );
            let (exact, prefix, suffix) = quote
                .map(|q| {
                    (
                        q.exact,
                        q.prefix.unwrap_or_default(),
                        q.suffix.unwrap_or_default(),
                    )
                })
                .unwrap_or_else(|| {
                    (
                        group.exact.clone(),
                        group.prefix.clone(),
                        group.suffix.clone(),
                    )
                });
            return Ok(SelectionResolution::ReuseExistingGroup {
                sid: group.sid.clone(),
                range: group_range.clone(),
                exact,
                prefix,
                suffix,
            });
        }

        // Partial overlap with an existing annotated highlight: expand to union range
        let union_start = eff_start.min(group_range.start_utf8);
        let union_end = eff_end.max(group_range.end_utf8);
        let union_start_u16 = utf8_to_utf16_offset(source_markdown, union_start);
        let union_end_u16 = utf8_to_utf16_offset(source_markdown, union_end);
        let hl_plan = plan_highlight_edits(
            source_markdown,
            source_path,
            union_start_u16,
            union_end_u16,
            AnchorMode::TextQuote,
        )?;
        let (exact, prefix, suffix) = extract_anchor_from_updated(
            &hl_plan.updated_markdown,
            hl_plan.selection_start_utf8,
            hl_plan.selection_end_utf8,
            &hl_plan.extracted_text,
        );
        return Ok(SelectionResolution::ExpandExistingGroup {
            sid: group.sid.clone(),
            highlight_plan: hl_plan,
            exact,
            prefix,
            suffix,
        });
    }

    // 3. Intersects 0 existing annotated groups:
    // If non-empty selection lies strictly inside a single unannotated `==...==` span, expand to whole span (AC-15).
    let (final_start, final_end) =
        if let Some(enclosing) = find_enclosing_highlight_for_range(source_markdown, eff_start, eff_end) {
            (enclosing.start, enclosing.end)
        } else {
            (eff_start, eff_end)
        };

    let final_start_u16 = utf8_to_utf16_offset(source_markdown, final_start);
    let final_end_u16 = utf8_to_utf16_offset(source_markdown, final_end);
    let hl_plan = plan_highlight_edits(
        source_markdown,
        source_path,
        final_start_u16,
        final_end_u16,
        AnchorMode::TextQuote,
    )?;
    let (exact, prefix, suffix) = extract_anchor_from_updated(
        &hl_plan.updated_markdown,
        hl_plan.selection_start_utf8,
        hl_plan.selection_end_utf8,
        &hl_plan.extracted_text,
    );

    Ok(SelectionResolution::CreateNewGroup {
        highlight_plan: hl_plan,
        exact,
        prefix,
        suffix,
    })
}

/// Computes minimal UTF-16 `TextEdit`s that strip `==...==` highlight markers intersecting
/// `[start_utf16, end_utf16)` while preserving all underlying text and Markdown prefixes (AC-12).
pub fn plan_remove_highlight_edits(
    source_markdown: &str,
    start_utf16: usize,
    end_utf16: usize,
) -> Result<Vec<TextEdit>, JianError> {
    let (sel_start_u16, sel_end_u16) = if start_utf16 <= end_utf16 {
        (start_utf16, end_utf16)
    } else {
        (end_utf16, start_utf16)
    };

    let raw_start = utf16_to_utf8_offset(source_markdown, sel_start_u16)
        .ok_or_else(|| JianError::InvalidRange("Selection start is out of bounds".into()))?;
    let raw_end = utf16_to_utf8_offset(source_markdown, sel_end_u16)
        .ok_or_else(|| JianError::InvalidRange("Selection end is out of bounds".into()))?;

    let fm_end = frontmatter_end_offset(source_markdown);
    let fences = fenced_code_ranges(source_markdown);
    let spans = find_highlight_spans_in_slice(&source_markdown[fm_end..]);

    let mut edits: Vec<TextEdit> = Vec::new();
    for rel_span in spans {
        let abs_start = fm_end + rel_span.start;
        let abs_end = fm_end + rel_span.end;
        if is_offset_in_ranges(abs_start, &fences) {
            continue;
        }
        let touches = if raw_start == raw_end {
            raw_start >= abs_start && raw_start <= abs_end
        } else {
            ranges_intersect(raw_start, raw_end, abs_start, abs_end)
        };
        if !touches {
            continue;
        }

        // Strip opening `==` and closing `==` separately so inner text stays untouched
        let open_start_u16 = utf8_to_utf16_offset(source_markdown, abs_start);
        let open_end_u16 = utf8_to_utf16_offset(source_markdown, abs_start + 2);
        let close_start_u16 = utf8_to_utf16_offset(source_markdown, abs_end - 2);
        let close_end_u16 = utf8_to_utf16_offset(source_markdown, abs_end);

        edits.push(TextEdit {
            start_utf16: open_start_u16,
            end_utf16: open_end_u16,
            replacement: String::new(),
        });
        edits.push(TextEdit {
            start_utf16: close_start_u16,
            end_utf16: close_end_u16,
            replacement: String::new(),
        });
    }

    Ok(edits)
}

fn find_enclosing_highlight_for_range(
    markdown: &str,
    start: usize,
    end: usize,
) -> Option<crate::markdown::ByteRange> {
    let enclosing = find_enclosing_highlight(markdown, start)?;
    if end <= enclosing.end {
        Some(enclosing)
    } else {
        None
    }
}

fn extract_anchor_from_updated(
    updated_markdown: &str,
    sel_start_utf8: usize,
    sel_end_utf8: usize,
    fallback_exact: &str,
) -> (String, String, String) {
    let clamped_start = sel_start_utf8.min(updated_markdown.len());
    let clamped_end = sel_end_utf8.min(updated_markdown.len()).max(clamped_start);
    if let Some(q) = build_text_quote(updated_markdown, clamped_start, clamped_end) {
        return (
            q.exact,
            q.prefix.unwrap_or_default(),
            q.suffix.unwrap_or_default(),
        );
    }
    (fallback_exact.to_string(), String::new(), String::new())
}

fn ranges_intersect(a_start: usize, a_end: usize, b_start: usize, b_end: usize) -> bool {
    a_start < b_end && b_start < a_end
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u16_pos(md: &str, needle: &str) -> (usize, usize) {
        let start = md.find(needle).unwrap();
        let end = start + needle.len();
        (utf8_to_utf16_offset(md, start), utf8_to_utf16_offset(md, end))
    }

    fn make_group(sid: &str, exact: &str, prefix: &str, suffix: &str) -> SelectionGroup {
        SelectionGroup {
            sid: sid.into(),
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
    fn expands_subselection_inside_unannotated_highlight_and_reuses_existing_sid() {
        let md = "原文：==专注是一种能力==。";
        let (s, e) = u16_pos(md, "专注");
        let res = resolve_annotation_selection(md, "a.md", s, e, &[]).unwrap();
        match res {
            SelectionResolution::CreateNewGroup {
                highlight_plan,
                exact,
                ..
            } => {
                assert!(highlight_plan.already_highlighted);
                assert!(highlight_plan.edits.is_empty());
                assert_eq!(exact, "专注是一种能力");
            }
            other => panic!("expected CreateNewGroup, got {other:?}"),
        }

        let existing = vec![make_group("s-261230-k7m2a", "专注是一种能力", "原文：", "。")];
        let res2 = resolve_annotation_selection(md, "a.md", s, e, &existing).unwrap();
        assert!(matches!(
            res2,
            SelectionResolution::ReuseExistingGroup { ref sid, .. } if sid == "s-261230-k7m2a"
        ));
    }

    #[test]
    fn expands_partial_overlap_and_rejects_cross_annotated_highlights() {
        let md = "专注是一种==稀缺的能力==，需要刻意练习。";
        let existing = vec![make_group("s-261230-k7m2a", "稀缺的能力", "专注是一种", "，需要刻意练习。")];
        let (s, e) = u16_pos(md, "是一种==稀缺");
        let res = resolve_annotation_selection(md, "a.md", s, e, &existing).unwrap();
        match res {
            SelectionResolution::ExpandExistingGroup {
                sid,
                highlight_plan,
                ..
            } => {
                assert_eq!(sid, "s-261230-k7m2a");
                assert_eq!(
                    highlight_plan.updated_markdown,
                    "专注==是一种稀缺的能力==，需要刻意练习。"
                );
            }
            other => panic!("expected ExpandExistingGroup, got {other:?}"),
        }

        let md2 = "==专注==是一种==稀缺的能力==。";
        let two_groups = vec![
            make_group("s-261230-aaaaa", "专注", "", "是一种稀缺的能力。"),
            make_group("s-261230-bbbbb", "稀缺的能力", "专注是一种", "。"),
        ];
        let (s2, e2) = u16_pos(md2, "==专注==是一种==稀缺的能力==");
        let res2 = resolve_annotation_selection(md2, "a.md", s2, e2, &two_groups).unwrap();
        match res2 {
            SelectionResolution::RejectCrossAnnotatedGroups { conflicting_sids } => {
                assert_eq!(conflicting_sids, vec!["s-261230-aaaaa", "s-261230-bbbbb"]);
            }
            other => panic!("expected RejectCrossAnnotatedGroups, got {other:?}"),
        }
    }

    #[test]
    fn strips_highlight_markers_without_touching_list_prefixes_or_text() {
        let md = "- ==第一段重点==\n\n> ==第二段引用==\n";
        let edits = plan_remove_highlight_edits(md, 0, md.encode_utf16().count()).unwrap();
        assert_eq!(edits.len(), 4);
        // Apply edits in reverse UTF-16 order
        let mut units: Vec<u16> = md.encode_utf16().collect();
        for edit in edits.iter().rev() {
            units.splice(edit.start_utf16..edit.end_utf16, edit.replacement.encode_utf16());
        }
        let result = String::from_utf16(&units).unwrap();
        assert_eq!(result, "- 第一段重点\n\n> 第二段引用\n");
    }
}
