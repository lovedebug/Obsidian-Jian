use serde::{Deserialize, Serialize};

pub const DEFAULT_EXCERPT_TEMPLATE: &str = "- {{content}}\n\n  Source: {{source_link}}";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TemplateContext {
    pub content: String,
    pub source_link: String,
    pub file_link: String,
    pub excerpt_link: String,
    pub title: String,
    pub section: String,
    pub block_id: String,
    pub date: String,
    pub time: String,
}

/// Computes the continuation prefix for multi-paragraph `{{content}}` substitution,
/// matching `qiaomu-ai-rss`'s list and blockquote continuation behavior.
fn continuation_prefix(prefix_before_token: &str) -> (String, bool) {
    // Check blockquote prefix (`> `, `> > `)
    let trimmed = prefix_before_token.trim_start();
    if trimmed.starts_with('>') {
        let mut idx = 0usize;
        let bytes = prefix_before_token.as_bytes();
        while idx < bytes.len() {
            while idx < bytes.len() && (bytes[idx] == b' ' || bytes[idx] == b'\t') {
                idx += 1;
            }
            if idx < bytes.len() && bytes[idx] == b'>' {
                idx += 1;
                if idx < bytes.len() && bytes[idx] == b' ' {
                    idx += 1;
                }
                continue;
            }
            break;
        }
        return (prefix_before_token[..idx].to_string(), true);
    }

    // Check list prefix (`- `, `* `, `+ `, `1. `, `1) `)
    let rest = prefix_before_token.trim_start();
    let is_unordered = rest.starts_with("- ")
        || rest.starts_with("* ")
        || rest.starts_with("+ ")
        || rest.starts_with("-\t")
        || rest.starts_with("*\t")
        || rest.starts_with("+\t");
    let digits = rest.bytes().take_while(|b| b.is_ascii_digit()).count();
    let is_ordered = digits > 0
        && (rest[digits..].starts_with(". ")
            || rest[digits..].starts_with(") ")
            || rest[digits..].starts_with(".\t")
            || rest[digits..].starts_with(")\t"));

    if is_unordered || is_ordered {
        return (" ".repeat(prefix_before_token.chars().count()), false);
    }

    (String::new(), false)
}

