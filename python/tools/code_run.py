"""Tool `jalankan_kode` — eksekusi skrip Python untuk pekerjaan dokumen yang
terlalu kompleks untuk operasi tool tetap (mis. menyusun puluhan soal + gambar
ke DOCX sekaligus, memproses banyak file, manipulasi gambar).

Ini penyetara kemampuan "tulis skrip & jalankan" ala agent coding: model
menulis Python dan menjalankannya dengan library yang sudah ada di venv
(python-docx, pymupdf, PIL, openpyxl, reportlab, pikepdf, pypdf).

Trade-off jujur (pola sama dengan secretbox): ini app self-hosted keluarga,
admin = user. Script dijalankan sebagai proses anak dengan:
  - working directory = folder data user (file relatif langsung menunjuk
    file milik user; file baru yang disimpan di sana otomatis jadi miliknya)
  - mode `-I` (isolasi: tanpa user site-packages / env Python)
  - timeout ketat (default 120 detik)
  - output di-clamp oleh tools_server (MAX_OUTPUT)
Bukan sandbox ketat terhadap akses root penuh — proteksinya terhadap
kecerobohan model (loop tak henti, path liar), bukan adversarial.
"""
from __future__ import annotations

import os
import subprocess
import sys

from mcp.types import Tool

TIMEOUT_S = 120

CODE_TOOL = Tool(
    name="jalankan_kode",
    description=(
        "Jalankan skrip Python untuk pekerjaan kompleks yang tidak bisa "
        "ditangani operasi tool tetap — mis. menyusun banyak soal + gambar ke "
        "satu DOCX sekaligus, menggabungkan/memecah file, memproses gambar. "
        "Library tersedia: python-docx, pymupdf (PDF + render), PIL/Pillow, "
        "openpyxl, reportlab, pikepdf, pypdf. Kirim 'kode' = kode Python "
        "lengkap. Script dijalankan dengan working directory = folder data "
        "user, jadi path RELATIF langsung menunjuk file milik user (mis. "
        "'template.docx'); simpan hasil ke folder yang sama. PENTING: untuk "
        "setiap file yang dibuat/diubah, cetak baris persis "
        "'HASIL_FILE: nama_file.ext' agar file itu otomatis dilampirkan ke "
        "pesan. Cetak info verifikasi dengan print() dan pastikan hasil benar "
        "sebelum menjawab. Timeout 120 detik."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "kode": {
                "type": "string",
                "description": "Kode Python lengkap yang akan dijalankan",
            },
        },
        "required": ["kode"],
    },
)


def handle_code_run(args: dict) -> str:
    kode = args.get("kode")
    if not kode or not str(kode).strip():
        raise ValueError("kode wajib diisi")
    # Folder user dari args "cwd" (disuntik Node) atau env; fallback cwd proses.
    user_dir = os.environ.get("OWLCHAT_USER_DATA_DIR") or args.get("cwd") or os.getcwd()
    os.makedirs(user_dir, exist_ok=True)
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", str(kode)],
            cwd=user_dir,
            capture_output=True,
            text=True,
            timeout=TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        return f"ERROR: skrip melebihi batas waktu {TIMEOUT_S} detik"
    out = (proc.stdout or "").rstrip()
    err = (proc.stderr or "").rstrip()
    hasil = f"exit={proc.returncode} (cwd={user_dir})"
    if out:
        hasil += "\n[stdout]\n" + out
    if err:
        hasil += "\n[stderr]\n" + err
    if not out and not err:
        hasil += "\n(tanpa output — ingat print() dan HASIL_FILE: <path>)"
    return hasil
