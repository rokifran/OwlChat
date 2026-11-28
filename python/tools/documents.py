"""Tool `modifikasi_dokumen` — PDF & DOCX: ubah teks/warna, isi template,
perbaiki numbering, jelaskan isi.

Operasi didorong instruksi LLM; setiap operasi eksplisit (bukan "obrak-abrik").
Path file selalu divalidasi Node sebelum sampai sini.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from mcp.types import Tool


def _pdf_op(path: Path, op: str, args: dict, out: Path) -> str:
    import pikepdf

    with pikepdf.open(str(path), allow_overwriting_input=False) as pdf:
        if op == "ubah_warna_teks":
            # Ganti warna fill teks — dipakai mis. hitam→biru untuk print.
            # Menangani operator RGB (rg) dan grayscale (g, 0 = hitam).
            frm = [float(x) for x in args["warna_dari"]]  # RGB 0..1
            to = [float(x) for x in args["warna_ke"]]

            def rgb_match(vals: list[object]) -> bool:
                return all(
                    isinstance(o, (int, float)) and abs(float(o) - f) < 0.01
                    for o, f in zip(vals, frm)
                )

            for page in pdf.pages:
                content = pikepdf.parse_content_stream(page)
                new_stream = []
                for operands, operator in content:
                    op_name = str(operator)
                    if op_name == "rg" and len(operands) == 3 and rgb_match(list(operands)):
                        new_stream.append((to, pikepdf.Operator("rg")))
                    elif op_name == "g" and len(operands) == 1 and rgb_match(
                        [list(operands)[0], list(operands)[0], list(operands)[0]]
                    ):
                        new_stream.append((to, pikepdf.Operator("rg")))
                    else:
                        new_stream.append((operands, operator))
                page.Contents = pdf.make_stream(pikepdf.unparse_content_stream(new_stream))
        elif op == "jelaskan_isi":
            text_parts = []
            for i, page in enumerate(pdf.pages, 1):
                text_parts.append(f"--- halaman {i} ---")
                # pypdf untuk ekstraksi
            pdf.save(str(out))
            # ekstraksi terpisah agar tidak mengacaukan pikepdf
            import pypdf

            reader = pypdf.PdfReader(str(path))
            return "\n".join(p.extract_text() or "" for p in reader.pages)[:30_000]
        else:
            raise ValueError(f"Operasi PDF tidak dikenal: {op}")
        pdf.save(str(out))
    return json.dumps({"hasil": str(out)})


def _docx_op(path: Path, op: str, args: dict, out: Path) -> str:
    import docx

    doc = docx.Document(str(path))

    if op == "isi_template":
        # Ganti placeholder {{kunci}} dengan nilai. Contoh: {"nama": "Budi", "judul": "..."}
        values: dict[str, str] = args.get("nilai", {})
        for para in doc.paragraphs:
            for key, val in values.items():
                if f"{{{{{key}}}}}" in para.text:
                    para.text = para.text.replace(f"{{{{{key}}}}}", val)
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    for key, val in values.items():
                        if f"{{{{{key}}}}}" in cell.text:
                            cell.text = cell.text.replace(f"{{{{{key}}}}}", val)
        doc.save(str(out))
        return json.dumps({"hasil": str(out), "diganti": list(values)})

    if op == "ganti_teks":
        frm = args["dari"]
        to = args["ke"]
        count = 0
        for para in doc.paragraphs:
            if frm in para.text:
                para.text = para.text.replace(frm, to)
                count += 1
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    for para in cell.paragraphs:
                        if frm in para.text:
                            para.text = para.text.replace(frm, to)
                            count += 1
        doc.save(str(out))
        return json.dumps({"hasil": str(out), "paragraf_diubah": count})

    if op == "ubah_nomor_halaman":
        # Pastikan section punya field PAGE di footer; opsi restart numbering.
        from docx.oxml.ns import qn
        from docx.oxml import OxmlElement

        restart = args.get("mulai_dari")
        for section in doc.sections:
            footer = section.footer
            para = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
            if not para.runs or "PAGE" not in para._p.xml:
                run = para.add_run()
                for el, tag in ((OxmlElement("w:fldChar"), "begin"), (OxmlElement("w:instrText"), None), (OxmlElement("w:fldChar"), "end")):
                    if tag:
                        el.set(qn("xml:space"), "preserve")
                        el.text = " PAGE "
                    else:
                        el.set(qn("w:fldCharType"), tag or "")
                    run._r.append(el)
            if restart is not None:
                sectPr = section._sectPr
                pgNumType = sectPr.find(qn("w:pgNumType"))
                if pgNumType is None:
                    pgNumType = OxmlElement("w:pgNumType")
                    sectPr.append(pgNumType)
                pgNumType.set(qn("w:start"), str(int(restart)))
        doc.save(str(out))
        return json.dumps({"hasil": str(out), "nomor_halaman": "field PAGE aktif"})

    if op == "jelaskan_isi":
        parts = [p.text for p in doc.paragraphs if p.text.strip()]
        return "\n".join(parts)[:30_000]

    raise ValueError(f"Operasi DOCX tidak dikenal: {op}")


def handle_documents(args: dict) -> str:
    path = Path(args["path"])  # Node yang memutuskan; bukan dari LLM langsung
    op = args["op"]
    out_str = args.get("output_path")
    if not path.exists():
        raise FileNotFoundError(f"File tidak ada: {path}")
    out = Path(out_str) if out_str else path.with_name(f"{path.stem}-hasil{path.suffix}")

    if path.suffix.lower() == ".pdf":
        return _pdf_op(path, op, args, out)
    if path.suffix.lower() == ".docx":
        return _docx_op(path, op, args, out)
    raise ValueError(f"Format tidak didukung: {path.suffix}")


DOCS_TOOL = Tool(
    name="modifikasi_dokumen",
    description=(
        "Baca dan ubah file PDF atau DOCX milik user. Operasi (op): "
        "'isi_template' (ganti {{placeholder}} di DOCX, kirim 'nilai' dict), "
        "'ganti_teks' (dari/ke, DOCX), 'ubah_warna_teks' (PDF; warna_dari/warna_ke RGB 0..1, "
        "mis. hitam ke biru: dari [0,0,0] ke [0,0,1]), "
        "'ubah_nomor_halaman' (DOCX; mulai_dari opsional), "
        "'jelaskan_isi' (kembalikan teks dokumen untuk dibaca). "
        "path wajib dari konteks file yang tersedia, jangan mengarang path."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "path": {"type": "string", "description": "Path absolut file milik user"},
            "op": {
                "type": "string",
                "enum": [
                    "isi_template",
                    "ganti_teks",
                    "ubah_warna_teks",
                    "ubah_nomor_halaman",
                    "jelaskan_isi",
                ],
            },
            "nilai": {"type": "object", "description": "untuk isi_template: {placeholder: nilai}"},
            "dari": {"type": "string"},
            "ke": {"type": "string"},
            "warna_dari": {"type": "array", "items": {"type": "number"}},
            "warna_ke": {"type": "array", "items": {"type": "number"}},
            "mulai_dari": {"type": "integer"},
            "output_path": {"type": "string"},
        },
        "required": ["path", "op"],
    },
)
