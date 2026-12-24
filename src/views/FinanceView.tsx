import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Download, Trash2, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { FINANCIAL_TYPE_LABELS, type FinancialStatus, type FinancialType } from '../types';
import {
  currentMonthPrefix,
  exportToCsv,
  formatCurrency,
  formatDateBR,
  todayISO,
} from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export const FinanceView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { role } = useAuth();
  const { buses, lines, fuelLogs, maintenances, financialEntries, saveFinancialEntry, deleteFinancialEntry } =
    useData();
  const { showToast } = useToast();
  const canDelete = role === 'admin_ti';

  const [monthFilter, setMonthFilter] = useState(currentMonthPrefix());
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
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

  React.useEffect(() => {
    if (openCreateSignal > 0) {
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
    }
  }, [openCreateSignal]);

  const inMonth = (d: string) => (!monthFilter ? true : d.startsWith(monthFilter));

  const summary = useMemo(() => {
    const fuel = fuelLogs.filter((f) => inMonth(f.data));
    const maint = maintenances.filter((m) => inMonth(m.data));
    const fin = financialEntries.filter((e) => inMonth(e.data));

    const passagens = fin.filter((e) => e.tipo === 'entrada_passagem').reduce((a, e) => a + e.valor, 0);
    const contratos = fin.filter((e) => e.tipo === 'entrada_contrato').reduce((a, e) => a + e.valor, 0);
    const despesasExtras = fin.filter((e) => e.tipo === 'despesa_extra').reduce((a, e) => a + e.valor, 0);
    const combustivel = fuel.reduce((a, f) => a + f.valorTotal, 0);
    const manutencao = maint.reduce((a, m) => a + m.valor, 0);

    const entradas = passagens + contratos;
    const saidas = combustivel + manutencao + despesasExtras;
    const saldo = entradas - saidas;

    const porVeiculo = buses.map((bus) => {
      const bFuel = fuel.filter((f) => f.busId === bus.id).reduce((a, f) => a + f.valorTotal, 0);
      const bMaint = maint.filter((m) => m.busId === bus.id).reduce((a, m) => a + m.valor, 0);
      const bExtra = fin
        .filter((e) => e.busId === bus.id && e.tipo === 'despesa_extra')
        .reduce((a, e) => a + e.valor, 0);
      const bRec = fin
        .filter((e) => e.busId === bus.id && e.tipo !== 'despesa_extra')
        .reduce((a, e) => a + e.valor, 0);
      return {
        busId: bus.id,
        prefixo: bus.prefixo,
        placa: bus.placa,
        combustivel: bFuel,
        manutencao: bMaint,
        despesasExtras: bExtra,
        receitas: bRec,
        saldo: bRec - (bFuel + bMaint + bExtra),
      };
    });

    return { passagens, contratos, despesasExtras, combustivel, manutencao, entradas, saidas, saldo, fin, porVeiculo };
  }, [buses, fuelLogs, maintenances, financialEntries, monthFilter]);

  const chartData = summary.porVeiculo.slice(0, 10).map((v) => ({
    name: v.prefixo,
    Receitas: Number(v.receitas.toFixed(2)),
    Custos: Number((v.combustivel + v.manutencao + v.despesasExtras).toFixed(2)),
  }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const valor = Number(form.valor);
    if (!Number.isFinite(valor) || valor < 0) {
      showToast('Informe um valor válido.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveFinancialEntry({
        tipo: form.tipo,
        categoria: form.categoria.trim(),
        descricao: form.descricao.trim(),
        data: form.data,
        valor,
        status: form.status,
        origem: 'web',
        ...(form.busId ? { busId: form.busId } : {}),
        ...(form.linhaId ? { linhaId: form.linhaId } : {}),
        ...(form.origemReferencia.trim() ? { origemReferencia: form.origemReferencia.trim() } : {}),
      });
      setFormOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar lançamento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    exportToCsv(
      `financeiro-por-veiculo-${monthFilter || 'todos'}.csv`,
      ['Prefixo', 'Placa', 'Combustível', 'Manutenção', 'Despesas Extras', 'Receitas', 'Saldo'],
      summary.porVeiculo.map((v) => [
        v.prefixo,
        v.placa,
        v.combustivel.toFixed(2),
        v.manutencao.toFixed(2),
        v.despesasExtras.toFixed(2),
        v.receitas.toFixed(2),
        v.saldo.toFixed(2),
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="fin-month" className="text-xs font-medium text-slate-600">
            Mês de referência:
          </label>
          <input
            id="fin-month"
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
          />
          {monthFilter && (
            <button
              type="button"
              onClick={() => setMonthFilter('')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Ver todo período
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Exportar CSV
        </button>
      </div>

      {/* Cards financeiros */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Total de entradas</span>
          <p className="mt-2 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {formatCurrency(summary.entradas)}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            Passagens {formatCurrency(summary.passagens)} · Contratos {formatCurrency(summary.contratos)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Combustível</span>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(summary.combustivel)}
          </p>
          <p className="mt-1 text-xs text-slate-600">Soma automática dos abastecimentos</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Manutenção + extras</span>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(summary.manutencao + summary.despesasExtras)}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            Manut. {formatCurrency(summary.manutencao)} · Extras {formatCurrency(summary.despesasExtras)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <span className="text-xs font-medium text-slate-500">Saldo líquido</span>
          <p
            className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
              summary.saldo >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatCurrency(summary.saldo)}
          </p>
          <p className="mt-1 text-xs text-slate-600">Entradas menos todos os custos</p>
        </div>
      </div>

      {/* Gráfico por veículo */}
      {chartData.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-4">Receitas vs. custos por veículo</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={58} />
                <Tooltip formatter={(val: unknown) => formatCurrency(Number(val || 0))} />
                <Bar dataKey="Receitas" fill="#16A34A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Custos" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Consolidado por veículo */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Custos e receitas por veículo</h2>
        </div>
        {summary.porVeiculo.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">Cadastre ônibus para visualizar o consolidado por veículo.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Ônibus</th>
                  <th className="py-3 px-4 text-right">Combustível</th>
                  <th className="py-3 px-4 text-right">Manutenção</th>
                  <th className="py-3 px-4 text-right">Desp. extras</th>
                  <th className="py-3 px-4 text-right">Receitas</th>
                  <th className="py-3 px-4 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm font-mono tabular-nums">
                {summary.porVeiculo.map((v) => (
                  <tr key={v.busId} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-900">{v.prefixo}</span>
                      <span className="text-xs text-slate-500 ml-2">{v.placa}</span>
                    </td>
                    <td className="py-3 px-4 text-right text-slate-700">{formatCurrency(v.combustivel)}</td>
                    <td className="py-3 px-4 text-right text-slate-700">{formatCurrency(v.manutencao)}</td>
                    <td className="py-3 px-4 text-right text-slate-700">{formatCurrency(v.despesasExtras)}</td>
                    <td className="py-3 px-4 text-right text-emerald-700">{formatCurrency(v.receitas)}</td>
                    <td
                      className={`py-3 px-4 text-right font-semibold ${
                        v.saldo >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatCurrency(v.saldo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Lançamentos manuais (passagens, contratos, despesas extras) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Entradas (passagens / contratos) e despesas extras</h2>
        </div>
        {summary.fin.length === 0 ? (
          <div className="p-8 text-center">
            <Wallet className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-600">Nenhum lançamento financeiro neste período.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {summary.fin.map((entry) => (
              <div key={entry.id} className="px-5 py-3 flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{entry.descricao}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {formatDateBR(entry.data)} · {FINANCIAL_TYPE_LABELS[entry.tipo]} · {entry.categoria}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      entry.tipo === 'despesa_extra' ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {entry.tipo === 'despesa_extra' ? '-' : '+'}
                    {formatCurrency(entry.valor)}
                  </span>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void deleteFinancialEntry(entry.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                      aria-label="Excluir lançamento"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Novo lançamento financeiro"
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
              form="fin-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : 'Salvar lançamento'}
            </button>
          </>
        }
      >
        <form id="fin-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tipo *</label>
            <select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value as FinancialType })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="entrada_passagem">Entrada — Passagens</option>
              <option value="entrada_contrato">Entrada — Contrato / Fretamento</option>
              <option value="despesa_extra">Despesa extra</option>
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
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Descrição *</label>
            <input
              required
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              placeholder="Ex: Venda de passagens quinzena 1 / Contrato Prefeitura"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Categoria *</label>
            <input
              required
              value={form.categoria}
              onChange={(e) => setForm({ ...form, categoria: e.target.value })}
              placeholder="Ex: Passagens, Fretamento, Pedágio"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Valor (R$) *</label>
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Ônibus vinculado</label>
            <select
              value={form.busId}
              onChange={(e) => setForm({ ...form, busId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Linha vinculada</label>
            <select
              value={form.linhaId}
              onChange={(e) => setForm({ ...form, linhaId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">Opcional</option>
              {lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} — {l.nome}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
};
