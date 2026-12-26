import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ApiAuditLog,
  ApiScope,
  Bus,
  BusLine,
  ChatMessage,
  FinancialEntry,
  FuelLog,
  HrEmployee,
  HrExam,
  HrMedicalLeave,
  ImprovementTicket,
  LocalUserPublic,
  Maintenance,
  MileageLog,
  UserProfile,
  UserRole,
} from '../src/types.ts';

export interface StoredApiKey {
  id: string;
  nome: string;
  prefixo: string;
  hash: string;
  salt: string;
  scopes: ApiScope[];
  ativo: boolean;
  criadoPor: string;
  criadoEm: string;
  ultimoUsoEm: string | null;
  expiraEm: string | null;
}

export interface DirectoryUser {
  id: string;
  name: string;
  role: string;
}

export interface StoredLocalUser {
  uid: string;
  nome: string;
  username: string;
  role: UserRole;
  ativo: boolean;
  passwordHash: string;
  passwordSalt: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PendingApiMutation {
  mutationId: string;
  collection:
    | 'buses'
    | 'lines'
    | 'fuel_logs'
    | 'mileage_logs'
    | 'maintenances'
    | 'financial_entries'
    | 'messages'
    | 'improvement_tickets'
    | 'hr_employees'
    | 'hr_exams'
    | 'hr_medical_leaves'
    | 'users';
  action: 'create' | 'update' | 'delete';
  docId: string;
  payload: Record<string, unknown>;
  busKmUpdate?: { busId: string; kmAtual: number };
  createdAt: string;
  sourceKeyNome: string;
}

export interface ApiStoreData {
  version: number;
  lastSyncedAt: string | null;
  adminUids: string[];
  directoryUsers: DirectoryUser[];
  localUsers: StoredLocalUser[];
  syncedUsers: UserProfile[];
  apiKeys: StoredApiKey[];
  auditLogs: ApiAuditLog[];
  buses: Bus[];
  lines: BusLine[];
  fuelLogs: FuelLog[];
  mileageLogs: MileageLog[];
  maintenances: Maintenance[];
  financialEntries: FinancialEntry[];
  messages: ChatMessage[];
  improvementTickets: ImprovementTicket[];
  hrEmployees: HrEmployee[];
  hrExams: HrExam[];
  hrMedicalLeaves: HrMedicalLeave[];
  pendingMutations: PendingApiMutation[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'amambai-api-store.json');

function ensureSafeDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function emptyStore(): ApiStoreData {
  return {
    version: 2,
    lastSyncedAt: null,
    adminUids: [],
    directoryUsers: [],
    localUsers: [],
    syncedUsers: [],
    apiKeys: [],
    auditLogs: [],
    buses: [],
    lines: [],
    fuelLogs: [],
    mileageLogs: [],
    maintenances: [],
    financialEntries: [],
    messages: [],
    improvementTickets: [],
    hrEmployees: [],
    hrExams: [],
    hrMedicalLeaves: [],
    pendingMutations: [],
  };
}

let cachedStore: ApiStoreData | null = null;

export function loadStore(): ApiStoreData {
  if (cachedStore) return cachedStore;
  ensureSafeDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    cachedStore = emptyStore();
    saveStore(cachedStore);
    return cachedStore;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ApiStoreData>;
    cachedStore = {
      ...emptyStore(),
      ...parsed,
      apiKeys: Array.isArray(parsed.apiKeys) ? parsed.apiKeys : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      buses: Array.isArray(parsed.buses) ? parsed.buses : [],
      lines: Array.isArray(parsed.lines) ? parsed.lines : [],
      fuelLogs: Array.isArray(parsed.fuelLogs) ? parsed.fuelLogs : [],
      mileageLogs: Array.isArray(parsed.mileageLogs) ? parsed.mileageLogs : [],
      maintenances: Array.isArray(parsed.maintenances) ? parsed.maintenances : [],
      financialEntries: Array.isArray(parsed.financialEntries) ? parsed.financialEntries : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      improvementTickets: Array.isArray(parsed.improvementTickets) ? parsed.improvementTickets : [],
      hrEmployees: Array.isArray(parsed.hrEmployees) ? parsed.hrEmployees : [],
      hrExams: Array.isArray(parsed.hrExams) ? parsed.hrExams : [],
      hrMedicalLeaves: Array.isArray(parsed.hrMedicalLeaves) ? parsed.hrMedicalLeaves : [],
      directoryUsers: Array.isArray(parsed.directoryUsers) ? parsed.directoryUsers : [],
      localUsers: Array.isArray(parsed.localUsers) ? parsed.localUsers : [],
      syncedUsers: Array.isArray(parsed.syncedUsers) ? parsed.syncedUsers : [],
      pendingMutations: Array.isArray(parsed.pendingMutations) ? parsed.pendingMutations : [],
      adminUids: Array.isArray(parsed.adminUids) ? parsed.adminUids : [],
    };
    return cachedStore;
  } catch {
    cachedStore = emptyStore();
    return cachedStore;
  }
}

export function saveStore(data: ApiStoreData): void {
  ensureSafeDataDir();
  const resolved = path.resolve(STORE_PATH);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Caminho de armazenamento inválido.');
  }
  cachedStore = data;
  const tmpPath = `${resolved}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, resolved);
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '');
}

export function hashLocalPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyLocalPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!password || !salt || !expectedHash) return false;
  try {
    const expected = Buffer.from(expectedHash, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

export function sanitizeLocalUser(user: StoredLocalUser): LocalUserPublic {
  return {
    uid: user.uid,
    nome: user.nome,
    username: user.username,
    role: user.role,
    ativo: user.ativo,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function generateApiKeySecret(): {
  plainKey: string;
  prefixo: string;
  salt: string;
  hash: string;
} {
  const randomPart = crypto.randomBytes(24).toString('base64url');
  const plainKey = `amb_live_${randomPart}`;
  const prefixo = plainKey.slice(0, 16);
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(plainKey, salt, 64).toString('hex');
  return { plainKey, prefixo, salt, hash };
}

export function verifyApiKey(plainKey: string): StoredApiKey | null {
  if (!plainKey || typeof plainKey !== 'string' || plainKey.length < 20) {
    return null;
  }
  const store = loadStore();
  const now = Date.now();
  for (const key of store.apiKeys) {
    if (!key.ativo) continue;
    if (key.expiraEm && new Date(key.expiraEm).getTime() < now) continue;
    const expected = Buffer.from(key.hash, 'hex');
    const derived = crypto.scryptSync(plainKey, key.salt, 64);
    if (expected.length === derived.length && crypto.timingSafeEqual(expected, derived)) {
      return key;
    }
  }
  return null;
}

export function sanitizePublicKey(key: StoredApiKey) {
  return {
    id: key.id,
    nome: key.nome,
    prefixo: key.prefixo,
    scopes: key.scopes,
    ativo: key.ativo,
    criadoPor: key.criadoPor,
    criadoEm: key.criadoEm,
    ultimoUsoEm: key.ultimoUsoEm,
    expiraEm: key.expiraEm,
  };
}

export function appendAuditLog(entry: Omit<ApiAuditLog, 'id' | 'timestamp'>): void {
  const store = loadStore();
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (store.auditLogs.length > 250) {
    store.auditLogs = store.auditLogs.slice(0, 250);
  }
  saveStore(store);
}

export function createDocId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}
