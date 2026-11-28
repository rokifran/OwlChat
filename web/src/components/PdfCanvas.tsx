import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

// Render halaman PDF ke canvas (ala viewer dokumen) — tampilan kertas putih
// berurutan. Zoom mengubah lebar tampilan canvas secara reaktif, PDF-nya
// tidak dirender ulang.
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
  const baseWidths = useRef<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Muat & render sekali per file.
  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    setLoading(true);
    setError(null);
    container.textContent = '';
    baseWidths.current = [];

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
          const baseW = viewport.width / renderScale;
          baseWidths.current.push(baseW);
          canvas.style.width = `${baseW}px`;
          await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
          if (cancelled) return;
          container.appendChild(canvas);
          if (i === 1) onPageWidth?.(baseW);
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

  // Terapkan zoom ke lebar tampilan canvas (tanpa render ulang).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const canvases = Array.from(container.querySelectorAll<HTMLCanvasElement>('canvas.pdf-page'));
    canvases.forEach((c, i) => {
      const base = baseWidths.current[i];
      if (base) c.style.width = `${base * zoom}px`;
    });
  }, [zoom, loading]);

  return (
    <>
      {error && <p className="preview-error">{error}</p>}
      {loading && <p className="preview-loading">Memuat PDF…</p>}
      <div ref={containerRef} className="pdf-pages" />
    </>
  );
}
