import { useEffect, useRef, useState } from 'react';
import { useChat } from '../contexts/ChatContext';
import './chat.css';

function UsageFooter({
  model,
  usage,
}: {
  model: string | null;
  usage: { prompt_tokens?: number; completion_tokens?: number } | null;
}) {
  if (!model && !usage) return null;
  const inTok = usage?.prompt_tokens ?? null;
  const outTok = usage?.completion_tokens ?? null;
  return (
    <div className="msg-usage">
      {model && <span className="msg-model">{model}</span>}
      {inTok != null && outTok != null && (
        <span>
          {inTok} tok in · {outTok} tok out
        </span>
      )}
    </div>
  );
}

export default function ChatArea({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { messages, stream, send, activeChatId, models, model, setModel, quotaWarning, quotaBlocked, dismissQuotaWarning } = useChat();
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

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
        {messages.map((m) => (
          <div key={m.id} className={`msg msg-${m.role}`}>
            <div className="msg-bubble">{m.content}</div>
            {m.role === 'assistant' && <UsageFooter model={m.model} usage={m.usage} />}
          </div>
        ))}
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
      </form>
    </main>
  );
}
