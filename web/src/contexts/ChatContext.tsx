import { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
  previewFile: PreviewFile | null;
  setPreviewFile: (f: PreviewFile | null) => void;
  refreshChats: () => Promise<void>;
  openChat: (id: number) => Promise<void>;
  newChat: () => void;
  deleteChat: (id: number) => Promise<void>;
  send: (content: string) => Promise<void>;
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

  const addFiles = useCallback(async (list: FileList) => {
    for (const f of Array.from(list)) {
      const fd = new FormData();
      fd.append('file', f);
      const r = await fetch('/api/files/upload', { method: 'POST', body: fd });
      if (r.ok) {
        const d = (await r.json()) as { file: PreviewFile };
        setPendingFiles((p) => [...p, d.file]);
      }
    }
  }, []);

  const removePendingFile = useCallback((id: number) => {
    setPendingFiles((p) => p.filter((f) => f.id !== id));
  }, []);

  useEffect(() => {
    if (!user) return;
    fetch('/api/models')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { models?: string[]; favorites?: string[] } | null) => {
        if (d?.models?.length) {
          setModels(d.models);
          setModelState((m) => (m && d.models!.includes(m) ? m : d.models![0]!));
        }
        if (d?.favorites) setFavorites(d.favorites);
      })
      .catch(() => {});
  }, [user]);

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

  useEffect(() => {
    if (user) void refreshChats();
  }, [user, refreshChats]);

  const openChat = useCallback(async (id: number) => {
    setActiveChatId(id);
    const r = await fetch(`/api/chats/${id}`);
    if (r.ok) {
      const data = (await r.json()) as { messages: ChatMessage[] };
      setMessages(data.messages);
    }
  }, []);

  const newChat = useCallback(() => {
    setActiveChatId(null);
    setMessages([]);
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
        void refreshChats();
      }
      const localUser: ChatMessage = {
        id: -Date.now(),
        role: 'user',
        content,
        model: null,
        usage: null,
        files: pendingFiles.map((f) => ({ id: f.id, name: f.name })),        createdAt: new Date().toISOString(),
      };
      setMessages((m) => [...m, localUser]);
      setStream({ streaming: true, streamContent: '', streamModel: null, thinking: '', steps: [] });

      try {
        const r = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId,
            model: model || undefined,
            effort,
            content,
            fileIds: pendingFiles.map((f) => f.id),
          }),
        });
        setPendingFiles([]);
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
        let full = '';
        let finalModel: string | null = null;
        let usage: ChatMessage['usage'] = null;
        let doneFiles: PreviewFile[] = [];
        let thinkBuf = '';
        const stepBuf: ToolStep[] = [];
        let doneTrace: ChatMessage['toolCalls'] = null;
        let doneThinking: string | null = null;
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
            }
          }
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
    [activeChatId, model, effort, pendingFiles, refreshChats, stream.streaming]
  );

  return (
    <ChatContext.Provider
      value={{
        chats,
        activeChatId,
        messages,
        stream,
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
