import { useEffect, useRef, useState } from 'react';
import './preview.css';

export interface PreviewFile {
  id: number;
  name: string;
  mime?: string;
}

async function toHtml(file: PreviewFile): Promise<string> {
  const r = await fetch(`/api/files/${file.id}/content`);
  if (!r.ok) throw new Error('Gagal memuat file');
  if (file.name.toLowerCase().endsWith('.docx')) {
    const buf = await r.arrayBuffer();
    const mammoth = (await import('mammoth/mammoth.browser')) as unknown as {
      convertToHtml: (o: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
    };
    const { value } = await mammoth.convertToHtml({ arrayBuffer: buf });
    // Mammoth tidak membawa ukuran tampilan gambar; ambil dari XML docx
    // (wp:extent, EMU → px @96dpi) agar sesuai tampilan Word/LibreOffice.
    const sizes = await docxImageExtents(buf);
    let i = 0;
    return value.replace(/<img /g, () => {
      const s = sizes[i++];
      return s ? `<img width="${s.w}" height="${s.h}" ` : '<img ';
    });
  }
  throw new Error('Format pratinjau tidak didukung');
}

// Urutan <img> pada hasil mammoth mengikuti urutan gambar di document.xml.
async function docxImageExtents(buf: ArrayBuffer): Promise<{ w: number; h: number }[]> {
  try {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) return [];
    const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? '';
    const EMU_PER_PX = 9525;
    const sizes: { w: number; h: number }[] = [];
    const drawing =
      /<wp:(?:inline|anchor)\b[\s\S]*?<\/wp:(?:inline|anchor)>/g;
    for (const m of docXml.matchAll(drawing)) {
      const block = m[0];
      const ext = block.match(/<wp:extent cx="(\d+)" cy="(\d+)"/);
      const blip = block.match(/r:embed="(rId\d+)"/);
      const rid = blip?.[1];
      if (!ext || !rid) continue;
      const rel = relsXml.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`));
      // Pastikan target media benar-benar ada di zip (bukan link eksternal).
      const target = rel?.[1];
      if (!target || !zip.file(`word/${target.replace(/^\//, '')}`)) continue;
      sizes.push({
        w: Math.round(Number(ext[1]) / EMU_PER_PX),
        h: Math.round(Number(ext[2]) / EMU_PER_PX),
      });
    }
    return sizes;
  } catch {
    return []; // gagal baca ukuran → biarkan ukuran intrinsik
  }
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
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHtml(null);
    setRows(null);
    setError(null);
    setZoom(1);
    if (!file) return;
    const ext = file.name.toLowerCase().split('.').pop() ?? '';
    if (ext === 'pdf') return; // via iframe
    if (ext === 'docx') {
      toHtml(file).then(setHtml).catch((e) => setError(String(e)));
    } else if (ext === 'xlsx') {
      toTable(file).then(setRows).catch((e) => setError(String(e)));
    } else if (ext === 'md' || ext === 'txt') {
      fetch(`/api/files/${file.id}/content`)
        .then((r) => r.text())
        .then((t) => setHtml(`<pre>${t.replace(/</g, '&lt;')}</pre>`))
        .catch((e) => setError(String(e)));
    } else {
      setError('Pratinjau tidak tersedia — unduh untuk melihat.');
    }
  }, [file]);

  // Zoom awal: pas-lebar kertas ke panel (kertas A4 ≈ 794 px @96dpi).
  const isDocOrPdf = (() => {
    const ext = file?.name.toLowerCase().split('.').pop() ?? '';
    return ext === 'pdf' || ext === 'docx';
  })();
  useEffect(() => {
    if (!file || !isDocOrPdf) return;
    const body = bodyRef.current;
    if (!body) return;
    const fit = Math.min(1, Math.max(ZOOM_MIN, (body.clientWidth - 2 * 16) / 794));
    setZoom(+fit.toFixed(2));
  }, [file, isDocOrPdf, html, rows]);

  if (!file) return null;
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  const isDoc = ext === 'docx' || ext === 'pdf';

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
          <button className="preview-btn" aria-label="Tutup pratinjau" onClick={onClose}>
            ×
          </button>
        </div>
      </header>
      <div ref={bodyRef} className={`preview-body${isDoc ? ' preview-paper-bg' : ''}`}>
        {error && <p className="preview-error">{error}</p>}
        {!error && ext === 'pdf' && (
          <div className="preview-scaler" style={{ transform: `scale(${zoom})` }}>
            <iframe
              title={file.name}
              src={`/api/files/${file.id}/content`}
              className="preview-frame"
            />
          </div>
        )}
        {!error && html !== null && (
          <div
            className="preview-scaler"
            style={{ transform: `scale(${zoom})`, width: `${100 / zoom}%` }}
          >
            <div className="preview-page">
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
        {!error && html === null && rows === null && ext !== 'pdf' && (
          <p className="preview-loading">Memuat…</p>
        )}
      </div>
    </aside>
  );
}
