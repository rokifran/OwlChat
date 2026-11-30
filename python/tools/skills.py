"""Tool `baca_skill` — muat instruksi lengkap skill & file pendampingnya.

Skill dipasang admin ke DATA_DIR/skills/<slug>/ (bisa multi-file: SKILL.md,
file pendamping .md, folder scripts/). System prompt hanya berisi nama +
deskripsi; model memuat isi on-demand lewat tool ini (progressive disclosure).
Script TIDAK pernah dieksekusi — hanya bisa dibaca.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

from mcp.types import Tool

MAX_FILE_CHARS = 120_000  # batas baca per file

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


def _skills_root() -> Path:
    base = os.environ.get("DATA_DIR") or os.path.join(os.getcwd(), "data")
    return (Path(base) / "skills").resolve()


def _list_files(root: Path) -> list[str]:
    return sorted(
        str(p.relative_to(root)) for p in root.rglob("*") if p.is_file()
    )


def handle_skills(args: dict) -> str:
    skill = str(args.get("skill", "")).strip().lower()
    if not _SLUG_RE.match(skill):
        return f"ERROR: nama skill tidak valid: {skill!r}"
    root = (_skills_root() / skill).resolve()
    if not str(root).startswith(str(_skills_root())):
        return "ERROR: path skill di luar folder skills"
    if not root.is_dir():
        return f"ERROR: skill {skill!r} tidak ditemukan"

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
