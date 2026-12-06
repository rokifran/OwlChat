"""Regresi tool simpan_memori/ingat — roundtrip, dedup, isolasi, fallback.

Engine: markdown per-fakta (source of truth) di <data_dir>/memori/ + SQLite
FTS5 index derived (memori/index.db, boleh stale → rebuild dari folder).
"""
import json, os, sqlite3, sys, tempfile
from pathlib import Path

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from tools.memory import handle_memory, handle_recall

d = tempfile.mkdtemp(prefix="owlchat-memtest")

# 1) simpan → ingat roundtrip (trigram substring match, di tengah kalimat)
r = json.loads(handle_memory({"data_dir": d, "op": "simpan",
    "content": "pemilik suka kopi susu tanpa gula", "kind": "preferensi",
    "entities": "pemilik", "tags": "kopi, coffee, beverage"}))
assert r["hasil"] == "tersimpan" and isinstance(r["id"], int), r
r = json.loads(handle_recall({"data_dir": d, "query": "kopi"}))
assert len(r) == 1 and "kopi susu" in r[0]["content"], r
assert r[0]["kind"] == "preferensi" and r[0]["entities"] == "pemilik", r

# 1b) query multi-kata non-kontigu: tiap term dicari terpisah (OR + bm25)
r = json.loads(handle_recall({"data_dir": d, "query": "kopi favorit"}))
assert len(r) == 1 and "kopi susu" in r[0]["content"], r
r = json.loads(handle_recall({"data_dir": d, "query": "Apa kopi favoritku?"}))
assert len(r) == 1, r
r = json.loads(handle_recall({"data_dir": d, "query": "pesawat roket"}))
assert r == [], r  # tak ada term yang cocok → memang kosong

# 1c) file markdown source of truth: format frontmatter + body, index.db derived
folder = Path(d) / "memori"
mds = list(folder.glob("*.md"))
assert len(mds) == 1, mds
text = mds[0].read_text(encoding="utf-8")
assert text.startswith("---\nid: 1\ncreated_at: "), text
assert "kind: preferensi\nentities: pemilik\ntags: kopi, coffee, beverage\n" in text, text
assert text.rstrip().endswith("pemilik suka kopi susu tanpa gula"), text
assert (folder / "index.db").is_file(), "index.db harus ada"

# 2) dedup: konten identik → tidak ditulis ulang
r = json.loads(handle_memory({"data_dir": d, "op": "simpan",
    "content": "pemilik suka kopi susu tanpa gula"}))
assert r["hasil"] == "sudah ada" and r["id"] == 1, r
assert len(list(folder.glob("*.md"))) == 1, "dedup tidak boleh bikin file baru"

# 3) filter kind di recall FTS
handle_memory({"data_dir": d, "op": "simpan",
    "content": "Keputusan: pakai SQLite untuk memori", "kind": "keputusan"})
r = json.loads(handle_recall({"data_dir": d, "query": "sqlite", "kind": "keputusan"}))
assert len(r) == 1 and r[0]["kind"] == "keputusan", r

# 3b) limit negatif/0 tidak boleh jadi unlimited (SQLite LIMIT -n = tanpa batas)
handle_memory({"data_dir": d, "op": "simpan", "content": "Fakta coba satu"})
handle_memory({"data_dir": d, "op": "simpan", "content": "Fakta coba dua"})
for bad_limit in (-5, 0):
    r = json.loads(handle_recall({"data_dir": d, "query": "coba", "limit": bad_limit}))
    assert 0 < len(r) <= 1, (bad_limit, r)  # clamp [1, cap], bukan semua baris
r = json.loads(handle_memory({"data_dir": d, "op": "daftar", "limit": -5}))
assert 0 < len(r) <= 20, r
r = json.loads(handle_recall({"data_dir": d, "limit": "abc"}))  # tak valid → default
assert isinstance(r, list), r

# 3c) content kelewat panjang ditolak
try:
    handle_memory({"data_dir": d, "content": "x" * 20_001})
    raise AssertionError("harusnya ditolak")
except ValueError as e:
    assert "terlalu panjang" in str(e), e

