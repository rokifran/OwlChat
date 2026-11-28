import type { ReactNode } from 'react';
import MermaidDiagram from './MermaidDiagram';

// Markdown ringan: heading, list, code block/inline, bold, italic, link,
// blockquote, horizontal rule. Render sebagai elemen React (bukan innerHTML).
export function inline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(`[^`]+`)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${i++}`;
    if (tok.startsWith('**')) nodes.push(<strong key={key}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) nodes.push(<code key={key} className="md-code">{tok.slice(1, -1)}</code>);
    else if (tok.startsWith('[')) {
      const label = tok.slice(1, tok.indexOf(']'));
      const url = m[5] ?? '';
      nodes.push(
        <a key={key} className="msg-cite" href={url} target="_blank" rel="noreferrer">
          {label}
        </a>
      );
    } else nodes.push(<em key={key}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export default function Markdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let list: ReactNode[] = [];
  let listOrdered = false;
  let code: string[] | null = null;
  let codeLang = '';
  let quote: string[] = [];
  let para: string[] = [];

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
  const flushAll = (key: string) => {
    flushPara(key);
    flushList(key);
    flushQuote(key);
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
        if (lang === 'mermaid') {
          // Diagram dirender langsung (mermaid.js), bukan sebagai kode.
          blocks.push(<MermaidDiagram key={key} code={body} />);
        } else {
          blocks.push(
            <pre key={key} className="md-pre">
              <code>{body}</code>
            </pre>
          );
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
    flushList(key);
    flushQuote(key);
    para.push(line);
  }
  flushAll('end');
  if (code !== null && code.length) {
    const codeLines = code as string[];
    if (codeLang === 'mermaid') {
      blocks.push(<MermaidDiagram key="end-code" code={codeLines.join('\n')} />);
    } else {
      blocks.push(
        <pre key="end-code" className="md-pre">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
    }
  }
  return <>{blocks}</>;
}
