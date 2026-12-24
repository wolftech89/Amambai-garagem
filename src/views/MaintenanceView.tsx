import React, { useMemo, useState } from 'react';
import { Wrench, Pencil, Trash2, Download } from 'lucide-react';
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
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Maintenance | null>(null);
  const [saving, setSaving] = useState(false);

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

  React.useEffect(() => {
    if (openCreateSignal > 0 && canCreate) {
      setEditing(null);
      const firstBus = buses[0];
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
    }
  }, [openCreateSignal, canCreate, buses]);

  const filtered = useMemo(() => {
    return maintenances.filter((m) => {
      if (statusFilter !== 'todos' && m.status !== statusFilter) return false;
      if (busFilter && m.busId !== busFilter) return false;
      return true;
    });
  }, [maintenances, statusFilter, busFilter]);

  const totalValor = filtered.reduce((acc, m) => acc + m.valor, 0);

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
      ? 'text-emerald-700'
      : st === 'em_andamento'
        ? 'text-amber-700'
        : 'text-slate-600';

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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
            {(['todos', 'agendada', 'em_andamento', 'concluida'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'todos' ? 'Todas' : MAINTENANCE_STATUS_LABELS[st]}
              </button>
            ))}
          </div>
          <select
            value={busFilter}
            onChange={(e) => setBusFilter(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
          >
            <option value="">Todos os ônibus</option>
            {buses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.prefixo} · {b.placa}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center justify-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Exportar CSV
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-x-8 gap-y-2 text-sm">
        <div>
          <span className="text-xs text-slate-500 block">Ordens filtradas</span>
          <span className="font-mono tabular-nums font-semibold text-slate-900">{filtered.length}</span>
        </div>
        <div>
          <span className="text-xs text-slate-500 block">Total investido</span>
          <span className="font-mono tabular-nums font-semibold text-slate-900">{formatCurrency(totalValor)}</span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <Wrench className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-900">Nenhuma manutenção encontrada</p>
          <p className="mt-1 text-xs text-slate-500">
            Registre serviços preventivos ou corretivos com data, peças e valor.
          </p>
        </div>
      ) : (
        <>
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Ônibus</th>
                  <th className="py-3 px-4">Serviço / Tipo</th>
                  <th className="py-3 px-4 text-right">KM</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((m) => {
                  const lockedForNonAdmin = m.status === 'concluida' && role !== 'admin_ti';
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700">
                        {formatDateBR(m.data)}
                      </td>
                      <td className="py-3 px-4 font-mono font-medium text-slate-900">{m.busPrefixo || '—'}</td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900">{m.descricao}</div>
                        <div className="text-xs text-slate-500">
                          {MAINTENANCE_TYPE_LABELS[m.tipo]}
                          {m.fornecedorOficina ? ` · ${m.fornecedorOficina}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatKm(m.kmNoServico)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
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
                              className="p-2 rounded-lg text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                              aria-label="Editar manutenção"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void deleteMaintenance(m.id)}
                              className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                              aria-label="Excluir manutenção"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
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
                <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-900 truncate">{m.descricao}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {m.busPrefixo || 'Ônibus'} · {formatDateBR(m.data)} · {MAINTENANCE_TYPE_LABELS[m.tipo]}
                      </p>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${statusTone(m.status)}`}>
                      {MAINTENANCE_STATUS_LABELS[m.status]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                    <span className="font-mono tabular-nums text-slate-600">{formatKm(m.kmNoServico)}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(m.valor)}
                    </span>
                  </div>
                  {canCreate && !lockedForNonAdmin && (
                    <div className="flex justify-end pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => openEdit(m)}
                        className="px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 text-xs font-medium text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                      >
                        Editar
                      </button>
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
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="maint-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Registrar'}
            </button>
          </>
        }
      >
        <form id="maint-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ônibus *</label>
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
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white disabled:bg-slate-100"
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Data *</label>
            <input
              type="date"
              required
              value={form.data}
              onChange={(e) => setForm({ ...form, data: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tipo *</label>
            <select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value as MaintenanceType })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {(Object.keys(MAINTENANCE_TYPE_LABELS) as MaintenanceType[]).map((t) => (
                <option key={t} value={t}>
                  {MAINTENANCE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Status *</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as MaintenanceStatus })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="agendada">Agendada</option>
              <option value="em_andamento">Em andamento</option>
              <option value="concluida">Concluída</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Descrição do serviço *</label>
            <input
              required
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              placeholder="Ex: Troca de óleo e filtros"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">KM no serviço *</label>
            <input
              type="number"
              required
              min={0}
              value={form.kmNoServico}
              onChange={(e) => setForm({ ...form, kmNoServico: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Valor total (R$) *</label>
            <input
              type="number"
              required
              min={0}
              step="0.01"
              value={form.valor}
              onChange={(e) => setForm({ ...form, valor: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Oficina / Fornecedor</label>
            <input
              value={form.fornecedorOficina}
              onChange={(e) => setForm({ ...form, fornecedorOficina: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Próxima revisão (KM)</label>
            <input
              type="number"
              min={0}
              value={form.proximaRevisaoKm}
              onChange={(e) => setForm({ ...form, proximaRevisaoKm: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Peças utilizadas</label>
            <textarea
              rows={2}
              value={form.pecas}
              onChange={(e) => setForm({ ...form, pecas: e.target.value })}
              placeholder="Opcional"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
