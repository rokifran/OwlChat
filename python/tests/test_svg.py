"""Regresi tool buat_svg — simpan, validasi, baca."""
import os, sys, tempfile

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from tools.svg import handle_svg

d = tempfile.mkdtemp(dir="/tmp/opencode")
p = os.path.join(d, "logo.svg")
SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
    '<circle cx="12" cy="12" r="10" fill="#36c"/></svg>'
)

# 1) simpan valid → file terbentuk, suffix dikoreksi, isi cocok
res = handle_svg({"op": "simpan", "path": os.path.join(d, "logo.png"), "kode": SVG})
import json
r = json.loads(res)
assert r["hasil"] == p and os.path.isfile(p), r
assert open(p, encoding="utf-8").read() == SVG + "\n"

# 2) tanpa xmlns / viewBox → ditolak dengan pesan jelas
for bad in ('<svg viewBox="0 0 24 24"><circle r="1"/></svg>',
            '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>'):
    try:
        handle_svg({"op": "simpan", "path": p, "kode": bad})
        raise AssertionError("harusnya ditolak: " + bad)
    except ValueError as e:
        assert "xmlns" in str(e) or "viewBox" in str(e), e

# 3) XML rusak → error jelas, bukan crash
try:
    handle_svg({"op": "simpan", "path": p, "kode": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><circle'})
    raise AssertionError("harusnya ditolak")
except ValueError as e:
    assert "rusak" in str(e), e

# 4) <script> dan <foreignObject> → ditolak
for bad in ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><script>alert(1)</script></svg>',
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><foreignObject>hi</foreignObject></svg>'):
    try:
        handle_svg({"op": "simpan", "path": p, "kode": bad})
        raise AssertionError("harusnya ditolak: " + bad)
    except ValueError as e:
        assert "tidak diizinkan" in str(e), e

# 5) baca → isi balik
out = handle_svg({"op": "baca", "path": p})
assert out.startswith("<svg"), out

# 6) kode kosong / op asal → error
try:
    handle_svg({"op": "simpan", "path": p, "kode": "  "})
    raise AssertionError("harusnya ditolak")
except ValueError as e:
    assert "kosong" in str(e), e
try:
    handle_svg({"op": "hapus", "path": p})
    raise AssertionError("harusnya ditolak")
except ValueError as e:
    assert "hapus" in str(e), e

print("PASS: simpan/validasi/baca buat_svg ok")
