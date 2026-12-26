export type UserRole = 'admin_ti' | 'gestor' | 'rh' | 'gestor_frota' | 'mecanico';

export type BusStatus = 'ativo' | 'manutencao' | 'inativo';

export type MaintenanceType =
  | 'preventiva'
  | 'corretiva'
  | 'pneu'
  | 'eletrica'
  | 'revisao'
  | 'funilaria';

export type MaintenanceStatus = 'agendada' | 'em_andamento' | 'concluida';

export type FinancialType = 'entrada_passagem' | 'entrada_contrato' | 'despesa_extra';

export type FinancialStatus = 'confirmado' | 'pendente';

export type RecordOrigin = 'web' | 'planilha' | 'api_openbot' | 'android';

export type ApiScope =
  | 'fleet:read'
  | 'fleet:write'
  | 'lines:read'
  | 'fuel:read'
  | 'fuel:write'
  | 'mileage:read'
  | 'mileage:write'
  | 'maintenance:read'
  | 'maintenance:write'
  | 'finance:read'
  | 'messages:read'
  | 'messages:write'
  | 'crm:read'
  | 'crm:write';

export const ALL_API_SCOPES: { scope: ApiScope; label: string; group: string }[] = [
  { scope: 'fleet:read', label: 'Consultar ônibus e KM atual', group: 'Frota' },
  { scope: 'fleet:write', label: 'Cadastrar e atualizar ônibus', group: 'Frota' },
  { scope: 'lines:read', label: 'Consultar linhas e alocações', group: 'Linhas' },
  { scope: 'fuel:read', label: 'Consultar abastecimentos e médias', group: 'Abastecimentos' },
  { scope: 'fuel:write', label: 'Registrar novos abastecimentos', group: 'Abastecimentos' },
  { scope: 'mileage:read', label: 'Consultar histórico de KM', group: 'Quilometragem' },
  { scope: 'mileage:write', label: 'Registrar leitura de odômetro', group: 'Quilometragem' },
  { scope: 'maintenance:read', label: 'Consultar manutenções', group: 'Manutenção' },
  { scope: 'maintenance:write', label: 'Registrar e atualizar manutenções', group: 'Manutenção' },
  { scope: 'finance:read', label: 'Consultar resumo financeiro', group: 'Financeiro' },
  { scope: 'messages:read', label: 'Ler mensagens enviadas ao agente / canal geral', group: 'Mensagens' },
  { scope: 'messages:write', label: 'Enviar mensagens para usuários e agentes', group: 'Mensagens' },
  { scope: 'crm:read', label: 'Consultar fila CRM, contatos, processos e cobranças', group: 'OpenBot CRM' },
  { scope: 'crm:write', label: 'Criar rascunhos, tarefas, respostas e auditorias CRM', group: 'OpenBot CRM' },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin_ti: 'Admin de T.I',
  gestor: 'Gestor',
  rh: 'Recursos Humanos',
  gestor_frota: 'Gestor de Frota',
  mecanico: 'Mecânico',
};

export const BUS_STATUS_LABELS: Record<BusStatus, string> = {
  ativo: 'Em operação',
  manutencao: 'Em manutenção',
  inativo: 'Parado / Inativo',
};

export const MAINTENANCE_TYPE_LABELS: Record<MaintenanceType, string> = {
  preventiva: 'Preventiva',
  corretiva: 'Corretiva',
  pneu: 'Pneus / Alinhamento',
  eletrica: 'Elétrica',
  revisao: 'Revisão geral',
  funilaria: 'Funilaria / Pintura',
};

export const MAINTENANCE_STATUS_LABELS: Record<MaintenanceStatus, string> = {
  agendada: 'Agendada',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
};

export const FINANCIAL_TYPE_LABELS: Record<FinancialType, string> = {
  entrada_passagem: 'Passagens',
  entrada_contrato: 'Contratos',
  despesa_extra: 'Despesa extra',
};

