import React, { useMemo, useState } from 'react';
import { Plus, Search, Eye, Pencil, Trash2, Bus as BusIcon, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  BUS_STATUS_LABELS,
  MAINTENANCE_STATUS_LABELS,
  type Bus,
  type BusStatus,
} from '../types';
import { exportToCsv, formatCurrency, formatDateBR, formatKm, formatNumber, todayISO } from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

interface BusFormState {
  prefixo: string;
  placa: string;
  marca: string;
  modelo: string;
  ano: string;
  capacidade: string;
  chassi: string;
  kmAtual: string;
  status: BusStatus;
  linhaId: string;
  observacoes: string;
}

const emptyForm = (): BusFormState => ({
  prefixo: '',
  placa: '',
  marca: '',
  modelo: '',
  ano: String(new Date().getFullYear()),
  capacidade: '46',
  chassi: '',
  kmAtual: '0',
  status: 'ativo',
  linhaId: '',
  observacoes: '',
});

export const FleetView: React.FC<{
  openCreateSignal: number;
}> = ({ openCreateSignal }) => {
  const { role } = useAuth();
  const { buses, lines, fuelLogs, maintenances, financialEntries, saveBus, deleteBus } = useData();
  const { showToast } = useToast();

  const canCreateEdit = role === 'admin_ti' || role === 'gestor_frota';
  const canDelete = role === 'admin_ti';
  const canSeeFinance = role === 'admin_ti' || role === 'gestor';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | BusStatus>('todos');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BusFormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [detailBus, setDetailBus] = useState<Bus | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  React.useEffect(() => {
    if (openCreateSignal > 0 && canCreateEdit) {
      setEditingId(null);
      setForm(emptyForm());
      setFormOpen(true);
    }
  }, [openCreateSignal, canCreateEdit]);

  const lineMap = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return buses.filter((b) => {
      if (statusFilter !== 'todos' && b.status !== statusFilter) return false;
      if (!q) return true;
      return `${b.prefixo} ${b.placa} ${b.marca} ${b.modelo}`.toLowerCase().includes(q);
    });
  }, [buses, search, statusFilter]);

  const openEdit = (bus: Bus) => {
    setEditingId(bus.id);
    setForm({
      prefixo: bus.prefixo,
      placa: bus.placa,
      marca: bus.marca,
      modelo: bus.modelo,
      ano: String(bus.ano),
      capacidade: String(bus.capacidade),
      chassi: bus.chassi || '',
      kmAtual: String(bus.kmAtual),
      status: bus.status,
      linhaId: bus.linhaId || '',
      observacoes: bus.observacoes || '',
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ano = Number(form.ano);
    const capacidade = Number(form.capacidade);
    const kmAtual = Number(form.kmAtual);
    if (!Number.isFinite(ano) || ano < 1970 || ano > 2035) {
      showToast('Informe um ano válido.', 'error');
      return;
    }
    if (!Number.isFinite(capacidade) || capacidade < 1 || capacidade > 160) {
      showToast('Informe uma capacidade válida.', 'error');
      return;
    }
    if (!Number.isFinite(kmAtual) || kmAtual < 0) {
      showToast('Informe um KM atual válido.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveBus(
        {
          prefixo: form.prefixo.trim(),
          placa: form.placa.trim().toUpperCase(),
          marca: form.marca.trim(),
          modelo: form.modelo.trim(),
          ano,
          capacidade,
          ...(form.chassi.trim() ? { chassi: form.chassi.trim() } : {}),
          kmAtual,
          status: form.status,
          ...(form.linhaId ? { linhaId: form.linhaId } : {}),
          ...(form.observacoes.trim() ? { observacoes: form.observacoes.trim() } : {}),
        },
        editingId || undefined
      );
      setFormOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar ônibus.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (bus: Bus) => {
    try {
      await deleteBus(bus.id);
      setConfirmDeleteId(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao excluir ônibus.', 'error');
    }
  };

  const detailStats = useMemo(() => {
    if (!detailBus) return null;
    const fLogs = fuelLogs.filter((f) => f.busId === detailBus.id);
    const mLogs = maintenances.filter((m) => m.busId === detailBus.id);
    const finLogs = financialEntries.filter((e) => e.busId === detailBus.id);
    const totalFuel = fLogs.reduce((a, f) => a + f.valorTotal, 0);
    const totalMaint = mLogs.reduce((a, m) => a + m.valor, 0);
    const totalExtras = finLogs.filter((e) => e.tipo === 'despesa_extra').reduce((a, e) => a + e.valor, 0);
    const totalReceitas = finLogs.filter((e) => e.tipo !== 'despesa_extra').reduce((a, e) => a + e.valor, 0);
    const saldo = totalReceitas - (totalFuel + totalMaint + totalExtras);
    const consumos = fLogs.map((f) => f.consumoKmL).filter((v): v is number => typeof v === 'number' && v > 0);
    const mediaKmL = consumos.length ? consumos.reduce((a, b) => a + b, 0) / consumos.length : 0;
    const line = detailBus.linhaId ? lineMap.get(detailBus.linhaId) : null;
    return { fLogs, mLogs, totalFuel, totalMaint, totalExtras, totalReceitas, saldo, mediaKmL, line };
  }, [detailBus, fuelLogs, maintenances, financialEntries, lineMap]);

  const handleExport = () => {
    exportToCsv(
      `frota-veiculos-${todayISO()}.csv`,
      ['Prefixo', 'Placa', 'Marca', 'Modelo', 'Ano', 'Capacidade', 'Linha', 'KM Atual', 'Status', 'Chassi'],
      filtered.map((bus) => {
        const line = bus.linhaId ? lineMap.get(bus.linhaId) : null;
        return [
          bus.prefixo,
          bus.placa,
          bus.marca,
          bus.modelo,
          bus.ano,
          bus.capacidade,
          line ? `${line.codigo} - ${line.nome}` : 'Sem linha',
          bus.kmAtual,
          BUS_STATUS_LABELS[bus.status],
          bus.chassi ?? '',
        ];
      })
    );
  };

  const statusTone = (status: BusStatus) =>
    status === 'ativo'
      ? 'text-emerald-400'
      : status === 'manutencao'
        ? 'text-amber-400'
        : 'text-slate-400';

  return (
    <div className="space-y-4">
      {/* Barra de filtros e busca */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar prefixo, placa ou modelo"
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-cyan-500/15 rounded-lg overflow-x-auto max-w-full">
            {(['todos', 'ativo', 'manutencao', 'inativo'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#141A23] text-slate-100 shadow-xs'
                    : 'text-slate-400 hover:text-cyan-100'
                }`}
              >
                {st === 'todos' ? 'Todos' : BUS_STATUS_LABELS[st]}
              </button>
            ))}
          </div>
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

      {filtered.length === 0 ? (
        <div className="hud-panel p-8 text-center">
          <BusIcon className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-100">
            {buses.length === 0 ? 'Nenhum ônibus cadastrado' : 'Nenhum ônibus corresponde ao filtro'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {buses.length === 0
              ? 'Cadastre seu primeiro veículo com KM atual para liberar abastecimentos e manutenções.'
              : 'Tente limpar a busca ou selecionar outro status.'}
          </p>
          {buses.length === 0 && canCreateEdit && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm());
                setFormOpen(true);
              }}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Cadastrar ônibus
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Tabela Desktop */}
          <div className="hidden md:block hud-panel overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-cyan-500/20 bg-[#10151D] text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Prefixo / Placa</th>
                  <th className="py-3 px-4">Veículo</th>
                  <th className="py-3 px-4">Linha alocada</th>
                  <th className="py-3 px-4 text-right">KM atual</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {filtered.map((bus) => {
                  const line = bus.linhaId ? lineMap.get(bus.linhaId) : null;
                  return (
                    <tr key={bus.id} className="hover:bg-cyan-500/10 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-100 font-mono">{bus.prefixo}</div>
                        <div className="text-xs text-slate-400 font-mono">{bus.placa}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-100">
                          {bus.marca} {bus.modelo}
                        </div>
                        <div className="text-xs text-slate-400 font-mono tabular-nums">
                          {bus.ano} · {bus.capacidade} lug.
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {line ? `${line.codigo} · ${line.nome}` : 'Sem linha'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-100">
                        {formatKm(bus.kmAtual)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium ${statusTone(bus.status)}`}>
                        {BUS_STATUS_LABELS[bus.status]}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailBus(bus)}
                            className="p-2 rounded-lg text-slate-400 hover:text-cyan-100 hover:bg-cyan-500/15 cursor-pointer"
                            title="Detalhes e histórico"
                            aria-label={`Ver detalhes de ${bus.prefixo}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canCreateEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(bus)}
                              className="p-2 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                              title="Editar"
                              aria-label={`Editar ${bus.prefixo}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete &&
                            (confirmDeleteId === bus.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(bus)}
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
                                onClick={() => setConfirmDeleteId(bus.id)}
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                title="Excluir"
                                aria-label={`Excluir ${bus.prefixo}`}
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

          {/* Cartões responsivos Mobile */}
          <div className="md:hidden space-y-3">
            {filtered.map((bus) => {
              const line = bus.linhaId ? lineMap.get(bus.linhaId) : null;
              return (
                <div key={bus.id} className="hud-panel p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-100 font-mono">
                        {bus.prefixo} · {bus.placa}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {bus.marca} {bus.modelo} · {bus.ano}
                      </div>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${statusTone(bus.status)}`}>
                      {BUS_STATUS_LABELS[bus.status]}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-800/80">
                    <div>
                      <span className="text-slate-400 block">KM atual</span>
                      <span className="font-mono tabular-nums font-medium text-slate-100">
                        {formatKm(bus.kmAtual)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Linha</span>
                      <span className="text-slate-100 truncate block">
                        {line ? `${line.codigo} · ${line.nome}` : 'Sem linha'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => setDetailBus(bus)}
                      className="px-3 py-2 min-h-[40px] rounded-lg border border-cyan-500/20 text-xs font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
                    >
                      Detalhes
                    </button>
                    {canCreateEdit && (
                      <button
                        type="button"
                        onClick={() => openEdit(bus)}
                        className="px-3 py-2 min-h-[40px] rounded-lg border border-cyan-500/20 text-xs font-medium text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                      >
                        Editar
                      </button>
                    )}
                    {canDelete &&
                      (confirmDeleteId === bus.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(bus)}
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
                          onClick={() => setConfirmDeleteId(bus.id)}
                          className="px-3 py-2 min-h-[40px] rounded-lg border border-rose-500/25 text-xs font-medium text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                        >
                          Excluir
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modal cadastro / edição */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Editar ônibus' : 'Cadastrar ônibus'}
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
              form="bus-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Cadastrar'}
            </button>
          </>
        }
      >
        <form id="bus-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Prefixo *</label>
            <input
              required
              value={form.prefixo}
              onChange={(e) => setForm({ ...form, prefixo: e.target.value })}
              placeholder="Ex: AMB-01"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Placa *</label>
            <input
              required
              value={form.placa}
              onChange={(e) => setForm({ ...form, placa: e.target.value.toUpperCase() })}
              placeholder="Ex: ABC1D23"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Marca *</label>
            <input
              required
              value={form.marca}
              onChange={(e) => setForm({ ...form, marca: e.target.value })}
              placeholder="Mercedes-Benz, Volvo, Scania"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Modelo *</label>
            <input
              required
              value={form.modelo}
              onChange={(e) => setForm({ ...form, modelo: e.target.value })}
              placeholder="Marcopolo Paradiso G8"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Ano *</label>
            <input
              type="number"
              required
              min={1970}
              max={2035}
              value={form.ano}
              onChange={(e) => setForm({ ...form, ano: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Capacidade (lugares) *</label>
            <input
              type="number"
              required
              min={1}
              max={160}
              value={form.capacidade}
              onChange={(e) => setForm({ ...form, capacidade: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">KM atual *</label>
            <input
              type="number"
              required
              min={0}
              step="1"
              value={form.kmAtual}
              onChange={(e) => setForm({ ...form, kmAtual: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as BusStatus })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23] focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            >
              <option value="ativo">Em operação</option>
              <option value="manutencao">Em manutenção</option>
              <option value="inativo">Parado / Inativo</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Linha alocada</label>
            <select
              value={form.linhaId}
              onChange={(e) => setForm({ ...form, linhaId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23] focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            >
              <option value="">Sem linha alocada</option>
              {lines.map((line) => (
                <option key={line.id} value={line.id}>
                  {line.codigo} — {line.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Chassi</label>
            <input
              value={form.chassi}
              onChange={(e) => setForm({ ...form, chassi: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Observações</label>
            <textarea
              rows={2}
              value={form.observacoes}
              onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
        </form>
      </Modal>

      {/* Modal detalhes do ônibus */}
      <Modal
        open={Boolean(detailBus)}
        onClose={() => setDetailBus(null)}
        title={detailBus ? `${detailBus.prefixo} · ${detailBus.placa}` : ''}
        subtitle={
          detailBus
            ? `${detailBus.marca} ${detailBus.modelo} · ${detailBus.ano} · ${BUS_STATUS_LABELS[detailBus.status]}`
            : ''
        }
        size="xl"
        footer={
          <button
            type="button"
            onClick={() => setDetailBus(null)}
            className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
          >
            Fechar
          </button>
        }
      >
        {detailBus && detailStats && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm pb-4 border-b border-cyan-500/20">
              <div>
                <span className="text-xs text-slate-400 block">KM atual</span>
                <span className="font-mono tabular-nums font-semibold text-slate-100">
                  {formatKm(detailBus.kmAtual)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Linha alocada</span>
                <span className="font-medium text-slate-100 truncate block">
                  {detailStats.line ? `${detailStats.line.codigo} · ${detailStats.line.nome}` : 'Sem linha'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Média consumo</span>
                <span className="font-mono tabular-nums font-semibold text-cyan-300">
                  {detailStats.mediaKmL > 0 ? `${formatNumber(detailStats.mediaKmL, 2)} km/L` : '—'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Total combustível</span>
                <span className="font-mono tabular-nums font-semibold text-slate-100">
                  {formatCurrency(detailStats.totalFuel)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Total manutenção</span>
                <span className="font-mono tabular-nums font-semibold text-slate-100">
                  {formatCurrency(detailStats.totalMaint)}
                </span>
              </div>
              {canSeeFinance && (
                <>
                  <div>
                    <span className="text-xs text-slate-400 block">Despesas extras</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-100">
                      {formatCurrency(detailStats.totalExtras)}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block">Receitas vinculadas</span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-400">
                      {formatCurrency(detailStats.totalReceitas)}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block">Saldo do veículo</span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        detailStats.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(detailStats.saldo)}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white mb-2">Últimas manutenções</h3>
              {detailStats.mLogs.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma manutenção registrada para este ônibus.</p>
              ) : (
                <div className="divide-y divide-slate-800/80 border border-cyan-500/20 rounded-lg">
                  {detailStats.mLogs.slice(0, 6).map((m) => (
                    <div key={m.id} className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-100 truncate">{m.descricao}</p>
                        <p className="text-slate-400 font-mono tabular-nums">
                          {formatDateBR(m.data)} · {formatKm(m.kmNoServico)} · {MAINTENANCE_STATUS_LABELS[m.status]}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-medium text-slate-100 shrink-0">
                        {formatCurrency(m.valor)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white mb-2">Últimos abastecimentos</h3>
              {detailStats.fLogs.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum abastecimento registrado para este ônibus.</p>
              ) : (
                <div className="divide-y divide-slate-800/80 border border-cyan-500/20 rounded-lg">
                  {detailStats.fLogs.slice(0, 6).map((f) => (
                    <div key={f.id} className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-100 font-mono tabular-nums">
                          {formatDateBR(f.data)} · {formatNumber(f.litros, 1)} L
                        </p>
                        <p className="text-slate-400 font-mono tabular-nums">
                          {formatKm(f.kmAtual)}
                          {f.consumoKmL ? ` · ${formatNumber(f.consumoKmL, 2)} km/L` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-medium text-slate-100 shrink-0">
                        {formatCurrency(f.valorTotal)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
