import React, { useEffect, useMemo, useState } from 'react';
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
import {
  HeartPulse,
  Users,
  Stethoscope,
  CalendarClock,
  FileWarning,
  Plus,
  Search,
  Download,
  Pencil,
  Trash2,
  Eye,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Clock,
  ClipboardCheck,
  UserPlus,
  Phone,
  Droplets,
  IdCard,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  HR_EMPLOYEE_STATUS_LABELS,
  HR_EXAM_RESULT_LABELS,
  HR_EXAM_STATUS_LABELS,
  HR_EXAM_TYPE_LABELS,
  HR_LEAVE_TYPE_LABELS,
  HR_SECTOR_LABELS,
  type HrBloodType,
  type HrEmployee,
  type HrEmployeeStatus,
  type HrExam,
  type HrExamResult,
  type HrExamStatus,
  type HrExamType,
  type HrLeaveStatus,
  type HrLeaveType,
  type HrMedicalLeave,
  type HrSector,
  type HrViewTab,
} from '../types';
import { exportToCsv, formatCurrency, formatDateBR, todayISO } from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

interface HrViewProps {
  activeTab: HrViewTab;
  onTabChange: (tab: HrViewTab) => void;
  openCreateSignal: number;
}

const BLOOD_TYPES: HrBloodType[] = ['nao_informado', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const MONTH_SHORT_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function diffDaysFromToday(dateStr?: string): number | null {
  if (!dateStr || dateStr.length < 10) return null;
  const today = new Date(`${todayISO()}T00:00:00`);
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function addMonthsISO(dateStr: string, months: number): string {
  if (!dateStr || dateStr.length < 10) return '';
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultExpiryForExam(tipo: HrExamType, baseDate: string): string {
  if (tipo === 'toxicologico') return addMonthsISO(baseDate, 30);
  if (tipo === 'demissional') return '';
  if (tipo === 'retorno_trabalho' || tipo === 'mudanca_funcao' || tipo === 'vacina') return addMonthsISO(baseDate, 12);
  return addMonthsISO(baseDate, 12);
}

function calcInclusiveDays(start: string, end: string): number {
  if (!start || !end) return 1;
  const s = new Date(`${start.slice(0, 10)}T00:00:00`);
  const e = new Date(`${end.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 1;
  return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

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

function expiryTone(days: number | null): { label: string; cls: string } {
  if (days === null) return { label: 'Sem validade', cls: 'text-slate-400' };
  if (days < 0) return { label: `Vencido há ${Math.abs(days)}d`, cls: 'text-rose-400' };
  if (days === 0) return { label: 'Vence hoje', cls: 'text-rose-400' };
  if (days <= 30) return { label: `Vence em ${days}d`, cls: 'text-amber-300' };
  return { label: `Em dia (${days}d)`, cls: 'text-emerald-400' };
}

export const HrView: React.FC<HrViewProps> = ({ activeTab, onTabChange, openCreateSignal }) => {
  const { role } = useAuth();
  const {
    hrEmployees,
    hrExams,
    hrMedicalLeaves,
    saveHrEmployee,
    deleteHrEmployee,
    saveHrExam,
    deleteHrExam,
    saveHrMedicalLeave,
    deleteHrMedicalLeave,
  } = useData();
  const { showToast } = useToast();

  const canDelete = role === 'admin_ti';

  // Filters
  const [empSearch, setEmpSearch] = useState('');
  const [empSectorFilter, setEmpSectorFilter] = useState<'todos' | HrSector>('todos');
  const [empStatusFilter, setEmpStatusFilter] = useState<'todos' | HrEmployeeStatus>('todos');

  const [examSearch, setExamSearch] = useState('');
  const [examTypeFilter, setExamTypeFilter] = useState<'todos' | HrExamType>('todos');
  const [examStatusFilter, setExamStatusFilter] = useState<'todos' | HrExamStatus | 'a_vencer'>('todos');
  const [examEmpFilter, setExamEmpFilter] = useState('todos');

  const [leaveSearch, setLeaveSearch] = useState('');
  const [leaveStatusFilter, setLeaveStatusFilter] = useState<'todos' | HrLeaveStatus>('todos');

  // Modals & forms
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<HrEmployee | null>(null);
  const [savingEmp, setSavingEmp] = useState(false);
  const [empForm, setEmpForm] = useState({
    nome: '',
    matricula: '',
    cpf: '',
    cargo: 'Motorista',
    setor: 'operacao' as HrSector,
    dataAdmissao: todayISO(),
    dataNascimento: '',
    telefone: '',
    contatoEmergencia: '',
    tipoSanguineo: 'nao_informado' as HrBloodType,
    alergiasCondicoes: '',
    cnhNumero: '',
    cnhCategoria: 'D',
    cnhValidade: '',
    toxicologicoValidade: '',
    status: 'ativo' as HrEmployeeStatus,
    observacoes: '',
  });

  const [dossierEmp, setDossierEmp] = useState<HrEmployee | null>(null);

  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<HrExam | null>(null);
  const [savingExam, setSavingExam] = useState(false);
  const [examForm, setExamForm] = useState({
    employeeId: '',
    tipo: 'periodico' as HrExamType,
    descricao: 'Exame Periódico Anual (ASO)',
    dataRealizacao: todayISO(),
    dataVencimento: addMonthsISO(todayISO(), 12),
    clinicaMedico: '',
    crmMedico: '',
    resultado: 'apto' as HrExamResult,
    restricoesObservacoes: '',
    status: 'realizado' as HrExamStatus,
    custo: '',
  });

  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [editingLeave, setEditingLeave] = useState<HrMedicalLeave | null>(null);
  const [savingLeave, setSavingLeave] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    tipo: 'atestado_medico' as HrLeaveType,
    dataInicio: todayISO(),
    dataFim: todayISO(),
    diasAfastamento: 1,
    cidGrupo: '',
    medicoClinica: '',
    status: 'ativo' as HrLeaveStatus,
    observacoes: '',
  });

  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const openCreateEmployee = React.useCallback(() => {
    setEditingEmp(null);
    setEmpForm({
      nome: '',
      matricula: '',
      cpf: '',
      cargo: 'Motorista',
      setor: 'operacao',
      dataAdmissao: todayISO(),
      dataNascimento: '',
      telefone: '',
      contatoEmergencia: '',
      tipoSanguineo: 'nao_informado',
      alergiasCondicoes: '',
      cnhNumero: '',
      cnhCategoria: 'D',
      cnhValidade: '',
      toxicologicoValidade: '',
      status: 'ativo',
      observacoes: '',
    });
    setEmpModalOpen(true);
  }, []);

  const openEditEmployee = (emp: HrEmployee) => {
    setEditingEmp(emp);
    setEmpForm({
      nome: emp.nome,
      matricula: emp.matricula || '',
      cpf: emp.cpf || '',
      cargo: emp.cargo,
      setor: emp.setor,
      dataAdmissao: emp.dataAdmissao,
      dataNascimento: emp.dataNascimento || '',
      telefone: emp.telefone || '',
      contatoEmergencia: emp.contatoEmergencia || '',
      tipoSanguineo: emp.tipoSanguineo || 'nao_informado',
      alergiasCondicoes: emp.alergiasCondicoes || '',
      cnhNumero: emp.cnhNumero || '',
      cnhCategoria: emp.cnhCategoria || '',
      cnhValidade: emp.cnhValidade || '',
      toxicologicoValidade: emp.toxicologicoValidade || '',
      status: emp.status,
      observacoes: emp.observacoes || '',
    });
    setEmpModalOpen(true);
  };

  const openCreateExam = React.useCallback(
    (presetEmployeeId?: string, presetTipo?: HrExamType) => {
      const targetTipo = presetTipo || 'periodico';
      const today = todayISO();
      const firstEmp = presetEmployeeId || hrEmployees[0]?.id || '';
      setEditingExam(null);
      setExamForm({
        employeeId: firstEmp,
        tipo: targetTipo,
        descricao: HR_EXAM_TYPE_LABELS[targetTipo],
        dataRealizacao: today,
        dataVencimento: defaultExpiryForExam(targetTipo, today),
        clinicaMedico: '',
        crmMedico: '',
        resultado: targetTipo === 'retorno_trabalho' ? 'pendente' : 'apto',
        restricoesObservacoes: '',
        status: targetTipo === 'retorno_trabalho' ? 'agendado' : 'realizado',
        custo: '',
      });
      setExamModalOpen(true);
    },
    [hrEmployees]
  );

  const openEditExam = (ex: HrExam) => {
    setEditingExam(ex);
    setExamForm({
      employeeId: ex.employeeId,
      tipo: ex.tipo,
      descricao: ex.descricao,
      dataRealizacao: ex.dataRealizacao,
      dataVencimento: ex.dataVencimento || '',
      clinicaMedico: ex.clinicaMedico || '',
      crmMedico: ex.crmMedico || '',
      resultado: ex.resultado,
      restricoesObservacoes: ex.restricoesObservacoes || '',
      status: ex.status,
      custo: ex.custo !== undefined ? String(ex.custo) : '',
    });
    setExamModalOpen(true);
  };

  const openCreateLeave = React.useCallback(
    (presetEmployeeId?: string) => {
      const today = todayISO();
      setEditingLeave(null);
      setLeaveForm({
        employeeId: presetEmployeeId || hrEmployees[0]?.id || '',
        tipo: 'atestado_medico',
        dataInicio: today,
        dataFim: today,
        diasAfastamento: 1,
        cidGrupo: '',
        medicoClinica: '',
        status: 'ativo',
        observacoes: '',
      });
      setLeaveModalOpen(true);
    },
    [hrEmployees]
  );

  const openEditLeave = (lv: HrMedicalLeave) => {
    setEditingLeave(lv);
    setLeaveForm({
      employeeId: lv.employeeId,
      tipo: lv.tipo,
      dataInicio: lv.dataInicio,
      dataFim: lv.dataFim,
      diasAfastamento: lv.diasAfastamento,
      cidGrupo: lv.cidGrupo || '',
      medicoClinica: lv.medicoClinica || '',
      status: lv.status,
      observacoes: lv.observacoes || '',
    });
    setLeaveModalOpen(true);
  };

  useEffect(() => {
    if (openCreateSignal > 0) {
      if (activeTab === 'exames' || activeTab === 'calendario') {
        if (hrEmployees.length === 0) {
          showToast('Cadastre primeiro um colaborador para registrar exames.', 'info');
          openCreateEmployee();
        } else {
          openCreateExam();
        }
      } else if (activeTab === 'atestados') {
        if (hrEmployees.length === 0) {
          showToast('Cadastre primeiro um colaborador para registrar atestados.', 'info');
          openCreateEmployee();
        } else {
          openCreateLeave();
        }
      } else {
        openCreateEmployee();
      }
    }
  }, [openCreateSignal, activeTab, hrEmployees.length, openCreateEmployee, openCreateExam, openCreateLeave, showToast]);

  const employeeMap = useMemo(() => new Map(hrEmployees.map((e) => [e.id, e])), [hrEmployees]);

  // Consolidated alerts & compliance analytics
  const analytics = useMemo(() => {
    const activeEmployees = hrEmployees.filter((e) => e.status !== 'desligado');
    const driversCount = activeEmployees.filter((e) =>
      e.cargo.toLowerCase().includes('motorista')
    ).length;
    const afastadosCount = hrEmployees.filter((e) => e.status === 'afastado').length;

    interface HrAlertItem {
      id: string;
      employeeId: string;
      employeeNome: string;
      categoria: 'exame' | 'toxicologico' | 'cnh' | 'retorno';
      titulo: string;
      detail: string;
      dataAlvo: string;
      days: number;
      severity: 'high' | 'warn' | 'info';
      suggestedExamType?: HrExamType;
    }

    const alerts: HrAlertItem[] = [];
    const schedule90: HrAlertItem[] = [];

    for (const emp of activeEmployees) {
      const cnhDays = diffDaysFromToday(emp.cnhValidade);
      if (cnhDays !== null && cnhDays <= 90) {
        const item: HrAlertItem = {
          id: `cnh_${emp.id}`,
          employeeId: emp.id,
          employeeNome: emp.nome,
          categoria: 'cnh',
          titulo: `${emp.nome} · CNH ${emp.cnhCategoria || ''}`.trim(),
          detail:
            cnhDays < 0
              ? `CNH vencida há ${Math.abs(cnhDays)} dia(s) (${formatDateBR(emp.cnhValidade!)})`
              : cnhDays === 0
                ? `CNH vence hoje (${formatDateBR(emp.cnhValidade!)})`
                : `CNH vence em ${cnhDays} dia(s) (${formatDateBR(emp.cnhValidade!)})`,
          dataAlvo: emp.cnhValidade!,
          days: cnhDays,
          severity: cnhDays <= 7 ? 'high' : cnhDays <= 30 ? 'warn' : 'info',
          suggestedExamType: 'toxicologico',
        };
        schedule90.push(item);
        if (cnhDays <= 30) alerts.push(item);
      }

      const toxDays = diffDaysFromToday(emp.toxicologicoValidade);
      if (toxDays !== null && toxDays <= 90) {
        const item: HrAlertItem = {
          id: `tox_${emp.id}`,
          employeeId: emp.id,
          employeeNome: emp.nome,
          categoria: 'toxicologico',
          titulo: `${emp.nome} · Toxicológico CNH D/E`,
          detail:
            toxDays < 0
              ? `Toxicológico vencido há ${Math.abs(toxDays)} dia(s) (${formatDateBR(emp.toxicologicoValidade!)})`
              : toxDays === 0
                ? `Toxicológico vence hoje (${formatDateBR(emp.toxicologicoValidade!)})`
                : `Toxicológico vence em ${toxDays} dia(s) (${formatDateBR(emp.toxicologicoValidade!)})`,
          dataAlvo: emp.toxicologicoValidade!,
          days: toxDays,
          severity: toxDays <= 7 ? 'high' : toxDays <= 30 ? 'warn' : 'info',
          suggestedExamType: 'toxicologico',
        };
        schedule90.push(item);
        if (toxDays <= 30) alerts.push(item);
      }
    }

    // Track latest exam per (employee, tipo) so renewed exams supersede older expiring records
    const latestExamByEmpType = new Map<string, HrExam>();
    for (const ex of hrExams) {
      if (ex.status === 'cancelado') continue;
      const key = `${ex.employeeId}__${ex.tipo}`;
      const existing = latestExamByEmpType.get(key);
      if (!existing || ex.dataRealizacao > existing.dataRealizacao) {
        latestExamByEmpType.set(key, ex);
      }
    }

    for (const ex of latestExamByEmpType.values()) {
      const emp = employeeMap.get(ex.employeeId);
      if (emp?.status === 'desligado') continue;
      const empNome = emp?.nome || ex.employeeNome || 'Colaborador';

      if (ex.status === 'agendado') {
        const agDays = diffDaysFromToday(ex.dataRealizacao);
        if (agDays !== null && agDays <= 90) {
          schedule90.push({
            id: `ag_${ex.id}`,
            employeeId: ex.employeeId,
            employeeNome: empNome,
            categoria: 'exame',
            titulo: `${empNome} · ${HR_EXAM_TYPE_LABELS[ex.tipo]} (Agendado)`,
            detail:
              agDays < 0
                ? `Exame agendado atrasado há ${Math.abs(agDays)} dia(s) (${formatDateBR(ex.dataRealizacao)})`
                : agDays === 0
                  ? `Exame marcado para hoje (${formatDateBR(ex.dataRealizacao)})`
                  : `Exame agendado para daqui a ${agDays} dia(s) (${formatDateBR(ex.dataRealizacao)})`,
            dataAlvo: ex.dataRealizacao,
            days: agDays,
            severity: agDays <= 0 ? 'high' : agDays <= 7 ? 'warn' : 'info',
            suggestedExamType: ex.tipo,
          });
        }
      }

      if (ex.dataVencimento) {
        const vDays = diffDaysFromToday(ex.dataVencimento);
        if (vDays !== null && vDays <= 90) {
          const item: HrAlertItem = {
            id: `exm_${ex.id}`,
            employeeId: ex.employeeId,
            employeeNome: empNome,
            categoria: 'exame',
            titulo: `${empNome} · ${HR_EXAM_TYPE_LABELS[ex.tipo]}`,
            detail:
              vDays < 0
                ? `Vencido há ${Math.abs(vDays)} dia(s) (${formatDateBR(ex.dataVencimento)})`
                : vDays === 0
                  ? `Vence hoje (${formatDateBR(ex.dataVencimento)})`
                  : `Renovação prevista em ${vDays} dia(s) (${formatDateBR(ex.dataVencimento)})`,
            dataAlvo: ex.dataVencimento,
            days: vDays,
            severity: vDays <= 0 ? 'high' : vDays <= 30 ? 'warn' : 'info',
            suggestedExamType: ex.tipo,
          };
          schedule90.push(item);
          if (vDays <= 30) alerts.push(item);
        }
      }
    }

    const activeLeaves = hrMedicalLeaves.filter((l) => l.status === 'ativo');
    for (const lv of activeLeaves) {
      if (lv.diasAfastamento >= 15) {
        const empNome = employeeMap.get(lv.employeeId)?.nome || lv.employeeNome || 'Colaborador';
        const endDays = diffDaysFromToday(lv.dataFim) ?? 0;
        alerts.push({
          id: `ret_${lv.id}`,
          employeeId: lv.employeeId,
          employeeNome: empNome,
          categoria: 'retorno',
          titulo: `${empNome} · Afastamento >= 15 dias`,
          detail: `Afastado ${lv.diasAfastamento}d (${formatDateBR(lv.dataInicio)} a ${formatDateBR(lv.dataFim)}) — requer ASO de retorno`,
          dataAlvo: lv.dataFim,
          days: endDays,
          severity: endDays <= 3 ? 'high' : 'warn',
          suggestedExamType: 'retorno_trabalho',
        });
      }
    }

    alerts.sort((a, b) => a.days - b.days);
    schedule90.sort((a, b) => a.days - b.days);

    // Compliance %: active employees with no overdue critical items
    const overdueEmployeeIds = new Set(alerts.filter((a) => a.days < 0).map((a) => a.employeeId));
    const emDiaCount = Math.max(0, activeEmployees.length - overdueEmployeeIds.size);
    const compliancePct =
      activeEmployees.length > 0 ? Math.round((emDiaCount / activeEmployees.length) * 100) : 100;

    const monthPrefix = todayISO().slice(0, 7);
    const monthExamCost = hrExams
      .filter((x) => x.dataRealizacao.startsWith(monthPrefix) && x.status !== 'cancelado')
      .reduce((acc, x) => acc + (x.custo || 0), 0);
    const aptosCount = Array.from(latestExamByEmpType.values()).filter((x) => x.resultado === 'apto').length;
    const restricaoCount = Array.from(latestExamByEmpType.values()).filter(
      (x) => x.resultado === 'apto_restricoes' || x.resultado === 'inapto_temporario'
    ).length;

    return {
      activeCount: activeEmployees.length,
      driversCount,
      afastadosCount,
      compliancePct,
      criticalCount: alerts.filter((a) => a.days <= 30).length,
      overdueCount: alerts.filter((a) => a.days < 0).length,
      activeLeavesCount: activeLeaves.length,
      monthExamCost,
      aptosCount,
      restricaoCount,
      alerts,
      schedule90,
      activeLeaves,
      latestExamByEmpType,
    };
  }, [hrEmployees, hrExams, hrMedicalLeaves, employeeMap]);

  // Charts data
  const examTypeChart = useMemo(() => {
    const counts = new Map<HrExamType, { Realizados: number; Agendados: number }>();
    for (const ex of hrExams) {
      if (ex.status === 'cancelado') continue;
      const cur = counts.get(ex.tipo) || { Realizados: 0, Agendados: 0 };
      if (ex.status === 'realizado') cur.Realizados += 1;
      else cur.Agendados += 1;
      counts.set(ex.tipo, cur);
    }
    return Array.from(counts.entries())
      .map(([tipo, val]) => ({
        name: HR_EXAM_TYPE_LABELS[tipo].split(' ')[0],
        ...val,
      }))
      .slice(0, 8);
  }, [hrExams]);

  const sixMonthExamSeries = useMemo(() => {
    return getLastSixMonths().map(({ key, label }) => {
      const monthExams = hrExams.filter((x) => x.dataRealizacao.startsWith(key) && x.status !== 'cancelado');
      const custo = monthExams.reduce((acc, x) => acc + (x.custo || 0), 0);
      return {
        mes: label,
        Exames: monthExams.length,
        Investimento: Number(custo.toFixed(2)),
      };
    });
  }, [hrExams]);

  // Filtered lists
  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return hrEmployees.filter((emp) => {
      if (empSectorFilter !== 'todos' && emp.setor !== empSectorFilter) return false;
      if (empStatusFilter !== 'todos' && emp.status !== empStatusFilter) return false;
      if (!q) return true;
      return `${emp.nome} ${emp.matricula || ''} ${emp.cargo} ${emp.cpf || ''} ${emp.cnhNumero || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [hrEmployees, empSearch, empSectorFilter, empStatusFilter]);

  const filteredExams = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    return hrExams.filter((ex) => {
      if (examEmpFilter !== 'todos' && ex.employeeId !== examEmpFilter) return false;
      if (examTypeFilter !== 'todos' && ex.tipo !== examTypeFilter) return false;
      if (examStatusFilter === 'a_vencer') {
        const d = diffDaysFromToday(ex.dataVencimento);
        if (d === null || d > 30) return false;
      } else if (examStatusFilter !== 'todos' && ex.status !== examStatusFilter) {
        return false;
      }
      if (!q) return true;
      const empName = employeeMap.get(ex.employeeId)?.nome || ex.employeeNome || '';
      return `${empName} ${ex.descricao} ${HR_EXAM_TYPE_LABELS[ex.tipo]} ${ex.clinicaMedico || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [hrExams, examEmpFilter, examTypeFilter, examStatusFilter, examSearch, employeeMap]);

  const filteredLeaves = useMemo(() => {
    const q = leaveSearch.trim().toLowerCase();
    return hrMedicalLeaves.filter((lv) => {
      if (leaveStatusFilter !== 'todos' && lv.status !== leaveStatusFilter) return false;
      if (!q) return true;
      const empName = employeeMap.get(lv.employeeId)?.nome || lv.employeeNome || '';
      return `${empName} ${HR_LEAVE_TYPE_LABELS[lv.tipo]} ${lv.medicoClinica || ''} ${lv.cidGrupo || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [hrMedicalLeaves, leaveStatusFilter, leaveSearch, employeeMap]);

  // Handlers
  const handleSubmitEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (empForm.nome.trim().length < 2 || empForm.cargo.trim().length < 2) {
      showToast('Preencha nome completo e cargo.', 'error');
      return;
    }
    setSavingEmp(true);
    try {
      await saveHrEmployee(
        {
          nome: empForm.nome.trim(),
          cargo: empForm.cargo.trim(),
          setor: empForm.setor,
          dataAdmissao: empForm.dataAdmissao,
          status: empForm.status,
          tipoSanguineo: empForm.tipoSanguineo,
          ...(empForm.matricula.trim() ? { matricula: empForm.matricula.trim() } : {}),
          ...(empForm.cpf.trim() ? { cpf: empForm.cpf.trim() } : {}),
          ...(empForm.dataNascimento ? { dataNascimento: empForm.dataNascimento } : {}),
          ...(empForm.telefone.trim() ? { telefone: empForm.telefone.trim() } : {}),
          ...(empForm.contatoEmergencia.trim() ? { contatoEmergencia: empForm.contatoEmergencia.trim() } : {}),
          ...(empForm.alergiasCondicoes.trim() ? { alergiasCondicoes: empForm.alergiasCondicoes.trim() } : {}),
          ...(empForm.cnhNumero.trim() ? { cnhNumero: empForm.cnhNumero.trim() } : {}),
          ...(empForm.cnhCategoria.trim() ? { cnhCategoria: empForm.cnhCategoria.trim().toUpperCase() } : {}),
          ...(empForm.cnhValidade ? { cnhValidade: empForm.cnhValidade } : {}),
          ...(empForm.toxicologicoValidade ? { toxicologicoValidade: empForm.toxicologicoValidade } : {}),
          ...(empForm.observacoes.trim() ? { observacoes: empForm.observacoes.trim() } : {}),
        },
        editingEmp?.id
      );
      setEmpModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar colaborador.', 'error');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleSubmitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examForm.employeeId) {
      showToast('Selecione o colaborador.', 'error');
      return;
    }
    if (examForm.descricao.trim().length < 2) {
      showToast('Informe a descrição do exame.', 'error');
      return;
    }
    const custoNum = examForm.custo !== '' ? Number(examForm.custo) : undefined;
    if (custoNum !== undefined && (!Number.isFinite(custoNum) || custoNum < 0)) {
      showToast('Informe um custo válido.', 'error');
      return;
    }
    setSavingExam(true);
    try {
      await saveHrExam(
        {
          employeeId: examForm.employeeId,
          employeeNome: employeeMap.get(examForm.employeeId)?.nome,
          tipo: examForm.tipo,
          descricao: examForm.descricao.trim(),
          dataRealizacao: examForm.dataRealizacao,
          resultado: examForm.resultado,
          status: examForm.status,
          origem: editingExam?.origem || 'web',
          ...(examForm.dataVencimento ? { dataVencimento: examForm.dataVencimento } : {}),
          ...(examForm.clinicaMedico.trim() ? { clinicaMedico: examForm.clinicaMedico.trim() } : {}),
          ...(examForm.crmMedico.trim() ? { crmMedico: examForm.crmMedico.trim() } : {}),
          ...(examForm.restricoesObservacoes.trim()
            ? { restricoesObservacoes: examForm.restricoesObservacoes.trim() }
            : {}),
          ...(custoNum !== undefined ? { custo: custoNum } : {}),
        },
        editingExam?.id
      );
      setExamModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar exame.', 'error');
    } finally {
      setSavingExam(false);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.employeeId) {
      showToast('Selecione o colaborador.', 'error');
      return;
    }
    if (leaveForm.dataFim < leaveForm.dataInicio) {
      showToast('A data final não pode ser anterior à data de início.', 'error');
      return;
    }
    setSavingLeave(true);
    try {
      await saveHrMedicalLeave(
        {
          employeeId: leaveForm.employeeId,
          employeeNome: employeeMap.get(leaveForm.employeeId)?.nome,
          tipo: leaveForm.tipo,
          dataInicio: leaveForm.dataInicio,
          dataFim: leaveForm.dataFim,
          diasAfastamento: Math.max(1, Number(leaveForm.diasAfastamento) || 1),
          status: leaveForm.status,
          ...(leaveForm.cidGrupo.trim() ? { cidGrupo: leaveForm.cidGrupo.trim() } : {}),
          ...(leaveForm.medicoClinica.trim() ? { medicoClinica: leaveForm.medicoClinica.trim() } : {}),
          ...(leaveForm.observacoes.trim() ? { observacoes: leaveForm.observacoes.trim() } : {}),
        },
        editingLeave?.id
      );
      setLeaveModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar atestado.', 'error');
    } finally {
      setSavingLeave(false);
    }
  };

  const handleQuickMarkExamDone = async (ex: HrExam) => {
    try {
      await saveHrExam(
        {
          employeeId: ex.employeeId,
          employeeNome: ex.employeeNome,
          tipo: ex.tipo,
          descricao: ex.descricao,
          dataRealizacao: ex.dataRealizacao,
          dataVencimento: ex.dataVencimento || defaultExpiryForExam(ex.tipo, ex.dataRealizacao),
          clinicaMedico: ex.clinicaMedico,
          crmMedico: ex.crmMedico,
          resultado: ex.resultado === 'pendente' ? 'apto' : ex.resultado,
          restricoesObservacoes: ex.restricoesObservacoes,
          status: 'realizado',
          custo: ex.custo,
          origem: ex.origem,
        },
        ex.id
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao concluir exame.', 'error');
    }
  };

  const handleCloseLeave = async (lv: HrMedicalLeave) => {
    try {
      await saveHrMedicalLeave(
        {
          employeeId: lv.employeeId,
          employeeNome: lv.employeeNome,
          tipo: lv.tipo,
          dataInicio: lv.dataInicio,
          dataFim: lv.dataFim,
          diasAfastamento: lv.diasAfastamento,
          cidGrupo: lv.cidGrupo,
          medicoClinica: lv.medicoClinica,
          status: 'encerrado',
          observacoes: lv.observacoes,
        },
        lv.id
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao encerrar afastamento.', 'error');
    }
  };

  const handleExportEmployees = () => {
    exportToCsv(
      `rh-colaboradores-${todayISO()}.csv`,
      ['Nome', 'Matrícula', 'Cargo', 'Setor', 'Admissão', 'Status', 'CNH Cat.', 'Val. CNH', 'Val. Toxicológico', 'Tipo Sanguíneo'],
      filteredEmployees.map((e) => [
        e.nome,
        e.matricula || '',
        e.cargo,
        HR_SECTOR_LABELS[e.setor],
        e.dataAdmissao,
        HR_EMPLOYEE_STATUS_LABELS[e.status],
        e.cnhCategoria || '',
        e.cnhValidade || '',
        e.toxicologicoValidade || '',
        e.tipoSanguineo || '',
      ])
    );
  };

  const handleExportExams = () => {
    exportToCsv(
      `rh-exames-pcmso-${todayISO()}.csv`,
      ['Colaborador', 'Tipo', 'Descrição', 'Data', 'Vencimento', 'Status', 'Resultado', 'Clínica / Médico', 'CRM', 'Custo'],
      filteredExams.map((x) => [
        employeeMap.get(x.employeeId)?.nome || x.employeeNome || '',
        HR_EXAM_TYPE_LABELS[x.tipo],
        x.descricao,
        x.dataRealizacao,
        x.dataVencimento || '',
        HR_EXAM_STATUS_LABELS[x.status],
        HR_EXAM_RESULT_LABELS[x.resultado],
        x.clinicaMedico || '',
        x.crmMedico || '',
        x.custo !== undefined ? x.custo.toFixed(2) : '',
      ])
    );
  };

  const tabs: { id: HrViewTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'visao_geral', label: 'Painel de Saúde', icon: HeartPulse },
    { id: 'colaboradores', label: `Colaboradores (${hrEmployees.length})`, icon: Users },
    { id: 'exames', label: `Exames de Rotina (${hrExams.length})`, icon: Stethoscope },
    { id: 'atestados', label: `Atestados & Afastamentos (${hrMedicalLeaves.length})`, icon: FileWarning },
    { id: 'calendario', label: `Agenda 90 dias (${analytics.schedule90.length})`, icon: CalendarClock },
  ];

  const scheduleGroups = useMemo(() => {
    const overdue = analytics.schedule90.filter((s) => s.days < 0);
    const urgent15 = analytics.schedule90.filter((s) => s.days >= 0 && s.days <= 15);
    const next30 = analytics.schedule90.filter((s) => s.days > 15 && s.days <= 30);
    const next90 = analytics.schedule90.filter((s) => s.days > 30);
    return [
      { title: 'Vencidos / Atraso', tone: 'text-rose-300 border-rose-500/35', items: overdue },
      { title: 'Urgente · Próximos 15 dias', tone: 'text-amber-300 border-amber-500/35', items: urgent15 },
      { title: 'Atenção · 16 a 30 dias', tone: 'text-cyan-300 border-cyan-500/30', items: next30 },
      { title: 'Planejamento · 31 a 90 dias', tone: 'text-slate-300 border-cyan-500/20', items: next90 },
    ];
  }, [analytics.schedule90]);

  return (
    <div className="space-y-6">
      {/* KPI Command Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="hud-panel p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Efetivo ativo</span>
            <Users className="w-4 h-4 text-cyan-400/80" />
          </div>
          <p className="mt-2 font-scifi text-2xl font-semibold text-white tabular-nums">
            {analytics.activeCount}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {analytics.driversCount} motorista(s) · {analytics.afastadosCount} afastado(s)
          </p>
        </div>

        <div className="hud-panel p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Conformidade PCMSO</span>
            <ClipboardCheck className="w-4 h-4 text-emerald-400/80" />
          </div>
          <p
            className={`mt-2 font-scifi text-2xl font-semibold tabular-nums ${
              analytics.compliancePct >= 90
                ? 'text-emerald-400'
                : analytics.compliancePct >= 70
                  ? 'text-amber-300'
                  : 'text-rose-400'
            }`}
          >
            {analytics.compliancePct}%
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {analytics.aptosCount} aptos · {analytics.restricaoCount} com restrição/inapto
          </p>
        </div>

        <div className="hud-panel p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Vencimentos críticos (30d)</span>
            <AlertTriangle
              className={`w-4 h-4 ${analytics.criticalCount > 0 ? 'text-amber-400' : 'text-emerald-400/80'}`}
            />
          </div>
          <p
            className={`mt-2 font-scifi text-2xl font-semibold tabular-nums ${
              analytics.overdueCount > 0
                ? 'text-rose-400'
                : analytics.criticalCount > 0
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }`}
          >
            {analytics.criticalCount}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {analytics.overdueCount} vencido(s) · Exames, ASO e CNH/Tox.
          </p>
        </div>

        <div className="hud-panel p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Atestados ativos & Custo mês</span>
            <Stethoscope className="w-4 h-4 text-cyan-400/80" />
          </div>
          <p className="mt-2 font-scifi text-2xl font-semibold text-cyan-300 tabular-nums">
            {formatCurrency(analytics.monthExamCost)}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {analytics.activeLeavesCount} atestado(s)/licença(s) em curso
          </p>
        </div>
      </section>

      {/* Navegação por abas do RH */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Módulos de RH e Saúde"
          className="flex flex-wrap items-center gap-1.5 p-1 bg-[#10151D] border border-cyan-500/20 rounded-lg"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-2 px-3 py-2 min-h-[38px] rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selected
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 border border-transparent hover:text-white hover:bg-cyan-500/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateEmployee}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded border border-cyan-500/30 bg-[#141A23] text-xs font-medium text-cyan-200 hover:bg-cyan-500/15 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Colaborador
          </button>
          <button
            type="button"
            onClick={() => {
              if (hrEmployees.length === 0) {
                showToast('Cadastre um colaborador primeiro.', 'info');
                openCreateEmployee();
              } else {
                openCreateExam();
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded border border-cyan-500/30 bg-[#141A23] text-xs font-medium text-cyan-200 hover:bg-cyan-500/15 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Exame / ASO
          </button>
          <button
            type="button"
            onClick={() => {
              if (hrEmployees.length === 0) {
                showToast('Cadastre um colaborador primeiro.', 'info');
                openCreateEmployee();
              } else {
                openCreateLeave();
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded border border-cyan-500/30 bg-[#141A23] text-xs font-medium text-cyan-200 hover:bg-cyan-500/15 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Atestado
          </button>
        </div>
      </div>

      {/* ABA 1: VISÃO GERAL & SAÚDE */}
      {activeTab === 'visao_geral' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Radar de vencimentos & pendências */}
            <section className="hud-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-scifi text-base font-semibold text-white">
                    Alertas de exames, toxicológico e CNH
                  </h2>
                  <p className="text-xs text-slate-400">
                    Pendências vencidas ou com vencimento nos próximos 30 dias
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('calendario')}
                  className="text-xs font-medium text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Agenda 90d
                </button>
              </div>
              {analytics.alerts.length === 0 ? (
                <div className="p-8 text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-200">
                    {hrEmployees.length === 0
                      ? 'Nenhum colaborador cadastrado no RH ainda'
                      : 'Todos os exames e documentos ocupacionais estão em dia'}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {hrEmployees.length === 0
                      ? 'Cadastre motoristas, mecânicos e equipe administrativa para acompanhar ASOs e toxicológicos.'
                      : 'Nenhum vencimento crítico identificado para os próximos 30 dias.'}
                  </p>
                  {hrEmployees.length === 0 && (
                    <button
                      type="button"
                      onClick={openCreateEmployee}
                      className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      Cadastrar primeiro colaborador
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80 max-h-[420px] overflow-y-auto">
                  {analytics.alerts.map((al) => (
                    <div key={al.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[11px] font-mono font-semibold ${
                              al.severity === 'high' ? 'text-rose-400' : 'text-amber-300'
                            }`}
                          >
                            {al.severity === 'high' ? 'CRÍTICO' : 'ATENÇÃO'}
                          </span>
                          <span className="text-slate-600">·</span>
                          <p className="text-sm font-medium text-slate-100 truncate">{al.titulo}</p>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{al.detail}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openCreateExam(al.employeeId, al.suggestedExamType || 'periodico')}
                          className="px-3 py-1.5 rounded border border-cyan-400/40 bg-cyan-500/15 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 whitespace-nowrap cursor-pointer"
                        >
                          {al.categoria === 'retorno' ? 'Agendar Retorno' : 'Renovar exame'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Afastamentos e restrições em curso */}
            <section className="hud-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-scifi text-base font-semibold text-white">
                    Atestados e acompanhamentos ativos
                  </h2>
                  <p className="text-xs text-slate-400">
                    Colaboradores em licença médica, restrição ou acompanhamento de saúde
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('atestados')}
                  className="text-xs font-medium text-cyan-300 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Ver todos
                </button>
              </div>
              {analytics.activeLeaves.length === 0 ? (
                <div className="p-8 text-center">
                  <HeartPulse className="w-8 h-8 text-cyan-400/70 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-200">Nenhum afastamento ativo no momento</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Registre atestados médicos, acidentes de trabalho ou restrições temporárias aqui.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80 max-h-[420px] overflow-y-auto">
                  {analytics.activeLeaves.map((lv) => {
                    const empNome = employeeMap.get(lv.employeeId)?.nome || lv.employeeNome || 'Colaborador';
                    return (
                      <div key={lv.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-100 truncate">
                            {empNome} · <span className="text-cyan-300">{HR_LEAVE_TYPE_LABELS[lv.tipo]}</span>
                          </p>
                          <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                            {formatDateBR(lv.dataInicio)} até {formatDateBR(lv.dataFim)} · {lv.diasAfastamento} dia(s)
                            {lv.cidGrupo ? ` · Ref: ${lv.cidGrupo}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {lv.diasAfastamento >= 15 && (
                            <button
                              type="button"
                              onClick={() => openCreateExam(lv.employeeId, 'retorno_trabalho')}
                              className="px-2.5 py-1.5 rounded border border-amber-400/40 bg-amber-500/15 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                            >
                              ASO Retorno
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleCloseLeave(lv)}
                            className="px-2.5 py-1.5 rounded border border-emerald-400/40 bg-emerald-500/15 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                          >
                            Encerrar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Gráficos de saúde ocupacional */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <section className="hud-panel p-5">
              <h2 className="font-scifi text-base font-semibold text-white mb-1">
                Exames por modalidade (PCMSO)
              </h2>
              <p className="text-xs text-slate-400 mb-4">
                Volume de exames realizados e agendados por categoria ocupacional
              </p>
              {examTypeChart.length === 0 ? (
                <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                  Registre exames de rotina para visualizar a distribuição por modalidade.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={examTypeChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                        axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                        axisLine={false}
                        tickLine={false}
                        width={36}
                      />
                      <Tooltip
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
                      <Bar dataKey="Realizados" fill="#52B788" radius={[2, 2, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="Agendados" fill="#6B9BD1" radius={[2, 2, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="hud-panel p-5">
              <h2 className="font-scifi text-base font-semibold text-white mb-1">
                Exames e investimento em saúde (6 meses)
              </h2>
              <p className="text-xs text-slate-400 mb-4">
                Acompanhamento mensal de atendimentos ocupacionais e custo clínico
              </p>
              {sixMonthExamSeries.every((m) => m.Exames === 0) ? (
                <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                  Os indicadores mensais aparecerão conforme os exames forem lançados.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sixMonthExamSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="2 4" stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
                      <XAxis
                        dataKey="mes"
                        tick={{ fontSize: 11, fill: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
                        axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'JetBrains Mono, monospace' }}
                        axisLine={false}
                        tickLine={false}
                        width={54}
                      />
                      <Tooltip
                        formatter={(val: unknown, name: unknown) =>
                          name === 'Investimento' ? formatCurrency(Number(val || 0)) : `${val} exame(s)`
                        }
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
                      <Bar dataKey="Investimento" fill="#D9A45E" radius={[2, 2, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="Exames" fill="#89B4E3" radius={[2, 2, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ABA 2: COLABORADORES & PRONTUÁRIOS */}
      {activeTab === 'colaboradores' && (
        <section className="hud-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-cyan-500/20 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Buscar nome, matrícula, cargo, CNH..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-lg border border-cyan-500/25 text-xs"
                />
              </div>
              <select
                value={empSectorFilter}
                onChange={(e) => setEmpSectorFilter(e.target.value as 'todos' | HrSector)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
              >
                <option value="todos">Todos os setores</option>
                {(Object.keys(HR_SECTOR_LABELS) as HrSector[]).map((s) => (
                  <option key={s} value={s}>
                    {HR_SECTOR_LABELS[s]}
                  </option>
                ))}
              </select>
              <select
                value={empStatusFilter}
                onChange={(e) => setEmpStatusFilter(e.target.value as 'todos' | HrEmployeeStatus)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
              >
                <option value="todos">Todos os status</option>
                {(Object.keys(HR_EMPLOYEE_STATUS_LABELS) as HrEmployeeStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {HR_EMPLOYEE_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportEmployees}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV Colaboradores
            </button>
          </div>

          {filteredEmployees.length === 0 ? (
            <div className="p-10 text-center">
              <Users className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-200">Nenhum colaborador encontrado</p>
              <p className="text-xs text-slate-400 mt-1">
                Cadastre os colaboradores da garagem para gerenciar ASO, CNH e prontuário de saúde.
              </p>
              <button
                type="button"
                onClick={openCreateEmployee}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Cadastrar colaborador
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[880px]">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-xs font-medium text-slate-400">
                    <th className="py-3 px-4">Colaborador</th>
                    <th className="py-3 px-4">Cargo / Setor</th>
                    <th className="py-3 px-4">CNH / Toxicológico</th>
                    <th className="py-3 px-4">Último ASO / Aptidão</th>
                    <th className="py-3 px-4">Situação</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {filteredEmployees.map((emp) => {
                    const cnhTone = expiryTone(diffDaysFromToday(emp.cnhValidade));
                    const toxTone = expiryTone(diffDaysFromToday(emp.toxicologicoValidade));
                    const empExams = hrExams.filter((x) => x.employeeId === emp.id && x.status !== 'cancelado');
                    const latestExam = empExams[0];
                    const delKey = `emp_${emp.id}`;

                    return (
                      <tr key={emp.id} className="hover:bg-cyan-500/10">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setDossierEmp(emp)}
                            className="font-semibold text-slate-100 hover:text-cyan-300 text-left cursor-pointer"
                          >
                            {emp.nome}
                          </button>
                          <p className="text-xs text-slate-400 font-mono tabular-nums">
                            {emp.matricula ? `Mat. ${emp.matricula}` : 'Sem matrícula'}
                            {emp.tipoSanguineo && emp.tipoSanguineo !== 'nao_informado'
                              ? ` · Sangue ${emp.tipoSanguineo}`
                              : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-slate-200">{emp.cargo}</p>
                          <p className="text-xs text-slate-400">{HR_SECTOR_LABELS[emp.setor]}</p>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs">
                          <p className={cnhTone.cls}>
                            {emp.cnhCategoria ? `CNH ${emp.cnhCategoria}` : 'CNH —'} · {cnhTone.label}
                          </p>
                          <p className={`${toxTone.cls} mt-0.5`}>Tox.: {toxTone.label}</p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {latestExam ? (
                            <>
                              <p className="text-slate-200">{HR_EXAM_TYPE_LABELS[latestExam.tipo]}</p>
                              <p className="font-mono tabular-nums text-slate-400">
                                {formatDateBR(latestExam.dataRealizacao)} · {HR_EXAM_RESULT_LABELS[latestExam.resultado]}
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-500">Nenhum exame lançado</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono">
                          <span
                            className={
                              emp.status === 'ativo'
                                ? 'text-emerald-400'
                                : emp.status === 'afastado'
                                  ? 'text-rose-400'
                                  : emp.status === 'ferias'
                                    ? 'text-amber-300'
                                    : 'text-slate-500'
                            }
                          >
                            {HR_EMPLOYEE_STATUS_LABELS[emp.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setDossierEmp(emp)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                              title="Abrir prontuário médico"
                              aria-label="Abrir prontuário médico"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openCreateExam(emp.id, 'periodico')}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                              title="Registrar exame"
                              aria-label="Registrar exame"
                            >
                              <Stethoscope className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditEmployee(emp)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                              title="Editar ficha"
                              aria-label="Editar ficha"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {canDelete &&
                              (confirmDeleteKey === delKey ? (
                                <div className="inline-flex items-center gap-1 ml-1">
                                  <button
                                    type="button"
                                    onClick={() => void deleteHrEmployee(emp.id).then(() => setConfirmDeleteKey(null))}
                                    className="px-2 py-1 rounded bg-rose-500 text-white text-[11px] font-semibold hover:bg-rose-400 cursor-pointer"
                                  >
                                    Excluir
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(null)}
                                    className="px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
                                  >
                                    Não
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(delKey)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                  title="Excluir colaborador"
                                  aria-label="Excluir colaborador"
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
          )}
        </section>
      )}

      {/* ABA 3: EXAMES DE ROTINA & ASO */}
      {activeTab === 'exames' && (
        <section className="hud-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-cyan-500/20 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={examSearch}
                  onChange={(e) => setExamSearch(e.target.value)}
                  placeholder="Buscar colaborador, exame, clínica..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-lg border border-cyan-500/25 text-xs"
                />
              </div>
              <select
                value={examEmpFilter}
                onChange={(e) => setExamEmpFilter(e.target.value)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
              >
                <option value="todos">Todos colaboradores</option>
                {hrEmployees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
              <select
                value={examTypeFilter}
                onChange={(e) => setExamTypeFilter(e.target.value as 'todos' | HrExamType)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
              >
                <option value="todos">Todos os tipos</option>
                {(Object.keys(HR_EXAM_TYPE_LABELS) as HrExamType[]).map((t) => (
                  <option key={t} value={t}>
                    {HR_EXAM_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              <select
                value={examStatusFilter}
                onChange={(e) => setExamStatusFilter(e.target.value as 'todos' | HrExamStatus | 'a_vencer')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
              >
                <option value="todos">Todos os status</option>
                <option value="a_vencer">Vencidos ou vence em 30d</option>
                {(Object.keys(HR_EXAM_STATUS_LABELS) as HrExamStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {HR_EXAM_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportExams}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV Exames
            </button>
          </div>

          {filteredExams.length === 0 ? (
            <div className="p-10 text-center">
              <Stethoscope className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-200">Nenhum exame encontrado com os filtros atuais</p>
              <button
                type="button"
                onClick={() => openCreateExam()}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Registrar primeiro exame
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-[#10151D] border-b border-cyan-500/20 text-xs font-medium text-slate-400">
                    <th className="py-3 px-4">Colaborador</th>
                    <th className="py-3 px-4">Exame / Modalidade</th>
                    <th className="py-3 px-4">Data / Validade</th>
                    <th className="py-3 px-4">Resultado / Status</th>
                    <th className="py-3 px-4">Clínica / Médico</th>
                    <th className="py-3 px-4 text-right">Custo</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {filteredExams.map((ex) => {
                    const empName = employeeMap.get(ex.employeeId)?.nome || ex.employeeNome || 'Colaborador';
                    const expTone = expiryTone(diffDaysFromToday(ex.dataVencimento));
                    const delKey = `exm_${ex.id}`;

                    return (
                      <tr key={ex.id} className="hover:bg-cyan-500/10">
                        <td className="py-3 px-4 font-medium text-slate-100">{empName}</td>
                        <td className="py-3 px-4">
                          <p className="text-slate-100">{HR_EXAM_TYPE_LABELS[ex.tipo]}</p>
                          <p className="text-xs text-slate-400 truncate max-w-[240px]">{ex.descricao}</p>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs">
                          <p className="text-slate-200">{formatDateBR(ex.dataRealizacao)}</p>
                          <p className={`${expTone.cls} mt-0.5`}>
                            {ex.dataVencimento ? `${formatDateBR(ex.dataVencimento)} · ${expTone.label}` : 'Sem renovação'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p
                            className={`font-medium ${
                              ex.resultado === 'apto'
                                ? 'text-emerald-400'
                                : ex.resultado === 'apto_restricoes'
                                  ? 'text-amber-300'
                                  : ex.resultado === 'inapto_temporario'
                                    ? 'text-rose-400'
                                    : 'text-cyan-300'
                            }`}
                          >
                            {HR_EXAM_RESULT_LABELS[ex.resultado]}
                          </p>
                          <p className="font-mono text-slate-400 mt-0.5">{HR_EXAM_STATUS_LABELS[ex.status]}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-300">
                          <p className="truncate max-w-[180px]">{ex.clinicaMedico || '—'}</p>
                          {ex.crmMedico && <p className="font-mono text-slate-500">CRM {ex.crmMedico}</p>}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                          {ex.custo !== undefined ? formatCurrency(ex.custo) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            {ex.status === 'agendado' && (
                              <button
                                type="button"
                                onClick={() => void handleQuickMarkExamDone(ex)}
                                className="px-2 py-1 rounded border border-emerald-400/40 bg-emerald-500/15 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap"
                              >
                                Concluir
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditExam(ex)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                              aria-label="Editar exame"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {canDelete &&
                              (confirmDeleteKey === delKey ? (
                                <div className="inline-flex items-center gap-1 ml-1">
                                  <button
                                    type="button"
                                    onClick={() => void deleteHrExam(ex.id).then(() => setConfirmDeleteKey(null))}
                                    className="px-2 py-1 rounded bg-rose-500 text-white text-[11px] font-semibold hover:bg-rose-400 cursor-pointer"
                                  >
                                    Excluir
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(null)}
                                    className="px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
                                  >
                                    Não
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(delKey)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                  aria-label="Excluir exame"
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
          )}
        </section>
      )}

      {/* ABA 4: ATESTADOS & AFASTAMENTOS */}
      {activeTab === 'atestados' && (
        <section className="hud-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-cyan-500/20 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={leaveSearch}
                  onChange={(e) => setLeaveSearch(e.target.value)}
                  placeholder="Buscar colaborador, CID/grupo, médico..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-lg border border-cyan-500/25 text-xs"
                />
              </div>
              <select
                value={leaveStatusFilter}
                onChange={(e) => setLeaveStatusFilter(e.target.value as 'todos' | HrLeaveStatus)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs"
              >
                <option value="todos">Todos os status</option>
                <option value="ativo">Em curso (ativos)</option>
                <option value="encerrado">Encerrados</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => openCreateLeave()}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Registrar atestado
            </button>
          </div>

          {filteredLeaves.length === 0 ? (
            <div className="p-10 text-center">
              <FileWarning className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-200">Nenhum atestado ou afastamento registrado</p>
              <p className="text-xs text-slate-400 mt-1">
                Controle atestados, dias perdidos e necessidade de exame de retorno ao trabalho (NR-7).
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {filteredLeaves.map((lv) => {
                const empName = employeeMap.get(lv.employeeId)?.nome || lv.employeeNome || 'Colaborador';
                const delKey = `med_${lv.id}`;
                return (
                  <div key={lv.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        <span
                          className={
                            lv.status === 'ativo' ? 'text-amber-300 font-semibold' : 'text-emerald-400'
                          }
                        >
                          {lv.status === 'ativo' ? 'Em acompanhamento' : 'Encerrado'}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-cyan-300">{HR_LEAVE_TYPE_LABELS[lv.tipo]}</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-300 tabular-nums">{lv.diasAfastamento} dia(s)</span>
                        {lv.diasAfastamento >= 15 && (
                          <>
                            <span className="text-slate-600">·</span>
                            <span className="text-rose-300">Requer ASO de retorno</span>
                          </>
                        )}
                      </div>
                      <p className="font-semibold text-sm text-white">{empName}</p>
                      <p className="text-xs text-slate-400 font-mono tabular-nums">
                        Período: {formatDateBR(lv.dataInicio)} a {formatDateBR(lv.dataFim)}
                        {lv.medicoClinica ? ` · ${lv.medicoClinica}` : ''}
                        {lv.cidGrupo ? ` · Ref/CID: ${lv.cidGrupo}` : ''}
                      </p>
                      {lv.observacoes && <p className="text-xs text-slate-300 pt-0.5">{lv.observacoes}</p>}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {lv.diasAfastamento >= 15 && (
                        <button
                          type="button"
                          onClick={() => openCreateExam(lv.employeeId, 'retorno_trabalho')}
                          className="px-3 py-1.5 rounded border border-amber-400/40 bg-amber-500/15 text-xs font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                        >
                          Agendar Retorno
                        </button>
                      )}
                      {lv.status === 'ativo' && (
                        <button
                          type="button"
                          onClick={() => void handleCloseLeave(lv)}
                          className="px-3 py-1.5 rounded border border-emerald-400/40 bg-emerald-500/15 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                        >
                          Encerrar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditLeave(lv)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                        aria-label="Editar atestado"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {canDelete &&
                        (confirmDeleteKey === delKey ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void deleteHrMedicalLeave(lv.id).then(() => setConfirmDeleteKey(null))}
                              className="px-2 py-1 rounded bg-rose-500 text-white text-[11px] font-semibold hover:bg-rose-400 cursor-pointer"
                            >
                              Excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(delKey)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                            aria-label="Excluir atestado"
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
      )}

      {/* ABA 5: AGENDA DE VENCIMENTOS 90 DIAS */}
      {activeTab === 'calendario' && (
        <div className="space-y-4">
          {analytics.schedule90.length === 0 ? (
            <section className="hud-panel p-10 text-center">
              <Clock className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-200">
                Sem convocações pendentes nos próximos 90 dias
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Todos os exames agendados, ASOs, CNHs e toxicológicos com validade próxima aparecerão aqui.
              </p>
            </section>
          ) : (
            scheduleGroups
              .filter((g) => g.items.length > 0)
              .map((group) => (
                <section key={group.title} className="hud-panel overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-cyan-500/20 flex items-center justify-between gap-2">
                    <h2 className={`font-scifi text-sm font-semibold ${group.tone.split(' ')[0]}`}>
                      {group.title} ({group.items.length})
                    </h2>
                  </div>
                  <div className="divide-y divide-slate-800/80">
                    {group.items.map((item) => (
                      <div
                        key={item.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-100 truncate">{item.titulo}</p>
                          <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                            Data alvo: {formatDateBR(item.dataAlvo)} · {item.detail}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openCreateExam(item.employeeId, item.suggestedExamType || 'periodico')}
                          className="px-3 py-1.5 rounded border border-cyan-400/40 bg-cyan-500/15 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 whitespace-nowrap cursor-pointer self-start sm:self-auto"
                        >
                          Agendar / Renovar
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              ))
          )}
        </div>
      )}

      {/* MODAL CADASTRO / EDIÇÃO DE COLABORADOR */}
      <Modal
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmp ? 'Editar ficha do colaborador' : 'Cadastrar colaborador no RH'}
        subtitle="Dados funcionais, CNH D/E, toxicológico e informações médicas de emergência"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEmpModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-emp-form"
              disabled={savingEmp}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {savingEmp ? 'Salvando...' : editingEmp ? 'Salvar alterações' : 'Cadastrar colaborador'}
            </button>
          </>
        }
      >
        <form id="hr-emp-form" onSubmit={handleSubmitEmployee} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Nome completo *</label>
            <input
              required
              value={empForm.nome}
              onChange={(e) => setEmpForm({ ...empForm, nome: e.target.value })}
              placeholder="Ex: Marcos Antônio Pereira"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Cargo *</label>
            <input
              required
              value={empForm.cargo}
              onChange={(e) => setEmpForm({ ...empForm, cargo: e.target.value })}
              placeholder="Ex: Motorista, Mecânico, Lavador"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Setor *</label>
            <select
              value={empForm.setor}
              onChange={(e) => setEmpForm({ ...empForm, setor: e.target.value as HrSector })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {(Object.keys(HR_SECTOR_LABELS) as HrSector[]).map((s) => (
                <option key={s} value={s}>
                  {HR_SECTOR_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Matrícula</label>
            <input
              value={empForm.matricula}
              onChange={(e) => setEmpForm({ ...empForm, matricula: e.target.value })}
              placeholder="Ex: 0142"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">CPF</label>
            <input
              value={empForm.cpf}
              onChange={(e) => setEmpForm({ ...empForm, cpf: e.target.value })}
              placeholder="000.000.000-00"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Data de admissão *</label>
            <input
              type="date"
              required
              value={empForm.dataAdmissao}
              onChange={(e) => setEmpForm({ ...empForm, dataAdmissao: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Data de nascimento</label>
            <input
              type="date"
              value={empForm.dataNascimento}
              onChange={(e) => setEmpForm({ ...empForm, dataNascimento: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Telefone</label>
            <input
              value={empForm.telefone}
              onChange={(e) => setEmpForm({ ...empForm, telefone: e.target.value })}
              placeholder="(67) 99999-0000"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Situação funcional</label>
            <select
              value={empForm.status}
              onChange={(e) => setEmpForm({ ...empForm, status: e.target.value as HrEmployeeStatus })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {(Object.keys(HR_EMPLOYEE_STATUS_LABELS) as HrEmployeeStatus[]).map((st) => (
                <option key={st} value={st}>
                  {HR_EMPLOYEE_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">CNH (Categoria)</label>
            <input
              value={empForm.cnhCategoria}
              onChange={(e) => setEmpForm({ ...empForm, cnhCategoria: e.target.value })}
              placeholder="D, E, B ou N/A"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Validade da CNH</label>
            <input
              type="date"
              value={empForm.cnhValidade}
              onChange={(e) => setEmpForm({ ...empForm, cnhValidade: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Validade Exame Toxicológico</label>
            <input
              type="date"
              value={empForm.toxicologicoValidade}
              onChange={(e) => setEmpForm({ ...empForm, toxicologicoValidade: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Tipo sanguíneo</label>
            <select
              value={empForm.tipoSanguineo}
              onChange={(e) => setEmpForm({ ...empForm, tipoSanguineo: e.target.value as HrBloodType })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {BLOOD_TYPES.map((bt) => (
                <option key={bt} value={bt}>
                  {bt === 'nao_informado' ? 'Não informado' : bt}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Contato de emergência</label>
            <input
              value={empForm.contatoEmergencia}
              onChange={(e) => setEmpForm({ ...empForm, contatoEmergencia: e.target.value })}
              placeholder="Nome, parentesco e telefone para emergência"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Alergias, condições crônicas ou observações médicas
            </label>
            <textarea
              rows={2}
              value={empForm.alergiasCondicoes}
              onChange={(e) => setEmpForm({ ...empForm, alergiasCondicoes: e.target.value })}
              placeholder="Ex: Alergia a dipirona, hipertensão controlada, usa óculos para direção..."
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* MODAL CADASTRO / EDIÇÃO DE EXAME */}
      <Modal
        open={examModalOpen}
        onClose={() => setExamModalOpen(false)}
        title={editingExam ? 'Editar exame ocupacional' : 'Registrar / Agendar exame de saúde'}
        subtitle="A validade é sugerida automaticamente conforme o protocolo PCMSO / Toxicológico"
        footer={
          <>
            <button
              type="button"
              onClick={() => setExamModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-exam-form"
              disabled={savingExam}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {savingExam ? 'Salvando...' : editingExam ? 'Salvar alterações' : 'Salvar exame'}
            </button>
          </>
        }
      >
        <form id="hr-exam-form" onSubmit={handleSubmitExam} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Colaborador *</label>
            <select
              required
              disabled={Boolean(editingExam)}
              value={examForm.employeeId}
              onChange={(e) => setExamForm({ ...examForm, employeeId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="">Selecione...</option>
              {hrEmployees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome} · {e.cargo}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Tipo de exame *</label>
            <select
              value={examForm.tipo}
              onChange={(e) => {
                const novoTipo = e.target.value as HrExamType;
                setExamForm((prev) => ({
                  ...prev,
                  tipo: novoTipo,
                  descricao: HR_EXAM_TYPE_LABELS[novoTipo],
                  dataVencimento: editingExam ? prev.dataVencimento : defaultExpiryForExam(novoTipo, prev.dataRealizacao),
                }));
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {(Object.keys(HR_EXAM_TYPE_LABELS) as HrExamType[]).map((t) => (
                <option key={t} value={t}>
                  {HR_EXAM_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Status *</label>
            <select
              value={examForm.status}
              onChange={(e) => setExamForm({ ...examForm, status: e.target.value as HrExamStatus })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {(Object.keys(HR_EXAM_STATUS_LABELS) as HrExamStatus[]).map((s) => (
                <option key={s} value={s}>
                  {HR_EXAM_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Descrição / Procedimento *</label>
            <input
              required
              value={examForm.descricao}
              onChange={(e) => setExamForm({ ...examForm, descricao: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Data do exame *</label>
            <input
              type="date"
              required
              value={examForm.dataRealizacao}
              onChange={(e) => {
                const novaData = e.target.value;
                setExamForm((prev) => ({
                  ...prev,
                  dataRealizacao: novaData,
                  dataVencimento: editingExam ? prev.dataVencimento : defaultExpiryForExam(prev.tipo, novaData),
                }));
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Vencimento / Próxima renovação</label>
            <input
              type="date"
              value={examForm.dataVencimento}
              onChange={(e) => setExamForm({ ...examForm, dataVencimento: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Resultado / Parecer médico *</label>
            <select
              value={examForm.resultado}
              onChange={(e) => setExamForm({ ...examForm, resultado: e.target.value as HrExamResult })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {(Object.keys(HR_EXAM_RESULT_LABELS) as HrExamResult[]).map((r) => (
                <option key={r} value={r}>
                  {HR_EXAM_RESULT_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Custo do exame (R$)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={examForm.custo}
              onChange={(e) => setExamForm({ ...examForm, custo: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Clínica / Médico examinador</label>
            <input
              value={examForm.clinicaMedico}
              onChange={(e) => setExamForm({ ...examForm, clinicaMedico: e.target.value })}
              placeholder="Ex: Clínica MedTrab / Dr. João"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">CRM / Laboratório</label>
            <input
              value={examForm.crmMedico}
              onChange={(e) => setExamForm({ ...examForm, crmMedico: e.target.value })}
              placeholder="Ex: CRM-MS 1234"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Restrições ou observações clínicas
            </label>
            <textarea
              rows={2}
              value={examForm.restricoesObservacoes}
              onChange={(e) => setExamForm({ ...examForm, restricoesObservacoes: e.target.value })}
              placeholder="Ex: Uso obrigatório de lentes corretivas; evitar carregamento > 20kg"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* MODAL ATESTADO / AFASTAMENTO */}
      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title={editingLeave ? 'Editar registro de saúde' : 'Registrar atestado ou afastamento'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="hr-leave-form"
              disabled={savingLeave}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {savingLeave ? 'Salvando...' : editingLeave ? 'Salvar alterações' : 'Registrar atestado'}
            </button>
          </>
        }
      >
        <form id="hr-leave-form" onSubmit={handleSubmitLeave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Colaborador *</label>
            <select
              required
              disabled={Boolean(editingLeave)}
              value={leaveForm.employeeId}
              onChange={(e) => setLeaveForm({ ...leaveForm, employeeId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="">Selecione...</option>
              {hrEmployees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome} · {e.cargo}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Tipo *</label>
            <select
              value={leaveForm.tipo}
              onChange={(e) => setLeaveForm({ ...leaveForm, tipo: e.target.value as HrLeaveType })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              {(Object.keys(HR_LEAVE_TYPE_LABELS) as HrLeaveType[]).map((t) => (
                <option key={t} value={t}>
                  {HR_LEAVE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Status *</label>
            <select
              value={leaveForm.status}
              onChange={(e) => setLeaveForm({ ...leaveForm, status: e.target.value as HrLeaveStatus })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="ativo">Ativo / Em acompanhamento</option>
              <option value="encerrado">Encerrado</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Data de início *</label>
            <input
              type="date"
              required
              value={leaveForm.dataInicio}
              onChange={(e) => {
                const start = e.target.value;
                setLeaveForm((prev) => ({
                  ...prev,
                  dataInicio: start,
                  diasAfastamento: calcInclusiveDays(start, prev.dataFim),
                }));
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Data de término *</label>
            <input
              type="date"
              required
              value={leaveForm.dataFim}
              onChange={(e) => {
                const end = e.target.value;
                setLeaveForm((prev) => ({
                  ...prev,
                  dataFim: end,
                  diasAfastamento: calcInclusiveDays(prev.dataInicio, end),
                }));
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Dias de afastamento *</label>
            <input
              type="number"
              required
              min={1}
              max={3650}
              value={leaveForm.diasAfastamento}
              onChange={(e) => setLeaveForm({ ...leaveForm, diasAfastamento: Number(e.target.value) })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Grupo / CID (opcional)</label>
            <input
              value={leaveForm.cidGrupo}
              onChange={(e) => setLeaveForm({ ...leaveForm, cidGrupo: e.target.value })}
              placeholder="Ex: Ortopedia / Z00"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Médico / Unidade de saúde</label>
            <input
              value={leaveForm.medicoClinica}
              onChange={(e) => setLeaveForm({ ...leaveForm, medicoClinica: e.target.value })}
              placeholder="Nome da clínica, UPA ou médico"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Observações do RH</label>
            <textarea
              rows={2}
              value={leaveForm.observacoes}
              onChange={(e) => setLeaveForm({ ...leaveForm, observacoes: e.target.value })}
              placeholder="Orientações de escala, encaminhamento INSS ou retorno"
              className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* MODAL PRONTUÁRIO COMPLETO DO COLABORADOR */}
      <Modal
        open={Boolean(dossierEmp)}
        onClose={() => setDossierEmp(null)}
        title={dossierEmp ? `Prontuário de Saúde · ${dossierEmp.nome}` : 'Prontuário'}
        subtitle={dossierEmp ? `${dossierEmp.cargo} · ${HR_SECTOR_LABELS[dossierEmp.setor]}` : ''}
        footer={
          dossierEmp && (
            <>
              <button
                type="button"
                onClick={() => {
                  const emp = dossierEmp;
                  setDossierEmp(null);
                  openCreateExam(emp.id, 'periodico');
                }}
                className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-400/50 bg-cyan-500/15 text-sm font-medium text-cyan-100 hover:bg-cyan-500/25 cursor-pointer"
              >
                + Novo exame
              </button>
              <button
                type="button"
                onClick={() => {
                  const emp = dossierEmp;
                  setDossierEmp(null);
                  openCreateLeave(emp.id);
                }}
                className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-200 hover:bg-cyan-500/10 cursor-pointer"
              >
                + Atestado
              </button>
              <button
                type="button"
                onClick={() => setDossierEmp(null)}
                className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 cursor-pointer"
              >
                Fechar
              </button>
            </>
          )
        }
      >
        {dossierEmp && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-lg bg-[#10151D] border border-cyan-500/20">
              <div className="flex items-start gap-2.5">
                <IdCard className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-slate-400">Habilitação & Toxicológico</p>
                  <p className="text-xs font-mono text-slate-200 mt-0.5">
                    CNH {dossierEmp.cnhCategoria || '—'}{' '}
                    {dossierEmp.cnhValidade ? `· Venc. ${formatDateBR(dossierEmp.cnhValidade)}` : ''}
                  </p>
                  <p className="text-xs font-mono text-slate-300">
                    Toxicológico: {dossierEmp.toxicologicoValidade ? formatDateBR(dossierEmp.toxicologicoValidade) : 'Não informado'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Droplets className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-slate-400">Tipo Sanguíneo & Alergias</p>
                  <p className="text-xs font-mono text-slate-200 mt-0.5">
                    Tipo:{' '}
                    {dossierEmp.tipoSanguineo && dossierEmp.tipoSanguineo !== 'nao_informado'
                      ? dossierEmp.tipoSanguineo
                      : 'Não informado'}
                  </p>
                  <p className="text-xs text-slate-300">{dossierEmp.alergiasCondicoes || 'Sem alergias registradas'}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 sm:col-span-2">
                <Phone className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-slate-400">Contato & Emergência</p>
                  <p className="text-xs text-slate-200 mt-0.5">
                    Tel: {dossierEmp.telefone || '—'} · Emergência: {dossierEmp.contatoEmergencia || '—'}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="font-scifi text-sm font-semibold text-white mb-2 flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-cyan-400" />
                Histórico de exames ({hrExams.filter((x) => x.employeeId === dossierEmp.id).length})
              </h3>
              {hrExams.filter((x) => x.employeeId === dossierEmp.id).length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum exame lançado para este colaborador.</p>
              ) : (
                <div className="divide-y divide-slate-800 border border-cyan-500/20 rounded-lg overflow-hidden">
                  {hrExams
                    .filter((x) => x.employeeId === dossierEmp.id)
                    .map((x) => (
                      <div key={x.id} className="px-3.5 py-2.5 bg-[#10151D]/70 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-100">{HR_EXAM_TYPE_LABELS[x.tipo]}</p>
                          <p className="text-[11px] font-mono text-slate-400">
                            {formatDateBR(x.dataRealizacao)}
                            {x.dataVencimento ? ` · Vence ${formatDateBR(x.dataVencimento)}` : ''}
                            {x.clinicaMedico ? ` · ${x.clinicaMedico}` : ''}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-cyan-200 shrink-0">
                          {HR_EXAM_RESULT_LABELS[x.resultado]}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-scifi text-sm font-semibold text-white mb-2 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                Atestados e afastamentos ({hrMedicalLeaves.filter((l) => l.employeeId === dossierEmp.id).length})
              </h3>
              {hrMedicalLeaves.filter((l) => l.employeeId === dossierEmp.id).length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum atestado registrado para este colaborador.</p>
              ) : (
                <div className="divide-y divide-slate-800 border border-cyan-500/20 rounded-lg overflow-hidden">
                  {hrMedicalLeaves
                    .filter((l) => l.employeeId === dossierEmp.id)
                    .map((l) => (
                      <div key={l.id} className="px-3.5 py-2.5 bg-[#10151D]/70 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-100">{HR_LEAVE_TYPE_LABELS[l.tipo]}</p>
                          <p className="text-[11px] font-mono text-slate-400">
                            {formatDateBR(l.dataInicio)} a {formatDateBR(l.dataFim)} ({l.diasAfastamento}d)
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-mono shrink-0 ${
                            l.status === 'ativo' ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          {l.status === 'ativo' ? 'Ativo' : 'Encerrado'}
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
