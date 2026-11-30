"""Tool `modifikasi_dokumen` — PDF & DOCX: ubah teks/warna, isi template,
perbaiki numbering, format kaya (bold/italic/underline/strike/size/font/warna),
alignment & spacing paragraf, list, tambah paragraf, jelaskan isi.

Prinsip: pengeditan DOCX dilakukan pada level RUN (python-docx) sehingga
format teks yang sudah ada dipertahankan. Path file selalu divalidasi Node
sebelum sampai sini.
"""
from __future__ import annotations

import contextlib
import io
import json
import shutil
from pathlib import Path

from mcp.types import Tool


# ============ util DOCX level-run ============

def _apply_run_fmt(run, o: dict) -> None:
    """Terapkan override format ke satu run."""
    from docx.shared import Pt, RGBColor
    from docx.oxml.ns import qn

    f = run.font
    if "bold" in o:
        f.bold = bool(o["bold"])
    if "italic" in o:
        f.italic = bool(o["italic"])
    if "underline" in o:
        f.underline = bool(o["underline"])
    if "strike" in o:
        f.strike = bool(o["strike"])
    if "size_pt" in o:
        f.size = Pt(float(o["size_pt"]))
    if "font" in o:
        f.name = o["font"]
        rPr = run._element.get_or_add_rPr()
        rFonts = rPr.get_or_add_rFonts()
        rFonts.set(qn("w:eastAsia"), o["font"])
    if "warna" in o:
        f.color.rgb = RGBColor.from_string(str(o["warna"]).replace("#", ""))


def _replace_preserving(p, frm: str, to: str) -> int:
    """Ganti teks di antar-run TANPA menghilangkan format run yang ada."""
    if not frm or frm == to:
        return 0
    count = 0
    search_from = 0
    while True:
        runs = list(p.runs)
        full = "".join(r.text or "" for r in runs)
        idx = full.find(frm, search_from)
        if idx < 0:
            break
        end = idx + len(frm)
        pos = 0
        for r in runs:
            t = r.text or ""
            s, e = pos, pos + len(t)
            if e <= idx or s >= end:
                pos = e
                continue
            head = t[: max(0, idx - s)]
            tail = t[max(0, min(len(t), end - s)) :]
            if s <= idx < e:
                r.text = head + to + tail  # pengganti menumpang run pertama
            else:
                r.text = head + tail  # run tengah/akhir hanya dikosongkan
            pos = e
        count += 1
        search_from = idx + len(to)
    return count


def _format_occurrence(p, frm: str, o: dict) -> int:
    """Format teks yang cocok tanpa mengubah tulisannya (merge ke run pertama)."""
    count = 0
    search_from = 0
    while True:
        runs = list(p.runs)
        full = "".join(r.text or "" for r in runs)
        idx = full.find(frm, search_from)
        if idx < 0:
            break
        end = idx + len(frm)
        pos = 0
        for r in runs:
            t = r.text or ""
            s, e = pos, pos + len(t)
            if e <= idx or s >= end:
                pos = e
                continue
            head = t[: max(0, idx - s)]
            tail = t[max(0, min(len(t), end - s)) :]
            if s <= idx < e:
                r.text = head + frm + tail
                _apply_run_fmt(r, o)
            else:
                r.text = head + tail
            pos = e
        count += 1
        search_from = idx + len(frm)
    return count


def _all_paragraphs(doc):
    """Paragraf body + isi tabel (urut dokumen)."""
    for p in doc.paragraphs:
        yield p
    for t in doc.tables:
        for row in t.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    yield p


ALIGN_MAP = {
    "left": "LEFT", "kiri": "LEFT",
    "center": "CENTER", "tengah": "CENTER",
    "right": "RIGHT", "kanan": "RIGHT",
    "justify": "JUSTIFY", "rata_kanan_kiri": "JUSTIFY",
}

LIST_STYLES = {
    "bullet": "List Bullet",
    "bullet2": "List Bullet 2",
    "bullet3": "List Bullet 3",
    "number": "List Number",
    "number2": "List Number 2",
    "number3": "List Number 3",
}


def _set_para_format(p, o: dict, doc) -> dict:
    """Terapkan alignment/spacing/style ke paragraf."""
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Pt

    applied = []
    if "align" in o and o["align"]:
        name = ALIGN_MAP.get(str(o["align"]).lower())
        if name:
            p.alignment = getattr(WD_ALIGN_PARAGRAPH, name)
            applied.append(f"align={name}")
    pf = p.paragraph_format
    if "space_before_pt" in o and o["space_before_pt"] is not None:
        pf.space_before = Pt(float(o["space_before_pt"]))
        applied.append(f"before={o['space_before_pt']}pt")
    if "space_after_pt" in o and o["space_after_pt"] is not None:
        pf.space_after = Pt(float(o["space_after_pt"]))
        applied.append(f"after={o['space_after_pt']}pt")
    if "line_spacing" in o and o["line_spacing"] is not None:
        pf.line_spacing = float(o["line_spacing"])
        applied.append(f"line={o['line_spacing']}")
    if "style" in o and o["style"]:
        try:
            p.style = doc.styles[str(o["style"])]
            applied.append(f"style={o['style']}")
        except KeyError:
            applied.append(f"style '{o['style']}' tidak ditemukan")
    return applied


