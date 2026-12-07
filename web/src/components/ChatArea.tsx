import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Wrench,
  Brain,
  Menu,
  Ban,
  TriangleAlert,
  Paperclip,
  Link2,
  Puzzle,
  Image as ImageIcon,
  FileText,
  FileSpreadsheet,
  FileCode,
  FileType,
  FileArchive,
  File,
  ArrowUp,
  Square,
  Copy,
  Check,
  ChevronDown,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  Pencil,
} from 'lucide-react';
import { useChat, EMPTY_STREAM } from '../contexts/ChatContext';
import { useLang } from '../contexts/LanguageContext';
import ModelSelect from './ModelSelect';
import EffortSelect from './EffortSelect';
import Markdown from './Markdown';
import './chat.css';
import Toast from './Toast';

// Peta ekstensi nama file → ikon lucide. Dipakai bubble .msg-file dan kartu
// composer (.chat-file-card) — sengaja satu tempat supaya tidak duplikasi.
function fileIcon(name: string, size = 14) {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (['pdf', 'json', 'txt'].includes(ext)) return <FileText size={size} aria-hidden="true" />;
  if (['xlsx', 'xlsm', 'xls', 'csv'].includes(ext)) return <FileSpreadsheet size={size} aria-hidden="true" />;
  if (['md', 'mmd', 'mermaid'].includes(ext)) return <FileCode size={size} aria-hidden="true" />;
  if (['doc', 'docx'].includes(ext)) return <FileType size={size} aria-hidden="true" />;
  if (['zip', 'gz', 'tar'].includes(ext)) return <FileArchive size={size} aria-hidden="true" />;
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext))
    return <ImageIcon size={size} aria-hidden="true" />;
  return <File size={size} aria-hidden="true" />;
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

