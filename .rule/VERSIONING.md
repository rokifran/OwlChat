# Version numbering

OwlChat versions follow the scheme used in [Parasti](https://github.com/rokifran/Parasti)
(see its [VERSIONING.md](https://github.com/rokifran/Parasti/blob/main/VERSIONING.md)):
[Semantic Versioning 2.0.0](https://semver.org/) with a `v` prefix —
**`vMAJOR.MINOR.PATCH`** (for example `v1.2.3`).

The project is currently pre-1.0 (`0.1.0`): the API and schema may still shift.
The first stable release will be tagged `v1.0.0`; until then, 0.x tags follow the
same bump rules below.

```
v1.2.3
│ │ │
│ │ └── PATCH  bug fixes, hotfixes, docs, dependency bumps
│ └────── MINOR: new features, additive API/migrations
└────────── MAJOR: breaking changes
```

## What bumps what

| Bump | When | Examples |
|---|---|---|
| **MAJOR** | Existing deployments or user data would break on update | Removing or renaming an API route or its response shape; a migration that rewrites or drops user data (`chats`, `messages`, `files`); an env var or config key that stops working; changes requiring manual steps to upgrade |
| **MINOR** | New functionality, fully backwards-compatible | New chat/tool feature, new API route, new admin dashboard section, **additive** migrations (new tables/columns), new MCP tool in `python/tools_server.py` |
| **PATCH** | Fixes that change no behavior users depend on | Bug fixes, `hotfix/*` releases off `main`, docs, dependency updates, Docker/build fixes |

Tie-breakers:

- A migration file is **additive** (new tables, new nullable columns, new
  indexes) → at least MINOR. Anything that transforms existing rows or removes
  a column → MAJOR.
- Uncertain whether a change is MAJOR or MINOR → treat it as MAJOR.
- One release = one bump. If a cycle contains both a feature and a fix, it is
  one MINOR release, not two.

## Conventional Commits map the bump

Version is derived from the commit history of the cycle:

- `fix:*`, `chore:*`, `docs:*` → PATCH
- `feat:*` → MINOR
- `feat!:` or any commit with a `BREAKING CHANGE:` footer → MAJOR

## Pre-releases (optional)

Rarely needed in a solo workflow, but if an unreleased build must be
referenced, use a SemVer pre-release of the *next* planned version:

```
v1.1.0-beta.1   first testable build
v1.1.0-rc.1     candidate, only regression fixes expected
v1.1.0          the actual release, tagged on main
```

Pre-release tags are disposable and never block `main`.

## Where the version lives

1. During a cycle, `package.json` keeps the version of the **last** release.
2. When cutting a release, one `chore(release): v1.1.0` commit updates
   `package.json` (and any other manifest carrying the number, e.g. the Docker
   image tag in `docker/`) and lands on `main`.
3. Tag `main` with an **annotated** tag right after the merge:
   `git tag -a v1.1.0 -m "OwlChat 1.1.0"`.
4. Hotfixes repeat the same steps with the next PATCH: bump and tag on `main`.

Tag names are always lowercase `v` + the exact `package.json` version. There
is exactly one tag per release; re-tagging a different commit with the same
name is forbidden — fix forward with a new PATCH instead.

## Database migrations are numbered separately

Files in `migrations/` use their own sequential scheme (`0001_users_chats.sql`,
`0002_quota_usage.sql`, …) that never mentions app versions. Migration numbers
only guarantee apply order; the release notes of a version list which
migrations it contains. Deleting or renumbering an existing migration file is
forbidden even if the release hasn't shipped — add a new one instead.

## Release notes

Every release tag gets a short changelog entry: the version, the date, the
highlights, and — when migrations are included — the exact list of migration
files and whether each is additive or breaking. A self-hosting user upgrading
their Docker deployment should be able to go from any previous version to the
target by reading only the entries between the two versions.
