# OwlChat — MCP server bawaan (Python)

Server MCP stdio yang menyediakan tool bawaan:

- `modifikasi_dokumen` — PDF & DOCX (pypdf/pikepdf, python-docx)
- `markdown` — buat/ubah file .md
- `spreadsheet` — baca/ubah .xlsx (openpyxl)
- `pencarian_web` — query SearXNG (Fase 5)

Diimplementasikan di Fase 4. Node menjalankan file ini sebagai child process
(`python3 tools_server.py`) dan hanya memberinya path file milik user session.
