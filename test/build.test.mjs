import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const script = join(repo, 'skills/review-specs/scripts/build.mjs');

function project() {
  const root = join(mkdtempSync(join(tmpdir(), 'review-specs-')), 'library');
  cpSync(join(repo, 'sample'), root, { recursive: true });
  return root;
}
const run = (root, ...args) => runWith(process.env, root, ...args);
const runWith = (env, root, ...args) => new Promise((done) => {
  execFile('node', [script, '--root', root, '--out', join(root, 'page.html'), ...args], { env }, (err, stdout, stderr) => done({ status: err?.code ?? 0, stdout, stderr }));
});
async function build(root, ...args) {
  const { status, stdout, stderr } = await run(root, ...args);
  assert.equal(status, 0, stderr);
  const page = readFileSync(join(root, 'page.html'), 'utf8');
  return { report: JSON.parse(stdout), ...parse(page) };
}
const call = (url, method, headers, body) => new Promise((done, stop) => {
  const req = request(url, { method, headers }, async (res) => { let text = ''; for await (const c of res) text += c; done({ status: res.statusCode, text }); });
  req.on('error', stop).end(body);
});
const waiting = new Set();
after(() => { for (const child of waiting) child.kill(); });
// Starts a waiting review. `page()` loads it as the browser would; `post()` sends as the page does.
async function start(root, ...names) {
  const child = spawn('node', [script, '--root', root, '--wait', ...names]);
  waiting.add(child);
  const s = { child, out: '', ended: new Promise((r) => child.on('close', r)) };
  child.stdout.on('data', (d) => { s.out += d; });
  while (!/^}$/m.test(s.out)) { assert.equal(child.exitCode, null); await new Promise((r) => setTimeout(r, 20)); }
  s.report = JSON.parse(s.out);
  const url = s.report.page;
  s.page = async () => parse((await call(url, 'GET')).text);
  const { key } = (await s.page()).data.send;
  s.post = (path, body) => call(url + path, 'POST', { origin: url.slice(0, -1), 'x-review-key': key }, JSON.stringify(body));
  return s;
}
const parse = (page) => ({ page, data: JSON.parse(page.match(/^const DATA = (.*);$/m)[1]), saved: JSON.parse(page.match(/^const SAVED = (.*);$/m)?.[1] ?? 'null') });
const reviewFile = (root, folder) => join(root, 'openspec', folder, 'review.json');
const named = (data, name) => data.items.find((i) => i.name.startsWith(name));

