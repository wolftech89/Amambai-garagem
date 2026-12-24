import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Bus,
  Fuel,
  Wrench,
  Wallet,
  Route,
  Gauge,
  AlertTriangle,
  ArrowUpRight,
  MessageSquare,
  FileSpreadsheet,
  Plus,
  Bot,
  CalendarClock,
  TrendingUp,
  Activity,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  MAINTENANCE_TYPE_LABELS,
  type MaintenanceType,
  type NavSection,
} from '../types';
import {
  currentMonthPrefix,
  formatCurrency,
  formatDateBR,
  formatDateTimeBR,
  formatKm,
  formatNumber,
  todayISO,
} from '../utils/format';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
}

const MONTH_SHORT_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTH_FULL_PT = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

function getLastSixMonths(): { key: string; label: string }[] {
  const now = new Date();
  const out: { key: string; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth();
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    const label = `${MONTH_SHORT_PT[m]}/${String(y).slice(2)}`;
    out.push({ key, label });
  }
  return out;
}

function getCurrentMonthLabel(): string {
  const now = new Date();
  return `${MONTH_FULL_PT[now.getMonth()]} de ${now.getFullYear()}`;
}

function diffDaysFromToday(dateStr: string): number {
  const today = new Date(`${todayISO()}T00:00:00`);
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

const STATUS_COLORS = {
  ativo: '#16A34A',
  manutencao: '#D97706',
  inativo: '#64748B',
};

const MAINT_TYPE_COLORS: Record<MaintenanceType, string> = {
  preventiva: '#1D4ED8',
  corretiva: '#DC2626',
  pneu: '#D97706',
  eletrica: '#7C3AED',
  revisao: '#0D9488',
  funilaria: '#64748B',
};

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const { profile, role } = useAuth();
  const {
    buses,
    lines,
    fuelLogs,
    mileageLogs,
    maintenances,
    financialEntries,
    messages,
    chatDirectory,
    unreadMessagesCount,
    loading,
  } = useData();

  const monthPrefix = currentMonthPrefix();
  const monthLabel = getCurrentMonthLabel();
  const canSeeFinance = role === 'admin_ti' || role === 'gestor';
  const canManageFleet = role === 'admin_ti' || role === 'gestor_frota';
  const canOperate = role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico';

  const stats = useMemo(() => {
    const totalBuses = buses.length;
    const ativos = buses.filter((b) => b.status === 'ativo').length;
    const emManutencao = buses.filter((b) => b.status === 'manutencao').length;
    const inativos = buses.filter((b) => b.status === 'inativo').length;
    const disponibilidadePct = totalBuses > 0 ? (ativos / totalBuses) * 100 : 0;

    const kmTotalFrota = buses.reduce((acc, b) => acc + (b.kmAtual || 0), 0);
    const activeLines = lines.filter((l) => l.ativa).length;
    const busesAlocados = buses.filter((b) => !!b.linhaId).length;
    const busesSemLinha = totalBuses - busesAlocados;

    const monthFuel = fuelLogs.filter((f) => f.data.startsWith(monthPrefix));
    const monthMileage = mileageLogs.filter((m) => m.data.startsWith(monthPrefix));
    const monthMaint = maintenances.filter((m) => m.data.startsWith(monthPrefix));
    const monthFin = financialEntries.filter((e) => e.data.startsWith(monthPrefix));

    const gastoCombustivelMes = monthFuel.reduce((acc, f) => acc + f.valorTotal, 0);
    const litrosMes = monthFuel.reduce((acc, f) => acc + f.litros, 0);
    const precoMedioLitro = litrosMes > 0 ? gastoCombustivelMes / litrosMes : 0;

    const kmRodadoCombustivel = monthFuel.reduce(
      (acc, f) => acc + Math.max(0, (f.kmAtual || 0) - (f.kmAnterior || 0)),
      0
    );
    const kmRodadoLeituras = monthMileage.reduce((acc, m) => acc + (m.kmPercorrido || 0), 0);
    const kmRodadoMes = Math.max(kmRodadoCombustivel, kmRodadoLeituras);

    const gastoManutMes = monthMaint.reduce((acc, m) => acc + m.valor, 0);
    const ordensAbertas = maintenances.filter((m) => m.status !== 'concluida').length;
    const ordensConcluidasMes = monthMaint.filter((m) => m.status === 'concluida').length;
    const custoMedioPorBusMes = totalBuses > 0 ? (gastoCombustivelMes + gastoManutMes) / totalBuses : 0;
    const custoPorKmMes = kmRodadoMes > 0 ? (gastoCombustivelMes + gastoManutMes) / kmRodadoMes : 0;

    const passagensMes = monthFin
      .filter((e) => e.tipo === 'entrada_passagem')
      .reduce((acc, e) => acc + e.valor, 0);
    const contratosMes = monthFin
      .filter((e) => e.tipo === 'entrada_contrato')
      .reduce((acc, e) => acc + e.valor, 0);
    const entradasMes = passagensMes + contratosMes;
    const despesasExtrasMes = monthFin
      .filter((e) => e.tipo === 'despesa_extra')
      .reduce((acc, e) => acc + e.valor, 0);
    const totalDespesasMes = gastoCombustivelMes + gastoManutMes + despesasExtrasMes;
    const saldoMes = entradasMes - totalDespesasMes;
    const receitasPendentes = financialEntries
      .filter((e) => e.tipo !== 'despesa_extra' && e.status === 'pendente')
      .reduce((acc, e) => acc + e.valor, 0);

    const consumosValidos = fuelLogs
      .map((f) => f.consumoKmL)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const mediaGeralKmL = consumosValidos.length
      ? consumosValidos.reduce((a, b) => a + b, 0) / consumosValidos.length
      : 0;

    const agentsCount = chatDirectory.filter((p) => p.type === 'agent').length;
    const usersCount = chatDirectory.filter((p) => p.type === 'user').length;

    return {
      totalBuses,
      ativos,
      emManutencao,
      inativos,
      disponibilidadePct,
      kmTotalFrota,
      kmRodadoMes,
      activeLines,
      busesAlocados,
      busesSemLinha,
      gastoCombustivelMes,
      litrosMes,
      precoMedioLitro,
      mediaGeralKmL,
      gastoManutMes,
      ordensAbertas,
      ordensConcluidasMes,
      custoMedioPorBusMes,
      custoPorKmMes,
      passagensMes,
      contratosMes,
      entradasMes,
      despesasExtrasMes,
      totalDespesasMes,
      saldoMes,
      receitasPendentes,
      agentsCount,
      usersCount,
      monthFuelCount: monthFuel.length,
      monthMaintCount: monthMaint.length,
      monthMileageCount: monthMileage.length,
    };
  }, [buses, lines, fuelLogs, mileageLogs, maintenances, financialEntries, chatDirectory, monthPrefix]);

  const sixMonthSeries = useMemo(() => {
    const months = getLastSixMonths();
    return months.map(({ key, label }) => {
      const comb = fuelLogs
        .filter((f) => f.data.startsWith(key))
        .reduce((acc, f) => acc + f.valorTotal, 0);
      const mnt = maintenances
        .filter((m) => m.data.startsWith(key))
        .reduce((acc, m) => acc + m.valor, 0);
      const rec = financialEntries
        .filter((e) => e.data.startsWith(key) && e.tipo !== 'despesa_extra')
        .reduce((acc, e) => acc + e.valor, 0);
      const extra = financialEntries
        .filter((e) => e.data.startsWith(key) && e.tipo === 'despesa_extra')
        .reduce((acc, e) => acc + e.valor, 0);
      return {
        mes: label,
        Combustível: Number(comb.toFixed(2)),
        Manutenção: Number(mnt.toFixed(2)),
        Despesas: Number((comb + mnt + extra).toFixed(2)),
        Receitas: Number(rec.toFixed(2)),
      };
    });
  }, [fuelLogs, maintenances, financialEntries]);

  const hasSixMonthData = sixMonthSeries.some(
    (p) => p.Combustível > 0 || p.Manutenção > 0 || p.Receitas > 0
  );

  const busCostChart = useMemo(() => {
    return buses
      .map((bus) => {
        const comb = fuelLogs
          .filter((f) => f.busId === bus.id && f.data.startsWith(monthPrefix))
          .reduce((a, f) => a + f.valorTotal, 0);
        const mnt = maintenances
          .filter((m) => m.busId === bus.id && m.data.startsWith(monthPrefix))
          .reduce((a, m) => a + m.valor, 0);
        return {
          name: bus.prefixo,
          Combustível: Number(comb.toFixed(2)),
          Manutenção: Number(mnt.toFixed(2)),
          total: comb + mnt,
        };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [buses, fuelLogs, maintenances, monthPrefix]);

  const statusBreakdown = useMemo(() => {
    return [
      { name: 'Em operação', value: stats.ativos, color: STATUS_COLORS.ativo },
      { name: 'Em manutenção', value: stats.emManutencao, color: STATUS_COLORS.manutencao },
      { name: 'Parado / Inativo', value: stats.inativos, color: STATUS_COLORS.inativo },
    ];
  }, [stats.ativos, stats.emManutencao, stats.inativos]);

  const maintByType = useMemo(() => {
    const totals = new Map<MaintenanceType, { count: number; valor: number }>();
    for (const m of maintenances) {
      const curr = totals.get(m.tipo) || { count: 0, valor: 0 };
      curr.count += 1;
      curr.valor += m.valor || 0;
      totals.set(m.tipo, curr);
    }
    const items = (Object.keys(MAINTENANCE_TYPE_LABELS) as MaintenanceType[])
      .map((tipo) => {
        const info = totals.get(tipo) || { count: 0, valor: 0 };
        return {
          tipo,
          label: MAINTENANCE_TYPE_LABELS[tipo],
          count: info.count,
          valor: info.valor,
          color: MAINT_TYPE_COLORS[tipo],
        };
      })
      .sort((a, b) => b.valor - a.valor);
    const maxVal = Math.max(...items.map((i) => i.valor), 0);
    return { items, maxVal };
  }, [maintenances]);

  const efficiencyRanking = useMemo(() => {
    return buses
      .map((bus) => {
        const logs = fuelLogs.filter((f) => f.busId === bus.id);
        const monthLogs = logs.filter((f) => f.data.startsWith(monthPrefix));
        const litersMonth = monthLogs.reduce((a, f) => a + f.litros, 0);
        const costMonth = monthLogs.reduce((a, f) => a + f.valorTotal, 0);
        const maintMonth = maintenances
          .filter((m) => m.busId === bus.id && m.data.startsWith(monthPrefix))
          .reduce((a, m) => a + m.valor, 0);
        const kmMonth = monthLogs.reduce(
          (a, f) => a + Math.max(0, (f.kmAtual || 0) - (f.kmAnterior || 0)),
          0
        );
        const validKmL = logs
          .map((f) => f.consumoKmL)
          .filter((v): v is number => typeof v === 'number' && v > 0);
        const avgKmL = validKmL.length
          ? validKmL.reduce((a, b) => a + b, 0) / validKmL.length
          : 0;
        const costPerKm = kmMonth > 0 ? (costMonth + maintMonth) / kmMonth : 0;
        return {
          id: bus.id,
          prefixo: bus.prefixo,
          placa: bus.placa,
          kmAtual: bus.kmAtual,
          avgKmL,
          litersMonth,
          costTotalMonth: costMonth + maintMonth,
          costPerKm,
        };
      })
      .sort((a, b) => {
        if (b.avgKmL !== a.avgKmL) return b.avgKmL - a.avgKmL;
        return b.costTotalMonth - a.costTotalMonth;
      })
      .slice(0, 6);
  }, [buses, fuelLogs, maintenances, monthPrefix]);

  const linesOverview = useMemo(() => {
    return lines
      .map((line) => {
        const allocated = buses.filter((b) => b.linhaId === line.id);
        const activeAllocated = allocated.filter((b) => b.status === 'ativo').length;
        const totalKm = allocated.reduce((acc, b) => acc + (b.kmAtual || 0), 0);
        return {
          id: line.id,
          codigo: line.codigo,
          nome: line.nome,
          trecho: `${line.origem} → ${line.destino}`,
          distanciaKm: line.distanciaKm,
          ativa: line.ativa,
          busesCount: allocated.length,
          activeAllocated,
          totalKm,
        };
      })
      .sort((a, b) => b.busesCount - a.busesCount)
      .slice(0, 6);
  }, [lines, buses]);

  const alerts = useMemo(() => {
    const busMap = new Map(buses.map((b) => [b.id, b]));
    const items: {
      id: string;
      severity: 'high' | 'warn';
      title: string;
      detail: string;
    }[] = [];

    for (const m of maintenances) {
      const bus = busMap.get(m.busId);
      if (m.proximaRevisaoKm && bus) {
        const rem = m.proximaRevisaoKm - bus.kmAtual;
        if (rem <= 2000) {
          items.push({
            id: `km_${m.id}`,
            severity: rem <= 0 ? 'high' : 'warn',
            title: `${bus.prefixo} · ${m.descricao}`,
            detail:
              rem <= 0
                ? `Revisão vencida por odômetro (${formatKm(Math.abs(rem))} excedidos)`
                : `Próxima revisão em ${formatKm(rem)}`,
          });
        }
      }
      if (m.proximaRevisaoData) {
        const days = diffDaysFromToday(m.proximaRevisaoData);
        if (days <= 14) {
          items.push({
            id: `dt_${m.id}`,
            severity: days < 0 ? 'high' : 'warn',
            title: `${bus?.prefixo || m.busPrefixo || 'Ônibus'} · ${m.descricao}`,
            detail:
              days < 0
                ? `Revisão vencida há ${Math.abs(days)} dia(s) (${formatDateBR(m.proximaRevisaoData)})`
                : days === 0
                  ? `Revisão prevista para hoje (${formatDateBR(m.proximaRevisaoData)})`
                  : `Revisão em ${days} dia(s) (${formatDateBR(m.proximaRevisaoData)})`,
          });
        }
      }
    }

    return items.slice(0, 6);
  }, [buses, maintenances]);

  const upcomingMaint = useMemo(() => {
    return maintenances
      .filter((m) => m.status !== 'concluida')
      .sort((a, b) => a.data.localeCompare(b.data))
      .slice(0, 5);
  }, [maintenances]);

  const recentActivities = useMemo(() => {
    const items: {
      id: string;
      sortKey: string;
      kind: 'fuel' | 'km' | 'maint';
      title: string;
      meta: string;
      value: string;
    }[] = [];

    for (const f of fuelLogs.slice(0, 8)) {
      items.push({
        id: `f_${f.id}`,
        sortKey: f.data,
        kind: 'fuel',
        title: `${f.busPrefixo || 'Ônibus'} · Abastecimento (${formatNumber(f.litros, 1)} L)`,
        meta: `${formatDateBR(f.data)}${f.posto ? ` · ${f.posto}` : ''}${f.consumoKmL ? ` · ${formatNumber(f.consumoKmL, 2)} km/L` : ''}`,
        value: formatCurrency(f.valorTotal),
      });
    }
    for (const m of maintenances.slice(0, 8)) {
      items.push({
        id: `m_${m.id}`,
        sortKey: m.data,
        kind: 'maint',
        title: `${m.busPrefixo || 'Ônibus'} · ${m.descricao}`,
        meta: `${formatDateBR(m.data)} · ${MAINTENANCE_TYPE_LABELS[m.tipo]}`,
        value: formatCurrency(m.valor),
      });
    }
    for (const k of mileageLogs.slice(0, 6)) {
      items.push({
        id: `k_${k.id}`,
        sortKey: k.data,
        kind: 'km',
        title: `${k.busPrefixo || 'Ônibus'} · Leitura de odômetro`,
        meta: `${formatDateBR(k.data)}${k.motorista ? ` · ${k.motorista}` : ''}`,
        value: `+${formatKm(k.kmPercorrido)}`,
      });
    }

    return items.sort((a, b) => b.sortKey.localeCompare(a.sortKey)).slice(0, 7);
  }, [fuelLogs, maintenances, mileageLogs]);

  const recentMessages = useMemo(() => {
    return [...messages]
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
      .slice(0, 5);
  }, [messages]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-80 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Boas-vindas e atalhos rápidos */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 capitalize">{monthLabel}</p>
          <h2 className="mt-0.5 text-lg font-semibold text-slate-900 truncate">
            Olá, {profile?.nome || 'Colaborador'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {buses.length === 0
              ? 'Painel pronto para acompanhamento em tempo real. Cadastre os ônibus ou importe suas planilhas para preencher os indicadores.'
              : `Acompanhamento completo de ${stats.totalBuses} ônibus, ${stats.activeLines} linha(s) ativa(s) e ${stats.agentsCount} agente(s) de IA integrado(s).`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {canManageFleet && (
            <button
              type="button"
              onClick={() => onNavigate('frota')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Ônibus
            </button>
          )}
          {canOperate && (
            <button
              type="button"
              onClick={() => onNavigate('abastecimentos')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Fuel className="w-3.5 h-3.5" />
              Abastecer
            </button>
          )}
          {canOperate && (
            <button
              type="button"
              onClick={() => onNavigate('manutencoes')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              Manutenção
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('mensagens')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Mensagens
            {unreadMessagesCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded bg-[#1D4ED8] text-white text-[10px] font-mono tabular-nums">
                {unreadMessagesCount}
              </span>
            )}
          </button>
          {role !== 'mecanico' && (
            <button
              type="button"
              onClick={() => onNavigate('importar')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Importar planilhas
            </button>
          )}
        </div>
      </section>

      {/* Grade completa de KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Frota cadastrada</span>
            <Bus className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.totalBuses}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            {stats.ativos} ativos · {stats.emManutencao} oficina · {stats.inativos} parados ({formatNumber(stats.disponibilidadePct, 0)}%)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Quilometragem da frota</span>
            <Gauge className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatKm(stats.kmTotalFrota)}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            {formatKm(stats.kmRodadoMes)} rodados no mês · {stats.monthMileageCount} leituras
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Combustível (mês)</span>
            <Fuel className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(stats.gastoCombustivelMes)}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            {formatNumber(stats.litrosMes, 1)} L · {formatCurrency(stats.precoMedioLitro)}/L · {formatNumber(stats.mediaGeralKmL, 2)} km/L
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Manutenção (mês)</span>
            <Wrench className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(stats.gastoManutMes)}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            {stats.ordensAbertas} abertas · {stats.ordensConcluidasMes} concluídas no mês
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Linhas e alocações</span>
            <Route className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.activeLines}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            {stats.busesAlocados} ônibus alocados · {stats.busesSemLinha} sem linha
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Custo operacional por KM</span>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(stats.custoPorKmMes)}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            Média {formatCurrency(stats.custoMedioPorBusMes)} / ônibus no mês
          </p>
        </div>

        {canSeeFinance ? (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Entradas e saldo (mês)</span>
              <Wallet className="w-4 h-4 text-slate-400" />
            </div>
            <p
              className={`mt-2.5 text-2xl font-semibold font-mono tabular-nums ${
                stats.saldoMes >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatCurrency(stats.saldoMes)}
            </p>
            <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
              Rec. {formatCurrency(stats.entradasMes)} · Desp. {formatCurrency(stats.totalDespesasMes)}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Lançamentos do mês</span>
              <Activity className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-2.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {stats.monthFuelCount + stats.monthMaintCount + stats.monthMileageCount}
            </p>
            <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
              {stats.monthFuelCount} abast. · {stats.monthMaintCount} manut. · {stats.monthMileageCount} KM
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => onNavigate('mensagens')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Mensagens & Agentes IA</span>
            <MessageSquare className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {messages.length}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            {unreadMessagesCount > 0 ? (
              <span className="text-[#1D4ED8] font-medium">{unreadMessagesCount} não lida(s) · </span>
            ) : null}
            {stats.usersCount} usuário(s) · {stats.agentsCount} agente(s) IA
          </p>
        </button>
      </section>

      {/* Detalhamento financeiro rápido para Gestor / Admin TI */}
      {canSeeFinance && (
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Resumo financeiro do mês</h2>
              <p className="text-xs text-slate-500">
                Receitas de passagens e contratos frente aos custos operacionais da garagem
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('financeiro')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Abrir financeiro
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-100">
            <div className="pt-2 sm:pt-0">
              <p className="text-xs text-slate-500">Passagens</p>
              <p className="mt-1 text-lg font-semibold text-emerald-700 font-mono tabular-nums">
                {formatCurrency(stats.passagensMes)}
              </p>
            </div>
            <div className="pt-2 sm:pt-0 lg:pl-4">
              <p className="text-xs text-slate-500">Contratos</p>
              <p className="mt-1 text-lg font-semibold text-emerald-700 font-mono tabular-nums">
                {formatCurrency(stats.contratosMes)}
              </p>
            </div>
            <div className="pt-2 sm:pt-0 lg:pl-4">
              <p className="text-xs text-slate-500">Despesas extras</p>
              <p className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
                {formatCurrency(stats.despesasExtrasMes)}
              </p>
            </div>
            <div className="pt-2 sm:pt-0 lg:pl-4">
              <p className="text-xs text-slate-500">Total de saídas</p>
              <p className="mt-1 text-lg font-semibold text-amber-700 font-mono tabular-nums">
                {formatCurrency(stats.totalDespesasMes)}
              </p>
            </div>
            <div className="pt-2 sm:pt-0 lg:pl-4 col-span-2 lg:col-span-1">
              <p className="text-xs text-slate-500">Receitas pendentes</p>
              <p className="mt-1 text-lg font-semibold text-slate-700 font-mono tabular-nums">
                {formatCurrency(stats.receitasPendentes)}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Gráficos principais: Evolução 6 meses + Status da frota */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Evolução dos últimos 6 meses</h2>
              <p className="text-xs text-slate-500">
                {canSeeFinance
                  ? 'Combustível, manutenção e receitas acumuladas por mês (R$)'
                  : 'Combustível e manutenção registrados por mês (R$)'}
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={sixMonthSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="mes"
                  tick={{ fontSize: 12, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                />
                <Tooltip
                  formatter={(value: unknown) => formatCurrency(Number(value || 0))}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Combustível" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="Manutenção" fill="#D97706" radius={[4, 4, 0, 0]} maxBarSize={36} />
                {canSeeFinance && (
                  <Line
                    type="monotone"
                    dataKey="Receitas"
                    stroke="#16A34A"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {!hasSixMonthData && (
            <p className="mt-2 text-xs text-slate-500 text-center">
              Ainda não há lançamentos nos últimos 6 meses. Os valores serão exibidos automaticamente conforme você registrar abastecimentos, manutenções e receitas.
            </p>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Situação da frota</h2>
              <p className="text-xs text-slate-500">Disponibilidade operacional atual</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('frota')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver frota
            </button>
          </div>
          <div className="h-48 w-full flex items-center justify-center">
            {stats.totalBuses === 0 ? (
              <div className="text-center">
                <Bus className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-500">Nenhum ônibus cadastrado ainda.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusBreakdown.filter((s) => s.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={2}
                  >
                    {statusBreakdown
                      .filter((s) => s.value > 0)
                      .map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown) => `${value} ônibus`}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-4 divide-y divide-slate-100 text-sm">
            {statusBreakdown.map((item) => {
              const pct = stats.totalBuses > 0 ? (item.value / stats.totalBuses) * 100 : 0;
              return (
                <div key={item.name} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-slate-700">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span>{item.name}</span>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-slate-900">
                    {item.value} ({formatNumber(pct, 0)}%)
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Custos por veículo + Manutenções por categoria */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Custos por ônibus no mês</h2>
              <p className="text-xs text-slate-500">Top 8 veículos — combustível comparado com manutenção (R$)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(canSeeFinance ? 'financeiro' : 'manutencoes')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Detalhes
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {busCostChart.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center">
              <Fuel className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-sm font-medium text-slate-700">Sem veículos para comparar</p>
              <p className="text-xs text-slate-500 mt-1">
                Cadastre os ônibus da frota para acompanhar os custos individuais de cada carro.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={busCostChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip
                    formatter={(value: unknown) => formatCurrency(Number(value || 0))}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Combustível" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={34} />
                  <Bar dataKey="Manutenção" fill="#D97706" radius={[4, 4, 0, 0]} maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Manutenção por tipo</h2>
              <p className="text-xs text-slate-500">Total acumulado no histórico</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('manutencoes')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Abrir
            </button>
          </div>
          <div className="space-y-3.5">
            {maintByType.items.map((item) => {
              const widthPct = maintByType.maxVal > 0 ? (item.valor / maintByType.maxVal) * 100 : 0;
              return (
                <div key={item.tipo}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700">
                      {item.label}{' '}
                      <span className="text-slate-400 font-mono tabular-nums">({item.count})</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {formatCurrency(item.valor)}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Ranking de eficiência + Linhas e alocações */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Eficiência e custo por ônibus</h2>
              <p className="text-xs text-slate-500">Média de consumo (km/L) e gastos no mês</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('abastecimentos')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Abastecimentos
            </button>
          </div>
          {efficiencyRanking.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Cadastre ônibus e abastecimentos para visualizar o ranking de economia.
            </p>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2 pr-3 font-medium">Ônibus</th>
                      <th className="py-2 px-3 font-medium text-right">Odômetro</th>
                      <th className="py-2 px-3 font-medium text-right">Média</th>
                      <th className="py-2 px-3 font-medium text-right">Gasto mês</th>
                      <th className="py-2 pl-3 font-medium text-right">R$/km</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {efficiencyRanking.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900">{row.prefixo}</p>
                          <p className="text-xs text-slate-500 font-mono">{row.placa}</p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                          {formatKm(row.kmAtual)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-900">
                          {row.avgKmL > 0 ? `${formatNumber(row.avgKmL, 2)} km/L` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-900">
                          {formatCurrency(row.costTotalMonth)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-xs text-slate-700">
                          {row.costPerKm > 0 ? formatCurrency(row.costPerKm) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-slate-100">
                {efficiencyRanking.map((row) => (
                  <div key={row.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 text-sm">{row.prefixo}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {row.placa} · {formatKm(row.kmAtual)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-semibold font-mono tabular-nums text-slate-900">
                        {row.avgKmL > 0 ? `${formatNumber(row.avgKmL, 2)} km/L` : '—'}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-500">
                        {formatCurrency(row.costTotalMonth)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Linhas e alocações</h2>
              <p className="text-xs text-slate-500">Distribuição da frota por rota operacional</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('linhas')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Gerenciar linhas
            </button>
          </div>
          {linesOverview.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Nenhuma linha cadastrada. Cadastre as rotas para alocar os ônibus.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {linesOverview.map((line) => (
                <div key={line.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          line.ativa ? 'bg-emerald-600' : 'bg-slate-400'
                        }`}
                      />
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {line.codigo} — {line.nome}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5 pl-4">
                      {line.trecho} · {formatNumber(line.distanciaKm, 1)} km
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold font-mono tabular-nums text-slate-900">
                      {line.busesCount} ônibus
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      {line.activeAllocated} em operação
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Alertas + Atividades recentes + Mensagens recentes */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Alertas e agenda</h2>
            <button
              type="button"
              onClick={() => onNavigate('manutencoes')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver todas
            </button>
          </div>

          {alerts.length > 0 && (
            <div className="mb-4 pb-4 border-b border-slate-100 space-y-2.5">
              {alerts.map((alert) => (
                <div key={alert.id} className="flex items-start gap-2.5 text-xs">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      alert.severity === 'high' ? 'text-red-600' : 'text-amber-600'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">{alert.title}</p>
                    <p className="text-slate-600">{alert.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex-1 divide-y divide-slate-100">
            {upcomingMaint.length === 0 ? (
              <div className="py-6 text-center">
                <CalendarClock className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-500">Nenhuma manutenção pendente ou alerta ativo.</p>
              </div>
            ) : (
              upcomingMaint.map((m) => (
                <div key={m.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">
                      {m.busPrefixo || 'Ônibus'} · {m.descricao}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatDateBR(m.data)} · {m.status === 'em_andamento' ? 'Em andamento' : 'Agendada'}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                    {formatCurrency(m.valor)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Atividade recente</h2>
            <button
              type="button"
              onClick={() => onNavigate('abastecimentos')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Histórico
            </button>
          </div>
          {recentActivities.length === 0 ? (
            <div className="py-8 text-center">
              <Activity className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <p className="text-xs text-slate-500">
                Os últimos abastecimentos, leituras de KM e manutenções aparecerão aqui.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentActivities.map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {item.kind === 'fuel' && <Fuel className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />}
                    {item.kind === 'maint' && <Wrench className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />}
                    {item.kind === 'km' && <Gauge className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 truncate">{item.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">{item.meta}</p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-900 shrink-0">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">Últimas mensagens</h2>
            <button
              type="button"
              onClick={() => onNavigate('mensagens')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Abrir chat
            </button>
          </div>
          {recentMessages.length === 0 ? (
            <div className="py-8 text-center flex-1 flex flex-col items-center justify-center">
              <MessageSquare className="w-7 h-7 text-slate-300 mb-2" />
              <p className="text-xs text-slate-500 max-w-[220px]">
                Nenhuma mensagem ainda. Converse com a equipe ou com os agentes de IA cadastrados.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('mensagens')}
                className="mt-3 px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] cursor-pointer"
              >
                Iniciar conversa
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentMessages.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => onNavigate('mensagens')}
                  className="w-full text-left py-2.5 hover:bg-slate-50/70 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {msg.senderType === 'agent' && <Bot className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />}
                      <span className="text-xs font-medium text-slate-900 truncate">
                        {msg.senderName}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {formatDateTimeBR(msg.createdAtIso)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">{msg.body}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                    Para: {msg.recipientName}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
