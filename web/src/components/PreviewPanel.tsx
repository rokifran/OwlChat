import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image as ImageIcon, PenTool, FileText, FileType, File } from 'lucide-react';
import { renderAsync } from 'pele/lazy';
import { docxToHtml, type DocPageStyle, type DocHf } from './docxRender';
import PdfCanvas from './PdfCanvas';
import Markdown from './Markdown';
import MermaidDiagram, { applyDefaultFlowchartStyle } from './MermaidDiagram';
import { useLang } from '../contexts/LanguageContext';
import './preview.css';

export interface PreviewFile {
  id: number;
  name: string;
  mime?: string;
}

async function toTable(file: PreviewFile): Promise<string[][]> {
  const XLSX = await import('xlsx');
  const r = await fetch(`/api/files/${file.id}/content`);
  const buf = await r.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]!]!;
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false }) as string[][];
}

const ZOOM_MIN = 0.4;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.2;

export default function PreviewPanel({
  file,
  onClose,
}: {
  file: PreviewFile | null;
  onClose: () => void;
}) {
  const [html, setHtml] = useState<string | null>(null);
  const { t } = useLang();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [docStyle, setDocStyle] = useState<DocPageStyle | null>(null);
  const [pdfBuf, setPdfBuf] = useState<ArrayBuffer | null>(null);

  // Lebar panel — bisa ditarik penggunanya, dipersist di localStorage.
  const PREVIEW_MIN = 320;
  const PREVIEW_DEFAULT = 440;
  // Maks: 50% viewport DAN maks 960px absolut — chat (kolom 48rem) tetap
  // terbaca di layar besar maupun ultrawide.
  const maxPreviewWidth = () =>
    Math.max(PREVIEW_MIN, Math.min(Math.round(window.innerWidth * 0.5), 960));
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem('owlchat_preview_width'));
    if (saved < PREVIEW_MIN) return PREVIEW_DEFAULT;
    return Math.min(saved, maxPreviewWidth());
  });
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);

  const onResizeStart = (e: React.PointerEvent) => {
    dragRef.current = { startX: e.clientX, startW: width };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onResizeMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const max = maxPreviewWidth();
    setWidth(Math.min(max, Math.max(PREVIEW_MIN, d.startW + (d.startX - e.clientX))));
  };
  const onResizeEnd = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    // Hitung lebar final dari posisi terakhir — state `width` di closure
    // bisa basi karena React belum re-render saat pointerup.
    const max = maxPreviewWidth();
    const final = Math.min(max, Math.max(PREVIEW_MIN, d.startW + (d.startX - e.clientX)));
    setWidth(final);
    localStorage.setItem('owlchat_preview_width', String(final));
  };
  const onResizeReset = () => {
    setWidth(PREVIEW_DEFAULT);
    localStorage.setItem('owlchat_preview_width', String(PREVIEW_DEFAULT));
  };
  const [mdText, setMdText] = useState<string | null>(null);
  const [svgSrc, setSvgSrc] = useState<string | null>(null);
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  // Header/footer docx per varian + hasil pemaginan halaman (html per halaman).
  const [hf, setHf] = useState<DocHf | null>(null);
  const [pages, setPages] = useState<string[] | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHtml(null);
    setRows(null);
    setError(null);
    setZoom(1);
    setDocStyle(null);
    setPdfBuf(null);
    setMdText(null);
    setSvgSrc(null);
    setImgSrc(null);
    setHf(null);
    setPages(null);
    setMenuOpen(false);
    if (!file) return;
    const ext = file.name.toLowerCase().split('.').pop() ?? '';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) {
      // Gambar raster (mis. hasil ekstrak_gambar dari PDF) → object URL.
      let url: string | null = null;
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.blob())
        .then((b) => {
          url = URL.createObjectURL(b);
          setImgSrc(url);
        })
        .catch((e) => setError(String(e)));
      return () => {
        if (url) URL.revokeObjectURL(url);
      };
    }
    if (ext === 'pdf') {
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.arrayBuffer())
        .then(setPdfBuf)
        .catch((e) => setError(String(e)));
    } else if (ext === 'docx') {
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.arrayBuffer())
        .then(async (buf) => {
          const { html: h, style, hf: hfData } = await docxToHtml(buf);
          setHtml(h);
          setDocStyle(style);
          setHf(hfData);
        })
        .catch((e) => setError(String(e)));
    } else if (ext === 'xlsx') {
      toTable(file).then(setRows).catch((e) => setError(String(e)));
    } else if (ext === 'md') {
      // Markdown dirender (ala Obsidian), bukan teks mentah.
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.text())
        .then((t) => setMdText(t))
        .catch((e) => setError(String(e)));
    } else if (ext === 'mmd' || ext === 'mermaid') {
      // File diagram mermaid → dirender sebagai diagram.
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.text())
        .then((t) => setMdText(t))
        .catch((e) => setError(String(e)));
    } else if (ext === 'svg') {
      // SVG (hasil D2) → data URI; <img> menskalakan viewBox dengan benar.
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.text())
        .then((t) => {
          setSvgSrc(`data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(t)))}`);
        })
        .catch((e) => setError(String(e)));
    } else if (ext === 'txt') {
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.text())
        .then((t) => setHtml(`<pre>${t.replace(/</g, '&lt;')}</pre>`))
        .catch((e) => setError(String(e)));
    } else {
      setError(t('prev.noPreview'));
    }
  }, [file, t]);

  // Zoom awal fit-width untuk docx (ukuran kertas dari sectPr). Untuk PDF,
  // fit-width dihitung PdfCanvas setelah halaman pertama terbaca (onPageWidth).
  const ext = file?.name.toLowerCase().split('.').pop() ?? '';
  useEffect(() => {
    if (!file || ext !== 'docx') return;
    const body = bodyRef.current;
    if (!body) return;
    const paperW = docStyle?.pageW ?? 794;
    const fit = Math.min(1, Math.max(ZOOM_MIN, (body.clientWidth - 2 * 16) / paperW));
    setZoom(+fit.toFixed(2));
  }, [file, ext, html, docStyle]);

  // ---- Pemaginan docx ----
  // Ukur tinggi blok isi secara nyata di DOM offscreen, lalu pecah menjadi
  // halaman-halaman (tinggi area isi = pageH − margin atas − margin bawah).
  // Diperlukan agar header varian "first" (titlePg) tampil hanya di halaman
  // pertama dan header default tampil mulai halaman berikutnya — persis
  // seperti Word/LibreOffice. Page break eksplisit dihormati.
  useLayoutEffect(() => {
    if (ext !== 'docx' || !html || !docStyle) return;
    const contentW = docStyle.pageW - docStyle.marginLeft - docStyle.marginRight;
    const bodyAreaH = Math.max(
      100,
      docStyle.pageH - docStyle.marginTop - docStyle.marginBottom
    );
    const holder = document.createElement('div');
    holder.style.cssText =
      `position:absolute;left:-99999px;top:0;width:${contentW}px;` +
      `font-family:${docStyle.fontFamily};font-size:${docStyle.fontSizePt}pt;` +
      'line-height:normal;';
    holder.innerHTML = html;
    document.body.appendChild(holder);
    try {
      const blocks = Array.from(holder.children) as HTMLElement[];
      const result: string[] = [];
      let cur: string[] = [];
      let used = 0;
      const flush = () => {
        if (cur.length) {
          result.push(cur.join(''));
          cur = [];
          used = 0;
        }
      };
      for (const b of blocks) {
        const cs = window.getComputedStyle(b);
        const h =
          b.offsetHeight + parseFloat(cs.marginTop || '0') + parseFloat(cs.marginBottom || '0');
        const breakBefore = b.hasAttribute('data-break-before');
        if (cur.length && (breakBefore || used + h > bodyAreaH)) flush();
        cur.push(b.outerHTML);
        used += h;
        // Page break eksplisit di tengah blok → potong setelah blok ini.
        if (b.querySelector('.docx-br-page')) flush();
      }
      flush();
      setPages(result.length ? result : [html]);
    } catch {
      setPages([html]);
    } finally {
      holder.remove();
    }
  }, [ext, html, docStyle, file?.id]);

  // ---- Kompensasi tinggi transform scale ----
  // transform:scale() hanya mengubah visual, BUKAN layout box. Tanpa
  // kompensasi, saat zoom-out container tetap setinggi aslinya (muncul ruang
  // kosong antar halaman) dan saat zoom-in halaman berikut menumpuk. Set
  // tinggi container = tinggi asli × zoom agar jarak antar halaman konstan.
  useLayoutEffect(() => {
    if (ext !== 'docx') return;
    const scalers = bodyRef.current?.querySelectorAll<HTMLElement>('.preview-scaler');
    scalers?.forEach((sc) => {
      const page = sc.firstElementChild as HTMLElement | null;
      if (page) sc.style.height = `${Math.round(page.offsetHeight * zoom)}px`;
    });
  }, [ext, zoom, pages, html]);

  const isDoc = ext === 'docx' || ext === 'pdf';
  const isDiagram = ext === 'mmd' || ext === 'mermaid';
  const [svgEl, setSvgEl] = useState<SVGSVGElement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  function triggerDownload(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function svgMarkup(): string | null {
    if (!svgEl) return null;
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    const vb = svgEl.viewBox.baseVal;
    const w = vb.width || svgEl.clientWidth || 800;
    const h = vb.height || svgEl.clientHeight || 600;
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    // Mermaid menyimpan warna di blok <style> CSS — viewer eksternal
    // (Gwenview/QtSvg) tidak mendukungnya. Inline-kan ke atribut elemen.
    const styleEl = clone.querySelector('style');
    if (styleEl) {
      const css = styleEl.textContent ?? '';
      for (const rule of css.split('}')) {
        const [sel, body] = rule.split('{');
        if (!sel || !body) continue;
        for (const selector of sel.split(',')) {
          const target = selector.trim();
          if (!target) continue;
          let elements: Element[];
          try {
            elements = Array.from(clone.querySelectorAll(target));
          } catch {
            continue; // selector pseudo-class dsb.
          }
          for (const el of elements) {
            for (const decl of body.split(';')) {
              const idx = decl.indexOf(':');
              if (idx < 0) continue;
              const prop = decl.slice(0, idx).trim();
              const value = decl.slice(idx + 1).replace(/!important/g, '').trim();
              // hanya properti presentasi yang dipahami semua viewer
              if (['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-family', 'font-size', 'font-weight', 'text-anchor'].includes(prop) && value) {
                el.setAttribute(prop, value);
              }
            }
          }
        }
      }
      styleEl.remove();
    }
    // Buang !important dari atribut style inline (invalid di beberapa parser).
    for (const el of Array.from(clone.querySelectorAll('[style]'))) {
      const s = el.getAttribute('style') ?? '';
      if (s.includes('!important')) el.setAttribute('style', s.replace(/\s*!important/g, ''));
    }
    // Sisa foreignObject (label HTML) → ganti dengan <text> SVG asli.
    const NS = 'http://www.w3.org/2000/svg';
    for (const fo of Array.from(clone.querySelectorAll('foreignObject'))) {
      const div = fo.querySelector('div');
      const w = Number(fo.getAttribute('width') ?? 0);
      const h = Number(fo.getAttribute('height') ?? 0);
      const raw = (div?.innerHTML ?? '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      const colorMatch = (div?.getAttribute('style') ?? '').match(/color:\s*([^;!]+)/);
      const parentG = fo.parentElement;
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', String(w / 2));
      t.setAttribute('y', String(h / 2 + 5));
      t.setAttribute('text-anchor', 'middle');
      if (colorMatch?.[1]) t.setAttribute('fill', colorMatch[1].trim());
      const fam = parentG?.getAttribute('font-family');
      if (fam) t.setAttribute('font-family', fam);
      const lines = raw.split('\n').filter((l) => l.trim());
      lines.forEach((l, i) => {
        const tspan = document.createElementNS(NS, 'tspan');
        tspan.setAttribute('x', String(w / 2));
        tspan.setAttribute('dy', i === 0 ? '0' : '1.2em');
        tspan.textContent = l.trim();
        t.appendChild(tspan);
      });
      fo.replaceWith(t);
    }
    return new XMLSerializer().serializeToString(clone);
  }

  // Resolve var(--pele-*) / alias var(--_x) pada SVG Pele menjadi nilai literal
  // agar portabel ke viewer apa pun (Gwenview/QtSvg, Inkscape, Word). Ekspor
  // mengikuti tema aktif user saat ini (panel preview memakai tema itu).
  function resolveCssVars(el: SVGSVGElement): void {
    const computed = getComputedStyle(document.documentElement);

    // Resolver dengan peta alias root svg (--_x → var(--pele-y,#hex)).
    function resolve(value: string, rootMap: Record<string, string>): string {
      let out = value;
      for (let i = 0; i < 5 && out.includes('var('); i++) {
        out = out.replace(/var\((--[^),]+)(?:,([^)]*))?\)/g, (m, name: string, fb: string | undefined) => {
          if (rootMap[name]) return rootMap[name];
          if (name === '--font-sans') return FONTS.sans;
          if (name === '--font-mono') return FONTS.mono;
          const v = computed.getPropertyValue(name).trim();
          if (v) return v;
          return fb !== undefined ? fb.trim() : m;
        });
      }
      return out;
    }

    const apply = (e: Element, rootMap: Record<string, string>) => {
      const st = e.getAttribute('style');
      if (st && st.includes('var(')) {
        const parts: string[] = [];
        for (const p of st.split(';').filter(Boolean)) {
          const idx = p.indexOf(':');
          if (idx < 0) continue;
          const prop = p.slice(0, idx).trim();
          const value = p.slice(idx + 1).replace(/!important/g, '').trim();
          const resolved = resolve(value, rootMap);
          if (resolved.includes('var(')) continue; // tak terresolve → buang properti
          parts.push(`${prop}:${resolved}`);
        }
        if (parts.length) e.setAttribute('style', parts.join(';'));
        else e.removeAttribute('style');
      }
      for (const attr of ['fill', 'stroke', 'color', 'font-family', 'font-weight', 'rx', 'stroke-width', 'stroke-dasharray']) {
        const v = e.getAttribute(attr);
        if (v && v.includes('var(')) {
          const resolved = resolve(v, rootMap);
          if (!resolved.includes('var(')) e.setAttribute(attr, resolved);
        }
      }
    };

    // root svg: mapping alias --_x:var(--pele-y,#hex) + properti var(--_x) →
    // konsultasikan mapping sendiri sebelum computed style.
    const rootMap: Record<string, string> = {};
    for (const p of (el.getAttribute('style') ?? '').split(';').filter(Boolean)) {
      const idx = p.indexOf(':');
      if (idx < 0) continue;
      rootMap[p.slice(0, idx).trim()] = p.slice(idx + 1).trim();
    }
    apply(el, rootMap);
    for (const e2 of Array.from(el.querySelectorAll('*'))) apply(e2, rootMap);
  }

  const FONTS = {
    sans: getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'sans-serif',
    mono: getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim() || 'monospace',
  };

  // Ekspor diagram: render ulang via pele, lalu inline semua warna CSS
  // variables ke nilai literal agar portabel ke viewer apa pun.
  // renderAsync dipakai (bukan render sync) agar lazy entry tidak perlu
  // load diagram type dulu — hasil 1 SVG string sama.
  async function exportDiagramSvgString(): Promise<string | null> {
    if (!file || !mdText) return null;
    const { svg } = await renderAsync(applyDefaultFlowchartStyle(mdText), {
      idPrefix: 'export-',
      responsive: false, // ukuran tetap dari width/height natural
      fontFamily: 'var(--font-sans)',
      fontFamilyMono: 'var(--font-mono)',
    });
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const el = doc.documentElement as unknown as SVGSVGElement;
    // ukuran eksplisit dari viewBox
    const vb = el.viewBox.baseVal;
    el.setAttribute('width', String(vb.width || 800));
    el.setAttribute('height', String(vb.height || 600));
    resolveCssVars(el);
    // buang atribut class (tanpa CSS engine pun tetap benar)
    for (const e2 of Array.from(el.querySelectorAll('[class]'))) {
      e2.removeAttribute('class');
    }
    // Kertas putih eksplisit — tanpa transparansi agar viewer apa pun
    // (Gwenview dll) tidak menampilkannya gelap.
    const NS = 'http://www.w3.org/2000/svg';
    const bg = doc.createElementNS(NS, 'rect');
    bg.setAttribute('x', '0');
    bg.setAttribute('y', '0');
    bg.setAttribute('width', '100%');
    bg.setAttribute('height', '100%');
    bg.setAttribute('fill', '#ffffff');
    el.insertBefore(bg, el.firstChild);
    return new XMLSerializer().serializeToString(el);
  }

  async function downloadSvg(): Promise<void> {
    if (!file) return;
    const xml = isDiagram
      ? await exportDiagramSvgString()
      : svgMarkup();
    if (!xml) return;
    triggerDownload(
      new Blob([xml], { type: 'image/svg+xml' }),
      file.name.replace(/\.\w+$/, '') + '.svg'
    );
  }

  async function downloadPng(): Promise<void> {
    if (!file) return;
    const xml = isDiagram
      ? await exportDiagramSvgString()
      : svgMarkup();
    if (!xml) return;
    const url = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(xml)))}`;
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('gagal memuat SVG'));
      img.src = url;
    });
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (blob) triggerDownload(blob, file.name.replace(/\.\w+$/, '') + '.png');
  }

  async function convertAndDownload(to: 'pdf' | 'docx'): Promise<void> {
    if (!file) return;
    setBusy(t('prev.convert', { fmt: to.toUpperCase() }));
    try {
      const r = await fetch(`/api/files/${file.id}/convert?to=${to}`, { method: 'POST' });
      const d = (await r.json()) as { file?: PreviewFile; error?: string };
      if (!r.ok || !d.file) throw new Error(d.error ?? t('prev.convFail'));
      // unduh hasil konversi
      const a = document.createElement('a');
      a.href = `/api/files/${d.file.id}/download`;
      a.download = d.file.name;
      a.click();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  if (!file) return null;

  return (
    <aside className="preview" style={{ width }}>
      <div
        className="preview-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('prev.resizeAria')}
        title={t('prev.resizeTitle')}
        onPointerDown={onResizeStart}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeEnd}
        onPointerCancel={onResizeEnd}
        onDoubleClick={onResizeReset}
      />
      <header className="preview-head">
        <span className="preview-name" title={file.name}>
          {file.name}
        </span>
        <div className="preview-actions">
          {error === null && (
            <div className="preview-zoom" role="group" aria-label={t('prev.zoomGroup')}>
              <button
                className="preview-btn"
                aria-label={t('prev.zoomOut')}
                disabled={zoom <= ZOOM_MIN}
                onClick={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))}
              >
                −
              </button>
              <button
                className="preview-zoom-value"
                title={t('prev.zoomReset')}
                onClick={() => setZoom(1)}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                className="preview-btn"
                aria-label={t('prev.zoomIn')}
                disabled={zoom >= ZOOM_MAX}
                onClick={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))}
              >
                +
              </button>
            </div>
          )}
          <div className="preview-download">
            <button
              className="preview-btn"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              disabled={Boolean(busy)}
              title={busy ?? t('prev.pickFormat')}
              onClick={() => setMenuOpen((o) => !o)}
            >
              {busy ?? t('prev.download')}
            </button>
            {menuOpen && (
              <div className="preview-menu" role="menu">
                {isDiagram && (
                  <>
                    <button role="menuitem" disabled={!svgEl} onClick={() => { setMenuOpen(false); void downloadPng(); }}>
                      <ImageIcon className="icon" size={15} aria-hidden="true" /> {t('prev.png')}
                    </button>
                    <button role="menuitem" disabled={!svgEl} onClick={() => { setMenuOpen(false); void downloadSvg(); }}>
                      <PenTool className="icon" size={15} aria-hidden="true" /> {t('prev.svg')}
                    </button>
                  </>
                )}
                {ext === 'docx' && (
                  <>
                    <a role="menuitem" href={`/api/files/${file.id}/download`} download={file.name} onClick={() => setMenuOpen(false)}>
                      <FileText className="icon" size={15} aria-hidden="true" /> {t('prev.docx')}
                    </a>
                    <button role="menuitem" onClick={() => { setMenuOpen(false); void convertAndDownload('pdf'); }}>
                      <FileType className="icon" size={15} aria-hidden="true" /> {t('prev.pdfConv')}
                    </button>
                  </>
                )}
                {ext === 'pdf' && (
                  <>
                    <a role="menuitem" href={`/api/files/${file.id}/download`} download={file.name} onClick={() => setMenuOpen(false)}>
                      <FileType className="icon" size={15} aria-hidden="true" /> {t('prev.pdf')}
                    </a>
                    <button role="menuitem" onClick={() => { setMenuOpen(false); void convertAndDownload('docx'); }}>
                      <FileText className="icon" size={15} aria-hidden="true" /> {t('prev.docxConv')}
                    </button>
                  </>
                )}
                {!isDiagram && ext !== 'docx' && ext !== 'pdf' && (
                  <a role="menuitem" href={`/api/files/${file.id}/download`} download={file.name} onClick={() => setMenuOpen(false)}>
                    <File className="icon" size={15} aria-hidden="true" /> {file.name}
                  </a>
                )}
              </div>
            )}
          </div>
          <button className="preview-btn" aria-label={t('prev.close')} onClick={onClose}>
            ×
          </button>
        </div>
      </header>
      <div ref={bodyRef} className={`preview-body${isDoc ? ' preview-paper-bg' : ''}`}>
        {error && <p className="preview-error">{error}</p>}
        {!error && ext === 'pdf' && pdfBuf && (
          <PdfCanvas
            key={file.id}
            buf={pdfBuf}
            zoom={zoom}
            onPageWidth={(px) => {
              // fit-width berdasarkan lebar halaman PDF asli
              const body = bodyRef.current;
              if (body && px > 0) {
                const fit = Math.min(1, Math.max(ZOOM_MIN, (body.clientWidth - 2 * 16) / px));
                setZoom(+fit.toFixed(2));
              }
            }}
          />
        )}
        {!error && html !== null && (
          <>
            {(pages ?? [html]).map((body, i) => {
              // Header/footer per halaman: titlePg → halaman pertama pakai
              // varian "first" (bisa kosong = tanpa header), halaman lain
              // pakai varian default.
              const pageHeader = hf
                ? i === 0 && hf.titlePg
                  ? hf.firstHeader
                  : hf.header
                : null;
              const pageFooter = hf
                ? i === 0 && hf.titlePg
                  ? hf.firstFooter
                  : hf.footer
                : null;
              return (
                <div
                  key={i}
                  className="preview-scaler"
                  style={{ transform: `scale(${zoom})`, width: `${100 / zoom}%` }}
                >
                  <div
                    className={`preview-page${docStyle ? ' preview-page-docx' : ''}`}
                    style={
                      docStyle
                        ? {
                            width: docStyle.pageW,
                            minHeight: docStyle.pageH,
                            // Dengan header: margin atas TIDAK jadi padding
                            // halaman — header mulai dari jarak w:header
                            // dari tepi (ala Word), body mulai minimal di
                            // margin atas lewat min-height kontainer header.
                            padding: pageHeader
                              ? `0 ${docStyle.marginRight}px ${docStyle.marginBottom}px ${docStyle.marginLeft}px`
                              : `${docStyle.marginTop}px ${docStyle.marginRight}px ${docStyle.marginBottom}px ${docStyle.marginLeft}px`,
                            fontFamily: docStyle.fontFamily,
                            fontSize: `${docStyle.fontSizePt}pt`,
                          }
                        : undefined
                    }
                  >
                    {pageHeader ? (
                      <div
                        className="preview-hf preview-hf-top"
                        style={{ minHeight: `${docStyle?.marginTop ?? 96}px` }}
                      >
                        <div
                          style={{ paddingTop: `${docStyle?.headerDist ?? 48}px` }}
                          dangerouslySetInnerHTML={{ __html: pageHeader }}
                        />
                      </div>
                    ) : null}
                    <div className="preview-doc" dangerouslySetInnerHTML={{ __html: body }} />
                    {pageFooter ? (
                      <div
                        className="preview-hf preview-hf-bottom"
                        style={{ paddingBottom: `${docStyle?.footerDist ?? 48}px` }}
                        dangerouslySetInnerHTML={{ __html: pageFooter }}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </>
        )}
        {!error && rows !== null && (
          <div className="preview-scaler" style={{ transform: `scale(${zoom})` }}>
            <table className="preview-table">
              <tbody>
                {rows.slice(0, 200).map((row, i) => (
                  <tr key={i}>
                    {row.map((cell, j) => (
                      <td key={j}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!error && mdText !== null && (
          // Mermaid/MD: transform murni — svg responsif akan mengecil bila
          // width container dikurangi, sehingga zoom harus via scale saja.
          <div className="preview-scaler" style={{ transform: `scale(${zoom})` }}>
            <div className={isDiagram ? 'preview-mmd' : 'preview-md'}>
              {isDiagram ? (
                <MermaidDiagram code={mdText} onSvg={setSvgEl} />
              ) : (
                <Markdown text={mdText} />
              )}
            </div>
          </div>
        )}
        {!error && ext === 'svg' && svgSrc !== null && (
          <div className="preview-scaler" style={{ transform: `scale(${zoom})`, width: `${100 / zoom}%` }}>
            <img className="preview-svg" src={svgSrc} alt={file.name} />
          </div>
        )}
        {!error && imgSrc !== null && ext !== 'svg' && (
          <div className="preview-scaler" style={{ transform: `scale(${zoom})`, width: `${100 / zoom}%` }}>
            <img className="preview-svg" src={imgSrc} alt={file.name} />
          </div>
        )}
        {!error && html === null && rows === null && mdText === null && svgSrc === null && imgSrc === null && ext !== 'pdf' && (
          <p className="preview-loading">{t('loading')}</p>
        )}
      </div>
    </aside>
  );
}
