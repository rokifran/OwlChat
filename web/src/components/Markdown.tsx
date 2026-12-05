import type { ReactNode } from 'react';
import CodeBlock from './CodeBlock';
import MermaidDiagram from './MermaidDiagram';

// Markdown ringan: heading, list, code block/inline, bold, italic, link,
// URL mentah, blockquote, horizontal rule. Render sebagai elemen React
// (bukan innerHTML).
export function inline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Kelompok terakhir menangkap URL mentah (tidak dalam [label](url) /
  // backtick) agar semua link di jawaban bisa diklik.
  // Bold: isi boleh memuat `\*` (asterisk ter-escape, mis. "A\*") — parser
  // baris ini tidak tahu escape, jadi unescape saat render.
  const re =
    /(\*\*(?:[^*]|\*(?!\*))+\*\*)|(\*[^*\s][^*]*\*)|(`[^`]+`)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))|(https?:\/\/[^\s<>[\]]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  // URL mentah sering diakhiri tanda baca kalimat — jangan ikut jadi link.
  // Kurung tutup hanya dipotong bila tidak seimbang dengan kurung buka.
  const trimUrl = (u: string): string => {
    let s = u.replace(/[.,;:!?'"*]+$/, '');
    while (/[)\]}]$/.test(s)) {
      const close = s.endsWith(')') ? ')' : s.endsWith(']') ? ']' : '}';
      const open = close === ')' ? '(' : close === ']' ? '[' : '{';
      const opens = (s.match(new RegExp('\\' + open, 'g')) ?? []).length;
      const closes = (s.match(new RegExp('\\' + close, 'g')) ?? []).length;
      if (opens >= closes) break; // seimbang — bagian dari URL
      s = s.slice(0, -1);
    }
    return s;
  };
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${i++}`;
    if (tok.startsWith('**')) nodes.push(<strong key={key}>{tok.slice(2, -2).replace(/\\\*/g, '*')}</strong>);
    else if (tok.startsWith('`')) nodes.push(<code key={key} className="md-code">{tok.slice(1, -1)}</code>);
    else if (tok.startsWith('[')) {
      const label = tok.slice(1, tok.indexOf(']'));
      const url = m[5] ?? '';
      nodes.push(
        <a key={key} className="msg-cite" href={url} target="_blank" rel="noreferrer">
          {label}
        </a>
      );
    } else {
      // URL mentah: potong tanda baca di ekor, sisanya tetap teks biasa.
      const raw = tok;
      const url = trimUrl(raw);
      const tail = raw.slice(url.length);
      nodes.push(
        <a key={key} className="msg-link" href={url} target="_blank" rel="noreferrer">
          {url}
        </a>
      );
      if (tail) nodes.push(tail);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export default function Markdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let list: ReactNode[] = [];
  let listOrdered = false;
  let code: string[] | null = null;
  let codeLang = '';
  let quote: string[] = [];
  let para: string[] = [];
  let table: string[] | null = null;

  const flushPara = (key: string) => {
    if (para.length) {
      blocks.push(<p key={key}>{inline(para.join(' '), key)}</p>);
      para = [];
    }
  };
  const flushList = (key: string) => {
    if (list.length) {
      blocks.push(
        listOrdered ? <ol key={key}>{list}</ol> : <ul key={key}>{list}</ul>
      );
      list = [];
    }
  };
  const flushQuote = (key: string) => {
    if (quote.length) {
      blocks.push(<blockquote key={key}>{inline(quote.join(' '), key)}</blockquote>);
      quote = [];
    }
  };
  const isTableSep = (l: string) =>
    /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(l);
  const flushTable = (key: string) => {
    if (!table || table.length < 2) {
      // Bukan tabel valid (tanpa baris pemisah) — kembalikan sebagai paragraf.
      if (table) for (const l of table) para.push(l);
      table = null;
      flushPara(key);
      return;
    }
    const cells = (row: string) =>
      row
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        // Pipe yang di-escape \| bukan pembatas kolom.
        .replace(/\\\|/g, '\uE000')
        .split('|')
        .map((c) => c.trim().replace(/\uE000/g, '|'));
    const header = cells(table[0]!);
    const sep = cells(table[1]!);
    const align = sep.map((s) =>
      s.startsWith(':') && s.endsWith(':') ? 'center' : s.endsWith(':') ? 'right' : 'left'
    );
    const rows = table.slice(2).map(cells);
    table = null;
    blocks.push(
      <div key={key} className="md-table-wrap">
        <table className="md-table">
          <thead>
            <tr>
              {header.map((h, i) => (
                <th key={i} style={{ textAlign: align[i] ?? 'left' }}>
                  {inline(h, `${key}-h${i}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri}>
                {header.map((_, ci) => (
                  <td key={ci} style={{ textAlign: align[ci] ?? 'left' }}>
                    {inline(r[ci] ?? '', `${key}-r${ri}c${ci}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };
  const flushAll = (key: string) => {
    flushPara(key);
    flushList(key);
    flushQuote(key);
    flushTable(key);
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]!;
    const key = `b${idx}`;
    if (line.trim().startsWith('```')) {
      if (code === null) {
        flushAll(key);
        code = [];
        codeLang = line.trim().slice(3).toLowerCase();
      } else {
        const lang = codeLang;
        const body = (code as string[]).join('\n');
        if (lang === 'mermaid' && body.trim()) {
          // Diagram dirender langsung (mermaid.js), bukan sebagai kode.
          blocks.push(<MermaidDiagram key={key} code={body} />);
        } else {
          blocks.push(<CodeBlock key={key} code={body} lang={lang} />);
        }
        code = null;
        codeLang = '';
      }
      continue;
    }
    if (code !== null) {
      (code as string[]).push(line);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    if (h) {
      flushAll(key);
      const level = (h[1] ?? '').length;
      blocks.push(
        <h3 key={key} className="md-heading" style={{ fontSize: `${1.35 - level * 0.13}em` }}>
          {inline(h[2] ?? '', key)}
        </h3>
      );
      continue;
    }
    const quoteLine = line.match(/^>\s?(.*)/);
    if (quoteLine) {
      flushPara(key);
      flushList(key);
      flushTable(key);
      quote.push(quoteLine[1] ?? '');
      continue;
    }
    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      flushAll(key);
      blocks.push(<hr key={key} className="md-hr" />);
      continue;
    }
    const ul = line.match(/^\s*[-*•]\s+(.*)/);
    const ol = line.match(/^\s*(\d+)[.)]\s+(.*)/);
    if (ul || ol) {
      flushPara(key);
      flushQuote(key);
      flushTable(key);
      const ordered = Boolean(ol);
      if (list.length && listOrdered !== ordered) flushList(key);
      listOrdered = ordered;
      list.push(<li key={key}>{inline((ul?.[1] ?? ol?.[2]) ?? '', key)}</li>);
      continue;
    }
    if (!line.trim()) {
      flushAll(key);
      continue;
    }
    // Tabel GFM: baris `|...|` diikuti baris pemisah `|---|---|`.
    if (table !== null) {
      if (line.trim().startsWith('|')) {
        (table as string[]).push(line);
        continue;
      }
      flushTable(key);
    } else if (
      line.trim().startsWith('|') &&
      idx + 1 < lines.length &&
      isTableSep(lines[idx + 1]!)
    ) {
      flushAll(key);
      table = [line, lines[idx + 1]!];
      idx++; // separator sudah dikonsumsi
      continue;
    }
    flushList(key);
    flushQuote(key);
    para.push(line);
  }
  flushAll('end');
  if (code !== null && code.length) {
    const codeLines = code as string[];
    if (codeLang === 'mermaid' && !streaming) {
      blocks.push(<MermaidDiagram key="end-code" code={codeLines.join('\n')} />);
    } else {
      blocks.push(<CodeBlock key="end-code" code={codeLines.join('\n')} lang={codeLang} />);
    }
  }
  return <>{blocks}</>;
}
