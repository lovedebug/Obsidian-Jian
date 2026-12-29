# 0004: Obsidian Compliance, Dual-View Triggers, Streamlined Settings, and Update Modal

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: lovedebug

## Context

Margin is intended to meet official Obsidian Community Plugin review standards (including `eslint-plugin-obsidianmd`) while delivering a fast, approachable reading workflow across Desktop and Mobile.

## Options Considered

1. **Hardcode `Ctrl+Shift+H` + flat 15-item Settings page + no update feedback**:
   - *Pros*: Zero hotkey setup step for desktop users.
   - *Cons*: Triggers Obsidian review warnings/rejections for hotkey conflicts; flat settings page overwhelms new users with technical jargon.
2. **Zero hardcoded hotkeys (with 1-click Hotkeys button) + dual-view triggers + 5-item General / collapsible Advanced settings + versioned update modal**:
   - *Pros*: Passes `eslint-plugin-obsidianmd` cleanly; users can still bind `Ctrl+Shift+H` in 2 clicks; progressive disclosure keeps everyday settings simple while preserving power-user controls; bilingual in-app release notes keep users informed on upgrade.
   - *Cons*: Users must bind `Ctrl+Shift+H` once manually (or use the floating popup / right-click menu immediately).

## Decision

Adopt **Option 2**:
- Never hardcode command `hotkeys`; provide a prominent **Open hotkeys** button pre-filtered to `Margin`.
- Support Editing/Live Preview and Reading View via commands, a shared context-menu builder, and a toggleable floating selection popup.
- Keep `MarginSettingTab` to 5 everyday settings plus a collapsible **Advanced settings** `<details>` drawer, removing redundant toggles (`useCoreDailyNotesSettings`, per-button popup micro-toggles).
- Register a monochrome `currentColor` SVG seal icon (`margin-jian`) via `addIcon`.
- Track `lastSeenVersion` in plugin data and show `ReleaseNotesModal` once per version update (synced with `CHANGELOG.md` and GitHub Releases).

## Consequences

- **Positive**: 0 errors under `eslint-plugin-obsidianmd`, clean UX for both beginners and power users, and consistent visual/release experience.
- **Negative / Trade-offs**: Each release must update both `CHANGELOG.md` and `src/data/release-notes.ts` (enforced by an automated Vitest sync test).
