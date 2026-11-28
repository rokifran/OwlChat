import { useEffect, useRef, useState } from 'react';
import { useChat } from '../contexts/ChatContext';
import './chat.css';

// Render konten dengan sitasi [n] menjadi link bila ada sumber dari tool pencarian_web.
function MessageContent({
  content,
  sources,
}: {
  content: string;
  sources: { no: number; url: string; judul: string }[];
}) {
  const map = new Map(sources.map((s) => [s.no, s]));
  const parts = content.split(/(\[\d+\])/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[(\d+)\]$/);
        if (m) {
          const src = map.get(Number(m[1]));
          if (src?.url) {
            return (
              <a
                key={i}
                className="msg-cite"
                href={src.url}
                target="_blank"
                rel="noreferrer"
                title={src.judul ?? src.url}
              >
                [{m[1]}]
              </a>
            );
          }
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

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
    <div className="msg-usage">
      {toolCalls?.map((t, i) => (
        <span key={i} className="msg-tool">
          🔧 {t.tool} {t.summary}
        </span>
      ))}      {model && <span className="msg-model">{model}</span>}
      {inTok != null && outTok != null && (
        <span>
          {inTok} tok in · {outTok} tok out
        </span>
      )}
    </div>
  );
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
  } = useChat();
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, stream.streamContent]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content || stream.streaming) return;
    setInput('');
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
            <div aria-hidden="true">🦉</div>
            <p>Apa yang bisa dibantu hari ini?</p>
          </div>
        )}
        {messages.map((m) => {
          const sources = (m.toolCalls ?? []).flatMap((t) => t.sources ?? []);
          return (
            <div key={m.id} className={`msg msg-${m.role}`}>
              <div className="msg-bubble">
                {m.role === 'assistant' && sources.length > 0 ? (
                  <MessageContent content={m.content} sources={sources} />
                ) : (
                  m.content
                )}
              </div>
              {m.role === 'assistant' && (
                <UsageFooter model={m.model} usage={m.usage} toolCalls={m.toolCalls} />
              )}
            </div>
          );
        })}
        {stream.streaming && (
          <div className="msg msg-assistant">
            <div className="msg-bubble">
              {stream.streamContent || <span className="msg-typing">…</span>}
            </div>
            {stream.streamModel && <span className="msg-model">{stream.streamModel}</span>}
          </div>
        )}
      </div>
      <form className="chat-inputbar" onSubmit={onSubmit}>
        {pendingFiles.length > 0 && (
          <div className="chat-files">
            {pendingFiles.map((f) => (
              <span key={f.id} className="chat-file-chip">
                {f.name}
                <button type="button" aria-label={`Hapus ${f.name}`} onClick={() => removePendingFile(f.id)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="chat-inputrow">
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
            📎
          </button>
          <textarea
            className="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void onSubmit(e);
              }
            }}
            placeholder="Tulis pesan…"
            rows={1}
          />
          <button className="chat-send" disabled={!input.trim() || stream.streaming}>
            Kirim
          </button>
        </div>
      </form>
    </main>
  );
}