/// Renders an excerpt template with multi-paragraph list/blockquote continuation support.
pub fn render_excerpt_template(template: &str, ctx: &TemplateContext) -> String {
    let tpl = if template.trim().is_empty() {
        DEFAULT_EXCERPT_TEMPLATE
    } else {
        template.trim_end_matches(&['\r', '\n'][..])
    };

    let has_content_token = contains_token_case_insensitive(tpl, "content");
    let mut rendered_lines = Vec::new();

    for line in tpl.lines() {
        let mut current = line.to_string();
        if let Some((tok_start, tok_end)) = find_token_case_insensitive(&current, "content") {
            let before = &current[..tok_start];
            let (cont_prefix, is_blockquote) = continuation_prefix(before);
            let formatted_content = if cont_prefix.is_empty() {
                ctx.content.clone()
            } else {
                ctx.content
                    .split('\n')
                    .enumerate()
                    .map(|(i, part)| {
                        if i == 0 {
                            part.to_string()
                        } else if !part.trim().is_empty() {
                            format!("{cont_prefix}{part}")
                        } else if is_blockquote {
                            cont_prefix.trim_end().to_string()
                        } else {
                            String::new()
                        }
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            };
            current = format!(
                "{}{}{}",
                &current[..tok_start],
                formatted_content,
                &current[tok_end..]
            );
        }
        rendered_lines.push(current);
    }

    let mut rendered = rendered_lines.join("\n");
    let section_link = build_section_link(&ctx.section, &ctx.excerpt_link);
    rendered = replace_token_case_insensitive(&rendered, "source_link", &ctx.source_link);
    rendered = replace_token_case_insensitive(&rendered, "source", &ctx.source_link);
    rendered = replace_token_case_insensitive(&rendered, "file_link", &ctx.file_link);
    rendered = replace_token_case_insensitive(&rendered, "section_link", &section_link);
    rendered = replace_token_case_insensitive(&rendered, "excerpt_link", &ctx.excerpt_link);
    rendered = replace_token_case_insensitive(&rendered, "title", &ctx.title);
    rendered = replace_token_case_insensitive(&rendered, "section", &ctx.section);
    rendered = replace_token_case_insensitive(&rendered, "block_id", &ctx.block_id);
    rendered = replace_token_case_insensitive(&rendered, "date", &ctx.date);
    rendered = replace_token_case_insensitive(&rendered, "time", &ctx.time);

    // Tidy double spaces left behind when `{{section}}` is empty in a callout header (e.g. `> [!quote]  [↗](...)`).
    if ctx.section.trim().is_empty() && rendered.contains("]  ") {
        rendered = rendered
            .lines()
            .map(|l| {
                if l.trim_start().starts_with("> [!") {
                    l.replacen("]  ", "] ", 1)
                } else {
                    l.to_string()
                }
            })
            .collect::<Vec<_>>()
            .join("\n");
    }

    if has_content_token {
        rendered
    } else {
        format!("{rendered}\n\n{}", ctx.content)
    }
}

/// Builds a jump link whose label includes the nearest section heading when available
/// (e.g. `[Core Loops ↗](<...>)`), falling back cleanly to `excerpt_link` when `section` is empty.
fn build_section_link(section: &str, excerpt_link: &str) -> String {
    let sec = section.trim();
    if sec.is_empty() {
        return excerpt_link.to_string();
    }
    if let Some(rest) = excerpt_link.strip_prefix("[[") {
        if let Some((target, alias)) = rest.split_once('|') {
            return format!("[[{target}|{sec} {alias}");
        }
        return format!("{sec} {excerpt_link}");
    }
    if let Some(rest) = excerpt_link.strip_prefix('[') {
        return format!("[{sec} {rest}");
    }
    format!("{sec} {excerpt_link}")
}

fn contains_token_case_insensitive(text: &str, name: &str) -> bool {
    find_token_case_insensitive(text, name).is_some()
}

fn find_token_case_insensitive(text: &str, name: &str) -> Option<(usize, usize)> {
    let mut search_from = 0usize;
    while let Some(rel_open) = text[search_from..].find("{{") {
        let open = search_from + rel_open;
        let after_open = open + 2;
        if let Some(rel_close) = text[after_open..].find("}}") {
            let close = after_open + rel_close;
            let inner = text[after_open..close].trim();
            if inner.eq_ignore_ascii_case(name) {
                return Some((open, close + 2));
            }
            search_from = close + 2;
        } else {
            break;
        }
    }
    None
}

fn replace_token_case_insensitive(text: &str, name: &str, value: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut cursor = 0usize;
    while let Some(rel_open) = text[cursor..].find("{{") {
        let open = cursor + rel_open;
        let after_open = open + 2;
        if let Some(rel_close) = text[after_open..].find("}}") {
            let close = after_open + rel_close;
            let inner = text[after_open..close].trim();
            if inner.eq_ignore_ascii_case(name) {
                out.push_str(&text[cursor..open]);
                out.push_str(value);
                cursor = close + 2;
                continue;
            }
            out.push_str(&text[cursor..close + 2]);
            cursor = close + 2;
        } else {
            break;
        }
    }
    out.push_str(&text[cursor..]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_ctx() -> TemplateContext {
        TemplateContext {
            content: "First paragraph.\n\nSecond paragraph.".into(),
            source_link: "[[Clippings/AI|AI]] · [Locate](<obsidian://jian?file=AI>)".into(),
            file_link: "[[Clippings/AI|AI]]".into(),
            excerpt_link: "[Locate](<obsidian://jian?file=AI>)".into(),
            title: "AI".into(),
            section: "Overview".into(),
            block_id: String::new(),
            date: "2026-12-24".into(),
            time: "08:30".into(),
        }
    }

    #[test]
    fn renders_default_list_template_with_multi_paragraph_indentation() {
        let rendered = render_excerpt_template(DEFAULT_EXCERPT_TEMPLATE, &sample_ctx());
        assert_eq!(
            rendered,
            "- First paragraph.\n\n  Second paragraph.\n\n  Source: [[Clippings/AI|AI]] · [Locate](<obsidian://jian?file=AI>)"
        );
    }

    #[test]
    fn renders_blockquote_template_preserving_quote_across_blank_lines() {
        let rendered = render_excerpt_template(
            "> {{content}}\n>\n> — {{title}} ({{section}}) · {{excerpt_link}} ({{date}} {{time}})",
            &sample_ctx(),
        );
        assert_eq!(
            rendered,
            "> First paragraph.\n>\n> Second paragraph.\n>\n> — AI (Overview) · [Locate](<obsidian://jian?file=AI>) (2026-12-24 08:30)"
        );
    }

    #[test]
    fn renders_section_link_and_callout_header_fallback() {
        let mut ctx = sample_ctx();
        ctx.excerpt_link = "[↗](<obsidian://jian?file=AI>)".into();
        assert_eq!(
            render_excerpt_template("> {{content}}\n> — {{section_link}}", &ctx),
            "> First paragraph.\n>\n> Second paragraph.\n> — [Overview ↗](<obsidian://jian?file=AI>)"
        );
        assert_eq!(
            render_excerpt_template("> [!quote] {{section}} {{excerpt_link}}\n> {{content}}", &ctx),
            "> [!quote] Overview [↗](<obsidian://jian?file=AI>)\n> First paragraph.\n>\n> Second paragraph."
        );

        ctx.section.clear();
        assert_eq!(
            render_excerpt_template("> {{content}}\n> — {{section_link}}", &ctx),
            "> First paragraph.\n>\n> Second paragraph.\n> — [↗](<obsidian://jian?file=AI>)"
        );
        assert_eq!(
            render_excerpt_template("> [!quote] {{section}} {{excerpt_link}}\n> {{content}}", &ctx),
            "> [!quote] [↗](<obsidian://jian?file=AI>)\n> First paragraph.\n>\n> Second paragraph."
        );
    }
}
