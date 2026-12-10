"""Tool skill: `baca_skill` (baca instruksi) dan `jalankan_skill` (jalankan
skrip milik skill).

Skill dipasang admin ke DATA_DIR/skills/<slug>/ (bisa multi-file: SKILL.md,
file pendamping .md, folder scripts/). System prompt hanya berisi nama +
deskripsi; model memuat isi on-demand lewat baca_skill (progressive
disclosure).

Skrip skill dijalankan dengan interpreter yang sama dengan server tool ini
(sys.executable), cwd = folder file milik user (sama seperti jalankan_kode),
env diwarisi dari proses server. Bukan sandbox adversarial: batasnya path
(skrip harus di dalam folder skill), timeout, dan output clamp. Untuk kode
buatan model sendiri tetap pakai jalankan_kode; tool ini untuk skrip yang
SUDAH terpasang bersama skill.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from mcp.types import Tool

MAX_FILE_CHARS = 120_000  # batas baca per file
MAX_SKILL_TIMEOUT_S = 180

SKILL_READ_TOOL = Tool(
    name="baca_skill",
    description=(
        "Muat isi sebuah skill yang dipasang admin. WAJIB dipanggil sebelum "
        "memakai skill dari daftar skill aktif. skill=nama skill (slug). "
        "file=opsional: 'list' untuk daftar file, atau path file pendamping "
        "(mis. visual-companion.md, scripts/cek.sh). Kosong = SKILL.md utuh."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "skill": {"type": "string", "description": "Nama skill (slug)"},
            "file": {
                "type": "string",
                "description": "'list' = daftar file; path relatif = baca file itu; kosong = SKILL.md",
            },
        },
        "required": ["skill"],
    },
)

_SLUG_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")

# Eksekusi skrip milik skill — mis. skill yang membawa mesin riset Python
# sendiri (scripts/xxx.py). Argumen diteruskan apa adanya; cwd = folder file
# user supaya keluaran relatif (mis. research/x.md) jadi file user.
SKILL_RUN_TOOL = Tool(
    name="jalankan_skill",
    description=(
        "Jalankan skrip milik sebuah skill terpasang, mis. "
        "jalankan_skill(skill='last30days', script='scripts/last30days.py', "
        "args=['topik', '--emit=compact']). Pakai bila SKILL.md menyuruh "
        "menjalankan skrip bawaannya. cwd = folder file user (path relatif di "
        "args menunjuk file user), interpreter = Python server tool, env "
        "server diwarisi, default timeout 180 detik. Cetak 'HASIL_FILE: "
        "<nama_file>' untuk tiap file yang dibuat skrip agar file ikut "
        "terlampir ke pesan; bila skrip menyimpan sendiri, salin path-nya."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "skill": {"type": "string", "description": "Nama skill (slug)"},
            "script": {
                "type": "string",
                "description": "Path skrip relatif di dalam folder skill, mis. scripts/run.py",
            },
            "args": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Argumen CLI untuk skrip (opsional)",
            },
            "timeout_s": {
                "type": "integer",
                "description": f"Batas waktu detik (default {MAX_SKILL_TIMEOUT_S}, maks 600)",
            },
        },
        "required": ["skill", "script"],
    },
)


def _skills_root() -> Path:
    base = os.environ.get("DATA_DIR") or os.path.join(os.getcwd(), "data")
    return (Path(base) / "skills").resolve()


def _list_files(root: Path) -> list[str]:
    return sorted(
        str(p.relative_to(root)) for p in root.rglob("*") if p.is_file()
    )

def _skill_root(name: object) -> tuple[Path | None, str]:
    """Folder skill tervalidasi: (root, error). Nama harus slug dan folder
    hasil resolve harus tetap di dalam DATA_DIR/skills."""
    skill = str(name or "").strip().lower()
    if not _SLUG_RE.match(skill):
        return None, f"ERROR: nama skill tidak valid: {skill!r}"
    root = (_skills_root() / skill).resolve()
    if not root.is_relative_to(_skills_root()):
        return None, "ERROR: path skill di luar folder skills"
    if not root.is_dir():
        return None, f"ERROR: skill {skill!r} tidak ditemukan"
    return root, ""


# Skrip yang boleh dieksekusi + interpreter-nya. Hanya runtime yang memang
# sudah menjadi syarat OwlChat (Python server tool) atau hampir pasti ada
# (bash, node) — selain itu ditolak dengan pesan jelas.
_RUNNERS = {
    ".py": None,  # sys.executable
    ".sh": "bash",
    ".js": "node",
    ".mjs": "node",
    ".cjs": "node",
}
MAX_RUN_OUTPUT = 20_000  # karakter per bagian (stdout/stderr)
MAX_REPORT_FILES = 20  # file baru yang dilaporkan lewat HASIL_FILE


def _files_touched(root: Path, since: float) -> list[str]:
    """File di folder user yang baru dibuat/diubah sejak `since` (epoch)."""
    hasil: list[str] = []
    for p in sorted(root.rglob("*")):
        try:
            if p.is_file() and p.stat().st_mtime >= since:
                hasil.append(str(p.relative_to(root)))
        except OSError:
            continue
        if len(hasil) >= MAX_REPORT_FILES:
            break
    return hasil


def handle_skill_run(args: dict) -> str:
    root, err = _skill_root(args.get("skill"))
    if root is None:
        return err
    skill = root.name

    rel = str(args.get("script", "") or "").strip()
    if not rel:
        return "ERROR: script wajib diisi (path relatif, mis. scripts/run.py)"
    target = (root / rel).resolve()
    if not target.is_relative_to(root):
        return "ERROR: path skrip di luar folder skill"
    if not target.is_file():
        tersedia = [f for f in _list_files(root) if Path(f).suffix.lower() in _RUNNERS]
        return (
            f"ERROR: skrip {rel!r} tidak ada di skill {skill}. Skrip tersedia:\n- "
            + ("\n- ".join(tersedia) if tersedia else "(tidak ada)")
        )

    ext = target.suffix.lower()
    if ext not in _RUNNERS:
        return (
            f"ERROR: {ext or 'tanpa ekstensi'} tidak bisa dijalankan "
            f"(didukung: {' '.join(sorted(_RUNNERS))})"
        )
    interpreter = _RUNNERS[ext]
    cmd = [sys.executable] if interpreter is None else [shutil.which(interpreter) or interpreter]
    if interpreter is not None and shutil.which(interpreter) is None:
        return f"ERROR: interpreter {interpreter!r} tidak terpasang di server"

    argv = args.get("args")
    if argv is None:
        argv = []
    if not isinstance(argv, list):
        return "ERROR: args harus array string"
    # {skill_dir} memudahkan skill yang SKILL.md-nya menyebut "<staged-skill-dir>".
    argv = [str(a).replace("{skill_dir}", str(root)) for a in argv]

    user_dir = os.environ.get("OWLCHAT_USER_DATA_DIR") or args.get("cwd") or os.getcwd()
    os.makedirs(user_dir, exist_ok=True)
    try:
        timeout = int(args.get("timeout_s") or MAX_SKILL_TIMEOUT_S)
    except (TypeError, ValueError):
        timeout = MAX_SKILL_TIMEOUT_S
    timeout = max(5, min(timeout, 600))

    mulai = time.time()
    try:
        proc = subprocess.run(
            [*cmd, str(target), *argv],
            cwd=user_dir,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return f"ERROR: skrip skill {skill} melebihi batas waktu {timeout} detik"
    except OSError as exc:
        return f"ERROR: skrip tidak bisa dijalankan: {exc}"

    out = (proc.stdout or "").rstrip()
    err_out = (proc.stderr or "").rstrip()
    parts = [
        f"exit={proc.returncode} (skill={skill}, script={rel}, cwd={user_dir}, "
        f"{time.time() - mulai:.1f}s)"
    ]
    if out:
        parts.append("[stdout]\n" + out[:MAX_RUN_OUTPUT])
    if err_out:
        parts.append("[stderr]\n" + err_out[:MAX_RUN_OUTPUT])
    if not out and not err_out:
        parts.append("(tanpa output)")

    # Skrip skill umumnya menyimpan hasil sendiri (mis. --save-dir) tanpa
    # mencetak HASIL_FILE — laporkan file baru supaya terlampir ke pesan.
    baru = _files_touched(Path(user_dir), mulai - 1)
    if baru:
        parts.append(
            "File baru/diubah di folder user (otomatis dilampirkan):\n"
            + "\n".join(f"HASIL_FILE: {f}" for f in baru)
        )
    return "\n".join(parts)


def handle_skills(args: dict) -> str:
    root, err = _skill_root(args.get("skill"))
    if root is None:
        return err
    skill = root.name

    rel = str(args.get("file", "") or "").strip()
    if rel in ("", "SKILL.md"):
        target = root / "SKILL.md"
        if not target.is_file():
            return f"ERROR: {skill} tidak punya SKILL.md"
    elif rel == "list":
        files = _list_files(root)
        return "File di skill " + skill + ":\n- " + "\n- ".join(files)
    else:
        target = (root / rel).resolve()
        if not str(target).startswith(str(root)):
            return "ERROR: path di luar folder skill"
        if not target.is_file():
            files = _list_files(root)
            return (
                f"ERROR: file {rel!r} tidak ada. File yang tersedia:\n- "
                + "\n- ".join(files)
            )

    text = target.read_text(encoding="utf-8", errors="replace")
    if len(text) > MAX_FILE_CHARS:
        text = text[:MAX_FILE_CHARS] + f"\n\n…[dipotong; total {len(text)} karakter]"
    others = [f for f in _list_files(root) if f != str(target.relative_to(root))]
    if others:
        text += "\n\nFile pendamping skill ini (baca dengan baca_skill skill="
        text += f"'{skill}' file='<path>'):\n- " + "\n- ".join(others)
    return text
