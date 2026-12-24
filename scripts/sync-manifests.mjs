import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pluginDir = resolve(rootDir, 'apps/obsidian-plugin');

const manifestPath = resolve(pluginDir, 'manifest.json');
const rootManifestPath = resolve(rootDir, 'manifest.json');
const versionsPath = resolve(pluginDir, 'versions.json');
const rootVersionsPath = resolve(rootDir, 'versions.json');
const pluginStylesPath = resolve(pluginDir, 'styles.css');
const rootStylesPath = resolve(rootDir, 'styles.css');

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const versions = JSON.parse(readFileSync(versionsPath, 'utf8'));

if (!versions[manifest.version]) {
  versions[manifest.version] = manifest.minAppVersion;
  writeFileSync(versionsPath, `${JSON.stringify(versions, null, 2)}\n`, 'utf8');
}

writeFileSync(rootManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
writeFileSync(rootVersionsPath, `${JSON.stringify(versions, null, 2)}\n`, 'utf8');
copyFileSync(pluginStylesPath, rootStylesPath);
