import React, { useMemo, useState } from 'react';
import {
  FileBarChart2,
  Bus,
  Fuel,
  Wrench,
  Wallet,
  HeartPulse,
  Lightbulb,
  Download,
  Printer,
  FileJson,
  Search,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  BUS_STATUS_LABELS,
  FINANCIAL_TYPE_LABELS,
  HR_EMPLOYEE_STATUS_LABELS,
  HR_EXAM_RESULT_LABELS,
  HR_EXAM_STATUS_LABELS,
  HR_EXAM_TYPE_LABELS,
  HR_LEAVE_TYPE_LABELS,
  HR_SECTOR_LABELS,
  MAINTENANCE_STATUS_LABELS,
  MAINTENANCE_TYPE_LABELS,
  TICKET_MODULE_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_TYPE_LABELS,
  type BusStatus,
  type FinancialStatus,
  type FinancialType,
  type HrEmployeeStatus,
  type HrSector,
  type MaintenanceStatus,
  type MaintenanceType,
  type TicketStatus,
  type TicketType,
} from '../types';
import {
  currentMonthPrefix,
  exportToCsv,
  exportToJson,
  formatCurrency,
  formatDateBR,
  formatKm,
  formatNumber,
  todayISO,
} from '../utils/format';
import { computeFleetFinanceBreakdown } from '../utils/fleetAnalytics';
import { useToast } from '../components/Toast';

export type ReportAreaId =
  | 'geral'
  | 'frota'
  | 'abastecimento'
  | 'manutencao'
  | 'financeiro'
  | 'rh'
  | 'melhorias';

type PeriodPreset = 'mes_atual' | 'mes_anterior' | '30_dias' | '90_dias' | 'ano_atual' | 'todo' | 'custom';

function getPreviousMonthRange(): { from: string; to: string; label: string } {
  const now = new Date();
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return {
    from: fmt(prevStart),
    to: fmt(prevEnd),
    label: `${String(prevStart.getMonth() + 1).padStart(2, '0')}/${prevStart.getFullYear()}`,
  };
}

