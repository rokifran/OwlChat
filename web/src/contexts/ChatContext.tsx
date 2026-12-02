import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from './AuthContext';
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
}

export interface ToolStep {
  tool: string;
  args?: string;
}

interface StreamState {
  streaming: boolean;
  streamContent: string;
  streamModel: string | null;
  thinking: string;
  steps: ToolStep[];
}

export type Effort = 'low' | 'medium' | 'high';
export const EFFORTS: { value: Effort; label: string; short: string }[] = [
  { value: 'low', label: 'Cepat (low)', short: 'Cepat' },
  { value: 'medium', label: 'Seimbang (medium)', short: 'Seimbang' },
  { value: 'high', label: 'Mendalam (high)', short: 'Mendalam' },
];

interface ChatState {
  chats: ChatSummary[];
  activeChatId: number | null;
  messages: ChatMessage[];
  stream: StreamState;
  defaultModel: string;
  models: string[];
  favorites: string[];
  toggleFavorite: (m: string) => void;
  model: string;
  setModel: (m: string) => void;
  effort: Effort;
  setEffort: (e: Effort) => void;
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
  /** Hentikan stream berjalan — konten parsial disimpan sebagai jawaban. */
  stopStream: () => void;
}

const ChatContext = createContext<ChatState | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [activeChatId, setActiveChatId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [stream, setStream] = useState<StreamState>({
    streaming: false,
    streamContent: '',
    streamModel: null,
    thinking: '',
    steps: [],
  });
  // Controller stream aktif — di-abort oleh stopStream().
  const abortRef = useRef<AbortController | null>(null);
  const [defaultModel] = useState(
    () => localStorage.getItem('owlchat_model') ?? ''
  );
  const [models, setModels] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [model, setModelState] = useState(() => localStorage.getItem('owlchat_model') ?? '');
  const [effort, setEffortState] = useState<Effort>(() => {
    const v = localStorage.getItem('owlchat_effort');
    return v === 'low' || v === 'high' ? v : 'medium';
  });
  const setEffort = useCallback((e: Effort) => {
    setEffortState(e);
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
        errors.push(`${f.name || 'paste.png'}: ${d?.error ?? `gagal (${r.status})`}`);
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
      const d = (await r.json()) as { models?: string[]; favorites?: string[] } | null;
      if (d?.models?.length) {
        setModels(d.models);
        setModelState((m) => (m && d.models!.includes(m) ? m : d.models![0]!));
      }
      if (d?.favorites) setFavorites(d.favorites);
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
    return () => window.removeEventListener('focus', onFocus);
  }, [loadModels]);

  const setModel = useCallback((m: string) => {
    setModelState(m);
    localStorage.setItem('owlchat_model', m);
  }, []);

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
      setActiveChatId(id);
      setPendingLink(null);
      setPendingPins([]);
      void loadChatSkills(id);
      const r = await fetch(`/api/chats/${id}`);
      if (r.ok) {
        const data = (await r.json()) as { messages: ChatMessage[] };
        setMessages(data.messages);
      }
    },
    [loadChatSkills]
  );

  const newChat = useCallback(() => {
    setActiveChatId(null);
    setMessages([]);
    setPendingLink(null);
    setPinnedSkills([]);
    setPendingPins([]);
  }, []);

  const deleteChat = useCallback(
    async (id: number) => {
      await fetch(`/api/chats/${id}`, { method: 'DELETE' });
      if (activeChatId === id) newChat();
      void refreshChats();
    },
    [activeChatId, newChat, refreshChats]
  );

  const send = useCallback(
    async (content: string) => {
      if (stream.streaming) return;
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
        setActiveChatId(chatId);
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
      setStream({ streaming: true, streamContent: '', streamModel: null, thinking: '', steps: [] });

      const ac = new AbortController();
      abortRef.current = ac;
      // `full` di luar try — stopStream() membaca parsialnya di catch.
      let full = '';

      try {
        const r = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({
            chatId,
            model: model || undefined,
            effort,
            content,
            fileIds: pendingFiles.map((f) => f.id),
            link: pendingLink ?? undefined,
          }),
        });
        setPendingFiles([]);
        setPendingLink(null);
        if (!r.ok || !r.body) {
          const err = (await r.json().catch(() => ({}))) as { error?: string; detail?: string };
          if (r.status === 402) {
            setQuotaBlocked(err.detail ?? err.error ?? 'Kuota habis');
          }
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
              setStream((s) => ({ ...s, streaming: true, streamContent: full, streamModel: finalModel }));
            } else if (event === 'replace') {
              // Server memotong pengulangan degeneratif — ganti seluruh teks.
              full = data.content as string;
              setStream((s) => ({ ...s, streaming: true, streamContent: full, streamModel: finalModel }));
            } else if (event === 'thinking') {
              thinkBuf += data.text as string;
              setStream((s) => ({ ...s, thinking: thinkBuf }));
            } else if (event === 'tool') {
              stepBuf.push({ tool: data.tool as string, args: (data.args as string) ?? '' });
              setStream((s) => ({ ...s, steps: [...stepBuf] }));
            } else if (event === 'done') {
              finalModel = (data.model as string) ?? finalModel;
              usage = (data.usage as ChatMessage['usage']) ?? null;
              doneFiles = (data.files as PreviewFile[]) ?? [];
              doneTrace = (data.toolTrace as ChatMessage['toolCalls']) ?? null;
              doneThinking = (data.thinking as string | null) ?? null;
            } else if (event === 'error') {
              streamError = (data.error as string) ?? 'Kesalahan tak dikenal';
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
        setMessages((m) => [
          ...m,
          {
            id: Date.now(),
            role: 'assistant',
            content: full,
            model: finalModel,
            usage,
            toolCalls: doneTrace,
            thinking: doneThinking,
            files: doneFiles,
            createdAt: new Date().toISOString(),
          },
        ]);
        if (messages.length === 0) void refreshChats();
        else void refreshChats();
        // Buka pratinjau otomatis kalau tool menghasilkan file.
        if (doneFiles.length > 0) setPreviewFile(doneFiles[0]!);
      } catch {
        // Stop oleh user: simpan jawaban parsial sebagai pesan biasa, bukan error.
        if (ac.signal.aborted) {
          setMessages((m) =>
            full.trim()
              ? [
                  ...m,
                  {
                    id: Date.now(),
                    role: 'assistant' as const,
                    content: `${full}\n\n_(dihentikan)_`,
                    model: null,
                    usage: null,
                    createdAt: new Date().toISOString(),
                  },
                ]
              : m
          );
          return;
        }
        // fetch/reader lempar (jaringan putus di sisi klien) — tanpa catch,
        // send() gagal senyap dan user tidak tahu harus menyambung.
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
      } finally {
        setStream({
          streaming: false,
          streamContent: '',
          streamModel: null,
          thinking: '',
          steps: [],
        });
      }
    },
    [activeChatId, model, effort, pendingFiles, pendingLink, pendingPins, refreshChats, stream.streaming]
  );

  return (
    <ChatContext.Provider
      value={{
        chats,
        activeChatId,
        messages,
        stream,
        stopStream: () => abortRef.current?.abort(),
        defaultModel,
        models,
        favorites,
        toggleFavorite,
        model,
        setModel,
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
        newChat,
        deleteChat,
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
