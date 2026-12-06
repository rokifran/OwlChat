"""Tool `simpan_memori` & `ingat` — memori jangka panjang user (markdown + FTS5 index).

Source of truth: satu file markdown per fakta di <data_dir>/memori/
(``<id>-<slug>.md``, YAML frontmatter + body). LLM/frontend tak menyadari
format; index SQLite FTS5 di <data_dir>/memori/index.db hanyalah cache derived
yang boleh stale — file selalu menang, dan index dibangun ulang saat proses
start. Isolasi per user lewat injeksi `data_dir` dari Node (mcpRunner).

Recall = BM25 (FTS5 trigram, substring match ≥3 char, cover CJK/Thai).
Query < 3 karakter atau index tak tersedia → scan langsung file .md dari
filesystem (fail-open). Sinonim multibahasa ditangani LLM lewat frontmatter
`tags`, bukan stemming/embedding.
"""
from __future__ import annotations
import datetime as _dt
import sys
import json
import os
import re
import sqlite3
import unicodedata
from pathlib import Path

from mcp.types import Tool

KINDS = ("fakta", "preferensi", "keputusan", "insight")

MAX_CONTENT = 20_000  # batas satu fakta; LLM tak boleh numpuk folder dengan blob

# Index derived: virtual table murni (tanpa external-content) — rowid eksplisit
# = id fakta, sync manual per-baris. Boleh dihapus kapan saja; dibangun ulang
# dari folder saat proses start.
SCHEMA_FTS = """
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  content, entities, tags, kind UNINDEXED, created_at UNINDEXED,
  tokenize='trigram'
);
"""

FM_KEYS = ("id", "created_at", "kind", "entities", "tags")


def _parse_frontmatter(text: str) -> tuple[dict, str]:
    """Parse frontmatter yang ditulis sendiri (key per baris, `key: value`).

    Return (meta, content) — meta {} bila format tidak sesuai; content = body
    setelah `---` penutup, di-strip.
    """
    if not text.startswith("---"):
        return {}, text.strip()
    try:
        end = text.index("\n---", 3) + 1
    except ValueError:
        return {}, text.strip()
    meta: dict = {}
    for line in text[3:end].splitlines():
        m = re.match(r"^(\w+):\s*(.*)$", line.strip())
        if m and m.group(1) in FM_KEYS:
            meta[m.group(1)] = m.group(2).strip()
    return meta, text[end + 4:].strip()


def _md_path(folder: str | Path, mid: int, content: str) -> Path:
    """Filename `<id>-<slug>.md` di folder memori — slug dari content
    (NFKD→ascii→alnum)."""
    norm = unicodedata.normalize("NFKD", content).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", norm.lower()).strip("-")[:40].strip("-")
    if not slug:
        slug = "fakta"
    return Path(folder) / f"{mid}-{slug}.md"


def _connect(args: dict) -> tuple[Path, bool]:
    """Siapkan folder memori + index FTS5. Return (folder_memori, fts_ok).

    fts_ok False (SQLite tanpa trigram) → recall & sync index di-skip, recall
    scan file .md langsung. Index dibangun ulang di sini: file menang atas
    index (fail-open, konsisten).
    """
    d = args.get("data_dir") or args.get("cwd")
    if not d:
        raise ValueError("data_dir tidak tersedia (Node harus menyuntik folder data user)")
    folder = Path(d) / "memori"
    folder.mkdir(parents=True, exist_ok=True)
    fts_ok = True
    try:
        conn = sqlite3.connect(folder / "index.db")
        try:
            conn.execute("CREATE VIRTUAL TABLE IF NOT EXISTS _fts_probe USING fts5(x, tokenize='trigram')")
            conn.execute("DROP TABLE IF EXISTS _fts_probe")
            conn.executescript(SCHEMA_FTS)
        finally:
            conn.close()
        _rebuild_index(folder)
    except sqlite3.Error:
        # ponytail: SQLite <3.34 (tanpa trigram) → recall scan file saja; naikkan
        # minversi/embedding saat user komplain recall.
        fts_ok = False
    return folder, fts_ok


def _read_fact(path: Path) -> dict | None:
    """Satu file .md → row {id, created_at, kind, content, entities, tags}."""
    try:
        meta, content = _parse_frontmatter(path.read_text(encoding="utf-8"))
    except OSError:
        return None
    try:
        mid = int(meta.get("id", ""))
    except ValueError:
        return None
    if not content:
        return None
    return {"id": mid, "created_at": meta.get("created_at", ""),
            "kind": meta.get("kind", "fakta"), "content": content,
            "entities": meta.get("entities", ""), "tags": meta.get("tags", "")}


