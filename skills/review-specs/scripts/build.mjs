#!/usr/bin/env node
// Fills assets/review.html with a project's OpenSpec requirements and designs.
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const HELP = `Usage: node build.mjs [names...] [--root <project>] [--wait | --out <file>]

Builds a page for reviewing OpenSpec requirements beside their designs.

  names    Changes or specs to review. Default: every active change,
           or every current spec when there is no active change.
  --root   The OpenSpec project. Default: the current folder.
  --wait   Serve the page on this computer until the person sends their
           answers, then print them and stop.
  --out    Where to write the page. Default: a folder in the system temp folder.

Prints JSON: the page's address or path, what it holds, and any warnings.`;

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const DESIGN_LINE = /^\s*(?:wireframes|designs)\s*:(.*)$/i;
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const warnings = [];

function fail(message) {
  console.error(message);
  process.exit(2);
}

function openspec(root, args) {
  return new Promise((done, stop) => {
    const options = { cwd: root, maxBuffer: 1 << 26, shell: process.platform === 'win32', env: { ...process.env, NO_COLOR: '1', OPENSPEC_TELEMETRY: '0' } };
    execFile('openspec', args, options, (err, stdout, stderr) => {
      if (err?.code === 'ENOENT') return stop(new Error('The openspec command was not found. Install it with: npm install -g @fission-ai/openspec'));
      try {
        const json = JSON.parse(stdout);
        if (err) throw new Error(json.status?.[0]?.message);
        done(json);
      } catch (e) {
        stop(new Error(`openspec ${args.join(' ')} failed: ${err ? e.message || stderr || err.message : 'it did not print JSON'}`));
      }
    });
  });
}

// Takes the design line out of a requirement's text. `ids` is null when there is no line.
function splitDesignLine(raw) {
  const text = [];
  let ids = null;
  for (const line of String(raw ?? '').split('\n')) {
    const value = line.match(DESIGN_LINE)?.[1].trim();
    if (value === undefined) { text.push(line); continue; }
    ids ??= [];
    if (/^none\.?$/i.test(value)) continue;
    for (const part of value.split(',')) {
      const id = part.trim().match(/^[A-Za-z0-9][A-Za-z0-9._-]*/)?.[0].replace(/\.+$/, '');
      if (id && !ids.includes(id)) ids.push(id);
    }
  }
  return { text: text.join('\n').trim(), ids };
}

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const toScenarios = (requirement) => (requirement.scenarios ?? []).map((s) => ({ name: s.name ?? '', text: s.rawText ?? '' }));

function toItem(requirement, where, current) {
  const { text, ids } = splitDesignLine(requirement.text);
  const scenarios = toScenarios(requirement);
  const before = current ? { text: splitDesignLine(current.text).text, scenarios: toScenarios(current) } : null;
  return { name: requirement.name, text, scenarios, before, designs: ids, ...where };
}

