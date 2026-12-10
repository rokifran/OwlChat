"""Server MCP stdio OwlChat — tool bawaan dokumen, markdown, spreadsheet.

Dijalankan Node sebagai child process: `python3 tools_server.py`.
Path file TIDAK diterima dari LLM; Node memvalidasi kepemilikan file dan
meneruskan path absolut milik user session lewat argumen tool.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp.types import TextContent, Tool

from tools.code_run import CODE_TOOL, handle_code_run
from tools.documents import DOCS_TOOL, handle_documents
from tools.diagrams import DIAGRAM_TOOL, handle_diagrams
from tools.markdown import MD_TOOL, handle_markdown
from tools.memory import MEMORY_TOOL, RECALL_TOOL, handle_memory, handle_recall
from tools.search import SEARCH_TOOL, handle_search
from tools.skills import (
    SKILL_READ_TOOL,
    SKILL_RUN_TOOL,
    handle_skill_run,
    handle_skills,
)
from tools.spreadsheet import XLSX_TOOL, handle_spreadsheet
from tools.svg import SVG_TOOL, handle_svg
from tools.web_read import READ_TOOL, handle_read

MAX_OUTPUT = 60_000  # karakter yang dikembalikan ke LLM

# Tool berat (CPU/RAM tinggi) dibatasi semaphore; sisanya paralel penuh via executor.
HEAVY = {"modifikasi_dokumen", "jalankan_kode", "jalankan_skill"}
TOOL_MAX_PARALLEL = max(1, int(os.environ.get("TOOL_MAX_PARALLEL", "2")))
_heavy = asyncio.Semaphore(TOOL_MAX_PARALLEL)  # dibaca sekali saat import — berlaku saat server spawn

app = Server("owlchat-tools")

TOOLS: list[Tool] = [DOCS_TOOL, MD_TOOL, XLSX_TOOL, SEARCH_TOOL, DIAGRAM_TOOL, SVG_TOOL, READ_TOOL, SKILL_READ_TOOL, SKILL_RUN_TOOL, CODE_TOOL, MEMORY_TOOL, RECALL_TOOL]

HANDLERS = {
    "modifikasi_dokumen": handle_documents,
    "markdown": handle_markdown,
    "spreadsheet": handle_spreadsheet,
    "pencarian_web": handle_search,
    "buat_diagram": handle_diagrams,
    "buat_svg": handle_svg,
    "baca_url": handle_read,
    "baca_skill": handle_skills,
    "jalankan_skill": handle_skill_run,
    "jalankan_kode": handle_code_run,
    "simpan_memori": handle_memory,
    "ingat": handle_recall,
}


def clamp(text: str) -> str:
    if len(text) <= MAX_OUTPUT:
        return text
    return text[:MAX_OUTPUT] + f"\n\n…[dipotong; total {len(text)} karakter]"


@app.list_tools()
async def list_tools() -> list[Tool]:
    return TOOLS


def _normalize_paths(args: dict) -> dict:
    """Path relatif dari LLM dipindahkan ke folder data user (isolasi & konsistensi)."""
    import os

    # Folder user disuntik Node per tool call (args "cwd") atau lewat env.
    user_dir = os.environ.get("OWLCHAT_USER_DATA_DIR") or args.get("cwd")
    if not user_dir:
        return args
    for key in ("path", "output_path", "gambar"):
        v = args.get(key)
        if isinstance(v, str) and v and not os.path.isabs(v):
            args[key] = os.path.join(user_dir, v)
    return args


@app.call_tool()
async def call_tool(name: str, arguments: dict) -> list[TextContent]:
    handler = HANDLERS.get(name)
    if handler is None:
        return [TextContent(type="text", text=f"Tool tidak dikenal: {name}")]
    try:
        args = _normalize_paths(dict(arguments))
        loop = asyncio.get_running_loop()
        if name in HEAVY:
            async with _heavy:  # FIFO bawaan asyncio — waiter berurutan
                result = await loop.run_in_executor(None, handler, args)
        else:
            result = await loop.run_in_executor(None, handler, args)
    except Exception as exc:  # noqa: BLE001 — balas error, jangan crash server
        return [TextContent(type="text", text=f"ERROR: {exc}")]
    if isinstance(result, str):
        return [TextContent(type="text", text=clamp(result))]
    return [TextContent(type="text", text=clamp(json.dumps(result, ensure_ascii=False)))]


async def main() -> None:
    # Pastikan working dir = folder python/ agar import tools/ jalan.
    Path(__file__).parent  # noqa: B018
    async with stdio_server() as (read_stream, write_stream):
        await app.run(read_stream, write_stream, app.create_initialization_options())


if __name__ == "__main__":
    asyncio.run(main())