// Tombol aksi pesan — selalu tampak (aturan 9: jangan hover-only).
function MessageActions({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);
  const { t } = useLang();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = content;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button type="button" className="msg-action" onClick={() => void copy()}>
      {copied ? (
        <>
          <Check className="icon" size={13} aria-hidden="true" /> {t('msg.copied')}
        </>
      ) : (
        <>
          <Copy className="icon" size={13} aria-hidden="true" /> {t('msg.copy')}
        </>
      )}
    </button>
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

// Pecah stream: semua sebelum newline terakhir sudah stabil (render markdown),
// sisanya baris live polos + caret.
function splitStreaming(text: string): { done: string; live: string } {
  const cut = text.lastIndexOf('\n');
  return cut === -1
    ? { done: '', live: text }
    : { done: text.slice(0, cut + 1), live: text.slice(cut + 1) };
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
  const { t } = useLang();
  if (!steps.length && !thinking && !live) return null;
  const bits: string[] = [];
  if (steps.length) bits.push(`${steps.length} tool`);
  if (thinking) bits.push(t('think.thinking'));
  const label = bits.length ? bits.join(' + ') : t('think.working');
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
    loadingChat,
    streams,
    send,
    stopStream,
    activeChatId,
    regenerate,
    editAndResend,
    quotaWarning,
    quotaBlocked,
    dismissQuotaWarning,
    pendingFiles,
    addFiles,
    setFeedback,
    removePendingFile,
    uploadError,
    dismissUploadError,
    restoreChat,
    restoreDeletedChat,
    setPreviewFile,
  } = useChat();
  // Stream chat aktif — chat lain tetap streaming di background tanpa bocor
  // ke render chat ini (T21). EMPTY_STREAM stabil → effect deps aman.
  const stream = (activeChatId != null ? streams[activeChatId] : undefined) ?? EMPTY_STREAM;
  const { t } = useLang();
  const [input, setInput] = useState('');
  // Dropzone overlay: true saat file sedang diseret di atas area chat.
  // Banner offline (T10 #2) — draf tersimpan saat submit offline, direstore saat online.
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const on = () => {
      setOffline(false);
      const draft = sessionStorage.getItem('owlchat_draft');
      if (draft) {
        setInput(draft);
        sessionStorage.removeItem('owlchat_draft');
      }
    };
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  // Dropzone overlay: true saat file sedang diseret di atas area chat.
  const [dragging, setDragging] = useState(false);
  // Lampiran tautan & pin skill dikelola di context (dipakai saat kirim).
  const chatCtx = useChat();
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // ---- Menu + (lampir file / tautan / pilih skill) ----
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusView, setPlusView] = useState<'root' | 'link' | 'skill'>('root');
  const [linkInput, setLinkInput] = useState('');
  const [skills, setSkills] = useState<{ id: number; name: string; description: string; enabled: number }[]>([]);
  const plusRef = useRef<HTMLDivElement>(null);
  const { pendingLink, addLink, removePendingLink, pinnedSkills, pendingPins, pinSkill, unpinSkill } = chatCtx;
  // Chip skill: server-pinned untuk chat tersimpan, pending untuk chat baru.
  const pinned = activeChatId ? pinnedSkills : pendingPins;

  // Muat daftar skill aktif saat menu skill dibuka.
  const openPlus = (view: 'root' | 'link' | 'skill') => {
    setPlusOpen(true);
    setPlusView(view);
    if (view === 'skill') {
      fetch('/api/skills')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { skills?: typeof skills } | null) => setSkills(d?.skills ?? []))
        .catch(() => setSkills([]));
    }
  };

  // Tutup menu saat klik di luar atau Escape.
  useEffect(() => {
    if (!plusOpen) return;
    const onDown = (e: MouseEvent) => {
      if (plusRef.current && !plusRef.current.contains(e.target as Node)) setPlusOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlusOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [plusOpen]);

  // Regenerasi (T10 #3): asisten terakhir yang tersimpan (id > 0) —
  // bubble streaming lokal (id negatif) tidak bisa diregenerasi.
  const lastAssistantId = useMemo(
    () => messages.filter((m) => m.role === 'assistant' && m.id > 0).at(-1)?.id,
    [messages]
  );
  // Edit pesan user (T10 #4): klik bubble → textarea → Simpan & kirim ulang.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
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
    const sc = scrollRef.current;
    if (!sc) return;
    sc.scrollTo({ top: sc.scrollHeight });
    setAtBottom(sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80);
  }, [messages, stream.streamContent]);

  // Textarea tumbuh otomatis mengikuti isi — batas dari token layout v2.
  function autoGrow(el: HTMLTextAreaElement) {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }

  // Gate kirim saat chat ini masih streaming — feedback terlihat, bukan senyap (T21).
  const [sendBlocked, setSendBlocked] = useState(false);
  useEffect(() => {
    if (!stream.streaming) setSendBlocked(false);
  }, [stream.streaming]);
  // Hint milik chat ini saja — pindah chat, hint reset.
  useEffect(() => setSendBlocked(false), [activeChatId]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content) return;
    if (stream.streaming) {
      // Feedback, bukan senyap. Input TIDAK di-clear — user bisa kirim ulang
      // setelah selesai atau edit dulu.
      setSendBlocked(true);
      return;
    }
    if (!navigator.onLine) {
      // Submit offline: simpan draf, jangan kirim. Direstore saat kembali online.
      sessionStorage.setItem('owlchat_draft', input);
      return;
    }
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    await send(content);
  }

  // ---- Drag & drop file ke area chat (T14) ----
  // Gate 'Files': drag teks/blok internal tidak memunculkan overlay.
  const onChatDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  };
  // contains(relatedTarget): event bubble dari anak — jangan flicker saat
  // kursor lewat elemen dalam; null (keluar window) → overlay mati.
  const onChatDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
  };
  const onChatDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
  };

  return (
    <main
      className="chat"
      onDragOver={onChatDragOver}
      onDragLeave={onChatDragLeave}
      onDrop={onChatDrop}
    >
      {dragging && (
        <div className="chat-dropzone" role="status">
          {t('chat.dropzone')}
        </div>
      )}
      <header className="chat-top">
        <button className="chat-menu" aria-label={t('chat.openMenu')} onClick={onOpenMenu}>
          <Menu className="icon" size={18} aria-hidden="true" />
        </button>
        <ModelSelect />
        <EffortSelect />
      </header>
      {quotaBlocked && (
        <div className="chat-banner chat-banner-blocked" role="alert">
          <span>
            <Ban className="icon" size={15} aria-hidden="true" /> {quotaBlocked}
          </span>
          <button onClick={() => window.location.assign('#')}>{t('chat.quotaBlockedBtn')}</button>
        </div>
      )}
      {quotaWarning && !quotaBlocked && (
        <div className="chat-banner chat-banner-warning" role="status">
          <span>
            <TriangleAlert className="icon" size={15} aria-hidden="true" /> {t('chat.quotaWarn', { detail: quotaWarning })}
          </span>
          <button onClick={dismissQuotaWarning} aria-label={t('chat.closeWarn')}>
            ×
          </button>
        </div>
      )}
      {uploadError && (
        <div className="chat-banner chat-banner-warning" role="alert">
          <span style={{ whiteSpace: 'pre-line' }}>
            <TriangleAlert className="icon" size={15} aria-hidden="true" /> {uploadError}
          </span>
          <button onClick={dismissUploadError} aria-label={t('chat.closeErr')}>
            ×
          </button>
        </div>
      )}
      {offline && (
        <div className="chat-banner chat-banner-offline" role="status">
          <span>
            <TriangleAlert className="icon" size={15} aria-hidden="true" /> {t('chat.offline')}
          </span>
        </div>
      )}
      <div
        className="chat-scroll"
        ref={scrollRef}
        onScroll={handleCpScroll}
        role="log"
        aria-live="polite"
        aria-busy={stream.streaming || undefined}
      >
        {!activeChatId && messages.length === 0 && !stream.streaming && (
          <div className="chat-empty">
            <img className="chat-empty-logo" src="/owlchat-icon.svg" alt="" aria-hidden="true" />
            <h2 className="chat-empty-title">{t('chat.emptyTitle')}</h2>
            <p className="chat-empty-sub">{t('chat.emptySub')}</p>
            <div className="chat-empty-suggest">
              {[
                t('sugg.1'),
                t('sugg.2'),
                t('sugg.3'),
                t('sugg.4'),
              ].map((s) => (
                <button
                  key={s}
                  type="button"
                  className="chat-suggest"
                  onClick={() => {
                    setInput(s);
                    textareaRef.current?.focus();
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {loadingChat && (
          <div className="chat-skel-group" aria-busy="true">
            <div className="chat-skel" style={{ width: '72%' }} />
            <div className="chat-skel" style={{ width: '60%' }} />
            <div className="chat-skel" style={{ width: '48%' }} />
          </div>
        )}
        {messages.map((m) => {
          const sources = (m.toolCalls ?? []).flatMap((t) => t.sources ?? []);
          return (
            <div key={m.id} className={`msg msg-${m.role}`} data-mid={m.id}>
              {(m.files?.length || (m.role === 'user' && m.link)) ? (
                <div className="msg-files">
                  {m.files?.map((f) => (
                    <button
                      key={f.id}
                      className="msg-file"
                      title={t('chat.preview', { name: f.name })}
                      onClick={() => setPreviewFile(f)}
                    >
                      <span aria-hidden="true" className="msg-file-icon">
                        {fileIcon(f.name)}
                      </span>
                      <span className="msg-file-name">{f.name}</span>
                    </button>
                  ))}
                  {m.role === 'user' && m.link && (
                    <a
                      className="msg-file msg-file-link"
                      href={m.link}
                      target="_blank"
                      rel="noreferrer"
                      title={m.link}
                    >
                      <span aria-hidden="true" className="msg-file-icon">
                        <Link2 size={14} />
                      </span>
                      <span className="msg-file-name">
                        {m.link.replace(/^https?:\/\//, '').slice(0, 48)}
                      </span>
                    </a>
                  )}
                </div>
              ) : null}
              {m.role === 'user' ? (
                editingId === m.id ? (
                  <div className="msg-edit">
                    <textarea
                      className="msg-edit-input"
                      autoFocus
                      value={editingDraft}
                      onChange={(e) => setEditingDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingId(null);
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          const id = editingId;
                          const draft = editingDraft.trim();
                          setEditingId(null);
                          if (id != null && draft) void editAndResend(id, draft);
                        }
                      }}
                    />
                    <div className="msg-edit-actions">
                      <button
                        type="button"
                        className="msg-action"
                        onClick={() => {
                          const id = editingId;
                          const draft = editingDraft.trim();
                          setEditingId(null);
                          if (id != null && draft) void editAndResend(id, draft);
                        }}
                      >
                        {t('msg.editSave')}
                      </button>
                      <button type="button" className="msg-action" onClick={() => setEditingId(null)}>
                        {t('msg.editCancel')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="msg-user-text">{m.content}</div>
                    <div className="msg-actions">
                      <MessageActions content={m.content} />
                      <button
                        type="button"
                        className="msg-action"
                        onClick={() => {
                          setEditingId(m.id);
                          setEditingDraft(m.content);
                        }}
                      >
                        <Pencil className="icon" size={13} aria-hidden="true" /> {t('msg.edit')}
                      </button>
                    </div>
                  </>
                )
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
                  <div className="msg-actions">
                    <MessageActions content={m.content} />
                    {m.id === lastAssistantId && (
                      <button
                        type="button"
                        className="msg-action"
                        onClick={() => void regenerate()}
                        aria-label={t('msg.regenerate')}
                      >
                        <RefreshCw size={13} aria-hidden="true" /> {t('msg.regenerate')}
                      </button>
                    )}
                    {m.id > 0 && (
                      <>
                        <button
                          type="button"
                          className={`msg-action msg-fb${m.feedback === 'up' ? ' msg-fb-on' : ''}`}
                          aria-pressed={m.feedback === 'up'}
                          aria-label={t('msg.fbUp')}
                          title={t('msg.fbUp')}
                          onClick={() => void setFeedback(m.id, 'up')}
                        >
                          <ThumbsUp size={13} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`msg-action msg-fb${m.feedback === 'down' ? ' msg-fb-on' : ''}`}
                          aria-pressed={m.feedback === 'down'}
                          aria-label={t('msg.fbDown')}
                          title={t('msg.fbDown')}
                          onClick={() => void setFeedback(m.id, 'down')}
                        >
                          <ThumbsDown size={13} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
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
            {stream.streamContent && (() => {
              const raw = stream.streamContent.replace(/\[\[file:[^\]]+\]\]/g, '');
              const { done, live } = splitStreaming(raw);
              return (
                <div className="msg-assistant-text md">
                  {done && <Markdown text={done} streaming />}
                  <div className="msg-live-line">
                    {live}
                    <span className="msg-caret" aria-hidden="true" />
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
      {checkpoints.length >= 3 && (
        <nav className="chat-checkpoints" aria-label={t('chat.jumpAria')}>
          {checkpoints.map((m) => (
            <button
              key={m.id}
              className={`chat-cp${m.id === activeCp ? ' active' : ''}`}
              onClick={() => scrollToMsg(m.id)}
              // Klik mouse tidak mengambil fokus — dock tidak tersangkut
              // expanded lewat :focus-within setelah kursor keluar.
              onMouseDown={(e) => e.preventDefault()}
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
          aria-label={t('chat.toLatest')}
          title={t('chat.toLatest')}
        >
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      )}
      {restoreChat && (
        <Toast
          message={t('chat.deletedToast')}
          actionLabel={t('chat.undo')}
          onAction={() => void restoreDeletedChat()}
          onDone={() => undefined}
        />
      )}
      <form className="chat-inputbar" onSubmit={onSubmit}>
        {(pendingFiles.length > 0 || pendingLink || pinned.length > 0) && (
          <div className="chat-files">
            {pendingFiles.map((f) => {
              const ext = (f.name.split('.').pop() ?? '').toUpperCase();
              return (
                <div key={f.id} className="chat-file-card">
                  <button
                    type="button"
                    className="chat-file-main"
                    title={t('chat.preview', { name: f.name })}
                    onClick={() => setPreviewFile(f)}
                  >
                    {f.mime?.startsWith('image/') ? (
                      <img
                        className="chat-file-thumb"
                        src={`/api/files/${f.id}/content`}
                        alt={f.name}
                      />
                    ) : (
                      <span className="chat-file-thumb chat-file-thumb-doc" aria-hidden="true">
                        {fileIcon(f.name)}
                      </span>
                    )}
                    <span className="chat-file-meta">
                      <span className="chat-file-name">{f.name}</span>
                      <span className="chat-file-ext">{ext}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="chat-file-remove"
                    aria-label={t('chat.removeFile', { name: f.name })}
                    onClick={(e) => {
                      e.stopPropagation();
                      removePendingFile(f.id);
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
            {pendingLink && (
              <span className="chat-file-chip chat-link-chip" title={pendingLink}>
                <Link2 className="icon" size={12} aria-hidden="true" />
                <span className="chat-chip-text">{pendingLink.replace(/^https?:\/\//, '').slice(0, 40)}</span>
                <button type="button" aria-label={t('chat.removeLink')} onClick={removePendingLink}>
                  ×
                </button>
              </span>
            )}
            {pinned.map((s) => (
              <span key={s.id} className="chat-file-chip chat-skill-chip" title={t('chat.pinnedTitle')}>
                <Puzzle className="icon" size={12} aria-hidden="true" />
                <span className="chat-chip-text">{s.name}</span>
                <button type="button" aria-label={t('chat.unpin', { name: s.name })} onClick={() => void unpinSkill(s.id)}>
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
            multiple
            onChange={(e) => {
              if (e.target.files?.length) void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div className="chat-plus" ref={plusRef}>
            <button
              type="button"
              className="chat-attach"
              title={t('chat.attach')}
              aria-label={t('chat.attach')}
              aria-expanded={plusOpen}
              onClick={() => (plusOpen ? setPlusOpen(false) : openPlus('root'))}
            >
              ＋
            </button>
            {plusOpen && (
              <div className="chat-plus-menu" role="menu">
                {plusView === 'root' && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className="chat-plus-item"
                      onClick={() => {
                        setPlusOpen(false);
                        fileInputRef.current?.click();
                      }}
                    >
                      <Paperclip className="icon" size={15} aria-hidden="true" /> {t('menu.file')}
                      <span className="chat-plus-hint">{t('menu.fileHint')}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="chat-plus-item"
                      onClick={() => openPlus('link')}
                    >
                      <Link2 className="icon" size={15} aria-hidden="true" /> {t('menu.link')}
                      <span className="chat-plus-hint">{t('menu.linkHint')}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="chat-plus-item"
                      onClick={() => openPlus('skill')}
                    >
                      <Puzzle className="icon" size={15} aria-hidden="true" /> {t('menu.skill')}
                      <span className="chat-plus-hint">{t('menu.skillHint')}</span>
                    </button>
                  </>
                )}
                {plusView === 'link' && (
                  // div, bukan <form> — form bersarang di dalam form chat itu
                  // invalid HTML dan submit-nya nyasar ke form luar.
                  <div className="chat-plus-form">
                    <input
                      type="url"
                      autoFocus
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && linkInput.trim()) {
                          e.preventDefault();
                          addLink(linkInput);
                          setLinkInput('');
                          setPlusOpen(false);
                        }
                      }}
                      placeholder="https://…"
                      aria-label={t('menu.linkAria')}
                    />
                    <div className="chat-plus-actions">
                      <button type="button" className="chat-plus-item" onClick={() => openPlus('root')}>
                        {t('menu.back')}
                      </button>
                      <button
                        type="button"
                        className="chat-plus-item chat-plus-primary"
                        disabled={!linkInput.trim()}
                        onClick={() => {
                          if (!linkInput.trim()) return;
                          addLink(linkInput);
                          setLinkInput('');
                          setPlusOpen(false);
                        }}
                      >
                        {t('menu.attach')}
                      </button>
                    </div>
                  </div>
                )}
                {plusView === 'skill' && (
                  <div className="chat-plus-skills">
                    <button
                      type="button"
                      className="chat-plus-item chat-plus-back"
                      onClick={() => openPlus('root')}
                    >
                      {t('menu.back')}
                    </button>
                    {skills.map((s) => {
                      const already = pinned.some((p) => p.id === s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          role="menuitem"
                          className="chat-plus-item"
                          disabled={already}
                          title={s.description}
                          onClick={() => {
                            void pinSkill({ id: s.id, name: s.name });
                            setPlusOpen(false);
                          }}
                        >
                          <Puzzle className="icon" size={15} aria-hidden="true" /> {s.name}
                          <span className="chat-plus-hint">{already ? t('menu.pinned') : t('menu.pinHint')}</span>
                        </button>
                      );
                    })}
                    {skills.length === 0 && (
                      <span className="chat-plus-empty">{t('menu.noSkills')}</span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <textarea
            ref={textareaRef}
            className="chat-input"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              autoGrow(e.target);
            }}
            onKeyDown={(e) => {
              // isComposing: IME (Jepang/Mandarin/Korea, keyboard prediktif) —
              // Enter di dalam komposisi bukan perintah kirim.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void onSubmit(e);
              }
            }}
            onPaste={(e) => {
              // Paste file dari clipboard (screenshot dsb.) → alur addFiles
              // yang sama. Tanpa preventDefault saat kosong — paste teks
              // dan IME tetap berjalan normal.
              const files = e.clipboardData.files;
              if (files.length) {
                e.preventDefault();
                void addFiles(files);
              }
            }}
            placeholder={t('chat.placeholder')}
            rows={1}
          />
          {stream.streaming ? (
            <button
              type="button"
              className="chat-send chat-send-stop"
              onClick={() => stopStream()}
              aria-label={t('chat.stop')}
              title={t('chat.stop')}
            >
              <Square size={16} aria-hidden="true" fill="currentColor" />
            </button>
          ) : (
            <button
              className="chat-send"
              disabled={!input.trim()}
              aria-label={t('chat.send')}
              aria-disabled={!input.trim()}
            >
              <ArrowUp size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <p className="chat-hint">{t('chat.hint')}</p>
        {sendBlocked && stream.streaming && (
          <p className="chat-gate-hint" role="status">{t('chat.waitStream')}</p>
        )}
      </form>
    </main>
  );
}
