import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  Area,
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
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
} from 'recharts';
import {
  Bus,
  Fuel,
  Wallet,
  Activity,
  HeartPulse,
  Wrench,
  Route,
  Lightbulb,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  HR_EXAM_TYPE_LABELS,
  MAINTENANCE_TYPE_LABELS,
  type HrExamType,
  type MaintenanceType,
} from '../types';
import {
  currentMonthPrefix,
  formatCurrency,
  formatKm,
  formatNumber,
  todayISO,
} from '../utils/format';
import { computeFleetFinanceBreakdown } from '../utils/fleetAnalytics';

const HERO_IMAGE_SRC = '/src/assets/images/precision_fleet_hero_1798285930511.jpg';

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
    out.push({
      key: `${y}-${String(m + 1).padStart(2, '0')}`,
      label: `${MONTH_SHORT_PT[m]}/${String(y).slice(2)}`,
    });
  }
  return out;
}

function getCurrentMonthLabel(): string {
  const now = new Date();
  return `${MONTH_FULL_PT[now.getMonth()]} de ${now.getFullYear()}`;
}

function diffDaysFromToday(dateStr?: string): number | null {
  if (!dateStr || dateStr.length < 10) return null;
  const today = new Date(`${todayISO()}T00:00:00`);
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatClock(now: Date): string {
  return now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const STATUS_COLORS = {
  ativo: '#52B788',
  manutencao: '#D9A45E',
  inativo: '#64748B',
};

const MAINT_TYPE_COLORS: Record<MaintenanceType, string> = {
  preventiva: '#6B9BD1',
  corretiva: '#D1727E',
  pneu: '#D9A45E',
  eletrica: '#8B92D6',
  revisao: '#52B788',
  funilaria: '#64748B',
};

const RadialGauge: React.FC<{ percent: number; color: string; size?: number }> = ({
  percent,
  color,
  size = 56,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const stroke = 4;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90" aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="rgba(148, 163, 184, 0.16)"
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        strokeLinecap="round"
        style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1)' }}
      />
    </svg>
  );
};

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(16, 21, 29, 0.96)',
  border: '1px solid rgba(137, 180, 227, 0.35)',
  borderRadius: '4px',
  color: '#E2E8F0',
  fontSize: '12px',
  fontFamily: 'JetBrains Mono, monospace',
};

