# 0006: Rename Brand and Plugin ID from Margin to Jian

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: lovedebug

## Context

Prior to publishing the first official release to the Obsidian Community Plugin directory (`obsidianmd/obsidian-releases`, 12,120+ plugins), a registry and global brand check revealed:

1. Both `id: "margin"` (`nish7/alongside`) and `name: "Margin"` (`curryhendry/margin-ai`) are already taken in `community-plugins.json`, alongside 15+ other `margin-*` plugins (`margin-notes`, `margin-comments`, `margin-annotations`, `margin-cards`, etc.).
2. Alternative English candidates (`Flyleaf`, `Notelet`, `Leafmark`) already have active competing reading/note-taking apps in the App Store / Obsidian ecosystem.
3. **`Jian`** (the romanization of the Chinese brand name **笺**) is completely free across Obsidian's official plugin registry, open submission PRs, GitHub Obsidian plugins, and major reading/note-taking apps.

## Options Considered

1. **Keep `Margin` with a suffixed ID (`margin-capture` / `margin-jian`)**:
   - *Pros*: Zero code rename.
   - *Cons*: Still collides visually with 15+ Margin plugins in search results; weak brand identity.
2. **Rename globally to `Jian` (Chinese: 笺)**:
   - *Pros*: 100% unique plugin ID (`jian`) and display name (`Jian`); aligns seamlessly with the vermilion **笺** seal emblem; clean unified naming across `jian-core`, `jian-wasm`, `obsidian://jian`, future `jian-cli`, and repository `obsidian-jian`.
   - *Cons*: One-time pre-release rename across workspace crates, TypeScript host, and documentation.

## Decision

Adopt **Option 2**: rename the plugin, protocol URI, Rust crates, and brand identity to **Jian (笺)**:
- Plugin ID: `jian`
- Plugin Name: `Jian`
- Protocol URI: `obsidian://jian?...`
- Rust crates: `jian-core`, `jian-wasm` (and future `jian-cli`)
- Repository target name: `lovedebug/obsidian-jian`

## Consequences

- **Positive**: Clears all Obsidian Community Plugin naming blockers before v0.1.0 release and establishes a distinctive, conflict-free global brand.
- **Negative / Trade-offs**: None (performed prior to public v0.1.0 tag release).
