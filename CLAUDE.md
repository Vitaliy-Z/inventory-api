## Checks

Run before reporting work as done; CI runs the same set:

```sh
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
```

## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

Do not read the specs of completed features. A feature is completed when every ticket in its `issues/` directory has the status `done`; check the status lines with `grep`, without opening the spec.

### Ticket status

Set a ticket's status to `done` only after the user's review has passed, following the order in "Ticket workflow" below.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

After `implement`, leave the ticket's changes uncommitted and wait for the user's review. This overrides the commit step in the `implement` skill. An agent's `code-review` does not count as that review.

Only when the user says the review has passed, complete the ticket in this order:

1. Commit all of the ticket's uncommitted changes.
2. In the ticket's Markdown file, tick every acceptance criterion you have verified and set the status line to `done`. Commit that change separately.
3. Push the commits.

Write commit messages in English, in Conventional Commits format. Every commit for a ticket names its number and title as the scope, e.g. `feat(01-register): add registration endpoint`.
