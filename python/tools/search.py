"""Tool `pencarian_web` — query SearXNG (JSON) + baca konten sumber.

Env: SEARXNG_URL (tanpa key — instance privat).
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

from mcp.types import Tool

try:
    import httpx
except ImportError:  # pragma: no cover
    httpx = None  # type: ignore[assignment]

TAG_RE = re.compile(r"<[^>]+>")


def _fetch_text(client: "httpx.Client", url: str) -> str:
    """Ambil halaman, buang tag HTML, kembalikan teks ringkas."""
    try:
        r = client.get(url, timeout=15.0, follow_redirects=True)
        ct = r.headers.get("content-type", "")
        if "html" in ct:
            html = r.text
            html = re.sub(r"<(script|style)[\s\S]*?</\1>", " ", html, flags=re.I)
            text = TAG_RE.sub(" ", html)
            text = re.sub(r"\s+", " ", text).strip()
            return text[:4000]
        return r.text[:4000]
    except Exception as exc:  # noqa: BLE001
        return f"(gagal mengambil: {exc})"


def handle_search(args: dict) -> str:
    if httpx is None:
        raise RuntimeError("httpx tidak terpasang")
    base = os.environ.get("SEARXNG_URL", "").rstrip("/")
    if not base:
        raise RuntimeError("SEARXNG_URL belum diset")
    query = args["query"]
    limit = int(args.get("limit", 5))
    read_sources = bool(args.get("baca_sumber", True))

    with httpx.Client(headers={"User-Agent": "OwlChat/0.1"}) as client:
        r = client.get(
            f"{base}/search",
            params={"q": query, "format": "json"},
            timeout=20.0,
        )
        r.raise_for_status()
        data = r.json()
    results = (data.get("results") or [])[:limit]
    out = []
    for i, res in enumerate(results, 1):
        entry = {"no": i, "judul": res.get("title"), "url": res.get("url"), "snippet": res.get("content")}
        if read_sources and res.get("url"):
            entry["isi_ringkas"] = _fetch_text(httpx.Client(headers={"User-Agent": "OwlChat/0.1"}), res["url"])
        out.append(entry)
    return json.dumps(
        {"query": query, "jumlah": len(out), "sumber": out},
        ensure_ascii=False,
    )


SEARCH_TOOL = Tool(
    name="pencarian_web",
    description=(
        "Cari di web via mesin pencari SearXNG dan baca ringkasan konten sumber. "
        "Gunakan untuk pertanyaan yang butuh informasi terkini atau faktual dari internet. "
        "Kutip hasil dengan nomor sumber [1], [2], dst. sesuai urutan yang dikembalikan."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "Kata kunci pencarian"},
            "limit": {"type": "integer", "description": "Jumlah hasil (default 5, maks 10)"},
            "baca_sumber": {"type": "boolean", "description": "Baca isi sumber (default true)"},
        },
        "required": ["query"],
    },
)
