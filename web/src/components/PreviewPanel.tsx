import { useEffect, useState } from 'react';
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
    const mammoth = (await import('mammoth/mammoth.browser')) as unknown as {
      convertToHtml: (o: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
    };
    const buf = await r.arrayBuffer();
    const { value } = await mammoth.convertToHtml({ arrayBuffer: buf });
    return value;
  }
  throw new Error('Format pratinjau tidak didukung');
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
      <div className={`preview-body${isDoc ? ' preview-paper-bg' : ''}`}>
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
