import esbuild from 'esbuild';
import process from 'node:process';
import { copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const prod = process.argv[2] === 'production';
const pluginDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(pluginDir, '../..');

const context = await esbuild.context({
  entryPoints: [resolve(pluginDir, 'src/main.ts')],
  bundle: true,
  external: [
    'obsidian',
    'electron',
    '@codemirror/autocomplete',
    '@codemirror/collab',
    '@codemirror/commands',
    '@codemirror/language',
    '@codemirror/lint',
    '@codemirror/search',
    '@codemirror/state',
    '@codemirror/view',
    '@lezer/common',
    '@lezer/highlight',
    '@lezer/lr',
  ],
  format: 'cjs',
  target: 'es2022',
  platform: 'browser',
  logLevel: 'info',
  sourcemap: prod ? false : 'inline',
  treeShaking: true,
  minify: prod,
  loader: {
    '.wasm': 'binary',
  },
  define: {
    'import.meta.url': '""',
  },
  outfile: resolve(pluginDir, 'main.js'),
});

if (prod) {
  await context.rebuild();
  copyFileSync(resolve(pluginDir, 'main.js'), resolve(rootDir, 'main.js'));
  await context.dispose();
} else {
  await context.watch();
}
