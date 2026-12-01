# Branching workflow

Solo-maintained project — kept deliberately simple, adapted from the
[Parasti](https://github.com/rokifran/Parasti/blob/main/BRANCHING.md) model.

## The branches

| Branch | Purpose | Direct commits? |
|---|---|---|
| `main` | Always buildable and deployable. Releases are tagged here. | ✅ yes, for small changes |
| `feature/*`, `fix/*`, `chore/*` | Short-lived work branches for anything bigger | ✅ yes — cut from `main`, merge back, delete |

No `dev`, no `staging` — QA happens locally before merging to `main`.

## Naming conventions

- `feature/<short-name>` — new functionality (`feature/chat-export`)
- `fix/<issue-or-topic>` — bug fixes (`fix/stream-retry`)
- `chore/<topic>` — tooling, docs, refactors (`chore/migration-cleanup`)

Commit messages follow Conventional Commits, same as the existing history:
`fix(chat): pemulihan stream gagal — event error + retry saat connect`.

## One cycle

```bash
# Small change: commit straight to main
git switch main
# …work, commit, push…

# Bigger change: branch, work, merge, delete
git switch main
git switch -c feature/chat-export
# …work, commit…
git switch main
git merge feature/chat-export
git branch -d feature/chat-export
```

## Rules worth keeping

1. **`main` is always deployable.** Never push something that breaks the
   Docker build; test before merging.
2. **Branches die after merge.** Keep work branches days old, not months.
3. **Version bump follows the commits** — see [VERSIONING.md](VERSIONING.md).
   One merge cycle = one bump, tagged on `main`.
