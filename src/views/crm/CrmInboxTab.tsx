import React, { useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Paperclip,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  User,
} from 'lucide-react';
import type { CrmContact, CrmConversation, CrmSentiment, CrmSnapshot } from '../../types/crm';
import { formatCurrency, formatDateBR, formatDateTimeBR } from '../../utils/format';

interface CrmInboxTabProps {
  data: CrmSnapshot;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

const SENTIMENT_LABEL: Record<CrmSentiment, { text: string; cls: string }> = {
  positivo: { text: 'Positivo', cls: 'text-emerald-400' },
  neutro: { text: 'Neutro', cls: 'text-slate-400' },
  atencao: { text: 'Atenção', cls: 'text-amber-400' },
  irritado: { text: 'Irritado', cls: 'text-rose-400' },
};

export const CrmInboxTab: React.FC<CrmInboxTabProps> = ({ data, apiFetch, onRefresh, notify }) => {
  const [selectedConvId, setSelectedConvId] = useState<string>(data.conversations[0]?.id || '');
  const [statusFilter, setStatusFilter] = useState<string>('todas');
  const [mode, setMode] = useState<'cliente_ia' | 'humano'>('cliente_ia');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newDoc4, setNewDoc4] = useState('');
  const [newMsg, setNewMsg] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const contactMap = useMemo(
    () => new Map<string, CrmContact>(data.contacts.map((c) => [c.id, c])),
    [data.contacts]
  );

  const filteredConversations = useMemo(() => {
    return [...data.conversations]
      .filter((c) => (statusFilter === 'todas' ? true : c.status === statusFilter))
      .sort((a, b) => b.ultimaMensagemEm.localeCompare(a.ultimaMensagemEm));
  }, [data.conversations, statusFilter]);

  const activeConv: CrmConversation | undefined =
    data.conversations.find((c) => c.id === selectedConvId) || filteredConversations[0];
  const activeContact = activeConv ? contactMap.get(activeConv.contatoId) : undefined;
  const activeMessages = useMemo(
    () =>
      activeConv
        ? data.messages
            .filter((m) => m.conversaId === activeConv.id)
            .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
        : [],
    [data.messages, activeConv]
  );
  const contactProcesses = useMemo(
    () => (activeContact ? data.processes.filter((p) => p.contatoId === activeContact.id) : []),
    [data.processes, activeContact]
  );
  const contactCharges = useMemo(
    () => (activeContact ? data.charges.filter((c) => c.contatoId === activeContact.id) : []),
    [data.charges, activeContact]
  );

