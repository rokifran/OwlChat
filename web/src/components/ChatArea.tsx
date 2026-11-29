import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Wrench,
  Brain,
  Menu,
  Ban,
  TriangleAlert,
  FileText,
  FileSpreadsheet,
  FileCode,
  File,
  ArrowUp,
  ChevronDown,
} from 'lucide-react';
import { useChat } from '../contexts/ChatContext';
import EffortSelect from './EffortSelect';
import Markdown from './Markdown';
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
  return <Markdown text={withLinks} />;
}

// Panel "apa yang dilakukan/dipikirkan model" — collapse default, klik untuk
// expand. Dipakai di pesan tersimpan maupun saat streaming (live=true).
function ThoughtSteps({
  steps,
  thinking,
  live,
}: {
  steps: { tool: string; args?: string }[];
  thinking?: string | null;
  live?: boolean;
}) {
  if (!steps.length && !thinking && !live) return null;
  const bits: string[] = [];
  if (steps.length) bits.push(`${steps.length} tool`);
  if (thinking) bits.push('berpikir');
  const label = bits.length ? bits.join(' + ') : 'sedang bekerja';
  return (
    <details className="thought">
      <summary className="thought-summary">
        {live && <span className="thought-pulse" aria-hidden="true" />}
        <span className="thought-label">{live ? `${label}…` : label}</span>
        <span className="thought-chevron" aria-hidden="true">▾</span>
      </summary>
      <div className="thought-body">
        {steps.map((s, i) => (
          <div key={i} className="thought-step">
            <span className="thought-tool">
              <Wrench className="icon" size={13} aria-hidden="true" /> {s.tool}
            </span>
            {s.args && <code className="thought-args">{s.args}</code>}
          </div>
        ))}
        {thinking && (
          <div className="thought-thinking">
            <Brain className="icon" size={13} aria-hidden="true" /> {thinking}
          </div>
        )}
      </div>
    </details>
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
    setPreviewFile,
  } = useChat();
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // ---- Checkpoint navigasi pesan user (ala DeepSeek/Qwen) ----
  const checkpoints = useMemo(
    () => messages.filter((m) => m.role === 'user'),
    [messages]
  );
  const [activeCp, setActiveCp] = useState<number | null>(null);
  const cpRaf = useRef(0);
  // true saat user berada di dekat dasar percakapan.
  const [atBottom, setAtBottom] = useState(true);

  // Item aktif = checkpoint terakhir yang berada di/dekat atas viewport.
  const handleCpScroll = () => {
    if (cpRaf.current) return;
    cpRaf.current = requestAnimationFrame(() => {
      cpRaf.current = 0;
      const sc = scrollRef.current;
      if (!sc) return;
      const scTop = sc.getBoundingClientRect().top;
      let active: number | null = null;
      for (const m of checkpoints) {
        const el = sc.querySelector<HTMLElement>(`[data-mid="${m.id}"]`);
        if (!el) continue;
        if (el.getBoundingClientRect().top - scTop <= 140) active = m.id;
      }
      setActiveCp((prev) => (prev === active ? prev : active));
      const bottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
      setAtBottom((prev) => (prev === bottom ? prev : bottom));
    });
  };

  const scrollToBottom = () => {
    const sc = scrollRef.current;
    if (sc) sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });
  };

  const scrollToMsg = (id: number) => {
    scrollRef.current
      ?.querySelector<HTMLElement>(`[data-mid="${id}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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
          <Menu className="icon" size={18} aria-hidden="true" />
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
        <EffortSelect />
      </header>
      {quotaBlocked && (
        <div className="chat-banner chat-banner-blocked" role="alert">
          <span>
            <Ban className="icon" size={15} aria-hidden="true" /> {quotaBlocked}
          </span>
          <button onClick={() => window.location.assign('#')}>Lihat pemakaian</button>
        </div>
      )}
      {quotaWarning && !quotaBlocked && (
        <div className="chat-banner chat-banner-warning" role="status">
          <span>
            <TriangleAlert className="icon" size={15} aria-hidden="true" /> Pemakaian mendekati batas ({quotaWarning})
          </span>
          <button onClick={dismissQuotaWarning} aria-label="Tutup peringatan">
            ×
          </button>
        </div>
      )}
      <div className="chat-scroll" ref={scrollRef} onScroll={handleCpScroll}>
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
            <div key={m.id} className={`msg msg-${m.role}`} data-mid={m.id}>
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
                        {(() => {
                          const ext = f.name.toLowerCase().split('.').pop() ?? '';
                          if (ext === 'pdf') return <FileText size={14} aria-hidden="true" />;
                          if (ext === 'xlsx' || ext === 'xlsm' || ext === 'xls')
                            return <FileSpreadsheet size={14} aria-hidden="true" />;
                          if (ext === 'md' || ext === 'mmd' || ext === 'mermaid')
                            return <FileCode size={14} aria-hidden="true" />;
                          return <File size={14} aria-hidden="true" />;
                        })()}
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
                  {(m.toolCalls?.length || m.thinking) && (
                    <ThoughtSteps
                      steps={(m.toolCalls ?? []).map((t) => ({ tool: t.tool, args: t.args }))}
                      thinking={m.thinking}
                    />
                  )}
                  <div className="msg-assistant-text md">
                    {sources.length > 0 ? (
                      <MessageContent content={m.content} sources={sources} />
                    ) : (
                      <Markdown text={m.content.replace(/\[\[file:[^\]]+\]\]/g, '')} />
                    )}
                  </div>
                  {/* Hasil gambar (mis. SVG dari D2) tampil inline di chat, ala mermaid */}
                  {m.files?.filter((f) => /\.(svg|png|jpe?g|gif)$/i.test(f.name)).map((f) => (
                    <img
                      key={f.id}
                      className="msg-inline-img"
                      src={`/api/files/${f.id}/content`}
                      alt={f.name}
                      title={`Buka pratinjau ${f.name}`}
                      onClick={() => setPreviewFile(f)}
                    />
                  ))}
                  <UsageFooter model={m.model} usage={m.usage} toolCalls={m.toolCalls} />
                </>
              )}
            </div>
          );
        })}
        {stream.streaming && (
          <div className="msg msg-assistant">
            {(stream.steps.length > 0 || stream.thinking || !stream.streamContent) && (
              <ThoughtSteps steps={stream.steps} thinking={stream.thinking} live />
            )}
            {stream.streamContent && (
              <div className="msg-assistant-text md">
                {stream.streamContent}
                <span className="msg-caret" aria-hidden="true" />
              </div>
            )}
          </div>
        )}
      </div>
      {checkpoints.length >= 3 && (
        <nav className="chat-checkpoints" aria-label="Lompat ke pesan">
          {checkpoints.map((m) => (
            <button
              key={m.id}
              className={`chat-cp${m.id === activeCp ? ' active' : ''}`}
              onClick={() => scrollToMsg(m.id)}
              title={m.content}
            >
              <span className="chat-cp-text">{m.content}</span>
              <span className="chat-cp-dash" aria-hidden="true" />
            </button>
          ))}
        </nav>
      )}
      {!atBottom && (
        <button
          type="button"
          className="chat-scrollbtn"
          onClick={scrollToBottom}
          aria-label="Ke pesan terakhir"
          title="Ke pesan terakhir"
        >
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      )}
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
            <ArrowUp size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="chat-hint">OwlChat bisa keliru — periksa informasi penting.</p>
      </form>
    </main>
  );
}
