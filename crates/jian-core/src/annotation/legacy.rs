use serde::{Deserialize, Serialize};

use crate::anchor::normalize_visible_whitespace;
use crate::annotation::path::normalize_vault_path;
use crate::annotation::{is_valid_eid, is_valid_sid, AnnotationDocument, AnnotationParseError};
use crate::highlight::TextEdit;
use crate::markdown::{utf16_to_utf8_offset, utf8_to_utf16_offset};
use crate::{build_jian_protocol_uri_with_ids, parse_jian_protocol_uri};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LegacyBindCandidate {
    pub link_start_utf16: usize,
    pub link_end_utf16: usize,
    pub source_path: String,
    pub sid: String,
    pub exact: String,
}

/// Scans a single opened note for V1 legacy `obsidian://jian?...` links (without `sid`/`eid`)
/// and matches them against already-indexed `AnnotationDocument`s without any full-vault scan.
/// Only emits a candidate when a single unambiguous `SelectionGroup` matches.
pub fn find_legacy_excerpt_candidates(
    target_markdown: &str,
    indexed_docs: &[AnnotationDocument],
) -> Vec<LegacyBindCandidate> {
    let mut results = Vec::new();
    let mut search_from = 0usize;

    while let Some(rel_idx) = target_markdown[search_from..].find("obsidian://jian?") {
        let abs_start = search_from + rel_idx;
        let abs_end = find_uri_end(target_markdown, abs_start);
        search_from = abs_end;

        let raw_uri = &target_markdown[abs_start..abs_end];
        let parsed = match parse_jian_protocol_uri(raw_uri) {
            Some(p) => p,
            None => continue,
        };

        // Already upgraded to sid/eid
        if parsed.sid.is_some() || parsed.eid.is_some() {
            continue;
        }
        let quote = match parsed.quote {
            Some(q) => q,
            None => continue,
        };
        let target_exact = normalize_visible_whitespace(&quote.exact);
        if target_exact.is_empty() {
            continue;
        }

        let norm_file = normalize_vault_path(&parsed.file);
        let mut matched_sids: Vec<(String, String)> = Vec::new();

        for doc in indexed_docs {
            if normalize_vault_path(&doc.source_path) != norm_file {
                continue;
            }
            for g in &doc.groups {
                if normalize_visible_whitespace(&g.exact) != target_exact {
                    continue;
                }
                // Reject contradictory context if both legacy quote and group carry context
                if context_contradicts(quote.prefix.as_deref(), &g.prefix)
                    || context_contradicts(quote.suffix.as_deref(), &g.suffix)
                {
                    continue;
                }
                matched_sids.push((g.sid.clone(), g.exact.clone()));
            }
        }

        // Only offer binding when unambiguous (exactly 1 matching sid)
        if matched_sids.len() == 1 {
            let (sid, exact) = matched_sids.remove(0);
            results.push(LegacyBindCandidate {
                link_start_utf16: utf8_to_utf16_offset(target_markdown, abs_start),
                link_end_utf16: utf8_to_utf16_offset(target_markdown, abs_end),
                source_path: norm_file,
                sid,
                exact,
            });
        }
    }

    results
}

