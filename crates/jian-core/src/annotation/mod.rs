pub mod format;
pub mod legacy;
pub mod merge;
pub mod path;
pub mod relocate;
pub mod scoped_dedup;
pub mod selection;

use serde::{Deserialize, Serialize};

pub const ANNOTATION_PROTOCOL_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnnotationDocument {
    pub version: u32,
    pub source_path: String,
    pub source_tag: String,
    pub source_title: String,
    pub groups: Vec<SelectionGroup>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SelectionGroup {
    pub sid: String,
    pub exact: String,
    pub prefix: String,
    pub suffix: String,
    #[serde(default)]
    pub excerpts: Vec<ExcerptRef>,
    #[serde(default)]
    pub orphaned: bool,
    #[serde(default)]
    pub archived: bool,
    pub notes: Vec<AnnotationNote>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExcerptRef {
    pub eid: String,
    pub target_path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snapshot_hint: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnnotationNote {
    pub id: String,
    pub created: String,
    pub updated: String,
    pub body: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "code", content = "detail", rename_all = "snake_case")]
pub enum AnnotationParseError {
    NotJianAnnotationFile,
    UnsupportedVersion(u32),
    CorruptSyntax { line: usize, message: String },
    InvalidDocument(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "code", content = "message", rename_all = "snake_case")]
pub enum PathError {
    EmptyPath,
    AbsolutePath(String),
    ParentTraversal(String),
    HiddenSegment(String),
    InvalidSourceTag(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MergeDocumentsResult {
    pub document: AnnotationDocument,
    pub added_groups: usize,
    pub merged_notes: usize,
    pub conflict_copies: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DuplicateEidOccurrence {
    pub source_path: String,
    pub sid: String,
    pub target_path: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DuplicateEidConflict {
    pub eid: String,
    pub occurrences: Vec<DuplicateEidOccurrence>,
}

fn is_lower_base36(b: u8) -> bool {
    b.is_ascii_lowercase() || b.is_ascii_digit()
}

/// Validates a source filename tag: 4..=8 lowercase base36 chars (default generated: 4).
pub fn is_valid_source_tag(tag: &str) -> bool {
    let bytes = tag.as_bytes();
    (4..=8).contains(&bytes.len()) && bytes.iter().all(|&b| is_lower_base36(b))
}

/// Validates a prefixed date+base36 ID: `<prefix>-YYMMDD-<4..=10 base36>` (e.g. `s-261230-k7m2a`).
/// Also permits optional `-conflict` suffix on merged conflict copies for note IDs.
pub fn is_valid_prefixed_id(id: &str, expected_prefix: u8, allow_conflict_suffix: bool) -> bool {
    let base = if allow_conflict_suffix {
        if let Some(pos) = id.find("-conflict") {
            let suffix = &id[pos + "-conflict".len()..];
            let valid_suffix = suffix.is_empty()
                || (suffix.starts_with('-')
                    && suffix.len() > 1
                    && suffix[1..].bytes().all(|b| b.is_ascii_digit()));
            if !valid_suffix {
                return false;
            }
            &id[..pos]
        } else {
            id
        }
    } else {
        id
    };

    let bytes = base.as_bytes();
    // `<p>-YYMMDD-<rand>` -> minimum length = 1 + 1 + 6 + 1 + 4 = 13, max = 19
    if bytes.len() < 13 || bytes.len() > 19 {
        return false;
    }
    if bytes[0] != expected_prefix || bytes[1] != b'-' || bytes[8] != b'-' {
        return false;
    }
    if !bytes[2..8].iter().all(|b| b.is_ascii_digit()) {
        return false;
    }
    bytes[9..].iter().all(|&b| is_lower_base36(b))
}

pub fn is_valid_sid(sid: &str) -> bool {
    is_valid_prefixed_id(sid, b's', false)
}

pub fn is_valid_eid(eid: &str) -> bool {
    is_valid_prefixed_id(eid, b'e', false)
}

pub fn is_valid_note_id(id: &str) -> bool {
    is_valid_prefixed_id(id, b'n', true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_combo1_ids_strictly() {
        assert!(is_valid_source_tag("k7m2"));
        assert!(is_valid_source_tag("a83f21"));
        assert!(!is_valid_source_tag("abc"));
        assert!(!is_valid_source_tag("K7M2"));
        assert!(!is_valid_source_tag("k7-2"));

        assert!(is_valid_sid("s-261230-k7m2a"));
        assert!(!is_valid_sid("e-261230-k7m2a"));
        assert!(!is_valid_sid("s-26123-k7m2a"));
        assert!(!is_valid_sid("s-261230-K7M2A"));

        assert!(is_valid_eid("e-261230-9p4xm"));
        assert!(!is_valid_eid("s-261230-9p4xm"));

        assert!(is_valid_note_id("n-261230-3q8vn"));
        assert!(is_valid_note_id("n-261230-3q8vn-conflict"));
        assert!(is_valid_note_id("n-261230-3q8vn-conflict-2"));
        assert!(!is_valid_note_id("n-261230-3q8vn-conflict-x"));
    }
}
