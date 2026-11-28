"""Tool `spreadsheet` — baca/ubah .xlsx via openpyxl."""
from __future__ import annotations

import json
from pathlib import Path

from mcp.types import Tool


def _cell_str(v) -> str:
    return "" if v is None else str(v)


def handle_spreadsheet(args: dict) -> str:
    from openpyxl import Workbook, load_workbook

    path = Path(args["path"])
    op = args["op"]

    if op == "baca":
        wb = load_workbook(str(path), data_only=True)
        sheet_name = args.get("sheet") or wb.sheetnames[0]
        ws = wb[sheet_name]
        rows = []
        max_r = min(ws.max_row, 200)
        max_c = min(ws.max_column, 50)
        for row in ws.iter_rows(min_row=1, max_row=max_r, max_col=max_c, values_only=True):
            rows.append("|".join(_cell_str(v) for v in row))
        return json.dumps({"sheet": sheet_name, "baris": len(rows), "data": "\n".join(rows)})

    if op == "tulis_sel":
        wb = load_workbook(str(path))
        sheet_name = args.get("sheet") or wb.sheetnames[0]
        ws = wb[sheet_name]
        for cell in args["cells"]:
            ws[cell["cell"]] = cell["value"]
        wb.save(str(path))
        return json.dumps({"hasil": str(path), "sel_diubah": len(args["cells"])})

    if op == "tambah_baris":
        wb = load_workbook(str(path))
        sheet_name = args.get("sheet") or wb.sheetnames[0]
        ws = wb[sheet_name]
        for row in args["rows"]:
            ws.append(row)
        wb.save(str(path))
        return json.dumps({"hasil": str(path), "baris_ditambah": len(args["rows"])})

    if op == "buat":
        wb = Workbook()
        ws = wb.active
        ws.title = args.get("sheet") or "Sheet1"
        for row in args.get("rows", []):
            ws.append(row)
        wb.save(str(path))
        return json.dumps({"hasil": str(path)})

    raise ValueError(f"Operasi spreadsheet tidak dikenal: {op}")


XLSX_TOOL = Tool(
    name="spreadsheet",
    description=(
        "Baca dan ubah file Excel (.xlsx) milik user. "
        "Operasi (op): 'baca' (kembalikan isi sebagai tabel teks), "
        "'tulis_sel' (cells: [{cell: 'A1', value: ...}]), "
        "'tambah_baris' (rows: [[...], ...]), "
        "'buat' (file baru + rows opsional)."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "path": {"type": "string"},
            "op": {"type": "string", "enum": ["baca", "tulis_sel", "tambah_baris", "buat"]},
            "sheet": {"type": "string"},
            "cells": {"type": "array"},
            "rows": {"type": "array"},
        },
        "required": ["path", "op"],
    },
)