  const handleStartConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;
    setBusy(true);
    try {
      const contactRes = await apiFetch<{ data: CrmContact }>('/api/crm/contacts', {
        method: 'POST',
        body: JSON.stringify({
          nome: newName.trim(),
          telefone: newPhone.trim(),
          documentoFinal4: newDoc4.trim(),
          origem: 'whatsapp',
        }),
      });
      if (newMsg.trim()) {
        const inbound = await apiFetch<{ data: { conversation: CrmConversation } }>(
          '/api/crm/inbox/inbound',
          {
            method: 'POST',
            body: JSON.stringify({
              contatoId: contactRes.data.id,
              canal: 'whatsapp',
              texto: newMsg.trim(),
              runAi: data.integrations.geminiConfigured,
            }),
          }
        );
        setSelectedConvId(inbound.data.conversation.id);
      }
      setShowNewModal(false);
      setNewName('');
      setNewPhone('');
      setNewDoc4('');
      setNewMsg('');
      await onRefresh();
      notify('Contato criado e conversa iniciada.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao iniciar atendimento.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !activeContact || !draft.trim() || busy) return;
    setBusy(true);
    try {
      if (mode === 'cliente_ia') {
        await apiFetch('/api/crm/inbox/inbound', {
          method: 'POST',
          body: JSON.stringify({
            contatoId: activeContact.id,
            canal: activeConv.canal,
            texto: draft.trim(),
            runAi: true,
          }),
        });
        notify('Mensagem processada pelo Gerenciador e agente Gemini.');
      } else {
        await apiFetch(`/api/crm/conversations/${activeConv.id}/reply`, {
          method: 'POST',
          body: JSON.stringify({ texto: draft.trim() }),
        });
        notify('Resposta humana enviada.');
      }
      setDraft('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao processar mensagem.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopilot = async () => {
    if (!activeConv || busy) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ data: { respostaPronta: string } }>(
        `/api/crm/conversations/${activeConv.id}/copilot`,
        { method: 'POST' }
      );
      setDraft(res.data.respostaPronta);
      setMode('humano');
      await onRefresh();
      notify('Resumo Copilot e resposta sugerida gerados.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao acionar Copilot.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyIdentity = async () => {
    if (!activeContact) return;
    setBusy(true);
    try {
      await apiFetch(`/api/crm/contacts/${activeContact.id}/verify`, { method: 'POST' });
      await onRefresh();
      notify('Identidade do contato confirmada.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao verificar identidade.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async () => {
    if (!activeConv) return;
    setBusy(true);
    try {
      await apiFetch(`/api/crm/conversations/${activeConv.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ texto: 'Atendimento encerrado. Qualquer dúvida estamos à disposição!', resolver: true }),
      });
      await onRefresh();
      notify('Conversa marcada como resolvida.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao encerrar conversa.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCsat = async (csat: number) => {
    if (!activeConv) return;
    try {
      await apiFetch(`/api/crm/conversations/${activeConv.id}/csat`, {
        method: 'POST',
        body: JSON.stringify({ csat }),
      });
      await onRefresh();
      notify(csat <= 2 ? 'CSAT baixo registrado — alerta encaminhado ao dono.' : `CSAT ${csat}/5 registrado.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao salvar CSAT.', 'error');
    }
  };

  const handleFileSelected = async (file: File) => {
    if (!activeConv) return;
    if (file.size > 2 * 1024 * 1024) {
      notify('Arquivo acima do limite de 2 MB.', 'error');
      return;
    }
    setBusy(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.readAsDataURL(file);
      });
      const contexto = file.type.startsWith('audio/')
        ? 'audio'
        : file.type.startsWith('image/')
          ? 'comprovante_pix'
          : 'documento';
      await apiFetch('/api/crm/media/analyze', {
        method: 'POST',
        body: JSON.stringify({
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          contexto,
          conversaId: activeConv.id,
        }),
      });
      await onRefresh();
      notify('Arquivo analisado pelo Gemini e anexado na conversa.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao analisar arquivo.', 'error');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleQuickTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContact || !taskTitle.trim()) return;
    try {
      await apiFetch('/api/crm/tasks', {
        method: 'POST',
        body: JSON.stringify({
          contatoId: activeContact.id,
          processoId: contactProcesses[0]?.id,
          titulo: taskTitle.trim(),
          dono: 'Equipe',
          venceEm: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        }),
      });
      setTaskTitle('');
      await onRefresh();
      notify('Tarefa criada na ficha.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao criar tarefa.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="hud-panel overflow-hidden grid grid-cols-1 xl:grid-cols-[290px_1fr_300px] min-h-[580px]">
        {/* Coluna 1: Fila */}
        <aside className="border-b xl:border-b-0 xl:border-r border-cyan-500/20 flex flex-col">
          <div className="p-3 border-b border-cyan-500/20 space-y-2">
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-xs font-medium hover:bg-cyan-400 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo contato / testar WhatsApp
            </button>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/20 bg-[#10151D] text-xs text-slate-200"
            >
              <option value="todas">Todas as conversas ({data.conversations.length})</option>
              <option value="aberta">Abertas</option>
              <option value="aguardando_humano">Aguardando humano</option>
              <option value="aguardando_cliente">Aguardando cliente</option>
              <option value="resolvida">Resolvidas</option>
            </select>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80 max-h-[340px] xl:max-h-[600px]">
            {filteredConversations.length === 0 ? (
              <p className="p-5 text-xs text-slate-400 text-center">
                Nenhuma conversa na fila ainda. Clique em "Novo contato / testar WhatsApp" para iniciar.
              </p>
            ) : (
              filteredConversations.map((c) => {
                const contact = contactMap.get(c.contatoId);
                const active = activeConv?.id === c.id;
                const sent = SENTIMENT_LABEL[c.sentimento] || SENTIMENT_LABEL.neutro;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedConvId(c.id)}
                    className={`w-full text-left p-3 transition-colors cursor-pointer ${
                      active ? 'bg-cyan-500/15' : 'hover:bg-cyan-500/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-100 truncate">
                        {contact?.nome || 'Contato'}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        US$ {c.custoIaUsd.toFixed(4)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400 truncate">
                      {c.resumo || c.status.replace('_', ' ')}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className={sent.cls}>{sent.text}</span>
                      <span className="text-slate-400 font-mono tabular-nums">
                        Score {contact?.score ?? 0}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Coluna 2: Conversa */}
        <section className="flex flex-col min-w-0 border-b xl:border-b-0 xl:border-r border-cyan-500/20">
          {!activeConv || !activeContact ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <Bot className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-sm font-medium text-slate-300">Inbox Única pronta</p>
              <p className="mt-1 text-xs text-slate-400 max-w-sm">
                As mensagens do WhatsApp passam pelo Gerenciador (opt-out, horário, validação de identidade e custo) antes de acionar os agentes Gemini.
              </p>
            </div>
          ) : (
            <>
              <div className="p-3 border-b border-cyan-500/20 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-white truncate">
                    {activeContact.nome}{' '}
                    <span className="font-normal text-xs text-slate-400">· {activeConv.canal}</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {activeConv.status.replace('_', ' ')} · {activeConv.tokensEntrada + activeConv.tokensSaida} tokens · US$ {activeConv.custoIaUsd.toFixed(4)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => void handleCopilot()}
                    disabled={busy}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-500/20 bg-[#141A23] text-xs font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                    Copilot
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResolve()}
                    disabled={busy || activeConv.resolvida}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-500/20 bg-[#141A23] text-xs font-medium text-emerald-400 hover:bg-emerald-500/15 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Resolver
                  </button>
                </div>
              </div>

              {activeConv.resumo && (
                <div className="px-4 py-2.5 bg-[#10151D] border-b border-cyan-500/20 text-xs text-slate-300">
                  <span className="font-semibold text-slate-100">Resumo Copilot:</span> {activeConv.resumo}
                  {activeConv.objecaoDetectada && (
                    <span className="ml-2 text-amber-400">· Objeção: {activeConv.objecaoDetectada}</span>
                  )}
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0D1117] max-h-[420px]">
                {activeMessages.map((msg) => {
                  const isClient = msg.autor === 'cliente';
                  return (
                    <div key={msg.id} className={`flex flex-col ${isClient ? 'items-start' : 'items-end'}`}>
                      <div
                        className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm ${
                          isClient
                            ? 'bg-[#141A23] border border-cyan-500/20 text-slate-100'
                            : msg.autor === 'humano'
                              ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/45'
                              : msg.autor === 'sistema'
                                ? 'bg-amber-950/40 border border-amber-500/35 text-amber-200'
                                : 'bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70'
                        }`}
                      >
                        <p className="text-[10px] opacity-80 mb-1 flex items-center gap-1">
                          {msg.autor.startsWith('ia_') && <Bot className="w-3 h-3" />}
                          {isClient && <User className="w-3 h-3" />}
                          <span>
                            {msg.autor === 'cliente'
                              ? activeContact.nome
                              : msg.autor === 'ia_atendimento'
                                ? 'Agente 01 · Atendimento'
                                : msg.autor === 'ia_qualificador'
                                  ? 'Agente 02 · Qualificador'
                                  : msg.autor === 'humano'
                                    ? 'Equipe humana'
                                    : 'Gerenciador'}
                          </span>
                        </p>
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.texto}</p>
                        {msg.ferramentasUsadas && msg.ferramentasUsadas.length > 0 && (
                          <p className="mt-1 text-[10px] opacity-75 font-mono">
                            Ferramentas: {msg.ferramentasUsadas.join(', ')}
                          </p>
                        )}
                        <p className="mt-1 text-[10px] opacity-70 font-mono text-right">
                          {formatDateTimeBR(msg.criadoEm)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 bg-[#141A23] border-t border-cyan-500/20 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMode('cliente_ia')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        mode === 'cliente_ia' ? 'bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70' : 'bg-slate-900/80 text-slate-300'
                      }`}
                    >
                      Simular cliente → IA
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('humano')}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        mode === 'humano' ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/45' : 'bg-slate-900/80 text-slate-300'
                      }`}
                    >
                      Responder humano
                    </button>
                  </div>
                  <div className="flex items-center gap-1 text-slate-400">
                    <span>CSAT:</span>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => void handleCsat(n)}
                        className="p-0.5 hover:scale-110 cursor-pointer"
                        title={`Avaliar CSAT ${n}`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            (activeConv.csat || 0) >= n ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <form onSubmit={(e) => void handleSend(e)} className="flex items-end gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,audio/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFileSelected(f);
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fileRef.current?.click()}
                    className="p-2.5 min-h-[42px] min-w-[42px] rounded-lg border border-cyan-500/25 text-slate-400 hover:bg-cyan-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                    title="Enviar áudio, foto ou PDF para leitura Gemini"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <textarea
                    rows={1}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      mode === 'cliente_ia'
                        ? 'Digite como se fosse o cliente no WhatsApp...'
                        : 'Digite a resposta humana para o cliente...'
                    }
                    className="flex-1 resize-none px-3 py-2 min-h-[42px] max-h-28 rounded-lg border border-cyan-500/25 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400/35"
                  />
                  <button
                    type="submit"
                    disabled={busy || !draft.trim()}
                    className="px-4 py-2.5 min-h-[42px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">{busy ? '...' : 'Enviar'}</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </section>

        {/* Coluna 3: Ficha 360 */}
        <aside className="p-4 space-y-4 overflow-y-auto max-h-[600px]">
          <h3 className="text-sm font-semibold text-white">Ficha 360</h3>
          {!activeContact ? (
            <p className="text-xs text-slate-400">Selecione uma conversa para visualizar histórico, processos, cobranças e validação.</p>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="space-y-1.5 pb-3 border-b border-slate-800/80">
                <p className="text-sm font-semibold text-slate-100">{activeContact.nome}</p>
                <p className="text-slate-400 font-mono">{activeContact.telefone}</p>
                <p className="text-slate-400">
                  Score <strong className="font-mono">{activeContact.score}</strong> ({activeContact.temperatura}) · Risco cancel.{' '}
                  <strong className="font-mono">{activeContact.riscoCancelamento}%</strong>
                </p>
                <div className="pt-1 flex items-center gap-2">
                  {activeContact.identidadeVerificada ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                      <ShieldCheck className="w-4 h-4" />
                      Identidade verificada
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleVerifyIdentity()}
                      className="inline-flex items-center gap-1 text-amber-400 font-medium hover:underline cursor-pointer"
                    >
                      <ShieldAlert className="w-4 h-4" />
                      Confirmar identidade manualmente
                    </button>
                  )}
                </div>
                {activeContact.optOut && (
                  <p className="text-rose-400 font-medium">Opt-out ativo (automação bloqueada)</p>
                )}
              </div>

              <div className="space-y-1.5 pb-3 border-b border-slate-800/80">
                <p className="font-semibold text-slate-200">Processos ({contactProcesses.length})</p>
                {contactProcesses.length === 0 ? (
                  <p className="text-slate-400">Nenhum processo vinculado.</p>
                ) : (
                  contactProcesses.map((p) => (
                    <div key={p.id} className="py-1.5">
                      <p className="font-medium text-slate-100">
                        {p.codigo} · {p.titulo}
                      </p>
                      <p className="text-slate-400 font-mono">
                        {p.etapa} · {formatCurrency(p.valor)}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-1.5 pb-3 border-b border-slate-800/80">
                <p className="font-semibold text-slate-200">Cobranças Pix ({contactCharges.length})</p>
                {contactCharges.length === 0 ? (
                  <p className="text-slate-400">Nenhuma cobrança registrada.</p>
                ) : (
                  contactCharges.map((ch) => (
                    <div key={ch.id} className="py-1">
                      <p className="text-slate-100">{ch.descricao}</p>
                      <p className="text-slate-400 font-mono">
                        {formatCurrency(ch.valor)} · {ch.status} · venc. {formatDateBR(ch.vencimento)}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={(e) => void handleQuickTask(e)} className="space-y-2">
                <p className="font-semibold text-slate-200">Nova tarefa rápida</p>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Retornar ligação..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-cyan-500/25 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 text-cyan-200 border border-cyan-400/45 text-xs font-medium cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </form>
            </div>
          )}
        </aside>
      </div>

      {/* Modal novo contato / teste WhatsApp */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleStartConversation(e)}
            className="bg-[#141A23] rounded-xl border border-cyan-500/20 w-full max-w-md p-5 space-y-3"
          >
            <h3 className="text-base font-semibold text-white">Novo contato / iniciar WhatsApp</h3>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome do cliente"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <input
              required
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Telefone / WhatsApp (ex.: 67999990000)"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <input
              value={newDoc4}
              maxLength={4}
              onChange={(e) => setNewDoc4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="4 últimos dígitos do CPF/CNPJ (opcional — validação)"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
            <textarea
              rows={2}
              value={newMsg}
              onChange={(e) => setNewMsg(e.target.value)}
              placeholder="Primeira mensagem recebida do cliente (opcional)"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-3.5 py-2 rounded-lg border border-cyan-500/25 text-sm text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 cursor-pointer"
              >
                {busy ? 'Salvando...' : 'Iniciar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
