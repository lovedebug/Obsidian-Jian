import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pluginDir = resolve(rootDir, 'apps/obsidian-plugin');

const cliTarget = process.argv[2]?.trim();
const envTarget = process.env.JIAN_TEST_VAULT_PLUGINS?.trim();
const outDir = resolve(rootDir, cliTarget || envTarget || 'dist/jian-test');

mkdirSync(outDir, { recursive: true });

const baseManifest = JSON.parse(
  readFileSync(resolve(pluginDir, 'manifest.json'), 'utf8'),
);

const testManifest = {
  ...baseManifest,
  id: 'jian-test',
  name: 'Jian (Test)',
  version: `${baseManifest.version}-test`,
  description: `[Local Test Build] ${baseManifest.description}`,
};

writeFileSync(
  resolve(outDir, 'manifest.json'),
  `${JSON.stringify(testManifest, null, 2)}\n`,
  'utf8',
);
copyFileSync(resolve(pluginDir, 'main.js'), resolve(outDir, 'main.js'));
copyFileSync(resolve(pluginDir, 'styles.css'), resolve(outDir, 'styles.css'));

console.log(`Built local test plugin "${testManifest.name}" (${testManifest.id} v${testManifest.version})`);
console.log(`Output: ${outDir}`);
console.log('Files:  main.js, manifest.json, styles.css');
