import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useLang } from './LanguageContext';
import type { PreviewFile } from '../components/PreviewPanel';

export interface ChatSummary {
  id: number;
  title: string;
  updated_at: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  model: string | null;
  usage: { prompt_tokens?: number; completion_tokens?: number } | null;
  toolCalls?: { tool: string; summary: string; args?: string; sources?: { no: number; url: string; judul: string }[] }[] | null;
  thinking?: string | null;
  files?: { id: number; name: string; mime?: string }[];
  link?: string | null;
  createdAt: string;
  feedback?: 'up' | 'down' | null;
}

export interface ToolStep {
  tool: string;
  args?: string;
}

export interface StreamState {
  streaming: boolean;
  streamContent: string;
  streamModel: string | null;
  thinking: string;
  steps: ToolStep[];
}

// Entry kosong — dipakai ChatArea untuk derived stream chat aktif (T21).
export const EMPTY_STREAM: StreamState = {
  streaming: false,
  streamContent: '',
  streamModel: null,
  thinking: '',
  steps: [],
};

export interface ReasoningInfo {
  supported: boolean;
  efforts: string[];
  defaultEffort: string | null;
  source?: string;
}

const EMPTY_EFFORTS: string[] = [];

interface ChatState {
  chats: ChatSummary[];
  activeChatId: number | null;
  messages: ChatMessage[];
  loadingChat: boolean;
  streams: Record<number, StreamState>;
  defaultModel: string;
  models: string[];
  favorites: string[];
  toggleFavorite: (m: string) => void;
  model: string;
  setModel: (m: string) => void;
  efforts: string[];
  effort: string | null;
  setEffort: (e: string) => void;
  quotaWarning: string | null;
  quotaBlocked: string | null;
  dismissQuotaWarning: () => void;
  pendingFiles: PreviewFile[];
  addFiles: (f: FileList) => Promise<void>;
  removePendingFile: (id: number) => void;
  uploadError: string | null;
  dismissUploadError: () => void;
  pendingLink: string | null;
  addLink: (url: string) => void;
  removePendingLink: () => void;
  pinnedSkills: { id: number; name: string }[];
  pendingPins: { id: number; name: string }[];
  pinSkill: (skill: { id: number; name: string }) => Promise<void>;
  unpinSkill: (skillId: number) => Promise<void>;
  previewFile: PreviewFile | null;
  setPreviewFile: (f: PreviewFile | null) => void;
  refreshChats: () => Promise<void>;
  openChat: (id: number) => Promise<void>;
  newChat: () => void;
  deleteChat: (id: number) => Promise<void>;
  send: (content: string) => Promise<void>;
  /** Regenerasi jawaban asisten terakhir (T10 #3). */
  regenerate: () => Promise<void>;
  editAndResend: (messageId: number, newContent: string) => Promise<void>;
  /** Umpan balik 👍👎 per pesan asisten (T10 #5). */
  setFeedback: (messageId: number, value: 'up' | 'down') => Promise<void>;
  /** Snapshot chat terhapus untuk toast Urungkan (T10 #6). */
  restoreChat: { chat: ChatSummary; messages: ChatMessage[] } | null;
  restoreDeletedChat: () => Promise<void>;
  stopStream: (chatId?: number) => void;
}