# ============ operasi DOCX ============

def _docx_op(path: Path, op: str, args: dict, out: Path) -> str:
    import docx

    doc = docx.Document(str(path))

    if op == "isi_template":
        values: dict[str, str] = args.get("nilai", {})
        total = 0
        for p in _all_paragraphs(doc):
            for key, val in values.items():
                total += _replace_preserving(p, f"{{{{{key}}}}}", val)
        doc.save(str(out))
        return json.dumps({"hasil": str(out), "penggantian": total})

    if op == "ganti_teks":
        frm, to = args["dari"], args["ke"]
        total = 0
        for p in _all_paragraphs(doc):
            total += _replace_preserving(p, frm, to)
        doc.save(str(out))
        return json.dumps({
            "hasil": str(out),
            "penggantian": total,
            "catatan": "format teks di sekitarnya dipertahankan (edit level run)",
        })

    if op == "format_teks":
        frm = args["dari"]
        overrides = {
            k: args[k]
            for k in ("bold", "italic", "underline", "strike", "size_pt", "font", "warna")
            if k in args
        }
        if not overrides:
            raise ValueError("minimal satu properti format (bold/italic/underline/strike/size_pt/font/warna)")
        total = 0
        for p in _all_paragraphs(doc):
            total += _format_occurrence(p, frm, overrides)
        doc.save(str(out))
        return json.dumps({
            "hasil": str(out),
            "diformat": total,
            "teks": frm,
            "format": overrides,
        })

    if op == "set_paragraf":
        cari = args.get("cari")
        align = args.get("align")
        targets = [
            p for p in _all_paragraphs(doc)
            if cari is None or (cari in (p.text or ""))
        ]
        if not targets:
            raise ValueError(f"paragraf dengan teks '{cari}' tidak ditemukan")
        applied = []
        for p in targets:
            applied.extend(_set_para_format(p, args, doc))
        doc.save(str(out))
        return json.dumps({
            "hasil": str(out),
            "paragraf_diubah": len(targets),
            "diterapkan": applied[:8],
        })

    if op == "tambah_paragraf":
        teks = args.get("teks", "")
        posisi = args.get("posisi", "akhir")
        cari = args.get("cari")
        fmt = {
            k: args[k]
            for k in ("bold", "italic", "underline", "strike", "size_pt", "font", "warna")
            if k in args
        }
        list_kind = args.get("list")

        def _fill(p):
            run = p.add_run(teks)
            _apply_run_fmt(run, fmt)
            align = args.get("align")
            if align:
                _set_para_format(p, {"align": align}, doc)
            if list_kind:
                style_name = LIST_STYLES.get(str(list_kind))
                try:
                    p.style = doc.styles[style_name]
                except KeyError:
                    if str(list_kind).startswith("bullet"):
                        run.text = "• " + run.text
                if str(list_kind).startswith("number") and str(list_kind) not in (None, ""):
                    try:
                        p.style = doc.styles[LIST_STYLES[str(list_kind)]]
                    except KeyError:
                        run.text = "1. " + run.text

        if posisi == "akhir":
            p = doc.add_paragraph()
            _fill(p)
            lokasi = "akhir dokumen"
        elif posisi == "setelah_cari":
            paras = list(_all_paragraphs(doc))
            idx = next((i for i, p in enumerate(paras) if cari and cari in (p.text or "")), None)
            if idx is None:
                raise ValueError(f"paragraf '{cari}' tidak ditemukan")
            following = paras[idx + 1] if idx + 1 < len(paras) else None
            p = following.insert_paragraph_before() if following is not None else doc.add_paragraph()
            _fill(p)
            lokasi = f"setelah '{(cari or '')[:40]}'"
        elif posisi == "sebelum_cari":
            target = next((p for p in _all_paragraphs(doc) if cari and cari in (p.text or "")), None)
            if target is None:
                raise ValueError(f"paragraf '{cari}' tidak ditemukan")
            p = target.insert_paragraph_before()
            _fill(p)
            lokasi = f"sebelum '{(cari or '')[:40]}'"
        else:
            raise ValueError(f"posisi tidak dikenal: {posisi}")
        doc.save(str(out))
        return json.dumps({"hasil": str(out), "lokasi": lokasi, "teks": teks[:80]})

    if op == "sisip_gambar":
        from docx.shared import Cm

        gambar = Path(args["gambar"])
        if not gambar.exists():
            raise FileNotFoundError(f"File gambar tidak ada: {gambar}")
        lebar = args.get("lebar_cm")
        posisi = args.get("posisi", "akhir")
        cari = args.get("cari")
        align = args.get("align")

        def _place(p) -> None:
            run = p.add_run()
            run.add_picture(str(gambar), width=Cm(float(lebar)) if lebar else None)
            if align:
                _set_para_format(p, {"align": align}, doc)

        if posisi == "akhir":
            p = doc.add_paragraph()
            _place(p)
            lokasi = "akhir dokumen"
        elif posisi == "setelah_cari":
            paras = list(_all_paragraphs(doc))
            idx = next((i for i, p in enumerate(paras) if cari and cari in (p.text or "")), None)
            if idx is None:
                raise ValueError(f"paragraf '{cari}' tidak ditemukan")
            following = paras[idx + 1] if idx + 1 < len(paras) else None
            p = following.insert_paragraph_before() if following is not None else doc.add_paragraph()
            _place(p)
            lokasi = f"setelah '{(cari or '')[:40]}'"
        elif posisi == "sebelum_cari":
            target = next((p for p in _all_paragraphs(doc) if cari and cari in (p.text or "")), None)
            if target is None:
                raise ValueError(f"paragraf '{cari}' tidak ditemukan")
            p = target.insert_paragraph_before()
            _place(p)
            lokasi = f"sebelum '{(cari or '')[:40]}'"
        else:
            raise ValueError(f"posisi tidak dikenal: {posisi}")
        doc.save(str(out))
        return json.dumps({
            "hasil": str(out),
            "lokasi": lokasi,
            "gambar": gambar.name,
            "lebar_cm": lebar,
        })

    if op == "ubah_nomor_halaman":
        from docx.oxml.ns import qn
        from docx.oxml import OxmlElement

        restart = args.get("mulai_dari")
        for section in doc.sections:
            footer = section.footer
            para = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
            if not para.runs or "PAGE" not in para._p.xml:
                run = para.add_run()
                for el, tag in (
                    (OxmlElement("w:fldChar"), "begin"),
                    (OxmlElement("w:instrText"), None),
                    (OxmlElement("w:fldChar"), "end"),
                ):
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
        parts = []
        for i, p in enumerate(_all_paragraphs(doc)):
            if not (p.text or "").strip():
                continue
            align = p.alignment.name if p.alignment is not None else "LEFT"
            bold = any(r.font.bold for r in p.runs if r.font.bold is not None)
            tag = f"[{i}|{align}{'|bold' if bold else ''}]"
            parts.append(f"{tag} {p.text}")
        return "\n".join(parts)[:40_000]

    raise ValueError(f"Operasi DOCX tidak dikenal: {op}")


