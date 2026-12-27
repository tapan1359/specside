# specside

`review-specs` is a skill for Claude Code and Codex. It puts each [OpenSpec](https://github.com/Fission-AI/OpenSpec) requirement beside its wireframe, asks you for OK, Change or Question, and has your agent apply the answers.

It is an independent project, not affiliated with OpenSpec.

![A changed requirement on the left, with what is new and removed marked, and its phone wireframe on the right](docs/review.png)

## Use it

In an OpenSpec project, ask your agent to "review the specs", or name the skill:

| | |
| --- | --- |
| Claude Code | `/specside:review-specs [change or spec names]` |
| Codex | `$specside:review-specs [change or spec names]` |

1. A page opens with why each change exists and every requirement with its screen.
2. You answer each requirement. For a changed one, the page marks what is different from the current spec.
3. Press **Send**. The agent, which was waiting in the chat, edits the specs and designs, and answers your questions.

If the agent is no longer waiting, the page copies the answers for you to paste into the chat.

You don't have to finish in one go. Each answer is saved in the project as you give it, in a `review.json` in the folder of its change or spec. Ask for the review again, in any browser, and it opens with your answers:

- When a requirement or its design is edited, only that one asks again.
- Answers the agent already has are marked **Sent**. If you change one, it is sent again.
- Commit `review.json` with the change, and a teammate can carry on from your answers. If two of you answer the same change at the same time, git may ask you to merge the file. Until you do, your agent tells you the file can't be read, and nothing writes over it.

Answers you give when the agent is no longer waiting stay in your browser until you open the review there again.

You need Node 22.20 or later and the [`openspec`](https://github.com/Fission-AI/OpenSpec) command: `npm install -g @fission-ai/openspec`.

## Install

Claude Code:

```sh
claude plugin marketplace add tapan1359/specside
claude plugin install specside@specside
```

Codex (follows its docs, not yet tried there):

```sh
codex plugin marketplace add tapan1359/specside
codex plugin add specside@specside
```

Or copy `skills/review-specs` into `~/.claude/skills/` or `~/.agents/skills/`. The skill is then `/review-specs` or `$review-specs`.

## Link requirements to designs

Ask your agent to "match our wireframes to the specs", and say where they are. It looks at each one, shows you which requirement it fits, and after your OK copies it into `openspec/designs/` and links it. A review offers this by itself when requirements have no design and it finds wireframes that could fit.

Wireframes can come from anywhere that gives you an image or an HTML file: Figma, Penpot, Excalidraw, a screenshot, a photo of a whiteboard. Your agent can export them if it has a connector to that tool; otherwise export them yourself. They are copied, not linked, so the page works offline and a requirement asks again when its wireframe changes. When the original changes, export it again over the same file.

To link by hand, name the designs in the requirement, before its first scenario:

```markdown
### Requirement: Lend a book to a member
A librarian SHALL be able to lend a book that is on the shelf to a member.

Wireframes: W03 Lend a book, W04 Find a member
```

Write `Wireframes: none` when no screen is needed. `openspec validate --strict` accepts the line.

Keep the designs in `openspec/designs/`, as PNG, JPEG, GIF, WebP, SVG or HTML, named by id: `W03-lend-a-book.html`, `W01-book-list@phone.svg`. HTML must be self-contained. To set sizes or link to a design you can't export, add a `designs.json`, as [the sample](sample/openspec/designs/designs.json) does. Designs that are not in it are still found by name.

## What is in it

- [SKILL.md](skills/review-specs/SKILL.md): the instructions.
- [build.mjs](skills/review-specs/scripts/build.mjs): reads the specs through `openspec` and fills the page. With `--wait` it serves the page on `127.0.0.1` until you press Send, and saves your answers. No dependencies.
- [review.html](skills/review-specs/assets/review.html): the page. It can reach nothing but that local address, and HTML designs run in a sandboxed frame.

## Try the sample

The sample is an invented neighborhood library with two changes, nine requirements and eight designs:

```sh
git clone https://github.com/tapan1359/specside
cd specside
node skills/review-specs/scripts/build.mjs --root sample
```

Open the page it prints. Without `--wait` it is a plain file, so answers stay in your browser. Some things are left for you to find:

- "List the books" drops a rule from the current spec, and its screen does not say when the library opens.
- "Take a book back" has no design linked, though W08 Returns desk fits it. The command lists W08 under `unusedDesigns`.
- "Show a member card" links to a design kept elsewhere.
- "Welcome a new member" names a design, W12, that does not exist.

## Contribute

Issues and pull requests are welcome. Run `npm test` first; it needs the `openspec` command too.

[MIT license](LICENSE).