def _scan_files(folder: Path, q: str, kind, limit: int) -> list[dict]:
    """Fallback & daftar: baca folder .md langsung, filter, urut id DESC."""
    rows = [r for r in (_read_fact(p) for p in folder.glob("*.md")) if r]
    if kind:
        rows = [r for r in rows if r["kind"] == kind]
    if q:
        ql = q.lower()
        rows = [r for r in rows if ql in r["content"].lower()
                or ql in r["entities"].lower() or ql in r["tags"].lower()]
    rows.sort(key=lambda r: r["id"], reverse=True)
    return rows[:limit]


def _sync_index(conn: sqlite3.Connection, mid: int, kind: str, entities: str, tags: str, content: str) -> None:
    conn.execute("DELETE FROM memories_fts WHERE rowid = ?", (mid,))
    conn.execute("INSERT INTO memories_fts(rowid, kind, content, entities, tags) VALUES (?, ?, ?, ?, ?)",
                 (mid, kind, content, entities, tags))
    conn.commit()


def _rebuild_index(folder: Path) -> None:
    """Rebuild penuh dari folder .md — dipanggil saat proses start."""
    files = sorted(folder.glob("*.md"))
    conn = sqlite3.connect(folder / "index.db")
    try:
        conn.executescript(SCHEMA_FTS)
        n = conn.execute("SELECT COUNT(*) FROM memories_fts").fetchone()[0]
        if n == len(files):
            return  # index sudah match jumlah file → skip (hemat startup)
        conn.execute("DELETE FROM memories_fts")
        for p in files:
            row = _read_fact(p)
            if row:
                conn.execute(
                    "INSERT INTO memories_fts(rowid, kind, content, entities, tags) VALUES (?, ?, ?, ?, ?)",
                    (row["id"], row["kind"], row["content"], row["entities"], row["tags"]))
        conn.commit()
    finally:
        conn.close()


def _row(r: dict) -> dict:
    return {k: r[k] for k in ("id", "created_at", "kind", "content", "entities", "tags")}


def _limit(args: dict, default: int, cap: int) -> int:
    v = args.get("limit")
    if v is None:
        return default
    try:
        n = int(v)
    except (TypeError, ValueError):
        return default
    return max(1, min(n, cap))


def handle_memory(args: dict) -> str:
    op = args.get("op", "simpan")
    folder, fts_ok = _connect(args)
    if op == "simpan":
        content = (args.get("content") or "").strip()
        if not content:
            raise ValueError("content kosong")
        kind = args.get("kind") or "fakta"
        if kind not in KINDS:
            raise ValueError(f"kind harus salah satu dari: {', '.join(KINDS)}")
        entities = (args.get("entities") or "").strip()
        tags = (args.get("tags") or "").strip()
        if len(content) > MAX_CONTENT:
            raise ValueError(f"content terlalu panjang (maks {MAX_CONTENT} karakter)")
        existing = [r for r in (_read_fact(p) for p in folder.glob("*.md")) if r]
        for row in existing:
            if row["content"] == content:
                return json.dumps({"hasil": "sudah ada", "id": row["id"],
                                   "catatan": "fakta identik sudah tersimpan, tidak ditulis ulang"})
        mid = max((r["id"] for r in existing), default=0) + 1
        created = _dt.datetime.now().isoformat(timespec="seconds")
        tmp = folder / f".tmp-{mid}.md"
        tmp.write_text(
            f"---\nid: {mid}\ncreated_at: {created}\nkind: {kind}\n"
            f"entities: {entities}\ntags: {tags}\n---\n{content}\n", encoding="utf-8")
        os.replace(tmp, _md_path(folder, mid, content))
        if fts_ok:  # fail-open: index gagal → fakta tetap aman di file
            try:
                conn = sqlite3.connect(folder / "index.db")
                try:
                    _sync_index(conn, mid, kind, entities, tags, content)
                finally:
                    conn.close()
            except sqlite3.Error as e:
                print(f"[memory] warning: sync index gagal (fakta tetap tersimpan): {e}", file=sys.stderr)
        return json.dumps({"hasil": "tersimpan", "id": mid})
    if op == "hapus":
        mid = args.get("id")
        if isinstance(mid, bool) or not isinstance(mid, int):
            raise ValueError("id wajib diisi untuk op hapus")
        target = list(folder.glob(f"{mid}-*.md"))
        if target:
            target[0].unlink()
            if fts_ok:
                try:
                    conn = sqlite3.connect(folder / "index.db")
                    try:
                        conn.execute("DELETE FROM memories_fts WHERE rowid = ?", (mid,))
                        conn.commit()
                    finally:
                        conn.close()
                except sqlite3.Error:
                    pass
            return json.dumps({"hasil": "terhapus", "id": mid})
        return json.dumps({"hasil": "tidak ditemukan", "id": mid})
    if op == "daftar":
        limit = _limit(args, 20, 100)
        rows = _scan_files(folder, "", None, limit)
        return json.dumps([{"id": r["id"], "created_at": r["created_at"],
                            "kind": r["kind"], "content": r["content"]} for r in rows],
                          ensure_ascii=False)
    raise ValueError(f"Operasi tidak dikenal: {op}")