# ============ operasi PDF ============

def _pdf_ekstrak_gambar(path: Path, args: dict) -> str:
    """Ekstrak semua gambar ter-embed dari PDF menjadi file PNG di folder
    yang sama (menggunakan PyMuPDF, dependensi pdf2docx yang sudah ada).
    Kunci hasil `hasil_N` sengaja dipakai agar Node mendaftarkan tiap
    gambar sebagai file milik user (chip + pratinjau).

    Gambar bertopeng (SMask) dan hasil yang kosong/hitam dirender ulang dari
    area penempatannya di halaman — komposit mask + warna persis seperti
    viewer PDF. Ekstraksi pixmap langsung pada pasangan base+smask tertentu
    menghasilkan gambar hitam total (kasus nyata: PDF soal Bahasa Prancis,
    halaman 6 & 8), jadi pemeriksaan "hampir kosong" wajib.
    """
    import pymupdf
    from PIL import Image, ImageStat

    def _hampir_kosong(png_bytes: bytes) -> bool:
        """True bila gambar nyaris seragam atau sangat gelap — ciri hasil
        ekstraksi mask yang gagal (gambar sah berlatar putih tidak akan
        sedekat itu dengan hitam)."""
        try:
            im = Image.open(io.BytesIO(png_bytes)).convert("L")
            st = ImageStat.Stat(im)
            return (
                st.stddev[0] < 4
                or st.mean[0] < 2
                or st.mean[0] > 253
                or (st.mean[0] < 20 and st.stddev[0] < 45)
            )
        except Exception:
            return True

    min_px = int(args.get("min_px", 32))
    out_dir = path.parent
    doc = pymupdf.open(str(path))
    seen: set[int] = set()
    hasil: list[dict] = []
    try:
        for pno in range(len(doc)):
            page = doc[pno]
            for img in page.get_images(full=True):
                xref, smask = int(img[0]), int(img[1])
                if xref in seen:
                    continue
                seen.add(xref)
                try:
                    pix = pymupdf.Pixmap(doc, xref)
                    if pix.colorspace is None:
                        continue  # mask polos tanpa data warna
                    if pix.colorspace.n > 3:
                        pix = pymupdf.Pixmap(pymupdf.csRGB, pix)  # CMYK dll → RGB
                    data = pix.tobytes("png")
                    # SMask → render ulang (kombinasi langsung bisa hitam);
                    # hasil kosong/hitam juga → render ulang sebagai fallback.
                    if smask > 0 or _hampir_kosong(data):
                        rects = page.get_image_rects(xref)
                        if rects:
                            rect = max(rects, key=lambda r: r.width * r.height)
                            native_w = pix.width
                            zoom = min(3.0, max(1.0, native_w / max(1, rect.width)))
                            rpix = page.get_pixmap(
                                clip=rect, matrix=pymupdf.Matrix(zoom, zoom)
                            )
                            rdata = rpix.tobytes("png")
                            # pakai hasil render hanya bila lebih berisi
                            if not _hampir_kosong(rdata) or _hampir_kosong(data):
                                data = rdata
                    im = Image.open(io.BytesIO(data))
                    if im.width < min_px or im.height < min_px:
                        continue  # ikon/garis dekoratif — skip
                    nomor = len(hasil) + 1
                    dest = out_dir / f"{path.stem}_gambar_p{pno + 1}_{nomor}.png"
                    im.save(str(dest))
                    hasil.append({
                        "file": str(dest),
                        "halaman": pno + 1,
                        "ukuran_px": f"{im.width}x{im.height}",
                    })
                except Exception:
                    continue  # gambar korup — lanjut yang lain
    finally:
        doc.close()
    out: dict = {"jumlah": len(hasil)}
    for i, h in enumerate(hasil, 1):
        out[f"hasil_{i}"] = h["file"]
    out["detail"] = hasil
    out["catatan"] = (
        "Gambar tersimpan sebagai PNG di folder yang sama dengan PDF — "
        "path-nya bisa langsung dipakai untuk sisip_gambar ke DOCX."
        if hasil
        else "Tidak ada gambar yang bisa diekstrak (PDF murni teks/vektor)."
    )
    return json.dumps(out)


