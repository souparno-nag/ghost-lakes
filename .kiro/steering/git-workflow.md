---
inclusion: always
---

# Git workflow

## Commit often

After every meaningful change, even a small one, commit. That means: each completed spec task, each new or edited steering file, hook or config, each data update, and each bug fix. Never batch unrelated changes into one commit.

## Before committing

Run `npm run lint`. If any tests exist, run `npx vitest run`. Do not commit if either fails — fix the problem first, or tell the user.

## Commit message format (Conventional Commits)

Use one of these prefixes: `feat:`, `fix:`, `data:`, `test:`, `docs:`, `chore:`, `style:`, `refactor:`.

One short subject line, max 72 characters. Add a body only when the reason isn't obvious from the subject.

Example: `data: add traced lakes for Majestic area`

## Staging

Stage specific files with `git add <paths>`. Check `git status` first. Never use `git add -A` blindly.

## Never commit

- Secrets or `.env` files
- `node_modules/`
- Raw files over 10 MB
- `.kiro/` must never be added to `.gitignore`

## History and push

Do not push unless the user asks. Do not rewrite history (`--amend`, `rebase`, `push --force`) on commits that are already pushed.

## Kiro log

After committing a change that used a Kiro feature, add a row to `docs/kiro-log.md` and include that edit in the same commit.
