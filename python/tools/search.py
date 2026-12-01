"""Tool `pencarian_web` — dispatcher multi mesin pencari + baca konten sumber.

Provider dipilih admin lewat dashboard (disimpan Node ke env child):
SEARCH_PROVIDER = searxng | brave | exa | tavily | ddg
Key per provider: BRAVE_API_KEY, EXA_API_KEY, TAVILY_API_KEY.
SearXNG: SEARXNG_URL (tanpa key — instance privat).
"""
from __future__ import annotations

import json
import os
import re

from mcp.types import Tool

from tools.web_read import extract_text

try:
    import httpx
except ImportError:  # pragma: no cover
    httpx = None  # type: ignore[assignment]

UA = "OwlChat/0.1"


def _fetch_text(client: "httpx.Client", url: str) -> str:
    """Ambil halaman, ekstrak teks utama, kembalikan ringkasan."""
    try:
        r = client.get(url, timeout=15.0, follow_redirects=True)
        ct = r.headers.get("content-type", "")
        text = extract_text(r.text) if "html" in ct else r.text.strip()
        return text[:4000]
    except Exception as exc:  # noqa: BLE001
        return f"(gagal mengambil: {exc})"


def _hitung(key: str) -> None:
    """Error jelas bila env provider belum diset."""
    if not os.environ.get(key):
        raise RuntimeError(f"{key} belum diset (isi di dashboard admin)")


def _search_searxng(client: "httpx.Client", query: str) -> list[dict]:
    base = os.environ.get("SEARXNG_URL", "").rstrip("/")
    if not base:
        raise RuntimeError("SEARXNG_URL belum diset (isi di dashboard admin)")
    r = client.get(f"{base}/search", params={"q": query, "format": "json"}, timeout=20.0)
    r.raise_for_status()
    return [
        {"judul": res.get("title"), "url": res.get("url"), "snippet": res.get("content")}
        for res in (r.json().get("results") or [])
    ]


def _search_brave(client: "httpx.Client", query: str) -> list[dict]:
    _hitung("BRAVE_API_KEY")
    r = client.get(
        "https://api.search.brave.com/res/v1/web/search",
        params={"q": query},
        headers={"X-Subscription-Token": os.environ["BRAVE_API_KEY"]},
        timeout=20.0,
    )
    r.raise_for_status()
    return [
        {"judul": res.get("title"), "url": res.get("url"), "snippet": res.get("description")}
        for res in (r.json().get("web", {}).get("results") or [])
    ]


def _search_exa(client: "httpx.Client", query: str) -> list[dict]:
    _hitung("EXA_API_KEY")
    r = client.post(
        "https://api.exa.ai/search",
        headers={"x-api-key": os.environ["EXA_API_KEY"]},
        json={"query": query, "numResults": 10, "contents": {"text": {"maxCharacters": 500}}},
        timeout=20.0,
    )
    r.raise_for_status()
    return [
        {"judul": res.get("title"), "url": res.get("url"), "snippet": (res.get("text") or "")[:500]}
        for res in (r.json().get("results") or [])
    ]


def _search_tavily(client: "httpx.Client", query: str) -> list[dict]:
    _hitung("TAVILY_API_KEY")
    r = client.post(
        "https://api.tavily.com/search",
        json={"api_key": os.environ["TAVILY_API_KEY"], "query": query, "max_results": 10},
        timeout=20.0,
    )
    r.raise_for_status()
    return [
        {"judul": res.get("title"), "url": res.get("url"), "snippet": res.get("content")}
        for res in (r.json().get("results") or [])
    ]


def _search_ddg(client: "httpx.Client", query: str) -> list[dict]:
    try:
        from duckduckgo_search import DDGS
    except ImportError as exc:
        raise RuntimeError(
            "duckduckgo-search tidak terpasang (pip install duckduckgo-search)"
        ) from exc
    with DDGS() as ddgs:
        rows = list(ddgs.text(query, max_results=10))
    return [{"judul": r.get("title"), "url": r.get("href"), "snippet": r.get("body")} for r in rows]


DISPATCH = {
    "searxng": _search_searxng,
    "brave": _search_brave,
    "exa": _search_exa,
    "tavily": _search_tavily,
    "ddg": _search_ddg,
}

# Snippet kosong → bersihkan tag html sisa (Exa/Tavily kadang ada markup).
_TAG = re.compile(r"<[^>]+>")


def handle_search(args: dict) -> str:
    if httpx is None:
        raise RuntimeError("httpx tidak terpasang")
    provider = os.environ.get("SEARCH_PROVIDER", "ddg")
    fn = DISPATCH.get(provider)
    if fn is None:
        raise RuntimeError(f"SEARCH_PROVIDER tak dikenal: {provider}")
    query = args["query"]
    limit = int(args.get("limit", 5))
    read_sources = bool(args.get("baca_sumber", True))

    with httpx.Client(headers={"User-Agent": UA}) as client:
        results = fn(client, query)[:limit]
        out = []
        for i, res in enumerate(results, 1):
            snippet = _TAG.sub("", res.get("snippet") or "").strip()
            entry = {"no": i, "judul": res.get("judul"), "url": res.get("url"), "snippet": snippet}
            if read_sources and res.get("url"):
                entry["isi_ringkas"] = _fetch_text(client, res["url"])
            out.append(entry)
    return json.dumps(
        {"provider": provider, "query": query, "jumlah": len(out), "sumber": out},
        ensure_ascii=False,
    )


SEARCH_TOOL = Tool(
    name="pencarian_web",
    description=(
        "Cari di web via mesin pencari terkonfigurasi (SearXNG/Brave/Exa/Tavily/"
        "DuckDuckGo) dan baca ringkasan konten sumber. "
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
