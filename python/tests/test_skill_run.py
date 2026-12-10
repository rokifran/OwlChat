"""Regresi tool `jalankan_skill` — eksekusi skrip milik skill.

Cakupan: validasi nama/path, cwd = folder user, file hasil dilaporkan lewat
HASIL_FILE, timeout, interpreter tak didukung, {skill_dir} di args.
"""
import os, sys, tempfile
from pathlib import Path

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

data = tempfile.mkdtemp(prefix="owlchat-skillrun-")
os.environ["DATA_DIR"] = data
os.environ.pop("OWLCHAT_USER_DATA_DIR", None)

skill_dir = Path(data) / "skills" / "demo"
(skill_dir / "scripts").mkdir(parents=True)
(skill_dir / "SKILL.md").write_text("---\nname: demo\ndescription: x\n---\nisi")
(skill_dir / "scripts" / "tulis.py").write_text(
    "import os, sys, pathlib\n"
    "print('cwd:', os.getcwd())\n"
    "pathlib.Path('hasil.txt').write_text('ok ' + sys.argv[1])\n"
    "print('skill dir arg:', sys.argv[2])\n"
)
(skill_dir / "scripts" / "lama.py").write_text("import time\ntime.sleep(10)\n")
(skill_dir / "scripts" / "catatan.txt").write_text("bukan skrip")

from tools.skills import handle_skill_run, handle_skills  # noqa: E402

user_dir = tempfile.mkdtemp(prefix="owlchat-skillrun-user-")

# 1) sukses: cwd folder user, {skill_dir} diganti, file hasil dilaporkan
r = handle_skill_run({
    "skill": "demo",
    "script": "scripts/tulis.py",
    "args": ["halo", "{skill_dir}"],
    "cwd": user_dir,
})
assert "exit=0" in r, r
assert f"cwd: {user_dir}" in r, r
assert f"skill dir arg: {skill_dir}" in r, r
assert "HASIL_FILE: hasil.txt" in r, r
assert (Path(user_dir) / "hasil.txt").read_text() == "ok halo"

# 2) path traversal & nama ngawur ditolak
assert "di luar folder skill" in handle_skill_run(
    {"skill": "demo", "script": "../../luar.py", "cwd": user_dir}
)
assert "tidak valid" in handle_skill_run({"skill": "../x", "script": "a.py"})
assert "tidak ditemukan" in handle_skill_run({"skill": "nope", "script": "a.py"})

# 3) ekstensi tak didukung + skrip tidak ada (pesan berisi daftar skrip)
assert "tidak bisa dijalankan" in handle_skill_run(
    {"skill": "demo", "script": "scripts/catatan.txt", "cwd": user_dir}
)
r = handle_skill_run({"skill": "demo", "script": "scripts/hilang.py", "cwd": user_dir})
assert "Skrip tersedia" in r and "scripts/tulis.py" in r, r

# 4) timeout dihormati (detik, minimum 5)
r = handle_skill_run({"skill": "demo", "script": "scripts/lama.py", "cwd": user_dir, "timeout_s": 5})
assert "melebihi batas waktu" in r, r

# 5) baca_skill tetap jalan lewat _skill_root yang sama
assert "---\nname: demo" in handle_skills({"skill": "demo"})
assert "tidak valid" in handle_skills({"skill": "Demo!"})

print("PASS: jalankan_skill — cwd, HASIL_FILE, validasi, timeout")