describe('build.mjs', { concurrency: 4, timeout: 60000 }, () => {
test('every requirement of the active changes is on the page, in the spec’s words', async () => {
  const { report, data } = await build(project());
  assert.equal(data.items.length, 9);
  assert.equal(report.requirements, 9);
  assert.equal(named(data, 'See overdue loans').text, 'A librarian SHALL see every overdue loan in one list, oldest first, with the book, the member and the number of days overdue.');
  assert.match(data.sources['add-lending'], /^Librarians track loans on paper/);
});

test('a design line is read three ways: linked, none on purpose, not linked', async () => {
  const { report, data } = await build(project());
  assert.deepEqual(named(data, 'Lend a book').designs, ['W03', 'W04']);
  assert.deepEqual(named(data, 'Remind a member').designs, []);
  assert.equal(named(data, 'Take a book back').designs, null);
  assert.deepEqual(report.withoutDesign, ['Take a book back (L3)']);
  assert.deepEqual(report.warnings, ['No design W12 in openspec/designs.']);
});

test('a changed requirement carries its current wording', async () => {
  const { before, text } = named((await build(project())).data, 'List the books');
  assert.equal(before.text, 'The catalog SHALL list every book with its title, author and whether it is on the shelf.');
  assert.notEqual(text, before.text);
  assert.equal(before.scenarios.length, 2);
});

test('changes are read at the same time, and stay in order', { skip: process.platform === 'win32' }, async () => {
  const root = project();
  const bin = join(root, 'bin'), log = join(root, 'log');
  mkdirSync(bin);
  // Stands in for openspec: notes when each command starts and ends, and runs the real one between.
  writeFileSync(join(bin, 'openspec'), `#!/bin/sh\necho "start $2" >> '${log}'\nPATH="$REAL_PATH" openspec "$@"\necho "end $2" >> '${log}'\n`);
  chmodSync(join(bin, 'openspec'), 0o755);
  const { status, stderr } = await runWith({ ...process.env, REAL_PATH: process.env.PATH, PATH: bin + delimiter + process.env.PATH }, root);
  assert.equal(status, 0, stderr);
  const lines = readFileSync(log, 'utf8').split('\n').filter((l) => / add-/.test(l));
  assert.deepEqual(lines.slice(0, 2).sort(), ['start add-lending', 'start add-members']);
  const { data } = parse(readFileSync(join(root, 'page.html'), 'utf8'));
  assert.deepEqual([...new Set(data.items.map((i) => i.change))], ['add-lending', 'add-members']);
});

test('names pick what to review, and an unknown name is refused', async () => {
  const root = project();
  assert.deepEqual(new Set((await build(root, 'catalog')).data.items.map((i) => i.spec)), new Set(['catalog']));
  const { status, stderr } = await run(root, 'nope');
  assert.equal(status, 2);
  assert.match(stderr, /No change or spec named nope/);
});

test('an edited requirement or design gets a new key and the others keep theirs', async () => {
  const root = project();
  const keys = async () => Object.fromEntries((await build(root)).data.items.map((i) => [i.name, i.key]));
  const before = await keys();
  const file = join(root, 'openspec/changes/add-lending/specs/lending/spec.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('A loan lasts three weeks.', 'A loan lasts two weeks.'));
  const after = await keys();
  assert.deepEqual(Object.keys(before).filter((n) => before[n] !== after[n]), ['Lend a book to a member (L1)']);
  const design = join(root, 'openspec/designs/W05-overdue-loans.svg');
  writeFileSync(design, readFileSync(design, 'utf8').replace('Overdue loans', 'Late loans'));
  const last = await keys();
  assert.deepEqual(Object.keys(after).filter((n) => after[n] !== last[n]), ['See overdue loans (L4)']);
});

test('spec text cannot break out of the page’s script', async () => {
  const root = project();
  const file = join(root, 'openspec/changes/add-lending/specs/lending/spec.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('A loan lasts three weeks.', () => '</script><script>alert(1)</script> $& $1'));
  const { page, data } = await build(root);
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(named(data, 'Lend a book').text, /<\/script><script>alert\(1\)<\/script> \$& \$1$/);
});

test('files outside the designs folder are never read, even through a link', async () => {
  const root = project();
  writeFileSync(join(root, 'secret.html'), 'SECRET');
  const dir = join(root, 'openspec/designs');
  symlinkSync(join(root, 'secret.html'), join(dir, 'link.html'));
  const register = JSON.parse(readFileSync(join(dir, 'designs.json'), 'utf8'));
  register.designs.find((d) => d.id === 'W03').file = '../../secret.html';
  register.designs.find((d) => d.id === 'W04').file = 'link.html';
  writeFileSync(join(dir, 'designs.json'), JSON.stringify(register));
  const { page, report } = await build(root);
  assert.doesNotMatch(page, /SECRET/);
  assert.equal(report.warnings.filter((w) => /not in openspec\/designs\.$/.test(w)).length, 2);
});

test('without a register, designs are found by file name', async () => {
  const root = project();
  rmSync(join(root, 'openspec/designs/designs.json'));
  const { designs } = (await build(root)).data;
  assert.equal(designs.W03.title, 'Lend a book');
  assert.deepEqual(designs.W01.views.map((v) => v.label), ['Desktop', 'Phone']);
});

test('a file added beside a register is found by its name', async () => {
  const root = project();
  writeFileSync(join(root, 'openspec/designs/W09-lost-card.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  const file = join(root, 'openspec/changes/add-members/specs/members/spec.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('Wireframes: W07 Member card', 'Wireframes: W07 Member card, W09 Lost card'));
  const { report, data } = await build(root, 'add-members');
  assert.equal(data.designs.W09?.title, 'Lost card');
  assert.equal(data.designs.W06.title, 'Join the library');
  assert.deepEqual(report.warnings, ['No design W12 in openspec/designs.']);
});

test('designs that no requirement in the project names are reported', async () => {
  const root = project();
  assert.deepEqual((await build(root, 'add-members')).report.unusedDesigns, ['W08 Returns desk']);
});

test('an archived change does not count as using a design', async () => {
  const root = project();
  const old = join(root, 'openspec/changes/archive/2026-01-05-returns/specs/lending');
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, 'spec.md'), '## ADDED Requirements\n\n### Requirement: Returns\nIt SHALL work.\n\nWireframes: W08 Returns desk\n');
  assert.deepEqual((await build(root, 'add-members')).report.unusedDesigns, ['W08 Returns desk']);
});

test('with --wait, only the page itself can send answers, and sending ends the wait', async () => {
  const root = project();
  const a = await start(root);
  const url = a.report.page;
  const { key } = JSON.parse((await call(url, 'GET')).text.match(/^const DATA = (.*);$/m)[1]).send;
  const origin = url.slice(0, -1), send = (headers, path = 'answers') => call(url + path, 'POST', headers, JSON.stringify({ text: '# Spec review: é' }));
  assert.equal((await call(url, 'GET', { host: 'evil.example' })).status, 403);
  assert.equal((await send({ origin: 'null', 'x-review-key': key })).status, 403);
  assert.equal((await send({ origin: 'https://evil.example', 'x-review-key': key })).status, 403);
  assert.equal((await send({ origin, 'x-review-key': 'guess' })).status, 403);
  assert.equal((await send({ origin: 'null', 'x-review-key': key }, 'save')).status, 403);
  assert.equal(a.child.exitCode, null);

  const b = await start(root);
  assert.notEqual(b.report.page, url);
  assert.match(b.report.warnings.at(-1), /usual address is in use/);
  b.child.kill();

  assert.equal((await send({ origin, 'x-review-key': key })).status, 200);
  assert.equal(await a.ended, 0);
  assert.match(a.out, /}\n\n# Spec review: é\n$/);
  const again = await start(root);
  assert.equal(again.report.page, url);
  again.child.kill();
});

test('an answer is saved in its change, and is there when the review opens again', async () => {
  const root = project();
  const a = await start(root);
  const { key } = named((await a.page()).data, 'Lend a book');
  assert.equal((await a.post('save', { answers: { [key]: { answer: 'change', note: 'Two weeks.' } } })).status, 200);
  assert.deepEqual(JSON.parse(readFileSync(reviewFile(root, 'changes/add-lending'), 'utf8')), {
    answers: [{ spec: 'lending', requirement: 'Lend a book to a member (L1)', answer: 'change', note: 'Two weeks.', version: key }],
  });
  assert.deepEqual((await a.page()).saved, { [key]: { answer: 'change', note: 'Two weeks.' } });
  a.child.kill();
  assert.deepEqual((await build(root)).saved, { [key]: { answer: 'change', note: 'Two weeks.' } });
});

test('two open reviews keep each other’s answers', async () => {
  const root = project();
  const [a, b] = [await start(root), await start(root)];
  const { data } = await a.page();
  const lend = named(data, 'Lend a book').key, overdue = named(data, 'See overdue').key;
  await a.post('save', { answers: { [lend]: { answer: 'ok', note: '' } } });
  await b.post('save', { answers: { [overdue]: { answer: 'question', note: 'Why?' } } });
  assert.deepEqual((await a.page()).saved, { [lend]: { answer: 'ok', note: '' }, [overdue]: { answer: 'question', note: 'Why?' } });
  a.child.kill(); b.child.kill();
});

test('an edited requirement asks again, and its new answer replaces the old one', async () => {
  const root = project();
  const a = await start(root);
  await a.post('save', { answers: { [named((await a.page()).data, 'Lend a book').key]: { answer: 'change', note: 'Two weeks.' } } });
  a.child.kill();
  const file = join(root, 'openspec/changes/add-lending/specs/lending/spec.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('A loan lasts three weeks.', 'A loan lasts two weeks.'));
  const b = await start(root);
  const { data, saved } = await b.page();
  assert.deepEqual(saved, {});
  await b.post('save', { answers: { [named(data, 'Lend a book').key]: { answer: 'ok', note: '' } } });
  b.child.kill();
  assert.deepEqual(JSON.parse(readFileSync(reviewFile(root, 'changes/add-lending'), 'utf8')).answers.map((x) => x.answer), ['ok']);
});

test('sending marks the answers sent, and changing one takes the mark away', async () => {
  const root = project();
  const a = await start(root);
  const { key } = named((await a.page()).data, 'Lend a book');
  await a.post('answers', { text: '# Spec review', answers: { [key]: { answer: 'change', note: 'Two weeks.' } } });
  await a.ended;
  const b = await start(root);
  assert.deepEqual((await b.page()).saved, { [key]: { answer: 'change', note: 'Two weeks.', sent: true } });
  await b.post('save', { answers: { [key]: { answer: 'change', note: 'Ten days.' } } });
  assert.deepEqual((await b.page()).saved, { [key]: { answer: 'change', note: 'Ten days.' } });
  b.child.kill();
});

test('taking an answer back removes it', async () => {
  const root = project();
  const a = await start(root);
  const { key } = named((await a.page()).data, 'Lend a book');
  await a.post('save', { answers: { [key]: { answer: 'ok', note: '' } } });
  await a.post('save', { answers: { [key]: { answer: null, note: '' } } });
  a.child.kill();
  assert.deepEqual(JSON.parse(readFileSync(reviewFile(root, 'changes/add-lending'), 'utf8')).answers, []);
});

test('a review.json that cannot be read is reported and never overwritten, and sending still works', async () => {
  const root = project();
  const conflict = '<<<<<<< HEAD\n{ "answers": [] }\n';
  writeFileSync(reviewFile(root, 'changes/add-lending'), conflict);
  const a = await start(root);
  assert.match(a.report.warnings.join('\n'), /openspec\/changes\/add-lending\/review\.json could not be read/);
  const { data } = await a.page();
  const lend = named(data, 'Lend a book').key, join_ = named(data, 'Join the library').key;
  const answers = { [lend]: { answer: 'ok', note: '' }, [join_]: { answer: 'ok', note: '' } };
  assert.deepEqual(JSON.parse((await a.post('save', { answers })).text), { saved: [join_] });
  assert.equal((await a.post('answers', { text: '# Spec review: sent', answers })).status, 200);
  assert.equal(await a.ended, 0);
  assert.match(a.out, /# Spec review: sent/);
  assert.equal(readFileSync(reviewFile(root, 'changes/add-lending'), 'utf8'), conflict);
});

test('answers about a current spec are saved beside it, and OpenSpec still accepts the project', async () => {
  const root = project();
  const a = await start(root, 'catalog');
  const { key } = named((await a.page()).data, 'Search by title');
  await a.post('save', { answers: { [key]: { answer: 'ok', note: '' }, unknown: { answer: 'ok', note: '' }, [named((await a.page()).data, 'Show one book').key]: { answer: 'hack', note: 7 } } });
  a.child.kill();
  assert.deepEqual(JSON.parse(readFileSync(reviewFile(root, 'specs/catalog'), 'utf8')).answers.map((x) => x.requirement), ['Search by title or author (C2)']);
  assert.equal((await build(root, 'catalog')).report.requirements, 3);
  await new Promise((done, stop) => { execFile('openspec', ['validate', '--all', '--strict'], { cwd: root, env: { ...process.env, OPENSPEC_TELEMETRY: '0' } }, (err, out) => (err ? stop(new Error(out)) : done())); });
});

test('a folder that is not an OpenSpec project is refused', async () => {
  const root = mkdtempSync(join(tmpdir(), 'review-specs-'));
  mkdirSync(join(root, 'src'));
  assert.match((await run(root)).stderr, /has no openspec folder/);
});
});