def handle_recall(args: dict) -> str:
    q = (args.get("query") or "").strip()
    kind = args.get("kind")
    limit = _limit(args, 10, 50)
    folder, fts_ok = _connect(args)
    rows: list[dict] = []
    if q and fts_ok:
        rows = _fts_search(folder, q, kind, limit) or _scan_files(folder, q, kind, limit)
    else:
        rows = _scan_files(folder, q, kind, limit)
    return json.dumps([_row(r) for r in rows], ensure_ascii=False)


def _fts_search(folder: Path, q: str, kind, limit: int) -> list[dict]:
    # Term per kata + OR: "kopi favorit" harus kena memori yang hanya berisi
    # "kopi" — phrase utuh kontigu terlalu ketat untuk recall percakapan.
    # Term ≥3 char via FTS; term lebih pendek tak bisa trigram — scan fallback
    # (`_scan_files` dipanggil caller bila FTS kosong) yang menutupinya.
    exprs = ['"' + t.replace('"', '""') + '"'
             for t in re.findall(r"\w+", q) if len(t) >= 3]
    if not exprs:
        return []
    match = " OR ".join(exprs)
    sql = ("SELECT rowid, created_at, kind, content, entities, tags "
           "FROM memories_fts WHERE memories_fts MATCH ?")
    params: list = [match]
    if kind:
        sql += " AND kind = ?"
        params.append(kind)
    sql += " ORDER BY bm25(memories_fts), rowid DESC LIMIT ?"
    params.append(limit)
    conn = sqlite3.connect(folder / "index.db")
    try:
        hits = conn.execute(sql, params).fetchall()
    except sqlite3.Error:  # index rusak/mismatch → scan fallback
        return []
    finally:
        conn.close()
    return [{"id": h[0], "created_at": h[1], "kind": h[2], "content": h[3],
             "entities": h[4], "tags": h[5]} for h in hits]



MEMORY_TOOL = Tool(
    name="simpan_memori",
    description=(
        "Simpan fakta penting user ke memori jangka panjang (bertahan lintas "
        "percakapan). Panggil SEKALI per fakta atomik — satu kalimat satu fakta, "
        "jangan menggabungkan beberapa fakta. Gunakan saat user menyebut "
        "preferensi, proyek, keputusan, atau info dirinya yang layak diingat. "
        "Hanya untuk fakta tentang user, bukan info sementara percakapan ini. "
        "op: 'simpan' (isi content, kind, entities, tags), 'hapus' (isi id), "
        "'daftar' (lihat memori terbaru)."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "op": {"type": "string", "enum": ["simpan", "hapus", "daftar"]},
            "content": {"type": "string", "description": "Satu fakta atomik, satu kalimat"},
            "kind": {"type": "string", "enum": list(KINDS),
                     "description": "Jenis fakta (default 'fakta')"},
            "entities": {"type": "string",
                         "description": "Nama orang/proyek yang disebut, dipisah koma, mis. 'Alex, projectX'"},
            "tags": {"type": "string",
                     "description": "Kata kunci + sinonim multibahasa, dipisah koma, mis. 'belajar, learning, study'"},
            "id": {"type": "integer", "description": "ID memori (untuk op hapus)"},
            "limit": {"type": "integer", "description": "Batas hasil op daftar (default 20)"},
        },
    },
)

RECALL_TOOL = Tool(
    name="ingat",
    description=(
        "Recall memori jangka panjang user. WAJIB dipanggil sebelum menjawab "
        "pertanyaan tentang user, preferensinya, proyeknya, keputusannya, atau "
        "konteks percakapan sebelumnya. query diisi KATA KUNCI pendek "
        "(1-3 kata, mis. 'kopi', 'nama', 'profesi') — BUKAN kalimat penuh. "
        "query kosong → memori terbaru. Balasan berupa daftar memori; bila "
        "kosong, artinya belum ada memori tentang itu."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "Kata kunci yang dicari (boleh kosong)"},
            "kind": {"type": "string", "enum": list(KINDS), "description": "Filter jenis memori (opsional)"},
            "limit": {"type": "integer", "description": "Batas hasil (default 10)"},
        },
    },
)