/// Computes a surgical UTF-16 `TextEdit` that upgrades a legacy `obsidian://jian?...` link
/// with `sid` and `eid` while leaving all surrounding user-edited text untouched.
pub fn patch_legacy_excerpt_uri(
    target_markdown: &str,
    link_start_utf16: usize,
    link_end_utf16: usize,
    sid: &str,
    eid: &str,
) -> Result<TextEdit, AnnotationParseError> {
    if !is_valid_sid(sid) {
        return Err(AnnotationParseError::InvalidDocument(format!(
            "invalid sid '{sid}'"
        )));
    }
    if !is_valid_eid(eid) {
        return Err(AnnotationParseError::InvalidDocument(format!(
            "invalid eid '{eid}'"
        )));
    }

    let start_utf8 = utf16_to_utf8_offset(target_markdown, link_start_utf16).ok_or_else(|| {
        AnnotationParseError::InvalidDocument("link_start_utf16 out of bounds".into())
    })?;
    let end_utf8 = utf16_to_utf8_offset(target_markdown, link_end_utf16).ok_or_else(|| {
        AnnotationParseError::InvalidDocument("link_end_utf16 out of bounds".into())
    })?;
    if start_utf8 >= end_utf8 {
        return Err(AnnotationParseError::InvalidDocument(
            "invalid legacy link range".into(),
        ));
    }

    let raw_uri = &target_markdown[start_utf8..end_utf8];
    let parsed = parse_jian_protocol_uri(raw_uri).ok_or_else(|| {
        AnnotationParseError::InvalidDocument("target range is not a valid obsidian://jian URI".into())
    })?;

    let upgraded = build_jian_protocol_uri_with_ids(
        parsed.vault.as_deref().unwrap_or(""),
        &parsed.file,
        parsed.quote.as_ref(),
        parsed.section.as_deref(),
        Some(sid),
        Some(eid),
    );

    Ok(TextEdit {
        start_utf16: link_start_utf16,
        end_utf16: link_end_utf16,
        replacement: upgraded,
    })
}

fn find_uri_end(text: &str, start: usize) -> usize {
    let bytes = text.as_bytes();
    let mut i = start;
    while i < bytes.len() {
        let b = bytes[i];
        if b.is_ascii_whitespace() || matches!(b, b'>' | b')' | b']' | b'"' | b'\'') {
            break;
        }
        i += 1;
    }
    i
}

fn context_contradicts(a: Option<&str>, b: &str) -> bool {
    let a_norm = a.map(normalize_visible_whitespace).unwrap_or_default();
    let b_norm = normalize_visible_whitespace(b);
    if a_norm.len() < 4 || b_norm.len() < 4 {
        return false;
    }
    !(a_norm.contains(&b_norm) || b_norm.contains(&a_norm))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::anchor::TextQuoteSelector;
    use crate::annotation::{SelectionGroup, ANNOTATION_PROTOCOL_VERSION};
    use crate::build_jian_protocol_uri;

    #[test]
    fn finds_unambiguous_legacy_link_and_patches_sid_eid() {
        let legacy_uri = build_jian_protocol_uri(
            "Notes",
            "阅读/深度工作.md",
            Some(&TextQuoteSelector {
                selector_type: "TextQuoteSelector".into(),
                exact: "深度工作需要刻意练习".into(),
                prefix: Some("第一章指出".into()),
                suffix: Some("，否则难以持续产出。".into()),
            }),
            Some("第一章"),
        );
        let target_md = format!("- 手改后的摘录文字\n\n  Source: [[阅读/深度工作|深度工作]] · [定位原文](<{legacy_uri}>)\n");

        let doc = AnnotationDocument {
            version: ANNOTATION_PROTOCOL_VERSION,
            source_path: "阅读/深度工作.md".into(),
            source_tag: "k7m2".into(),
            source_title: "深度工作".into(),
            groups: vec![SelectionGroup {
                sid: "s-261230-k7m2a".into(),
                exact: "深度工作需要刻意练习".into(),
                prefix: "第一章指出".into(),
                suffix: "，否则难以持续产出。".into(),
                excerpts: vec![],
                orphaned: false,
                archived: false,
                notes: vec![],
            }],
        };

        let candidates = find_legacy_excerpt_candidates(&target_md, &[doc]);
        assert_eq!(candidates.len(), 1);
        assert_eq!(candidates[0].sid, "s-261230-k7m2a");

        let edit = patch_legacy_excerpt_uri(
            &target_md,
            candidates[0].link_start_utf16,
            candidates[0].link_end_utf16,
            "s-261230-k7m2a",
            "e-261230-9p4xm",
        )
        .unwrap();

        let mut units: Vec<u16> = target_md.encode_utf16().collect();
        units.splice(edit.start_utf16..edit.end_utf16, edit.replacement.encode_utf16());
        let patched = String::from_utf16(&units).unwrap();

        assert!(patched.starts_with("- 手改后的摘录文字"));
        assert!(patched.contains("sid=s-261230-k7m2a"));
        assert!(patched.contains("eid=e-261230-9p4xm"));
    }
}
