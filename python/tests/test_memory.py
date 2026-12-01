"""Regresi tool simpan_memori/ingat — roundtrip, dedup, isolasi, fallback."""
import json, os, sys, tempfile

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

# 2) dedup: konten identik → tidak ditulis ulang
r = json.loads(handle_memory({"data_dir": d, "op": "simpan",
    "content": "pemilik suka kopi susu tanpa gula"}))
assert r["hasil"] == "sudah ada", r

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

# 4) query pendek (<3 char) → fallback LIKE tetap ketemu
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

print("PASS: simpan_memori/ingat roundtrip, dedup, filter, LIKE, isolasi, hapus, validasi")
