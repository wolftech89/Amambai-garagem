import React, { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Lightbulb,
  Plus,
  Search,
  MessageSquareText,
  Pencil,
  Trash2,
  CheckCircle2,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { isOwnerTiUser } from '../firebase';
import {
  TICKET_MODULE_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_TYPE_LABELS,
  type ImprovementTicket,
  type TicketModule,
  type TicketPriority,
  type TicketStatus,
  type TicketType,
} from '../types';
import { formatDateTimeBR } from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export const FeedbackView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { user, profile, role } = useAuth();
  const {
    improvementTickets,
    createImprovementTicket,
    updateImprovementTicket,
    deleteImprovementTicket,
  } = useData();
  const { showToast } = useToast();

  const myUid = user?.uid || profile?.uid || '';
  const isTriageAdmin = role === 'admin_ti' || isOwnerTiUser(profile?.email || user?.email);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'todos' | TicketType>('todos');
  const [statusFilter, setStatusFilter] = useState<'todos' | TicketStatus>('todos');
  const [scopeFilter, setScopeFilter] = useState<'todos' | 'meus'>('todos');

  const [createOpen, setCreateOpen] = useState(false);
  const [editingAuthorTicket, setEditingAuthorTicket] = useState<ImprovementTicket | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    tipo: 'melhoria' as TicketType,
    modulo: 'geral' as TicketModule,
    prioridade: 'media' as TicketPriority,
    titulo: '',
    descricao: '',
  });

  const [triageTicket, setTriageTicket] = useState<ImprovementTicket | null>(null);
  const [triageForm, setTriageForm] = useState({
    status: 'em_analise' as TicketStatus,
    prioridade: 'media' as TicketPriority,
    modulo: 'geral' as TicketModule,
    respostaAdmin: '',
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (openCreateSignal > 0) {
      setEditingAuthorTicket(null);
      setForm({
        tipo: 'melhoria',
        modulo: 'geral',
        prioridade: 'media',
        titulo: '',
        descricao: '',
      });
      setCreateOpen(true);
    }
  }, [openCreateSignal]);

  const counts = useMemo(() => {
    const abertos = improvementTickets.filter((t) => t.status === 'aberto').length;
    const andamento = improvementTickets.filter(
      (t) => t.status === 'em_analise' || t.status === 'em_desenvolvimento'
    ).length;
    const resolvidos = improvementTickets.filter((t) => t.status === 'resolvido').length;
    const bugs = improvementTickets.filter((t) => t.tipo === 'bug' && t.status !== 'resolvido' && t.status !== 'recusado').length;
    return { abertos, andamento, resolvidos, bugs };
  }, [improvementTickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return improvementTickets.filter((t) => {
      if (typeFilter !== 'todos' && t.tipo !== typeFilter) return false;
      if (statusFilter !== 'todos' && t.status !== statusFilter) return false;
      if (scopeFilter === 'meus' && t.autorUid !== myUid) return false;
      if (!q) return true;
      return `${t.titulo} ${t.descricao} ${t.autorNome} ${TICKET_MODULE_LABELS[t.modulo] || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [improvementTickets, typeFilter, statusFilter, scopeFilter, myUid, search]);

  const openEditMine = (t: ImprovementTicket) => {
    setEditingAuthorTicket(t);
    setForm({
      tipo: t.tipo,
      modulo: t.modulo,
      prioridade: t.prioridade,
      titulo: t.titulo,
      descricao: t.descricao,
    });
    setCreateOpen(true);
  };

  const openTriage = (t: ImprovementTicket) => {
    setTriageTicket(t);
    setConfirmDeleteId(null);
    setTriageForm({
      status: t.status,
      prioridade: t.prioridade,
      modulo: t.modulo,
      respostaAdmin: t.respostaAdmin || '',
    });
  };

  const handleSubmitCreateOrEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.titulo.trim().length < 4) {
      showToast('Escreva um título com pelo menos 4 caracteres.', 'error');
      return;
    }
    if (form.descricao.trim().length < 8) {
      showToast('Descreva com mais detalhes (mínimo 8 caracteres).', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingAuthorTicket) {
        await updateImprovementTicket(editingAuthorTicket.id, {
          titulo: form.titulo.trim(),
          descricao: form.descricao.trim(),
          modulo: form.modulo,
          prioridade: form.prioridade,
        });
      } else {
        await createImprovementTicket({
          tipo: form.tipo,
          modulo: form.modulo,
          prioridade: form.prioridade,
          titulo: form.titulo.trim(),
          descricao: form.descricao.trim(),
        });
      }
      setCreateOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar chamado.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTriageSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!triageTicket) return;
    setSaving(true);
    try {
      await updateImprovementTicket(triageTicket.id, {
        status: triageForm.status,
        prioridade: triageForm.prioridade,
        modulo: triageForm.modulo,
        ...(triageForm.respostaAdmin.trim()
          ? {
              respostaAdmin: triageForm.respostaAdmin.trim(),
              respondidoPor: profile?.nome || 'Administração de T.I',
            }
          : {}),
      });
      setTriageTicket(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar triagem.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteImprovementTicket(id);
      setConfirmDeleteId(null);
      if (triageTicket?.id === id) setTriageTicket(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao excluir chamado.', 'error');
    }
  };

  const statusTone = (status: TicketStatus) => {
    switch (status) {
      case 'aberto':
        return 'bg-amber-500/15 text-amber-300 border-amber-400/35';
      case 'em_analise':
        return 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35';
      case 'em_desenvolvimento':
        return 'bg-sky-500/15 text-sky-200 border-sky-400/35';
      case 'resolvido':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35';
      case 'recusado':
        return 'bg-slate-700/40 text-slate-300 border-slate-600/50';
    }
  };

  const priorityTone = (p: TicketPriority) => {
    switch (p) {
      case 'critica':
        return 'text-rose-400';
      case 'alta':
        return 'text-amber-400';
      case 'media':
        return 'text-cyan-300';
      case 'baixa':
        return 'text-slate-400';
    }
  };

  return (
    <div className="space-y-5">
      {/* Resumo */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="hud-panel p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Aguardando triagem</p>
            <p className="mt-1 font-scifi text-2xl font-semibold text-amber-400 tabular-nums">{counts.abertos}</p>
          </div>
          <Clock className="w-6 h-6 text-amber-400/70 shrink-0" />
        </div>
        <div className="hud-panel p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Em análise / dev</p>
            <p className="mt-1 font-scifi text-2xl font-semibold text-cyan-300 tabular-nums">{counts.andamento}</p>
          </div>
          <Lightbulb className="w-6 h-6 text-cyan-400/70 shrink-0" />
        </div>
        <div className="hud-panel p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Bugs ativos</p>
            <p className={`mt-1 font-scifi text-2xl font-semibold tabular-nums ${counts.bugs > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {counts.bugs}
            </p>
          </div>
          <Bug className="w-6 h-6 text-rose-400/70 shrink-0" />
        </div>
        <div className="hud-panel p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Resolvidos</p>
            <p className="mt-1 font-scifi text-2xl font-semibold text-emerald-400 tabular-nums">{counts.resolvidos}</p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-400/70 shrink-0" />
        </div>
      </section>

      {/* Filtros */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar melhoria, bug ou autor"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'todos' | TicketType)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-200"
          >
            <option value="todos">Todos os tipos</option>
            <option value="melhoria">Melhorias</option>
            <option value="bug">Bugs / Erros</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'todos' | TicketStatus)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-200"
          >
            <option value="todos">Todos os status</option>
            {(Object.keys(TICKET_STATUS_LABELS) as TicketStatus[]).map((st) => (
              <option key={st} value={st}>
                {TICKET_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-cyan-500/15 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setScopeFilter('todos')}
            className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
              scopeFilter === 'todos' ? 'bg-[#141A23] text-slate-100' : 'text-slate-400 hover:text-cyan-100'
            }`}
          >
            Todos ({improvementTickets.length})
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('meus')}
            className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
              scopeFilter === 'meus' ? 'bg-[#141A23] text-slate-100' : 'text-slate-400 hover:text-cyan-100'
            }`}
          >
            Meus registros
          </button>
        </div>
      </div>

      {/* Lista de chamados */}
      {filtered.length === 0 ? (
        <div className="hud-panel p-8 text-center">
          <Lightbulb className="w-8 h-8 text-cyan-400/50 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-100">
            {improvementTickets.length === 0
              ? 'Nenhuma melhoria ou bug registrado ainda'
              : 'Nenhum registro encontrado com este filtro'}
          </p>
          <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
            Sugira novos recursos ou reporte erros encontrados no dia a dia para acompanhamento direto da T.I.
          </p>
          {improvementTickets.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingAuthorTicket(null);
                setForm({
                  tipo: 'melhoria',
                  modulo: 'geral',
                  prioridade: 'media',
                  titulo: '',
                  descricao: '',
                });
                setCreateOpen(true);
              }}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-xs hover:bg-cyan-400 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registrar melhoria ou bug
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => {
            const canAuthorEdit = t.autorUid === myUid && t.status === 'aberto';
            return (
              <article key={t.id} className="hud-panel p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          t.tipo === 'bug'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-400/35'
                            : 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35'
                        }`}
                      >
                        {t.tipo === 'bug' ? <Bug className="w-3 h-3" /> : <Lightbulb className="w-3 h-3" />}
                        {TICKET_TYPE_LABELS[t.tipo]}
                      </span>
                      <span className={`px-2 py-0.5 rounded border ${statusTone(t.status)}`}>
                        {TICKET_STATUS_LABELS[t.status]}
                      </span>
                      <span className="text-slate-400">
                        {TICKET_MODULE_LABELS[t.modulo] || t.modulo}
                      </span>
                      <span className={`font-semibold ${priorityTone(t.prioridade)}`}>
                        Prioridade {TICKET_PRIORITY_LABELS[t.prioridade]}
                      </span>
                    </div>

                    <h3 className="font-scifi text-base font-semibold text-white">{t.titulo}</h3>
                    <p className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {t.descricao}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canAuthorEdit && (
                      <button
                        type="button"
                        onClick={() => openEditMine(t)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-cyan-500/25 text-xs text-slate-200 hover:bg-cyan-500/10 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Editar
                      </button>
                    )}
                    {isTriageAdmin && (
                      <button
                        type="button"
                        onClick={() => openTriage(t)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-cyan-400/45 bg-cyan-500/15 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Acompanhar / Responder
                      </button>
                    )}
                  </div>
                </div>

                {t.respostaAdmin && (
                  <div className="p-3.5 rounded-lg border border-cyan-500/25 bg-[#10151D] space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-cyan-300">
                      <MessageSquareText className="w-3.5 h-3.5" />
                      <span>Resposta oficial · {t.respondidoPor || 'T.I / Administração'}</span>
                    </div>
                    <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {t.respostaAdmin}
                    </p>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                  <span>
                    Enviado por <strong className="text-slate-200 font-sans">{t.autorNome}</strong>
                    {t.autorRole ? ` (${t.autorRole})` : ''}
                  </span>
                  <span className="tabular-nums">{formatDateTimeBR(t.createdAtIso)}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal criar / editar próprio chamado */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={editingAuthorTicket ? 'Editar solicitação' : 'Registrar melhoria ou bug'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="feedback-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Enviando...' : editingAuthorTicket ? 'Salvar alterações' : 'Enviar registro'}
            </button>
          </>
        }
      >
        <form id="feedback-form" onSubmit={handleSubmitCreateOrEdit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {!editingAuthorTicket && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Tipo *</label>
              <select
                value={form.tipo}
                onChange={(e) => setForm({ ...form, tipo: e.target.value as TicketType })}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
              >
                <option value="melhoria">Melhoria / Nova função</option>
                <option value="bug">Bug / Erro no sistema</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Área / Módulo *</label>
            <select
              value={form.modulo}
              onChange={(e) => setForm({ ...form, modulo: e.target.value as TicketModule })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {(Object.keys(TICKET_MODULE_LABELS) as TicketModule[]).map((m) => (
                <option key={m} value={m}>
                  {TICKET_MODULE_LABELS[m]}
                </option>
              ))}
            </select>
          </div>

          <div className={editingAuthorTicket ? 'sm:col-span-1' : 'sm:col-span-2'}>
            <label className="block text-xs font-medium text-slate-300 mb-1">Prioridade *</label>
            <select
              value={form.prioridade}
              onChange={(e) => setForm({ ...form, prioridade: e.target.value as TicketPriority })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="baixa">Baixa</option>
              <option value="media">Média</option>
              <option value="alta">Alta</option>
              <option value="critica">Crítica (impede o trabalho)</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Título resumido *</label>
            <input
              required
              maxLength={120}
              value={form.titulo}
              onChange={(e) => setForm({ ...form, titulo: e.target.value })}
              placeholder="Ex: Exportar relatório de abastecimentos por motorista"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Descrição detalhada *</label>
            <textarea
              required
              rows={4}
              maxLength={2000}
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              placeholder="Explique o que precisa melhorar ou como reproduzir o erro encontrado."
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* Modal triagem e resposta admin */}
      <Modal
        open={Boolean(triageTicket)}
        onClose={() => setTriageTicket(null)}
        title="Acompanhamento de Melhoria / Bug"
        subtitle={triageTicket ? `${triageTicket.titulo} · por ${triageTicket.autorNome}` : ''}
        size="lg"
        footer={
          <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              {triageTicket &&
                (confirmDeleteId === triageTicket.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDelete(triageTicket.id)}
                      className="px-3 py-2 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 cursor-pointer"
                    >
                      Confirmar exclusão
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(triageTicket.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-500/35 text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir registro
                  </button>
                ))}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setTriageTicket(null)}
                className="px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="submit"
                form="triage-form"
                disabled={saving}
                className="px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Salvando...' : 'Atualizar chamado'}
              </button>
            </div>
          </div>
        }
      >
        {triageTicket && (
          <form id="triage-form" onSubmit={handleTriageSave} className="space-y-4">
            <div className="p-3.5 rounded-lg border border-cyan-500/20 bg-[#10151D] text-xs text-slate-300 whitespace-pre-wrap">
              {triageTicket.descricao}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Status *</label>
                <select
                  value={triageForm.status}
                  onChange={(e) => setTriageForm({ ...triageForm, status: e.target.value as TicketStatus })}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
                >
                  {(Object.keys(TICKET_STATUS_LABELS) as TicketStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {TICKET_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Prioridade *</label>
                <select
                  value={triageForm.prioridade}
                  onChange={(e) =>
                    setTriageForm({ ...triageForm, prioridade: e.target.value as TicketPriority })
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
                >
                  {(Object.keys(TICKET_PRIORITY_LABELS) as TicketPriority[]).map((p) => (
                    <option key={p} value={p}>
                      {TICKET_PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Módulo *</label>
                <select
                  value={triageForm.modulo}
                  onChange={(e) => setTriageForm({ ...triageForm, modulo: e.target.value as TicketModule })}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
                >
                  {(Object.keys(TICKET_MODULE_LABELS) as TicketModule[]).map((m) => (
                    <option key={m} value={m}>
                      {TICKET_MODULE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Resposta / Acompanhamento oficial
              </label>
              <textarea
                rows={4}
                maxLength={2000}
                value={triageForm.respostaAdmin}
                onChange={(e) => setTriageForm({ ...triageForm, respostaAdmin: e.target.value })}
                placeholder="Informe a previsão, solução aplicada ou observações para o usuário."
                className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
              />
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
