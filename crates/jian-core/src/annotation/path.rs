use crate::annotation::{is_valid_source_tag, PathError};
use crate::strip_md_extension;

const MAX_SANITIZED_BASENAME_CHARS: usize = 60;

/// Normalizes vault-relative paths to forward slashes with no leading/trailing slashes.
pub fn normalize_vault_path(path: &str) -> String {
    let replaced = path.trim().replace('\\', "/");
    let mut parts = Vec::new();
    for seg in replaced.split('/') {
        let s = seg.trim();
        if !s.is_empty() {
            parts.push(s);
        }
    }
    parts.join("/")
}

/// Validates that an annotation storage directory is a legal, visible vault-relative path.
/// Rejects empty paths, absolute paths, `..` traversal, and any `.`-prefixed hidden segment.
pub fn validate_annotation_dir(dir: &str) -> Result<String, PathError> {
    let raw = dir.trim();
    if raw.is_empty() {
        return Err(PathError::EmptyPath);
    }

    let replaced = raw.replace('\\', "/");
    if replaced.starts_with('/') || is_windows_drive_prefix(&replaced) {
        return Err(PathError::AbsolutePath(raw.to_string()));
    }

    let mut clean_segments = Vec::new();
    for seg in replaced.split('/') {
        if seg.is_empty() {
            continue;
        }
        let trimmed = seg.trim();
        if trimmed == ".." {
            return Err(PathError::ParentTraversal(raw.to_string()));
        }
        if trimmed.starts_with('.') {
            return Err(PathError::HiddenSegment(trimmed.to_string()));
        }
        clean_segments.push(trimmed);
    }

    if clean_segments.is_empty() {
        return Err(PathError::EmptyPath);
    }

    Ok(clean_segments.join("/"))
}

fn is_windows_drive_prefix(path: &str) -> bool {
    let bytes = path.as_bytes();
    bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':'
}

/// Hard anti-nesting rule (ADR-0006 / ADR-0007):
/// Returns true if `file_path` ends with `.jian.md` (case-insensitive)
/// OR resides inside the configured visible `annotation_dir`.
pub fn is_protected_annotation_file(file_path: &str, annotation_dir: &str) -> bool {
    let norm_file = normalize_vault_path(file_path);
    if norm_file.is_empty() {
        return false;
    }

    if norm_file.to_ascii_lowercase().ends_with(".jian.md") {
        return true;
    }

    if let Ok(norm_dir) = validate_annotation_dir(annotation_dir) {
        let lower_file = norm_file.to_ascii_lowercase();
        let lower_dir = norm_dir.to_ascii_lowercase();
        if lower_file == lower_dir || lower_file.starts_with(&format!("{lower_dir}/")) {
            return true;
        }
    }

    false
}

/// Sanitizes a source note basename for flat `<name>--<tag>.jian.md` filenames.
pub fn sanitize_source_title(source_path: &str) -> String {
    let norm = normalize_vault_path(source_path);
    let basename = norm.rsplit('/').next().unwrap_or(&norm);
    let stem = strip_md_extension(basename);

    let mut cleaned = String::with_capacity(stem.len());
    let mut prev_space = false;
    for ch in stem.chars() {
        let is_illegal = ch.is_control()
            || matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|');
        if is_illegal || ch.is_whitespace() {
            if !prev_space && !cleaned.is_empty() {
                cleaned.push(' ');
                prev_space = true;
            }
        } else {
            cleaned.push(ch);
            prev_space = false;
        }
    }

    let trimmed = cleaned.trim_matches(|c: char| c == ' ' || c == '.');
    let truncated: String = trimmed.chars().take(MAX_SANITIZED_BASENAME_CHARS).collect();
    let final_name = truncated.trim_end_matches(|c: char| c == ' ' || c == '.');

    if final_name.is_empty() {
        "note".to_string()
    } else {
        final_name.to_string()
    }
}

/// Builds a flat annotation filename: `<sanitized_source_name>--<source_tag>.jian.md`.
pub fn build_annotation_filename(source_path: &str, source_tag: &str) -> Result<String, PathError> {
    if !is_valid_source_tag(source_tag) {
        return Err(PathError::InvalidSourceTag(source_tag.to_string()));
    }
    let name = sanitize_source_title(source_path);
    Ok(format!("{name}--{source_tag}.jian.md"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_hidden_and_escaping_annotation_dirs() {
        assert_eq!(validate_annotation_dir("Annotations"), Ok("Annotations".into()));
        assert_eq!(
            validate_annotation_dir("Jian/Annotations/"),
            Ok("Jian/Annotations".into())
        );
        assert!(matches!(
            validate_annotation_dir(".annotations"),
            Err(PathError::HiddenSegment(_))
        ));
        assert!(matches!(
            validate_annotation_dir("Notes/.hidden"),
            Err(PathError::HiddenSegment(_))
        ));
        assert!(matches!(
            validate_annotation_dir("../outside"),
            Err(PathError::ParentTraversal(_))
        ));
        assert!(matches!(
            validate_annotation_dir("/etc/notes"),
            Err(PathError::AbsolutePath(_))
        ));
        assert!(matches!(
            validate_annotation_dir("C:\\Notes"),
            Err(PathError::AbsolutePath(_))
        ));
        assert!(matches!(validate_annotation_dir("   "), Err(PathError::EmptyPath)));
    }

    #[test]
    fn enforces_anti_nesting_rule() {
        assert!(is_protected_annotation_file(
            "Annotations/深度工作--k7m2.jian.md",
            "Annotations"
        ));
        assert!(is_protected_annotation_file(
            "Annotations/unrelated.md",
            "Annotations"
        ));
        assert!(is_protected_annotation_file(
            "Elsewhere/moved--k7m2.JIAN.MD",
            "Annotations"
        ));
        assert!(!is_protected_annotation_file(
            "AnnotationsBackup/book.md",
            "Annotations"
        ));
        assert!(!is_protected_annotation_file(
            "Reading/深度工作.md",
            "Annotations"
        ));
    }

    #[test]
    fn builds_clean_flat_filenames() {
        assert_eq!(
            build_annotation_filename("阅读/深度工作.md", "k7m2"),
            Ok("深度工作--k7m2.jian.md".into())
        );
        assert_eq!(
            build_annotation_filename("Notes/A:B*C?D.md", "k7m2"),
            Ok("A B C D--k7m2.jian.md".into())
        );
        assert_eq!(
            build_annotation_filename("...", "k7m2"),
            Ok("note--k7m2.jian.md".into())
        );
        assert!(build_annotation_filename("Book.md", "BAD").is_err());
    }
}
