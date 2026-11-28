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

export async function docxToHtml(buf: ArrayBuffer): Promise<{
  html: string;
  style: DocPageStyle;
}> {
  const zip = await JSZip.loadAsync(buf);
  const docXml = zip.file('word/document.xml')?.async('string');
  const stylesXml = zip.file('word/styles.xml')?.async('string');
  const relsXml = zip.file('word/_rels/document.xml.rels')?.async('string');
  if (!docXml) throw new Error('document.xml tidak ada');
  const doc = new DOMParser().parseFromString(await docXml, 'application/xml');
  const styles = stylesXml ? new DOMParser().parseFromString(await stylesXml, 'application/xml') : null;
  const rels = relsXml ? new DOMParser().parseFromString(await relsXml, 'application/xml') : null;

  // ---- rels: rId → target media ----
  const relMap = new Map<string, string>();
  if (rels) {
    for (const rel of Array.from(rels.getElementsByTagName('Relationship'))) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target && target.includes('media/')) relMap.set(id, target.replace(/^\//, ''));
    }
  }

  // ---- data URI cache per target media ----
  const dataUri = new Map<string, string>();
  const mediaUri = async (target: string): Promise<string> => {
    const cached = dataUri.get(target);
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
    dataUri.set(target, uri);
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
      else if (node.nodeName === 'w:br') text += '<br>';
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
  async function runImages(r: Element): Promise<string[]> {
    const out: string[] = [];
    for (const d of Array.from(r.getElementsByTagName('w:drawing'))) {
      const extent = d.getElementsByTagName('wp:extent')[0];
      const blip = d.getElementsByTagName('a:blip')[0];
      const rid = blip?.getAttribute('r:embed');
      const target = rid ? relMap.get(rid) : undefined;
      if (!target) continue;
      const uri = await mediaUri(target);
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
  async function paraHtml(p: Element, inTableCell = false): Promise<string> {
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
        content += (await runImages(child as Element)).join('');
      } else if (child.nodeName === 'w:hyperlink') {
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
    if (isList && !inTableCell) content = `•&nbsp;&nbsp;${content}`;
    return `<p style="${css}">${content}</p>`;
  }

  // ---- tabel ----
  async function tableHtml(tbl: Element): Promise<string> {
    let rows = '';
    for (const tr of Array.from(tbl.getElementsByTagName('w:tr'))) {
      let cells = '';
      for (const tc of Array.from(tr.getElementsByTagName('w:tc'))) {
        let cellContent = '';
        for (const p of Array.from(tc.getElementsByTagName('w:p'))) {
          cellContent += await paraHtml(p, true);
        }
        cells += `<td style="border:1px solid var(--doc-rule);padding:2px 6px;vertical-align:top">${cellContent}</td>`;
      }
      rows += `<tr>${cells}</tr>`;
    }
    return `<table style="border-collapse:collapse;margin:6px 0">${rows}</table>`;
  }

  // ---- isi body: w:p dan w:tbl secara berurutan ----
  const parts: string[] = [];
  if (body) {
    for (const child of Array.from(body.childNodes)) {
      if (child.nodeName === 'w:p') parts.push(await paraHtml(child as Element));
      else if (child.nodeName === 'w:tbl') parts.push(await tableHtml(child as Element));
    }
  }

  return { html: parts.join('\n'), style };
}