def _pdf_op(path: Path, op: str, args: dict, out: Path) -> str:
    import pikepdf

    with pikepdf.open(str(path), allow_overwriting_input=False) as pdf:
        if op == "ubah_warna_teks":
            frm = [float(x) for x in args["warna_dari"]]
            to = [float(x) for x in args["warna_ke"]]

            def rgb_match(vals):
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
            pdf.save(str(out))
            import pypdf

            reader = pypdf.PdfReader(str(path))
            return "\n".join(p.extract_text() or "" for p in reader.pages)[:30_000]
        else:
            raise ValueError(f"Operasi PDF tidak dikenal: {op}")
        pdf.save(str(out))
    return json.dumps({"hasil": str(out)})


# ============ konversi: DOCX ⇄ PDF ============

def _docx_ke_pdf(path: Path, out: Path) -> str:
    """docx → PDF. Utamakan LibreOffice headless (fidelitas setara aplikasi
    office — persis seperti hasil print/export LibreOffice). Bila LibreOffice
    tidak terpasang, fallback ke renderer reportlab ringan di bawah."""
    soffice = shutil.which("libreoffice") or shutil.which("soffice")
    if soffice:
        import subprocess
        import tempfile

        try:
            with tempfile.TemporaryDirectory(prefix="owlchat-lo-") as td:
                # Profil terpisah agar tidak bentrok dgn LibreOffice yang
                # sedang jalan, dan tiap konversi isolasi sendiri.
                profile = (Path(td) / "profile").as_uri()
                proc = subprocess.run(
                    [
                        soffice, "--headless", "--norestore", "--nolockcheck",
                        f"-env:UserInstallation={profile}",
                        "--convert-to", "pdf", "--outdir", td, str(path),
                    ],
                    capture_output=True, text=True, timeout=180,
                )
                pdf = Path(td) / f"{path.stem}.pdf"
                if proc.returncode == 0 and pdf.exists():
                    shutil.move(str(pdf), str(out))
                    return json.dumps({
                        "hasil": str(out),
                        "catatan": "dikonversi via LibreOffice (fidelitas penuh)",
                    })
        except (subprocess.TimeoutExpired, OSError):
            pass  # lanjut ke renderer fallback
    return _docx_ke_pdf_reportlab(path, out)


