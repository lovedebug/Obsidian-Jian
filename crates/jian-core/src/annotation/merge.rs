use std::collections::{HashMap, HashSet};

use crate::annotation::{
    AnnotationDocument, AnnotationParseError, DuplicateEidConflict, DuplicateEidOccurrence,
    MergeDocumentsResult, SelectionGroup,
};
use crate::annotation::path::normalize_vault_path;

/// Merges two annotation documents for the same `source_path` without silently losing text.
/// If the same `note.id` has different bodies, keeps the newer `updated` under the original ID
/// and preserves the other version under `<id>-conflict` (or `-conflict-N`).
pub fn merge_annotation_documents(
    primary: &AnnotationDocument,
    secondary: &AnnotationDocument,
) -> Result<MergeDocumentsResult, AnnotationParseError> {
    let norm_primary = normalize_vault_path(&primary.source_path);
    let norm_secondary = normalize_vault_path(&secondary.source_path);
    if norm_primary != norm_secondary {
        return Err(AnnotationParseError::InvalidDocument(format!(
            "cannot merge documents with different source_path: '{}' vs '{}'",
            primary.source_path, secondary.source_path
        )));
    }

    let mut merged = primary.clone();
    merged.source_path = norm_primary;
    let mut added_groups = 0usize;
    let mut merged_notes = 0usize;
    let mut conflict_copies = 0usize;

    let mut sid_index: HashMap<String, usize> = merged
        .groups
        .iter()
        .enumerate()
        .map(|(idx, g)| (g.sid.clone(), idx))
        .collect();

    for sec_group in &secondary.groups {
        if let Some(&idx) = sid_index.get(&sec_group.sid) {
            let target = &mut merged.groups[idx];
            merge_group_into(target, sec_group, &mut merged_notes, &mut conflict_copies);
        } else {
            let new_idx = merged.groups.len();
            merged.groups.push(sec_group.clone());
            sid_index.insert(sec_group.sid.clone(), new_idx);
            added_groups += 1;
            merged_notes += sec_group.notes.len();
        }
    }

    Ok(MergeDocumentsResult {
        document: merged,
        added_groups,
        merged_notes,
        conflict_copies,
    })
}

fn merge_group_into(
    target: &mut SelectionGroup,
    incoming: &SelectionGroup,
    merged_notes: &mut usize,
    conflict_copies: &mut usize,
) {
    // If either copy still considers the anchor active, do not mark it orphaned/archived.
    target.orphaned = target.orphaned && incoming.orphaned;
    target.archived = target.archived && incoming.archived;

    if target.prefix.is_empty() && !incoming.prefix.is_empty() {
        target.prefix = incoming.prefix.clone();
    }
    if target.suffix.is_empty() && !incoming.suffix.is_empty() {
        target.suffix = incoming.suffix.clone();
    }

    // Deduplicate excerpts by (eid, normalized target_path)
    let mut seen_excerpts: HashSet<(String, String)> = target
        .excerpts
        .iter()
        .map(|e| (e.eid.clone(), normalize_vault_path(&e.target_path)))
        .collect();
    for ex in &incoming.excerpts {
        let key = (ex.eid.clone(), normalize_vault_path(&ex.target_path));
        if seen_excerpts.insert(key) {
            target.excerpts.push(ex.clone());
        }
    }

    // Merge notes by id
    let mut used_ids: HashSet<String> = target.notes.iter().map(|n| n.id.clone()).collect();
    let mut id_to_idx: HashMap<String, usize> = target
        .notes
        .iter()
        .enumerate()
        .map(|(i, n)| (n.id.clone(), i))
        .collect();

    for inc_note in &incoming.notes {
        if let Some(&idx) = id_to_idx.get(&inc_note.id) {
            let existing = &mut target.notes[idx];
            if existing.body.trim() == inc_note.body.trim() {
                if inc_note.updated > existing.updated {
                    existing.updated = inc_note.updated.clone();
                }
                if !inc_note.created.is_empty()
                    && (existing.created.is_empty() || inc_note.created < existing.created)
                {
                    existing.created = inc_note.created.clone();
                }
            } else {
                // Keep newer updated under original id; preserve older as conflict copy.
                let conflict_id = allocate_conflict_id(&inc_note.id, &used_ids);
                used_ids.insert(conflict_id.clone());

                let conflict_note = if inc_note.updated > existing.updated {
                    let mut older = existing.clone();
                    older.id = conflict_id;
                    *existing = inc_note.clone();
                    older
                } else {
                    let mut copy = inc_note.clone();
                    copy.id = conflict_id;
                    copy
                };

                let new_idx = target.notes.len();
                id_to_idx.insert(conflict_note.id.clone(), new_idx);
                target.notes.push(conflict_note);
                *conflict_copies += 1;
                *merged_notes += 1;
            }
        } else {
            let new_idx = target.notes.len();
            used_ids.insert(inc_note.id.clone());
            id_to_idx.insert(inc_note.id.clone(), new_idx);
            target.notes.push(inc_note.clone());
            *merged_notes += 1;
        }
    }
}

