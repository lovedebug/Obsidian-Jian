/// Stable 64-bit FNV-1a hash (zero external dependencies, fast in WASM).
pub fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    hash
}

/// Normalizes excerpt text for deterministic hashing and deduplication.
pub fn normalize_for_dedup(text: &str) -> String {
    let mut cleaned = String::with_capacity(text.len());
    for line in text.lines() {
        let mut s = line.trim();
        // Strip leading blockquote or list prefixes used inside Daily Note templates
        loop {
            if let Some(rest) = s.strip_prefix("> ") {
                s = rest.trim_start();
            } else if let Some(rest) = s.strip_prefix('>') {
                s = rest.trim_start();
            } else if let Some(rest) = s.strip_prefix("- ") {
                s = rest.trim_start();
            } else if let Some(rest) = s.strip_prefix("* ") {
                s = rest.trim_start();
            } else if let Some(rest) = s.strip_prefix("+ ") {
                s = rest.trim_start();
            } else {
                break;
            }
        }
        let s = s.replace("==", "");
        let trimmed = s.trim();
        if trimmed.is_empty() {
            continue;
        }
        if !cleaned.is_empty() {
            cleaned.push(' ');
        }
        let mut prev_ws = false;
        for ch in trimmed.chars() {
            if ch.is_whitespace() {
                if !prev_ws {
                    cleaned.push(' ');
                    prev_ws = true;
                }
            } else {
                cleaned.push(ch);
                prev_ws = false;
            }
        }
    }
    cleaned
}

/// Computes a stable 16-char lowercase hex hash for an excerpt.
pub fn content_hash(text: &str) -> String {
    let normalized = normalize_for_dedup(text);
    format!("{:016x}", fnv1a_64(normalized.as_bytes()))
}

/// Checks whether a newly rendered excerpt already exists inside the article's subsection
/// of a Daily Note / target note (same-day idempotency).
pub fn is_duplicate_in_article_section(
    article_section: &str,
    rendered_excerpt: &str,
    raw_excerpt: &str,
) -> bool {
    let trimmed_rendered = rendered_excerpt.trim();
    if !trimmed_rendered.is_empty() {
        let padded_section = format!("\n\n{}\n\n", article_section.trim());
        let padded_excerpt = format!("\n\n{}\n\n", trimmed_rendered);
        if padded_section.contains(&padded_excerpt) {
            return true;
        }
    }

    let target_norm = normalize_for_dedup(raw_excerpt);
    if target_norm.is_empty() {
        return false;
    }

    // Compare against normalized section text to prevent duplicates even when
    // templates include timestamps ({{time}}) or minor formatting tweaks.
    let section_norm = normalize_for_dedup(article_section);
    section_norm.contains(&target_norm)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_and_detects_duplicates_across_multiline_and_timestamps() {
        let section = "- First paragraph.\n\n  Second paragraph.\n\n  Source: [[Clippings/A|A]] · [定位原文](<obsidian://margin?file=A>) 10:15\n";
        let raw = "First paragraph.\n\nSecond paragraph.";
        let rendered_later = "- First paragraph.\n\n  Second paragraph.\n\n  Source: [[Clippings/A|A]] · [定位原文](<obsidian://margin?file=A>) 10:30";
        assert!(is_duplicate_in_article_section(section, rendered_later, raw));

        let different = "Completely different quote.";
        assert!(!is_duplicate_in_article_section(
            section,
            "- Completely different quote.",
            different
        ));
    }
}
