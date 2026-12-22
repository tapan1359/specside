# specside

`review-specs` is a skill for Claude Code and Codex. It puts each [OpenSpec](https://github.com/Fission-AI/OpenSpec) requirement beside its wireframe, asks you for OK, Change or Question, and has your agent apply the answers.

It is an independent project, not affiliated with OpenSpec.

## Use it

In an OpenSpec project, ask your agent to "review the specs", or name the skill:

| | |
| --- | --- |
| Claude Code | `/specside:review-specs [change or spec names]` |
| Codex | `$review-specs [change or spec names]` |

1. A page opens with why each change exists and every requirement with its screen.
2. You answer each requirement. For a changed one, the page marks what is different from the current spec.
3. Press **Send**. The agent, which was waiting in the chat, edits the specs and designs, and answers your questions.

If the agent is no longer waiting, the page copies the answers for you to paste into the chat.

Answers stay in your browser, so you can stop and come back: ask for the review again and it opens with them. When a requirement or its design is edited, only that one asks again.

You need Node 22 or later and the `openspec` command.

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

Or copy `skills/review-specs` into `~/.claude/skills/` or `~/.agents/skills/`.

## Link requirements to designs

Name the designs in the requirement, before its first scenario:

```markdown
### Requirement: Lend a book to a member
A librarian SHALL be able to lend a book that is on the shelf to a member.

Wireframes: W03 Lend a book, W04 Find a member
```

Write `Wireframes: none` when no screen is needed. `openspec validate --strict` accepts the line.

Keep the designs in `openspec/designs/`, as images or HTML, named by id: `W03-lend-a-book.html`, `W01-book-list@phone.svg`. HTML must be self-contained. To set sizes or link to designs elsewhere, add a `designs.json`, as [the sample](sample/openspec/designs/designs.json) does.

## What is in it

- [SKILL.md](skills/review-specs/SKILL.md): the instructions.
- [build.mjs](skills/review-specs/scripts/build.mjs): reads the specs through `openspec` and fills the page. With `--wait` it serves the page on `127.0.0.1` until you press Send. No dependencies.
- [review.html](skills/review-specs/assets/review.html): the page. It can reach nothing but that local address, and HTML designs run in a sandboxed frame.

Try it on the sample library: `node skills/review-specs/scripts/build.mjs --root sample`, then open the page it prints. Run the tests with `npm test`.

MIT license.
