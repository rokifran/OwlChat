import { useEffect, useRef, useState } from 'react';

// Render kode Mermaid menjadi SVG langsung di browser (ala GitHub/Notion).
// Gagal parse → tampilkan kode mentah dengan pesan error.
let seq = 0;

export default function MermaidDiagram({ code, className }: { code: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const theme = useThemeSafe();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: theme === 'dark' ? 'dark' : 'default',
        });
        const id = `mermaid-${Date.now()}-${seq++}`;
        const { svg } = await mermaid.render(id, code.trim());
        if (cancelled) return;
        if (ref.current) ref.current.innerHTML = svg;
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, theme]);

  if (error) {
    return (
      <div className={`mermaid-error${className ? ` ${className}` : ''}`}>
        <p>⚠️ Diagram mermaid gagal dirender: {error}</p>
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className={`mermaid-diagram${className ? ` ${className}` : ''}`}
      role="img"
      aria-label="Diagram"
    />
  );
}

function useThemeSafe(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const el = document.documentElement;
    const saved = localStorage.getItem('owlchat_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return el.dataset.theme === 'dark' ? 'dark' : 'light';
  });
  useEffect(() => {
    const el = document.documentElement;
    const update = () =>
      setTheme((el.dataset.theme as 'light' | 'dark') ?? 'light');
    const observer = new MutationObserver(update);
    observer.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
