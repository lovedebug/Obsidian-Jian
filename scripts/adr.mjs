#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const DECISIONS_DIR = path.resolve(process.cwd(), 'docs/decisions');
const README_PATH = path.join(DECISIONS_DIR, 'README.md');
const TEMPLATE_PATH = path.join(DECISIONS_DIR, 'adr-template.md');
const INDEX_START = '<!-- adr-index:start -->';
const INDEX_END = '<!-- adr-index:end -->';

const ADR_FILE_RE = /^(\d{4})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STATUS_RE = /^(proposed|rejected|accepted|deprecated|superseded by ADR-\d{4})$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REQUIRED_HEADINGS = [
  '## Context and Problem Statement',
  '## Considered Options',
  '## Decision Outcome',
];

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: null, body: content };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon === -1) continue;
    const key = trimmed.slice(0, colon).trim();
    let value = trimmed.slice(colon + 1).trim();
    const quoted =
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"));
    if (quoted && value.length >= 2) {
      value = value.slice(1, -1);
    }
    data[key] = { value, quoted };
  }
  return { data, body: content.slice(match[0].length) };
}

function listAdrRecords() {
  const entries = fs.readdirSync(DECISIONS_DIR).sort();
  return entries
    .filter((name) => /^\d{4}-.*\.md$/.test(name))
    .map((name) => {
      const fullPath = path.join(DECISIONS_DIR, name);
      const content = fs.readFileSync(fullPath, 'utf8');
      const { data, body } = parseFrontmatter(content);
      const fileMatch = name.match(ADR_FILE_RE);
      const titleMatch = body.match(/^# (.+)$/m);
      return {
        name,
        id: fileMatch ? fileMatch[1] : name.slice(0, 4),
        slug: fileMatch ? fileMatch[2] : '',
        validName: Boolean(fileMatch),
        title: titleMatch ? titleMatch[1].trim() : '',
        frontmatter: data,
        body,
      };
    });
}

function renderIndex(records) {
  const lines = [
    '| ID | Decision | Status |',
    '| --- | --- | --- |',
    ...records.map((rec) => {
      const status = rec.frontmatter?.status?.value ?? 'unknown';
      return `| [ADR-${rec.id}](${rec.name}) | ${rec.title} | ${status} |`;
    }),
  ];
  return `${INDEX_START}\n${lines.join('\n')}\n${INDEX_END}`;
}

function runIndex() {
  const readme = fs.readFileSync(README_PATH, 'utf8');
  const start = readme.indexOf(INDEX_START);
  const end = readme.indexOf(INDEX_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`Missing ${INDEX_START} / ${INDEX_END} markers in ${README_PATH}`);
  }
  const block = renderIndex(listAdrRecords());
  const next = readme.slice(0, start) + block + readme.slice(end + INDEX_END.length);
  fs.writeFileSync(README_PATH, next, 'utf8');
  console.log(`Updated ${path.relative(process.cwd(), README_PATH)}`);
}

function runNew(rawSlug) {
  if (!rawSlug || !SLUG_RE.test(rawSlug)) {
    throw new Error('Usage: npm run adr:new -- <lowercase-slug-with-dashes>');
  }
  const records = listAdrRecords();
  const maxId = records.reduce((max, r) => Math.max(max, Number.parseInt(r.id, 10) || 0), -1);
  const nextId = String(maxId + 1).padStart(4, '0');
  const fileName = `${nextId}-${rawSlug}.md`;
  const targetPath = path.join(DECISIONS_DIR, fileName);
  const today = new Date().toISOString().slice(0, 10);
  const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  const content = template
    .replace(/^status:.*$/m, 'status: "proposed"')
    .replace(/^date:.*$/m, `date: ${today}`)
    .replace(/^decision-makers:.*$/m, 'decision-makers: lovedebug');
  fs.writeFileSync(targetPath, content, 'utf8');
  console.log(`Created ${path.relative(process.cwd(), targetPath)}`);
}

function checkLinks(fileName, content, errors) {
  const baseDir = DECISIONS_DIR;
  const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
  let match;
  while ((match = linkRe.exec(content)) !== null) {
    let target = match[1].trim();
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
    if (/^(https?:|mailto:|obsidian:|#)/.test(target)) continue;
    const clean = target.split('#')[0];
    if (!clean) continue;
    const resolved = path.resolve(baseDir, clean);
    if (!fs.existsSync(resolved)) {
      errors.push(`${fileName}: broken relative link "${target}"`);
    }
  }
}

function runCheck() {
  const records = listAdrRecords();
  const errors = [];
  const seenIds = new Set();

  for (const rec of records) {
    if (!rec.validName) {
      errors.push(`${rec.name}: filename must match NNNN-lowercase-with-dashes.md`);
    }
    if (seenIds.has(rec.id)) {
      errors.push(`${rec.name}: duplicate ADR id ${rec.id}`);
    }
    seenIds.add(rec.id);

    if (!rec.frontmatter) {
      errors.push(`${rec.name}: missing YAML frontmatter`);
    } else {
      const status = rec.frontmatter.status;
      if (!status || !status.quoted || !STATUS_RE.test(status.value)) {
        errors.push(`${rec.name}: status must be a quoted MADR 4.0.0 enum (got ${JSON.stringify(status)})`);
      }
      const date = rec.frontmatter.date;
      if (!date || !DATE_RE.test(date.value)) {
        errors.push(`${rec.name}: date must be YYYY-MM-DD`);
      }
      if (!rec.frontmatter['decision-makers']?.value) {
        errors.push(`${rec.name}: decision-makers must be non-empty`);
      }
    }

    if (!rec.title) {
      errors.push(`${rec.name}: missing H1 title`);
    }
    for (const heading of REQUIRED_HEADINGS) {
      if (!rec.body.includes(`\n${heading}`) && !rec.body.startsWith(heading)) {
        errors.push(`${rec.name}: missing required heading "${heading}"`);
      }
    }
    if (rec.frontmatter?.status?.value === 'accepted' && !/^Chosen option:\s+".+"/m.test(rec.body)) {
      errors.push(`${rec.name}: accepted ADR must declare \`Chosen option: "..."\``);
    }
    checkLinks(rec.name, rec.body, errors);
  }

  const readme = fs.readFileSync(README_PATH, 'utf8');
  const start = readme.indexOf(INDEX_START);
  const end = readme.indexOf(INDEX_END);
  if (start === -1 || end === -1 || end < start) {
    errors.push('README.md: missing adr-index markers');
  } else {
    const actualBlock = readme.slice(start, end + INDEX_END.length);
    const expectedBlock = renderIndex(records);
    if (actualBlock !== expectedBlock) {
      errors.push('README.md: decision index is out of sync; run `npm run adr:index`');
    }
  }
  checkLinks('README.md', readme, errors);

  if (errors.length > 0) {
    for (const err of errors) console.error(`ERROR: ${err}`);
    process.exit(1);
  }
  console.log(`MADR check passed: ${records.length} decisions validated.`);
}

const [cmd, arg] = process.argv.slice(2);
try {
  if (cmd === 'index') runIndex();
  else if (cmd === 'new') runNew(arg);
  else if (cmd === 'check') runCheck();
  else {
    throw new Error('Usage: node scripts/adr.mjs <new <slug> | index | check>');
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
