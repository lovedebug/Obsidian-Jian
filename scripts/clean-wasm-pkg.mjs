import fs from 'node:fs';
import path from 'node:path';

const wasmPkgDir = path.resolve('apps/obsidian-plugin/src/wasm-pkg');

// Remove wasm-pack's auto-generated .gitignore so the bindings can be committed
// for Obsidian's Node-only scanner and reproducible build verification.
fs.rmSync(path.join(wasmPkgDir, '.gitignore'), { force: true });

// Strip auto-generated `/* tslint:disable */` and `/* eslint-disable */` lines
// from TypeScript declarations to comply with Obsidian Community Directory's
// strict ESLint directive policy.
for (const filename of ['jian_wasm.d.ts', 'jian_wasm_bg.wasm.d.ts']) {
  const filePath = path.join(wasmPkgDir, filename);
  if (!fs.existsSync(filePath)) continue;
  const content = fs.readFileSync(filePath, 'utf8');
  const cleaned = content
    .replace(/^\/\* (?:tslint:disable|eslint-disable) \*\/\r?\n/gm, '')
    .trimStart();
  fs.writeFileSync(filePath, cleaned, 'utf8');
}