export interface UserProfile {
  uid: string;
  nome: string;
  email?: string;
  username?: string;
  authType?: 'firebase' | 'local';
  role: UserRole;
  ativo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LocalUserPublic {
  uid: string;
  nome: string;
  username: string;
  role: UserRole;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BusLine {
  id: string;
  codigo: string;
  nome: string;
  origem: string;
  destino: string;
  distanciaKm: number;
  horarios?: string;
  ativa: boolean;
  observacoes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Bus {
  id: string;
  prefixo: string;
  placa: string;
  marca: string;
  modelo: string;
  ano: number;
  capacidade: number;
  chassi?: string;
  kmAtual: number;
  status: BusStatus;
  linhaId?: string;
  observacoes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FuelLog {
  id: string;
  busId: string;
  busPrefixo?: string;
  data: string; // YYYY-MM-DD
  kmAnterior: number;
  kmAtual: number;
  litros: number;
  valorTotal: number;
  valorLitro: number;
  tanqueCheio: boolean;
  posto?: string;
  motorista?: string;
  consumoKmL?: number;
  observacoes?: string;
  origem: RecordOrigin;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MileageLog {
  id: string;
  busId: string;
  busPrefixo?: string;
  data: string; // YYYY-MM-DD
  kmAnterior: number;
  kmAtual: number;
  kmPercorrido: number;
  linhaId?: string;
  motorista?: string;
  observacoes?: string;
  origem: RecordOrigin;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Maintenance {
  id: string;
  busId: string;
  busPrefixo?: string;
  data: string; // YYYY-MM-DD
  tipo: MaintenanceType;
  descricao: string;
  pecas?: string;
  fornecedorOficina?: string;
  kmNoServico: number;
  valor: number;
  status: MaintenanceStatus;
  proximaRevisaoKm?: number;
  proximaRevisaoData?: string;
  origem: RecordOrigin;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FinancialEntry {
  id: string;
  tipo: FinancialType;
  categoria: string;
  descricao: string;
  busId?: string;
  linhaId?: string;
  data: string; // YYYY-MM-DD
  valor: number;
  origemReferencia?: string;
  status: FinancialStatus;
  origem: RecordOrigin;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApiKeyInfo {
  id: string;
  nome: string;
  prefixo: string;
  scopes: ApiScope[];
  ativo: boolean;
  criadoPor: string;
  criadoEm: string;
  ultimoUsoEm: string | null;
  expiraEm: string | null;
}

export interface ApiAuditLog {
  id: string;
  keyId: string;
  keyNome: string;
  metodo: string;
  endpoint: string;
  statusHttp: number;
  ipOrigem: string;
  timestamp: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderType: 'user' | 'agent';
  senderRole?: string;
  recipientId: string;
  recipientName: string;
  recipientType: 'user' | 'agent' | 'channel';
  body: string;
  createdAtIso: string;
  origem: 'web' | 'api_openbot' | 'android';
  createdBy: string;
  createdAt?: unknown;
}

export interface ChatParticipant {
  id: string;
  name: string;
  type: 'user' | 'agent' | 'channel';
  subtitle: string;
}

export type TicketType = 'melhoria' | 'bug';

export type TicketPriority = 'baixa' | 'media' | 'alta' | 'critica';

export type TicketStatus = 'aberto' | 'em_analise' | 'em_desenvolvimento' | 'resolvido' | 'recusado';

export type TicketModule =
  | 'dashboards'
  | 'frota_config'
  | 'financeiro'
  | 'rh'
  | 'comunicacao'
  | 'ti_sistema'
  | 'usuarios'
  | 'status_sistema'
  | 'geral';

export const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  melhoria: 'Melhoria',
  bug: 'Bug / Erro',
};

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  critica: 'Crítica',
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  aberto: 'Aberto',
  em_analise: 'Em análise',
  em_desenvolvimento: 'Em desenvolvimento',
  resolvido: 'Resolvido',
  recusado: 'Recusado',
};

export const TICKET_MODULE_LABELS: Record<TicketModule, string> = {
  dashboards: 'Dashboards',
  frota_config: 'Configuração da Frota',
  financeiro: 'Financeiro',
  rh: 'RH & Saúde',
  comunicacao: 'Comunicação e Chat',
  ti_sistema: 'T.I, Agentes e Sistema',
  usuarios: 'Cadastro de Usuários',
  status_sistema: 'Status do Sistema',
  geral: 'Geral / Outro',
};

export interface ImprovementTicket {
  id: string;
  tipo: TicketType;
  titulo: string;
  descricao: string;
  modulo: TicketModule;
  prioridade: TicketPriority;
  status: TicketStatus;
  autorUid: string;
  autorNome: string;
  autorRole?: string;
  respostaAdmin?: string;
  respondidoPor?: string;
  createdAtIso: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// RH & Saúde Ocupacional (PCMSO / Exames de Rotina / Atestados)
// ---------------------------------------------------------------------------
export type HrEmployeeStatus = 'ativo' | 'ferias' | 'afastado' | 'desligado';

export type HrSector = 'operacao' | 'manutencao' | 'administracao' | 'rh' | 'ti';

export type HrBloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'nao_informado';

export type HrExamType =
  | 'admissional'
  | 'periodico'
  | 'toxicologico'
  | 'audiometria'
  | 'acuidade_visual'
  | 'eletrocardiograma'
  | 'glicemia_hemograma'
  | 'retorno_trabalho'
  | 'mudanca_funcao'
  | 'demissional'
  | 'vacina';

export type HrExamResult = 'apto' | 'apto_restricoes' | 'inapto_temporario' | 'pendente';

export type HrExamStatus = 'agendado' | 'realizado' | 'vencido' | 'cancelado';

export type HrLeaveType =
  | 'atestado_medico'
  | 'acidente_trabalho'
  | 'licenca_medica'
  | 'acompanhamento_cronico'
  | 'restricao_temporaria';

export type HrLeaveStatus = 'ativo' | 'encerrado';

export type HrViewTab = 'visao_geral' | 'colaboradores' | 'exames' | 'atestados' | 'calendario';

export const HR_EMPLOYEE_STATUS_LABELS: Record<HrEmployeeStatus, string> = {
  ativo: 'Ativo',
  ferias: 'Em férias',
  afastado: 'Afastado (INSS/Médico)',
  desligado: 'Desligado',
};

export const HR_SECTOR_LABELS: Record<HrSector, string> = {
  operacao: 'Operação / Linhas',
  manutencao: 'Manutenção / Garagem',
  administracao: 'Administração',
  rh: 'RH & Saúde',
  ti: 'Tecnologia da Informação',
};

export const HR_EXAM_TYPE_LABELS: Record<HrExamType, string> = {
  admissional: 'Admissional (ASO)',
  periodico: 'Periódico Anual (ASO)',
  toxicologico: 'Toxicológico (CNH D/E)',
  audiometria: 'Audiometria Ocupacional',
  acuidade_visual: 'Acuidade Visual / Oftalmológico',
  eletrocardiograma: 'Eletrocardiograma (ECG)',
  glicemia_hemograma: 'Glicemia & Hemograma',
  retorno_trabalho: 'Retorno ao Trabalho',
  mudanca_funcao: 'Mudança de Risco / Função',
  demissional: 'Demissional (ASO)',
  vacina: 'Vacinação / Imunização',
};

export const HR_EXAM_RESULT_LABELS: Record<HrExamResult, string> = {
  apto: 'Apto sem restrições',
  apto_restricoes: 'Apto com restrições',
  inapto_temporario: 'Inapto temporário',
  pendente: 'Aguardando resultado',
};

export const HR_EXAM_STATUS_LABELS: Record<HrExamStatus, string> = {
  agendado: 'Agendado',
  realizado: 'Realizado',
  vencido: 'Vencido',
  cancelado: 'Cancelado',
};

export const HR_LEAVE_TYPE_LABELS: Record<HrLeaveType, string> = {
  atestado_medico: 'Atestado médico',
  acidente_trabalho: 'Acidente de trabalho (CAT)',
  licenca_medica: 'Licença médica / INSS',
  acompanhamento_cronico: 'Acompanhamento de saúde',
  restricao_temporaria: 'Restrição / Readaptação',
};

export interface HrEmployee {
  id: string;
  nome: string;
  matricula?: string;
  cpf?: string;
  cargo: string;
  setor: HrSector;
  dataAdmissao: string; // YYYY-MM-DD
  dataNascimento?: string; // YYYY-MM-DD
  telefone?: string;
  contatoEmergencia?: string;
  tipoSanguineo?: HrBloodType;
  alergiasCondicoes?: string;
  cnhNumero?: string;
  cnhCategoria?: string;
  cnhValidade?: string; // YYYY-MM-DD
  toxicologicoValidade?: string; // YYYY-MM-DD
  status: HrEmployeeStatus;
  usuarioVinculadoUid?: string;
  observacoes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HrExam {
  id: string;
  employeeId: string;
  employeeNome?: string;
  tipo: HrExamType;
  descricao: string;
  dataRealizacao: string; // YYYY-MM-DD
  dataVencimento?: string; // YYYY-MM-DD
  clinicaMedico?: string;
  crmMedico?: string;
  resultado: HrExamResult;
  restricoesObservacoes?: string;
  status: HrExamStatus;
  custo?: number;
  origem: RecordOrigin;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HrMedicalLeave {
  id: string;
  employeeId: string;
  employeeNome?: string;
  tipo: HrLeaveType;
  dataInicio: string; // YYYY-MM-DD
  dataFim: string; // YYYY-MM-DD
  diasAfastamento: number;
  cidGrupo?: string;
  medicoClinica?: string;
  status: HrLeaveStatus;
  observacoes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FleetHubTab = 'onibus' | 'linhas' | 'abastecimentos' | 'manutencoes' | 'importar';

export type TiSystemTab = 'api' | 'crm' | 'regras';

export type NavSection =
  | 'dashboards'
  | 'relatorios'
  | 'frota_config'
  | 'financeiro'
  | 'rh'
  | 'comunicacao'
  | 'ti_sistema'
  | 'usuarios'
  | 'status_sistema'
  | 'melhorias';
