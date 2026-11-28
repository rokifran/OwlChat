"""Tool `buat_diagram` — simpan diagram Mermaid sebagai file .mdd milik user.

Rendering ke SVG dilakukan di browser (mermaid.js) — server tidak perlu
puppeteer/chromium, sesuai batas VPS 2 GB. Preview aplikasi menampilkan
file .mmd sebagai diagram langsung.
"""
from __future__ import annotations

import json
from pathlib import Path

from mcp.types import Tool


def handle_diagrams(args: dict) -> str:
    import os
    import shutil
    import subprocess

    op = args["op"]
    path = Path(args["path"])
    kode = args.get("kode", "").strip()

    if op == "d2":
        """Render D2 → SVG via binary d2 (dipatok versinya saat build image)."""
        if not kode:
            raise ValueError("kode D2 kosong")
        d2bin = shutil.which("d2")
        if not d2bin:
            raise RuntimeError(
                "binary d2 tidak terpasang di server. Gunakan op 'simpan' (mermaid) "
                "yang dirender di browser, atau minta admin memasang d2."
            )
        # Sumber .d2 & hasil .svg selalu di dalam folder user.
        d2_file = path.with_suffix(".d2")
        d2_file.parent.mkdir(parents=True, exist_ok=True)
        d2_file.write_text(kode + "\n", encoding="utf-8")
        svg_file = path.with_suffix(".svg")
        r = subprocess.run(
            [d2bin, str(d2_file), str(svg_file)],
            capture_output=True, text=True, timeout=60,
        )
        if r.returncode != 0:
            raise ValueError(f"D2 gagal: {r.stderr.strip()[:500]}")
        if not svg_file.exists():
            raise ValueError("D2 tidak menghasilkan file SVG")
        return json.dumps({
            "hasil": str(svg_file),
            "hasil_sumber": str(d2_file),
            "catatan": "diagram D2 — SVG terdaftar sebagai file & tampil di preview",
        })

    if op == "simpan":
        if not kode:
            raise ValueError("kode mermaid kosong")
        if path.suffix.lower() not in (".mmd", ".mermaid", ".md"):
            path = path.with_suffix(".mmd")
        path.parent.mkdir(parents=True, exist_ok=True)
        # Bungkus dalam fence bila file .md agar tetap ter-render di mana pun.
        if path.suffix.lower() == ".md" and not kode.startswith("```"):
            path.write_text(f"```mermaid\n{kode}\n```\n", encoding="utf-8")
        else:
            path.write_text(kode + "\n", encoding="utf-8")
        return json.dumps({
            "hasil": str(path),
            "byte": path.stat().st_size,
            "catatan": "file mermaid — otomatis dirender sebagai diagram di aplikasi",
        })
    if op == "baca":
        return path.read_text(encoding="utf-8")[:20_000]
    raise ValueError(f"Operasi diagram tidak dikenal: {op}")


DIAGRAM_TOOL = Tool(
    name="buat_diagram",
    description=(
        "Buat/simpan diagram. Dua engine: "
        "(1) MERMAID — cepat, dirender di browser: op 'simpan' (`kode` mermaid "
        "TANPA fence; file .mmd atau .md), op 'baca'. "
        "(2) D2 — kustomisasi tinggi, dirender server-side jadi SVG: op 'd2' "
        "(`kode` sintaks D2; path menentukan nama file, hasil SVG + sumber .d2 "
        "tersimpan di folder user). Contoh D2: 'x: Hello -> World' atau "
        "'server: {shape: rectangle}\\ndb: {shape: cylinder}\\nserver -> db'. "
        "Pilih D2 bila user butuh kustomisasi/layout bagus; mermaid bila cukup "
        "standar. Setelah membuat, sebut nama file hasil dengan format "
        "[[file:<nama>]]."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "path": {"type": "string", "description": "Path file milik user (.mmd/.md untuk mermaid; nama bebas untuk D2)"},
            "op": {"type": "string", "enum": ["simpan", "baca", "d2"]},
            "kode": {"type": "string", "description": "Definisi diagram (mermaid tanpa fence, atau sintaks D2)"},
        },
        "required": ["path", "op"],
    },
)