const ChatContext = createContext<ChatState | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { t } = useLang();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [activeChatId, setActiveChatId] = useState<number | null>(null);
  const [loadingChat, setLoadingChat] = useState(false);
  // Snapshot chat yang dihapus — toast Urungkan (T10 #6).
  const [restoreChat, setRestoreChat] = useState<{
    chat: ChatSummary;
    messages: ChatMessage[];
  } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Stream keyed per chatId — chat berbeda bisa menjawab paralel (T21).
  const [streams, setStreams] = useState<Record<number, StreamState>>({});
  // Sumber kebenaran gate (sinkron) — state di atas hanya untuk render.
  const streamsRef = useRef<Record<number, StreamState>>({});
  // Controller abort per chat — di-abort oleh stopStream(chatId).
  const abortMap = useRef(new Map<number, AbortController>());
  // Chat aktif dibaca di async stream loop (closure send stale) — ref fresh.
  const activeChatIdRef = useRef<number | null>(null);
  const setActiveChatIdSync = (id: number | null) => {
    activeChatIdRef.current = id;
    setActiveChatId(id);
  };
  // Logout/switch user: hentikan semua stream, kosongkan state keyed.
  useEffect(() => {
    if (user) return;
    for (const ac of abortMap.current.values()) ac.abort();
    abortMap.current.clear();
    streamsRef.current = {};
    setStreams({});
  }, [user]);
  const [defaultModel] = useState(
    () => localStorage.getItem('owlchat_model') ?? ''
  );
  const [models, setModels] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [reasoningByModel, setReasoningByModel] = useState<Record<string, ReasoningInfo>>({});
  const [model, setModelState] = useState(() => localStorage.getItem('owlchat_model') ?? '');
  const [effortPref, setEffortPref] = useState<string>(
    () => localStorage.getItem('owlchat_effort') ?? 'medium'
  );
  const setEffort = useCallback((e: string) => {
    setEffortPref(e);
    localStorage.setItem('owlchat_effort', e);
  }, []);
  const [quotaWarning, setQuotaWarning] = useState<string | null>(null);
  const [quotaBlocked, setQuotaBlocked] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<PreviewFile[]>([]);
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  // Lampiran tautan (menu +) — satu URL per pesan, diambil kontennya saat kirim.
  const [pendingLink, setPendingLink] = useState<string | null>(null);
  // Skill yang dipin ke percakapan aktif (menimpa default skill).
  const [pinnedSkills, setPinnedSkills] = useState<{ id: number; name: string }[]>([]);
  // Pin di chat baru (belum tersimpan) — baru ditulis ke server saat pesan
  // pertama dikirim, supaya chat tidak terbuat cuma karena memilih skill.
  const [pendingPins, setPendingPins] = useState<{ id: number; name: string }[]>([]);

  const addLink = useCallback((url: string) => {
    setPendingLink(url.trim());
  }, []);

  const removePendingLink = useCallback(() => setPendingLink(null), []);

  const [uploadError, setUploadError] = useState<string | null>(null);
  const addFiles = useCallback(async (list: FileList) => {
    setUploadError(null);
    const errors: string[] = [];
    for (const f of Array.from(list)) {
      const fd = new FormData();
      // Paste screenshot: clipboard image tanpa nama — label minimal.
      fd.append('file', f, f.name || 'paste.png');
      const r = await fetch('/api/files/upload', { method: 'POST', body: fd });
      if (r.ok) {
        const d = (await r.json()) as { file: PreviewFile };
        setPendingFiles((p) => [...p, d.file]);
      } else {
        const d = (await r.json().catch(() => null)) as { error?: string } | null;
        errors.push(`${f.name || 'paste.png'}: ${d?.error ?? t('err.uploadFail', { status: r.status })}`);
      }
    }
    if (errors.length) setUploadError(errors.join('\n'));
  }, []);

  const removePendingFile = useCallback((id: number) => {
    setPendingFiles((p) => p.filter((f) => f.id !== id));
  }, []);

  // Ambil daftar model + favorit. Dipanggil saat login DAN saat window
  // kembali fokus — perubahan allowlist admin langsung terlihat tanpa reload.
  const loadModels = useCallback(async () => {
    if (!user) return;
    try {
      const r = await fetch('/api/models');
      if (!r.ok) return;
      const d = (await r.json()) as {
        models?: string[];
        favorites?: string[];
        reasoning?: Record<string, ReasoningInfo>;
      } | null;
      if (d?.models?.length) {
        setModels(d.models);
        setModelState((m) => (m && d.models!.includes(m) ? m : d.models![0]!));
      }
      if (d?.favorites) setFavorites(d.favorites);
      if (d?.reasoning) setReasoningByModel(d.reasoning);
    } catch {
      /* offline — biarkan list lama */
    }
  }, [user]);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  useEffect(() => {
    const onFocus = () => void loadModels();
    window.addEventListener('focus', onFocus);
    window.addEventListener('owlchat:models-changed', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('owlchat:models-changed', onFocus);
    };
  }, [loadModels]);

  const setModel = useCallback((m: string) => {
    setModelState(m);
    localStorage.setItem('owlchat_model', m);
  }, []);

  // Opsi effort mengikuti capability model terpilih. Pilihan tersimpan dipakai
  // kalau masih valid; kalau tidak, pakai default katalog atau level tengah.
  const currentReasoning = reasoningByModel[model];
  const efforts = useMemo(
    () => (currentReasoning?.supported ? currentReasoning.efforts : EMPTY_EFFORTS),
    [currentReasoning]
  );
  const effort = useMemo<string | null>(() => {
    if (efforts.length < 2) return null;
    if (efforts.includes(effortPref)) return effortPref;
    const def = currentReasoning?.defaultEffort;
    if (def && efforts.includes(def)) return def;
    return efforts[Math.floor(efforts.length / 2)] ?? null;
  }, [efforts, effortPref, currentReasoning]);

  // Toggle favorit per user — optimis di klien, simpan ke server, rollback bila gagal.
  const toggleFavorite = useCallback(
    (m: string) => {
      setFavorites((prev) => {
        const next = prev.includes(m) ? prev.filter((f) => f !== m) : [...prev, m];
        fetch('/api/models/favorites', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ favorites: next }),
        }).catch(() => setFavorites(prev));
        return next;
      });
    },
    []
  );

  const refreshChats = useCallback(async () => {
    const r = await fetch('/api/chats');
    if (r.ok) {
      const data = (await r.json()) as { chats: ChatSummary[] };
      setChats(data.chats);
    }
  }, []);

  const loadChatSkills = useCallback(async (chatId: number) => {
    const r = await fetch(`/api/chats/${chatId}`);
    if (r.ok) {
      const d = (await r.json()) as { skills?: { id: number; name: string }[] };
      setPinnedSkills(d.skills ?? []);
    }
  }, []);

  const pinSkill = useCallback(
    async (skill: { id: number; name: string }) => {
      // Chat baru: tunda pin sampai pesan pertama dikirim — jangan buat chat.
      if (!activeChatId) {
        setPendingPins((p) => (p.some((s) => s.id === skill.id) ? p : [...p, skill]));
        return;
      }
      await fetch(`/api/chats/${activeChatId}/skills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skillId: skill.id }),
      });
      await loadChatSkills(activeChatId);
    },
    [activeChatId, loadChatSkills]
  );

  const unpinSkill = useCallback(
    async (skillId: number) => {
      setPinnedSkills((p) => p.filter((s) => s.id !== skillId));
      setPendingPins((p) => p.filter((s) => s.id !== skillId));
      if (activeChatId) {
        await fetch(`/api/chats/${activeChatId}/skills/${skillId}`, { method: 'DELETE' });
      }
    },
    [activeChatId]
  );

  useEffect(() => {
    if (user) void refreshChats();
  }, [user, refreshChats]);

  const openChat = useCallback(
    async (id: number) => {
      setActiveChatIdSync(id);
      setPendingLink(null);
      setPendingPins([]);
      void loadChatSkills(id);
      setLoadingChat(true);
      try {
        const r = await fetch(`/api/chats/${id}`);
        if (r.ok) {
          const data = (await r.json()) as { messages: ChatMessage[] };
          setMessages(data.messages);
        }
      } finally {
        setLoadingChat(false);
      }
    },
    [loadChatSkills]
  );

  const newChat = useCallback(() => {
    setActiveChatIdSync(null);
    setMessages([]);
    setPendingLink(null);
    setPinnedSkills([]);
    setPendingPins([]);
  }, []);

  const deleteChat = useCallback(
    async (id: number) => {
      // Stream berjalan di chat ini? Hentikan dulu — cegah orphan menulis
      // ke chat yang sudah dihapus (T21).
      abortMap.current.get(id)?.abort();
      // Snapshot untuk toast Urungkan (T10 #6). Gagal snapshot → hapus tetap
      // jalan, tanpa toast (perilaku lama aman).
      const snapChat = chats.find((c) => c.id === id);
      const snap = snapChat
        ? await fetch(`/api/chats/${id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((d: { messages?: ChatMessage[] } | null) =>
              d?.messages?.length ? { chat: snapChat, messages: d.messages } : null
            )
            .catch(() => null)
        : null;
      const r = await fetch(`/api/chats/${id}`, { method: 'DELETE' });
      if (r.ok && snap) setRestoreChat(snap);
      if (activeChatId === id) newChat();
      void refreshChats();
    },
    [activeChatId, chats, newChat, refreshChats]
  );

  // Urungkan hapus (T10 #6): buat chat baru, judul asli, insert ulang pesan.
  const restoreDeletedChat = useCallback(async () => {
    const snap = restoreChat;
    if (!snap) return;
    const r = await fetch('/api/chats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!r.ok) return;
    const data = (await r.json()) as { chat: ChatSummary };
    const chatId = data.chat.id;
    await fetch(`/api/chats/${chatId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: snap.chat.title }),
    });
    await fetch(`/api/chats/${chatId}/messages/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: snap.messages.map((m) => ({
          role: m.role,
          content: m.content,
          model: m.model,
          usage_json: m.usage ? JSON.stringify(m.usage) : null,
          tool_calls_json: m.toolCalls ? JSON.stringify(m.toolCalls) : null,
          thinking: m.thinking ?? null,
          file_ids:
            m.files && m.files.length ? JSON.stringify(m.files.map((f) => f.id)) : null,
          link: m.link ?? null,
          created_at: m.createdAt,
        })),
      }),
    });
    setRestoreChat(null);
    void refreshChats();
    await openChat(chatId);
  }, [openChat, refreshChats, restoreChat]);

  const submitTurn = useCallback(
    async (
      content: string,
      fileIds: number[],
      link: string | null,
      regenerate: boolean
    ) => {
      const chatId = activeChatIdRef.current;
      if (!chatId) return;
      // Gate: satu stream per chat — chat lain tetap paralel (T21).
      if (streamsRef.current[chatId]?.streaming) return;
      streamsRef.current[chatId] = {
        streaming: true,
        streamContent: '',
        streamModel: null,
        thinking: '',
        steps: [],
      };
      setStreams((prev) => ({ ...prev, [chatId]: streamsRef.current[chatId]! }));

      const ac = new AbortController();
      abortMap.current.set(chatId, ac);
      // `full` di luar try — stopStream() membaca parsialnya di catch.
      let full = '';
      // Chat aktif dibaca via ref — closure activeChatId stale di loop async.
      const isActive = () => activeChatIdRef.current === chatId;
      // Update entry chat ini; entry sudah terhapus (stop/delete) → jangan bangkitkan.
      const patch = (p: Partial<StreamState>) => {
        const cur = streamsRef.current[chatId];
        if (!cur) return;
        streamsRef.current[chatId] = { ...cur, ...p };
        setStreams((prev) => (prev[chatId] ? { ...prev, [chatId]: streamsRef.current[chatId]! } : prev));
      };

      try {
        const r = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({
            chatId,
            model: model || undefined,
            effort: effort ?? undefined,
            content,
            fileIds: fileIds.length ? fileIds : undefined,
            link: link ?? undefined,
            regenerate,
          }),
        });
        if (!r.ok || !r.body) {
          const err = (await r.json().catch(() => ({}))) as { error?: string; detail?: string };
          if (r.status === 402) {
            setQuotaBlocked(err.detail ?? err.error ?? t('err.quota'));
          }
          // Banner pesan error hanya untuk chat aktif; chat background cukup
          // tersimpan error server-side, tidak mengganggu chat lain.
          if (isActive()) {
            setMessages((m) => [
              ...m,
              {
                id: -Date.now() - 1,
                role: 'assistant',
                content: `⚠️ ${[err.error, err.detail].filter(Boolean).join(': ')}`,
                model: null,
                usage: null,
                createdAt: new Date().toISOString(),
              },
            ]);
          }
          return;
        }
        const warnHeader = r.headers.get('X-Quota-Warning');
        if (warnHeader) setQuotaWarning(warnHeader);

        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalModel: string | null = null;
        let usage: ChatMessage['usage'] = null;
        let doneFiles: PreviewFile[] = [];
        let thinkBuf = '';
        const stepBuf: ToolStep[] = [];
        let doneTrace: ChatMessage['toolCalls'] = null;
        let doneThinking: string | null = null;
        // Id server pesan asisten (done event) — feedback butuh id nyata (T10 #5).
        let serverMsgId: number | null = null;
        // Server mengirim event 'error' (upstream putus, provider error) dengan
        // instruksi pemulihan — tanpa ini kegagalan senyap: chat tampak "putus".
        let streamError: string | null = null;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            const lines = part.split('\n');
            const event = lines.find((l) => l.startsWith('event:'))?.slice(6).trim();
            const dataLine = lines.find((l) => l.startsWith('data:'))?.slice(5).trim();
            if (!event || !dataLine) continue;
            const data = JSON.parse(dataLine) as Record<string, unknown>;
            if (event === 'delta') {
              full += data.content as string;
              patch({ streamContent: full, streamModel: finalModel });
            } else if (event === 'replace') {
              // Server memotong pengulangan degeneratif — ganti seluruh teks.
              full = data.content as string;
              patch({ streamContent: full, streamModel: finalModel });
            } else if (event === 'thinking') {
              thinkBuf += data.text as string;
              patch({ thinking: thinkBuf });
            } else if (event === 'tool') {
              stepBuf.push({ tool: data.tool as string, args: (data.args as string) ?? '' });
              patch({ steps: [...stepBuf] });
            } else if (event === 'done') {
              finalModel = (data.model as string) ?? finalModel;
              usage = (data.usage as ChatMessage['usage']) ?? null;
              doneFiles = (data.files as PreviewFile[]) ?? [];
              doneTrace = (data.toolTrace as ChatMessage['toolCalls']) ?? null;
              doneThinking = (data.thinking as string | null) ?? null;
              serverMsgId = (data.messageId as number | null) ?? null;
            } else if (event === 'error') {
              streamError = (data.error as string) ?? t('err.unknown');
            }
          }
        }
        if (streamError) {
          full = full ? `${full}\n\n⚠️ ${streamError}` : `⚠️ ${streamError}`;
        } else if (!full.trim()) {
          // Stream selesai tanpa teks DAN tanpa event error (server mati,
          // proxy timeout) — jangan tinggalkan bubble kosong yang tak terlihat.
          full = '⚠️ Stream berakhir tanpa jawaban — kirim "lanjutkan" untuk menyambung.';
        }
        const finalMsg: ChatMessage = {
          id: serverMsgId ?? Date.now(),
          role: 'assistant',
          content: full,
          model: finalModel,
          usage,
          toolCalls: doneTrace,
          thinking: doneThinking,
          files: doneFiles,
          createdAt: new Date().toISOString(),
        };
        // Bila user sudah pindah chat: cukup refresh list — pesan sudah
        // tersimpan server-side (chat.ts:751), riwayat muncul saat chat dibuka.
        if (isActive()) setMessages((m) => [...m, finalMsg]);
        void refreshChats();
        // Buka pratinjau otomatis kalau tool menghasilkan file.
        if (doneFiles.length > 0 && isActive()) setPreviewFile(doneFiles[0]!);
      } catch {
        // Stop oleh user: simpan jawaban parsial sebagai pesan biasa, bukan error.
        if (ac.signal.aborted) {
          if (isActive() && full.trim()) {
            setMessages((m) => [
              ...m,
              {
                id: Date.now(),
                role: 'assistant' as const,
                content: `${full}\n\n_(dihentikan)_`,
                model: null,
                usage: null,
                createdAt: new Date().toISOString(),
              },
            ]);
          }
          return;
        }
        // fetch/reader lempar (jaringan putus di sisi klien) — tanpa catch,
        // send() gagal senyap dan user tidak tahu harus menyambung.
        if (isActive()) {
          setMessages((m) => [
            ...m,
            {
              id: -Date.now() - 2,
              role: 'assistant',
              content:
                '⚠️ Sambungan ke server terputus — pekerjaan sebagian tersimpan, kirim "lanjutkan" untuk menyambung.',
              model: null,
              usage: null,
              createdAt: new Date().toISOString(),
            },
          ]);
        }
      } finally {
        delete streamsRef.current[chatId];
        abortMap.current.delete(chatId);
        setStreams((prev) => {
          if (!prev[chatId]) return prev;
          const next = { ...prev };
          delete next[chatId];
          return next;
        });
      }
    },
    [model, effort, refreshChats]
  );

  const send = useCallback(
    async (content: string) => {
      let chatId = activeChatId;
      if (!chatId) {
        const r = await fetch('/api/chats', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        if (!r.ok) return;
        const data = (await r.json()) as { chat: ChatSummary };
        chatId = data.chat.id;
        setActiveChatIdSync(chatId);
        // Tulis pin skill yang ditunda (dipilih sebelum chat ada).
        for (const s of pendingPins) {
          await fetch(`/api/chats/${chatId}/skills`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ skillId: s.id }),
          });
        }
        if (pendingPins.length > 0) {
          setPinnedSkills(pendingPins);
          setPendingPins([]);
        }
        void refreshChats();
      }
      // Gate: satu stream per chat — chat lain tetap paralel (T21).
      if (streamsRef.current[chatId]?.streaming) return;
      const localUser: ChatMessage = {
        id: -Date.now(),
        role: 'user',
        content,
        model: null,
        usage: null,
        files: pendingFiles.map((f) => ({ id: f.id, name: f.name })),
        link: pendingLink ?? undefined,
        createdAt: new Date().toISOString(),
      };
      setMessages((m) => [...m, localUser]);
      const fileIds = pendingFiles.map((f) => f.id);
      const link = pendingLink;
      // clear pendingFiles/pendingLink milik send saja (T10 #3) — regenerasi
      // dan edit tidak menyentuh keduanya.
      setPendingFiles([]);
      setPendingLink(null);
      await submitTurn(content, fileIds, link, false);
    },
    [activeChatId, pendingFiles, pendingLink, pendingPins, refreshChats, submitTurn]
  );

  // Regenerasi jawaban asisten terakhir (T10 #3): hapus bubble asisten
  // (optimis + server), kirim ulang giliran user terakhir dengan flag
  // regenerate — server TIDAK menambah pesan user baru.
  const regenerate = useCallback(async () => {
    const chatId = activeChatIdRef.current;
    if (chatId == null) return;
    if (streamsRef.current[chatId]?.streaming) return;
    const msgs = messages;
    const lastAsst = [...msgs].reverse().find((m) => m.role === 'assistant' && m.id > 0);
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user' && m.id > 0);
    if (!lastAsst || !lastUser) return;
    setMessages((m) => m.filter((x) => x.id !== lastAsst.id));
    await fetch(`/api/chats/messages/${lastAsst.id}`, { method: 'DELETE' });
    await submitTurn(
      lastUser.content,
      (lastUser.files ?? []).map((f) => f.id),
      lastUser.link ?? null,
      true
    );
  }, [messages, submitTurn]);

  // Edit pesan user & kirim ulang (T10 #4): PATCH isi pesan (id tetap),
  // buang semua pesan setelahnya, lalu stream jawaban baru. Riwayat server
  // memuat pesan user yang sudah di-update — content dikirim via stream
  // hanya untuk memenuhi validasi body /api/chat/stream.
  const editAndResend = useCallback(
    async (messageId: number, newContent: string) => {
      const chatId = activeChatIdRef.current;
      if (!chatId || streamsRef.current[chatId]?.streaming) return;
      setMessages((prev) => {
        const target = prev.find((x) => x.id === messageId);
        if (!target || target.role !== 'user') return prev;
        return prev
          .map((x) => (x.id === messageId ? { ...x, content: newContent } : x))
          .filter((x) => x.id <= messageId);
      });
      const r = await fetch(`/api/chats/messages/${messageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: newContent }),
      });
      if (!r.ok) return;
      // Buang pesan server setelah pesan yang diedit (asisten maupun user).
      const after = messages.filter((x) => x.id > messageId && x.id > 0);
      await Promise.all(
        after.map((x) =>
          fetch(`/api/chats/messages/${x.id}`, { method: 'DELETE' })
        )
      );
      // regenerate=true → server TIDAK menambah pesan user; riwayat server
      // sudah memuat pesan user yang di-PATCH (id tetap).
      await submitTurn(newContent, [], null, true);
    },
    [messages, submitTurn]
  );

  // Umpan balik 👍👎 (T10 #5): optimis di klien, PUT server, rollback bila gagal.
  const setFeedback = useCallback(async (messageId: number, value: 'up' | 'down') => {
    let prevFeedback: 'up' | 'down' | null | undefined;
    setMessages((prev) => {
      prevFeedback = prev.find((x) => x.id === messageId)?.feedback;
      return prev.map((x) => (x.id === messageId ? { ...x, feedback: value } : x));
    });
    const r = await fetch(`/api/chats/messages/${messageId}/feedback`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    if (!r.ok) {
      setMessages((prev) =>
        prev.map((x) => (x.id === messageId ? { ...x, feedback: prevFeedback ?? null } : x))
      );
    }
  }, []);

  return (
    <ChatContext.Provider
      value={{
        chats,
        activeChatId,
        messages,
        loadingChat,
        streams,
        stopStream: (chatId?: number) => {
          const id = chatId ?? activeChatIdRef.current;
          if (id != null) abortMap.current.get(id)?.abort();
        },
        defaultModel,
        models,
        favorites,
        toggleFavorite,
        model,
        setModel,
        efforts,
        effort,
        setEffort,
        quotaWarning,
        quotaBlocked,
        dismissQuotaWarning: () => setQuotaWarning(null),
        pendingFiles,
        addFiles,
        removePendingFile,
        uploadError,
        dismissUploadError: () => setUploadError(null),
        pendingLink,
        addLink,
        removePendingLink,
        pinnedSkills,
        pendingPins,
        pinSkill,
        unpinSkill,
        previewFile,
        setPreviewFile,
        refreshChats,
        openChat,
        regenerate,
        editAndResend,
        setFeedback,
        newChat,
        deleteChat,
        restoreChat,
        restoreDeletedChat,
        send,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat(): ChatState {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat harus di dalam ChatProvider');
  return ctx;
}
