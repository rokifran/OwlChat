"""Tool `markdown` — buat/ubah file .md milik user."""
from __future__ import annotations

import json
from pathlib import Path

from mcp.types import Tool


def handle_markdown(args: dict) -> str:
    path = Path(args["path"])
    op = args["op"]

    if op == "tulis":
        path.write_text(args["content"], encoding="utf-8")
        return json.dumps({"hasil": str(path), "byte": path.stat().st_size})
    if op == "tambah":
        with path.open("a", encoding="utf-8") as f:
            f.write(args["content"])
        return json.dumps({"hasil": str(path)})
    if op == "baca":
        return path.read_text(encoding="utf-8")[:30_000]
    raise ValueError(f"Operasi markdown tidak dikenal: {op}")


MD_TOOL = Tool(
    name="markdown",
    description=(
        "Buat, ubah, atau baca file Markdown (.md) milik user. "
        "Operasi (op): 'tulis' (timpa dengan content), 'tambah' (append), 'baca'."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "path": {"type": "string"},
            "op": {"type": "string", "enum": ["tulis", "tambah", "baca"]},
            "content": {"type": "string"},
        },
        "required": ["path", "op"],
    },
)
