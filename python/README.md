# OwlChat built-in MCP server (Python)

This is the Python side of OwlChat: a stdio MCP server with built-in tools
that Node spawns as a child process when a chat needs them. The four big ones:

| Tool | Purpose | Library |
|---|---|---|
| `modifikasi_dokumen` | PDF & DOCX: edit text/colors, fill templates, fix numbering, explain content | pypdf/pikepdf, python-docx |
| `markdown` | create/edit .md files | stdlib |
| `spreadsheet` | read/edit .xlsx | openpyxl |
| `pencarian_web` | web search (SearXNG/Brave/Exa/Tavily/DuckDuckGo, admin-selected) + read sources | httpx, duckduckgo-search |

Smaller ones live in `python/tools/`: code execution, diagrams (mermaid), SVG,
memory, skills (`baca_skill` reads a skill; `jalankan_skill` runs a script
bundled with a skill, cwd = the user's file folder, timeout 180 s).

One security rule worth knowing: Node decides file paths (they belong to the
user session). Python never receives arbitrary paths from the LLM, only
already-validated file IDs. So even a confused model can't point these tools
at files it shouldn't touch.
