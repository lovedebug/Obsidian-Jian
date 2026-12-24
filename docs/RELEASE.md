# Release & Distribution SOP

## 1. Pre-Release Checklist

When releasing a new version (e.g. `0.2.0`):

1. **Update version metadata**:
   - Bump `"version"` (and `"minAppVersion"` if needed) in `apps/obsidian-plugin/manifest.json`.
   - Bump `"version"` in `package.json`, `apps/obsidian-plugin/package.json`, and `Cargo.toml` (`[workspace.package]`).
2. **Update release notes (two places)**:
   - Add a `## [0.2.0] - YYYY-MM-DD` section at the top of `CHANGELOG.md` (used automatically by GitHub Release Action).
   - Add the matching bilingual entry at the top of `apps/obsidian-plugin/src/data/release-notes.ts` (shown in Obsidian's in-app "What's new" modal).
3. **Build, sync manifests, lint, and test**:
   ```bash
   npm run build
   npm run typecheck
   npm run lint
   npm test
   ```
   `npm run build` automatically runs `scripts/sync-manifests.mjs` to keep root `manifest.json`, `versions.json`, and `styles.css` in sync.
4. **Commit and push to `main`**.
5. **Create and push the exact version tag (no `v` prefix, per Obsidian guidelines)**:
   ```bash
   git tag 0.2.0
   git push origin 0.2.0
   ```

## 2. Automated GitHub Release (`.github/workflows/release.yml`)

Pushing a `*.*.*` tag automatically:
1. Verifies the tag matches `manifest.json` `"version"`.
2. Extracts the matching `## [x.y.z]` section from `CHANGELOG.md`.
3. Builds `jian-wasm` (`wasm32-unknown-unknown`) and bundles the inlined single-file `main.js`.
4. Runs `npm test` (Rust + Vitest).
5. Publishes a GitHub Release attaching the exact 3 files Obsidian expects (`main.js`, `manifest.json`, `styles.css`) with both curated `CHANGELOG.md` highlights and GitHub's auto-generated commit/PR notes (`generate_release_notes: true`).

## 3. Submitting to Obsidian Community Directory

1. Ensure at least one public GitHub Release exists with `main.js`, `manifest.json`, and `styles.css` attached (exact version tag without `v`).
2. Run `npm run lint` locally and confirm 0 `eslint-plugin-obsidianmd` errors.
3. Sign in at [`https://community.obsidian.md`](https://community.obsidian.md) with your Obsidian account and connect your GitHub account.
4. Go to **Plugins → New plugin**, enter `https://github.com/lovedebug/Obsidian-Jian`, and click **Submit**.
5. The directory automatically scans your manifest, release assets, source code, and build verification, then lets you publish once all checks pass.
