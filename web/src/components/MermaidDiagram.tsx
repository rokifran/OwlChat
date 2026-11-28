import { useEffect, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';

// Default style flowchart ala OwlChat: soft, satu warna per jenis shape,
// panah netral tegas. Diterapkan otomatis bila kode belum punya classDef.
export function applyDefaultFlowchartStyle(code: string): string {
  const trimmed = code.trim();
  if (!/^(flowchart|graph)\b/m.test(trimmed)) return code;
  if (/^\s*classDef\s/m.test(trimmed)) return code; // sudah distyle → hormati

  const groups = {
    owlStart: [] as string[],
    owlIo: [] as string[],
    owlDecision: [] as string[],
    owlProcess: [] as string[],
  };

  for (const line of trimmed.split('\n')) {
    if (/^\s*(classDef|class|linkStyle|subgraph)/.test(line)) continue;
    // Char-walk: kenali id+shape, lalu LOMPATI isi label — sehingga teks
    // seperti "Tukar A[j] dan A[j+1]" tidak salah terbaca sebagai node A.
    const closeMap: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
    let i = 0;
    while (i <= line.length) {
      const m = /^[A-Za-z0-9_]+/.exec(line.slice(i));
      if (!m) {
        i++;
        continue;
      }
      const id = m[0];
      const open = line[i + id.length];
      const close = open ? closeMap[open] : undefined;
      if (!open || !close) {
        i += id.length;
        continue;
      }
      // scan label seimbang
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
      if (depth !== 0) {
        i += id.length;
        continue;
      }
      // klasifikasi shape
      let group: keyof typeof groups | null = null;
      if (open === '(' && inner.trimStart().startsWith('[')) group = 'owlStart';
      else if (open === '[' && /^[\\/]/.test(inner.trimStart())) group = 'owlIo';
      else if (open === '{') group = 'owlDecision';
      else if (open === '[') group = 'owlProcess';
      if (group && !groups[group]!.includes(id)) groups[group]!.push(id);
      i = j + 1; // lompati seluruh label — jangan pindai isinya
    }
  }

  return [
    trimmed, '',
    'classDef owlStart fill:#C8E6C9,stroke:#388E3C,color:#1B5E20,stroke-width:2px',
    'classDef owlIo fill:#FFECB3,stroke:#F9A825,color:#5D4037,stroke-width:2px',
    'classDef owlProcess fill:#BBDEFB,stroke:#1E88E5,color:#0D47A1,stroke-width:2px',
    'classDef owlDecision fill:#F8BBD0,stroke:#D81B60,color:#880E4F,stroke-width:2px',
    ...(groups.owlStart.length ? [`class ${groups.owlStart.join(',')} owlStart`] : []),
    ...(groups.owlIo.length ? [`class ${groups.owlIo.join(',')} owlIo`] : []),
    ...(groups.owlDecision.length ? [`class ${groups.owlDecision.join(',')} owlDecision`] : []),
    ...(groups.owlProcess.length ? [`class ${groups.owlProcess.join(',')} owlProcess`] : []),
    'linkStyle default stroke:#455A64,stroke-width:2.5px',
  ].join('\n');
}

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

export default function MermaidDiagram({
  code,
  className,
  onSvg,
}: {
  code: string;
  className?: string;
  onSvg?: (svg: SVGSVGElement) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const theme = useThemeSafe();
  const onSvgRef = useRef(onSvg);
  onSvgRef.current = onSvg;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mermaid = (await import('mermaid')).default;
      // Default style diterapkan dulu; lalu dua percobaan: langsung & tersanitasi.
      const styled = applyDefaultFlowchartStyle(code);
      const attempts = [styled, sanitizeMermaid(styled), code];
      for (let attempt = 0; attempt < attempts.length; attempt++) {
        const id = `mermaid-${Date.now()}-${seq++}`;
        try {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            suppressErrorRendering: true, // jangan sisipkan div error mermaid ke DOM
            // look classic + htmlLabels:false → label dirender sebagai
            // <text> SVG asli (portabel ke Inkscape/Gwenview), bukan
            // foreignObject HTML yang hanya terbaca di browser.
            look: 'classic',
            htmlLabels: false,
            flowchart: { htmlLabels: false },
            theme: theme === 'dark' ? 'dark' : 'default',
          });
          const { svg } = await mermaid.render(id, attempts[attempt]!.trim());
          if (cancelled) return;
          if (ref.current) {
            ref.current.innerHTML = svg;
            const el = ref.current.querySelector('svg');
            if (el) onSvgRef.current?.(el as SVGSVGElement);
          }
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
        <p>
          <TriangleAlert size={14} aria-hidden="true" style={{ verticalAlign: '-2px' }} /> Diagram
          mermaid gagal dirender: {error}
        </p>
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