fn allocate_conflict_id(base_id: &str, used: &HashSet<String>) -> String {
    let first = format!("{base_id}-conflict");
    if !used.contains(&first) {
        return first;
    }
    let mut n = 2usize;
    loop {
        let candidate = format!("{base_id}-conflict-{n}");
        if !used.contains(&candidate) {
            return candidate;
        }
        n += 1;
    }
}

/// Detects duplicate `eid` occurrences across all annotation documents (e.g. from copying an excerpt).
pub fn detect_duplicate_eids(docs: &[AnnotationDocument]) -> Vec<DuplicateEidConflict> {
    let mut by_eid: HashMap<String, Vec<DuplicateEidOccurrence>> = HashMap::new();
    for doc in docs {
        let source_path = normalize_vault_path(&doc.source_path);
        for group in &doc.groups {
            for ex in &group.excerpts {
                by_eid
                    .entry(ex.eid.clone())
                    .or_default()
                    .push(DuplicateEidOccurrence {
                        source_path: source_path.clone(),
                        sid: group.sid.clone(),
                        target_path: normalize_vault_path(&ex.target_path),
                    });
            }
        }
    }

    let mut conflicts: Vec<DuplicateEidConflict> = by_eid
        .into_iter()
        .filter(|(_, occs)| occs.len() > 1)
        .map(|(eid, occurrences)| DuplicateEidConflict { eid, occurrences })
        .collect();
    conflicts.sort_by(|a, b| a.eid.cmp(&b.eid));
    conflicts
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::annotation::{AnnotationNote, ExcerptRef, ANNOTATION_PROTOCOL_VERSION};

    fn sample_doc(tag: &str, notes: Vec<AnnotationNote>, excerpts: Vec<ExcerptRef>) -> AnnotationDocument {
        AnnotationDocument {
            version: ANNOTATION_PROTOCOL_VERSION,
            source_path: "阅读/深度工作.md".into(),
            source_tag: tag.into(),
            source_title: "深度工作".into(),
            groups: vec![SelectionGroup {
                sid: "s-261230-k7m2a".into(),
                exact: "深度工作需要刻意练习".into(),
                prefix: "第一章".into(),
                suffix: "。".into(),
                excerpts,
                orphaned: false,
                archived: false,
                notes,
            }],
        }
    }

    #[test]
    fn merges_dual_files_and_preserves_conflicting_note_bodies() {
        let doc1 = sample_doc(
            "k7m2",
            vec![AnnotationNote {
                id: "n-261230-3q8vn".into(),
                created: "2026-12-30T10:00:00+09:00".into(),
                updated: "2026-12-30T10:05:00+09:00".into(),
                body: "设备 A 的版本".into(),
            }],
            vec![ExcerptRef {
                eid: "e-261230-9p4xm".into(),
                target_path: "Daily/2026-12-30.md".into(),
                snapshot_hint: None,
            }],
        );
        let doc2 = sample_doc(
            "x9p1",
            vec![
                AnnotationNote {
                    id: "n-261230-3q8vn".into(),
                    created: "2026-12-30T10:00:00+09:00".into(),
                    updated: "2026-12-30T10:10:00+09:00".into(),
                    body: "设备 B 的更新版本".into(),
                },
                AnnotationNote {
                    id: "n-261230-8a1bc".into(),
                    created: "2026-12-30T10:12:00+09:00".into(),
                    updated: "2026-12-30T10:12:00+09:00".into(),
                    body: "另一条新想法".into(),
                },
            ],
            vec![ExcerptRef {
                eid: "e-261230-2b7cd".into(),
                target_path: "Reviews/DeepWork.md".into(),
                snapshot_hint: None,
            }],
        );

        let result = merge_annotation_documents(&doc1, &doc2).unwrap();
        assert_eq!(result.conflict_copies, 1);
        assert_eq!(result.document.groups[0].excerpts.len(), 2);
        assert_eq!(result.document.groups[0].notes.len(), 3);
        assert_eq!(result.document.groups[0].notes[0].body, "设备 B 的更新版本");
        assert_eq!(
            result.document.groups[0].notes[1].id,
            "n-261230-3q8vn-conflict"
        );
        assert_eq!(result.document.groups[0].notes[1].body, "设备 A 的版本");
    }

    #[test]
    fn detects_duplicate_eids_across_targets() {
        let doc = sample_doc(
            "k7m2",
            vec![],
            vec![
                ExcerptRef {
                    eid: "e-261230-9p4xm".into(),
                    target_path: "Daily/2026-12-30.md".into(),
                    snapshot_hint: None,
                },
                ExcerptRef {
                    eid: "e-261230-9p4xm".into(),
                    target_path: "Reviews/Copy.md".into(),
                    snapshot_hint: None,
                },
            ],
        );
        let conflicts = detect_duplicate_eids(&[doc]);
        assert_eq!(conflicts.len(), 1);
        assert_eq!(conflicts[0].eid, "e-261230-9p4xm");
        assert_eq!(conflicts[0].occurrences.len(), 2);
    }
}
