export type UserRole = 'admin_ti' | 'gestor' | 'gestor_frota' | 'mecanico';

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
  email: string;
  role: UserRole;
  ativo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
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

export type NavSection =
  | 'dashboard'
  | 'frota'
  | 'linhas'
  | 'abastecimentos'
  | 'manutencoes'
  | 'financeiro'
  | 'mensagens'
  | 'crm'
  | 'api'
  | 'importar'
  | 'usuarios';