# 4) query pendek (<3 char) → fallback scan file .md tetap ketemu
r = json.loads(handle_recall({"data_dir": d, "query": "sq"}))
assert len(r) == 1 and "SQLite" in r[0]["content"], r

# 5) isolasi antar user: data_dir beda → recall kosong
d2 = tempfile.mkdtemp(prefix="owlchat-memtest")
r = json.loads(handle_recall({"data_dir": d2, "query": "kopi"}))
assert r == [], r

# 6) hapus (id bool juga harus ditolak, bukan dianggap 1)
try:
    handle_memory({"data_dir": d, "op": "hapus", "id": True})
    raise AssertionError("id:true harusnya ditolak")
except ValueError:
    pass
mid = json.loads(handle_recall({"data_dir": d, "query": "sqlite"}))[0]["id"]
r = json.loads(handle_memory({"data_dir": d, "op": "hapus", "id": mid}))
assert r["hasil"] == "terhapus", r
r = json.loads(handle_recall({"data_dir": d, "query": "sqlite"}))
assert r == [], r
assert not list(folder.glob(f"{mid}-*.md")), "file .md harus ikut terhapus"

# 7) validasi: content kosong & kind asing ditolak
for bad in ({"data_dir": d, "content": "  "},
            {"data_dir": d, "content": "x", "kind": "gibberish"}):
    try:
        handle_memory(bad)
        raise AssertionError("harusnya ditolak: " + json.dumps(bad))
    except ValueError:
        pass

# 8) query dengan tanda kutip tidak crash (phrase escaping)
r = json.loads(handle_recall({"data_dir": d, "query": 'kopi "susu"'}))
assert isinstance(r, list), r

# 9) crash-safety rename: simpan → file final ada, tmp tidak tertinggal
r = json.loads(handle_memory({"data_dir": d, "op": "simpan",
    "content": "fakta crash safe untuk test rename"}))
assert r["hasil"] == "tersimpan", r
crash_md = list(folder.glob(f"{r['id']}-*.md"))
assert len(crash_md) == 1 and str(r["id"]) in crash_md[0].name, crash_md
assert not list(folder.glob(".tmp-*")), "tmp file harus sudah di-rename"
assert "fakta crash safe" in crash_md[0].read_text(encoding="utf-8"), crash_md

# 10) rebuild dari folder: index.db dihapus → recall membangun ulang → sama
(db := folder / "index.db").unlink()
r_before = json.loads(handle_recall({"data_dir": d, "query": "coba satu"}))
r = json.loads(handle_recall({"data_dir": d, "query": "coba satu"}))
assert r == r_before and len(r) == 2, (r_before, r)
assert db.is_file(), "index.db harus dibangun ulang"

# 11) fail-open index rusak: simpan tetap sukses, recall tetap isi via scan
db.write_bytes(b"bukan-sqlite")
r = json.loads(handle_memory({"data_dir": d, "op": "simpan",
    "content": "fakta fail open saat index rusak"}))
assert r["hasil"] == "tersimpan", r
r = json.loads(handle_recall({"data_dir": d, "query": "fail open"}))
assert len(r) == 1 and "fail open" in r[0]["content"], r

# 12) filename slug: 2 fakta konten beda, kind sama → 2 file beda, id increment
d3 = tempfile.mkdtemp(prefix="owlchat-memtest")
f3 = Path(d3) / "memori"
r1 = json.loads(handle_memory({"data_dir": d3, "op": "simpan",
    "content": "pemilik minum kopi tiap pagi di teras", "kind": "fakta"}))
r2 = json.loads(handle_memory({"data_dir": d3, "op": "simpan",
    "content": "pemilik minum teh tiap sore di taman", "kind": "fakta"}))
assert r2["id"] == r1["id"] + 1, (r1, r2)
names = sorted(p.name for p in f3.glob("*.md"))
assert len(names) == 2 and names[0] != names[1], names
assert names[0].startswith(f"{r1['id']}-") and names[1].startswith(f"{r2['id']}-"), names

print("PASS: simpan_memori/ingat roundtrip, dedup, filter, scan fallback, isolasi, hapus, validasi")
print("PASS: crash-safety rename, rebuild dari folder, fail-open index rusak, filename slug")
print("semua test lulus")
