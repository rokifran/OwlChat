"""Tool `simpan_memori` & `ingat` — memori jangka panjang user (SQLite + FTS5).

Memori HANYA tersimpan saat model memanggil `simpan_memori` — tidak ada
pemindaian otomatis setiap pesan. DB per user: <data_dir>/memori.db,
diisolasi lewat injeksi `data_dir` dari Node (mcpRunner.callUserTool),
bukan di folder files user supaya DB tidak muncul di panel pratinjau.

Recall = BM25 (FTS5 trigram, substring match ≥3 char, cover CJK/Thai).
Query < 3 karakter → FTS tak punya hasil, jadi LIKE fallback yang balik.
Sinonim multibahasa ditangani LLM lewat kolom `tags`, bukan stemming/embedding.
"""
from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path

from mcp.types import Tool

KINDS = ("fakta", "preferensi", "keputusan", "insight")

# Skema + trigger sync external-content FTS table (duplikat: versi tanpa FTS5
# untuk SQLite lama yang tak punya tokenizer trigram).
SCHEMA_FTS = """
CREATE TABLE IF NOT EXISTS memories(
  id INTEGER PRIMARY KEY,
  created_at TEXT DEFAULT (datetime('now')),
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  entities TEXT DEFAULT '',
  tags TEXT DEFAULT ''
);
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  content, entities, tags, content='memories', content_rowid='id',
  tokenize='trigram'
);
CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
  INSERT INTO memories_fts(rowid, content, entities, tags)
  VALUES (new.id, new.content, new.entities, new.tags);
END;
CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, content, entities, tags)
  VALUES ('delete', old.id, old.content, old.entities, old.tags);
END;
CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, content, entities, tags)
  VALUES ('delete', old.id, old.content, old.entities, old.tags);
  INSERT INTO memories_fts(rowid, content, entities, tags)
  VALUES (new.id, new.content, new.entities, new.tags);
END;
"""
SCHEMA_LIKE = """
CREATE TABLE IF NOT EXISTS memories(
  id INTEGER PRIMARY KEY,
  created_at TEXT DEFAULT (datetime('now')),
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  entities TEXT DEFAULT '',
  tags TEXT DEFAULT ''
);
"""


def _connect(args: dict) -> tuple[sqlite3.Connection, bool]:
    d = args.get("data_dir") or args.get("cwd")
    if not d:
        raise ValueError("data_dir tidak tersedia (Node harus menyuntik folder data user)")
    p = Path(d) / "memori.db"
    p.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(p)
    fts_ok = True
    try:
        conn.execute("CREATE VIRTUAL TABLE IF NOT EXISTS _fts_probe USING fts5(x, tokenize='trigram')")
        conn.execute("DROP TABLE IF EXISTS _fts_probe")
        conn.executescript(SCHEMA_FTS)
        # DB lama (dibuat tanpa FTS5) yang dibuka di SQLite baru: backfill index.
        conn.execute("INSERT INTO memories_fts(memories_fts) VALUES ('rebuild')")
    except sqlite3.OperationalError:
        # ponytail: SQLite <3.34 (tanpa trigram) → recall LIKE saja; naikkan
        # minversi/embedding saat user komplain recall.
        conn.executescript(SCHEMA_LIKE)
        fts_ok = False
    return conn, fts_ok


def _row(r) -> dict:
    return {"id": r[0], "created_at": r[1], "kind": r[2], "content": r[3],
            "entities": r[4], "tags": r[5]}


MAX_CONTENT = 20_000  # batas satu fakta; LLM tak boleh numpuk DB dengan blob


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
    conn, _fts = _connect(args)
    try:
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
            dup = conn.execute("SELECT id FROM memories WHERE content = ?", (content,)).fetchone()
            if dup:
                return json.dumps({"hasil": "sudah ada", "id": dup[0],
                                   "catatan": "fakta identik sudah tersimpan, tidak ditulis ulang"})
            cur = conn.execute(
                "INSERT INTO memories(kind, content, entities, tags) VALUES (?, ?, ?, ?)",
                (kind, content, entities, tags))
            conn.commit()
            return json.dumps({"hasil": "tersimpan", "id": cur.lastrowid})
        if op == "hapus":
            mid = args.get("id")
            if isinstance(mid, bool) or not isinstance(mid, int):
                raise ValueError("id wajib diisi untuk op hapus")
            n = conn.execute("DELETE FROM memories WHERE id = ?", (mid,)).rowcount
            conn.commit()
            return json.dumps({"hasil": "terhapus" if n else "tidak ditemukan", "id": mid})
        if op == "daftar":
            limit = _limit(args, 20, 100)
            rows = conn.execute(
                "SELECT id, created_at, kind, content FROM memories ORDER BY id DESC LIMIT ?",
                (limit,)).fetchall()
            return json.dumps([{"id": r[0], "created_at": r[1], "kind": r[2], "content": r[3]}
                               for r in rows], ensure_ascii=False)
        raise ValueError(f"Operasi tidak dikenal: {op}")
    finally:
        conn.close()


def handle_recall(args: dict) -> str:
    q = (args.get("query") or "").strip()
    kind = args.get("kind")
    limit = _limit(args, 10, 50)
    conn, fts = _connect(args)
    try:
        if q:
            rows = (_fts_search(conn, fts, q, kind, limit)
                    or _like_search(conn, q, kind, limit))
        else:
            rows = _like_search(conn, "", kind, limit)
    finally:
        conn.close()
    return json.dumps([_row(r) for r in rows], ensure_ascii=False)


def _fts_search(conn, fts: bool, q: str, kind, limit: int) -> list:
    if not fts:
        return []
    # Term per kata + OR: "kopi favorit" harus kena memori yang hanya berisi
    # "kopi" — phrase utuh kontigu terlalu ketat untuk recall percakapan.
    # Term ≥3 char via FTS; term lebih pendek tak bisa trigram — LIKE fallback
    # (`_like_search` dipanggil caller bila FTS kosong) yang menutupinya.
    exprs = ['"' + t.replace('"', '""') + '"'
             for t in re.findall(r"\w+", q) if len(t) >= 3]
    if not exprs:
        return []
    match = " OR ".join(exprs)
    sql = ("SELECT m.id, m.created_at, m.kind, m.content, m.entities, m.tags "
           "FROM memories_fts f JOIN memories m ON m.id = f.rowid "
           "WHERE memories_fts MATCH ?")
    params: list = [match]
    if kind:
        sql += " AND m.kind = ?"
        params.append(kind)
    sql += " ORDER BY bm25(memories_fts), m.id DESC LIMIT ?"
    params.append(limit)
    return conn.execute(sql, params).fetchall()


def _like_search(conn, q: str, kind, limit: int) -> list:
    sql = "SELECT id, created_at, kind, content, entities, tags FROM memories"
    params: list = []
    if q:
        esc = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        sql += " WHERE (content LIKE ? ESCAPE '\\' OR entities LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\')"
        like = f"%{esc}%"
        params = [like, like, like]
        if kind:
            sql += " AND kind = ?"
            params.append(kind)
    elif kind:
        sql += " WHERE kind = ?"
        params.append(kind)
    sql += " ORDER BY id DESC LIMIT ?"
    params.append(limit)
    return conn.execute(sql, params).fetchall()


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