function addDaysToTodayISO(delta: number): string {
  const d = new Date(`${todayISO()}T00:00:00`);
  d.setDate(d.getDate() + delta);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function diffDaysFromToday(dateStr?: string): number | null {
  if (!dateStr || dateStr.length < 10) return null;
  const today = new Date(`${todayISO()}T00:00:00`);
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export const ReportsView: React.FC = () => {
  const { role, profile } = useAuth();
  const {
    buses,
    lines,
    fuelLogs,
    mileageLogs,
    maintenances,
    financialEntries,
    hrEmployees,
    hrExams,
    hrMedicalLeaves,
    improvementTickets,
  } = useData();
  const { showToast } = useToast();

  const canSeeFinance = role === 'admin_ti' || role === 'gestor';
  const canSeeHr = role === 'admin_ti' || role === 'gestor' || role === 'rh';
  const canSeeFleet = role !== 'rh';

  const availableTabs = useMemo(() => {
    const list: { id: ReportAreaId; label: string; icon: React.FC<{ className?: string }> }[] = [
      { id: 'geral', label: 'Relatório Geral', icon: FileBarChart2 },
    ];
    if (canSeeFleet) {
      list.push({ id: 'frota', label: 'Frota & Linhas', icon: Bus });
      list.push({ id: 'abastecimento', label: 'Abastecimentos & KM', icon: Fuel });
      list.push({ id: 'manutencao', label: 'Manutenções', icon: Wrench });
    }
    if (canSeeFinance) {
      list.push({ id: 'financeiro', label: 'Financeiro', icon: Wallet });
    }
    if (canSeeHr) {
      list.push({ id: 'rh', label: 'RH & Saúde', icon: HeartPulse });
    }
    list.push({ id: 'melhorias', label: 'Melhorias & Bugs', icon: Lightbulb });
    return list;
  }, [canSeeFleet, canSeeFinance, canSeeHr]);

  const [area, setArea] = useState<ReportAreaId>('geral');
  const [preset, setPreset] = useState<PeriodPreset>('todo');
  const [customFrom, setCustomFrom] = useState(() => `${currentMonthPrefix()}-01`);
  const [customTo, setCustomTo] = useState(() => todayISO());
  const [search, setSearch] = useState('');

  // Filtros específicos por área
  const [busStatusFilter, setBusStatusFilter] = useState<'todos' | BusStatus>('todos');
  const [selectedBusFilter, setSelectedBusFilter] = useState<string>('todos');
  const [maintTypeFilter, setMaintTypeFilter] = useState<'todos' | MaintenanceType>('todos');
  const [maintStatusFilter, setMaintStatusFilter] = useState<'todos' | MaintenanceStatus>('todos');
  const [finTypeFilter, setFinTypeFilter] = useState<'todos' | FinancialType>('todos');
  const [finStatusFilter, setFinStatusFilter] = useState<'todos' | FinancialStatus>('todos');
  const [hrSectorFilter, setHrSectorFilter] = useState<'todos' | HrSector>('todos');
  const [hrStatusFilter, setHrStatusFilter] = useState<'todos' | HrEmployeeStatus>('todos');
  const [ticketTypeFilter, setTicketTypeFilter] = useState<'todos' | TicketType>('todos');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<'todos' | TicketStatus>('todos');

  const activeArea = availableTabs.some((t) => t.id === area) ? area : 'geral';

  const dateRange = useMemo(() => {
    const today = todayISO();
    const curMonth = currentMonthPrefix();
    if (preset === 'mes_atual') {
      return { from: `${curMonth}-01`, to: today, label: `Mês atual (${curMonth})` };
    }
    if (preset === 'mes_anterior') {
      const prev = getPreviousMonthRange();
      return { from: prev.from, to: prev.to, label: `Mês anterior (${prev.label})` };
    }
    if (preset === '30_dias') {
      return { from: addDaysToTodayISO(-30), to: today, label: 'Últimos 30 dias' };
    }
    if (preset === '90_dias') {
      return { from: addDaysToTodayISO(-90), to: today, label: 'Últimos 90 dias' };
    }
    if (preset === 'ano_atual') {
      const year = today.slice(0, 4);
      return { from: `${year}-01-01`, to: today, label: `Ano atual (${year})` };
    }
    if (preset === 'custom') {
      return {
        from: customFrom || undefined,
        to: customTo || undefined,
        label: `${customFrom ? formatDateBR(customFrom) : 'Início'} até ${customTo ? formatDateBR(customTo) : 'Hoje'}`,
      };
    }
    return { from: undefined, to: undefined, label: 'Todo o período registrado' };
  }, [preset, customFrom, customTo]);

  const inRange = React.useCallback(
    (dateStr?: string) => {
      if (!dateStr) return !dateRange.from && !dateRange.to;
      const d = dateStr.slice(0, 10);
      if (dateRange.from && d < dateRange.from) return false;
      if (dateRange.to && d > dateRange.to) return false;
      return true;
    },
    [dateRange]
  );

  // Consolidação Frota & Financeiro respeitando o período
  const analytics = useMemo(
    () =>
      computeFleetFinanceBreakdown({
        buses,
        lines,
        fuelLogs,
        mileageLogs,
        maintenances,
        financialEntries: canSeeFinance ? financialEntries : [],
        dateFrom: dateRange.from,
        dateTo: dateRange.to,
      }),
    [buses, lines, fuelLogs, mileageLogs, maintenances, financialEntries, canSeeFinance, dateRange]
  );

  const lineRowsAll = useMemo(() => {
    const rows = [...analytics.byLine];
    if (
      analytics.unallocatedLine.veiculosCount > 0 ||
      analytics.unallocatedLine.custosTotais > 0 ||
      analytics.unallocatedLine.receitas > 0
    ) {
      rows.push(analytics.unallocatedLine);
    }
    return rows.sort((a, b) => b.custosTotais + b.receitas - (a.custosTotais + a.receitas));
  }, [analytics]);

  const busRowsFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analytics.byBus
      .filter((r) => {
        if (busStatusFilter !== 'todos' && r.status !== busStatusFilter) return false;
        if (!q) return true;
        return `${r.prefixo} ${r.placa} ${r.modelo} ${r.linhaLabel}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.custosTotais + b.receitas - (a.custosTotais + a.receitas));
  }, [analytics.byBus, busStatusFilter, search]);

  const fuelRowsFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analytics.filteredFuel
      .filter((f) => {
        if (selectedBusFilter !== 'todos' && f.busId !== selectedBusFilter) return false;
        if (!q) return true;
        return `${f.busPrefixo || ''} ${f.posto || ''} ${f.motorista || ''}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [analytics.filteredFuel, selectedBusFilter, search]);

  const maintRowsFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analytics.filteredMaint
      .filter((m) => {
        if (selectedBusFilter !== 'todos' && m.busId !== selectedBusFilter) return false;
        if (maintTypeFilter !== 'todos' && m.tipo !== maintTypeFilter) return false;
        if (maintStatusFilter !== 'todos' && m.status !== maintStatusFilter) return false;
        if (!q) return true;
        return `${m.busPrefixo || ''} ${m.descricao} ${m.fornecedorOficina || ''} ${m.pecas || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [analytics.filteredMaint, selectedBusFilter, maintTypeFilter, maintStatusFilter, search]);

  const busPrefixMap = useMemo(() => new Map(buses.map((b) => [b.id, b.prefixo])), [buses]);
  const lineLabelMap = useMemo(
    () => new Map(lines.map((l) => [l.id, `${l.codigo} · ${l.nome}`])),
    [lines]
  );

  const financeRowsFiltered = useMemo(() => {
    if (!canSeeFinance) return [];
    const q = search.trim().toLowerCase();
    return analytics.filteredFinance
      .filter((e) => {
        if (finTypeFilter !== 'todos' && e.tipo !== finTypeFilter) return false;
        if (finStatusFilter !== 'todos' && e.status !== finStatusFilter) return false;
        if (!q) return true;
        const busName = e.busId ? busPrefixMap.get(e.busId) || '' : '';
        const lineName = e.linhaId ? lineLabelMap.get(e.linhaId) || '' : '';
        return `${e.descricao} ${e.categoria} ${busName} ${lineName}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [canSeeFinance, analytics.filteredFinance, finTypeFilter, finStatusFilter, search, busPrefixMap, lineLabelMap]);

  const hrReport = useMemo(() => {
    if (!canSeeHr) {
      return {
        employees: [],
        examsInPeriod: [],
        leavesInPeriod: [],
        activeCount: 0,
        compliancePct: 100,
        criticalCount: 0,
        examCostTotal: 0,
        leaveDaysTotal: 0,
      };
    }

    const q = search.trim().toLowerCase();
    const examsInPeriod = hrExams
      .filter((ex) => inRange(ex.dataRealizacao))
      .sort((a, b) => b.dataRealizacao.localeCompare(a.dataRealizacao));
    const leavesInPeriod = hrMedicalLeaves
      .filter((lv) => inRange(lv.dataInicio))
      .sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));

    const activeEmployees = hrEmployees.filter((e) => e.status !== 'desligado');
    let criticalCount = 0;

    const employeeRows = hrEmployees
      .filter((emp) => {
        if (hrSectorFilter !== 'todos' && emp.setor !== hrSectorFilter) return false;
        if (hrStatusFilter !== 'todos' && emp.status !== hrStatusFilter) return false;
        if (!q) return true;
        return `${emp.nome} ${emp.matricula || ''} ${emp.cargo} ${emp.cpf || ''}`.toLowerCase().includes(q);
      })
      .map((emp) => {
        const empExams = hrExams.filter((x) => x.employeeId === emp.id && x.status !== 'cancelado');
        const periodExams = examsInPeriod.filter((x) => x.employeeId === emp.id);
        const periodLeaves = leavesInPeriod.filter((x) => x.employeeId === emp.id);
        const latestAso = empExams
          .filter((x) => x.status === 'realizado')
          .sort((a, b) => b.dataRealizacao.localeCompare(a.dataRealizacao))[0];

        const dTox = diffDaysFromToday(emp.toxicologicoValidade);
        const dCnh = diffDaysFromToday(emp.cnhValidade);
        const hasExpiredExam = empExams.some(
          (x) =>
            x.status === 'vencido' ||
            (x.status === 'realizado' && x.dataVencimento && (diffDaysFromToday(x.dataVencimento) ?? 999) < 0)
        );
        const hasWarnExam = empExams.some(
          (x) =>
            x.status === 'realizado' &&
            x.dataVencimento &&
            (() => {
              const d = diffDaysFromToday(x.dataVencimento);
              return d !== null && d >= 0 && d <= 30;
            })()
        );

        const isCritical =
          emp.status !== 'desligado' &&
          (hasExpiredExam ||
            (dTox !== null && dTox <= 30) ||
            (dCnh !== null && dCnh <= 30) ||
            hasWarnExam);
        if (isCritical) criticalCount++;

        return {
          emp,
          latestAso,
          periodExamsCount: periodExams.length,
          periodLeaveDays: periodLeaves.reduce((a, l) => a + (l.diasAfastamento || 0), 0),
          dTox,
          dCnh,
          situationLabel: hasExpiredExam || (dTox !== null && dTox < 0) || (dCnh !== null && dCnh < 0)
            ? 'Vencido / Crítico'
            : hasWarnExam || (dTox !== null && dTox <= 30) || (dCnh !== null && dCnh <= 30)
              ? 'Vence em 30d'
              : 'Regular',
        };
      })
      .sort((a, b) => a.emp.nome.localeCompare(b.emp.nome));

    const compliancePct =
      activeEmployees.length > 0
        ? Math.max(
            0,
            Math.round(
              ((activeEmployees.length - Math.min(activeEmployees.length, criticalCount)) / activeEmployees.length) *
                100
            )
          )
        : 100;

    return {
      employees: employeeRows,
      examsInPeriod,
      leavesInPeriod,
      activeCount: activeEmployees.length,
      compliancePct,
      criticalCount,
      examCostTotal: examsInPeriod.reduce((a, x) => a + (x.custo || 0), 0),
      leaveDaysTotal: leavesInPeriod.reduce((a, l) => a + (l.diasAfastamento || 0), 0),
    };
  }, [canSeeHr, hrEmployees, hrExams, hrMedicalLeaves, hrSectorFilter, hrStatusFilter, inRange, search]);

  const ticketsReport = useMemo(() => {
    const q = search.trim().toLowerCase();
    const scoped = improvementTickets
      .filter((t) => inRange(t.createdAtIso))
      .filter((t) => {
        if (ticketTypeFilter !== 'todos' && t.tipo !== ticketTypeFilter) return false;
        if (ticketStatusFilter !== 'todos' && t.status !== ticketStatusFilter) return false;
        if (!q) return true;
        return `${t.titulo} ${t.descricao} ${t.autorNome}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

    const abertos = scoped.filter((t) => t.status === 'aberto').length;
    const andamento = scoped.filter((t) => t.status === 'em_analise' || t.status === 'em_desenvolvimento').length;
    const resolvidos = scoped.filter((t) => t.status === 'resolvido').length;
    const bugs = scoped.filter((t) => t.tipo === 'bug').length;

    return { items: scoped, abertos, andamento, resolvidos, bugs };
  }, [improvementTickets, inRange, ticketTypeFilter, ticketStatusFilter, search]);

  // Exportação CSV específica da aba atual
  const handleExportCsv = () => {
    const suffix = todayISO();
    if (activeArea === 'geral') {
      const rows: (string | number)[][] = [];
      if (canSeeFleet) {
        rows.push([
          'Frota & Linhas',
          `${buses.length} ônibus (${buses.filter((b) => b.status === 'ativo').length} ativos) · ${lines.filter((l) => l.ativa).length} linhas ativas`,
          `${formatKm(analytics.totals.kmRodado)} rodados`,
          '-',
        ]);
        rows.push([
          'Abastecimentos',
          `${analytics.filteredFuel.length} abastecimentos · ${formatNumber(analytics.totals.litros, 1)} L · Média ${formatNumber(analytics.totals.mediaGeralKmL, 2)} km/L`,
          formatCurrency(analytics.totals.combustivel),
          'Custo',
        ]);
        rows.push([
          'Manutenções',
          `${analytics.filteredMaint.length} ordens · ${maintenances.filter((m) => m.status !== 'concluida').length} em aberto`,
          formatCurrency(analytics.totals.manutencao),
          'Custo',
        ]);
      }
      if (canSeeFinance) {
        rows.push([
          'Financeiro (Receitas)',
          `Passagens ${formatCurrency(analytics.totals.passagens)} + Contratos ${formatCurrency(analytics.totals.contratos)}`,
          formatCurrency(analytics.totals.entradas),
          'Receita',
        ]);
        rows.push([
          'Financeiro (Saldo Líquido)',
          `Custos totais ${formatCurrency(analytics.totals.custosTotais)} · A receber ${formatCurrency(analytics.totals.receitasPendentes)}`,
          formatCurrency(analytics.totals.saldo),
          analytics.totals.saldo >= 0 ? 'Superávit' : 'Déficit',
        ]);
      }
      if (canSeeHr) {
        rows.push([
          'RH & Saúde Ocupacional',
          `${hrReport.activeCount} colaboradores ativos · ${hrReport.examsInPeriod.length} exames · ${hrReport.leavesInPeriod.length} afastamentos (${hrReport.leaveDaysTotal}d)`,
          formatCurrency(hrReport.examCostTotal),
          `Conformidade ${hrReport.compliancePct}%`,
        ]);
      }
      rows.push([
        'Melhorias & Bugs',
        `${ticketsReport.items.length} chamados no período (${ticketsReport.resolvidos} resolvidos, ${ticketsReport.bugs} bugs)`,
        String(ticketsReport.items.length),
        `${ticketsReport.abertos} abertos`,
      ]);
      exportToCsv(`relatorio-geral-${suffix}.csv`, ['Área', 'Resumo Operacional', 'Valor / Volume', 'Indicador'], rows);
      showToast('Relatório Geral exportado em CSV.', 'success');
      return;
    }

    if (activeArea === 'frota') {
      exportToCsv(
        `relatorio-frota-${suffix}.csv`,
        ['Prefixo', 'Placa', 'Modelo', 'Linha', 'Status', 'KM Atual', 'KM Período', 'Média km/L', 'Custos Operacionais'],
        busRowsFiltered.map((r) => [
          r.prefixo,
          r.placa,
          r.modelo,
          r.linhaLabel,
          BUS_STATUS_LABELS[r.status],
          r.kmAtual,
          r.kmRodado,
          r.mediaKmL > 0 ? r.mediaKmL.toFixed(2) : '',
          r.custosTotais.toFixed(2),
        ])
      );
      showToast('Relatório da Frota exportado em CSV.', 'success');
      return;
    }

    if (activeArea === 'abastecimento') {
      exportToCsv(
        `relatorio-abastecimento-${suffix}.csv`,
        ['Data', 'Veículo', 'Posto', 'Motorista', 'Litros', 'R$/L', 'Valor Total', 'KM Anterior', 'KM Atual', 'km/L'],
        fuelRowsFiltered.map((f) => [
          formatDateBR(f.data),
          f.busPrefixo || f.busId,
          f.posto || '',
          f.motorista || '',
          f.litros.toFixed(2),
          f.valorLitro.toFixed(2),
          f.valorTotal.toFixed(2),
          f.kmAnterior,
          f.kmAtual,
          f.consumoKmL ? f.consumoKmL.toFixed(2) : '',
        ])
      );
      showToast('Relatório de Abastecimentos exportado em CSV.', 'success');
      return;
    }

    if (activeArea === 'manutencao') {
      exportToCsv(
        `relatorio-manutencao-${suffix}.csv`,
        ['Data', 'Veículo', 'Tipo', 'Descrição', 'Oficina', 'KM', 'Status', 'Próx. Revisão', 'Valor'],
        maintRowsFiltered.map((m) => [
          formatDateBR(m.data),
          m.busPrefixo || m.busId,
          MAINTENANCE_TYPE_LABELS[m.tipo],
          m.descricao,
          m.fornecedorOficina || '',
          m.kmNoServico,
          MAINTENANCE_STATUS_LABELS[m.status],
          m.proximaRevisaoData ? formatDateBR(m.proximaRevisaoData) : '',
          m.valor.toFixed(2),
        ])
      );
      showToast('Relatório de Manutenções exportado em CSV.', 'success');
      return;
    }

    if (activeArea === 'financeiro') {
      exportToCsv(
        `relatorio-financeiro-${suffix}.csv`,
        ['Data', 'Tipo', 'Categoria', 'Descrição', 'Veículo', 'Linha', 'Status', 'Valor'],
        financeRowsFiltered.map((e) => [
          formatDateBR(e.data),
          FINANCIAL_TYPE_LABELS[e.tipo],
          e.categoria,
          e.descricao,
          e.busId ? busPrefixMap.get(e.busId) || e.busId : 'Geral',
          e.linhaId ? lineLabelMap.get(e.linhaId) || e.linhaId : 'Geral',
          e.status === 'confirmado' ? 'Confirmado' : 'Pendente',
          e.valor.toFixed(2),
        ])
      );
      showToast('Relatório Financeiro exportado em CSV.', 'success');
      return;
    }

    if (activeArea === 'rh') {
      exportToCsv(
        `relatorio-rh-saude-${suffix}.csv`,
        [
          'Colaborador',
          'Matrícula',
          'Cargo',
          'Setor',
          'Status',
          'CNH Validade',
          'Toxicológico Validade',
          'Último ASO',
          'Exames Período',
          'Dias Afastamento',
          'Situação',
        ],
        hrReport.employees.map((row) => [
          row.emp.nome,
          row.emp.matricula || '',
          row.emp.cargo,
          HR_SECTOR_LABELS[row.emp.setor],
          HR_EMPLOYEE_STATUS_LABELS[row.emp.status],
          row.emp.cnhValidade ? formatDateBR(row.emp.cnhValidade) : '',
          row.emp.toxicologicoValidade ? formatDateBR(row.emp.toxicologicoValidade) : '',
          row.latestAso ? `${formatDateBR(row.latestAso.dataRealizacao)} (${HR_EXAM_RESULT_LABELS[row.latestAso.resultado]})` : '',
          row.periodExamsCount,
          row.periodLeaveDays,
          row.situationLabel,
        ])
      );
      showToast('Relatório de RH & Saúde exportado em CSV.', 'success');
      return;
    }

    exportToCsv(
      `relatorio-melhorias-bugs-${suffix}.csv`,
      ['Data', 'Tipo', 'Módulo', 'Prioridade', 'Título', 'Autor', 'Status', 'Resposta T.I'],
      ticketsReport.items.map((t) => [
        formatDateBR(t.createdAtIso),
        TICKET_TYPE_LABELS[t.tipo],
        TICKET_MODULE_LABELS[t.modulo],
        TICKET_PRIORITY_LABELS[t.prioridade],
        t.titulo,
        t.autorNome,
        TICKET_STATUS_LABELS[t.status],
        t.respostaAdmin || '',
      ])
    );
    showToast('Relatório de Melhorias & Bugs exportado em CSV.', 'success');
  };

  const handleExportGeneralJson = () => {
    exportToJson(`relatorio-geral-amambai-${todayISO()}.json`, {
      generatedAt: new Date().toISOString(),
      generatedBy: profile?.nome || 'Gestão',
      period: dateRange,
      ...(canSeeFleet
        ? {
            frota: {
              totalBuses: buses.length,
              activeLines: lines.filter((l) => l.ativa).length,
              totals: analytics.totals,
              byLine: lineRowsAll,
              byBus: analytics.byBus,
            },
          }
        : {}),
      ...(canSeeHr
        ? {
            rhSaude: {
              activeEmployees: hrReport.activeCount,
              compliancePct: hrReport.compliancePct,
              criticalCount: hrReport.criticalCount,
              examsInPeriod: hrReport.examsInPeriod.length,
              examCostTotal: hrReport.examCostTotal,
              leavesInPeriod: hrReport.leavesInPeriod.length,
              leaveDaysTotal: hrReport.leaveDaysTotal,
            },
          }
        : {}),
      melhorias: {
        total: ticketsReport.items.length,
        abertos: ticketsReport.abertos,
        andamento: ticketsReport.andamento,
        resolvidos: ticketsReport.resolvidos,
        bugs: ticketsReport.bugs,
      },
    });
    showToast('Pacote JSON do Relatório Geral exportado.', 'success');
  };

  return (
    <div className="space-y-5 text-slate-100 print-dark-text">
      {/* Cabeçalho exclusivo para impressão/PDF */}
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <h1 className="text-xl font-bold text-slate-900">
          Garagem Amambai · {availableTabs.find((t) => t.id === activeArea)?.label}
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Período: {dateRange.label} · Emitido em {formatDateBR(todayISO())} por {profile?.nome || 'Gestão'}
        </p>
      </div>

      {/* Barra de seleção de Área + Filtro de Período + Exportação (oculta na impressão) */}
      <section className="hud-panel p-4 space-y-4 no-print">
        <div className="flex flex-wrap gap-1.5 border-b border-slate-700/45 pb-3">
          {availableTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeArea === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setArea(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-cyan-500 text-[#0B1017] font-semibold border border-cyan-400/45'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-400 mr-1">
              <Calendar className="w-3.5 h-3.5 text-cyan-400" />
              <span>Período:</span>
            </div>
            {(
              [
                { id: 'todo', label: 'Todo período' },
                { id: 'mes_atual', label: 'Mês atual' },
                { id: 'mes_anterior', label: 'Mês anterior' },
                { id: '30_dias', label: '30 dias' },
                { id: '90_dias', label: '90 dias' },
                { id: 'ano_atual', label: 'Ano atual' },
                { id: 'custom', label: 'Personalizado' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  preset === opt.id
                    ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-400/35'
                    : 'bg-[#10151D] text-slate-400 border border-slate-700/45 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {preset === 'custom' && (
              <div className="flex items-center gap-2 ml-1">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-700/60 text-xs font-mono"
                  aria-label="Data inicial"
                />
                <span className="text-xs text-slate-500">até</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-700/60 text-xs font-mono"
                  aria-label="Data final"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeArea !== 'geral' && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar relatório..."
                  className="pl-8 pr-3 py-2 min-h-[38px] w-48 rounded-lg border border-slate-700/60 text-xs"
                />
              </div>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-cyan-400/35 bg-cyan-500/12 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
            {activeArea === 'geral' && (
              <button
                type="button"
                onClick={handleExportGeneralJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-700/60 bg-[#10151D] text-xs font-medium text-slate-200 hover:bg-slate-800/70 whitespace-nowrap cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5 text-cyan-400" />
                JSON Geral
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-cyan-400/40 bg-cyan-500 text-[#0B1017] text-xs font-semibold hover:bg-cyan-400 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / PDF
            </button>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 1. RELATÓRIO GERAL CONSOLIDADO                                        */}
      {/* ===================================================================== */}
      {activeArea === 'geral' && (
        <div className="space-y-5">
          <section className="hud-panel p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-cyan-500/20">
              <div>
                <h2 className="font-scifi text-lg font-semibold text-white">
                  Relatório Geral Consolidado da Operação
                </h2>
                <p className="text-xs text-slate-400">
                  Período analisado: <span className="text-cyan-300 font-mono">{dateRange.label}</span>
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                Emissão: {formatDateBR(todayISO())}
              </span>
            </div>

            <div className="overflow-x-auto mt-4">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                    <th className="py-2.5 px-4 font-medium">Área</th>
                    <th className="py-2.5 px-4 font-medium">Volume / Resumo do Período</th>
                    <th className="py-2.5 px-4 font-medium text-right">Total Financeiro / Métrica</th>
                    <th className="py-2.5 px-4 font-medium text-right">Indicador-Chave</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {canSeeFleet && (
                    <>
                      <tr className="hover:bg-cyan-500/5">
                        <td className="py-3 px-4 font-semibold text-white">Frota & Linhas</td>
                        <td className="py-3 px-4 text-slate-300">
                          {buses.length} veículo(s) cadastrado(s) ({buses.filter((b) => b.status === 'ativo').length} ativo(s)) ·{' '}
                          {lines.filter((l) => l.ativa).length} linha(s) ativa(s)
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-200">
                          {formatKm(analytics.totals.kmRodado)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                          {buses.length > 0
                            ? `${formatNumber((buses.filter((b) => b.status === 'ativo').length / buses.length) * 100, 0)}% disp.`
                            : '—'}
                        </td>
                      </tr>
                      <tr className="hover:bg-cyan-500/5">
                        <td className="py-3 px-4 font-semibold text-white">Abastecimentos & Consumo</td>
                        <td className="py-3 px-4 text-slate-300">
                          {analytics.filteredFuel.length} abastecimento(s) · {formatNumber(analytics.totals.litros, 1)} L
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-300">
                          {formatCurrency(analytics.totals.combustivel)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-300">
                          {analytics.totals.mediaGeralKmL > 0
                            ? `${formatNumber(analytics.totals.mediaGeralKmL, 2)} km/L`
                            : '—'}
                        </td>
                      </tr>
                      <tr className="hover:bg-cyan-500/5">
                        <td className="py-3 px-4 font-semibold text-white">Manutenções & Oficina</td>
                        <td className="py-3 px-4 text-slate-300">
                          {analytics.filteredMaint.length} ordem(ns) no período ·{' '}
                          {analytics.filteredMaint.filter((m) => m.status !== 'concluida').length} pendente(s)
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-300">
                          {formatCurrency(analytics.totals.manutencao)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                          {analytics.totals.custoPorKm > 0
                            ? `${formatCurrency(analytics.totals.custoPorKm)}/km`
                            : '—'}
                        </td>
                      </tr>
                    </>
                  )}
                  {canSeeFinance && (
                    <tr className="hover:bg-cyan-500/5">
                      <td className="py-3 px-4 font-semibold text-white">Financeiro Consolidado</td>
                      <td className="py-3 px-4 text-slate-300">
                        Receitas {formatCurrency(analytics.totals.entradas)} · Custos {formatCurrency(analytics.totals.custosTotais)} · A receber {formatCurrency(analytics.totals.receitasPendentes)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                          analytics.totals.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatCurrency(analytics.totals.saldo)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {analytics.totals.saldo >= 0 ? 'Superávit' : 'Déficit'}
                      </td>
                    </tr>
                  )}
                  {canSeeHr && (
                    <tr className="hover:bg-cyan-500/5">
                      <td className="py-3 px-4 font-semibold text-white">RH & Saúde Ocupacional</td>
                      <td className="py-3 px-4 text-slate-300">
                        {hrReport.activeCount} colaborador(es) ativo(s) · {hrReport.examsInPeriod.length} exame(s) ·{' '}
                        {hrReport.leavesInPeriod.length} afastamento(s) ({hrReport.leaveDaysTotal} dias)
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-200">
                        {formatCurrency(hrReport.examCostTotal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400">
                        {hrReport.compliancePct}% em dia
                      </td>
                    </tr>
                  )}
                  <tr className="hover:bg-cyan-500/5">
                    <td className="py-3 px-4 font-semibold text-white">Melhorias & Bugs</td>
                    <td className="py-3 px-4 text-slate-300">
                      {ticketsReport.items.length} chamado(s) · {ticketsReport.abertos} aberto(s) ·{' '}
                      {ticketsReport.andamento} em análise/dev · {ticketsReport.resolvidos} resolvido(s)
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                      {ticketsReport.items.length} reg.
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-300">
                      {ticketsReport.bugs} bug(s)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {canSeeFleet && (
            <section className="hud-panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between gap-2">
                <h3 className="font-scifi text-sm font-semibold text-white">
                  Desempenho Consolidado por Linha
                </h3>
                <span className="text-xs font-mono text-slate-400">{lineRowsAll.length} grupo(s)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                      <th className="py-2.5 px-4 font-medium">Linha</th>
                      <th className="py-2.5 px-3 font-medium text-right">Ônibus</th>
                      <th className="py-2.5 px-3 font-medium text-right">KM Rodado</th>
                      <th className="py-2.5 px-3 font-medium text-right">Combustível</th>
                      <th className="py-2.5 px-3 font-medium text-right">Manutenção</th>
                      <th className="py-2.5 px-3 font-medium text-right">Custo Total</th>
                      {canSeeFinance && <th className="py-2.5 px-3 font-medium text-right">Receitas</th>}
                      {canSeeFinance && <th className="py-2.5 px-4 font-medium text-right">Saldo</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                    {lineRowsAll.map((row) => (
                      <tr key={row.linhaId || 'geral'} className="hover:bg-cyan-500/5">
                        <td className="py-2.5 px-4 font-sans">
                          <span className="font-mono font-semibold text-white">{row.codigo}</span>
                          <span className="text-slate-300 ml-1.5">{row.nome}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{row.veiculosCount}</td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{formatKm(row.kmRodado)}</td>
                        <td className="py-2.5 px-3 text-right text-cyan-300">{formatCurrency(row.combustivel)}</td>
                        <td className="py-2.5 px-3 text-right text-amber-300">{formatCurrency(row.manutencao)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-100">{formatCurrency(row.custosTotais)}</td>
                        {canSeeFinance && (
                          <td className="py-2.5 px-3 text-right text-emerald-400">{formatCurrency(row.receitas)}</td>
                        )}
                        {canSeeFinance && (
                          <td
                            className={`py-2.5 px-4 text-right font-semibold ${
                              row.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatCurrency(row.saldo)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. RELATÓRIO DE FROTA & LINHAS                                        */}
      {/* ===================================================================== */}
      {activeArea === 'frota' && canSeeFleet && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Veículos filtrados</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-white tabular-nums">{busRowsFiltered.length}</p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Em operação</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-emerald-400 tabular-nums">
                {busRowsFiltered.filter((b) => b.status === 'ativo').length}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">KM rodado no período</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-cyan-300 tabular-nums">
                {formatKm(busRowsFiltered.reduce((a, b) => a + b.kmRodado, 0))}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Custos operacionais</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-amber-300 tabular-nums">
                {formatCurrency(busRowsFiltered.reduce((a, b) => a + b.custosTotais, 0))}
              </p>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <span className="text-xs text-slate-400">Status do veículo:</span>
            {(['todos', 'ativo', 'manutencao', 'inativo'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setBusStatusFilter(st)}
                className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                  busStatusFilter === st
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                    : 'bg-[#10151D] text-slate-400 border border-cyan-500/15 hover:text-white'
                }`}
              >
                {st === 'todos' ? 'Todos' : BUS_STATUS_LABELS[st]}
              </button>
            ))}
          </div>

          <section className="hud-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
              <h2 className="font-scifi text-base font-semibold text-white">Relatório Detalhado da Frota</h2>
              <span className="text-xs font-mono text-slate-400">{busRowsFiltered.length} veículo(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                    <th className="py-2.5 px-4 font-medium">Prefixo / Placa</th>
                    <th className="py-2.5 px-3 font-medium">Modelo</th>
                    <th className="py-2.5 px-3 font-medium">Linha</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Odômetro</th>
                    <th className="py-2.5 px-3 font-medium text-right">KM Período</th>
                    <th className="py-2.5 px-3 font-medium text-right">Média km/L</th>
                    <th className="py-2.5 px-4 font-medium text-right">Custos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {busRowsFiltered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 font-sans">
                        Nenhum veículo encontrado para o filtro selecionado.
                      </td>
                    </tr>
                  ) : (
                    busRowsFiltered.map((r) => (
                      <tr key={r.busId} className="hover:bg-cyan-500/5">
                        <td className="py-2.5 px-4 font-sans">
                          <span className="font-mono font-semibold text-white">{r.prefixo}</span>
                          <span className="text-slate-400 block text-[11px] font-mono">{r.placa}</span>
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">{r.modelo}</td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">{r.linhaLabel}</td>
                        <td className="py-2.5 px-3 font-sans">
                          <span
                            className={
                              r.status === 'ativo'
                                ? 'text-emerald-400'
                                : r.status === 'manutencao'
                                  ? 'text-amber-400'
                                  : 'text-slate-400'
                            }
                          >
                            {BUS_STATUS_LABELS[r.status]}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-200">{formatKm(r.kmAtual)}</td>
                        <td className="py-2.5 px-3 text-right text-cyan-300">{formatKm(r.kmRodado)}</td>
                        <td className="py-2.5 px-3 text-right text-amber-300">
                          {r.mediaKmL > 0 ? formatNumber(r.mediaKmL, 2) : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right text-white font-semibold">
                          {formatCurrency(r.custosTotais)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. RELATÓRIO DE ABASTECIMENTOS & CONSUMO                              */}
      {/* ===================================================================== */}
      {activeArea === 'abastecimento' && canSeeFleet && (
        <div className="space-y-5">
          {(() => {
            const totalLitros = fuelRowsFiltered.reduce((a, f) => a + f.litros, 0);
            const totalValor = fuelRowsFiltered.reduce((a, f) => a + f.valorTotal, 0);
            const precoMedio = totalLitros > 0 ? totalValor / totalLitros : 0;
            const validKmL = fuelRowsFiltered
              .map((f) => f.consumoKmL)
              .filter((v): v is number => typeof v === 'number' && v > 0);
            const mediaKmL = validKmL.length
              ? validKmL.reduce((a, b) => a + b, 0) / validKmL.length
              : 0;
            return (
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="hud-panel p-4">
                  <p className="text-xs text-slate-400">Registros no período</p>
                  <p className="mt-1 font-scifi text-2xl font-semibold text-white tabular-nums">
                    {fuelRowsFiltered.length}
                  </p>
                </div>
                <div className="hud-panel p-4">
                  <p className="text-xs text-slate-400">Volume abastecido</p>
                  <p className="mt-1 font-scifi text-2xl font-semibold text-cyan-300 tabular-nums">
                    {formatNumber(totalLitros, 1)} L
                  </p>
                </div>
                <div className="hud-panel p-4">
                  <p className="text-xs text-slate-400">Investimento total</p>
                  <p className="mt-1 font-scifi text-2xl font-semibold text-white tabular-nums">
                    {formatCurrency(totalValor)}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    Média {formatCurrency(precoMedio)}/L
                  </p>
                </div>
                <div className="hud-panel p-4">
                  <p className="text-xs text-slate-400">Rendimento médio</p>
                  <p className="mt-1 font-scifi text-2xl font-semibold text-amber-300 tabular-nums">
                    {mediaKmL > 0 ? `${formatNumber(mediaKmL, 2)} km/L` : '—'}
                  </p>
                </div>
              </section>
            );
          })()}

          <div className="flex flex-wrap items-center gap-2 no-print">
            <label className="text-xs text-slate-400">Veículo:</label>
            <select
              value={selectedBusFilter}
              onChange={(e) => setSelectedBusFilter(e.target.value)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Todos os veículos</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.prefixo} — {b.placa}
                </option>
              ))}
            </select>
          </div>

          <section className="hud-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
              <h2 className="font-scifi text-base font-semibold text-white">Extrato de Abastecimentos</h2>
              <span className="text-xs font-mono text-slate-400">{fuelRowsFiltered.length} registro(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                    <th className="py-2.5 px-4 font-medium">Data</th>
                    <th className="py-2.5 px-3 font-medium">Veículo</th>
                    <th className="py-2.5 px-3 font-medium">Posto / Motorista</th>
                    <th className="py-2.5 px-3 font-medium text-right">Litros</th>
                    <th className="py-2.5 px-3 font-medium text-right">R$/L</th>
                    <th className="py-2.5 px-3 font-medium text-right">KM Atual</th>
                    <th className="py-2.5 px-3 font-medium text-right">km/L</th>
                    <th className="py-2.5 px-4 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {fuelRowsFiltered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 font-sans">
                        Nenhum abastecimento no período selecionado.
                      </td>
                    </tr>
                  ) : (
                    fuelRowsFiltered.map((f) => (
                      <tr key={f.id} className="hover:bg-cyan-500/5">
                        <td className="py-2.5 px-4 text-slate-300">{formatDateBR(f.data)}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{f.busPrefixo || f.busId}</td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">
                          {[f.posto, f.motorista].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right text-cyan-200">{formatNumber(f.litros, 1)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{formatCurrency(f.valorLitro)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{formatKm(f.kmAtual)}</td>
                        <td className="py-2.5 px-3 text-right text-amber-300">
                          {f.consumoKmL ? formatNumber(f.consumoKmL, 2) : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right text-white font-semibold">
                          {formatCurrency(f.valorTotal)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. RELATÓRIO DE MANUTENÇÕES & OFICINA                                 */}
      {/* ===================================================================== */}
      {activeArea === 'manutencao' && canSeeFleet && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Ordens de serviço</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-white tabular-nums">
                {maintRowsFiltered.length}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Investimento total</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-amber-300 tabular-nums">
                {formatCurrency(maintRowsFiltered.reduce((a, m) => a + m.valor, 0))}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Concluídas</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-emerald-400 tabular-nums">
                {maintRowsFiltered.filter((m) => m.status === 'concluida').length}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Em aberto</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-rose-400 tabular-nums">
                {maintRowsFiltered.filter((m) => m.status !== 'concluida').length}
              </p>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              value={selectedBusFilter}
              onChange={(e) => setSelectedBusFilter(e.target.value)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Todos os veículos</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.prefixo} — {b.placa}
                </option>
              ))}
            </select>
            <select
              value={maintTypeFilter}
              onChange={(e) => setMaintTypeFilter(e.target.value as 'todos' | MaintenanceType)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Todos os tipos</option>
              {(Object.keys(MAINTENANCE_TYPE_LABELS) as MaintenanceType[]).map((t) => (
                <option key={t} value={t}>
                  {MAINTENANCE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              value={maintStatusFilter}
              onChange={(e) => setMaintStatusFilter(e.target.value as 'todos' | MaintenanceStatus)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Todos os status</option>
              {(Object.keys(MAINTENANCE_STATUS_LABELS) as MaintenanceStatus[]).map((s) => (
                <option key={s} value={s}>
                  {MAINTENANCE_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>

          <section className="hud-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
              <h2 className="font-scifi text-base font-semibold text-white">Ordens de Manutenção</h2>
              <span className="text-xs font-mono text-slate-400">{maintRowsFiltered.length} ordem(ns)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                    <th className="py-2.5 px-4 font-medium">Data</th>
                    <th className="py-2.5 px-3 font-medium">Veículo</th>
                    <th className="py-2.5 px-3 font-medium">Tipo</th>
                    <th className="py-2.5 px-3 font-medium">Descrição / Oficina</th>
                    <th className="py-2.5 px-3 font-medium text-right">KM</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {maintRowsFiltered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 font-sans">
                        Nenhuma manutenção encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    maintRowsFiltered.map((m) => (
                      <tr key={m.id} className="hover:bg-cyan-500/5">
                        <td className="py-2.5 px-4 text-slate-300">{formatDateBR(m.data)}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{m.busPrefixo || m.busId}</td>
                        <td className="py-2.5 px-3 font-sans text-cyan-200">
                          {MAINTENANCE_TYPE_LABELS[m.tipo]}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">
                          <span className="text-white">{m.descricao}</span>
                          {m.fornecedorOficina && (
                            <span className="block text-[11px] text-slate-400">{m.fornecedorOficina}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{formatKm(m.kmNoServico)}</td>
                        <td className="py-2.5 px-3 font-sans">
                          <span
                            className={
                              m.status === 'concluida'
                                ? 'text-emerald-400'
                                : m.status === 'em_andamento'
                                  ? 'text-amber-400'
                                  : 'text-cyan-300'
                            }
                          >
                            {MAINTENANCE_STATUS_LABELS[m.status]}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right text-white font-semibold">
                          {formatCurrency(m.valor)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 5. RELATÓRIO FINANCEIRO                                               */}
      {/* ===================================================================== */}
      {activeArea === 'financeiro' && canSeeFinance && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Receitas totais</p>
              <p className="mt-1 font-scifi text-xl font-semibold text-emerald-400 tabular-nums">
                {formatCurrency(analytics.totals.entradas)}
              </p>
              <p className="text-[11px] font-mono text-slate-400">
                Pass. {formatCurrency(analytics.totals.passagens)}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Custos totais</p>
              <p className="mt-1 font-scifi text-xl font-semibold text-rose-400 tabular-nums">
                {formatCurrency(analytics.totals.custosTotais)}
              </p>
              <p className="text-[11px] font-mono text-slate-400">Comb. + Manut. + Extras</p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Saldo líquido</p>
              <p
                className={`mt-1 font-scifi text-xl font-semibold tabular-nums ${
                  analytics.totals.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatCurrency(analytics.totals.saldo)}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Custo por KM</p>
              <p className="mt-1 font-scifi text-xl font-semibold text-cyan-300 tabular-nums">
                {analytics.totals.custoPorKm > 0 ? formatCurrency(analytics.totals.custoPorKm) : '—'}
              </p>
            </div>
            <div className="hud-panel p-4 col-span-2 lg:col-span-1">
              <p className="text-xs text-slate-400">A receber (pendente)</p>
              <p className="mt-1 font-scifi text-xl font-semibold text-amber-400 tabular-nums">
                {formatCurrency(analytics.totals.receitasPendentes)}
              </p>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              value={finTypeFilter}
              onChange={(e) => setFinTypeFilter(e.target.value as 'todos' | FinancialType)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Todos os tipos de lançamento</option>
              {(Object.keys(FINANCIAL_TYPE_LABELS) as FinancialType[]).map((t) => (
                <option key={t} value={t}>
                  {FINANCIAL_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              value={finStatusFilter}
              onChange={(e) => setFinStatusFilter(e.target.value as 'todos' | FinancialStatus)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Confirmado + Pendente</option>
              <option value="confirmado">Confirmado / Pago</option>
              <option value="pendente">Pendente</option>
            </select>
          </div>

          <section className="hud-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
              <h2 className="font-scifi text-base font-semibold text-white">
                Demonstrativo Financeiro por Linha
              </h2>
              <span className="text-xs font-mono text-slate-400">{lineRowsAll.length} grupo(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                    <th className="py-2.5 px-4 font-medium">Linha</th>
                    <th className="py-2.5 px-3 font-medium text-right">Combustível</th>
                    <th className="py-2.5 px-3 font-medium text-right">Manutenção</th>
                    <th className="py-2.5 px-3 font-medium text-right">Desp. Extras</th>
                    <th className="py-2.5 px-3 font-medium text-right">Custos Totais</th>
                    <th className="py-2.5 px-3 font-medium text-right">Receitas</th>
                    <th className="py-2.5 px-4 font-medium text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {lineRowsAll.map((row) => (
                    <tr key={row.linhaId || 'geral'} className="hover:bg-cyan-500/5">
                      <td className="py-2.5 px-4 font-sans">
                        <span className="font-mono font-semibold text-white">{row.codigo}</span>
                        <span className="text-slate-300 ml-1.5">{row.nome}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-cyan-300">{formatCurrency(row.combustivel)}</td>
                      <td className="py-2.5 px-3 text-right text-amber-300">{formatCurrency(row.manutencao)}</td>
                      <td className="py-2.5 px-3 text-right text-rose-300">{formatCurrency(row.despesasExtras)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-100">{formatCurrency(row.custosTotais)}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-400">{formatCurrency(row.receitas)}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          row.saldo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatCurrency(row.saldo)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="hud-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
              <h2 className="font-scifi text-base font-semibold text-white">Lançamentos Financeiros</h2>
              <span className="text-xs font-mono text-slate-400">{financeRowsFiltered.length} lançamento(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                    <th className="py-2.5 px-4 font-medium">Data</th>
                    <th className="py-2.5 px-3 font-medium">Tipo</th>
                    <th className="py-2.5 px-3 font-medium">Descrição</th>
                    <th className="py-2.5 px-3 font-medium">Vínculo</th>
                    <th className="py-2.5 px-3 font-medium">Situação</th>
                    <th className="py-2.5 px-4 font-medium text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {financeRowsFiltered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 font-sans">
                        Nenhum lançamento financeiro para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    financeRowsFiltered.map((e) => {
                      const busLabel = e.busId ? busPrefixMap.get(e.busId) || e.busId : '';
                      const lineLabel = e.linhaId ? lineLabelMap.get(e.linhaId) || e.linhaId : '';
                      return (
                        <tr key={e.id} className="hover:bg-cyan-500/5">
                          <td className="py-2.5 px-4 text-slate-300">{formatDateBR(e.data)}</td>
                          <td className="py-2.5 px-3 font-sans text-slate-200">{FINANCIAL_TYPE_LABELS[e.tipo]}</td>
                          <td className="py-2.5 px-3 font-sans text-white">{e.descricao}</td>
                          <td className="py-2.5 px-3 font-sans text-slate-400">
                            {[busLabel, lineLabel].filter(Boolean).join(' · ') || 'Geral'}
                          </td>
                          <td className="py-2.5 px-3 font-sans">
                            <span className={e.status === 'confirmado' ? 'text-emerald-400' : 'text-amber-400'}>
                              {e.status === 'confirmado' ? 'Confirmado' : 'Pendente'}
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-semibold ${
                              e.tipo === 'despesa_extra' ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {e.tipo === 'despesa_extra' ? '-' : '+'} {formatCurrency(e.valor)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6. RELATÓRIO DE RH & SAÚDE OCUPACIONAL                                */}
      {/* ===================================================================== */}
      {activeArea === 'rh' && canSeeHr && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Colaboradores ativos</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-white tabular-nums">
                {hrReport.activeCount}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Conformidade PCMSO</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-emerald-400 tabular-nums">
                {hrReport.compliancePct}%
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Pendências / 30d</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-amber-300 tabular-nums">
                {hrReport.criticalCount}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Exames no período</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-cyan-300 tabular-nums">
                {hrReport.examsInPeriod.length}
              </p>
              <p className="text-[11px] font-mono text-slate-400">{formatCurrency(hrReport.examCostTotal)}</p>
            </div>
            <div className="hud-panel p-4 col-span-2 lg:col-span-1">
              <p className="text-xs text-slate-400">Dias afastados</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-rose-300 tabular-nums">
                {hrReport.leaveDaysTotal}d
              </p>
              <p className="text-[11px] font-mono text-slate-400">
                {hrReport.leavesInPeriod.length} registro(s)
              </p>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              value={hrSectorFilter}
              onChange={(e) => setHrSectorFilter(e.target.value as 'todos' | HrSector)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Todos os setores</option>
              {(Object.keys(HR_SECTOR_LABELS) as HrSector[]).map((s) => (
                <option key={s} value={s}>
                  {HR_SECTOR_LABELS[s]}
                </option>
              ))}
            </select>
            <select
              value={hrStatusFilter}
              onChange={(e) => setHrStatusFilter(e.target.value as 'todos' | HrEmployeeStatus)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Todas as situações funcionais</option>
              {(Object.keys(HR_EMPLOYEE_STATUS_LABELS) as HrEmployeeStatus[]).map((st) => (
                <option key={st} value={st}>
                  {HR_EMPLOYEE_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          <section className="hud-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
              <h2 className="font-scifi text-base font-semibold text-white">
                Prontuário Consolidado de Colaboradores & ASO
              </h2>
              <span className="text-xs font-mono text-slate-400">{hrReport.employees.length} colaborador(es)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                    <th className="py-2.5 px-4 font-medium">Colaborador</th>
                    <th className="py-2.5 px-3 font-medium">Cargo / Setor</th>
                    <th className="py-2.5 px-3 font-medium">CNH Validade</th>
                    <th className="py-2.5 px-3 font-medium">Toxicológico</th>
                    <th className="py-2.5 px-3 font-medium">Último ASO</th>
                    <th className="py-2.5 px-3 font-medium text-right">Afast.</th>
                    <th className="py-2.5 px-4 font-medium text-right">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {hrReport.employees.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 font-sans">
                        Nenhum colaborador encontrado para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    hrReport.employees.map((row) => (
                      <tr key={row.emp.id} className="hover:bg-cyan-500/5">
                        <td className="py-2.5 px-4 font-sans">
                          <span className="font-semibold text-white">{row.emp.nome}</span>
                          {row.emp.matricula && (
                            <span className="block text-[11px] font-mono text-slate-400">Mat. {row.emp.matricula}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">
                          {row.emp.cargo}
                          <span className="block text-[11px] text-slate-400">{HR_SECTOR_LABELS[row.emp.setor]}</span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {row.emp.cnhValidade ? formatDateBR(row.emp.cnhValidade) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {row.emp.toxicologicoValidade ? formatDateBR(row.emp.toxicologicoValidade) : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">
                          {row.latestAso
                            ? `${formatDateBR(row.latestAso.dataRealizacao)} · ${HR_EXAM_RESULT_LABELS[row.latestAso.resultado]}`
                            : 'Sem registro'}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{row.periodLeaveDays}d</td>
                        <td className="py-2.5 px-4 text-right font-sans">
                          <span
                            className={
                              row.situationLabel === 'Vencido / Crítico'
                                ? 'text-rose-400 font-semibold'
                                : row.situationLabel === 'Vence em 30d'
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-emerald-400'
                            }
                          >
                            {row.situationLabel}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <section className="hud-panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
                <h3 className="font-scifi text-sm font-semibold text-white">Exames no Período</h3>
                <span className="text-xs font-mono text-slate-400">{hrReport.examsInPeriod.length} exame(s)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                      <th className="py-2 px-4 font-medium">Data</th>
                      <th className="py-2 px-3 font-medium">Colaborador</th>
                      <th className="py-2 px-3 font-medium">Modalidade</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 px-4 font-medium text-right">Custo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                    {hrReport.examsInPeriod.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400 font-sans">
                          Sem exames neste período.
                        </td>
                      </tr>
                    ) : (
                      hrReport.examsInPeriod.map((ex) => (
                        <tr key={ex.id}>
                          <td className="py-2 px-4 text-slate-300">{formatDateBR(ex.dataRealizacao)}</td>
                          <td className="py-2 px-3 font-sans text-white">{ex.employeeNome || ex.employeeId}</td>
                          <td className="py-2 px-3 font-sans text-slate-300">{HR_EXAM_TYPE_LABELS[ex.tipo]}</td>
                          <td className="py-2 px-3 font-sans text-cyan-200">{HR_EXAM_STATUS_LABELS[ex.status]}</td>
                          <td className="py-2 px-4 text-right text-slate-200">{formatCurrency(ex.custo || 0)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="hud-panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
                <h3 className="font-scifi text-sm font-semibold text-white">Afastamentos & Atestados</h3>
                <span className="text-xs font-mono text-slate-400">{hrReport.leavesInPeriod.length} registro(s)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                      <th className="py-2 px-4 font-medium">Início</th>
                      <th className="py-2 px-3 font-medium">Colaborador</th>
                      <th className="py-2 px-3 font-medium">Tipo</th>
                      <th className="py-2 px-3 font-medium text-right">Dias</th>
                      <th className="py-2 px-4 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                    {hrReport.leavesInPeriod.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400 font-sans">
                          Sem afastamentos neste período.
                        </td>
                      </tr>
                    ) : (
                      hrReport.leavesInPeriod.map((lv) => (
                        <tr key={lv.id}>
                          <td className="py-2 px-4 text-slate-300">{formatDateBR(lv.dataInicio)}</td>
                          <td className="py-2 px-3 font-sans text-white">{lv.employeeNome || lv.employeeId}</td>
                          <td className="py-2 px-3 font-sans text-slate-300">{HR_LEAVE_TYPE_LABELS[lv.tipo]}</td>
                          <td className="py-2 px-3 text-right text-amber-300">{lv.diasAfastamento}d</td>
                          <td className="py-2 px-4 text-right font-sans">
                            <span className={lv.status === 'ativo' ? 'text-amber-300' : 'text-emerald-400'}>
                              {lv.status === 'ativo' ? 'Ativo' : 'Encerrado'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 7. RELATÓRIO DE MELHORIAS & BUGS                                      */}
      {/* ===================================================================== */}
      {activeArea === 'melhorias' && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Chamados no período</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-white tabular-nums">
                {ticketsReport.items.length}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Abertos / Em análise</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-amber-300 tabular-nums">
                {ticketsReport.abertos + ticketsReport.andamento}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Resolvidos</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-emerald-400 tabular-nums">
                {ticketsReport.resolvidos}
              </p>
            </div>
            <div className="hud-panel p-4">
              <p className="text-xs text-slate-400">Bugs reportados</p>
              <p className="mt-1 font-scifi text-2xl font-semibold text-rose-400 tabular-nums">
                {ticketsReport.bugs}
              </p>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              value={ticketTypeFilter}
              onChange={(e) => setTicketTypeFilter(e.target.value as 'todos' | TicketType)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Melhorias + Bugs</option>
              {(Object.keys(TICKET_TYPE_LABELS) as TicketType[]).map((t) => (
                <option key={t} value={t}>
                  {TICKET_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              value={ticketStatusFilter}
              onChange={(e) => setTicketStatusFilter(e.target.value as 'todos' | TicketStatus)}
              className="px-3 py-1.5 rounded border border-cyan-500/25 text-xs bg-[#10151D]"
            >
              <option value="todos">Todos os status</option>
              {(Object.keys(TICKET_STATUS_LABELS) as TicketStatus[]).map((st) => (
                <option key={st} value={st}>
                  {TICKET_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          <section className="hud-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between">
              <h2 className="font-scifi text-base font-semibold text-white">Registro de Melhorias & Bugs</h2>
              <span className="text-xs font-mono text-slate-400">{ticketsReport.items.length} chamado(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-slate-400 font-mono">
                    <th className="py-2.5 px-4 font-medium">Data</th>
                    <th className="py-2.5 px-3 font-medium">Tipo / Prioridade</th>
                    <th className="py-2.5 px-3 font-medium">Módulo</th>
                    <th className="py-2.5 px-3 font-medium">Título</th>
                    <th className="py-2.5 px-3 font-medium">Autor</th>
                    <th className="py-2.5 px-4 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {ticketsReport.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 font-sans">
                        Nenhum chamado encontrado no período selecionado.
                      </td>
                    </tr>
                  ) : (
                    ticketsReport.items.map((t) => (
                      <tr key={t.id} className="hover:bg-cyan-500/5">
                        <td className="py-2.5 px-4 text-slate-300">{formatDateBR(t.createdAtIso)}</td>
                        <td className="py-2.5 px-3 font-sans">
                          <span className={t.tipo === 'bug' ? 'text-rose-300' : 'text-cyan-300'}>
                            {TICKET_TYPE_LABELS[t.tipo]}
                          </span>
                          <span className="block text-[11px] text-slate-400">
                            {TICKET_PRIORITY_LABELS[t.prioridade]}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">
                          {TICKET_MODULE_LABELS[t.modulo]}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-white">
                          <p className="font-medium">{t.titulo}</p>
                          {t.respostaAdmin && (
                            <p className="text-[11px] text-cyan-200/80 mt-0.5">T.I: {t.respostaAdmin}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">{t.autorNome}</td>
                        <td className="py-2.5 px-4 text-right font-sans">
                          <span
                            className={
                              t.status === 'resolvido'
                                ? 'text-emerald-400'
                                : t.status === 'recusado'
                                  ? 'text-slate-400'
                                  : 'text-amber-300'
                            }
                          >
                            {TICKET_STATUS_LABELS[t.status]}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
