import { useEffect, useRef, useState } from 'react';
import { docxToHtml, type DocPageStyle } from './docxRender';
import PdfCanvas from './PdfCanvas';
import Markdown from './Markdown';
import MermaidDiagram from './MermaidDiagram';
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
  const [rows, setRows] = useState<string[][] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [docStyle, setDocStyle] = useState<DocPageStyle | null>(null);
  const [pdfBuf, setPdfBuf] = useState<ArrayBuffer | null>(null);
  const [mdText, setMdText] = useState<string | null>(null);
  const [svgSrc, setSvgSrc] = useState<string | null>(null);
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
    if (!file) return;
    const ext = file.name.toLowerCase().split('.').pop() ?? '';
    if (ext === 'pdf') {
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.arrayBuffer())
        .then(setPdfBuf)
        .catch((e) => setError(String(e)));
    } else if (ext === 'docx') {
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.arrayBuffer())
        .then(async (buf) => {
          const { html: h, style } = await docxToHtml(buf);
          setHtml(h);
          setDocStyle(style);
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
      setError('Pratinjau tidak tersedia — unduh untuk melihat.');
    }
  }, [file]);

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

  const isDoc = ext === 'docx' || ext === 'pdf';
  const isDiagram = ext === 'mmd' || ext === 'mermaid';
  const [svgEl, setSvgEl] = useState<SVGSVGElement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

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
    return new XMLSerializer().serializeToString(clone);
  }

  async function downloadSvg(): Promise<void> {
    const xml = svgMarkup();
    if (!xml || !file) return;
    triggerDownload(
      new Blob([xml], { type: 'image/svg+xml' }),
      file.name.replace(/\.\w+$/, '') + '.svg'
    );
  }

  async function downloadPng(): Promise<void> {
    const xml = svgMarkup();
    if (!xml || !file) return;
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
    setBusy(`Mengonversi ke ${to.toUpperCase()}…`);
    try {
      const r = await fetch(`/api/files/${file.id}/convert?to=${to}`, { method: 'POST' });
      const d = (await r.json()) as { file?: PreviewFile; error?: string };
      if (!r.ok || !d.file) throw new Error(d.error ?? 'Konversi gagal');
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
    <aside className="preview">
      <header className="preview-head">
        <span className="preview-name" title={file.name}>
          {file.name}
        </span>
        <div className="preview-actions">
          {error === null && (
            <div className="preview-zoom" role="group" aria-label="Zoom pratinjau">
              <button
                className="preview-btn"
                aria-label="Perkecil"
                disabled={zoom <= ZOOM_MIN}
                onClick={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))}
              >
                −
              </button>
              <button
                className="preview-zoom-value"
                title="Kembalikan ke 100%"
                onClick={() => setZoom(1)}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                className="preview-btn"
                aria-label="Perbesar"
                disabled={zoom >= ZOOM_MAX}
                onClick={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))}
              >
                +
              </button>
            </div>
          )}
          <a
            className="preview-btn"
            href={`/api/files/${file.id}/download`}
            download={file.name}
          >
            Unduh
          </a>
          {ext === 'docx' && (
            <button
              className="preview-btn"
              disabled={Boolean(busy)}
              title="Konversi ke PDF lalu unduh"
              onClick={() => void convertAndDownload('pdf')}
            >
              {busy === 'Mengonversi ke PDF…' ? '…' : 'PDF'}
            </button>
          )}
          {ext === 'pdf' && (
            <button
              className="preview-btn"
              disabled={Boolean(busy)}
              title="Konversi ke DOCX lalu unduh"
              onClick={() => void convertAndDownload('docx')}
            >
              {busy === 'Mengonversi ke DOCX…' ? '…' : 'DOCX'}
            </button>
          )}
          {isDiagram && (
            <>
              <button
                className="preview-btn"
                disabled={!svgEl}
                title="Unduh sebagai PNG"
                onClick={() => void downloadPng()}
              >
                PNG
              </button>
              <button
                className="preview-btn"
                disabled={!svgEl}
                title="Unduh sebagai SVG"
                onClick={() => void downloadSvg()}
              >
                SVG
              </button>
            </>
          )}
          <button className="preview-btn" aria-label="Tutup pratinjau" onClick={onClose}>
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
          <div
            className="preview-scaler"
            style={{ transform: `scale(${zoom})`, width: `${100 / zoom}%` }}
          >
            <div
              className="preview-page"
              style={
                docStyle
                  ? {
                      width: docStyle.pageW,
                      minHeight: docStyle.pageH,
                      padding: `${docStyle.marginTop}px ${docStyle.marginRight}px ${docStyle.marginBottom}px ${docStyle.marginLeft}px`,
                      fontFamily: docStyle.fontFamily,
                      fontSize: `${docStyle.fontSizePt}pt`,
                    }
                  : undefined
              }
            >
              <div className="preview-doc" dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          </div>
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
        {!error && html === null && rows === null && mdText === null && svgSrc === null && ext !== 'pdf' && (
          <p className="preview-loading">Memuat…</p>
        )}
      </div>
    </aside>
  );
}
