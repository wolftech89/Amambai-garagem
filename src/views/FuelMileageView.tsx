import React, { useMemo, useState } from 'react';
import { Fuel, Gauge, Download, Pencil, Trash2, Search, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import type { FuelLog, MileageLog } from '../types';
import {
  exportToCsv,
  formatCurrency,
  formatDateBR,
  formatKm,
  formatNumber,
  todayISO,
} from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export const FuelMileageView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { role } = useAuth();
  const {
    buses,
    lines,
    fuelLogs,
    mileageLogs,
    addFuelLog,
    updateFuelLog,
    deleteFuelLog,
    addMileageLog,
    updateMileageLog,
    deleteMileageLog,
  } = useData();
  const { showToast } = useToast();

  const canCreate = role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico';
  const canEdit = role === 'admin_ti' || role === 'gestor_frota';
  const canDelete = role === 'admin_ti';

  const [tab, setTab] = useState<'fuel' | 'mileage'>('fuel');
  const [busFilter, setBusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [fuelModalOpen, setFuelModalOpen] = useState(false);
  const [editingFuel, setEditingFuel] = useState<FuelLog | null>(null);
  const [kmModalOpen, setKmModalOpen] = useState(false);
  const [editingKm, setEditingKm] = useState<MileageLog | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [fuelForm, setFuelForm] = useState({
    busId: '',
    data: todayISO(),
    kmAnterior: '0',
    kmAtual: '',
    litros: '',
    valorTotal: '',
    tanqueCheio: true,
    posto: '',
    motorista: '',
    observacoes: '',
  });

  const [kmForm, setKmForm] = useState({
    busId: '',
    data: todayISO(),
    kmAnterior: '0',
    kmAtual: '',
    linhaId: '',
    motorista: '',
    observacoes: '',
  });

  const lineMap = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);
  const busMap = useMemo(() => new Map(buses.map((b) => [b.id, b])), [buses]);

  const openCreateFuel = React.useCallback(() => {
    const firstBus = buses.find((b) => b.id === busFilter) || buses[0];
    setEditingFuel(null);
    setFuelForm({
      busId: firstBus?.id || '',
      data: todayISO(),
      kmAnterior: String(firstBus?.kmAtual ?? 0),
      kmAtual: '',
      litros: '',
      valorTotal: '',
      tanqueCheio: true,
      posto: '',
      motorista: '',
      observacoes: '',
    });
    setFuelModalOpen(true);
  }, [buses, busFilter]);

  const openCreateKm = React.useCallback(() => {
    const firstBus = buses.find((b) => b.id === busFilter) || buses[0];
    setEditingKm(null);
    setKmForm({
      busId: firstBus?.id || '',
      data: todayISO(),
      kmAnterior: String(firstBus?.kmAtual ?? 0),
      kmAtual: '',
      linhaId: firstBus?.linhaId || '',
      motorista: '',
      observacoes: '',
    });
    setKmModalOpen(true);
  }, [buses, busFilter]);

  React.useEffect(() => {
    if (openCreateSignal > 0 && canCreate) {
      if (tab === 'fuel') {
        openCreateFuel();
      } else {
        openCreateKm();
      }
    }
  }, [openCreateSignal, canCreate, tab, openCreateFuel, openCreateKm]);

  const openEditFuel = (log: FuelLog) => {
    setEditingFuel(log);
    setFuelForm({
      busId: log.busId,
      data: log.data,
      kmAnterior: String(log.kmAnterior),
      kmAtual: String(log.kmAtual),
      litros: String(log.litros),
      valorTotal: String(log.valorTotal),
      tanqueCheio: log.tanqueCheio,
      posto: log.posto || '',
      motorista: log.motorista || '',
      observacoes: log.observacoes || '',
    });
    setFuelModalOpen(true);
  };

  const openEditKm = (log: MileageLog) => {
    setEditingKm(log);
    setKmForm({
      busId: log.busId,
      data: log.data,
      kmAnterior: String(log.kmAnterior),
      kmAtual: String(log.kmAtual),
      linhaId: log.linhaId || '',
      motorista: log.motorista || '',
      observacoes: log.observacoes || '',
    });
    setKmModalOpen(true);
  };

  const selectedFuelBus = busMap.get(fuelForm.busId);
  const selectedKmBus = busMap.get(kmForm.busId);

  const filteredFuel = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fuelLogs.filter((f) => {
      if (busFilter && f.busId !== busFilter) return false;
      if (dateFrom && f.data < dateFrom) return false;
      if (dateTo && f.data > dateTo) return false;
      if (q) {
        const text = `${f.busPrefixo || ''} ${f.posto || ''} ${f.motorista || ''} ${f.observacoes || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [fuelLogs, busFilter, dateFrom, dateTo, search]);

  const filteredKm = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mileageLogs.filter((m) => {
      if (busFilter && m.busId !== busFilter) return false;
      if (dateFrom && m.data < dateFrom) return false;
      if (dateTo && m.data > dateTo) return false;
      if (q) {
        const line = m.linhaId ? lineMap.get(m.linhaId) : undefined;
        const text = `${m.busPrefixo || ''} ${m.motorista || ''} ${m.observacoes || ''} ${line?.codigo || ''} ${line?.nome || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [mileageLogs, busFilter, dateFrom, dateTo, search, lineMap]);

  const fuelMetrics = useMemo(() => {
    const totalLitros = filteredFuel.reduce((a, f) => a + f.litros, 0);
    const totalValor = filteredFuel.reduce((a, f) => a + f.valorTotal, 0);
    const precoMedio = totalLitros > 0 ? totalValor / totalLitros : 0;
    const consumos = filteredFuel
      .map((f) => f.consumoKmL)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const mediaKmL = consumos.length ? consumos.reduce((a, b) => a + b, 0) / consumos.length : 0;
    return { totalLitros, totalValor, precoMedio, mediaKmL };
  }, [filteredFuel]);

  const kmMetrics = useMemo(() => {
    const totalPercorrido = filteredKm.reduce((a, m) => a + (m.kmPercorrido || 0), 0);
    const veiculosUnicos = new Set(filteredKm.map((m) => m.busId)).size;
    return { totalPercorrido, veiculosUnicos };
  }, [filteredKm]);

  const fuelPreview = useMemo(() => {
    const kmAnt = editingFuel ? Number(fuelForm.kmAnterior) : (selectedFuelBus?.kmAtual ?? 0);
    const kmAtu = Number(fuelForm.kmAtual);
    const litros = Number(fuelForm.litros);
    const valor = Number(fuelForm.valorTotal);
    const valorLitro = Number.isFinite(litros) && litros > 0 && Number.isFinite(valor) ? valor / litros : 0;
    const kmRodado = Number.isFinite(kmAtu) && Number.isFinite(kmAnt) ? kmAtu - kmAnt : 0;
    const media =
      fuelForm.tanqueCheio && kmRodado > 0 && Number.isFinite(litros) && litros > 0
        ? kmRodado / litros
        : 0;
    return { valorLitro, kmRodado, media };
  }, [editingFuel, fuelForm, selectedFuelBus]);

  const kmPreview = useMemo(() => {
    const kmAnt = editingKm ? Number(kmForm.kmAnterior) : (selectedKmBus?.kmAtual ?? 0);
    const kmAtu = Number(kmForm.kmAtual);
    const diff = Number.isFinite(kmAtu) && Number.isFinite(kmAnt) ? kmAtu - kmAnt : 0;
    return diff;
  }, [editingKm, kmForm, selectedKmBus]);

  const handleFuelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const kmAtual = Number(fuelForm.kmAtual);
    const kmAnterior = Number(fuelForm.kmAnterior);
    const litros = Number(fuelForm.litros);
    const valorTotal = Number(fuelForm.valorTotal);

    if (!fuelForm.busId) {
      showToast('Selecione um ônibus.', 'error');
      return;
    }
    if (!Number.isFinite(litros) || litros <= 0) {
      showToast('Informe a quantidade de litros.', 'error');
      return;
    }
    if (!Number.isFinite(valorTotal) || valorTotal < 0) {
      showToast('Informe um valor total válido.', 'error');
      return;
    }
    if (!Number.isFinite(kmAtual) || kmAtual < 0) {
      showToast('Informe um KM atual válido.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingFuel) {
        await updateFuelLog(editingFuel.id, {
          busId: editingFuel.busId,
          data: fuelForm.data,
          kmAnterior,
          kmAtual,
          litros,
          valorTotal,
          tanqueCheio: fuelForm.tanqueCheio,
          posto: fuelForm.posto,
          motorista: fuelForm.motorista,
          observacoes: fuelForm.observacoes,
        });
      } else {
        await addFuelLog({
          busId: fuelForm.busId,
          data: fuelForm.data,
          kmAtual,
          litros,
          valorTotal,
          tanqueCheio: fuelForm.tanqueCheio,
          ...(fuelForm.posto.trim() ? { posto: fuelForm.posto.trim() } : {}),
          ...(fuelForm.motorista.trim() ? { motorista: fuelForm.motorista.trim() } : {}),
          ...(fuelForm.observacoes.trim() ? { observacoes: fuelForm.observacoes.trim() } : {}),
          origem: 'web',
        });
      }
      setFuelModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar abastecimento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleKmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const kmAtual = Number(kmForm.kmAtual);
    const kmAnterior = Number(kmForm.kmAnterior);
    if (!kmForm.busId) {
      showToast('Selecione um ônibus.', 'error');
      return;
    }
    if (!Number.isFinite(kmAtual) || kmAtual < 0) {
      showToast('Informe um KM atual válido.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingKm) {
        await updateMileageLog(editingKm.id, {
          busId: editingKm.busId,
          data: kmForm.data,
          kmAnterior,
          kmAtual,
          linhaId: kmForm.linhaId || undefined,
          motorista: kmForm.motorista,
          observacoes: kmForm.observacoes,
        });
      } else {
        await addMileageLog({
          busId: kmForm.busId,
          data: kmForm.data,
          kmAtual,
          ...(kmForm.linhaId ? { linhaId: kmForm.linhaId } : {}),
          ...(kmForm.motorista.trim() ? { motorista: kmForm.motorista.trim() } : {}),
          ...(kmForm.observacoes.trim() ? { observacoes: kmForm.observacoes.trim() } : {}),
          origem: 'web',
        });
      }
      setKmModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao registrar KM.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    if (tab === 'fuel') {
      exportToCsv(
        `abastecimentos-${todayISO()}.csv`,
        ['Data', 'Ônibus', 'KM Anterior', 'KM Atual', 'Litros', 'Valor Total', 'Valor/L', 'Consumo km/L', 'Posto', 'Motorista', 'Observações', 'Origem'],
        filteredFuel.map((f) => [
          f.data,
          f.busPrefixo || f.busId,
          f.kmAnterior,
          f.kmAtual,
          f.litros,
          f.valorTotal.toFixed(2),
          f.valorLitro.toFixed(3),
          f.consumoKmL ?? '',
          f.posto ?? '',
          f.motorista ?? '',
          f.observacoes ?? '',
          f.origem,
        ])
      );
    } else {
      exportToCsv(
        `quilometragem-${todayISO()}.csv`,
        ['Data', 'Ônibus', 'Linha', 'KM Anterior', 'KM Atual', 'KM Percorrido', 'Motorista', 'Observações', 'Origem'],
        filteredKm.map((m) => {
          const line = m.linhaId ? lineMap.get(m.linhaId) : undefined;
          return [
            m.data,
            m.busPrefixo || m.busId,
            line ? `${line.codigo} - ${line.nome}` : '',
            m.kmAnterior,
            m.kmAtual,
            m.kmPercorrido,
            m.motorista ?? '',
            m.observacoes ?? '',
            m.origem,
          ];
        })
      );
    }
  };

  const hasActiveFilters = Boolean(busFilter || search || dateFrom || dateTo);

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-cyan-500/15 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTab('fuel');
                setConfirmDeleteId(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'fuel' ? 'bg-[#141A23] text-slate-100 shadow-xs' : 'text-slate-400 hover:text-cyan-100'
              }`}
            >
              <Fuel className="w-3.5 h-3.5" />
              Abastecimentos
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('mileage');
                setConfirmDeleteId(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'mileage' ? 'bg-[#141A23] text-slate-100 shadow-xs' : 'text-slate-400 hover:text-cyan-100'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
              Leituras de KM
            </button>
          </div>

          <div className="relative min-w-[200px] flex-1 sm:flex-none">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar prefixo, posto, motorista"
              className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>

          <select
            value={busFilter}
            onChange={(e) => setBusFilter(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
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

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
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

      {tab === 'fuel' && (
        <>
          <div className="hud-panel p-4 grid grid-cols-2 sm:grid-cols-5 gap-4 text-sm">
            <div>
              <span className="text-xs text-slate-400 block">Registros</span>
              <span className="font-mono tabular-nums font-semibold text-slate-100">{filteredFuel.length}</span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Litros abastecidos</span>
              <span className="font-mono tabular-nums font-semibold text-slate-100">
                {formatNumber(fuelMetrics.totalLitros, 1)} L
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Total gasto</span>
              <span className="font-mono tabular-nums font-semibold text-slate-100">
                {formatCurrency(fuelMetrics.totalValor)}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Preço médio</span>
              <span className="font-mono tabular-nums font-semibold text-cyan-300">
                {fuelMetrics.precoMedio > 0 ? `${formatCurrency(fuelMetrics.precoMedio)}/L` : '—'}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Média consumo</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-400">
                {fuelMetrics.mediaKmL > 0 ? `${formatNumber(fuelMetrics.mediaKmL, 2)} km/L` : '—'}
              </span>
            </div>
          </div>

          {filteredFuel.length === 0 ? (
            <div className="hud-panel p-8 text-center">
              <Fuel className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-100">Nenhum abastecimento encontrado</p>
              <p className="mt-1 text-xs text-slate-400">
                Lance um abastecimento para acompanhar litros, preço por litro e média de consumo km/L.
              </p>
              {canCreate && fuelLogs.length === 0 && buses.length > 0 && (
                <button
                  type="button"
                  onClick={openCreateFuel}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Registrar abastecimento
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
                      <th className="py-3 px-4">Ônibus / Posto</th>
                      <th className="py-3 px-4 text-right">Odômetro</th>
                      <th className="py-3 px-4 text-right">Litros</th>
                      <th className="py-3 px-4 text-right">R$/L</th>
                      <th className="py-3 px-4 text-right">Valor total</th>
                      <th className="py-3 px-4 text-right">Média</th>
                      {(canEdit || canDelete) && <th className="py-3 px-4 text-right">Ações</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-sm">
                    {filteredFuel.map((f) => (
                      <tr key={f.id} className="hover:bg-cyan-500/10">
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-300">
                          {formatDateBR(f.data)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono font-medium text-slate-100">{f.busPrefixo || '—'}</span>
                          {(f.posto || f.motorista) && (
                            <span className="block text-xs text-slate-400">
                              {[f.posto, f.motorista].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-300">
                          <span className="text-slate-500">{formatNumber(f.kmAnterior, 0)} → </span>
                          {formatKm(f.kmAtual)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                          {formatNumber(f.litros, 1)} L
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-400">
                          {formatCurrency(f.valorLitro)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-100">
                          {formatCurrency(f.valorTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-300">
                          {f.consumoKmL ? `${formatNumber(f.consumoKmL, 2)} km/L` : '—'}
                        </td>
                        {(canEdit || canDelete) && (
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openEditFuel(f)}
                                  className="p-2 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                                  aria-label="Editar abastecimento"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {canDelete &&
                                (confirmDeleteId === f.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void deleteFuelLog(f.id).then(() => setConfirmDeleteId(null))}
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
                                    onClick={() => setConfirmDeleteId(f.id)}
                                    className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                    aria-label="Excluir abastecimento"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                ))}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {filteredFuel.map((f) => (
                  <div key={f.id} className="hud-panel p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-sm text-slate-100">
                        {f.busPrefixo || 'Ônibus'}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-slate-400">
                        {formatDateBR(f.data)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-800/80">
                      <div>
                        <span className="text-slate-400 block">Litros</span>
                        <span className="font-mono tabular-nums text-slate-100">{formatNumber(f.litros, 1)} L</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Média</span>
                        <span className="font-mono tabular-nums text-cyan-300">
                          {f.consumoKmL ? `${formatNumber(f.consumoKmL, 2)} km/L` : '—'}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-400 block">Valor</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-100">
                          {formatCurrency(f.valorTotal)}
                        </span>
                      </div>
                    </div>
                    {(canEdit || canDelete) && (
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditFuel(f)}
                            className="px-3 py-1.5 min-h-[36px] rounded-lg border border-cyan-500/20 text-xs font-medium text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                          >
                            Editar
                          </button>
                        )}
                        {canDelete &&
                          (confirmDeleteId === f.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void deleteFuelLog(f.id).then(() => setConfirmDeleteId(null))}
                                className="px-2.5 py-1.5 rounded bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 cursor-pointer"
                              >
                                Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1.5 rounded border border-slate-700 text-xs text-slate-300 cursor-pointer"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(f.id)}
                              className="px-3 py-1.5 min-h-[36px] rounded-lg border border-rose-500/25 text-xs font-medium text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                            >
                              Excluir
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {tab === 'mileage' && (
        <>
          <div className="hud-panel p-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
            <div>
              <span className="text-xs text-slate-400 block">Leituras filtradas</span>
              <span className="font-mono tabular-nums font-semibold text-slate-100">{filteredKm.length}</span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">KM total percorrido</span>
              <span className="font-mono tabular-nums font-semibold text-cyan-300">
                {formatKm(kmMetrics.totalPercorrido)}
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <span className="text-xs text-slate-400 block">Veículos monitorados</span>
              <span className="font-mono tabular-nums font-semibold text-slate-100">{kmMetrics.veiculosUnicos}</span>
            </div>
          </div>

          {filteredKm.length === 0 ? (
            <div className="hud-panel p-8 text-center">
              <Gauge className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-100">Nenhuma leitura de KM registrada</p>
              <p className="mt-1 text-xs text-slate-400">
                Registre fechamentos de odômetro para acompanhar o KM rodado por veículo e linha.
              </p>
              {canCreate && mileageLogs.length === 0 && buses.length > 0 && (
                <button
                  type="button"
                  onClick={openCreateKm}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Registrar leitura de KM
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
                      <th className="py-3 px-4">Linha</th>
                      <th className="py-3 px-4 text-right">Leitura de odômetro</th>
                      <th className="py-3 px-4 text-right">KM percorrido</th>
                      <th className="py-3 px-4">Motorista</th>
                      {(canEdit || canDelete) && <th className="py-3 px-4 text-right">Ações</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-sm">
                    {filteredKm.map((m) => {
                      const line = m.linhaId ? lineMap.get(m.linhaId) : undefined;
                      return (
                        <tr key={m.id} className="hover:bg-cyan-500/10">
                          <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-300">
                            {formatDateBR(m.data)}
                          </td>
                          <td className="py-3 px-4 font-mono font-medium text-slate-100">{m.busPrefixo || '—'}</td>
                          <td className="py-3 px-4 text-xs text-slate-300">
                            {line ? `${line.codigo} · ${line.nome}` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-300">
                            <span className="text-slate-500">{formatNumber(m.kmAnterior, 0)} → </span>
                            {formatKm(m.kmAtual)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-cyan-300">
                            +{formatKm(m.kmPercorrido)}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-400">{m.motorista || '—'}</td>
                          {(canEdit || canDelete) && (
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1">
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => openEditKm(m)}
                                    className="p-2 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                                    aria-label="Editar leitura de KM"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                )}
                                {canDelete &&
                                  (confirmDeleteId === m.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => void deleteMileageLog(m.id).then(() => setConfirmDeleteId(null))}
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
                                      aria-label="Excluir leitura de KM"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  ))}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {filteredKm.map((m) => {
                  const line = m.linhaId ? lineMap.get(m.linhaId) : undefined;
                  return (
                    <div key={m.id} className="hud-panel p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-sm text-slate-100">
                            {m.busPrefixo || 'Ônibus'} · {formatDateBR(m.data)}
                          </p>
                          <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                            {formatNumber(m.kmAnterior, 0)} → {formatKm(m.kmAtual)}
                          </p>
                          {(line || m.motorista) && (
                            <p className="text-xs text-slate-400 truncate mt-0.5">
                              {[line ? `${line.codigo} · ${line.nome}` : '', m.motorista].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-sm text-cyan-300 shrink-0">
                          +{formatKm(m.kmPercorrido)}
                        </span>
                      </div>
                      {(canEdit || canDelete) && (
                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditKm(m)}
                              className="px-3 py-1.5 min-h-[36px] rounded-lg border border-cyan-500/20 text-xs font-medium text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                            >
                              Editar
                            </button>
                          )}
                          {canDelete &&
                            (confirmDeleteId === m.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void deleteMileageLog(m.id).then(() => setConfirmDeleteId(null))}
                                  className="px-2.5 py-1.5 rounded bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 cursor-pointer"
                                >
                                  Excluir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1.5 rounded border border-slate-700 text-xs text-slate-300 cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(m.id)}
                                className="px-3 py-1.5 min-h-[36px] rounded-lg border border-rose-500/25 text-xs font-medium text-rose-300 hover:bg-rose-500/15 cursor-pointer"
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
        </>
      )}

      {/* Modal Abastecimento */}
      <Modal
        open={fuelModalOpen}
        onClose={() => setFuelModalOpen(false)}
        title={editingFuel ? 'Editar abastecimento' : 'Registrar abastecimento'}
        subtitle={
          editingFuel
            ? `${editingFuel.busPrefixo || 'Ônibus'} · KM anterior: ${formatKm(Number(fuelForm.kmAnterior || 0))}`
            : selectedFuelBus
              ? `Odômetro atual do ${selectedFuelBus.prefixo}: ${formatKm(selectedFuelBus.kmAtual)}`
              : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setFuelModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="fuel-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : editingFuel ? 'Salvar alterações' : 'Salvar abastecimento'}
            </button>
          </>
        }
      >
        <form id="fuel-form" onSubmit={handleFuelSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Ônibus *</label>
            <select
              required
              disabled={Boolean(editingFuel)}
              value={fuelForm.busId}
              onChange={(e) => {
                const bus = busMap.get(e.target.value);
                setFuelForm({
                  ...fuelForm,
                  busId: e.target.value,
                  kmAnterior: String(bus?.kmAtual ?? 0),
                });
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23] disabled:bg-slate-900/60 disabled:text-slate-500"
            >
              <option value="">Selecione...</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.prefixo} · {b.placa} ({formatKm(b.kmAtual)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Data *</label>
            <input
              type="date"
              required
              value={fuelForm.data}
              onChange={(e) => setFuelForm({ ...fuelForm, data: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          {editingFuel ? (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">KM anterior *</label>
              <input
                type="number"
                required
                min={0}
                value={fuelForm.kmAnterior}
                onChange={(e) => setFuelForm({ ...fuelForm, kmAnterior: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
              />
            </div>
          ) : null}
          <div className={editingFuel ? 'sm:col-span-2' : ''}>
            <label className="block text-xs font-medium text-slate-300 mb-1">KM atual no odômetro *</label>
            <input
              type="number"
              required
              min={editingFuel ? Number(fuelForm.kmAnterior || 0) : (selectedFuelBus?.kmAtual ?? 0)}
              value={fuelForm.kmAtual}
              onChange={(e) => setFuelForm({ ...fuelForm, kmAtual: e.target.value })}
              placeholder={String((selectedFuelBus?.kmAtual ?? 0) + 100)}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Litros *</label>
            <input
              type="number"
              required
              min={0.1}
              step="0.01"
              value={fuelForm.litros}
              onChange={(e) => setFuelForm({ ...fuelForm, litros: e.target.value })}
              placeholder="Ex: 180.5"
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
              value={fuelForm.valorTotal}
              onChange={(e) => setFuelForm({ ...fuelForm, valorTotal: e.target.value })}
              placeholder="Ex: 1099.50"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Posto / Garagem</label>
            <input
              value={fuelForm.posto}
              onChange={(e) => setFuelForm({ ...fuelForm, posto: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Motorista</label>
            <input
              value={fuelForm.motorista}
              onChange={(e) => setFuelForm({ ...fuelForm, motorista: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Observações</label>
            <input
              value={fuelForm.observacoes}
              onChange={(e) => setFuelForm({ ...fuelForm, observacoes: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div className="sm:col-span-2 flex items-center gap-2">
            <input
              id="tanque-cheio"
              type="checkbox"
              checked={fuelForm.tanqueCheio}
              onChange={(e) => setFuelForm({ ...fuelForm, tanqueCheio: e.target.checked })}
              className="w-4 h-4 accent-cyan-400"
            />
            <label htmlFor="tanque-cheio" className="text-sm text-slate-300">
              Tanque cheio (habilita cálculo automático da média km/L)
            </label>
          </div>
          {(fuelPreview.valorLitro > 0 || fuelPreview.kmRodado > 0) && (
            <div className="sm:col-span-2 rounded-lg border border-cyan-500/20 bg-[#10151D] px-3.5 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs font-mono tabular-nums text-slate-300">
              <span>
                Preço/L: <strong className="text-cyan-300">{formatCurrency(fuelPreview.valorLitro)}</strong>
              </span>
              {fuelPreview.kmRodado > 0 && (
                <span>
                  Percorrido: <strong className="text-slate-100">{formatKm(fuelPreview.kmRodado)}</strong>
                </span>
              )}
              {fuelPreview.media > 0 && fuelPreview.media <= 50 && (
                <span>
                  Média estimada: <strong className="text-emerald-400">{formatNumber(fuelPreview.media, 2)} km/L</strong>
                </span>
              )}
            </div>
          )}
        </form>
      </Modal>

      {/* Modal KM */}
      <Modal
        open={kmModalOpen}
        onClose={() => setKmModalOpen(false)}
        title={editingKm ? 'Editar leitura de KM' : 'Registrar leitura de KM'}
        subtitle={
          editingKm
            ? `${editingKm.busPrefixo || 'Ônibus'} · KM anterior: ${formatKm(Number(kmForm.kmAnterior || 0))}`
            : selectedKmBus
              ? `Odômetro atual do ${selectedKmBus.prefixo}: ${formatKm(selectedKmBus.kmAtual)}`
              : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setKmModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="km-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : editingKm ? 'Salvar alterações' : 'Salvar leitura'}
            </button>
          </>
        }
      >
        <form id="km-form" onSubmit={handleKmSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Ônibus *</label>
            <select
              required
              disabled={Boolean(editingKm)}
              value={kmForm.busId}
              onChange={(e) => {
                const bus = busMap.get(e.target.value);
                setKmForm({
                  ...kmForm,
                  busId: e.target.value,
                  kmAnterior: String(bus?.kmAtual ?? 0),
                  linhaId: bus?.linhaId || kmForm.linhaId,
                });
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23] disabled:bg-slate-900/60 disabled:text-slate-500"
            >
              <option value="">Selecione...</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.prefixo} · {b.placa} ({formatKm(b.kmAtual)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Data *</label>
            <input
              type="date"
              required
              value={kmForm.data}
              onChange={(e) => setKmForm({ ...kmForm, data: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          {editingKm ? (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">KM anterior *</label>
              <input
                type="number"
                required
                min={0}
                value={kmForm.kmAnterior}
                onChange={(e) => setKmForm({ ...kmForm, kmAnterior: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
              />
            </div>
          ) : null}
          <div className={editingKm ? 'sm:col-span-2' : ''}>
            <label className="block text-xs font-medium text-slate-300 mb-1">Novo KM *</label>
            <input
              type="number"
              required
              min={editingKm ? Number(kmForm.kmAnterior || 0) : (selectedKmBus?.kmAtual ?? 0)}
              value={kmForm.kmAtual}
              onChange={(e) => setKmForm({ ...kmForm, kmAtual: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Linha</label>
            <select
              value={kmForm.linhaId}
              onChange={(e) => setKmForm({ ...kmForm, linhaId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="">Opcional</option>
              {lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} — {l.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Motorista</label>
            <input
              value={kmForm.motorista}
              onChange={(e) => setKmForm({ ...kmForm, motorista: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Observações</label>
            <input
              value={kmForm.observacoes}
              onChange={(e) => setKmForm({ ...kmForm, observacoes: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          {kmPreview > 0 && (
            <div className="sm:col-span-2 rounded-lg border border-cyan-500/20 bg-[#10151D] px-3.5 py-2.5 text-xs font-mono tabular-nums text-slate-300">
              KM percorrido nesta leitura: <strong className="text-cyan-300">+{formatKm(kmPreview)}</strong>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
};
