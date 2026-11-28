import { useEffect, useRef, useState } from 'react';
import { useChat } from '../contexts/ChatContext';
import './chat.css';

function UsageFooter({
  model,
  usage,
  toolCalls,
}: {
  model: string | null;
  usage: { prompt_tokens?: number; completion_tokens?: number } | null;
  toolCalls?: { tool: string; summary: string }[] | null;
}) {
  void toolCalls;
  if (!model && !usage) return null;
  const inTok = usage?.prompt_tokens ?? null;
  const outTok = usage?.completion_tokens ?? null;
  return (
    <div className="msg-meta">
      {model && <span className="msg-model">{model}</span>}
      {inTok != null && outTok != null && (
        <span>
          {inTok} tok in · {outTok} tok out
        </span>
      )}
    </div>
  );
}

// Markdown ringan: heading, list, code block/inline, bold, italic, link.
// Render sebagai elemen React (bukan innerHTML) supaya aman.
function inline(text: string, keyBase: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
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
      const url = m[4] ?? m[5] ?? '';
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

function Markdown({ text, sources }: { text: string; sources: { no: number; url: string }[] }) {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let list: React.ReactNode[] = [];
  let code: string[] | null = null;
  let para: string[] = [];

  const flushPara = (key: string) => {
    if (para.length) {
      blocks.push(<p key={key}>{inline(para.join(' '), key)}</p>);
      para = [];
    }
  };
  const flushList = (key: string) => {
    if (list.length) {
      blocks.push(<ul key={key}>{list}</ul>);
      list = [];
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]!;
    const key = `b${idx}`;
    if (line.trim().startsWith('```')) {
      if (code === null) {
        flushPara(key);
        flushList(key);
        code = [];
      } else {
        blocks.push(
          <pre key={key} className="md-pre">
            <code>{code.join('\n')}</code>
          </pre>
        );
        code = null;
      }
      continue;
    }
    if (code !== null) {
      (code as string[]).push(line);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    if (h) {
      flushPara(key);
      flushList(key);
      blocks.push(<h3 key={key} className="md-heading">{inline(h[2] ?? '', key)}</h3>);
      continue;
    }
    const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
    if (li) {
      flushPara(key);
      list.push(<li key={key}>{inline(li[1] ?? '', key)}</li>);
      continue;
    }
    if (!line.trim()) {
      flushPara(key);
      flushList(key);
      continue;
    }
    flushList(key);
    para.push(line);
  }
  flushPara('end-p');
  flushList('end-l');
  if (code !== null && code.length) {
    const codeLines = code as string[];
    blocks.push(
      <pre key="end-code" className="md-pre">
        <code>{codeLines.join('\n')}</code>
      </pre>
    );
  }
  void sources;
  return <>{blocks}</>;
}

// Sitasi [n] menjadi link bila ada sumber dari tool pencarian_web.
function MessageContent({
  content,
  sources,
}: {
  content: string;
  sources: { no: number; url: string; judul: string }[];
}) {
  const map = new Map(sources.map((s) => [s.no, s]));
  // Sitasi [n] langsung jadi link di dalam markdown.
  const withLinks = content.replace(/\[(\d+)\]/g, (all, n) => {
    const src = map.get(Number(n));
    return src?.url ? `[${n}](${src.url})` : all;
  });
  return <Markdown text={withLinks} sources={sources} />;
}

export default function ChatArea({ onOpenMenu }: { onOpenMenu: () => void }) {
  const {
    messages,
    stream,
    send,
    activeChatId,
    models,
    model,
    setModel,
    quotaWarning,
    quotaBlocked,
    dismissQuotaWarning,
    pendingFiles,
    addFiles,
    removePendingFile,
    setPreviewFile,
  } = useChat();
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, stream.streamContent]);

  // Textarea tumbuh otomatis mengikuti isi (maks ~10 baris).
  function autoGrow(el: HTMLTextAreaElement) {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content || stream.streaming) return;
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    await send(content);
  }

  return (
    <main className="chat">
      <header className="chat-top">
        <button className="chat-menu" aria-label="Buka menu" onClick={onOpenMenu}>
          ☰
        </button>
        <select
          className="chat-model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          aria-label="Model"
        >
          {models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </header>
      {quotaBlocked && (
        <div className="chat-banner chat-banner-blocked" role="alert">
          <span>🚫 {quotaBlocked}</span>
          <button onClick={() => window.location.assign('#')}>Lihat pemakaian</button>
        </div>
      )}
      {quotaWarning && !quotaBlocked && (
        <div className="chat-banner chat-banner-warning" role="status">
          <span>⚠️ Pemakaian mendekati batas ({quotaWarning})</span>
          <button onClick={dismissQuotaWarning} aria-label="Tutup peringatan">
            ×
          </button>
        </div>
      )}
      <div className="chat-scroll" ref={scrollRef}>
        {!activeChatId && messages.length === 0 && !stream.streaming && (
          <div className="chat-empty">
            <div className="chat-empty-logo" aria-hidden="true">
              🦉
            </div>
            <h2 className="chat-empty-title">Ada yang bisa dibantu?</h2>
            <p className="chat-empty-sub">
              Tanyakan apa saja, atau lampirkan PDF/DOCX/Excel untuk diolah.
            </p>
          </div>
        )}
        {messages.map((m) => {
          const sources = (m.toolCalls ?? []).flatMap((t) => t.sources ?? []);
          return (
            <div key={m.id} className={`msg msg-${m.role}`}>
              {m.files && m.files.length > 0 && (
                <div className="msg-files">
                  {m.files.map((f) => (
                    <button
                      key={f.id}
                      className="msg-file"
                      title={`Buka pratinjau ${f.name}`}
                      onClick={() => setPreviewFile(f)}
                    >
                      <span aria-hidden="true" className="msg-file-icon">
                        {f.name.toLowerCase().endsWith('.pdf')
                          ? '📕'
                          : f.name.toLowerCase().endsWith('.xlsx')
                            ? '📗'
                            : f.name.toLowerCase().endsWith('.md')
                              ? '📘'
                              : '📄'}
                      </span>
                      {f.name}
                    </button>
                  ))}
                </div>
              )}
              {m.role === 'user' ? (
                <div className="msg-user-text">{m.content}</div>
              ) : (
                <>
                  <div className="msg-assistant-text md">
                    {sources.length > 0 ? (
                      <MessageContent content={m.content} sources={sources} />
                    ) : (
                      <Markdown text={m.content.replace(/\[\[file:[^\]]+\]\]/g, '')} sources={[]} />
                    )}
                  </div>
                  <UsageFooter model={m.model} usage={m.usage} toolCalls={m.toolCalls} />
                </>
              )}
            </div>
          );
        })}
        {stream.streaming && (
          <div className="msg msg-assistant">
            <div className="msg-assistant-text">
              {stream.streamContent || <span className="msg-caret" aria-hidden="true" />}
              {stream.streamContent && <span className="msg-caret" aria-hidden="true" />}
            </div>
          </div>
        )}
      </div>
      <form className="chat-inputbar" onSubmit={onSubmit}>
        {pendingFiles.length > 0 && (
          <div className="chat-files">
            {pendingFiles.map((f) => (
              <span key={f.id} className="chat-file-chip">
                {f.name}
                <button
                  type="button"
                  aria-label={`Hapus ${f.name}`}
                  onClick={() => removePendingFile(f.id)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="chat-inputbox">
          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept=".pdf,.docx,.xlsx,.md,.txt"
            multiple
            onChange={(e) => {
              if (e.target.files?.length) void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="chat-attach"
            title="Lampirkan file"
            aria-label="Lampirkan file"
            onClick={() => fileInputRef.current?.click()}
          >
            ＋
          </button>
          <textarea
            ref={textareaRef}
            className="chat-input"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              autoGrow(e.target);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void onSubmit(e);
              }
            }}
            placeholder="Tulis pesan…"
            rows={1}
          />
          <button
            className="chat-send"
            disabled={!input.trim() || stream.streaming}
            aria-label="Kirim"
          >
            ↑
          </button>
        </div>
        <p className="chat-hint">OwlChat bisa keliru — periksa informasi penting.</p>
      </form>
    </main>
  );
}