// The first paragraph of a change's "Why".
function readWhy(root, change) {
  const path = join(root, 'openspec', 'changes', change, 'proposal.md');
  if (!existsSync(path)) return '';
  const why = readFileSync(path, 'utf8').split(/^##\s+Why\s*$/im)[1] ?? '';
  return why.split(/^#/m)[0].trim().split(/\n\s*\n/)[0];
}

async function readItems(root, names) {
  const [changes, specs] = await Promise.all([
    openspec(root, ['list', '--json']).then((r) => (r.changes ?? []).map((c) => c.name)),
    openspec(root, ['list', '--specs', '--json']).then((r) => (r.specs ?? []).map((s) => s.id)),
  ]);
  const unknown = names.filter((n) => !changes.includes(n) && !specs.includes(n));
  if (unknown.length) throw new Error(`No change or spec named ${unknown.join(', ')}. Changes: ${changes.join(', ') || 'none'}. Specs: ${specs.join(', ') || 'none'}.`);
  const wanted = names.length ? names : changes.length ? changes : specs;
  const items = [];
  const sources = {};
  const cache = new Map();
  const showSpec = (name) => {
    if (!cache.has(name)) cache.set(name, openspec(root, ['show', name, '--type', 'spec', '--json']));
    return cache.get(name);
  };
  for (const name of [...wanted].sort()) {
    if (!SAFE_NAME.test(name)) { warnings.push(`${name} is skipped: its name has unusual characters.`); continue; }
    if (changes.includes(name)) {
      const { deltas = [] } = await openspec(root, ['show', name, '--type', 'change', '--json']);
      sources[name] = readWhy(root, name);
      for (const d of deltas) {
        const old = d.operation === 'MODIFIED' && specs.includes(d.spec) ? (await showSpec(d.spec)).requirements ?? [] : [];
        const where = { spec: d.spec, change: name, operation: d.operation, file: `openspec/changes/${name}/specs/${d.spec}/spec.md` };
        if (d.rename) items.push(toItem({ name: d.rename.to, text: `Renamed from "${d.rename.from}".` }, where));
        else for (const r of d.requirements ?? [d.requirement]) items.push(toItem(r, where, old.find((o) => o.name === r.name)));
      }
    } else {
      const { requirements = [], overview = '' } = await showSpec(name);
      sources[name] = overview;
      for (const r of requirements) items.push(toItem(r, { spec: name, change: null, operation: null, file: `openspec/specs/${name}/spec.md` }));
    }
  }
  return { items, sources };
}

const words = (slug) => { const s = slug.replace(/[-_]+/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };

// Lists the project's designs: from designs.json, then by file name (W03-lend-a-book@phone.svg).
function findDesigns(dir) {
  const designs = new Map();
  const listed = new Set();
  if (existsSync(join(dir, 'designs.json'))) {
    for (const d of JSON.parse(readFileSync(join(dir, 'designs.json'), 'utf8')).designs ?? []) {
      const variants = d.variants ?? (d.file ? [{ file: d.file }] : []);
      for (const v of variants) listed.add(v.file);
      designs.set(d.id, { title: d.title ?? d.id, url: d.url, files: variants.map((v) => ({ label: v.label ?? '', file: v.file, size: v.size ?? d.size })) });
    }
  }
  if (existsSync(dir)) {
    const registered = new Set(designs.keys());
    for (const file of readdirSync(dir).sort()) {
      const m = file.match(/^([A-Za-z0-9][A-Za-z0-9._]*?)(?:[- ]([^@]*?))?(?:@(.+?))?\.(?:png|jpe?g|gif|webp|svg|html?)$/i);
      if (!m || listed.has(file) || registered.has(m[1])) continue;
      const d = designs.get(m[1]) ?? { title: words(m[2] ?? m[1]), files: [] };
      d.files.push({ label: words(m[3] ?? ''), file });
      designs.set(m[1], d);
    }
  }
  return designs;
}

// The designs that no current spec or active change names.
function findUnused(root, found) {
  const used = new Set();
  for (const part of ['specs', 'changes']) {
    const dir = join(root, 'openspec', part);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir, { recursive: true })) {
      if (basename(file) !== 'spec.md' || (part === 'changes' && file.startsWith(`archive${sep}`))) continue;
      for (const id of splitDesignLine(readFileSync(join(dir, file), 'utf8')).ids ?? []) used.add(id);
    }
  }
  return [...found].filter(([id]) => !used.has(id)).map(([id, d]) => (d.title === id ? id : `${id} ${d.title}`));
}

function embed(dir, { label, file, size }) {
  const path = resolve(dir, file ?? '');
  if (!existsSync(path) || !realpathSync(path).startsWith(realpathSync(dir) + sep)) throw new Error(`${file} is not in openspec/designs`);
  const type = extname(path).toLowerCase();
  if (/\.dc\.html$/i.test(path)) throw new Error(`${file} is a design-canvas file, which needs its own viewer; export it as HTML or an image`);
  if (/\.html?$/.test(type)) return { label, size, html: readFileSync(path, 'utf8') };
  if (!MIME[type]) throw new Error(`${file} is not an image or HTML file`);
  return { label, size, src: `data:${MIME[type]};base64,${readFileSync(path).toString('base64')}` };
}

function readDesigns(dir, found, ids) {
  const out = {};
  for (const id of ids) {
    const d = found.get(id);
    if (!d) { warnings.push(`No design ${id} in openspec/designs.`); continue; }
    const views = [];
    for (const f of d.files) {
      try { views.push(embed(dir, f)); } catch (e) { warnings.push(`Design ${id}: ${e.message}.`); }
    }
    out[id] = { title: d.title, url: /^https?:\/\//.test(d.url ?? '') ? d.url : null, views };
  }
  return out;
}

// Serves the page to this computer only, and resolves with the answers the person sends.
function serve(id, makePage, ready) {
  const key = randomUUID();
  const html = makePage({ key, to: process.env.CLAUDECODE ? 'Claude' : 'your agent' })
    .replace("default-src 'none';", "default-src 'none'; connect-src 'self';");
  // The browser keeps answers per address, so a project always gets the same port when it is free.
  const usual = 20000 + (parseInt(id.slice(0, 8), 16) % 20000);
  return new Promise((done, stop) => {
    const server = createServer((req, res) => {
      const host = `127.0.0.1:${server.address().port}`;
      const reply = (status, body = '', type = 'text/plain') => res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-frame-options': 'DENY' }).end(body);
      if (req.headers.host !== host) return reply(403);
      if (req.method === 'GET' && req.url === '/') return reply(200, html, 'text/html');
      if (req.method !== 'POST' || req.url !== '/answers') return reply(404);
      // Other websites, and the designs in their sandboxed frames, have another origin and no key.
      if (req.headers.origin !== `http://${host}` || req.headers['x-review-key'] !== key) return reply(403);
      const chunks = [];
      let size = 0;
      req.on('data', (c) => { size += c.length; if (size > 5e6) req.destroy(); else chunks.push(c); });
      req.on('end', () => {
        res.on('finish', () => { server.close(); server.closeAllConnections(); done(Buffer.concat(chunks).toString('utf8')); });
        reply(200);
      });
    });
    server.on('error', (e) => {
      if (e.code !== 'EADDRINUSE') return stop(new Error(`The page could not be served (${e.message}). Run again without --wait.`));
      warnings.push('This project\'s usual address is in use, probably by an earlier review that is still waiting. Answers given there do not show here.');
      server.listen(0, '127.0.0.1');
    });
    server.on('listening', () => ready(`http://127.0.0.1:${server.address().port}/`));
    server.listen(usual, '127.0.0.1');
    setTimeout(() => stop(new Error('No answers came in 24 hours, so this stopped waiting. The answers are still in the browser: run it again.')), 864e5).unref();
  });
}

async function main() {
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: { root: { type: 'string', default: '.' }, out: { type: 'string' }, wait: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { fail(`${e.message}\n\n${HELP}`); }
  if (args.values.help) return console.log(HELP);
  if (args.values.wait && args.values.out) fail('Use --wait or --out, not both.');

  const root = resolve(args.values.root);
  if (!existsSync(join(root, 'openspec'))) fail(`${root} has no openspec folder. Pass the project with --root.`);
  const { items, sources } = await readItems(root, args.positionals);
  if (!items.length) fail('There are no requirements to review.');
  const dir = join(root, 'openspec', 'designs');
  let found = new Map();
  try { found = findDesigns(dir); } catch (e) { warnings.push(`openspec/designs/designs.json could not be read: ${e.message}`); }
  const designs = readDesigns(dir, found, new Set(items.flatMap((i) => i.designs ?? [])));
  const unusedDesigns = findUnused(root, found);

  // An answer belongs to this key, so editing the requirement or its designs asks again.
  for (const i of items) i.key = hash([i.file, i.name, i.text, i.scenarios, i.designs, (i.designs ?? []).map((d) => designs[d])]);

  const id = hash(root);
  const template = readFileSync(fileURLToPath(new URL('../assets/review.html', import.meta.url)), 'utf8');
  const makePage = (send) => {
    const data = JSON.stringify({ id, project: basename(root), sources, items, designs, send }).replace(/</g, '\\u003c');
    return template.replace('"__REVIEW_DATA__"', () => data);
  };
  const report = (page) => console.log(JSON.stringify({ page, requirements: items.length, withoutDesign: items.filter((i) => !i.designs).map((i) => i.name), unusedDesigns, warnings }, null, 2));
  if (args.values.wait) return console.log(`\n${await serve(id, makePage, report)}`);
  const out = resolve(args.values.out ?? join(tmpdir(), `spec-review-${id}`, 'review.html'));
  mkdirSync(join(out, '..'), { recursive: true });
  writeFileSync(out, makePage());
  report(out);
}

main().catch((e) => fail(e.message));
