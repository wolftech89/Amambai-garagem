export type CrmChannel = 'whatsapp' | 'telegram' | 'instagram' | 'site';
export type CrmSentiment = 'positivo' | 'neutro' | 'atencao' | 'irritado';
export type CrmTemperature = 'quente' | 'morno' | 'frio';
export type CrmProcessStage =
  | 'novo'
  | 'qualificacao'
  | 'proposta'
  | 'aguardando_pagamento'
  | 'em_execucao'
  | 'concluido'
  | 'cancelado';

export const CRM_STAGE_LABELS: Record<CrmProcessStage, string> = {
  novo: 'Novo contato',
  qualificacao: 'Qualificação',
  proposta: 'Orçamento / Proposta',
  aguardando_pagamento: 'Aguardando pagamento',
  em_execucao: 'Em andamento',
  concluido: 'Concluído',
  cancelado: 'Cancelado / Perdido',
};

export const CRM_ACTIVE_STAGES: CrmProcessStage[] = [
  'novo',
  'qualificacao',
  'proposta',
  'aguardando_pagamento',
  'em_execucao',
];

export type CrmConversationStatus =
  | 'aberta'
  | 'aguardando_humano'
  | 'aguardando_cliente'
  | 'resolvida';

export interface CrmContact {
  id: string;
  nome: string;
  telefone: string;
  documentoFinal4?: string;
  email?: string;
  telegramId?: string;
  origem: CrmChannel;
  score: number;
  temperatura: CrmTemperature;
  sentimento: CrmSentiment;
  riscoCancelamento: number;
  optOut: boolean;
  identidadeVerificada: boolean;
  observacoes?: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface CrmProcessUpdate {
  id: string;
  autor: string;
  mensagemInterna: string;
  mensagemCliente?: string;
  aprovadoPor?: string;
  enviadoCliente: boolean;
  criadoEm: string;
}

export interface CrmProcess {
  id: string;
  contatoId: string;
  codigo: string;
  titulo: string;
  etapa: CrmProcessStage;
  responsavel: string;
  valor: number;
  proximaAcao: string;
  proximaAcaoEm: string;
  etapaAlteradaEm: string;
  ultimaAtualizacaoEm: string;
  atualizacoes: CrmProcessUpdate[];
  criadoEm: string;
}

export interface CrmMessage {
  id: string;
  conversaId: string;
  autor: 'cliente' | 'ia_atendimento' | 'ia_qualificador' | 'humano' | 'sistema';
  texto: string;
  transcricao?: string;
  tipoMidia: 'texto' | 'audio' | 'imagem' | 'documento';
  dadosExtraidos?: Record<string, unknown>;
  ferramentasUsadas?: string[];
  criadoEm: string;
}

export interface CrmConversation {
  id: string;
  contatoId: string;
  canal: CrmChannel;
  status: CrmConversationStatus;
  responsavel?: string;
  resumo?: string;
  sentimento: CrmSentiment;
  objecaoDetectada?: string;
  respostaSugerida?: string;
  resolvida: boolean;
  csat?: number;
  tokensEntrada: number;
  tokensSaida: number;
  custoIaUsd: number;
  primeiraRespostaEm?: string;
  ultimaMensagemEm: string;
  criadoEm: string;
}

export interface CrmTask {
  id: string;
  processoId?: string;
  contatoId?: string;
  titulo: string;
  dono: string;
  venceEm: string;
  feita: boolean;
  criadoEm: string;
}

export interface CrmAppointment {
  id: string;
  contatoId: string;
  processoId?: string;
  titulo: string;
  dataHora: string;
  duracaoMin: number;
  responsavel?: string;
  status: 'agendado' | 'confirmado' | 'remarcado' | 'cancelado' | 'concluido';
  lembreteEnviado: boolean;
  criadoEm: string;
}

export interface CrmCharge {
  id: string;
  processoId?: string;
  contatoId: string;
  asaasId?: string;
  descricao: string;
  valor: number;
  vencimento: string; // YYYY-MM-DD
  status: 'pendente' | 'pago' | 'vencido' | 'cancelado';
  pixCopiaCola?: string;
  linkPagamento?: string;
  comprovanteAnalise?: Record<string, unknown>;
  lembretesEnviados: number;
  pagoEm?: string;
  criadoEm: string;
}

export interface CrmApproval {
  id: string;
  processoId?: string;
  contatoId: string;
  conversaId?: string;
  tipo: 'atualizacao_processo' | 'resposta_escalada' | 'cobranca_lembrete';
  rascunhoMensagem: string;
  resumoContexto?: string;
  status: 'pendente' | 'aprovado' | 'editado_enviado' | 'escalado' | 'rejeitado';
  aprovadoPor?: string;
  criadoEm: string;
  decididoEm?: string;
}

export interface CrmKnowledgeItem {
  id: string;
  categoria: string;
  pergunta: string;
  respostaAprovada: string;
  aprovadoPor: string;
  ativo: boolean;
  criadoEm: string;
}

export interface CrmFaqSuggestion {
  pergunta: string;
  respostaSugerida: string;
  motivo: string;
  aprovada?: boolean;
}

export interface CrmNightlyAudit {
  id: string;
  dataReferencia: string;
  notaQualidade: number;
  cincoPrioridades: string[];
  alertasRisco: string[];
  sugestoesFaq: CrmFaqSuggestion[];
  exemplosReais: string[];
  custoIaUsd: number;
  entregueTelegram: boolean;
  criadoEm: string;
}

export interface CrmAuditEvent {
  id: string;
  ator: string;
  acao: string;
  entidade?: string;
  entidadeId?: string;
  detalhe: Record<string, unknown>;
  custoIaUsd: number;
  criadoEm: string;
}

export interface CrmSettings {
  empresaNome: string;
  horarioInicio: string; // HH:MM
  horarioFim: string; // HH:MM
  diasUteis: number[]; // 1=seg ... 6=sab, 0=dom
  bufferMensagensSegundos: number;
  diasRotting: number;
  limiteCustoConversaUsd: number;
  exigirAprovacaoAtualizacao: boolean;
  mensagemForaHorario: string;
}

export interface CrmIntegrationStatus {
  geminiConfigured: boolean;
  telegramConfigured: boolean;
  whatsappConfigured: boolean;
  whatsappProvider: string;
  asaasConfigured: boolean;
  databaseUrlConfigured: boolean;
  redisUrlConfigured: boolean;
}

export interface CrmSnapshot {
  contacts: CrmContact[];
  processes: CrmProcess[];
  conversations: CrmConversation[];
  messages: CrmMessage[];
  tasks: CrmTask[];
  appointments: CrmAppointment[];
  charges: CrmCharge[];
  approvals: CrmApproval[];
  knowledgeBase: CrmKnowledgeItem[];
  nightlyAudits: CrmNightlyAudit[];
  auditLog: CrmAuditEvent[];
  settings: CrmSettings;
  integrations: CrmIntegrationStatus;
}
