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
    op = args["op"]
    path = Path(args["path"])
    kode = args.get("kode", "").strip()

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
        "Buat/simpan diagram dalam format Mermaid (flowchart, sequence, class, "
        "state, ER, gantt, pie, mindmap, dll). Diagram ditampilkan langsung "
        "sebagai gambar di aplikasi (bukan sekadar kode). "
        "Operasi (op): 'simpan' (wajib `kode` berisi definisi mermaid TANPA "
        "fence ```; ekstensi file .mmd atau .md), 'baca' (baca isi file diagram). "
        "Contoh kode: 'flowchart TD\\nA[Mulai] --> B{genap?}\\nB -- ya --> C[Selesai]'. "
        "PENTING agar diagram berhasil dirender: label node TIDAK BOLEH "
        "mengandung karakter [ ] ( ) { } | ; — bila perlu, bungkus label dengan "
        "tanda kutip ganda, mis. A[\"E[j] > A[j+1]?\"] atau B[\"Input (array)\"]"
        ". Gunakan tool ini kapan pun user meminta diagram/flowchart, lalu sebut "
        "nama file hasilnya dengan format [[file:<nama>]]."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "path": {"type": "string", "description": "Path file .mmd/.md milik user"},
            "op": {"type": "string", "enum": ["simpan", "baca"]},
            "kode": {"type": "string", "description": "Definisi diagram mermaid (tanpa fence)"},
        },
        "required": ["path", "op"],
    },
)