def _docx_ke_pdf_reportlab(path: Path, out: Path) -> str:
    """Renderer PDF ringan (reportlab): paragraf (bold/italic/underline/
    size/alignment), spacing, gambar inline, tabel — tanpa LibreOffice."""
    from docx.oxml.ns import qn
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_RIGHT, TA_JUSTIFY
    from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer,
                                    Image as RLImage, Table as RLTable, TableStyle)
    from reportlab.lib import colors

    import docx
    doc = docx.Document(str(path))

    sect = None
    for el in doc.element.body.iter():
        if el.tag == qn('w:sectPr'):
            sect = el
            break
    # reportlab dalam POINT: 1 pt = 20 twips
    def attr_pt(el, name, fallback):
        v = el.get(qn(name)) if el is not None else None
        return int(v) / 20 if v else fallback

    page_w = attr_pt(sect, 'w:w', 595.27)   # A4 pt
    page_h = attr_pt(sect, 'w:h', 841.89)
    m_top = attr_pt(sect, 'w:top', 72)
    m_right = attr_pt(sect, 'w:right', 72)
    m_bottom = attr_pt(sect, 'w:bottom', 72)
    m_left = attr_pt(sect, 'w:left', 72)

    # default font dari styles.xml (lxml API) — dipetakan ke font PDF standar
    # (reportlab hanya punya Times-Roman/Helvetica/Courier bawaan; nama font
    # Word seperti "Times New Roman" akan memicu error family mapping).
    base_font = 'Times-Roman'
    base_size = 11
    try:
        dd = doc.styles.element.find(
            f"{qn('w:docDefaults')}/{qn('w:rPrDefault')}/{qn('w:rPr')}"
        )
        if dd is not None:
            fonts = dd.find(qn('w:rFonts'))
            ascii_font = (fonts.get(qn('w:ascii')) or '') if fonts is not None else ''
            sz_el = dd.find(qn('w:sz'))
            fam = ascii_font.lower()
            if 'courier' in fam or 'mono' in fam or 'consol' in fam:
                base_font = 'Courier'
            elif any(k in fam for k in ('arial', 'helvet', 'calibri', 'verdana', 'tahoma',
                                        'segoe', 'sans')):
                base_font = 'Helvetica'
            else:
                # Times New Roman/serif lain → Times-Roman
                base_font = 'Times-Roman'
            if sz_el is not None and sz_el.get(qn('w:val')):
                base_size = int(sz_el.get(qn('w:val'))) / 2
    except Exception:
        pass

    # Daftarkan pemetaan family/bold/italic untuk font standar — markup
    # <b>/<i> reportlab butuh ini; tanpa mapping muncul error
    # "Can't map determine family/bold/italic for ...".
    from reportlab.lib.fonts import addMapping
    for fam_name, reg, bold, ital, bold_ital in (
        ('Times-Roman', 'Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'),
        ('Helvetica', 'Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'),
        ('Courier', 'Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'),
    ):
        addMapping(fam_name, 0, 0, reg)
        addMapping(fam_name, 1, 0, bold)
        addMapping(fam_name, 0, 1, ital)
        addMapping(fam_name, 1, 1, bold_ital)

    ALIGN = {'LEFT': TA_LEFT, 'CENTER': TA_CENTER, 'RIGHT': TA_RIGHT, 'JUSTIFY': TA_JUSTIFY}
    # File gambar sementara untuk reportlab — dihapus setelah build.
    temp_files: list[str] = []

    def run_markup(r) -> str:
        text = ''
        for node in r._element.iterchildren():
            if node.tag == qn('w:t'):
                text += str(node.text or '')
            elif node.tag == qn('w:br'):
                text += '<br/>'
        if not text:
            return ''
        text = text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
        rPr = r._element.find(qn('w:rPr'))
        tag_open, tag_close = '', ''
        if rPr is not None:
            if rPr.find(qn('w:b')) is not None:
                tag_open += '<b>'; tag_close = '</b>' + tag_close
            if rPr.find(qn('w:i')) is not None:
                tag_open += '<i>'; tag_close = '</i>' + tag_close
            if rPr.find(qn('w:u')) is not None:
                tag_open += '<u>'; tag_close = '</u>' + tag_close
            sz = rPr.find(qn('w:sz'))
            size = int(sz.get(qn('w:val'))) / 2 if sz is not None and sz.get(qn('w:val')) else None
            color_el = rPr.find(qn('w:color'))
            color = (color_el.get(qn('w:val')) or '') if color_el is not None else ''
            fontattr = ''
            if size:
                fontattr += f' size="{size}"'
            if color and len(color) == 6:
                fontattr += f' color="#{color}"'
            if fontattr:
                tag_open += f'<font{fontattr}>'; tag_close = '</font>' + tag_close
        return tag_open + text + tag_close

    def para_flowable(p):
        pPr = p._p.find(qn('w:pPr'))
        jc = None
        space_before = space_after = 0
        line_rule = None
        if pPr is not None:
            jcEl = pPr.find(qn('w:jc'))
            jc = (jcEl.get(qn('w:val')) or '').upper() if jcEl is not None else None
            sp = pPr.find(qn('w:spacing'))
            if sp is not None:
                space_before = int(sp.get(qn('w:before'))) / 20 if sp.get(qn('w:before')) else 0
                space_after = int(sp.get(qn('w:after'))) / 20 if sp.get(qn('w:after')) else 0
                lr = sp.get(qn('w:line'))
                line_rule = (lr, sp.get(qn('w:lineRule'))) if lr else None
        # gambar inline
        for d in p._p.iter(qn('w:drawing')):
            ext = d.find('.//' + qn('wp:extent'))
            blip = d.find('.//' + qn('a:blip'))
            if ext is None or blip is None:
                continue
            rid = blip.get(qn('r:embed'))
            if not rid:
                continue
            # Resolusi relatif ke PART milik paragraf — gambar di header
            # menunjuk rels header, bukan rels dokumen utama.
            part = p.part.related_parts.get(rid)
            if part is None:
                continue
            w = int(ext.get('cx')) / 12700  # EMU → pt
            h = int(ext.get('cy')) / 12700
            max_w = page_w - m_left - m_right
            if w > max_w:
                h = h * max_w / w
                w = max_w
            from io import BytesIO
            from PIL import Image as PILImage
            try:
                # Validasi dulu dengan PIL (gambar korup → lewati), lalu
                # tulis ke file temp — platypus.Image versi ini hanya menerima
                # path (ImageReader/objek PIL menimbulkan TypeError), dan
                # BytesIO mentah bermasalah saat dibaca ulang lazy di build.
                PILImage.open(BytesIO(part.blob)).load()
                import tempfile
                suffix = (Path(part.partname).suffix or '.png').lower()
                tf = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
                tf.write(part.blob)
                tf.close()
                temp_files.append(tf.name)
                img = RLImage(tf.name, width=w, height=h)
            except Exception:
                continue  # gambar rusak/tak dikenal — lewati, jangan gagalkan
            img.hAlign = 'CENTER'
            return img
        text_parts = [run_markup(r) for r in p.runs]
        text = ''.join(text_parts).strip()
        if not text:
            size = base_size
            if line_rule and line_rule[1] == 'auto':
                size = int(line_rule[0]) / 20
            return Spacer(1, size * 1.2)
        align = ALIGN.get(jc or 'LEFT', TA_LEFT)
        leading = base_size * 1.25
        if line_rule and line_rule[1] == 'auto':
            leading = int(line_rule[0]) / 20
        st = ParagraphStyle(
            'p', fontName=base_font, fontSize=base_size, leading=leading,
            alignment=align, spaceBefore=space_before, spaceAfter=space_after,
        )
        return Paragraph(text, st)

    # ---- sel tabel & border tabel ----
    # Sel berisi flowables (Paragraph markup / gambar) — teks markup mentah
    # di string sel akan tampil harfiah (<b> terlihat di PDF).
    cell_style = ParagraphStyle(
        'cell', fontName=base_font, fontSize=base_size, leading=base_size * 1.2
    )

    def cell_flowables(cell) -> list:
        flows = []
        for p in cell.paragraphs:
            if p._p.find('.//' + qn('a:blip')) is not None:
                fl = para_flowable(p)  # sel berisi gambar
                if fl is not None:
                    flows.append(fl)
                continue
            text = ''.join(run_markup(r) for r in p.runs).strip()
            flows.append(Paragraph(text or ' ', cell_style))
        return flows or [Paragraph(' ', cell_style)]

    def tbl_border_style(tbl_el) -> list:
        """Hormati tblBorders: nil → tanpa garis; grid penuh hanya bila
        tblBorders tidak ada. Kop surat (border nil + bottom double) tidak
        lagi digarisi kotak abu-abu."""
        style = [
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ('TOPPADDING', (0, 0), (-1, -1), 2),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
        ]
        tblPr = tbl_el.find(qn('w:tblPr'))
        borders = tblPr.find(qn('w:tblBorders')) if tblPr is not None else None
        if borders is None:
            style.append(('GRID', (0, 0), (-1, -1), 0.5, colors.grey))
            return style

        def bval(tag: str) -> str:
            el = borders.find(qn('w:' + tag))
            return (el.get(qn('w:val')) or 'nil') if el is not None else 'nil'

        off = ('nil', 'none')
        if bval('top') not in off:
            style.append(('LINEABOVE', (0, 0), (-1, 0), 0.6, colors.black))
        if bval('bottom') not in off:
            style.append(('LINEBELOW', (0, -1), (-1, -1), 0.6, colors.black))
        if bval('left') not in off:
            style.append(('LINEBEFORE', (0, 0), (0, -1), 0.6, colors.black))
        if bval('right') not in off:
            style.append(('LINEAFTER', (-1, 0), (-1, -1), 0.6, colors.black))
        if bval('insideH') not in off:
            style.append(('LINEBELOW', (0, 0), (-1, -2), 0.4, colors.grey))
        if bval('insideV') not in off:
            style.append(('LINEAFTER', (0, 0), (-2, -1), 0.4, colors.grey))
        return style

    def table_flowables(tbl_el) -> list:
        tbl = docx.table.Table(tbl_el, doc)
        data = [[cell_flowables(cell) for cell in row.cells] for row in tbl.rows]
        if not data:
            return []
        t = RLTable(data)
        t.setStyle(TableStyle(tbl_border_style(tbl_el)))
        # Lebar kolom dari tblGrid bila tersedia (menjaga proporsi kop surat
        # agar teks tidak ter-wrap menyempit).
        grid_el = tbl_el.find(qn('w:tblGrid'))
        if grid_el is not None:
            widths = [
                int(gc.get(qn('w:w')) or 0) / 20.0  # twips → pt
                for gc in grid_el.findall(qn('w:gridCol'))
            ]
            if widths and all(w > 0 for w in widths):
                total = sum(widths)
                avail = page_w - m_left - m_right
                if total > avail:
                    widths = [w * avail / total for w in widths]
                t._argW = widths
        return [t, Spacer(1, 6)]

    story = []
    for child in doc.element.body.iterchildren():
        if child.tag == qn('w:p'):
            p = docx.text.paragraph.Paragraph(child, doc)
            fl = para_flowable(p)
            if fl is not None:
                story.append(fl)
        elif child.tag == qn('w:tbl'):
            story.extend(table_flowables(child))

    # ---- header dokumen (kop surat) ----
    # Halaman pertama pakai first-page header bila titlePg aktif; selain itu
    # header default. Ditaruh di awal cerita (halaman 1).
    try:
        sect0 = doc.sections[0] if doc.sections else None
        if sect0 is not None:
            hdr = None
            if sect0.different_first_page_header_footer:
                hdr = sect0.first_page_header
            if hdr is None or (not hdr.paragraphs and not hdr.tables):
                hdr = sect0.header
            if hdr is not None and (hdr.paragraphs or hdr.tables):
                header_flows: list = []
                for child in hdr._element.iterchildren():
                    if child.tag == qn('w:p'):
                        p = docx.text.paragraph.Paragraph(child, hdr)
                        fl = para_flowable(p)
                        if fl is not None:
                            header_flows.append(fl)
                    elif child.tag == qn('w:tbl'):
                        header_flows.extend(table_flowables(child))
                if header_flows:
                    header_flows.append(Spacer(1, 10))
                    story[:0] = header_flows
    except Exception:
        # header bermasalah jangan gagalkan konversi — tapi cetak sebabnya
        import traceback
        traceback.print_exc()

    pdf_doc = SimpleDocTemplate(
        str(out), pagesize=(page_w, page_h),
        leftMargin=m_left, rightMargin=m_right, topMargin=m_top, bottomMargin=m_bottom,
    )
    try:
        pdf_doc.build(story)
    finally:
        for tf in temp_files:
            with contextlib.suppress(OSError):
                Path(tf).unlink(missing_ok=True)
    return json.dumps({"hasil": str(out), "catatan": "pratinjau PDF ringan; layout kompleks (float/teks melingkar) tidak didukung"})


