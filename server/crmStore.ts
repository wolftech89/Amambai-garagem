import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CrmAppointment,
  CrmApproval,
  CrmAuditEvent,
  CrmCharge,
  CrmContact,
  CrmConversation,
  CrmIntegrationStatus,
  CrmKnowledgeItem,
  CrmMessage,
  CrmNightlyAudit,
  CrmProcess,
  CrmSettings,
  CrmTask,
} from '../src/types/crm.ts';

export interface CrmStoreData {
  version: number;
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
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'crm-store.json');

export const DEFAULT_CRM_SETTINGS: CrmSettings = {
  empresaNome: 'Minha Empresa (Cliente Único)',
  horarioInicio: '08:00',
  horarioFim: '18:00',
  diasUteis: [1, 2, 3, 4, 5, 6],
  bufferMensagensSegundos: 10,
  diasRotting: 3,
  limiteCustoConversaUsd: 0.25,
  exigirAprovacaoAtualizacao: true,
  mensagemForaHorario:
    'Recebemos sua mensagem! Nosso horário de atendimento é de segunda a sábado das 08:00 às 18:00. Assim que abrirmos, nossa equipe retorna.',
};

function ensureSafeDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function emptyCrmStore(): CrmStoreData {
  return {
    version: 1,
    contacts: [],
    processes: [],
    conversations: [],
    messages: [],
    tasks: [],
    appointments: [],
    charges: [],
    approvals: [],
    knowledgeBase: [],
    nightlyAudits: [],
    auditLog: [],
    settings: { ...DEFAULT_CRM_SETTINGS },
  };
}

let cachedCrmStore: CrmStoreData | null = null;

export function loadCrmStore(): CrmStoreData {
  if (cachedCrmStore) return cachedCrmStore;
  ensureSafeDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    cachedCrmStore = emptyCrmStore();
    saveCrmStore(cachedCrmStore);
    return cachedCrmStore;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CrmStoreData>;
    cachedCrmStore = {
      ...emptyCrmStore(),
      ...parsed,
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      processes: Array.isArray(parsed.processes) ? parsed.processes : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
      charges: Array.isArray(parsed.charges) ? parsed.charges : [],
      approvals: Array.isArray(parsed.approvals) ? parsed.approvals : [],
      knowledgeBase: Array.isArray(parsed.knowledgeBase) ? parsed.knowledgeBase : [],
      nightlyAudits: Array.isArray(parsed.nightlyAudits) ? parsed.nightlyAudits : [],
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
      settings: {
        ...DEFAULT_CRM_SETTINGS,
        ...(parsed.settings || {}),
      },
    };
    return cachedCrmStore;
  } catch {
    cachedCrmStore = emptyCrmStore();
    return cachedCrmStore;
  }
}

export function saveCrmStore(data: CrmStoreData): void {
  ensureSafeDataDir();
  const resolved = path.resolve(STORE_PATH);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Caminho de armazenamento CRM inválido.');
  }
  cachedCrmStore = data;
  const tmpPath = `${resolved}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, resolved);
}

export function createCrmId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function appendCrmAudit(entry: Omit<CrmAuditEvent, 'id' | 'criadoEm'>): CrmAuditEvent {
  const store = loadCrmStore();
  const ev: CrmAuditEvent = {
    id: crypto.randomUUID(),
    criadoEm: new Date().toISOString(),
    ...entry,
  };
  store.auditLog.unshift(ev);
  if (store.auditLog.length > 500) {
    store.auditLog = store.auditLog.slice(0, 500);
  }
  saveCrmStore(store);
  return ev;
}

export function getIntegrationStatus(): CrmIntegrationStatus {
  return {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10),
    telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_TOKEN.trim().length > 10),
    whatsappConfigured: Boolean(process.env.WHATSAPP_API_URL && process.env.WHATSAPP_API_KEY),
    whatsappProvider: process.env.WHATSAPP_PROVIDER || 'evolution',
    asaasConfigured: Boolean(process.env.ASAAS_API_KEY && process.env.ASAAS_API_KEY.trim().length > 10),
    databaseUrlConfigured: Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 5),
    redisUrlConfigured: Boolean(process.env.REDIS_URL && process.env.REDIS_URL.trim().length > 5),
  };
}

export function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function getRottingProcesses(store: CrmStoreData) {
  const thresholdMs = Math.max(1, store.settings.diasRotting) * 24 * 60 * 60 * 1000;
  const now = Date.now();
  return store.processes
    .filter((p) => p.etapa !== 'concluido' && p.etapa !== 'cancelado')
    .map((p) => {
      const updatedMs = new Date(p.ultimaAtualizacaoEm).getTime();
      const diasParado = Math.max(0, Math.floor((now - updatedMs) / (24 * 60 * 60 * 1000)));
      return {
        ...p,
        diasParado,
        parado: now - updatedMs >= thresholdMs,
      };
    })
    .filter((p) => p.parado)
    .sort((a, b) => b.diasParado - a.diasParado);
}
