#!/usr/bin/env python3
"""Migrasi one-shot: memori.db lama (SQLite) → markdown per fakta + index FTS5.

Dijalankan manual per deployment SEKALI (bukan bagian MCP server):

    python3 python/migrate_memori.py <data_dir>   # default ./data

Untuk tiap user: baca semua row `memories` dari <data_dir>/user-data/<id>/memori.db,
tulis satu file .md per fakta di .../memori/ (format identik dengan yang
dihasilkan handle_memory), lalu build index FTS5. memori.db lama DIPERTAHANKAN
(backup) — tidak dihapus, tidak direname. Idempotent: file .md yang sudah ada
tidak di-timpa.
"""
from __future__ import annotations

import datetime as _dt
import os
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))
from tools.memory import _md_path, _parse_frontmatter, _rebuild_index  # noqa: E402


def _iso_created_at(raw: str) -> str:
    """Format created_at ke iso seconds; fallback raw bila tidak parseable."""
    try:
        return _dt.datetime.fromisoformat(raw).isoformat(timespec="seconds")
    except (ValueError, TypeError):
        return raw


def _existing_ids(folder: Path) -> set[int]:
    ids: set[int] = set()
    for p in folder.glob("*.md"):
        meta, _ = _parse_frontmatter(p.read_text(encoding="utf-8", errors="replace"))
        try:
            ids.add(int(meta.get("id", "")))
        except ValueError:
            pass
    return ids


def migrate_user(data_dir: Path, user_id: str) -> int:
    old_db = data_dir / "user-data" / user_id / "memori.db"
    folder = data_dir / "user-data" / user_id / "memori"
    if not old_db.is_file():
        return -1
    folder.mkdir(parents=True, exist_ok=True)
    existing = _existing_ids(folder)
    conn = sqlite3.connect(old_db)
    try:
        rows = conn.execute(
            "SELECT id, created_at, kind, content, entities, tags FROM memories ORDER BY id ASC"
        ).fetchall()
    finally:
        conn.close()
    written = 0
    for mid, created_at, kind, content, entities, tags in rows:
        if mid in existing:  # idempotent: jangan timpa file yang sudah ada
            continue
        content = (content or "").strip()
        if not content:
            continue
        created = _iso_created_at(created_at)
        tmp = folder / f".tmp-{mid}.md"
        tmp.write_text(
            f"---\nid: {mid}\ncreated_at: {created}\nkind: {kind}\n"
            f"entities: {entities or ''}\ntags: {tags or ''}\n---\n{content}\n",
            encoding="utf-8")
        os.replace(tmp, _md_path(folder, mid, content))
        written += 1
    # Build index fresh dari folder (hapus index.db lama agar tidak stale).
    (folder / "index.db").unlink(missing_ok=True)
    _rebuild_index(folder)
    return len(rows)


def main() -> None:
    data_dir = Path(sys.argv[1] if len(sys.argv) > 1 else "./data")
    ud = data_dir / "user-data"
    if not ud.is_dir():
        print(f"tidak ada {ud} — tidak ada yang dimigrasi")
        return
    for user_id in sorted(p.name for p in ud.iterdir() if p.is_dir()):
        n = migrate_user(data_dir, user_id)
        if n < 0:
            print(f"SKIP: {user_id} (tidak ada memori.db)")
        else:
            print(f"OK: {user_id} migrated {n} facts")


if __name__ == "__main__":
    main()
