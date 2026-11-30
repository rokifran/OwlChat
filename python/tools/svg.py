"""Tool `buat_svg` — simpan/baca file SVG milik user.

LLM menulis kode SVG utuh → file .svg di folder user (injeksi path oleh Node).
Tidak ada rasterisasi/library: SVG = teks biasa, preview aplikasi sudah
merender .svg via data URI + <img> (script tidak dieksekusi di konteks itu).
"""
from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path

from mcp.types import Tool

_SVG_NS = "http://www.w3.org/2000/svg"


def _validate(kode: str) -> None:
    """Cek minimum agar SVG benar-benar terrender sebagai gambar."""
    if "xmlns" not in kode:
        raise ValueError(
            "SVG wajib punya xmlns=\"http://www.w3.org/2000/svg\" pada tag <svg>, "
            "tanpa itu file tidak dirender sebagai gambar"
        )
    if "viewBox" not in kode:
        raise ValueError(
            "SVG wajib punya viewBox (mis. viewBox=\"0 0 24 24\") agar skalabel"
        )
    try:
        root = ET.fromstring(kode)
    except ET.ParseError as exc:
        raise ValueError(f"SVG rusak (XML tidak valid): {exc}") from exc
    for el in root.iter():
        tag = el.tag.rsplit("}", 1)[-1].lower()
        if tag in ("script", "foreignobject"):
            raise ValueError(f"Elemen <{tag}> tidak diizinkan dalam SVG")


def handle_svg(args: dict) -> str:
    op = args["op"]
    path = Path(args["path"])
    kode = args.get("kode", "").strip()

    if op == "simpan":
        if not kode:
            raise ValueError("kode SVG kosong")
        if path.suffix.lower() != ".svg":
            path = path.with_suffix(".svg")
        _validate(kode)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(kode + "\n", encoding="utf-8")
        return json.dumps({
            "hasil": str(path),
            "byte": path.stat().st_size,
            "catatan": (
                "file svg — tampil sebagai gambar di chat dan panel pratinjau. "
                "Untuk mengubah file ini, panggil op 'baca' lalu 'simpan' ulang "
                "dengan path yang sama."
            ),
        })
    if op == "baca":
        return path.read_text(encoding="utf-8")[:20_000]
    raise ValueError(f"Operasi svg tidak dikenal: {op}")


SVG_TOOL = Tool(
    name="buat_svg",
    description=(
        "Buat/edit gambar vector SVG: logo, ikon, ilustrasi, diagram garis, "
        "bentuk sederhana. File .svg langsung tampil sebagai gambar di "
        "chat dan panel pratinjau. Operasi (op): 'simpan' (wajib `kode` berisi "
        "KODE SVG UTUH satu file), 'baca' (baca isi file svg, limit 20KB) — "
        "untuk mengubah file yang sudah ada: baca dulu, edit teksnya, simpan "
        "ulang dengan path yang sama. WAJIB pada setiap SVG: atribut "
        "xmlns=\"http://www.w3.org/2000/svg\" dan viewBox=\"0 0 <w> <h>\". "
        "Semua resource inline (tidak ada <image href> eksternal atau CSS "
        "eksternal); teks pakai font generic font-family=\"Arial, sans-serif\", "
        "text-anchor untuk centering, <tspan> untuk multi-baris; JANGAN pakai "
        "<script> atau <foreignObject>. Kapan pun user minta logo/ikon/gambar "
        "vector/ilustrasi SVG, pakai tool ini, lalu sebut nama file hasilnya "
        "dengan format [[file:<nama>]]."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "path": {"type": "string", "description": "Path file .svg milik user"},
            "op": {"type": "string", "enum": ["simpan", "baca"]},
            "kode": {"type": "string", "description": "Kode SVG utuh (untuk op 'simpan')"},
        },
        "required": ["path", "op"],
    },
)
