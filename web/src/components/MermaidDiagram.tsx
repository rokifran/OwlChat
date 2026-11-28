import { useEffect, useRef, useState } from 'react';

// Sanitizer untuk kode mermaid yang gagal parse: bersihkan label yang
// mengandung karakter terlarang ([ ] ( ) { } | ; ') dan bungkus dengan kutip.
export function sanitizeMermaid(code: string): string {
  const BAD = /[[\]{}|;'"]/;
  const lines = code.split('\n').map((line) => {
    // hanya proses baris yang tampak seperti definisi node/edge
    if (!/[A-Za-z0-9_][[{([]/.test(line) || line.trim().startsWith('```')) return line;
    let out = '';
    let i = 0;
    while (i < line.length) {
      const ch = line[i]!;
      const m = /^[A-Za-z0-9_]+/.exec(line.slice(i));
      const id = m?.[0];
      const open = id ? line[i + id.length] : undefined;
      const close = open === '[' ? ']' : open === '(' ? ')' : open === '{' ? '}' : undefined;
      if (id && close && line[i + id.length + 1] !== undefined) {
        // scan isi label sampai close seimbang
        let depth = 1;
        let j = i + id.length + 1;
        let inner = '';
        while (j < line.length && depth > 0) {
          const c = line[j]!;
          if (c === open) depth++;
          else if (c === close) {
            depth--;
            if (depth === 0) break;
          }
          inner += c;
          j++;
        }
        if (depth === 0 && BAD.test(inner)) {
          const cleaned = inner.replace(/[[\]{}|;']/g, '').replace(/"/g, "'");
          out += `${id}["${cleaned.trim()}"]`;
          i = j + 1;
          continue;
        }
        out += line.slice(i, j === i ? i + id.length + 1 : j + 1);
        i = j === i ? i + id.length + 1 : j + 1;
        continue;
      }
      out += ch;
      i++;
    }
    return out;
  });
  return lines.join('\n');
}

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
      const mermaid = (await import('mermaid')).default;
      const attempts = [code, sanitizeMermaid(code)];
      for (let attempt = 0; attempt < attempts.length; attempt++) {
        const id = `mermaid-${Date.now()}-${seq++}`;
        try {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            suppressErrorRendering: true, // jangan sisipkan div error mermaid ke DOM
            theme: theme === 'dark' ? 'dark' : 'default',
          });
          const { svg } = await mermaid.render(id, attempts[attempt]!.trim());
          if (cancelled) return;
          if (ref.current) ref.current.innerHTML = svg;
          setError(null);
          return;
        } catch (e) {
          // mermaid meninggalkan elemen error (id berawalan 'd') — bersihkan
          document.getElementById(`d${id}`)?.remove();
          if (attempt === attempts.length - 1 && !cancelled) {
            setError(e instanceof Error ? e.message : String(e));
          }
        }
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
