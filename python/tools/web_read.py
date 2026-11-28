"""Tool `baca_url` — ambil isi halaman web jadi teks, plus helper ekstraksi
yang dipakai ulang `pencarian_web`.

Guard SSRF: tolak URL non-HTTP(S), localhost, dan IP privat/link-local
(aplikasi self-hosted — LLM tidak boleh dipakai membaca layanan internal).
"""
from __future__ import annotations

import ipaddress
import json
import re
import socket
from urllib.parse import urlparse

from mcp.types import Tool

try:
    import httpx
except ImportError:  # pragma: no cover
    httpx = None  # type: ignore[assignment]

UA = "OwlChat/0.1 (self-hosted family assistant)"
MAX_REDIRECTS = 5
CHUNK = 6_000  # karakter teks per panggilan (offset untuk lanjut)
TAG_RE = re.compile(r"<[^>]+>")
DROP_RE = re.compile(
    r"<(script|style|nav|header|footer|aside|noscript|form)\b[\s\S]*?</\1>",
    re.I,
)


def _blocked_reason(url: str) -> str | None:
    """Kembalikan alasan penolakan, atau None jika URL aman di-fetch."""
    p = urlparse(url)
    if p.scheme not in ("http", "https"):
        return f"scheme '{p.scheme}' tidak diizinkan (hanya http/https)"
    host = p.hostname
    if not host:
        return "URL tanpa hostname"
    if host in ("localhost",) or host.endswith(".localhost") or host.endswith(".local"):
        return "hostname lokal diblokir"
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError as exc:
        return f"hostname tidak bisa diresolusi: {exc}"
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or ip.is_unspecified
        ):
            return f"alamat {ip} adalah jaringan internal (diblokir)"
    return None


def extract_text(html: str) -> str:
    """HTML → teks bersih: buang elemen non-konten, utamakan <article>/<main>."""
    # Konten utama jika ada — kalau tidak, pakai seluruh body hasil pembersihan.
    m = re.search(r"<(article|main)\b[\s\S]*?</\1>", html, re.I)
    if m:
        html = m.group(0)
    html = DROP_RE.sub(" ", html)
    text = TAG_RE.sub(" ", html)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    return text.strip()


def _title(html: str) -> str:
    m = re.search(r"<title[^>]*>([\s\S]*?)</title>", html, re.I)
    return TAG_RE.sub("", m.group(1)).strip() if m else ""


def handle_read(args: dict) -> str:
    if httpx is None:
        raise RuntimeError("httpx tidak terpasang")
    url = str(args.get("url", "")).strip()
    offset = max(0, int(args.get("offset", 0)))
    if not url:
        raise ValueError("url wajib diisi")

    # Ikuti redirect manual supaya setiap tujuan lolos guard SSRF dulu.
    headers = {"User-Agent": UA, "Accept": "text/html,application/json;q=0.9,*/*;q=0.8"}
    with httpx.Client(headers=headers, timeout=20.0) as client:
        for _ in range(MAX_REDIRECTS + 1):
            reason = _blocked_reason(url)
            if reason:
                return json.dumps({"url": url, "error": f"diblokir: {reason}"}, ensure_ascii=False)
            r = client.get(url, follow_redirects=False)
            if 300 <= r.status_code < 400 and r.headers.get("location"):
                url = str(r.next_request.url) if r.next_request else r.headers["location"]
                continue
            break

    ct = r.headers.get("content-type", "")
    if "html" in ct:
        judul = _title(r.text)
        teks = extract_text(r.text)
    else:
        judul = ""
        teks = r.text.strip()

    teks = re.sub(r"\n{3,}", "\n\n", teks)
    slice_ = teks[offset : offset + CHUNK]
    return json.dumps(
        {
            "url": str(r.request.url),
            "status": r.status_code,
            "judul": judul,
            "teks": slice_,
            "offset": offset,
            "panjang_teks": len(teks),
            "ada_lagi": offset + CHUNK < len(teks),
            "petunjuk": "Kalau ada_lagi true, panggil lagi dengan offset lebih besar untuk melanjutkan."
            if offset + CHUNK < len(teks)
            else None,
        },
        ensure_ascii=False,
    )


READ_TOOL = Tool(
    name="baca_url",
    description=(
        "Buka satu halaman web dari URL dan kembalikan isinya sebagai teks bersih "
        "(judul + isi). Gunakan ketika user memberikan link langsung untuk dibaca, "
        "diringkas, atau dibahas. Untuk mencari informasi tanpa URL, pakai "
        "pencarian_web. Jika 'ada_lagi' true, panggil ulang dengan offset untuk "
        "membaca lanjutannya."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "url": {"type": "string", "description": "URL http/https lengkap"},
            "offset": {
                "type": "integer",
                "description": "Posisi awal baca (karakter) untuk melanjutkan halaman panjang; default 0",
            },
        },
        "required": ["url"],
    },
)
