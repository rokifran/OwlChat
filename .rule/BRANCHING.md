# Branching workflow

Solo-maintained project — adapted from the
[Parasti](https://github.com/rokifran/Parasti/blob/main/BRANCHING.md) model and
simplified: three permanent branches, no throwaway work branches.

```
main      ════════════●═════════════▶   release, tagged
                        ▲
                        │
staging   ──────●───────●──────▶   QA package per cycle
                ▲
                │
dev       ─●──●──●──●──●──────▶   daily work, direct commits
```

## The branches

| Branch | Purpose | Direct commits? |
|---|---|---|
| `main` | Always buildable and deployable. Releases are tagged here. | ❌ never — only merges from `staging` |
| `staging` | QA: one cycle's work tested as a package | ❌ never — only receives merges from `dev` |
| `dev` | Daily development workspace | ✅ yes — commit directly here |

## One cycle

```bash
# 1. Work: commit straight to dev as you go
git switch dev
# …work, commit…

# 2. Ready to test the batch: package it on staging
git switch staging
git merge dev
# → QA locally (scripts/qa.sh), fix anything found on dev, merge again

# 3. Batch passes: release
git switch main
git merge staging
git tag v1.1.0        # bump per .rule/VERSIONING.md
git push origin main v1.1.0

# 4. Keep dev in sync with anything done on main
git switch dev
git merge main
```

Small urgent fix that can't wait for a cycle: commit on `dev`, then run steps
2–4 with the next PATCH bump. Nothing bypasses the flow — with three branches
the flow is short enough that bypassing saves nothing.

External pull requests (if any appear): contributors work in `feature/<name>`
branches cut from `dev`; the maintainer merges them into `dev` and the cycle
proceeds as normal.

Commit messages follow Conventional Commits, same as the existing history:
`fix(chat): pemulihan stream gagal — event error + retry saat connect`.

## Rules worth keeping

1. **`staging` is not a second `dev`.** It only receives merges from `dev`.
   Direct commits there are how the branch loses its purpose.
2. **`main` never sits stale.** If it hasn't moved in weeks while `dev` has,
   a release is overdue — package what's on `staging` and ship it.
3. **`main` is always deployable.** Never merge into `main` what breaks the
   Docker build.
4. **Version bump follows the commits** — see [VERSIONING.md](VERSIONING.md).
   One release = one bump, tagged on `main`.
