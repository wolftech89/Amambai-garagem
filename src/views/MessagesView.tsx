import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Code2,
  Hash,
  RefreshCw,
  Search,
  Send,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { isOwnerTiUser } from '../firebase';
import { useToast } from '../components/Toast';
import type { ChatParticipant } from '../types';
import { formatDateTimeBR } from '../utils/format';

function makeConversationId(a: string, b: string): string {
  if (a === 'geral' || b === 'geral') return 'geral';
  const sorted = [a, b].sort();
  return `dm__${sorted[0]}__${sorted[1]}`;
}

export const MessagesView: React.FC = () => {
  const { user, profile } = useAuth();
  const isOwnerTi = isOwnerTiUser(profile?.email || user?.email);
  const {
    messages,
    chatDirectory,
    sendMessage,
    markMessagesRead,
    refreshChatDirectory,
  } = useData();
  const { showToast } = useToast();

  const myUid = profile?.uid || '';
  const [selectedId, setSelectedId] = useState<string>('geral');
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [draft, setDraft] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [showApiInfo, setShowApiInfo] = useState<boolean>(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void refreshChatDirectory();
    markMessagesRead();
  }, [refreshChatDirectory, markMessagesRead]);

  // Keep refreshing messages every 20s while chat is open so OpenBot replies appear promptly
  useEffect(() => {
    const timer = setInterval(() => {
      void refreshChatDirectory();
    }, 20000);
    return () => clearInterval(timer);
  }, [refreshChatDirectory]);

  const participants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chatDirectory.filter((p) => {
      if (p.type === 'user' && p.id === myUid) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q)
      );
    });
  }, [chatDirectory, myUid, search]);

  const generalChannel = participants.find((p) => p.type === 'channel');
  const userContacts = participants.filter((p) => p.type === 'user');
  const agentContacts = participants.filter((p) => p.type === 'agent');

  const selectedParticipant: ChatParticipant = useMemo(() => {
    const found = chatDirectory.find((p) => p.id === selectedId);
    if (found) return found;
    return {
      id: 'geral',
      name: 'Canal Geral da Garagem',
      type: 'channel',
      subtitle: 'Todos os colaboradores e agentes',
    };
  }, [chatDirectory, selectedId]);

  const activeConversationId = useMemo(
    () => makeConversationId(myUid, selectedParticipant.id),
    [myUid, selectedParticipant.id]
  );

  const threadMessages = useMemo(() => {
    return messages.filter((m) => {
      if (selectedParticipant.type === 'channel') {
        return m.recipientType === 'channel' || m.conversationId === 'geral';
      }
      return (
        m.conversationId === activeConversationId ||
        (m.senderId === myUid && m.recipientId === selectedParticipant.id) ||
        (m.senderId === selectedParticipant.id && m.recipientId === myUid)
      );
    });
  }, [messages, selectedParticipant, activeConversationId, myUid]);

  const lastMessageByTarget = useMemo(() => {
    const map = new Map<string, { body: string; createdAtIso: string; senderName: string }>();
    for (const m of messages) {
      let key = 'geral';
      if (m.recipientType !== 'channel') {
        key = m.senderId === myUid ? m.recipientId : m.senderId;
      }
      const prev = map.get(key);
      if (!prev || m.createdAtIso >= prev.createdAtIso) {
        map.set(key, {
          body: m.body,
          createdAtIso: m.createdAtIso,
          senderName: m.senderName,
        });
      }
    }
    return map;
  }, [messages, myUid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    if (messages.length > 0) {
      markMessagesRead();
    }
  }, [threadMessages.length, selectedParticipant.id, messages.length, markMessagesRead]);

  const handleSelect = (participant: ChatParticipant) => {
    setSelectedId(participant.id);
    setMobileShowThread(true);
    markMessagesRead();
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshChatDirectory();
      showToast('Conversas e agentes atualizados.', 'success');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await sendMessage(selectedParticipant, text);
      setDraft('');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Não foi possível enviar a mensagem.',
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  const renderParticipantRow = (p: ChatParticipant) => {
    const isSelected = selectedParticipant.id === p.id;
    const preview = lastMessageByTarget.get(p.id);
    return (
      <button
        key={p.id}
        type="button"
        onClick={() => handleSelect(p)}
        className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-2.5 transition-colors cursor-pointer ${
          isSelected
            ? 'bg-cyan-500/15 text-slate-100'
            : 'hover:bg-cyan-500/15 text-slate-200'
        }`}
      >
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
            isSelected
              ? 'bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70'
              : p.type === 'agent'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/45'
                : p.type === 'channel'
                  ? 'bg-cyan-500/15 text-cyan-300'
                  : 'bg-slate-800 text-slate-300'
          }`}
        >
          {p.type === 'channel' && <Hash className="w-4 h-4" />}
          {p.type === 'agent' && <Bot className="w-4 h-4" />}
          {p.type === 'user' && <User className="w-4 h-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium truncate">{p.name}</span>
            {preview && (
              <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                {formatDateTimeBR(preview.createdAtIso).split(' ')[1] || ''}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 truncate">
            {preview ? preview.body : p.subtitle}
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="hud-panel overflow-hidden grid grid-cols-1 lg:grid-cols-[310px_1fr] min-h-[600px] lg:h-[calc(100vh-220px)]">
        {/* Lista de contatos e agentes */}
        <aside
          className={`border-r border-cyan-500/20 flex flex-col min-h-0 ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-cyan-500/20 space-y-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar usuário ou agente..."
                  className="w-full pl-9 pr-3 py-2 min-h-[40px] rounded-lg border border-cyan-500/20 bg-[#10151D] text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/35 focus:border-cyan-400"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                className="p-2 min-w-[40px] min-h-[40px] rounded-lg border border-cyan-500/20 text-slate-400 hover:bg-cyan-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                title="Atualizar conversas e agentes"
                aria-label="Atualizar conversas e agentes"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
            {isOwnerTi && (
              <button
                type="button"
                onClick={() => setShowApiInfo((v) => !v)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/80 text-slate-300 text-xs font-medium hover:bg-cyan-500/20 cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                {showApiInfo ? 'Ocultar guia da API de Mensagens' : 'Integração de agentes IA (API)'}
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {generalChannel && (
              <div className="space-y-1">
                <p className="px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Canal geral
                </p>
                {renderParticipantRow(generalChannel)}
              </div>
            )}

            <div className="space-y-1">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Equipe cadastrada ({userContacts.length})
              </p>
              {userContacts.length === 0 ? (
                <p className="px-3 py-2 text-xs text-slate-400">
                  Nenhum outro colaborador encontrado ainda.
                </p>
              ) : (
                userContacts.map(renderParticipantRow)
              )}
            </div>

            <div className="space-y-1">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Agentes de IA ({agentContacts.length})
              </p>
              {agentContacts.length === 0 ? (
                <p className="px-3 py-2 text-xs text-slate-400">
                  Gere uma chave em API OpenBot com permissão de mensagens para aparecer aqui.
                </p>
              ) : (
                agentContacts.map(renderParticipantRow)
              )}
            </div>
          </div>
        </aside>

        {/* Área da conversa */}
        <section
          className={`flex flex-col min-h-0 ${
            mobileShowThread ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Cabeçalho da conversa */}
          <div className="h-16 px-4 border-b border-cyan-500/20 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileShowThread(false)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-400 hover:bg-cyan-500/15 min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
                aria-label="Voltar para contatos"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  selectedParticipant.type === 'agent'
                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/45'
                    : selectedParticipant.type === 'channel'
                      ? 'bg-cyan-500/15 text-cyan-300'
                      : 'bg-slate-800 text-slate-300'
                }`}
              >
                {selectedParticipant.type === 'channel' && <Hash className="w-4 h-4" />}
                {selectedParticipant.type === 'agent' && <Bot className="w-4 h-4" />}
                {selectedParticipant.type === 'user' && <User className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white truncate">
                  {selectedParticipant.name}
                </h2>
                <p className="text-xs text-slate-400 truncate">
                  {selectedParticipant.type === 'agent'
                    ? `Agente IA · ${selectedParticipant.subtitle}`
                    : selectedParticipant.subtitle}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap hidden sm:inline">
              {threadMessages.length} msg
            </span>
          </div>

          {/* Guia rápido da API (somente usuário principal T.I quando aberto) */}
          {showApiInfo && isOwnerTi && (
            <div className="bg-[#0D1117] text-cyan-100 border border-cyan-500/20 px-4 py-3 text-xs border-b border-cyan-500/30 shrink-0">
              <div className="flex items-start justify-between gap-2 mb-2">
                <p className="font-semibold text-white">
                  Endpoints REST para agentes OpenBot (escopos: messages:read e messages:write)
                </p>
                <button
                  type="button"
                  onClick={() => setShowApiInfo(false)}
                  className="text-slate-400 hover:text-cyan-100 cursor-pointer"
                  aria-label="Fechar guia"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1 font-mono text-[11px] text-slate-300 overflow-x-auto">
                <p>GET /api/v1/directory — lista canal geral, usuários e agentes</p>
                <p>GET /api/v1/messages?with=geral|{myUid || 'UID'} — lê mensagens do agente</p>
                <p>
                  POST /api/v1/messages —{' '}
                  {`{ "recipientId": "geral", "body": "Resumo da frota enviado pelo agente" }`}
                </p>
              </div>
            </div>
          )}

          {/* Lista de mensagens */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0D1117]">
            {threadMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                {selectedParticipant.type === 'agent' ? (
                  <Bot className="w-8 h-8 text-slate-300 mb-2" />
                ) : selectedParticipant.type === 'channel' ? (
                  <Hash className="w-8 h-8 text-slate-300 mb-2" />
                ) : (
                  <User className="w-8 h-8 text-slate-300 mb-2" />
                )}
                <p className="text-sm font-medium text-slate-300">
                  Nenhuma mensagem nesta conversa ainda
                </p>
                <p className="mt-1 text-xs text-slate-400 max-w-sm">
                  {selectedParticipant.type === 'agent'
                    ? 'Envie uma instrução ou pergunta abaixo. O agente lerá via GET /api/v1/messages e poderá responder aqui.'
                    : 'Escreva abaixo para iniciar a conversa.'}
                </p>
              </div>
            ) : (
              threadMessages.map((msg) => {
                const isMine = msg.senderId === myUid;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] sm:max-w-[70%] rounded-xl px-3.5 py-2.5 text-sm ${
                        isMine
                          ? 'bg-cyan-500 text-slate-950 font-medium border border-cyan-400/70'
                          : 'bg-[#141A23] border border-cyan-500/20 text-slate-100'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-1.5 mb-1 text-[11px] ${
                          isMine ? 'text-slate-950/90 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {msg.senderType === 'agent' && !isMine && (
                          <Bot className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                        )}
                        <span className="font-medium truncate">
                          {isMine ? 'Você' : msg.senderName}
                        </span>
                        {msg.senderType === 'agent' && !isMine && (
                          <span className="text-[10px] text-cyan-300">Agente IA</span>
                        )}
                        {msg.senderRole && !isMine && msg.senderType !== 'agent' && (
                          <span className="text-[10px] text-slate-400">{msg.senderRole}</span>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.body}</p>
                      <p
                        className={`mt-1 text-[10px] font-mono tabular-nums text-right ${
                          isMine ? 'text-slate-950/80' : 'text-slate-400'
                        }`}
                      >
                        {formatDateTimeBR(msg.createdAtIso)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Campo de envio */}
          <form
            onSubmit={(e) => void handleSend(e)}
            className="p-3 bg-[#141A23] border-t border-cyan-500/20 flex items-end gap-2 shrink-0"
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              rows={1}
              maxLength={2000}
              placeholder={`Mensagem para ${selectedParticipant.name}...`}
              className="flex-1 resize-none px-3.5 py-2.5 min-h-[44px] max-h-32 rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/35 focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] min-w-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Enviar mensagem"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{sending ? 'Enviando...' : 'Enviar'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
