# 发版与分发标准操作流程（SOP）

## 1. 发版前检查清单

发布新版本（例如 `0.2.0`）时依次执行：

1. **更新版本元数据**：
   - 更新 `apps/obsidian-plugin/manifest.json` 中的 `"version"`（必要时同步更新 `"minAppVersion"`）。
   - 同步更新 `package.json`、`apps/obsidian-plugin/package.json` 和 `Cargo.toml`（`[workspace.package]`）中的 `"version"`。
2. **更新版本说明（两处同步）**：
   - 在 `CHANGELOG.md` 顶部新增 `## [0.2.0] - YYYY-MM-DD` 章节（GitHub Release Action 会自动提取）。
   - 在 `apps/obsidian-plugin/src/data/release-notes.ts` 顶部新增对应的中英双语条目（用于 Obsidian 应用内“更新说明”弹窗）。
3. **构建、同步清单、静态检查与测试**：
   ```bash
   npm run build
   npm run typecheck
   npm run lint
   npm test
   ```
   若修改了 `crates/` 或 `bindings/`，先执行 `npm run build:wasm` 并提交生成的 `apps/obsidian-plugin/src/wasm-pkg/`。`npm run build` 会自动运行 `scripts/sync-manifests.mjs`，保持根目录 `manifest.json`、`versions.json` 和 `styles.css` 同步。
4. **提交并推送到 `main`**。
5. **创建并推送精确版本标签（按 Obsidian 规范不带 `v` 前缀）**：
   ```bash
   git tag 0.2.0
   git push origin 0.2.0
   ```

## 2. GitHub 自动发版（`.github/workflows/release.yml`）

推送 `*.*.*` 标签后会自动执行：
1. 校验标签与 `manifest.json` 中的 `"version"` 一致。
2. 从 `CHANGELOG.md` 提取对应的 `## [x.y.z]` 章节。
3. 编译 `jian-wasm`（`wasm32-unknown-unknown`）并打包单文件内联 `main.js`。
4. 运行 `npm test`（Rust + Vitest）。
5. 发布 GitHub Release，附加 Obsidian 要求的 3 个文件（`main.js`、`manifest.json`、`styles.css`），同时附带 `CHANGELOG.md` 精选要点与 GitHub 自动生成的提交/PR 说明（`generate_release_notes: true`）。

## 3. 提交至 Obsidian 社区插件目录

1. 确认已存在公开的 GitHub Release，且附带 `main.js`、`manifest.json`、`styles.css`（标签严格匹配版本号、无 `v` 前缀）。
2. 在本地运行 `npm run lint`，确认 `eslint-plugin-obsidianmd` 为 0 错误。
3. 使用 Obsidian 账号登录 [`https://community.obsidian.md`](https://community.obsidian.md) 并绑定 GitHub 账号。
4. 进入 **Plugins → New plugin**，填写 `https://github.com/lovedebug/Obsidian-Jian` 并点击 **Submit**。
5. 官方目录会自动扫描清单、Release 附件、源码与可复现构建验证，全部通过后即可上架发布。
