import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

// Render halaman PDF ke canvas (ala viewer dokumen) — tampilan kertas putih
// berurutan, zoom via lebar tampilan. Dipakai menggantikan iframe agar
// pratinjau selalu ter-render tanpa bergantung plugin PDF browser.
export default function PdfCanvas({
  buf,
  zoom,
  maxPages = 30,
  onPageWidth,
}: {
  buf: ArrayBuffer;
  zoom: number;
  maxPages?: number;
  onPageWidth?: (px: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    setLoading(true);
    setError(null);
    container.textContent = '';

    (async () => {
      try {
        const pdf = await pdfjsLib.getDocument({ data: buf.slice(0) }).promise;
        const n = Math.min(pdf.numPages, maxPages);
        const renderScale = 1.5; // resolusi render agar teks tajam saat di-zoom
        for (let i = 1; i <= n; i++) {
          if (cancelled) return;
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: renderScale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = 'pdf-page';
          canvas.style.width = `${viewport.width / renderScale}px`;
          await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
          if (cancelled) return;
          container.appendChild(canvas);
          if (i === 1) onPageWidth?.(viewport.width / renderScale);
        }
        setLoading(false);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [buf, maxPages]);

  return (
    <>
      {error && <p className="preview-error">{error}</p>}
      {loading && <p className="preview-loading">Memuat PDF…</p>}
      <div ref={containerRef} className="pdf-pages" style={{ width: `${100 / zoom}%` }} />
    </>
  );
}