def _pdf_ke_docx(path: Path, out: Path) -> str:
    """Konversi PDF teks ke docx via pdf2docx (PyMuPDF)."""
    from pdf2docx import Converter

    cv = Converter(str(path))
    cv.convert(str(out))
    cv.close()
    return json.dumps({"hasil": str(out), "catatan": "PDF hasil scan (gambar) tidak berisi teks yang bisa diubah"})


def handle_documents(args: dict) -> str:
    path = Path(args["path"])
    op = args["op"]
    out_str = args.get("output_path")
    if not path.exists():
        raise FileNotFoundError(f"File tidak ada: {path}")
    # Default: edit in-place (alami untuk pengeditan iteratif). output_path
    # eksplisit dipakai bila LLM ingin menyimpan sebagai file baru.
    out = Path(out_str) if out_str else path

    if path.suffix.lower() == ".pdf":
        if op == "jadi_docx":
            return _pdf_ke_docx(path, out)
        if op == "ekstrak_gambar":
            return _pdf_ekstrak_gambar(path, args)
        return _pdf_op(path, op, args, out)
    if path.suffix.lower() == ".docx":
        if op == "jadi_pdf":
            return _docx_ke_pdf(path, out)
        return _docx_op(path, op, args, out)
    raise ValueError(f"Format tidak didukung: {path.suffix}")