export const DashboardView: React.FC = () => {
  const { profile, role } = useAuth();
  const {
    buses,
    lines,
    fuelLogs,
    mileageLogs,
    maintenances,
    financialEntries,
    improvementTickets,
    hrEmployees,
    hrExams,
    hrMedicalLeaves,
    loading,
  } = useData();

  const [clock, setClock] = useState(() => new Date());
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const monthPrefix = currentMonthPrefix();
  const monthLabel = getCurrentMonthLabel();
  const canSeeFinance = role === 'admin_ti' || role === 'gestor';
  const canSeeHr = role === 'admin_ti' || role === 'gestor' || role === 'rh';
  const canSeeFleetCharts = role !== 'rh';

  const stats = useMemo(() => {
    const totalBuses = buses.length;
    const ativos = buses.filter((b) => b.status === 'ativo').length;
    const emManutencao = buses.filter((b) => b.status === 'manutencao').length;
    const inativos = buses.filter((b) => b.status === 'inativo').length;
    const disponibilidadePct = totalBuses > 0 ? (ativos / totalBuses) * 100 : 0;

    const kmTotalFrota = buses.reduce((acc, b) => acc + (b.kmAtual || 0), 0);
    const activeLines = lines.filter((l) => l.ativa).length;
    const busesAlocados = buses.filter((b) => !!b.linhaId).length;
    const alocacaoPct = totalBuses > 0 ? (busesAlocados / totalBuses) * 100 : 0;

    const monthFuel = fuelLogs.filter((f) => f.data.startsWith(monthPrefix));
    const monthMileage = mileageLogs.filter((m) => m.data.startsWith(monthPrefix));
    const monthMaint = maintenances.filter((m) => m.data.startsWith(monthPrefix));
    const monthFin = financialEntries.filter((e) => e.data.startsWith(monthPrefix));

    const gastoCombustivelMes = monthFuel.reduce((acc, f) => acc + f.valorTotal, 0);
    const litrosMes = monthFuel.reduce((acc, f) => acc + f.litros, 0);

    const kmRodadoCombustivel = monthFuel.reduce(
      (acc, f) => acc + Math.max(0, (f.kmAtual || 0) - (f.kmAnterior || 0)),
      0
    );
    const kmRodadoLeituras = monthMileage.reduce((acc, m) => acc + (m.kmPercorrido || 0), 0);
    const kmRodadoMes = Math.max(kmRodadoCombustivel, kmRodadoLeituras);

    const gastoManutMes = monthMaint.reduce((acc, m) => acc + m.valor, 0);
    const ordensAbertas = maintenances.filter((m) => m.status !== 'concluida').length;
    const preventivasCount = maintenances.filter(
      (m) => m.tipo === 'preventiva' || m.tipo === 'revisao'
    ).length;
    const preventivaPct = maintenances.length > 0 ? (preventivasCount / maintenances.length) * 100 : 0;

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

    const consumosValidos = fuelLogs
      .map((f) => f.consumoKmL)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const mediaGeralKmL = consumosValidos.length
      ? consumosValidos.reduce((a, b) => a + b, 0) / consumosValidos.length
      : 0;
    const eficienciaPct = mediaGeralKmL > 0 ? Math.min(100, (mediaGeralKmL / 4.5) * 100) : 0;

    const ordensFechadasPct =
      maintenances.length > 0
        ? ((maintenances.length - ordensAbertas) / maintenances.length) * 100
        : 0;

    const coberturaAbastPct =
      totalBuses > 0
        ? Math.min(100, (new Set(monthFuel.map((f) => f.busId)).size / totalBuses) * 100)
        : 0;

    return {
      totalBuses,
      ativos,
      emManutencao,
      inativos,
      disponibilidadePct,
      kmTotalFrota,
      kmRodadoMes,
      activeLines,
      alocacaoPct,
      gastoCombustivelMes,
      litrosMes,
      mediaGeralKmL,
      eficienciaPct,
      gastoManutMes,
      ordensAbertas,
      ordensFechadasPct,
      preventivaPct,
      coberturaAbastPct,
      entradasMes,
      passagensMes,
      contratosMes,
      despesasExtrasMes,
      totalDespesasMes,
      saldoMes,
      monthFuelCount: monthFuel.length,
      monthMaintCount: monthMaint.length,
      monthMileageCount: monthMileage.length,
    };
  }, [buses, lines, fuelLogs, mileageLogs, maintenances, financialEntries, monthPrefix]);

  const radarData = useMemo(
    () => [
      { metric: 'Disponib.', value: Math.round(stats.disponibilidadePct) },
      { metric: 'Alocação', value: Math.round(stats.alocacaoPct) },
      { metric: 'Preventiva', value: Math.round(stats.preventivaPct) },
      { metric: 'Consumo', value: Math.round(stats.eficienciaPct) },
      { metric: 'Ordens OK', value: Math.round(stats.ordensFechadasPct) },
      { metric: 'Leituras', value: Math.round(stats.coberturaAbastPct) },
    ],
    [
      stats.disponibilidadePct,
      stats.alocacaoPct,
      stats.preventivaPct,
      stats.eficienciaPct,
      stats.ordensFechadasPct,
      stats.coberturaAbastPct,
    ]
  );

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
      const kmF = fuelLogs
        .filter((f) => f.data.startsWith(key))
        .reduce((acc, f) => acc + Math.max(0, (f.kmAtual || 0) - (f.kmAnterior || 0)), 0);
      const kmM = mileageLogs
        .filter((m) => m.data.startsWith(key))
        .reduce((acc, m) => acc + (m.kmPercorrido || 0), 0);
      return {
        mes: label,
        Combustível: Number(comb.toFixed(2)),
        Manutenção: Number(mnt.toFixed(2)),
        Receitas: Number(rec.toFixed(2)),
        KmRodado: Math.round(Math.max(kmF, kmM)),
      };
    });
  }, [fuelLogs, mileageLogs, maintenances, financialEntries]);

  const hasCurrentMonthActivity =
    stats.gastoCombustivelMes > 0 || stats.gastoManutMes > 0 || stats.entradasMes > 0;

  // Para gráficos comparativos de Linhas e Veículos, usa mês atual se houver lançamentos no mês ou todo o histórico se o mês estiver zerado
  const breakdown = useMemo(
    () =>
      computeFleetFinanceBreakdown({
        buses,
        lines,
        fuelLogs,
        mileageLogs,
        maintenances,
        financialEntries: canSeeFinance ? financialEntries : [],
        monthPrefix: hasCurrentMonthActivity ? monthPrefix : undefined,
      }),
    [buses, lines, fuelLogs, mileageLogs, maintenances, financialEntries, canSeeFinance, hasCurrentMonthActivity, monthPrefix]
  );

  const lineComparisonChart = useMemo(() => {
    const rows = [...breakdown.byLine];
    if (breakdown.unallocatedLine.custosTotais > 0 || breakdown.unallocatedLine.receitas > 0) {
      rows.push(breakdown.unallocatedLine);
    }
    return rows
      .sort((a, b) => b.receitas + b.custosTotais - (a.receitas + a.custosTotais))
      .slice(0, 8)
      .map((l) => ({
        name: l.codigo,
        Receitas: Number(l.receitas.toFixed(2)),
        Custos: Number(l.custosTotais.toFixed(2)),
        Combustível: Number(l.combustivel.toFixed(2)),
        Manutenção: Number(l.manutencao.toFixed(2)),
      }));
  }, [breakdown]);

  const busComparisonChart = useMemo(() => {
    return [...breakdown.byBus]
      .sort((a, b) => b.receitas + b.custosTotais - (a.receitas + a.custosTotais))
      .slice(0, 8)
      .map((v) => ({
        name: v.prefixo,
        Receitas: Number(v.receitas.toFixed(2)),
        Custos: Number(v.custosTotais.toFixed(2)),
        Combustível: Number(v.combustivel.toFixed(2)),
        Manutenção: Number(v.manutencao.toFixed(2)),
      }));
  }, [breakdown]);

  const busFuelEfficiencyChart = useMemo(() => {
    return buses
      .map((bus) => {
        const busLogs = fuelLogs.filter((f) => f.busId === bus.id);
        const scopedLogs = hasCurrentMonthActivity
          ? busLogs.filter((f) => f.data.startsWith(monthPrefix))
          : busLogs;
        const litros = scopedLogs.reduce((a, f) => a + f.litros, 0);
        const validKmL = busLogs
          .map((f) => f.consumoKmL)
          .filter((v): v is number => typeof v === 'number' && v > 0);
        const avgKmL = validKmL.length
          ? validKmL.reduce((a, b) => a + b, 0) / validKmL.length
          : 0;
        return {
          name: bus.prefixo,
          Litros: Number(litros.toFixed(1)),
          MediaKmL: Number(avgKmL.toFixed(2)),
        };
      })
      .sort((a, b) => b.Litros - a.Litros || b.MediaKmL - a.MediaKmL)
      .slice(0, 8);
  }, [buses, fuelLogs, hasCurrentMonthActivity, monthPrefix]);

  const statusBreakdown = useMemo(
    () => [
      { name: 'Em operação', value: stats.ativos, color: STATUS_COLORS.ativo },
      { name: 'Em manutenção', value: stats.emManutencao, color: STATUS_COLORS.manutencao },
      { name: 'Parado / Inativo', value: stats.inativos, color: STATUS_COLORS.inativo },
    ],
    [stats.ativos, stats.emManutencao, stats.inativos]
  );

  const maintChartData = useMemo(() => {
    const totals = new Map<MaintenanceType, { count: number; valor: number }>();
    for (const m of maintenances) {
      const curr = totals.get(m.tipo) || { count: 0, valor: 0 };
      curr.count += 1;
      curr.valor += m.valor || 0;
      totals.set(m.tipo, curr);
    }
    return (Object.keys(MAINTENANCE_TYPE_LABELS) as MaintenanceType[])
      .map((tipo) => {
        const info = totals.get(tipo) || { count: 0, valor: 0 };
        return {
          tipo: MAINTENANCE_TYPE_LABELS[tipo],
          Valor: Number(info.valor.toFixed(2)),
          Ordens: info.count,
          color: MAINT_TYPE_COLORS[tipo],
        };
      })
      .sort((a, b) => b.Valor - a.Valor);
  }, [maintenances]);

  const financeCategoryChart = useMemo(() => {
    if (!canSeeFinance) return [];
    return [
      { categoria: 'Passagens', Valor: Number(breakdown.totals.passagens.toFixed(2)), color: '#52B788' },
      { categoria: 'Contratos', Valor: Number(breakdown.totals.contratos.toFixed(2)), color: '#6EC49C' },
      { categoria: 'Combustível', Valor: Number(breakdown.totals.combustivel.toFixed(2)), color: '#6B9BD1' },
      { categoria: 'Manutenção', Valor: Number(breakdown.totals.manutencao.toFixed(2)), color: '#D9A45E' },
      { categoria: 'Extras', Valor: Number(breakdown.totals.despesasExtras.toFixed(2)), color: '#D1727E' },
      { categoria: 'A receber', Valor: Number(breakdown.totals.receitasPendentes.toFixed(2)), color: '#8B92D6' },
    ];
  }, [canSeeFinance, breakdown]);

  const hrCharts = useMemo(() => {
    if (!canSeeHr) {
      return {
        totalActive: 0,
        compliancePct: 100,
        activeLeaves: 0,
        complianceBars: [],
        examTypeBars: [],
      };
    }

    const activeEmployees = hrEmployees.filter((e) => e.status !== 'desligado');
    const activeIds = new Set(activeEmployees.map((e) => e.id));

    let toxOk = 0;
    let toxWarn = 0;
    let toxExpired = 0;

    let cnhOk = 0;
    let cnhWarn = 0;
    let cnhExpired = 0;

    let asoOk = 0;
    let asoWarn = 0;
    let asoExpired = 0;

    for (const emp of activeEmployees) {
      const dTox = diffDaysFromToday(emp.toxicologicoValidade);
      if (dTox !== null) {
        if (dTox < 0) toxExpired++;
        else if (dTox <= 30) toxWarn++;
        else toxOk++;
      }
      const dCnh = diffDaysFromToday(emp.cnhValidade);
      if (dCnh !== null) {
        if (dCnh < 0) cnhExpired++;
        else if (dCnh <= 30) cnhWarn++;
        else cnhOk++;
      }

      const empExams = hrExams.filter((x) => x.employeeId === emp.id && x.status !== 'cancelado');
      const hasExpired = empExams.some((x) => {
        if (x.status === 'vencido') return true;
        if (x.status === 'realizado' && x.dataVencimento) {
          const d = diffDaysFromToday(x.dataVencimento);
          return d !== null && d < 0;
        }
        return false;
      });
      const hasWarn = empExams.some((x) => {
        if (x.status === 'realizado' && x.dataVencimento) {
          const d = diffDaysFromToday(x.dataVencimento);
          return d !== null && d >= 0 && d <= 30;
        }
        return false;
      });
      if (hasExpired) asoExpired++;
      else if (hasWarn) asoWarn++;
      else if (empExams.some((x) => x.status === 'realizado')) asoOk++;
    }

    const activeLeaves = hrMedicalLeaves.filter((l) => l.status === 'ativo').length;
    const overdueAll = toxExpired + cnhExpired + asoExpired;
    const compliancePct =
      activeEmployees.length > 0
        ? Math.max(0, Math.round(((activeEmployees.length - Math.min(activeEmployees.length, overdueAll)) / activeEmployees.length) * 100))
        : 100;

    const complianceBars = [
      { grupo: 'Exames / ASO', EmDia: asoOk, Vence30d: asoWarn, Vencido: asoExpired },
      { grupo: 'Toxicológico', EmDia: toxOk, Vence30d: toxWarn, Vencido: toxExpired },
      { grupo: 'CNH', EmDia: cnhOk, Vence30d: cnhWarn, Vencido: cnhExpired },
    ];

    const byType = new Map<HrExamType, number>();
    for (const ex of hrExams) {
      if (!activeIds.has(ex.employeeId) || ex.status === 'cancelado') continue;
      byType.set(ex.tipo, (byType.get(ex.tipo) || 0) + 1);
    }

    const examTypeBars = (Object.keys(HR_EXAM_TYPE_LABELS) as HrExamType[])
      .map((tipo) => ({
        tipo: HR_EXAM_TYPE_LABELS[tipo].replace(' (ASO)', '').slice(0, 18),
        Quantidade: byType.get(tipo) || 0,
      }))
      .filter((x) => x.Quantidade > 0)
      .sort((a, b) => b.Quantidade - a.Quantidade)
      .slice(0, 7);

    return {
      totalActive: activeEmployees.length,
      compliancePct,
      activeLeaves,
      complianceBars,
      examTypeBars,
    };
  }, [canSeeHr, hrEmployees, hrExams, hrMedicalLeaves]);

  const ticketChartData = useMemo(() => {
    const groups = [
      { status: 'Abertos', Melhorias: 0, Bugs: 0 },
      { status: 'Em análise / Dev', Melhorias: 0, Bugs: 0 },
      { status: 'Resolvidos', Melhorias: 0, Bugs: 0 },
      { status: 'Recusados', Melhorias: 0, Bugs: 0 },
    ];
    for (const t of improvementTickets) {
      const idx =
        t.status === 'aberto'
          ? 0
          : t.status === 'em_analise' || t.status === 'em_desenvolvimento'
            ? 1
            : t.status === 'resolvido'
              ? 2
              : 3;
      if (t.tipo === 'bug') groups[idx].Bugs += 1;
      else groups[idx].Melhorias += 1;
    }
    return groups;
  }, [improvementTickets]);

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="hud-panel h-48 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="hud-panel h-28 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="hud-panel h-80 animate-pulse" />
          <div className="hud-panel h-80 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 text-slate-100">
      {/* Cabeçalho executivo puramente visual (sem botões/opções) */}
      <section className="hud-panel overflow-hidden">
        {!heroImgFailed ? (
          <img
            src={HERO_IMAGE_SRC}
            alt="Ilustração técnica de ônibus moderno em titânio"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center lg:object-[78%_center] opacity-75 select-none pointer-events-none"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_75%_50%,rgba(107,155,209,0.16),transparent_55%)] pointer-events-none"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0D1117] via-[#0D1117]/86 to-[#0D1117]/30 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0D1117]/88 via-transparent to-[#0D1117]/28 pointer-events-none"
        />

        <div className="relative z-10 p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-cyan-200/90 tabular-nums">
              <span className="capitalize">{monthLabel}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>{formatClock(clock)}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Painel executivo de indicadores</span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-tight text-slate-50 leading-tight">
              Centro de Comando Amambai
            </h1>

            <p className="text-sm text-slate-300 max-w-xl leading-relaxed">
              Visão gráfica consolidada para <span className="text-slate-100 font-medium">{profile?.nome || 'Gestão'}</span> com leitura em tempo real de operação, custos, receitas, oficina e saúde ocupacional.
            </p>
          </div>

          <div className="shrink-0 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-x-8 gap-y-3 border-t lg:border-t-0 lg:border-l border-slate-700/50 pt-4 lg:pt-0 lg:pl-7 font-mono tabular-nums">
            <div>
              <p className="text-[11px] text-slate-400">Frota ativa</p>
              <p className="text-xl font-semibold text-cyan-300">
                {stats.ativos}
                <span className="text-xs text-slate-500 font-normal">/{stats.totalBuses}</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Linhas ativas</p>
              <p className="text-xl font-semibold text-white">{stats.activeLines}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Ordens abertas</p>
              <p className={`text-xl font-semibold ${stats.ordensAbertas > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                {stats.ordensAbertas}
              </p>
            </div>
            {canSeeHr ? (
              <div>
                <p className="text-[11px] text-slate-400">Conformidade RH</p>
                <p className="text-xl font-semibold text-emerald-400">{hrCharts.compliancePct}%</p>
              </div>
            ) : (
              <div>
                <p className="text-[11px] text-slate-400">Média km/L</p>
                <p className="text-xl font-semibold text-cyan-300">
                  {stats.mediaGeralKmL > 0 ? formatNumber(stats.mediaGeralKmL, 2) : '—'}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Indicadores visuais com mostradores radiais */}
      {canSeeFleetCharts ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="hud-panel p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-400">Disponibilidade da frota</p>
              <p className="mt-1.5 font-scifi text-3xl font-semibold text-white tabular-nums">
                {formatNumber(stats.disponibilidadePct, 0)}
                <span className="text-sm font-mono text-cyan-400 ml-1">%</span>
              </p>
              <p className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums truncate">
                {stats.ativos} ativos · {stats.emManutencao} oficina · {stats.inativos} parados
              </p>
            </div>
            <RadialGauge percent={stats.disponibilidadePct} color="#89B4E3" />
          </div>

          <div className="hud-panel p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-400">Odômetro acumulado</p>
              <p className="mt-1.5 font-scifi text-2xl sm:text-3xl font-semibold text-white tabular-nums truncate">
                {formatNumber(stats.kmTotalFrota, 0)}
                <span className="text-xs font-mono text-cyan-400 ml-1.5">km</span>
              </p>
              <p className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums truncate">
                {formatKm(stats.kmRodadoMes)} no mês · {stats.monthMileageCount} leituras
              </p>
            </div>
            <RadialGauge percent={stats.alocacaoPct} color="#8B92D6" />
          </div>

          <div className="hud-panel p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-400">Combustível (mês)</p>
              <p className="mt-1.5 font-scifi text-2xl sm:text-3xl font-semibold text-white tabular-nums truncate">
                {formatCurrency(stats.gastoCombustivelMes)}
              </p>
              <p className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums truncate">
                {formatNumber(stats.litrosMes, 0)} L · {formatNumber(stats.mediaGeralKmL, 2)} km/L
              </p>
            </div>
            <RadialGauge percent={stats.eficienciaPct} color="#D9A45E" />
          </div>

          {canSeeFinance ? (
            <div className="hud-panel p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-400">Saldo operacional (mês)</p>
                <p
                  className={`mt-1.5 font-scifi text-2xl sm:text-3xl font-semibold tabular-nums truncate ${
                    stats.saldoMes >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatCurrency(stats.saldoMes)}
                </p>
                <p className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums truncate">
                  Rec. {formatCurrency(stats.entradasMes)} · Saída {formatCurrency(stats.totalDespesasMes)}
                </p>
              </div>
              <Wallet className="w-8 h-8 text-cyan-400/70 shrink-0" />
            </div>
          ) : (
            <div className="hud-panel p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-400">Manutenção (mês)</p>
                <p className="mt-1.5 font-scifi text-2xl sm:text-3xl font-semibold text-amber-400 tabular-nums truncate">
                  {formatCurrency(stats.gastoManutMes)}
                </p>
                <p className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums truncate">
                  {stats.monthMaintCount} ordem(ns) · {stats.ordensAbertas} abertas
                </p>
              </div>
              <Wrench className="w-8 h-8 text-amber-400/70 shrink-0" />
            </div>
          )}
        </section>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="hud-panel p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400">Colaboradores ativos</p>
              <p className="mt-1 font-scifi text-3xl font-semibold text-white tabular-nums">
                {hrCharts.totalActive}
              </p>
            </div>
            <HeartPulse className="w-8 h-8 text-cyan-400/70 shrink-0" />
          </div>
          <div className="hud-panel p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400">Conformidade PCMSO / CNH</p>
              <p className="mt-1 font-scifi text-3xl font-semibold text-emerald-400 tabular-nums">
                {hrCharts.compliancePct}%
              </p>
            </div>
            <RadialGauge percent={hrCharts.compliancePct} color="#52B788" />
          </div>
          <div className="hud-panel p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400">Afastamentos ativos</p>
              <p className="mt-1 font-scifi text-3xl font-semibold text-amber-400 tabular-nums">
                {hrCharts.activeLeaves}
              </p>
            </div>
            <Activity className="w-8 h-8 text-amber-400/70 shrink-0" />
          </div>
        </section>
      )}

      {/* Linha 1 de gráficos: Evolução 6 meses + Radar de Prontidão */}
      {canSeeFleetCharts && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <section className="xl:col-span-8 hud-panel p-5">
            <div className="mb-4">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                {canSeeFinance
                  ? 'Evolução financeira e custos operacionais (6 meses)'
                  : 'Evolução de custos e quilometragem (6 meses)'}
              </h2>
              <p className="text-xs text-slate-400">
                {canSeeFinance
                  ? 'Comparativo mensal de combustível, manutenção e receitas acumuladas (R$)'
                  : 'Combustível, manutenção (R$) e quilometragem registrada por mês'}
              </p>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={sixMonthSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashFuelGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6B9BD1" stopOpacity={0.9} />
                      <stop offset="100%" stopColor="#6B9BD1" stopOpacity={0.25} />
                    </linearGradient>
                    <linearGradient id="dashMaintGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#D9A45E" stopOpacity={0.9} />
                      <stop offset="100%" stopColor="#D9A45E" stopOpacity={0.25} />
                    </linearGradient>
                    <linearGradient id="dashRevArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#52B788" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#52B788" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                  <XAxis
                    dataKey="mes"
                    tick={{ fontSize: 11, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                  />
                  {!canSeeFinance && (
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 11, fill: '#8B92D6', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                  )}
                  <Tooltip
                    formatter={(value: unknown, name: unknown) =>
                      name === 'KM rodado' ? formatKm(Number(value || 0)) : formatCurrency(Number(value || 0))
                    }
                    contentStyle={TOOLTIP_STYLE}
                    cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                  <Bar yAxisId="left" dataKey="Combustível" fill="url(#dashFuelGrad)" radius={[2, 2, 0, 0]} maxBarSize={32} />
                  <Bar yAxisId="left" dataKey="Manutenção" fill="url(#dashMaintGrad)" radius={[2, 2, 0, 0]} maxBarSize={32} />
                  {canSeeFinance ? (
                    <>
                      <Area yAxisId="left" type="monotone" dataKey="Receitas" fill="url(#dashRevArea)" stroke="none" />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="Receitas"
                        stroke="#52B788"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: '#0D1117', stroke: '#52B788', strokeWidth: 2 }}
                        activeDot={{ r: 5, fill: '#52B788' }}
                      />
                    </>
                  ) : (
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="KmRodado"
                      name="KM rodado"
                      stroke="#8B92D6"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#0D1117', stroke: '#8B92D6', strokeWidth: 2 }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="xl:col-span-4 hud-panel p-5 flex flex-col">
            <div className="mb-3">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                Radar de prontidão da frota
              </h2>
              <p className="text-xs text-slate-400">Índices operacionais percentuais (%)</p>
            </div>

            <div className="h-60 w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="50%" outerRadius="72%" data={radarData}>
                  <PolarGrid stroke="rgba(148, 163, 184, 0.22)" />
                  <PolarAngleAxis
                    dataKey="metric"
                    tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar
                    name="Prontidão"
                    dataKey="value"
                    stroke="#89B4E3"
                    strokeWidth={2}
                    fill="#6B9BD1"
                    fillOpacity={0.25}
                  />
                  <Tooltip formatter={(value: unknown) => `${value}%`} contentStyle={TOOLTIP_STYLE} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Linha 2 de gráficos: Comparativo por Linha e por Veículo */}
      {canSeeFleetCharts && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <section className="hud-panel p-5">
            <div className="mb-4">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                {canSeeFinance ? 'Receitas vs. custos por linha' : 'Combustível vs. manutenção por linha'}
              </h2>
              <p className="text-xs text-slate-400">
                {hasCurrentMonthActivity ? `Competência atual (${monthLabel})` : 'Acumulado histórico das linhas'}
              </p>
            </div>
            {lineComparisonChart.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <Route className="w-7 h-7 text-cyan-500/40 mb-2" />
                <p className="text-xs text-slate-400">Sem movimentações por linha no período.</p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={lineComparisonChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={54}
                    />
                    <Tooltip
                      formatter={(value: unknown) => formatCurrency(Number(value || 0))}
                      contentStyle={TOOLTIP_STYLE}
                      cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                    {canSeeFinance ? (
                      <>
                        <Bar dataKey="Receitas" fill="#52B788" radius={[2, 2, 0, 0]} maxBarSize={28} />
                        <Bar dataKey="Custos" fill="#D1727E" radius={[2, 2, 0, 0]} maxBarSize={28} />
                      </>
                    ) : (
                      <>
                        <Bar dataKey="Combustível" fill="#6B9BD1" radius={[2, 2, 0, 0]} maxBarSize={28} />
                        <Bar dataKey="Manutenção" fill="#D9A45E" radius={[2, 2, 0, 0]} maxBarSize={28} />
                      </>
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="hud-panel p-5">
            <div className="mb-4">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                {canSeeFinance ? 'Receitas vs. custos por veículo (Top 8)' : 'Combustível vs. manutenção por veículo (Top 8)'}
              </h2>
              <p className="text-xs text-slate-400">
                {hasCurrentMonthActivity ? `Competência atual (${monthLabel})` : 'Acumulado histórico por prefixo'}
              </p>
            </div>
            {busComparisonChart.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <Bus className="w-7 h-7 text-cyan-500/40 mb-2" />
                <p className="text-xs text-slate-400">Sem veículos com movimentação no período.</p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={busComparisonChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={54}
                    />
                    <Tooltip
                      formatter={(value: unknown) => formatCurrency(Number(value || 0))}
                      contentStyle={TOOLTIP_STYLE}
                      cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                    {canSeeFinance ? (
                      <>
                        <Bar dataKey="Receitas" fill="#52B788" radius={[2, 2, 0, 0]} maxBarSize={28} />
                        <Bar dataKey="Custos" fill="#D1727E" radius={[2, 2, 0, 0]} maxBarSize={28} />
                      </>
                    ) : (
                      <>
                        <Bar dataKey="Combustível" fill="#6B9BD1" radius={[2, 2, 0, 0]} maxBarSize={28} />
                        <Bar dataKey="Manutenção" fill="#D9A45E" radius={[2, 2, 0, 0]} maxBarSize={28} />
                      </>
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Linha 3 de gráficos: Consumo km/L + Manutenção por Tipo + Estado da Frota */}
      {canSeeFleetCharts && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <section className="xl:col-span-5 hud-panel p-5">
            <div className="mb-4">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                Litros e eficiência (km/L) por veículo
              </h2>
              <p className="text-xs text-slate-400">Volume abastecido comparado ao rendimento médio</p>
            </div>
            {busFuelEfficiencyChart.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <Fuel className="w-7 h-7 text-cyan-500/40 mb-2" />
                <p className="text-xs text-slate-400">Sem registros de abastecimento.</p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={busFuelEfficiencyChart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={44}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 10, fill: '#D9A45E', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={36}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }} />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                    <Bar yAxisId="left" dataKey="Litros" fill="#6B9BD1" radius={[2, 2, 0, 0]} maxBarSize={26} />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="MediaKmL"
                      name="Média km/L"
                      stroke="#D9A45E"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#0D1117', stroke: '#D9A45E', strokeWidth: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="xl:col-span-4 hud-panel p-5">
            <div className="mb-4">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                Custo por tipo de manutenção
              </h2>
              <p className="text-xs text-slate-400">Investimento acumulado na oficina (R$)</p>
            </div>
            {maintenances.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <Wrench className="w-7 h-7 text-cyan-500/40 mb-2" />
                <p className="text-xs text-slate-400">Sem ordens de manutenção registradas.</p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={maintChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="tipo"
                      width={86}
                      tick={{ fontSize: 11, fill: '#CBD5E1' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(value: unknown) => formatCurrency(Number(value || 0))}
                      contentStyle={TOOLTIP_STYLE}
                      cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }}
                    />
                    <Bar dataKey="Valor" radius={[0, 2, 2, 0]} maxBarSize={20}>
                      {maintChartData.map((entry) => (
                        <Cell key={entry.tipo} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="xl:col-span-3 hud-panel p-5 flex flex-col">
            <div className="mb-3">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                Estado da frota
              </h2>
              <p className="text-xs text-slate-400">Distribuição operacional</p>
            </div>
            <div className="h-44 w-full flex items-center justify-center flex-1">
              {stats.totalBuses === 0 ? (
                <div className="text-center">
                  <Bus className="w-8 h-8 text-cyan-500/35 mx-auto mb-2" />
                  <p className="text-xs text-slate-400">Nenhum ônibus cadastrado.</p>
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
                      innerRadius={42}
                      outerRadius={66}
                      paddingAngle={3}
                      stroke="#0D1117"
                      strokeWidth={2}
                    >
                      {statusBreakdown
                        .filter((s) => s.value > 0)
                        .map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                    </Pie>
                    <Tooltip formatter={(value: unknown) => `${value} ônibus`} contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="mt-2 divide-y divide-slate-800/80 text-xs font-mono tabular-nums">
              {statusBreakdown.map((item) => {
                const pct = stats.totalBuses > 0 ? (item.value / stats.totalBuses) * 100 : 0;
                return (
                  <div key={item.name} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-300 font-sans">{item.name}</span>
                    <span style={{ color: item.color }}>
                      {item.value} ({formatNumber(pct, 0)}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Linha 4 de gráficos: Financeiro por Categoria, RH & Saúde e Melhorias/Bugs */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {canSeeFinance && (
          <section className={`${canSeeHr ? 'xl:col-span-4' : 'xl:col-span-6'} hud-panel p-5`}>
            <div className="mb-4">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                Composição financeira
              </h2>
              <p className="text-xs text-slate-400">
                {hasCurrentMonthActivity ? 'Receitas, despesas e pendências do mês' : 'Resumo financeiro acumulado'}
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financeCategoryChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                  <XAxis
                    dataKey="categoria"
                    tick={{ fontSize: 10, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    formatter={(value: unknown) => formatCurrency(Number(value || 0))}
                    contentStyle={TOOLTIP_STYLE}
                    cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }}
                  />
                  <Bar dataKey="Valor" radius={[2, 2, 0, 0]} maxBarSize={30}>
                    {financeCategoryChart.map((entry) => (
                      <Cell key={entry.categoria} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        {canSeeHr && (
          <section className={`${canSeeFinance ? 'xl:col-span-5' : canSeeFleetCharts ? 'xl:col-span-6' : 'xl:col-span-6'} hud-panel p-5`}>
            <div className="mb-4">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                RH & Saúde: conformidade PCMSO e CNH
              </h2>
              <p className="text-xs text-slate-400">
                Situação de ASO, toxicológico e habilitação dos colaboradores ativos
              </p>
            </div>
            {hrCharts.totalActive === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <HeartPulse className="w-7 h-7 text-cyan-500/40 mb-2" />
                <p className="text-xs text-slate-400">Nenhum colaborador cadastrado no módulo de RH.</p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hrCharts.complianceBars} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                    <XAxis
                      dataKey="grupo"
                      tick={{ fontSize: 11, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={34}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }} />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                    <Bar dataKey="EmDia" name="Em dia" stackId="a" fill="#52B788" maxBarSize={36} />
                    <Bar dataKey="Vence30d" name="Vence 30d" stackId="a" fill="#D9A45E" maxBarSize={36} />
                    <Bar dataKey="Vencido" name="Vencido" stackId="a" fill="#D1727E" radius={[2, 2, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        )}

        {canSeeHr && !canSeeFleetCharts && (
          <section className="xl:col-span-6 hud-panel p-5">
            <div className="mb-4">
              <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
                Volume de exames por modalidade
              </h2>
              <p className="text-xs text-slate-400">Exames ocupacionais e periódicos registrados</p>
            </div>
            {hrCharts.examTypeBars.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <HeartPulse className="w-7 h-7 text-cyan-500/40 mb-2" />
                <p className="text-xs text-slate-400">Nenhum exame registrado ainda.</p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hrCharts.examTypeBars} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                    <XAxis
                      dataKey="tipo"
                      tick={{ fontSize: 10, fill: '#94A3B8' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={34}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }} />
                    <Bar dataKey="Quantidade" fill="#6B9BD1" radius={[2, 2, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        )}

        <section
          className={`${
            canSeeFinance && canSeeHr
              ? 'xl:col-span-3'
              : canSeeFinance || canSeeHr
                ? 'xl:col-span-6'
                : 'xl:col-span-12'
          } hud-panel p-5`}
        >
          <div className="mb-4">
            <h2 className="font-scifi text-base font-semibold tracking-wide text-white">
              Melhorias & bugs
            </h2>
            <p className="text-xs text-slate-400">Chamados por situação atual</p>
          </div>
          {improvementTickets.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center">
              <Lightbulb className="w-7 h-7 text-cyan-500/40 mb-2" />
              <p className="text-xs text-slate-400">Nenhum chamado registrado.</p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ticketChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                  <XAxis
                    dataKey="status"
                    tick={{ fontSize: 10, fill: '#94A3B8' }}
                    axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                    width={30}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(137, 180, 227, 0.06)' }} />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                  <Bar dataKey="Melhorias" stackId="t" fill="#6B9BD1" maxBarSize={30} />
                  <Bar dataKey="Bugs" stackId="t" fill="#D1727E" radius={[2, 2, 0, 0]} maxBarSize={30} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
