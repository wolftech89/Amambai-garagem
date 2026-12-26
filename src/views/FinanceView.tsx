import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { Download, Pencil, Trash2, Wallet, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  FINANCIAL_TYPE_LABELS,
  type FinancialEntry,
  type FinancialStatus,
  type FinancialType,
} from '../types';
import {
  currentMonthPrefix,
  exportToCsv,
  formatCurrency,
  formatDateBR,
  formatKm,
  formatNumber,
  todayISO,
} from '../utils/format';
import { computeFleetFinanceBreakdown } from '../utils/fleetAnalytics';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export const FinanceView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { role } = useAuth();
  const {
    buses,
    lines,
    fuelLogs,
    mileageLogs,
    maintenances,
    financialEntries,
    saveFinancialEntry,
    deleteFinancialEntry,
  } = useData();
  const { showToast } = useToast();
  const canDelete = role === 'admin_ti';

  const [monthFilter, setMonthFilter] = useState(currentMonthPrefix());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FinancialEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({
    tipo: 'entrada_passagem' as FinancialType,
    categoria: 'Passagens intermunicipais',
    descricao: '',
    busId: '',
    linhaId: '',
    data: todayISO(),
    valor: '',
    origemReferencia: '',
    status: 'confirmado' as FinancialStatus,
  });

  const busMap = useMemo(() => new Map(buses.map((b) => [b.id, b])), [buses]);
  const lineMap = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);

  const openCreateModal = React.useCallback(() => {
    setEditing(null);
    setForm({
      tipo: 'entrada_passagem',
      categoria: 'Passagens',
      descricao: '',
      busId: '',
      linhaId: '',
      data: todayISO(),
      valor: '',
      origemReferencia: '',
      status: 'confirmado',
    });
    setFormOpen(true);
  }, []);

  React.useEffect(() => {
    if (openCreateSignal > 0) {
      openCreateModal();
    }
  }, [openCreateSignal, openCreateModal]);

  const openEdit = (entry: FinancialEntry) => {
    setEditing(entry);
    setForm({
      tipo: entry.tipo,
      categoria: entry.categoria,
      descricao: entry.descricao,
      busId: entry.busId || '',
      linhaId: entry.linhaId || '',
      data: entry.data,
      valor: String(entry.valor),
      origemReferencia: entry.origemReferencia || '',
      status: entry.status,
    });
    setFormOpen(true);
  };

  const breakdown = useMemo(
    () =>
      computeFleetFinanceBreakdown({
        buses,
        lines,
        fuelLogs,
        mileageLogs,
        maintenances,
        financialEntries,
        monthPrefix: monthFilter || undefined,
      }),
    [buses, lines, fuelLogs, mileageLogs, maintenances, financialEntries, monthFilter]
  );

  const lineRows = useMemo(() => {
    const rows = [...breakdown.byLine];
    const unalloc = breakdown.unallocatedLine;
    if (unalloc.custosTotais > 0 || unalloc.receitas > 0 || unalloc.kmRodado > 0 || unalloc.veiculosCount > 0) {
      rows.push(unalloc);
    }
    return rows.sort((a, b) => b.receitas + b.custosTotais - (a.receitas + a.custosTotais));
  }, [breakdown]);

  const lineChartData = useMemo(
    () =>
      lineRows.slice(0, 10).map((l) => ({
        name: l.codigo,
        Receitas: Number(l.receitas.toFixed(2)),
        Custos: Number(l.custosTotais.toFixed(2)),
      })),
    [lineRows]
  );

  const busChartData = useMemo(
    () =>
      [...breakdown.byBus]
        .sort((a, b) => b.receitas + b.custosTotais - (a.receitas + a.custosTotais))
        .slice(0, 10)
        .map((v) => ({
          name: v.prefixo,
          Receitas: Number(v.receitas.toFixed(2)),
          Custos: Number(v.custosTotais.toFixed(2)),
        })),
    [breakdown.byBus]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const valor = Number(form.valor);
    if (!Number.isFinite(valor) || valor < 0) {
      showToast('Informe um valor válido.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveFinancialEntry(
        {
          tipo: form.tipo,
          categoria: form.categoria.trim(),
          descricao: form.descricao.trim(),
          data: form.data,
          valor,
          status: form.status,
          origem: editing?.origem || 'web',
          ...(form.busId ? { busId: form.busId } : {}),
          ...(form.linhaId ? { linhaId: form.linhaId } : {}),
          ...(form.origemReferencia.trim() ? { origemReferencia: form.origemReferencia.trim() } : {}),
        },
        editing?.id
      );
      setFormOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar lançamento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportLines = () => {
    exportToCsv(
      `financeiro-por-linha-${monthFilter || 'todos'}.csv`,
      ['Código', 'Linha', 'Veículos', 'KM Rodado', 'Combustível', 'Manutenção', 'Despesas Extras', 'Custos Totais', 'Receitas', 'Saldo', 'Custo/KM'],
      lineRows.map((l) => [
        l.codigo,
        l.nome,
        l.veiculosCount,
        l.kmRodado,
        l.combustivel.toFixed(2),
        l.manutencao.toFixed(2),
        l.despesasExtras.toFixed(2),
        l.custosTotais.toFixed(2),
        l.receitas.toFixed(2),
        l.saldo.toFixed(2),
        l.custoPorKm.toFixed(2),
      ])
    );
  };

  const handleExportBuses = () => {
    exportToCsv(
      `financeiro-por-veiculo-${monthFilter || 'todos'}.csv`,
      ['Prefixo', 'Placa', 'Linha', 'KM Rodado', 'Média km/L', 'Combustível', 'Manutenção', 'Despesas Extras', 'Custos Totais', 'Receitas', 'Saldo'],
      breakdown.byBus.map((v) => [
        v.prefixo,
        v.placa,
        v.linhaLabel,
        v.kmRodado,
        v.mediaKmL > 0 ? v.mediaKmL.toFixed(2) : '',
        v.combustivel.toFixed(2),
        v.manutencao.toFixed(2),
        v.despesasExtras.toFixed(2),
        v.custosTotais.toFixed(2),
        v.receitas.toFixed(2),
        v.saldo.toFixed(2),
      ])
    );
  };

  const hasUnallocBus =
    breakdown.unallocatedBus.custosTotais > 0 || breakdown.unallocatedBus.receitas > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="fin-month" className="text-xs font-medium text-slate-400">
            Mês de referência:
          </label>
          <input
            id="fin-month"
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-mono"
          />
          {monthFilter && (
            <button
              type="button"
              onClick={() => setMonthFilter('')}
              className="text-xs font-medium text-cyan-300 hover:underline cursor-pointer"
            >
              Ver todo período
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportLines}
            className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-medium text-slate-300 hover:bg-cyan-500/10 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            CSV Linhas
          </button>
          <button
            type="button"
            onClick={handleExportBuses}
            className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-medium text-slate-300 hover:bg-cyan-500/10 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            CSV Veículos
          </button>
        </div>
      </div>

      {/* Cards financeiros */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="hud-panel p-5">
          <span className="text-xs font-medium text-slate-400">Total de entradas</span>
          <p className="mt-2 text-2xl font-semibold text-emerald-400 font-mono tabular-nums">
            {formatCurrency(breakdown.totals.entradas)}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Passagens {formatCurrency(breakdown.totals.passagens)} · Contratos {formatCurrency(breakdown.totals.contratos)}
          </p>
        </div>

        <div className="hud-panel p-5">
          <span className="text-xs font-medium text-slate-400">Combustível</span>
          <p className="mt-2 text-2xl font-semibold text-slate-100 font-mono tabular-nums">
            {formatCurrency(breakdown.totals.combustivel)}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {formatNumber(breakdown.totals.litros, 1)} L
            {breakdown.totals.mediaGeralKmL > 0 ? ` · ${formatNumber(breakdown.totals.mediaGeralKmL, 2)} km/L` : ''}
          </p>
        </div>

        <div className="hud-panel p-5">
          <span className="text-xs font-medium text-slate-400">Manutenção + extras</span>
          <p className="mt-2 text-2xl font-semibold text-slate-100 font-mono tabular-nums">
            {formatCurrency(breakdown.totals.manutencao + breakdown.totals.despesasExtras)}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Manut. {formatCurrency(breakdown.totals.manutencao)} · Extras {formatCurrency(breakdown.totals.despesasExtras)}
          </p>
        </div>

        <div className="hud-panel p-5">
          <span className="text-xs font-medium text-slate-400">Saldo líquido</span>
          <p
            className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
              breakdown.totals.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(breakdown.totals.saldo)}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {breakdown.totals.custoPorKm > 0
              ? `Custo/km: ${formatCurrency(breakdown.totals.custoPorKm)}`
              : 'Entradas menos todos os custos'}
          </p>
        </div>
      </div>

      {/* Gráficos comparativos por linha e por veículo */}
      {(lineChartData.length > 0 || busChartData.length > 0) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <section className="hud-panel p-5">
            <h2 className="font-scifi text-base font-semibold text-white mb-1">
              Receitas vs. custos por linha
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Consolidado de receitas, combustível, manutenção e extras por rota
            </p>
            {lineChartData.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                Cadastre linhas para visualizar o comparativo por rota.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={lineChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                    />
                    <Tooltip
                      formatter={(val: unknown) => formatCurrency(Number(val || 0))}
                      cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }}
                      contentStyle={{
                        backgroundColor: 'rgba(16, 21, 29, 0.96)',
                        border: '1px solid rgba(137, 180, 227, 0.35)',
                        borderRadius: '4px',
                        color: '#E2E8F0',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono, monospace',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                    <Bar dataKey="Receitas" fill="#52B788" radius={[2, 2, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="Custos" fill="#D1727E" radius={[2, 2, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="hud-panel p-5">
            <h2 className="font-scifi text-base font-semibold text-white mb-1">
              Receitas vs. custos por veículo
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Top 10 veículos com maior movimentação no período selecionado
            </p>
            {busChartData.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                Cadastre ônibus para visualizar o comparativo por veículo.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={busChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                    />
                    <Tooltip
                      formatter={(val: unknown) => formatCurrency(Number(val || 0))}
                      cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }}
                      contentStyle={{
                        backgroundColor: 'rgba(16, 21, 29, 0.96)',
                        border: '1px solid rgba(137, 180, 227, 0.35)',
                        borderRadius: '4px',
                        color: '#E2E8F0',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono, monospace',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                    <Bar dataKey="Receitas" fill="#52B788" radius={[2, 2, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="Custos" fill="#D1727E" radius={[2, 2, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Consolidado por linha */}
      <section className="hud-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-cyan-500/20 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-scifi text-base font-semibold text-white">Custos e receitas por linha</h2>
            <p className="text-xs text-slate-400">
              Inclui combustível e manutenção dos veículos alocados e receitas/despesas da linha
            </p>
          </div>
        </div>
        {lineRows.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">Cadastre linhas para visualizar o consolidado por rota.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-[#10151D] border-b border-cyan-500/20 text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Linha</th>
                  <th className="py-3 px-4 text-right">Veículos</th>
                  <th className="py-3 px-4 text-right">KM rodado</th>
                  <th className="py-3 px-4 text-right">Combustível</th>
                  <th className="py-3 px-4 text-right">Manutenção</th>
                  <th className="py-3 px-4 text-right">Desp. extras</th>
                  <th className="py-3 px-4 text-right">Receitas</th>
                  <th className="py-3 px-4 text-right">Custo/KM</th>
                  <th className="py-3 px-4 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm font-mono tabular-nums">
                {lineRows.map((l) => (
                  <tr key={l.linhaId || 'sem-linha'} className="hover:bg-cyan-500/10">
                    <td className="py-3 px-4 font-sans">
                      <span className="font-semibold text-slate-100 font-mono">{l.codigo}</span>
                      <span className="text-slate-200 ml-2">{l.nome}</span>
                      <span className="block text-xs text-slate-400 truncate max-w-[260px]">{l.trecho}</span>
                    </td>
                    <td className="py-3 px-4 text-right text-slate-300">{l.veiculosCount}</td>
                    <td className="py-3 px-4 text-right text-slate-300">{formatKm(l.kmRodado)}</td>
                    <td className="py-3 px-4 text-right text-slate-300">{formatCurrency(l.combustivel)}</td>
                    <td className="py-3 px-4 text-right text-slate-300">{formatCurrency(l.manutencao)}</td>
                    <td className="py-3 px-4 text-right text-slate-300">{formatCurrency(l.despesasExtras)}</td>
                    <td className="py-3 px-4 text-right text-emerald-400">{formatCurrency(l.receitas)}</td>
                    <td className="py-3 px-4 text-right text-cyan-300">
                      {l.custoPorKm > 0 ? formatCurrency(l.custoPorKm) : '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-semibold ${
                        l.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(l.saldo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Consolidado por veículo */}
      <section className="hud-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-cyan-500/20">
          <h2 className="font-scifi text-base font-semibold text-white">Custos e receitas por veículo</h2>
        </div>
        {breakdown.byBus.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">Cadastre ônibus para visualizar o consolidado por veículo.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-[#10151D] border-b border-cyan-500/20 text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Ônibus</th>
                  <th className="py-3 px-4">Linha</th>
                  <th className="py-3 px-4 text-right">KM rodado</th>
                  <th className="py-3 px-4 text-right">Média km/L</th>
                  <th className="py-3 px-4 text-right">Combustível</th>
                  <th className="py-3 px-4 text-right">Manutenção</th>
                  <th className="py-3 px-4 text-right">Desp. extras</th>
                  <th className="py-3 px-4 text-right">Receitas</th>
                  <th className="py-3 px-4 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm font-mono tabular-nums">
                {breakdown.byBus.map((v) => (
                  <tr key={v.busId} className="hover:bg-cyan-500/10">
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-100">{v.prefixo}</span>
                      <span className="text-xs text-slate-400 ml-2">{v.placa}</span>
                    </td>
                    <td className="py-3 px-4 font-sans text-xs text-slate-300">{v.linhaLabel}</td>
                    <td className="py-3 px-4 text-right text-slate-300">{formatKm(v.kmRodado)}</td>
                    <td className="py-3 px-4 text-right text-cyan-300">
                      {v.mediaKmL > 0 ? formatNumber(v.mediaKmL, 2) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-300">{formatCurrency(v.combustivel)}</td>
                    <td className="py-3 px-4 text-right text-slate-300">{formatCurrency(v.manutencao)}</td>
                    <td className="py-3 px-4 text-right text-slate-300">{formatCurrency(v.despesasExtras)}</td>
                    <td className="py-3 px-4 text-right text-emerald-400">{formatCurrency(v.receitas)}</td>
                    <td
                      className={`py-3 px-4 text-right font-semibold ${
                        v.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(v.saldo)}
                    </td>
                  </tr>
                ))}
                {hasUnallocBus && (
                  <tr className="bg-[#10151D]/60 text-slate-300">
                    <td className="py-3 px-4 font-sans text-xs text-slate-400" colSpan={4}>
                      Lançamentos gerais (sem veículo específico vinculado)
                    </td>
                    <td className="py-3 px-4 text-right">{formatCurrency(breakdown.unallocatedBus.combustivel)}</td>
                    <td className="py-3 px-4 text-right">{formatCurrency(breakdown.unallocatedBus.manutencao)}</td>
                    <td className="py-3 px-4 text-right">{formatCurrency(breakdown.unallocatedBus.despesasExtras)}</td>
                    <td className="py-3 px-4 text-right text-emerald-400">
                      {formatCurrency(breakdown.unallocatedBus.receitas)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-semibold ${
                        breakdown.unallocatedBus.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(breakdown.unallocatedBus.saldo)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Lançamentos manuais (passagens, contratos, despesas extras) */}
      <section className="hud-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-3">
          <h2 className="font-scifi text-base font-semibold text-white">
            Entradas (passagens / contratos) e despesas extras
          </h2>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo lançamento
          </button>
        </div>
        {breakdown.filteredFinance.length === 0 ? (
          <div className="p-8 text-center">
            <Wallet className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-400">Nenhum lançamento financeiro neste período.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {breakdown.filteredFinance.map((entry) => {
              const bus = entry.busId ? busMap.get(entry.busId) : undefined;
              const line = entry.linhaId
                ? lineMap.get(entry.linhaId)
                : bus?.linhaId
                  ? lineMap.get(bus.linhaId)
                  : undefined;
              return (
                <div key={entry.id} className="px-5 py-3 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-100 truncate">{entry.descricao}</p>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      {formatDateBR(entry.data)} · {FINANCIAL_TYPE_LABELS[entry.tipo]} · {entry.categoria}
                      {bus ? ` · ${bus.prefixo}` : ''}
                      {line ? ` · ${line.codigo}` : ''}
                      {entry.status === 'pendente' ? ' · Pendente' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        entry.tipo === 'despesa_extra' ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {entry.tipo === 'despesa_extra' ? '-' : '+'}
                      {formatCurrency(entry.valor)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEdit(entry)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                      aria-label="Editar lançamento"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {canDelete &&
                      (confirmDeleteId === entry.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void deleteFinancialEntry(entry.id).then(() => setConfirmDeleteId(null))}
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
                          onClick={() => setConfirmDeleteId(entry.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                          aria-label="Excluir lançamento"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar lançamento financeiro' : 'Novo lançamento financeiro'}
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
              form="fin-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Salvar lançamento'}
            </button>
          </>
        }
      >
        <form id="fin-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Tipo *</label>
            <select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value as FinancialType })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="entrada_passagem">Entrada — Passagens</option>
              <option value="entrada_contrato">Entrada — Contrato / Fretamento</option>
              <option value="despesa_extra">Despesa extra</option>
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
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Descrição *</label>
            <input
              required
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              placeholder="Ex: Venda de passagens quinzena 1 / Contrato Prefeitura"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Categoria *</label>
            <input
              required
              value={form.categoria}
              onChange={(e) => setForm({ ...form, categoria: e.target.value })}
              placeholder="Ex: Passagens, Fretamento, Pedágio"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Valor (R$) *</label>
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
            <label className="block text-xs font-medium text-slate-300 mb-1">Ônibus vinculado</label>
            <select
              value={form.busId}
              onChange={(e) => {
                const selectedBus = busMap.get(e.target.value);
                setForm({
                  ...form,
                  busId: e.target.value,
                  linhaId: form.linhaId || selectedBus?.linhaId || '',
                });
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="">Geral / Sem veículo específico</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.prefixo} · {b.placa}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Linha vinculada</label>
            <select
              value={form.linhaId}
              onChange={(e) => setForm({ ...form, linhaId: e.target.value })}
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
            <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as FinancialStatus })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="confirmado">Confirmado</option>
              <option value="pendente">Pendente</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Referência / NF</label>
            <input
              value={form.origemReferencia}
              onChange={(e) => setForm({ ...form, origemReferencia: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
