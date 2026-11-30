// Renderer docx → HTML dengan fidelitas tata letak: ukuran kertas & margin
// dari sectPr, alignment (w:jc), spacing (w:spacing), bold/italic/underline,
// ukuran font (w:sz), font default (styles.xml), list, tabel, dan gambar
// inline dengan ukuran asli (wp:extent). Satuan: 1 px @96dpi = 15 twips.
import JSZip from 'jszip';

export interface DocPageStyle {
  pageW: number;
  pageH: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  // Jarak header/footer dari tepi kertas (w:header/w:footer di pgMar).
  headerDist: number;
  footerDist: number;
  fontFamily: string;
  fontSizePt: number;
}

const TW = 15; // twips → px @96dpi
const EMU = 9525; // EMU → px @96dpi

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function twToPx(v: string | null | undefined, fallback: number): number {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n / TW : fallback;
}

// Varian header/footer per halaman. firstHeader/firstFooter hanya terisi
// saat titlePg aktif (header halaman pertama berbeda); null = halaman
// pertama tanpa header.
export interface DocHf {
  header: string;
  footer: string;
  firstHeader: string | null;
  firstFooter: string | null;
  titlePg: boolean;
}

export async function docxToHtml(buf: ArrayBuffer): Promise<{
  html: string;
  style: DocPageStyle;
  hf: DocHf;
}> {
  const zip = await JSZip.loadAsync(buf);
  const docXml = zip.file('word/document.xml')?.async('string');
  const stylesXml = zip.file('word/styles.xml')?.async('string');
  const relsXml = zip.file('word/_rels/document.xml.rels')?.async('string');
  if (!docXml) throw new Error('document.xml tidak ada');
  const doc = new DOMParser().parseFromString(await docXml, 'application/xml');
  const styles = stylesXml ? new DOMParser().parseFromString(await stylesXml, 'application/xml') : null;
  const rels = relsXml ? new DOMParser().parseFromString(await relsXml, 'application/xml') : null;

  // ---- rels dokumen utama: rId → target (semua tipe; media & header/footer) ----
  const relMap = new Map<string, string>(); // media saja (kompatibilitas)
  const docRelsAll = new Map<string, string>();
  if (rels) {
    for (const rel of Array.from(rels.getElementsByTagName('Relationship'))) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (!id || !target) continue;
      const t = target.replace(/^\//, '');
      docRelsAll.set(id, t);
      if (t.includes('media/')) relMap.set(id, t);
    }
  }

  // Konteks per-part docx (document / headerN / footerN): tiap part punya
  // rels sendiri (rId gambar menunjuk rels part-nya, bukan document.rels).
  interface PartCtx {
    rels: Map<string, string>; // rId → target
    media: Map<string, string>; // cache data-URI
  }
  const mainCtx: PartCtx = { rels: relMap, media: new Map() };
  const mediaUri = async (ctx: PartCtx, target: string): Promise<string> => {
    const cached = ctx.media.get(target);
    if (cached) return cached;
    const f = zip.file(`word/${target}`);
    if (!f) return '';
    const mime =
      target.endsWith('.png') ? 'image/png'
      : target.endsWith('.gif') ? 'image/gif'
      : target.endsWith('.jpg') || target.endsWith('.jpeg') ? 'image/jpeg'
      : target.endsWith('.svg') ? 'image/svg+xml'
      : 'application/octet-stream';
    const b64 = await f.async('base64');
    const uri = `data:${mime};base64,${b64}`;
    ctx.media.set(target, uri);
    return uri;
  };

  // ---- halaman & margin dari sectPr ----
  const body = doc.getElementsByTagName('w:body')[0];
  const sectPr = body?.getElementsByTagName('w:sectPr')[0];
  const pgSz = sectPr?.getElementsByTagName('w:pgSz')[0];
  const pgMar = sectPr?.getElementsByTagName('w:pgMar')[0];
  const A4W = 794; // 210mm
  const A4H = 1123; // 297mm
  const style: DocPageStyle = {
    pageW: pgSz ? twToPx(pgSz.getAttribute('w:w'), A4W) : A4W,
    pageH: pgSz ? twToPx(pgSz.getAttribute('w:h'), A4H) : A4H,
    marginTop: twToPx(pgMar?.getAttribute('w:top'), 96),
    marginRight: twToPx(pgMar?.getAttribute('w:right'), 96),
    marginBottom: twToPx(pgMar?.getAttribute('w:bottom'), 96),
    marginLeft: twToPx(pgMar?.getAttribute('w:left'), 96),
    headerDist: twToPx(pgMar?.getAttribute('w:header'), 48),
    footerDist: twToPx(pgMar?.getAttribute('w:footer'), 48),
    fontFamily: 'Georgia, "Times New Roman", serif',
    fontSizePt: 11,
  };

  // ---- default font & ukuran dari docDefaults ----
  if (styles) {
    const rPrDefault = styles.getElementsByTagName('w:rPrDefault')[0];
    const font = rPrDefault?.getElementsByTagName('w:rFonts')[0]?.getAttribute('w:ascii');
    const sz = rPrDefault?.getElementsByTagName('w:sz')[0]?.getAttribute('w:val');
    if (font) style.fontFamily = `"${font}", "Liberation Serif", Georgia, serif`;
    if (sz) style.fontSizePt = Number(sz) / 2;
  }

  // ---- run properties ----
  function runHtml(r: Element): string {
    let text = '';
    for (const node of Array.from(r.childNodes)) {
      if (node.nodeName === 'w:t') text += esc(node.textContent ?? '');
      else if (node.nodeName === 'w:br') {
        // Page break eksplisit (Ctrl+Enter di Word) → penanda untuk pemaginan.
        if ((node as Element).getAttribute('w:type') === 'page') {
          text += '<span class="docx-br-page"></span>';
        } else {
          text += '<br>';
        }
      }
      else if (node.nodeName === 'w:tab') text += '&nbsp;&nbsp;&nbsp;&nbsp;';
    }
    const rPr = r.getElementsByTagName('w:rPr')[0];
    const bold = rPr?.getElementsByTagName('w:b')[0];
    const italic = rPr?.getElementsByTagName('w:i')[0];
    const underline = rPr?.getElementsByTagName('w:u')[0];
    const szEl = rPr?.getElementsByTagName('w:sz')[0];
    const isBold = bold ? bold.getAttribute('w:val') !== '0' : false;
    const isItalic = italic ? italic.getAttribute('w:val') !== '0' : false;
    const isUnderline = underline ? underline.getAttribute('w:val') !== 'none' : false;
    let styleCss = '';
    if (isBold) styleCss += 'font-weight:bold;';
    if (isItalic) styleCss += 'font-style:italic;';
    if (isUnderline) styleCss += 'text-decoration:underline;';
    if (szEl) {
      const pt = Number(szEl.getAttribute('w:val')) / 2;
      if (Number.isFinite(pt) && pt > 0) styleCss += `font-size:${pt}pt;`;
    }
    if (!text) return '';
    return styleCss ? `<span style="${styleCss}">${text}</span>` : text;
  }

  // ---- gambar inline dalam run ----
  async function runImages(r: Element, ctx: PartCtx = mainCtx): Promise<string[]> {
    const out: string[] = [];
    for (const d of Array.from(r.getElementsByTagName('w:drawing'))) {
      const extent = d.getElementsByTagName('wp:extent')[0];
      const blip = d.getElementsByTagName('a:blip')[0];
      const rid = blip?.getAttribute('r:embed');
      const target = rid ? ctx.rels.get(rid) : undefined;
      if (!target) continue;
      const uri = await mediaUri(ctx, target);
      if (!uri) continue;
      const w = Math.round(Number(extent?.getAttribute('cx') ?? 0) / EMU);
      const h = Math.round(Number(extent?.getAttribute('cy') ?? 0) / EMU);
      const size =
        w > 0 && h > 0 ? ` width="${w}" height="${h}"` : '';
      out.push(`<img src="${uri}"${size} alt="" />`);
    }
    return out;
  }

  // ---- paragraf ----
  async function paraHtml(p: Element, inTableCell = false, ctx: PartCtx = mainCtx): Promise<string> {
    const pPr = p.getElementsByTagName('w:pPr')[0];
    const jc = pPr?.getElementsByTagName('w:jc')[0]?.getAttribute('w:val');
    const spacing = pPr?.getElementsByTagName('w:spacing')[0];
    const before = spacing ? twToPx(spacing.getAttribute('w:before'), 0) : 0;
    const after = spacing ? twToPx(spacing.getAttribute('w:after'), 0) : 0;
    const line = spacing?.getAttribute('w:line');
    const lineRule = spacing?.getAttribute('w:lineRule');
    const linePx = line ? Number(line) / TW : 0;
    const isList = Boolean(pPr?.getElementsByTagName('w:numPr')[0]);

    let content = '';
    for (const child of Array.from(p.childNodes)) {
      if (child.nodeName === 'w:r') {
        content += runHtml(child as Element);
        content += (await runImages(child as Element, ctx)).join('');
      } else if (child.nodeName === 'w:hyperlink') {
        for (const r of Array.from((child as Element).getElementsByTagName('w:r'))) {
          content += runHtml(r);
        }
      } else if (child.nodeName === 'w:fldSimple') {
        // Field sederhana (mis. nomor halaman) — render run hasil cache-nya.
        for (const r of Array.from((child as Element).getElementsByTagName('w:r'))) {
          content += runHtml(r);
        }
      }
    }

    if (!content.trim()) {
      // paragraf kosong = baris kosong setinggi satu baris teks
      const h = linePx || (style.fontSizePt * 1.35 * 96) / 72;
      return `<p style="margin:0;height:${h.toFixed(0)}px"></p>`;
    }

    const align =
      jc === 'center' ? 'center' : jc === 'right' ? 'right' : jc === 'both' ? 'justify' : '';
    let css = `margin:${before.toFixed(0)}px 0 ${after.toFixed(0)}px;`;
    if (align) css += `text-align:${align};`;
    if (linePx > 0 && lineRule !== 'exact') css += `line-height:${(linePx / ((style.fontSizePt * 96) / 72)).toFixed(2)};`;
    // Indentasi paragraf (w:ind) — kunci tampilan soal/opsi ala Word:
    // w:left = indent total; w:hanging = baris pertama menggantung keluar;
    // w:firstLine = baris pertama masuk.
    const ind = pPr?.getElementsByTagName('w:ind')[0];
    if (ind) {
      const left = twToPx(ind.getAttribute('w:left') ?? ind.getAttribute('w:start'), 0);
      const right = twToPx(ind.getAttribute('w:right') ?? ind.getAttribute('w:end'), 0);
      const hanging = Number(ind.getAttribute('w:hanging') ?? 0) / TW;
      const firstLine = Number(ind.getAttribute('w:firstLine') ?? 0) / TW;
      if (left > 0) css += `padding-left:${left.toFixed(0)}px;`;
      if (right > 0) css += `padding-right:${right.toFixed(0)}px;`;
      if (hanging > 0) css += `text-indent:${(-hanging).toFixed(0)}px;`;
      else if (firstLine > 0) css += `text-indent:${firstLine.toFixed(0)}px;`;
    }
    if (isList && !inTableCell) content = `•&nbsp;&nbsp;${content}`;
    // Paragraf dengan "page break before" → penanda pemaginan.
    const brk = pPr?.getElementsByTagName('w:pageBreakBefore')[0];
    const brkAttr =
      brk && brk.getAttribute('w:val') !== '0' && brk.getAttribute('w:val') !== 'false'
        ? ' data-break-before="1"'
        : '';
    return `<p style="${css}"${brkAttr}>${content}</p>`;
  }

  // ---- tabel ----
  // Fidelitas ala Word/LibreOffice: lebar tabel (tblW) & kolom (tblGrid/
  // gridCol), lebar sel (tcW), gridSpan (colspan), vMerge (rowspan), shading
  // sel (shd), padding sel (tcMar), perataan vertikal (vAlign), indent tabel
  // (tblInd), dan penghormatan tabel tanpa border (tblBorders val nil/none).
  async function tableHtml(tbl: Element, ctx: PartCtx = mainCtx): Promise<string> {
    const tblPr = tbl.getElementsByTagName('w:tblPr')[0];
    let tableStyle = 'border-collapse:collapse;margin:6px 0;';
    // Perataan tabel (w:jc di tblPr) — center/right via margin auto.
    const tblJc = tblPr?.getElementsByTagName('w:jc')[0]?.getAttribute('w:val');
    if (tblJc === 'center') tableStyle += 'margin-left:auto;margin-right:auto;';
    else if (tblJc === 'right') tableStyle += 'margin-left:auto;';
    // Lebar tabel: dxa (twips) atau pct (lima puluhan persen, mis. 5000=100%).
    const tblW = tblPr?.getElementsByTagName('w:tblW')[0];
    const tblWType = tblW?.getAttribute('w:type');
    const tblWVal = Number(tblW?.getAttribute('w:w') ?? NaN);
    if (tblWType === 'dxa' && Number.isFinite(tblWVal) && tblWVal > 0) {
      tableStyle += `width:${(tblWVal / TW).toFixed(0)}px;`;
    } else if (tblWType === 'pct' && Number.isFinite(tblWVal) && tblWVal > 0) {
      tableStyle += `width:${(tblWVal / 50).toFixed(1)}%;`;
    }
    // Indent tabel dari margin kiri.
    const tblInd = tblPr?.getElementsByTagName('w:tblInd')[0];
    if (tblInd && tblInd.getAttribute('w:type') !== 'nil') {
      const ind = Number(tblInd.getAttribute('w:w') ?? 0);
      if (ind > 0) tableStyle += `margin-left:${(ind / TW).toFixed(0)}px;`;
    }
    // Border: model per-sisi ala Word. tblBorders mendeklarasikan garis
    // tepi (top/left/bottom/right) & garis dalam (insideH/insideV); tiap
    // deklarasi bisa nil/none (tanpa garis), single, atau double + sz/colour.
    // tcBorders pada sel menimpa tabel. Tanpa tblBorders → default garis
    // tipis di semua sel (perilaku lama untuk tabel polos).
    const bordersEl = tblPr?.getElementsByTagName('w:tblBorders')[0];
    const readSide = (el: Element | null | undefined): string | null => {
      if (!el) return null;
      const val = el.getAttribute('w:val');
      if (val === 'nil' || val === 'none') return 'none';
      const sz = Number(el.getAttribute('w:sz') ?? 4);
      const px = Math.max(1, Math.round((sz / 8) * (96 / 72)));
      const color = el.getAttribute('w:color');
      const c = color && color !== 'auto' ? `#${color}` : 'var(--doc-rule)';
      return val === 'double' ? `${Math.max(3, px)}px double ${c}` : `${px}px solid ${c}`;
    };
    const tblB = bordersEl
      ? {
          top: readSide(bordersEl.getElementsByTagName('w:top')[0]),
          left: readSide(bordersEl.getElementsByTagName('w:left')[0]),
          bottom: readSide(bordersEl.getElementsByTagName('w:bottom')[0]),
          right: readSide(bordersEl.getElementsByTagName('w:right')[0]),
          insideH: readSide(bordersEl.getElementsByTagName('w:insideH')[0]),
          insideV: readSide(bordersEl.getElementsByTagName('w:insideV')[0]),
        }
      : null;
    // Lebar kolom dari tblGrid.
    const grid = tbl.getElementsByTagName('w:tblGrid')[0];
    const cols = grid ? Array.from(grid.getElementsByTagName('w:gridCol')) : [];
    const colgroup = cols.length
      ? `<colgroup>${cols
          .map((c) => {
            const w = Number(c.getAttribute('w:w'));
            return Number.isFinite(w) && w > 0
              ? `<col style="width:${(w / TW).toFixed(0)}px">`
              : '<col>';
          })
          .join('')}</colgroup>`
      : '';

    interface CellInfo {
      html: string;
      colspan: number;
      rowSpan: number;
      skip: boolean; // vMerge continue → digabung ke sel atas
      vmergeStart: boolean;
      colStart: number;
      style: string;
    }
    const trs = Array.from(tbl.getElementsByTagName('w:tr'));
    const totalCols = Math.max(
      cols.length,
      ...trs.map((tr) =>
        Array.from(tr.getElementsByTagName('w:tc')).reduce(
          (sum, tc) =>
            sum + (Number(tc.getElementsByTagName('w:tcPr')[0]?.getElementsByTagName('w:gridSpan')[0]?.getAttribute('w:val') ?? 1) || 1),
          0
        )
      ),
      1
    );
    const rowInfos: CellInfo[][] = [];
    for (const [rIdx, tr] of trs.entries()) {
      const tcs = Array.from(tr.getElementsByTagName('w:tc'));
      const cells: CellInfo[] = [];
      let colStart = 0;
      for (const tc of tcs) {
        const tcPr = tc.getElementsByTagName('w:tcPr')[0];
        const span =
          Number(tcPr?.getElementsByTagName('w:gridSpan')[0]?.getAttribute('w:val') ?? 1) || 1;
        const vm = tcPr?.getElementsByTagName('w:vMerge')[0];
        const vmVal = vm ? vm.getAttribute('w:val') || 'continue' : null;
        let cellContent = '';
        for (const p of Array.from(tc.getElementsByTagName('w:p'))) {
          cellContent += await paraHtml(p, true, ctx);
        }
        // Border per-sisi sel: tcBorders menimpa deklarasi tabel; sisi dalam
        // pakai insideH/insideV, sisi tepi pakai sisi tabelnya.
        const tcB = tcPr?.getElementsByTagName('w:tcBorders')[0];
        const edge = (side: 'top' | 'bottom' | 'left' | 'right'): string => {
          const tcDecl = tcB ? readSide(tcB.getElementsByTagName(`w:${side}`)[0]) : null;
          if (tcB && tcDecl !== null) return tcDecl;
          if (!tblB) return '1px solid var(--doc-rule)';
          const isEdge =
            (side === 'top' && rIdx === 0) ||
            (side === 'bottom' && rIdx === trs.length - 1) ||
            (side === 'left' && colStart === 0) ||
            (side === 'right' && colStart + span >= totalCols);
          const decl =
            side === 'top'
              ? isEdge ? tblB.top : tblB.insideH
              : side === 'bottom'
                ? isEdge ? tblB.bottom : tblB.insideH
                : side === 'left'
                  ? isEdge ? tblB.left : tblB.insideV
                  : isEdge ? tblB.right : tblB.insideV;
          if (decl === null) return '1px solid var(--doc-rule)';
          return decl;
        };
        let cellStyle =
          `border-top:${edge('top')};border-right:${edge('right')};` +
          `border-bottom:${edge('bottom')};border-left:${edge('left')};` +
          'padding:2px 6px;vertical-align:top;';
        // Lebar sel (dxa/pct) — menimpa lebar kolom bila ada.
        const tcW = tcPr?.getElementsByTagName('w:tcW')[0];
        const tcWType = tcW?.getAttribute('w:type');
        const tcWVal = Number(tcW?.getAttribute('w:w') ?? NaN);
        if (tcWType === 'dxa' && Number.isFinite(tcWVal) && tcWVal > 0) {
          cellStyle = `width:${(tcWVal / TW).toFixed(0)}px;` + cellStyle;
        } else if (tcWType === 'pct' && Number.isFinite(tcWVal) && tcWVal > 0) {
          cellStyle = `width:${(tcWVal / 50).toFixed(1)}%;` + cellStyle;
        }
        // Shading sel (warna latar) — abaikan fill auto.
        const fill = tcPr?.getElementsByTagName('w:shd')[0]?.getAttribute('w:fill');
        if (fill && fill !== 'auto' && fill !== 'FFFFFF') {
          cellStyle += `background:#${fill};`;
        }
        // Padding sel kustom (tcMar, twips).
        const tcMar = tcPr?.getElementsByTagName('w:tcMar')[0];
        if (tcMar) {
          const m = (tag: string) =>
            twToPx(tcMar.getElementsByTagName(`w:${tag}`)[0]?.getAttribute('w:w'), -1);
          const t = m('top'), b = m('bottom'), l = m('left'), r = m('right');
          if (t >= 0 || b >= 0 || l >= 0 || r >= 0) {
            cellStyle += `padding:${(t >= 0 ? t : 2).toFixed(0)}px ${(r >= 0 ? r : 6).toFixed(0)}px ${(b >= 0 ? b : 2).toFixed(0)}px ${(l >= 0 ? l : 6).toFixed(0)}px;`;
          }
        }
        const vAlign = tcPr?.getElementsByTagName('w:vAlign')[0]?.getAttribute('w:val');
        // PENTING: OOXML "center" → CSS "middle". `vertical-align:center`
        // BUKAN nilai CSS yang valid — Chrome membuangnya (fallback top),
        // tapi Firefox menerimanya dan menggeser isi sel ke bawah sampai
        // keluar dari baris tabel (konten header menimpa isi halaman).
        if (vAlign === 'center' || vAlign === 'bottom') {
          cellStyle += `vertical-align:${vAlign === 'center' ? 'middle' : vAlign};`;
        }
        cells.push({
          html: cellContent,
          colspan: span,
          rowSpan: 1,
          skip: vmVal === 'continue',
          vmergeStart: vmVal === 'restart',
          colStart,
          style: cellStyle,
        });
        colStart += span;
      }
      rowInfos.push(cells);
    }
    // vMerge: hitung rowspan sel yang jadi titik gabung (restart).
    for (let r = 0; r < rowInfos.length; r++) {
      for (const c of rowInfos[r] ?? []) {
        if (!c.vmergeStart) continue;
        let span = 1;
        for (let rr = r + 1; rr < rowInfos.length; rr++) {
          const cont = (rowInfos[rr] ?? []).find(
            (x) => x.skip && x.colStart === c.colStart
          );
          if (!cont) break;
          span++;
        }
        c.rowSpan = span;
      }
    }
    let rows = '';
    for (const cells of rowInfos) {
      let row = '';
      for (const c of cells) {
        if (c.skip) continue;
        row += `<td${c.style ? ` style="${c.style}"` : ''}${c.colspan > 1 ? ` colspan="${c.colspan}"` : ''}${c.rowSpan > 1 ? ` rowspan="${c.rowSpan}"` : ''}>${c.html}</td>`;
      }
      rows += `<tr>${row}</tr>`;
    }
    return `<table style="${tableStyle}">${colgroup}${rows}</table>`;
  }

  // ---- header & footer ----
  // Direferensikan sectPr via headerReference/footerReference. Word punya 3
  // varian: default (halaman biasa), first (halaman pertama, hanya aktif
  // bila w:titlePg), even (halaman genap). Kembalikan semuanya + flag
  // titlePg supaya panel bisa memilih header per halaman.
  function partRefs(type: 'header' | 'footer'): Record<string, string> {
    const out: Record<string, string> = {};
    for (const ref of Array.from(sectPr?.getElementsByTagName(`w:${type}Reference`) ?? [])) {
      const t = ref.getAttribute('w:type') ?? 'default';
      const rid = ref.getAttribute('r:id');
      const target = rid ? docRelsAll.get(rid) : undefined;
      if (target) out[t] = target;
    }
    return out;
  }

  async function partHtml(name: string | null): Promise<string> {
    if (!name) return '';
    const xmlFile = zip.file(`word/${name}`);
    if (!xmlFile) return '';
    // Rels milik part itu sendiri — rId gambar di header menunjuk ke sana.
    const ctx: PartCtx = { rels: new Map(), media: new Map() };
    const relsFile = zip.file(`word/_rels/${name}.rels`);
    if (relsFile) {
      const rd = new DOMParser().parseFromString(await relsFile.async('string'), 'application/xml');
      for (const rel of Array.from(rd.getElementsByTagName('Relationship'))) {
        const id = rel.getAttribute('Id');
        const target = rel.getAttribute('Target');
        if (id && target) ctx.rels.set(id, target.replace(/^\//, ''));
      }
    }
    const partDoc = new DOMParser().parseFromString(await xmlFile.async('string'), 'application/xml');
    const root = partDoc.documentElement; // w:hdr / w:ftr
    const out: string[] = [];
    const renderChild = async (child: Element): Promise<void> => {
      if (child.nodeName === 'w:p') out.push(await paraHtml(child, false, ctx));
      else if (child.nodeName === 'w:tbl') out.push(await tableHtml(child, ctx));
    };
    for (const child of Array.from(root.childNodes)) {
      if (child.nodeName === 'w:sdt') {
        // Word sering membungkus header/footer dalam structured document tag.
        const content = (child as Element).getElementsByTagName('w:sdtContent')[0];
        if (content) {
          for (const c of Array.from(content.childNodes)) await renderChild(c as Element);
        }
      } else {
        await renderChild(child as Element);
      }
    }
    return out.join('');
  }

  const titlePg = Boolean(sectPr?.getElementsByTagName('w:titlePg')[0]);
  const hRefs = partRefs('header');
  const fRefs = partRefs('footer');
  const hf: DocHf = {
    header: await partHtml(hRefs.default ?? null),
    footer: await partHtml(fRefs.default ?? null),
    // Varian halaman pertama hanya relevan saat titlePg aktif; tanpa itu
    // semua halaman memakai varian default.
    firstHeader: titlePg ? await partHtml(hRefs.first ?? null) : null,
    firstFooter: titlePg ? await partHtml(fRefs.first ?? null) : null,
    titlePg,
  };

  // ---- isi body: w:p dan w:tbl secara berurutan ----
  const parts: string[] = [];
  if (body) {
    for (const child of Array.from(body.childNodes)) {
      if (child.nodeName === 'w:p') parts.push(await paraHtml(child as Element));
      else if (child.nodeName === 'w:tbl') parts.push(await tableHtml(child as Element));
    }
  }

  return { html: parts.join('\n'), style, hf };
}
