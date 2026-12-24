use std::collections::HashSet;

use crate::dedup::fnv1a_64;

/// Checks whether a line ends with an Obsidian block ID (e.g. ` ^a83f21`).
/// Returns `(content_without_block_id, Some(id_without_caret))`.
pub fn strip_trailing_block_id(line: &str) -> (&str, Option<&str>) {
    let trimmed_end = line.trim_end_matches(&[' ', '\t'][..]);
    let Some(caret_pos) = trimmed_end.rfind(" ^") else {
        return (line, None);
    };
    let candidate = &trimmed_end[caret_pos + 2..];
    if is_valid_block_id(candidate) {
        (&trimmed_end[..caret_pos], Some(candidate))
    } else {
        (line, None)
    }
}

/// Validates an Obsidian block ID token (alphanumeric or hyphen, 1..=64 chars).
pub fn is_valid_block_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

/// Collects all existing trailing block IDs across a Markdown document.
pub fn collect_existing_block_ids(markdown: &str) -> HashSet<String> {
    let mut ids = HashSet::new();
    for line in markdown.lines() {
        if let (_, Some(id)) = strip_trailing_block_id(line) {
            ids.insert(id.to_string());
        }
    }
    ids
}

/// Generates a deterministic 6-character lowercase hexadecimal Block ID,
/// resolving collisions deterministically against `existing_ids`.
pub fn generate_block_id(
    source_path: &str,
    block_text: &str,
    existing_ids: &HashSet<String>,
) -> String {
    let normalized = crate::dedup::normalize_for_dedup(block_text);
    for nonce in 0u64..10_000 {
        let seed = if nonce == 0 {
            format!("{source_path}\n{normalized}")
        } else {
            format!("{source_path}\n{normalized}\n{nonce}")
        };
        let hash = fnv1a_64(seed.as_bytes());
        let candidate = format!("{:06x}", (hash & 0x00ff_ffff) as u32);
        if !existing_ids.contains(&candidate) {
            return candidate;
        }
    }
    // Fallback with full 12-char hash if somehow 10,000 collisions occurred.
    let hash = fnv1a_64(format!("{source_path}\n{normalized}\nfallback").as_bytes());
    format!("{:012x}", hash & 0xffff_ffff_ffff)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_and_strips_block_id() {
        assert_eq!(
            strip_trailing_block_id("Hello ==world== ^a83f21"),
            ("Hello ==world==", Some("a83f21"))
        );
        assert_eq!(
            strip_trailing_block_id("Hello ^my-custom-id  "),
            ("Hello", Some("my-custom-id"))
        );
        assert_eq!(
            strip_trailing_block_id("No block id here"),
            ("No block id here", None)
        );
        assert_eq!(
            strip_trailing_block_id("Invalid ^bad_id"),
            ("Invalid ^bad_id", None)
        );
    }

    #[test]
    fn generates_deterministic_collision_free_ids() {
        let mut existing = HashSet::new();
        let id1 = generate_block_id("Clippings/A.md", "First paragraph", &existing);
        assert_eq!(id1.len(), 6);
        assert_eq!(
            id1,
            generate_block_id("Clippings/A.md", "First paragraph", &existing)
        );

        existing.insert(id1.clone());
        let id2 = generate_block_id("Clippings/A.md", "First paragraph", &existing);
        assert_ne!(id1, id2);
        assert_eq!(id2.len(), 6);
    }
}
