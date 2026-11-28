# OwlChat — MCP server bawaan (Python)

Server MCP stdio dengan tool bawaan, dijalankan sebagai child process dari Node:

| Tool | Fungsi | Library |
|---|---|---|
| `modifikasi_dokumen` | PDF & DOCX: ubah teks/warna, isi template, perbaiki numbering, jelaskan isi | pypdf/pikepdf, python-docx |
| `markdown` | buat/ubah file .md | stdlib |
| `spreadsheet` | baca/ubah .xlsx | openpyxl |
| `pencarian_web` | query SearXNG + baca sumber | httpx (Fase 5) |

Aturan keamanan: Node memutuskan path file (milik user session). Python tidak
pernah menerima path arbitrer dari LLM — hanya ID file yang sudah divalidasi.
