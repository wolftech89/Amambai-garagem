import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import {
  CRM_ACTIVE_STAGES,
  CRM_STAGE_LABELS,
  type CrmProcess,
  type CrmProcessStage,
  type CrmSnapshot,
} from '../../types/crm';
import { formatCurrency, formatDateBR } from '../../utils/format';

interface CrmPipelineTabProps {
  data: CrmSnapshot;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export const CrmPipelineTab: React.FC<CrmPipelineTabProps> = ({
  data,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<CrmProcess | null>(null);
  const [busy, setBusy] = useState(false);

  const [formContatoId, setFormContatoId] = useState('');
  const [formCodigo, setFormCodigo] = useState('');
  const [formTitulo, setFormTitulo] = useState('');
  const [formEtapa, setFormEtapa] = useState<CrmProcessStage>('novo');
  const [formResp, setFormResp] = useState('Equipe');
  const [formValor, setFormValor] = useState('0');
  const [formProximaAcao, setFormProximaAcao] = useState('');
  const [formProximaEm, setFormProximaEm] = useState(
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );

  const [editEtapa, setEditEtapa] = useState<CrmProcessStage>('novo');
  const [editProximaAcao, setEditProximaAcao] = useState('');
  const [editProximaEm, setEditProximaEm] = useState('');
  const [editNotaInterna, setEditNotaInterna] = useState('');
  const [editRascunhoCliente, setEditRascunhoCliente] = useState('');

  const contactMap = useMemo(
    () => new Map(data.contacts.map((c) => [c.id, c])),
    [data.contacts]
  );

  const daysSince = (iso: string) =>
    Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / (24 * 60 * 60 * 1000)));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/crm/processes', {
        method: 'POST',
        body: JSON.stringify({
          contatoId: formContatoId,
          codigo: formCodigo.trim(),
          titulo: formTitulo.trim(),
          etapa: formEtapa,
          responsavel: formResp.trim(),
          valor: Number(formValor) || 0,
          proximaAcao: formProximaAcao.trim(),
          proximaAcaoEm: `${formProximaEm}T12:00:00.000Z`,
        }),
      });
      setShowCreate(false);
      setFormCodigo('');
      setFormTitulo('');
      setFormProximaAcao('');
      await onRefresh();
      notify('Processo cadastrado com próxima ação obrigatória.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao criar processo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (p: CrmProcess) => {
    setEditing(p);
    setEditEtapa(p.etapa);
    setEditProximaAcao(p.proximaAcao);
    setEditProximaEm(p.proximaAcaoEm.slice(0, 10));
    setEditNotaInterna('');
    setEditRascunhoCliente('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ approval: unknown }>(`/api/crm/processes/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          etapa: editEtapa,
          proximaAcao: editProximaAcao.trim(),
          proximaAcaoEm: `${editProximaEm}T12:00:00.000Z`,
          notaInterna: editNotaInterna.trim() || undefined,
          rascunhoCliente: editRascunhoCliente.trim() || undefined,
        }),
      });
      setEditing(null);
      await onRefresh();
      notify(
        res.approval
          ? 'Processo atualizado e rascunho enviado para aprovação no Telegram.'
          : 'Processo atualizado.'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao atualizar processo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-white">Funil de processos</h3>
          <p className="text-xs text-slate-400">
            Alerta automático para cards parados há {data.settings.diasRotting}+ dias e próxima ação obrigatória em cada etapa.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormContatoId(data.contacts[0]?.id || '');
            setShowCreate(true);
          }}
          disabled={data.contacts.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-xs font-medium hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Novo processo
        </button>
      </div>

      {data.contacts.length === 0 && (
        <div className="hud-panel p-6 text-center text-sm text-slate-400">
          Cadastre primeiro um contato na aba <strong>Inbox 360</strong> para abrir processos no funil.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        {CRM_ACTIVE_STAGES.map((stage) => {
          const cards = data.processes.filter((p) => p.etapa === stage);
          const stageSum = cards.reduce((acc, p) => acc + p.valor, 0);
          return (
            <div key={stage} className="bg-[#10151D] border border-cyan-500/20 rounded-xl p-3 space-y-2.5 min-h-[260px]">
              <div className="pb-2 border-b border-cyan-500/20">
                <p className="text-xs font-semibold text-slate-100">
                  {CRM_STAGE_LABELS[stage]} ({cards.length})
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-400">
                  {formatCurrency(stageSum)}
                </p>
              </div>
              {cards.length === 0 ? (
                <p className="text-[11px] text-slate-400 py-4 text-center">Vazio</p>
              ) : (
                cards.map((p) => {
                  const parado = daysSince(p.ultimaAtualizacaoEm);
                  const rotting = parado >= data.settings.diasRotting;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openEdit(p)}
                      className={`w-full text-left bg-[#141A23] border rounded-lg p-3 space-y-1 hover:border-cyan-400/60 transition-colors cursor-pointer ${
                        rotting ? 'border-rose-500/45' : 'border-cyan-500/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-semibold text-slate-400">
                          {p.codigo}
                        </span>
                        {rotting && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-400">
                            <AlertTriangle className="w-3 h-3" />
                            {parado}d parado
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-slate-100 line-clamp-2">{p.titulo}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {contactMap.get(p.contatoId)?.nome || 'Contato'}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-100">
                        {formatCurrency(p.valor)}
                      </p>
                      <p className="pt-1 border-t border-slate-800/80 text-[10px] text-slate-400 truncate">
                        Próx.: {p.proximaAcao} ({formatDateBR(p.proximaAcaoEm)})
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          );
        })}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="bg-[#141A23] rounded-xl border border-cyan-500/20 w-full max-w-md p-5 space-y-3"
          >
            <h3 className="text-base font-semibold text-white">Novo processo</h3>
            <select
              required
              value={formContatoId}
              onChange={(e) => setFormContatoId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            >
              <option value="">Selecione o contato...</option>
              {data.contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome} ({c.telefone})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={formCodigo}
                onChange={(e) => setFormCodigo(e.target.value.toUpperCase())}
                placeholder="Código (ex.: PROC-101)"
                className="px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
              />
              <input
                type="number"
                step="0.01"
                value={formValor}
                onChange={(e) => setFormValor(e.target.value)}
                placeholder="Valor (R$)"
                className="px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
              />
            </div>
            <input
              required
              value={formTitulo}
              onChange={(e) => setFormTitulo(e.target.value)}
              placeholder="Título / serviço"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={formEtapa}
                onChange={(e) => setFormEtapa(e.target.value as CrmProcessStage)}
                className="px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
              >
                {CRM_ACTIVE_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {CRM_STAGE_LABELS[st]}
                  </option>
                ))}
              </select>
              <input
                required
                value={formResp}
                onChange={(e) => setFormResp(e.target.value)}
                placeholder="Responsável"
                className="px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
              />
            </div>
            <input
              required
              value={formProximaAcao}
              onChange={(e) => setFormProximaAcao(e.target.value)}
              placeholder="Próxima ação obrigatória"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <input
              required
              type="date"
              value={formProximaEm}
              onChange={(e) => setFormProximaEm(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3.5 py-2 rounded-lg border border-cyan-500/25 text-sm text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 cursor-pointer"
              >
                Criar processo
              </button>
            </div>
          </form>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="bg-[#141A23] rounded-xl border border-cyan-500/20 w-full max-w-md p-5 space-y-3"
          >
            <h3 className="text-base font-semibold text-white">
              {editing.codigo} — {editing.titulo}
            </h3>
            <select
              value={editEtapa}
              onChange={(e) => setEditEtapa(e.target.value as CrmProcessStage)}
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            >
              {(Object.keys(CRM_STAGE_LABELS) as CrmProcessStage[]).map((st) => (
                <option key={st} value={st}>
                  {CRM_STAGE_LABELS[st]}
                </option>
              ))}
            </select>
            <input
              required
              value={editProximaAcao}
              onChange={(e) => setEditProximaAcao(e.target.value)}
              placeholder="Próxima ação obrigatória"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <input
              required
              type="date"
              value={editProximaEm}
              onChange={(e) => setEditProximaEm(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <textarea
              rows={2}
              value={editNotaInterna}
              onChange={(e) => setEditNotaInterna(e.target.value)}
              placeholder="Nota interna da equipe (opcional)"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <textarea
              rows={2}
              value={editRascunhoCliente}
              onChange={(e) => setEditRascunhoCliente(e.target.value)}
              placeholder="Rascunho para enviar ao cliente (vai para aprovação no Telegram)"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 rounded-lg border border-cyan-500/25 text-sm text-slate-300 cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 cursor-pointer"
              >
                Salvar atualização
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