DOCS_TOOL = Tool(
    name="modifikasi_dokumen",
    description=(
        "Baca dan ubah file PDF atau DOCX milik user, dengan format dipertahankan "
        "(edit level run — bold/italic/ukuran teks di sekitar tidak hilang). "
        "Operasi DOCX (op): "
        "'ganti_teks' (dari→ke, format asli dipertahankan), "
        "'format_teks' (beri format pada teks `dari`: bold/italic/underline/strike "
        "boolean, size_pt angka, font nama, warna hex RRGGBB), "
        "'set_paragraf' (align: left/center/right/justify, space_before_pt, "
        "space_after_pt, line_spacing, style nama style Word; target paragraf "
        "yang mengandung `cari`, atau semua jika cari dihilangkan), "
        "'tambah_paragraf' (teks; posisi: akhir/setelah_cari/sebelum_cari + `cari`; "
        "format sama seperti format_teks; list: bullet/bullet2/bullet3/number/"
        "number2/number3), "
        "'isi_template' (ganti {{placeholder}}, kirim 'nilai' dict), "
        "'ubah_nomor_halaman' (mulai_dari opsional), "
        "'sisip_gambar' (sisipkan file gambar png/jpg/webp ke dokumen: `gambar` "
        "= path file gambar, mis. hasil ekstrak_gambar; `lebar_cm` opsional; "
        "posisi: akhir/setelah_cari/sebelum_cari + `cari`; align opsional), "
        "'jelaskan_isi' (kembalikan teks dengan [indeks|alignment|bold] per "
        "paragraf — gunakan indeks/teks untuk operasi lain). "
        "Operasi PDF (op): 'jadi_docx' (konversi PDF teks → docx yang bisa diedit), "
        "'ekstrak_gambar' (simpan semua gambar di PDF sebagai file PNG di folder "
        "yang sama; `min_px` opsional, default 32 — path gambar hasilnya bisa "
        "langsung dipakai untuk sisip_gambar), "
        "'ubah_warna_teks' (warna_dari/warna_ke RGB 0..1), 'jelaskan_isi'. "
        "Operasi DOCX op 'jadi_pdf' mengubah docx → PDF. "
        "path wajib dari konteks file yang tersedia, jangan mengarang path."
    ),
    inputSchema={
        "type": "object",
        "properties": {
            "path": {"type": "string", "description": "Path absolut file milik user"},
            "op": {
                "type": "string",
                "enum": [
                    "ganti_teks",
                    "format_teks",
                    "set_paragraf",
                    "tambah_paragraf",
                    "isi_template",
                    "ubah_nomor_halaman",
                    "sisip_gambar",
                    "ubah_warna_teks",
                    "jelaskan_isi",
                    "ekstrak_gambar",
                    "jadi_pdf",
                    "jadi_docx",
                ],
            },
            "dari": {"type": "string", "description": "teks yang dicari/diganti"},
            "ke": {"type": "string", "description": "teks pengganti (ganti_teks)"},
            "bold": {"type": "boolean"},
            "italic": {"type": "boolean"},
            "underline": {"type": "boolean"},
            "strike": {"type": "boolean"},
            "size_pt": {"type": "number", "description": "ukuran font dalam pt"},
            "font": {"type": "string", "description": "nama font, mis. Times New Roman"},
            "warna": {"type": "string", "description": "hex RRGGBB, mis. FF0000"},
            "align": {"type": "string", "enum": ["left", "center", "right", "justify", "kiri", "tengah", "kanan"]},
            "space_before_pt": {"type": "number"},
            "space_after_pt": {"type": "number"},
            "line_spacing": {"type": "number", "description": "1 = single, 1.5, 2"},
            "style": {"type": "string", "description": "nama style Word, mis. Heading 1"},
            "teks": {"type": "string", "description": "isi paragraf baru (tambah_paragraf)"},
            "posisi": {"type": "string", "enum": ["akhir", "setelah_cari", "sebelum_cari"]},
            "cari": {"type": "string", "description": "teks penanda paragraf target"},
            "list": {"type": "string", "enum": ["bullet", "bullet2", "bullet3", "number", "number2", "number3"]},
            "gambar": {"type": "string", "description": "path file gambar (png/jpg/webp) untuk sisip_gambar"},
            "lebar_cm": {"type": "number", "description": "lebar gambar dalam cm (sisip_gambar); kosong = ukuran asli"},
            "nilai": {"type": "object", "description": "untuk isi_template: {placeholder: nilai}"},
            "warna_dari": {"type": "array", "items": {"type": "number"}},
            "warna_ke": {"type": "array", "items": {"type": "number"}},
            "mulai_dari": {"type": "integer"},
            "min_px": {"type": "integer", "description": "ukuran gambar minimum (ekstrak_gambar), default 32"},
            "output_path": {"type": "string"},
        },
        "required": ["path", "op"],
    },
)
