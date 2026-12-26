import React, { useMemo, useState } from 'react';
import { Wrench, Pencil, Trash2, Download, Search, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  MAINTENANCE_STATUS_LABELS,
  MAINTENANCE_TYPE_LABELS,
  type Maintenance,
  type MaintenanceStatus,
  type MaintenanceType,
} from '../types';
import {
  exportToCsv,
  formatCurrency,
  formatDateBR,
  formatKm,
  todayISO,
} from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export const MaintenanceView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { role } = useAuth();
  const { buses, maintenances, saveMaintenance, deleteMaintenance } = useData();
  const { showToast } = useToast();
  const canCreate = role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico';
  const canDelete = role === 'admin_ti';

  const [statusFilter, setStatusFilter] = useState<'todos' | MaintenanceStatus>('todos');
  const [busFilter, setBusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Maintenance | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({
    busId: '',
    data: todayISO(),
    tipo: 'preventiva' as MaintenanceType,
    descricao: '',
    pecas: '',
    fornecedorOficina: '',
    kmNoServico: '',
    valor: '',
    status: 'agendada' as MaintenanceStatus,
    proximaRevisaoKm: '',
    proximaRevisaoData: '',
  });

  const openCreateModal = React.useCallback(() => {
    setEditing(null);
    const firstBus = buses.find((b) => b.id === busFilter) || buses[0];
    setForm({
      busId: firstBus?.id || '',
      data: todayISO(),
      tipo: 'preventiva',
      descricao: '',
      pecas: '',
      fornecedorOficina: '',
      kmNoServico: firstBus ? String(firstBus.kmAtual) : '0',
      valor: '0',
      status: 'agendada',
      proximaRevisaoKm: '',
      proximaRevisaoData: '',
    });
    setFormOpen(true);
  }, [buses, busFilter]);

  React.useEffect(() => {
    if (openCreateSignal > 0 && canCreate) {
      openCreateModal();
    }
  }, [openCreateSignal, canCreate, openCreateModal]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return maintenances.filter((m) => {
      if (statusFilter !== 'todos' && m.status !== statusFilter) return false;
      if (busFilter && m.busId !== busFilter) return false;
      if (dateFrom && m.data < dateFrom) return false;
      if (dateTo && m.data > dateTo) return false;
      if (q) {
        const text = `${m.busPrefixo || ''} ${m.descricao} ${m.pecas || ''} ${m.fornecedorOficina || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [maintenances, statusFilter, busFilter, dateFrom, dateTo, search]);

  const totalValor = filtered.reduce((acc, m) => acc + m.valor, 0);
  const abertasFiltradas = filtered.filter((m) => m.status !== 'concluida').length;

  const openEdit = (m: Maintenance) => {
    setEditing(m);
    setForm({
      busId: m.busId,
      data: m.data,
      tipo: m.tipo,
      descricao: m.descricao,
      pecas: m.pecas || '',
      fornecedorOficina: m.fornecedorOficina || '',
      kmNoServico: String(m.kmNoServico),
      valor: String(m.valor),
      status: m.status,
      proximaRevisaoKm: m.proximaRevisaoKm ? String(m.proximaRevisaoKm) : '',
      proximaRevisaoData: m.proximaRevisaoData || '',
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.busId) {
      showToast('Selecione um ônibus.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveMaintenance(
        {
          busId: form.busId,
          data: form.data,
          tipo: form.tipo,
          descricao: form.descricao.trim(),
          kmNoServico: Number(form.kmNoServico || 0),
          valor: Number(form.valor || 0),
          status: form.status,
          ...(form.pecas.trim() ? { pecas: form.pecas.trim() } : {}),
          ...(form.fornecedorOficina.trim() ? { fornecedorOficina: form.fornecedorOficina.trim() } : {}),
          ...(form.proximaRevisaoKm ? { proximaRevisaoKm: Number(form.proximaRevisaoKm) } : {}),
          ...(form.proximaRevisaoData ? { proximaRevisaoData: form.proximaRevisaoData } : {}),
          origem: editing?.origem || 'web',
        },
        editing?.id
      );
      setFormOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar manutenção.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const statusTone = (st: MaintenanceStatus) =>
    st === 'concluida'
      ? 'text-emerald-400'
      : st === 'em_andamento'
        ? 'text-amber-400'
        : 'text-slate-400';

  const handleExport = () => {
    exportToCsv(
      `manutencoes-${todayISO()}.csv`,
      ['Data', 'Ônibus', 'Tipo', 'Descrição', 'Peças', 'Oficina', 'KM Serviço', 'Valor', 'Status'],
      filtered.map((m) => [
        m.data,
        m.busPrefixo || m.busId,
        MAINTENANCE_TYPE_LABELS[m.tipo],
        m.descricao,
        m.pecas ?? '',
        m.fornecedorOficina ?? '',
        m.kmNoServico,
        m.valor,
        MAINTENANCE_STATUS_LABELS[m.status],
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-cyan-500/15 rounded-lg overflow-x-auto max-w-full">
            {(['todos', 'agendada', 'em_andamento', 'concluida'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st ? 'bg-[#141A23] text-slate-100 shadow-xs' : 'text-slate-400 hover:text-cyan-100'
                }`}
              >
                {st === 'todos' ? 'Todas' : MAINTENANCE_STATUS_LABELS[st]}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] flex-1 sm:flex-none">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar serviço, peça, oficina"
              className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>

          <select
            value={busFilter}
            onChange={(e) => setBusFilter(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-200"
          >
            <option value="">Todos os ônibus</option>
            {buses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.prefixo} · {b.placa}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              aria-label="Data inicial"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-mono text-slate-200"
            />
            <span className="text-slate-500">até</span>
            <input
              type="date"
              aria-label="Data final"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-mono text-slate-200"
            />
          </div>

          {(statusFilter !== 'todos' || busFilter || search || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('todos');
                setBusFilter('');
                setSearch('');
                setDateFrom('');
                setDateTo('');
              }}
              className="text-xs font-medium text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center justify-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-medium text-slate-300 hover:bg-cyan-500/10 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Exportar CSV
        </button>
      </div>

      <div className="hud-panel p-4 flex flex-wrap items-center gap-x-8 gap-y-2 text-sm">
        <div>
          <span className="text-xs text-slate-400 block">Ordens filtradas</span>
          <span className="font-mono tabular-nums font-semibold text-slate-100">{filtered.length}</span>
        </div>
        <div>
          <span className="text-xs text-slate-400 block">Em aberto</span>
          <span className={`font-mono tabular-nums font-semibold ${abertasFiltradas > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
            {abertasFiltradas}
          </span>
        </div>
        <div>
          <span className="text-xs text-slate-400 block">Total investido</span>
          <span className="font-mono tabular-nums font-semibold text-slate-100">{formatCurrency(totalValor)}</span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="hud-panel p-8 text-center">
          <Wrench className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-100">Nenhuma manutenção encontrada</p>
          <p className="mt-1 text-xs text-slate-400">
            Registre serviços preventivos ou corretivos com data, peças e valor.
          </p>
          {canCreate && maintenances.length === 0 && buses.length > 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registrar manutenção
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="hidden md:block hud-panel overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-cyan-500/20 bg-[#10151D] text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Ônibus</th>
                  <th className="py-3 px-4">Serviço / Tipo</th>
                  <th className="py-3 px-4 text-right">KM</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {filtered.map((m) => {
                  const lockedForNonAdmin = m.status === 'concluida' && role !== 'admin_ti';
                  return (
                    <tr key={m.id} className="hover:bg-cyan-500/10">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-300">
                        {formatDateBR(m.data)}
                      </td>
                      <td className="py-3 px-4 font-mono font-medium text-slate-100">{m.busPrefixo || '—'}</td>
                      <td className="py-3 px-4">
                        <div className="text-slate-100">{m.descricao}</div>
                        <div className="text-xs text-slate-400">
                          {MAINTENANCE_TYPE_LABELS[m.tipo]}
                          {m.fornecedorOficina ? ` · ${m.fornecedorOficina}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {formatKm(m.kmNoServico)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-100">
                        {formatCurrency(m.valor)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium ${statusTone(m.status)}`}>
                        {MAINTENANCE_STATUS_LABELS[m.status]}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          {canCreate && !lockedForNonAdmin && (
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="p-2 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                              aria-label="Editar manutenção"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete &&
                            (confirmDeleteId === m.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void deleteMaintenance(m.id).then(() => setConfirmDeleteId(null))}
                                  className="px-2 py-1 rounded bg-rose-500 text-white text-[11px] font-semibold hover:bg-rose-400 cursor-pointer"
                                >
                                  Excluir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(m.id)}
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                aria-label="Excluir manutenção"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-3">
            {filtered.map((m) => {
              const lockedForNonAdmin = m.status === 'concluida' && role !== 'admin_ti';
              return (
                <div key={m.id} className="hud-panel p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-100 truncate">{m.descricao}</p>
                      <p className="text-xs text-slate-400 font-mono tabular-nums">
                        {m.busPrefixo || 'Ônibus'} · {formatDateBR(m.data)} · {MAINTENANCE_TYPE_LABELS[m.tipo]}
                      </p>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${statusTone(m.status)}`}>
                      {MAINTENANCE_STATUS_LABELS[m.status]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800/80">
                    <span className="font-mono tabular-nums text-slate-400">{formatKm(m.kmNoServico)}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-100">
                      {formatCurrency(m.valor)}
                    </span>
                  </div>
                  {((canCreate && !lockedForNonAdmin) || canDelete) && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                      {canCreate && !lockedForNonAdmin && (
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="px-3 py-2 min-h-[40px] rounded-lg border border-cyan-500/20 text-xs font-medium text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                        >
                          Editar
                        </button>
                      )}
                      {canDelete &&
                        (confirmDeleteId === m.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void deleteMaintenance(m.id).then(() => setConfirmDeleteId(null))}
                              className="px-2.5 py-2 min-h-[40px] rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 cursor-pointer"
                            >
                              Excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-2 min-h-[40px] rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(m.id)}
                            className="px-3 py-2 min-h-[40px] rounded-lg border border-rose-500/25 text-xs font-medium text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                          >
                            Excluir
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar manutenção' : 'Registrar manutenção'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="maint-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Registrar'}
            </button>
          </>
        }
      >
        <form id="maint-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Ônibus *</label>
            <select
              required
              disabled={Boolean(editing)}
              value={form.busId}
              onChange={(e) => {
                const bus = buses.find((b) => b.id === e.target.value);
                setForm({
                  ...form,
                  busId: e.target.value,
                  kmNoServico: bus ? String(bus.kmAtual) : form.kmNoServico,
                });
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23] disabled:bg-slate-900/60 disabled:text-slate-500"
            >
              <option value="">Selecione...</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.prefixo} · {b.placa}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Data *</label>
            <input
              type="date"
              required
              value={form.data}
              onChange={(e) => setForm({ ...form, data: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Tipo *</label>
            <select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value as MaintenanceType })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {(Object.keys(MAINTENANCE_TYPE_LABELS) as MaintenanceType[]).map((t) => (
                <option key={t} value={t}>
                  {MAINTENANCE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Status *</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as MaintenanceStatus })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="agendada">Agendada</option>
              <option value="em_andamento">Em andamento</option>
              <option value="concluida">Concluída</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Descrição do serviço *</label>
            <input
              required
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              placeholder="Ex: Troca de óleo e filtros"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">KM no serviço *</label>
            <input
              type="number"
              required
              min={0}
              value={form.kmNoServico}
              onChange={(e) => setForm({ ...form, kmNoServico: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Valor total (R$) *</label>
            <input
              type="number"
              required
              min={0}
              step="0.01"
              value={form.valor}
              onChange={(e) => setForm({ ...form, valor: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Oficina / Fornecedor</label>
            <input
              value={form.fornecedorOficina}
              onChange={(e) => setForm({ ...form, fornecedorOficina: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Próxima revisão (KM)</label>
            <input
              type="number"
              min={0}
              value={form.proximaRevisaoKm}
              onChange={(e) => setForm({ ...form, proximaRevisaoKm: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Próxima revisão (Data)</label>
            <input
              type="date"
              value={form.proximaRevisaoData}
              onChange={(e) => setForm({ ...form, proximaRevisaoData: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Peças utilizadas</label>
            <textarea
              rows={2}
              value={form.pecas}
              onChange={(e) => setForm({ ...form, pecas: e.target.value })}
              placeholder="Opcional"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
