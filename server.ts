import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';
import { buildOpenApiSpec } from './server/openapi.ts';
import { registerCrmRoutes } from './server/crmRoutes.ts';
import { getIntegrationStatus } from './server/crmStore.ts';
import { registerOpenBotRoutes } from './server/openbotRoutes.ts';
import {
  appendAuditLog,
  createDocId,
  generateApiKeySecret,
  hashLocalPassword,
  loadStore,
  normalizeUsername,
  sanitizeLocalUser,
  sanitizePublicKey,
  saveStore,
  verifyApiKey,
  verifyLocalPassword,
  type DirectoryUser,
  type StoredApiKey,
  type StoredLocalUser,
} from './server/store.ts';
import {
  ROLE_LABELS,
  type ApiScope,
  type Bus,
  type BusLine,
  type ChatMessage,
  type FinancialEntry,
  type FuelLog,
  type HrEmployee,
  type HrExam,
  type HrMedicalLeave,
  type ImprovementTicket,
  type Maintenance,
  type MileageLog,
  type UserProfile,
  type UserRole,
} from './src/types.ts';

const LOCAL_SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const LOCAL_TOKEN_PREFIX = 'amambai_loc_v1.';
const LOCAL_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const BOOTSTRAPPED_ADMIN_EMAIL = 'rodrigolonewolf@gmail.com';
// Altere para false (aqui e em src/firebase.ts) para reativar a autenticação obrigatória.
const AUTH_BYPASS_ENABLED = true;
const OPEN_ACCESS_ADMIN_USER: AuthedSessionUser = {
  uid: 'open_admin_ti',
  email: BOOTSTRAPPED_ADMIN_EMAIL,
  nome: 'Rodrigo ( informática )',
  username: 'admin',
  role: 'admin_ti',
  authType: 'local',
};
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load projectId only (verifyIdToken needs zero IAM credentials)
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    if (cfg.projectId && cfg.projectId !== 'remixed-project-id') {
      firebaseProjectId = cfg.projectId;
    }
  }
} catch {
  // Ignore if config is unavailable
}

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp(firebaseProjectId ? { projectId: firebaseProjectId } : undefined);
const adminAuth = getAuth(adminApp);

const VALID_SCOPES: ApiScope[] = [
  'fleet:read',
  'fleet:write',
  'lines:read',
  'fuel:read',
  'fuel:write',
  'mileage:read',
  'mileage:write',
  'maintenance:read',
  'maintenance:write',
  'finance:read',
  'messages:read',
  'messages:write',
  'crm:read',
  'crm:write',
];

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Simple per-identifier sliding-window rate limiter (120 req/min)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(bucketKey: string, maxRequests = 120): boolean {
  const now = Date.now();
  const current = rateBuckets.get(bucketKey);
  if (!current || current.resetAt < now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (current.count >= maxRequests) {
    return false;
  }
  current.count += 1;
  return true;
}

// Cleanup stale buckets periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of rateBuckets.entries()) {
    if (val.resetAt < now) rateBuckets.delete(key);
  }
}, 5 * 60_000).unref();

// Restrict CORS for admin endpoints to same-origin; allow API-Key clients on /api/v1/*
const v1Cors = cors({
  origin: true,
  methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-API-Key', 'Authorization'],
  credentials: false,
});

interface AuthedSessionUser {
  uid: string;
  email: string;
  nome?: string;
  username?: string;
  role?: UserRole;
  authType?: 'firebase' | 'local';
}

interface AuthedApiRequest extends Request {
  apiKey?: StoredApiKey;
  adminUser?: AuthedSessionUser;
}

interface LocalSessionPayload {
  uid: string;
  username: string;
  nome: string;
  role: UserRole;
  iat: number;
  exp: number;
}

function issueLocalSessionToken(user: StoredLocalUser): string {
  const now = Date.now();
  const payloadObj: LocalSessionPayload = {
    uid: user.uid,
    username: user.username,
    nome: user.nome,
    role: user.role,
    iat: now,
    exp: now + LOCAL_SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const data = `${LOCAL_TOKEN_PREFIX}${encodedPayload}`;
  const sig = crypto.createHmac('sha256', LOCAL_SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyLocalSessionToken(token: string): StoredLocalUser | null {
  if (!token.startsWith(LOCAL_TOKEN_PREFIX)) return null;
  const withoutPrefix = token.slice(LOCAL_TOKEN_PREFIX.length);
  const dotIdx = withoutPrefix.indexOf('.');
  if (dotIdx <= 0) return null;
  const encodedPayload = withoutPrefix.slice(0, dotIdx);
  const providedSig = withoutPrefix.slice(dotIdx + 1);
  if (!providedSig) return null;

  const data = `${LOCAL_TOKEN_PREFIX}${encodedPayload}`;
  const expectedSig = crypto.createHmac('sha256', LOCAL_SESSION_SECRET).update(data).digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as LocalSessionPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    const store = loadStore();
    const user = store.localUsers.find((u) => u.uid === parsed.uid);
    if (!user || !user.ativo) return null;
    return user;
  } catch {
    return null;
  }
}

function extractApiKey(req: Request): string | null {
  const headerKey = req.header('x-api-key');
  if (headerKey && headerKey.trim()) return headerKey.trim();
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.startsWith('amb_live_')) return token;
  }
  return null;
}

function requireApiKey(requiredScope: ApiScope) {
  return (req: AuthedApiRequest, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const rawKey = extractApiKey(req);
    if (!rawKey) {
      appendAuditLog({
        keyId: 'none',
        keyNome: 'Sem chave',
        metodo: req.method,
        endpoint: req.originalUrl,
        statusHttp: 401,
        ipOrigem: ip,
      });
      res.status(401).json({
        error: 'Chave de API ausente. Envie o cabeçalho X-API-Key ou Authorization: Bearer amb_live_...',
      });
      return;
    }

    const verified = verifyApiKey(rawKey);
    if (!verified) {
      appendAuditLog({
        keyId: 'invalid',
        keyNome: rawKey.slice(0, 12),
        metodo: req.method,
        endpoint: req.originalUrl,
        statusHttp: 401,
        ipOrigem: ip,
      });
      res.status(401).json({ error: 'Chave de API inválida, revogada ou expirada.' });
      return;
    }

    if (!checkRateLimit(`key:${verified.id}`, 120)) {
      appendAuditLog({
        keyId: verified.id,
        keyNome: verified.nome,
        metodo: req.method,
        endpoint: req.originalUrl,
        statusHttp: 429,
        ipOrigem: ip,
      });
      res.status(429).json({ error: 'Limite de requisições excedido (120/min). Tente novamente em breve.' });
      return;
    }

    if (!verified.scopes.includes(requiredScope)) {
      appendAuditLog({
        keyId: verified.id,
        keyNome: verified.nome,
        metodo: req.method,
        endpoint: req.originalUrl,
        statusHttp: 403,
        ipOrigem: ip,
      });
      res.status(403).json({
        error: `Permissão insuficiente. Escopo necessário: ${requiredScope}.`,
      });
      return;
    }

    // Update last used timestamp
    const store = loadStore();
    const target = store.apiKeys.find((k) => k.id === verified.id);
    if (target) {
      target.ultimoUsoEm = new Date().toISOString();
      saveStore(store);
    }

    req.apiKey = verified;
    res.on('finish', () => {
      appendAuditLog({
        keyId: verified.id,
        keyNome: verified.nome,
        metodo: req.method,
        endpoint: req.originalUrl,
        statusHttp: res.statusCode,
        ipOrigem: ip,
      });
    });
    next();
  };
}

function requireAnyValidApiKey(req: AuthedApiRequest, res: Response, next: NextFunction) {
  const ip = req.ip || 'unknown';
  const rawKey = extractApiKey(req);
  if (!rawKey) {
    res.status(401).json({
      error: 'Chave de API ausente. Envie X-API-Key ou Authorization: Bearer amb_live_...',
    });
    return;
  }
  const verified = verifyApiKey(rawKey);
  if (!verified) {
    res.status(401).json({ error: 'Chave de API inválida, revogada ou expirada.' });
    return;
  }
  if (!checkRateLimit(`key:${verified.id}`, 120)) {
    res.status(429).json({ error: 'Limite de requisições excedido (120/min).' });
    return;
  }
  const store = loadStore();
  const target = store.apiKeys.find((k) => k.id === verified.id);
  if (target) {
    target.ultimoUsoEm = new Date().toISOString();
    saveStore(store);
  }
  req.apiKey = verified;
  res.on('finish', () => {
    appendAuditLog({
      keyId: verified.id,
      keyNome: verified.nome,
      metodo: req.method,
      endpoint: req.originalUrl,
      statusHttp: res.statusCode,
      ipOrigem: ip,
    });
  });
  next();
}

function resolveRoleForFirebaseUid(uid: string, email: string, emailVerified: boolean): UserRole | null {
  const store = loadStore();
  if (emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return 'admin_ti';
  }
  const synced = store.syncedUsers.find((u) => u.uid === uid);
  if (synced) {
    if (!synced.ativo) return null;
    return synced.role;
  }
  if (emailVerified && store.adminUids.includes(uid)) {
    return 'admin_ti';
  }
  return null;
}

async function resolveSessionUser(req: Request): Promise<{
  user?: AuthedSessionUser;
  errorStatus?: number;
  errorMessage?: string;
}> {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    if (AUTH_BYPASS_ENABLED) return { user: OPEN_ACCESS_ADMIN_USER };
    return { errorStatus: 401, errorMessage: 'Token de autenticação ausente.' };
  }
  const token = authHeader.slice(7).trim();
  if (AUTH_BYPASS_ENABLED && token === 'open-access') {
    return { user: OPEN_ACCESS_ADMIN_USER };
  }
  if (!token || token.startsWith('amb_live_')) {
    if (AUTH_BYPASS_ENABLED) return { user: OPEN_ACCESS_ADMIN_USER };
    return { errorStatus: 401, errorMessage: 'Token de sessão inválido.' };
  }

  if (token.startsWith(LOCAL_TOKEN_PREFIX)) {
    const localUser = verifyLocalSessionToken(token);
    if (!localUser) {
      if (AUTH_BYPASS_ENABLED) return { user: OPEN_ACCESS_ADMIN_USER };
      return { errorStatus: 401, errorMessage: 'Sessão local inválida, desativada ou expirada.' };
    }
    return {
      user: {
        uid: localUser.uid,
        email: '',
        nome: localUser.nome,
        username: localUser.username,
        role: localUser.role,
        authType: 'local',
      },
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const isVerified = decoded.email_verified === true;
    const role = resolveRoleForFirebaseUid(decoded.uid, email, isVerified);
    return {
      user: {
        uid: decoded.uid,
        email,
        nome: typeof decoded.name === 'string' ? decoded.name : undefined,
        role: role ?? undefined,
        authType: 'firebase',
      },
    };
  } catch {
    if (AUTH_BYPASS_ENABLED) return { user: OPEN_ACCESS_ADMIN_USER };
    return { errorStatus: 401, errorMessage: 'Sessão inválida ou expirada.' };
  }
}

async function requireAdminFirebaseToken(req: AuthedApiRequest, res: Response, next: NextFunction) {
  const resolved = await resolveSessionUser(req);
  if (!resolved.user) {
    res.status(resolved.errorStatus || 401).json({ error: resolved.errorMessage || 'Sessão inválida ou expirada.' });
    return;
  }

  if (resolved.user.authType === 'local') {
    if (resolved.user.role !== 'admin_ti') {
      res.status(403).json({ error: 'Acesso restrito ao Administrador de T.I.' });
      return;
    }
    req.adminUser = resolved.user;
    next();
    return;
  }

  // Firebase ID token verification
  try {
    const token = req.header('authorization')!.slice(7).trim();
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const isVerified = decoded.email_verified === true;
    const store = loadStore();
    const isBootstrapped = isVerified && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const isRegisteredAdmin = isVerified && store.adminUids.includes(decoded.uid);

    if (!isBootstrapped && !isRegisteredAdmin) {
      res.status(403).json({ error: 'Acesso restrito ao Administrador de T.I.' });
      return;
    }

    req.adminUser = { ...resolved.user, role: 'admin_ti' };
    next();
  } catch {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
}

// ---------------------------------------------------------------------------
// Zod Validation Schemas
// ---------------------------------------------------------------------------
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const createBusSchema = z.object({
  prefixo: z.string().trim().min(1).max(24),
  placa: z.string().trim().min(6).max(12),
  marca: z.string().trim().min(1).max(60),
  modelo: z.string().trim().min(1).max(80),
  ano: z.number().int().min(1970).max(2035),
  capacidade: z.number().int().min(1).max(160),
  chassi: z.string().trim().max(40).optional(),
  kmAtual: z.number().min(0).max(9_999_999),
  status: z.enum(['ativo', 'manutencao', 'inativo']).default('ativo'),
  linhaId: z.string().trim().max(128).optional(),
  observacoes: z.string().trim().max(600).optional(),
});

const patchBusSchema = z.object({
  kmAtual: z.number().min(0).max(9_999_999).optional(),
  status: z.enum(['ativo', 'manutencao', 'inativo']).optional(),
  linhaId: z.string().trim().max(128).optional(),
  observacoes: z.string().trim().max(600).optional(),
});

const createFuelSchema = z.object({
  busId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  data: z.string().regex(dateRegex, 'Data deve estar no formato AAAA-MM-DD.'),
  kmAtual: z.number().min(0).max(9_999_999),
  litros: z.number().positive().max(2500),
  valorTotal: z.number().min(0).max(100_000),
  tanqueCheio: z.boolean().default(true),
  posto: z.string().trim().max(120).optional(),
  motorista: z.string().trim().max(120).optional(),
  observacoes: z.string().trim().max(400).optional(),
  origem: z.enum(['api_openbot', 'android']).default('api_openbot'),
});

const createMileageSchema = z.object({
  busId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  data: z.string().regex(dateRegex, 'Data deve estar no formato AAAA-MM-DD.'),
  kmAtual: z.number().min(0).max(9_999_999),
  linhaId: z.string().trim().max(128).optional(),
  motorista: z.string().trim().max(120).optional(),
  observacoes: z.string().trim().max(400).optional(),
  origem: z.enum(['api_openbot', 'android']).default('api_openbot'),
});

const createMaintenanceSchema = z.object({
  busId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  data: z.string().regex(dateRegex, 'Data deve estar no formato AAAA-MM-DD.'),
  tipo: z.enum(['preventiva', 'corretiva', 'pneu', 'eletrica', 'revisao', 'funilaria']),
  descricao: z.string().trim().min(2).max(300),
  pecas: z.string().trim().max(400).optional(),
  fornecedorOficina: z.string().trim().max(140).optional(),
  kmNoServico: z.number().min(0).max(9_999_999),
  valor: z.number().min(0).max(1_000_000),
  status: z.enum(['agendada', 'em_andamento', 'concluida']).default('agendada'),
  proximaRevisaoKm: z.number().min(0).max(9_999_999).optional(),
  proximaRevisaoData: z.string().regex(dateRegex).optional(),
  origem: z.enum(['api_openbot', 'android']).default('api_openbot'),
});

const patchMaintenanceSchema = z.object({
  status: z.enum(['agendada', 'em_andamento', 'concluida']).optional(),
  valor: z.number().min(0).max(1_000_000).optional(),
  pecas: z.string().trim().max(400).optional(),
  fornecedorOficina: z.string().trim().max(140).optional(),
  proximaRevisaoKm: z.number().min(0).max(9_999_999).optional(),
  proximaRevisaoData: z.string().regex(dateRegex).optional(),
});

const createApiKeySchema = z.object({
  nome: z.string().trim().min(2).max(80),
  scopes: z.array(z.enum(VALID_SCOPES as [ApiScope, ...ApiScope[]])).min(1).max(VALID_SCOPES.length),
  expiraEm: z.string().datetime().nullable().optional(),
});

const patchApiKeySchema = z.object({
  ativo: z.boolean().optional(),
  nome: z.string().trim().min(2).max(80).optional(),
  scopes: z.array(z.enum(VALID_SCOPES as [ApiScope, ...ApiScope[]])).min(1).max(VALID_SCOPES.length).optional(),
});

// ---------------------------------------------------------------------------
// Public REST Endpoints (/api/v1/health, /api/v1/openapi.json)
// ---------------------------------------------------------------------------
app.use('/api/v1', v1Cors);

app.get('/api/v1/health', (_req, res) => {
  const store = loadStore();
  res.json({
    status: 'ok',
    service: 'Amambai Garagem de Ônibus REST API',
    version: '1.0.0',
    lastSyncedAt: store.lastSyncedAt,
    counts: {
      buses: store.buses.length,
      lines: store.lines.length,
      fuelLogs: store.fuelLogs.length,
      maintenances: store.maintenances.length,
    },
  });
});

app.get('/api/v1/openapi.json', (req, res) => {
  const proto = req.header('x-forwarded-proto') || req.protocol;
  const host = req.header('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  res.json(buildOpenApiSpec(`${proto}://${host}`));
});

// ---------------------------------------------------------------------------
// Authenticated REST API v1 (/api/v1/*)
// ---------------------------------------------------------------------------
app.get('/api/v1/fleet', requireApiKey('fleet:read'), (req, res) => {
  const store = loadStore();
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
  const linhaFilter = typeof req.query.linhaId === 'string' ? req.query.linhaId : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const lineMap = new Map(store.lines.map((l) => [l.id, l]));
  const items = store.buses
    .filter((b) => {
      if (statusFilter && b.status !== statusFilter) return false;
      if (linhaFilter && b.linhaId !== linhaFilter) return false;
      if (search) {
        const hay = `${b.prefixo} ${b.placa} ${b.marca} ${b.modelo}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .map((b) => ({
      ...b,
      linha: b.linhaId ? lineMap.get(b.linhaId) || null : null,
    }));

  res.json({ total: items.length, data: items });
});

app.get('/api/v1/fleet/:id', requireApiKey('fleet:read'), (req, res) => {
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === req.params.id);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }
  const linha = bus.linhaId ? store.lines.find((l) => l.id === bus.linhaId) || null : null;
  const fuel = store.fuelLogs.filter((f) => f.busId === bus.id);
  const maint = store.maintenances.filter((m) => m.busId === bus.id);
  const validConsumos = fuel.map((f) => f.consumoKmL).filter((v): v is number => typeof v === 'number' && v > 0);
  const avgKmL = validConsumos.length
    ? Number((validConsumos.reduce((a, b) => a + b, 0) / validConsumos.length).toFixed(2))
    : null;

  res.json({
    data: {
      ...bus,
      linha,
      resumo: {
        totalAbastecimentos: fuel.length,
        totalGastoCombustivel: Number(fuel.reduce((a, f) => a + f.valorTotal, 0).toFixed(2)),
        mediaKmL: avgKmL,
        totalManutencoes: maint.length,
        totalGastoManutencao: Number(maint.reduce((a, m) => a + m.valor, 0).toFixed(2)),
      },
    },
  });
});

app.post('/api/v1/fleet', requireApiKey('fleet:write'), (req: AuthedApiRequest, res) => {
  const parsed = createBusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const store = loadStore();
  const duplicate = store.buses.find(
    (b) => b.placa.toUpperCase() === parsed.data.placa.toUpperCase()
  );
  if (duplicate) {
    res.status(409).json({ error: `Já existe um ônibus cadastrado com a placa ${parsed.data.placa}.` });
    return;
  }

  const nowIso = new Date().toISOString();
  const id = createDocId('bus');
  const newBus: Bus = {
    id,
    ...parsed.data,
    placa: parsed.data.placa.toUpperCase(),
    createdBy: `api:${req.apiKey?.id || 'unknown'}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.buses.push(newBus);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'buses',
    action: 'create',
    docId: id,
    payload: { ...parsed.data, placa: parsed.data.placa.toUpperCase() },
    createdAt: nowIso,
    sourceKeyNome: req.apiKey?.nome || 'API',
  });
  saveStore(store);
  res.status(201).json({ data: newBus, syncStatus: 'queued_for_firestore' });
});

app.patch('/api/v1/fleet/:id', requireApiKey('fleet:write'), (req: AuthedApiRequest, res) => {
  const parsed = patchBusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === req.params.id);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }
  if (typeof parsed.data.kmAtual === 'number' && parsed.data.kmAtual < bus.kmAtual) {
    res.status(400).json({
      error: `KM informado (${parsed.data.kmAtual}) não pode ser menor que o KM atual (${bus.kmAtual}).`,
    });
    return;
  }
  Object.assign(bus, parsed.data, { updatedAt: new Date().toISOString() });
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'buses',
    action: 'update',
    docId: bus.id,
    payload: parsed.data,
    createdAt: new Date().toISOString(),
    sourceKeyNome: req.apiKey?.nome || 'API',
  });
  saveStore(store);
  res.json({ data: bus, syncStatus: 'queued_for_firestore' });
});

app.get('/api/v1/lines', requireApiKey('lines:read'), (_req, res) => {
  const store = loadStore();
  const items = store.lines.map((line) => ({
    ...line,
    onibusAlocados: store.buses
      .filter((b) => b.linhaId === line.id)
      .map((b) => ({ id: b.id, prefixo: b.prefixo, placa: b.placa, status: b.status, kmAtual: b.kmAtual })),
  }));
  res.json({ total: items.length, data: items });
});

app.get('/api/v1/fuel', requireApiKey('fuel:read'), (req, res) => {
  const store = loadStore();
  const busId = typeof req.query.busId === 'string' ? req.query.busId : '';
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';

  const items = store.fuelLogs
    .filter((f) => {
      if (busId && f.busId !== busId) return false;
      if (from && f.data < from) return false;
      if (to && f.data > to) return false;
      return true;
    })
    .sort((a, b) => b.data.localeCompare(a.data));

  res.json({
    total: items.length,
    totalLitros: Number(items.reduce((acc, f) => acc + f.litros, 0).toFixed(2)),
    totalValor: Number(items.reduce((acc, f) => acc + f.valorTotal, 0).toFixed(2)),
    data: items,
  });
});

app.post('/api/v1/fuel', requireApiKey('fuel:write'), (req: AuthedApiRequest, res) => {
  const parsed = createFuelSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === parsed.data.busId);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado. Verifique o campo busId.' });
    return;
  }
  if (parsed.data.kmAtual < bus.kmAtual) {
    res.status(400).json({
      error: `KM atual informado (${parsed.data.kmAtual}) não pode ser menor que o odômetro registrado (${bus.kmAtual}).`,
    });
    return;
  }

  const kmAnterior = bus.kmAtual;
  const kmRodado = parsed.data.kmAtual - kmAnterior;
  const valorLitro = Number((parsed.data.valorTotal / parsed.data.litros).toFixed(3));
  const consumoKmL =
    parsed.data.tanqueCheio && kmRodado > 0 ? Number((kmRodado / parsed.data.litros).toFixed(2)) : undefined;

  const id = createDocId('fuel');
  const nowIso = new Date().toISOString();
  const payload: Omit<FuelLog, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
    busId: bus.id,
    busPrefixo: bus.prefixo,
    data: parsed.data.data,
    kmAnterior,
    kmAtual: parsed.data.kmAtual,
    litros: parsed.data.litros,
    valorTotal: parsed.data.valorTotal,
    valorLitro,
    tanqueCheio: parsed.data.tanqueCheio,
    ...(parsed.data.posto ? { posto: parsed.data.posto } : {}),
    ...(parsed.data.motorista ? { motorista: parsed.data.motorista } : {}),
    ...(consumoKmL !== undefined ? { consumoKmL } : {}),
    ...(parsed.data.observacoes ? { observacoes: parsed.data.observacoes } : {}),
    origem: parsed.data.origem,
  };

  const newLog: FuelLog = {
    id,
    ...payload,
    createdBy: `api:${req.apiKey?.id || 'unknown'}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.fuelLogs.unshift(newLog);
  bus.kmAtual = parsed.data.kmAtual;
  bus.updatedAt = nowIso;

  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'fuel_logs',
    action: 'create',
    docId: id,
    payload,
    busKmUpdate: { busId: bus.id, kmAtual: parsed.data.kmAtual },
    createdAt: nowIso,
    sourceKeyNome: req.apiKey?.nome || 'API',
  });
  saveStore(store);

  res.status(201).json({ data: newLog, syncStatus: 'queued_for_firestore' });
});

app.get('/api/v1/mileage', requireApiKey('mileage:read'), (req, res) => {
  const store = loadStore();
  const busId = typeof req.query.busId === 'string' ? req.query.busId : '';
  const items = store.mileageLogs
    .filter((m) => (!busId ? true : m.busId === busId))
    .sort((a, b) => b.data.localeCompare(a.data));
  res.json({ total: items.length, data: items });
});

app.post('/api/v1/mileage', requireApiKey('mileage:write'), (req: AuthedApiRequest, res) => {
  const parsed = createMileageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === parsed.data.busId);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }
  if (parsed.data.kmAtual < bus.kmAtual) {
    res.status(400).json({
      error: `KM atual (${parsed.data.kmAtual}) não pode ser menor que o KM registrado (${bus.kmAtual}).`,
    });
    return;
  }

  const kmAnterior = bus.kmAtual;
  const kmPercorrido = parsed.data.kmAtual - kmAnterior;
  const id = createDocId('km');
  const nowIso = new Date().toISOString();

  const payload: Omit<MileageLog, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
    busId: bus.id,
    busPrefixo: bus.prefixo,
    data: parsed.data.data,
    kmAnterior,
    kmAtual: parsed.data.kmAtual,
    kmPercorrido,
    ...(parsed.data.linhaId ? { linhaId: parsed.data.linhaId } : {}),
    ...(parsed.data.motorista ? { motorista: parsed.data.motorista } : {}),
    ...(parsed.data.observacoes ? { observacoes: parsed.data.observacoes } : {}),
    origem: parsed.data.origem,
  };

  const newLog: MileageLog = {
    id,
    ...payload,
    createdBy: `api:${req.apiKey?.id || 'unknown'}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.mileageLogs.unshift(newLog);
  bus.kmAtual = parsed.data.kmAtual;
  bus.updatedAt = nowIso;

  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'mileage_logs',
    action: 'create',
    docId: id,
    payload,
    busKmUpdate: { busId: bus.id, kmAtual: parsed.data.kmAtual },
    createdAt: nowIso,
    sourceKeyNome: req.apiKey?.nome || 'API',
  });
  saveStore(store);
  res.status(201).json({ data: newLog, syncStatus: 'queued_for_firestore' });
});

app.get('/api/v1/maintenance', requireApiKey('maintenance:read'), (req, res) => {
  const store = loadStore();
  const busId = typeof req.query.busId === 'string' ? req.query.busId : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const tipo = typeof req.query.tipo === 'string' ? req.query.tipo : '';
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';

  const items = store.maintenances
    .filter((m) => {
      if (busId && m.busId !== busId) return false;
      if (status && m.status !== status) return false;
      if (tipo && m.tipo !== tipo) return false;
      if (from && m.data < from) return false;
      if (to && m.data > to) return false;
      return true;
    })
    .sort((a, b) => b.data.localeCompare(a.data));

  res.json({
    total: items.length,
    totalValor: Number(items.reduce((acc, m) => acc + m.valor, 0).toFixed(2)),
    data: items,
  });
});

app.post('/api/v1/maintenance', requireApiKey('maintenance:write'), (req: AuthedApiRequest, res) => {
  const parsed = createMaintenanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === parsed.data.busId);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }

  const id = createDocId('mnt');
  const nowIso = new Date().toISOString();
  const payload: Omit<Maintenance, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
    busId: bus.id,
    busPrefixo: bus.prefixo,
    data: parsed.data.data,
    tipo: parsed.data.tipo,
    descricao: parsed.data.descricao,
    ...(parsed.data.pecas ? { pecas: parsed.data.pecas } : {}),
    ...(parsed.data.fornecedorOficina ? { fornecedorOficina: parsed.data.fornecedorOficina } : {}),
    kmNoServico: parsed.data.kmNoServico,
    valor: parsed.data.valor,
    status: parsed.data.status,
    ...(parsed.data.proximaRevisaoKm !== undefined ? { proximaRevisaoKm: parsed.data.proximaRevisaoKm } : {}),
    ...(parsed.data.proximaRevisaoData ? { proximaRevisaoData: parsed.data.proximaRevisaoData } : {}),
    origem: parsed.data.origem,
  };

  const record: Maintenance = {
    id,
    ...payload,
    createdBy: `api:${req.apiKey?.id || 'unknown'}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.maintenances.unshift(record);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'maintenances',
    action: 'create',
    docId: id,
    payload,
    createdAt: nowIso,
    sourceKeyNome: req.apiKey?.nome || 'API',
  });
  saveStore(store);
  res.status(201).json({ data: record, syncStatus: 'queued_for_firestore' });
});

app.patch('/api/v1/maintenance/:id', requireApiKey('maintenance:write'), (req: AuthedApiRequest, res) => {
  const parsed = patchMaintenanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const store = loadStore();
  const item = store.maintenances.find((m) => m.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Manutenção não encontrada.' });
    return;
  }
  Object.assign(item, parsed.data, { updatedAt: new Date().toISOString() });
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'maintenances',
    action: 'update',
    docId: item.id,
    payload: parsed.data,
    createdAt: new Date().toISOString(),
    sourceKeyNome: req.apiKey?.nome || 'API',
  });
  saveStore(store);
  res.json({ data: item, syncStatus: 'queued_for_firestore' });
});

app.get('/api/v1/finance/summary', requireApiKey('finance:read'), (req, res) => {
  const store = loadStore();
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';

  const inRange = (d: string) => (!from || d >= from) && (!to || d <= to);
  const fuel = store.fuelLogs.filter((f) => inRange(f.data));
  const maint = store.maintenances.filter((m) => inRange(m.data));
  const entries = store.financialEntries.filter((e) => inRange(e.data));

  const totalCombustivel = fuel.reduce((acc, f) => acc + f.valorTotal, 0);
  const totalManutencao = maint.reduce((acc, m) => acc + m.valor, 0);
  const totalDespesasExtras = entries
    .filter((e) => e.tipo === 'despesa_extra')
    .reduce((acc, e) => acc + e.valor, 0);
  const totalPassagens = entries
    .filter((e) => e.tipo === 'entrada_passagem')
    .reduce((acc, e) => acc + e.valor, 0);
  const totalContratos = entries
    .filter((e) => e.tipo === 'entrada_contrato')
    .reduce((acc, e) => acc + e.valor, 0);

  const totalEntradas = totalPassagens + totalContratos;
  const totalSaidas = totalCombustivel + totalManutencao + totalDespesasExtras;

  const porVeiculo = store.buses.map((b) => {
    const bFuel = fuel.filter((f) => f.busId === b.id).reduce((a, f) => a + f.valorTotal, 0);
    const bMaint = maint.filter((m) => m.busId === b.id).reduce((a, m) => a + m.valor, 0);
    const bExtra = entries
      .filter((e) => e.busId === b.id && e.tipo === 'despesa_extra')
      .reduce((a, e) => a + e.valor, 0);
    const bRec = entries
      .filter((e) => e.busId === b.id && e.tipo !== 'despesa_extra')
      .reduce((a, e) => a + e.valor, 0);
    return {
      busId: b.id,
      prefixo: b.prefixo,
      placa: b.placa,
      combustivel: Number(bFuel.toFixed(2)),
      manutencao: Number(bMaint.toFixed(2)),
      despesasExtras: Number(bExtra.toFixed(2)),
      receitas: Number(bRec.toFixed(2)),
      saldo: Number((bRec - (bFuel + bMaint + bExtra)).toFixed(2)),
    };
  });

  res.json({
    periodo: { from: from || null, to: to || null },
    totais: {
      entradasPassagens: Number(totalPassagens.toFixed(2)),
      entradasContratos: Number(totalContratos.toFixed(2)),
      totalEntradas: Number(totalEntradas.toFixed(2)),
      custosCombustivel: Number(totalCombustivel.toFixed(2)),
      custosManutencao: Number(totalManutencao.toFixed(2)),
      despesasExtras: Number(totalDespesasExtras.toFixed(2)),
      totalSaidas: Number(totalSaidas.toFixed(2)),
      saldoLiquido: Number((totalEntradas - totalSaidas).toFixed(2)),
    },
    porVeiculo,
  });
});

// ---------------------------------------------------------------------------
// Messaging Helpers & Endpoints (Users <-> AI Agents <-> AI Agents)
// ---------------------------------------------------------------------------
function makeConversationId(a: string, b: string): string {
  if (a === 'geral' || b === 'geral') return 'geral';
  const sorted = [a, b].sort();
  return `dm__${sorted[0]}__${sorted[1]}`;
}

function buildDirectory(store: ReturnType<typeof loadStore>) {
  const userMap = new Map<string, { id: string; name: string; type: 'user'; subtitle: string }>();
  for (const u of store.directoryUsers) {
    userMap.set(u.id, {
      id: u.id,
      name: u.name,
      type: 'user',
      subtitle: u.role,
    });
  }
  for (const lu of store.localUsers) {
    if (!lu.ativo) continue;
    userMap.set(lu.uid, {
      id: lu.uid,
      name: lu.nome,
      type: 'user',
      subtitle: ROLE_LABELS[lu.role] || lu.role,
    });
  }
  const agents = store.apiKeys
    .filter((k) => k.ativo)
    .map((k) => ({
      id: `agent:${k.id}`,
      name: k.nome,
      type: 'agent' as const,
      subtitle: 'Agente de IA (API)',
    }));
  return [
    { id: 'geral', name: 'Canal Geral da Garagem', type: 'channel' as const, subtitle: 'Todos os colaboradores e agentes' },
    ...Array.from(userMap.values()),
    ...agents,
  ];
}

const createMessageSchema = z.object({
  recipientId: z.string().trim().min(1).max(128),
  body: z.string().trim().min(1).max(2000),
});

async function requireAnyFirebaseUser(req: AuthedApiRequest, res: Response, next: NextFunction) {
  const resolved = await resolveSessionUser(req);
  if (!resolved.user) {
    res.status(resolved.errorStatus || 401).json({ error: resolved.errorMessage || 'Sessão inválida ou expirada.' });
    return;
  }
  req.adminUser = resolved.user;
  next();
}

app.get('/api/v1/directory', requireApiKey('messages:read'), (_req, res) => {
  const store = loadStore();
  res.json({ data: buildDirectory(store) });
});

app.get('/api/v1/messages', requireApiKey('messages:read'), (req: AuthedApiRequest, res) => {
  const store = loadStore();
  const agentId = `agent:${req.apiKey!.id}`;
  const conversationId = typeof req.query.conversationId === 'string' ? req.query.conversationId : '';
  const since = typeof req.query.since === 'string' ? req.query.since : '';

  const items = store.messages
    .filter((m) => {
      const visibleToAgent =
        m.recipientType === 'channel' || m.senderId === agentId || m.recipientId === agentId;
      if (!visibleToAgent) return false;
      if (conversationId && m.conversationId !== conversationId) return false;
      if (since && m.createdAtIso <= since) return false;
      return true;
    })
    .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));

  res.json({ total: items.length, data: items });
});

app.post('/api/v1/messages', requireApiKey('messages:write'), (req: AuthedApiRequest, res) => {
  const parsed = createMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Mensagem inválida.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const store = loadStore();
  const directory = buildDirectory(store);
  const recipient = directory.find((p) => p.id === parsed.data.recipientId);
  if (!recipient) {
    res.status(404).json({ error: 'Destinatário não encontrado. Consulte GET /api/v1/directory.' });
    return;
  }
  const senderId = `agent:${req.apiKey!.id}`;
  const nowIso = new Date().toISOString();
  const id = createDocId('msg');
  const conversationId = makeConversationId(senderId, recipient.id);

  const messagePayload: Omit<ChatMessage, 'id' | 'createdAt'> = {
    conversationId,
    senderId,
    senderName: req.apiKey!.nome,
    senderType: 'agent',
    senderRole: 'Agente de IA',
    recipientId: recipient.id,
    recipientName: recipient.name,
    recipientType: recipient.type,
    body: parsed.data.body,
    createdAtIso: nowIso,
    origem: 'api_openbot',
    createdBy: senderId,
  };

  const fullMsg: ChatMessage = {
    id,
    ...messagePayload,
    createdAt: nowIso,
  };

  store.messages.push(fullMsg);
  if (store.messages.length > 500) store.messages = store.messages.slice(-500);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'messages',
    action: 'create',
    docId: id,
    payload: messagePayload,
    createdAt: nowIso,
    sourceKeyNome: req.apiKey!.nome,
  });
  saveStore(store);

  res.status(201).json({ data: fullMsg, syncStatus: 'queued_for_firestore' });
});

// Client app chat bridge (authenticated by any valid Firebase session)
app.get('/api/chat/directory', requireAnyFirebaseUser, (_req, res) => {
  const store = loadStore();
  res.json({ data: buildDirectory(store) });
});

app.get('/api/chat/messages', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  const store = loadStore();
  const uid = req.adminUser!.uid;
  const items = store.messages
    .filter(
      (m) => m.recipientType === 'channel' || m.senderId === uid || m.recipientId === uid
    )
    .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  res.json({ data: items });
});

app.post('/api/chat/send', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  const parsed = z
    .object({
      id: z.string().trim().min(1).max(128).optional(),
      recipientId: z.string().trim().min(1).max(128),
      body: z.string().trim().min(1).max(2000),
      senderName: z.string().trim().min(1).max(120),
      senderRole: z.string().trim().max(40).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Mensagem inválida.' });
    return;
  }
  const store = loadStore();
  const directory = buildDirectory(store);
  const recipient = directory.find((p) => p.id === parsed.data.recipientId);
  if (!recipient) {
    res.status(404).json({ error: 'Destinatário não encontrado.' });
    return;
  }
  const uid = req.adminUser!.uid;
  const nowIso = new Date().toISOString();
  const id = parsed.data.id || createDocId('msg');
  if (store.messages.some((m) => m.id === id)) {
    res.json({ ok: true, duplicate: true });
    return;
  }
  const msg: ChatMessage = {
    id,
    conversationId: makeConversationId(uid, recipient.id),
    senderId: uid,
    senderName: parsed.data.senderName,
    senderType: 'user',
    ...(parsed.data.senderRole ? { senderRole: parsed.data.senderRole } : {}),
    recipientId: recipient.id,
    recipientName: recipient.name,
    recipientType: recipient.type,
    body: parsed.data.body,
    createdAtIso: nowIso,
    origem: 'web',
    createdBy: uid,
  };
  store.messages.push(msg);
  if (store.messages.length > 500) store.messages = store.messages.slice(-500);
  saveStore(store);
  res.status(201).json({ data: msg });
});

// ---------------------------------------------------------------------------
// Admin Endpoints (/api/admin/*) — Firebase ID Token + Admin TI verification
// ---------------------------------------------------------------------------
app.get('/api/admin/system-status', requireAdminFirebaseToken, (_req, res) => {
  const store = loadStore();
  res.json({
    ok: true,
    serverTime: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    nodeVersion: process.version,
    memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    lastSyncedAt: store.lastSyncedAt,
    pendingMutationsCount: store.pendingMutations.length,
    activeApiKeysCount: store.apiKeys.filter((k) => k.ativo).length,
    totalApiKeysCount: store.apiKeys.length,
    auditLogsCount: store.auditLogs.length,
    counts: {
      buses: store.buses.length,
      lines: store.lines.length,
      fuelLogs: store.fuelLogs.length,
      mileageLogs: store.mileageLogs.length,
      maintenances: store.maintenances.length,
      financialEntries: store.financialEntries.length,
      messages: store.messages.length,
      hrEmployees: store.hrEmployees.length,
      hrExams: store.hrExams.length,
      hrMedicalLeaves: store.hrMedicalLeaves.length,
    },
    integrations: getIntegrationStatus(),
  });
});

app.get('/api/admin/keys', requireAdminFirebaseToken, (_req, res) => {
  const store = loadStore();
  res.json({
    data: store.apiKeys.map(sanitizePublicKey),
    lastSyncedAt: store.lastSyncedAt,
    pendingMutationsCount: store.pendingMutations.length,
  });
});

app.post('/api/admin/keys', requireAdminFirebaseToken, (req: AuthedApiRequest, res) => {
  const parsed = createApiKeySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const store = loadStore();
  const { plainKey, prefixo, salt, hash } = generateApiKeySecret();
  const record: StoredApiKey = {
    id: crypto.randomUUID(),
    nome: parsed.data.nome,
    prefixo,
    hash,
    salt,
    scopes: Array.from(new Set(parsed.data.scopes)),
    ativo: true,
    criadoPor: req.adminUser?.email || 'admin_ti',
    criadoEm: new Date().toISOString(),
    ultimoUsoEm: null,
    expiraEm: parsed.data.expiraEm || null,
  };
  store.apiKeys.unshift(record);
  saveStore(store);
  res.status(201).json({
    key: sanitizePublicKey(record),
    plainKey,
    warning: 'Copie esta chave agora. Por segurança, ela não poderá ser exibida novamente.',
  });
});

app.patch('/api/admin/keys/:id', requireAdminFirebaseToken, (req, res) => {
  const parsed = patchApiKeySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const store = loadStore();
  const target = store.apiKeys.find((k) => k.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Chave não encontrada.' });
    return;
  }
  if (typeof parsed.data.ativo === 'boolean') target.ativo = parsed.data.ativo;
  if (parsed.data.nome) target.nome = parsed.data.nome;
  if (parsed.data.scopes) target.scopes = Array.from(new Set(parsed.data.scopes));
  saveStore(store);
  res.json({ key: sanitizePublicKey(target) });
});

app.delete('/api/admin/keys/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prevLen = store.apiKeys.length;
  store.apiKeys = store.apiKeys.filter((k) => k.id !== req.params.id);
  if (store.apiKeys.length === prevLen) {
    res.status(404).json({ error: 'Chave não encontrada.' });
    return;
  }
  saveStore(store);
  res.json({ ok: true });
});

app.get('/api/admin/logs', requireAdminFirebaseToken, (_req, res) => {
  const store = loadStore();
  res.json({ data: store.auditLogs.slice(0, 100) });
});

app.post('/api/admin/sync', requireAdminFirebaseToken, (req, res) => {
  const body = req.body as {
    buses?: Bus[];
    lines?: BusLine[];
    fuelLogs?: FuelLog[];
    mileageLogs?: MileageLog[];
    maintenances?: Maintenance[];
    financialEntries?: FinancialEntry[];
    messages?: ChatMessage[];
    improvementTickets?: ImprovementTicket[];
    hrEmployees?: HrEmployee[];
    hrExams?: HrExam[];
    hrMedicalLeaves?: HrMedicalLeave[];
    users?: UserProfile[];
    directoryUsers?: DirectoryUser[];
    adminUids?: string[];
  };
  const store = loadStore();

  const pendingCollections = new Set(store.pendingMutations.map((m) => m.collection));

  if (Array.isArray(body.buses) && !pendingCollections.has('buses')) store.buses = body.buses;
  if (Array.isArray(body.lines) && !pendingCollections.has('lines')) store.lines = body.lines;
  if (Array.isArray(body.fuelLogs) && !pendingCollections.has('fuel_logs')) store.fuelLogs = body.fuelLogs;
  if (Array.isArray(body.mileageLogs) && !pendingCollections.has('mileage_logs')) store.mileageLogs = body.mileageLogs;
  if (Array.isArray(body.maintenances) && !pendingCollections.has('maintenances')) {
    store.maintenances = body.maintenances;
  }
  if (Array.isArray(body.financialEntries) && !pendingCollections.has('financial_entries')) {
    store.financialEntries = body.financialEntries;
  }
  if (Array.isArray(body.improvementTickets) && !pendingCollections.has('improvement_tickets')) {
    store.improvementTickets = body.improvementTickets;
  }
  if (Array.isArray(body.hrEmployees) && !pendingCollections.has('hr_employees')) {
    store.hrEmployees = body.hrEmployees;
  }
  if (Array.isArray(body.hrExams) && !pendingCollections.has('hr_exams')) {
    store.hrExams = body.hrExams;
  }
  if (Array.isArray(body.hrMedicalLeaves) && !pendingCollections.has('hr_medical_leaves')) {
    store.hrMedicalLeaves = body.hrMedicalLeaves;
  }
  if (Array.isArray(body.users)) {
    const localUids = new Set(store.localUsers.map((u) => u.uid));
    store.syncedUsers = body.users
      .filter((u) => u && typeof u.uid === 'string' && !localUids.has(u.uid))
      .map((u) => ({
        uid: u.uid,
        nome: u.nome,
        ...(u.email ? { email: u.email } : {}),
        ...(u.username ? { username: u.username } : {}),
        authType: u.authType || 'firebase',
        role: u.role,
        ativo: Boolean(u.ativo),
      }));
  }
  if (Array.isArray(body.directoryUsers)) {
    const map = new Map<string, DirectoryUser>();
    for (const d of body.directoryUsers) map.set(d.id, d);
    for (const lu of store.localUsers) {
      if (lu.ativo) {
        map.set(lu.uid, { id: lu.uid, name: lu.nome, role: ROLE_LABELS[lu.role] || lu.role });
      }
    }
    store.directoryUsers = Array.from(map.values());
  }
  if (Array.isArray(body.messages)) {
    const merged = new Map<string, ChatMessage>();
    for (const m of store.messages) merged.set(m.id, m);
    for (const m of body.messages) merged.set(m.id, m);
    store.messages = Array.from(merged.values())
      .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso))
      .slice(-500);
  }
  if (Array.isArray(body.adminUids)) {
    const localAdmins = store.localUsers.filter((u) => u.ativo && u.role === 'admin_ti').map((u) => u.uid);
    store.adminUids = Array.from(
      new Set([...body.adminUids.filter((u) => typeof u === 'string'), ...localAdmins])
    );
  }
  store.lastSyncedAt = new Date().toISOString();
  saveStore(store);

  res.json({
    ok: true,
    lastSyncedAt: store.lastSyncedAt,
    pendingMutations: store.pendingMutations,
  });
});

app.post('/api/admin/pending/ack', requireAdminFirebaseToken, (req, res) => {
  const ids = Array.isArray((req.body as { ids?: unknown }).ids)
    ? ((req.body as { ids: unknown[] }).ids.filter((i): i is string => typeof i === 'string'))
    : [];
  const store = loadStore();
  const idSet = new Set(ids);
  store.pendingMutations = store.pendingMutations.filter((m) => !idSet.has(m.mutationId));
  saveStore(store);
  res.json({ ok: true, remaining: store.pendingMutations.length });
});

// ---------------------------------------------------------------------------
// Local Auth & Email-Free Users (/api/auth/*, /api/admin/local-users)
// ---------------------------------------------------------------------------
const loginLocalSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(1).max(160),
});

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`login:${ip}`, 25)) {
    res.status(429).json({ error: 'Muitas tentativas de login. Aguarde 1 minuto e tente novamente.' });
    return;
  }

  const parsed = loginLocalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe usuário e senha válidos.' });
    return;
  }

  const normalized = normalizeUsername(parsed.data.username);
  if (!normalized || normalized.length < 3) {
    res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    return;
  }

  const store = loadStore();
  const user = store.localUsers.find((u) => u.username === normalized);
  if (!user || !verifyLocalPassword(parsed.data.password, user.passwordSalt, user.passwordHash)) {
    res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    return;
  }

  if (!user.ativo) {
    res.status(403).json({
      error: 'Seu acesso está desativado. Solicite a liberação ao Administrador de T.I.',
    });
    return;
  }

  const token = issueLocalSessionToken(user);
  res.json({
    token,
    user: sanitizeLocalUser(user),
  });
});

app.get('/api/auth/me', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!req.adminUser) {
    res.status(401).json({ error: 'Sessão inválida.' });
    return;
  }
  const store = loadStore();
  if (req.adminUser.authType === 'local') {
    if (AUTH_BYPASS_ENABLED && req.adminUser.uid === OPEN_ACCESS_ADMIN_USER.uid) {
      res.json({
        authType: 'local',
        user: {
          uid: OPEN_ACCESS_ADMIN_USER.uid,
          nome: OPEN_ACCESS_ADMIN_USER.nome || 'Rodrigo ( informática )',
          username: OPEN_ACCESS_ADMIN_USER.username || 'admin',
          role: 'admin_ti',
          ativo: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });
      return;
    }
    const localUser = store.localUsers.find((u) => u.uid === req.adminUser!.uid);
    if (!localUser || !localUser.ativo) {
      res.status(401).json({ error: 'Usuário inativo ou removido.' });
      return;
    }
    res.json({
      authType: 'local',
      user: sanitizeLocalUser(localUser),
    });
    return;
  }
  res.json({
    authType: 'firebase',
    user: req.adminUser,
  });
});

const createLocalUserSchema = z.object({
  nome: z.string().trim().min(2, 'Informe o nome completo.').max(120),
  username: z.string().trim().min(3, 'Login deve ter ao menos 3 caracteres.').max(40),
  password: z.string().min(6, 'A senha deve ter no mínimo 6 caracteres.').max(120),
  role: z.enum(['admin_ti', 'gestor', 'rh', 'gestor_frota', 'mecanico']),
});

const patchLocalUserSchema = z.object({
  nome: z.string().trim().min(2).max(120).optional(),
  username: z.string().trim().min(3).max(40).optional(),
  role: z.enum(['admin_ti', 'gestor', 'rh', 'gestor_frota', 'mecanico']).optional(),
  ativo: z.boolean().optional(),
  password: z.string().min(6).max(120).optional(),
});

app.get('/api/admin/local-users', requireAdminFirebaseToken, (_req, res) => {
  const store = loadStore();
  res.json({ data: store.localUsers.map(sanitizeLocalUser) });
});

app.post('/api/admin/local-users', requireAdminFirebaseToken, (req: AuthedApiRequest, res) => {
  const parsed = createLocalUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos para criação do usuário.', details: parsed.error.flatten().fieldErrors });
    return;
  }

  const normalized = normalizeUsername(parsed.data.username);
  if (!/^[a-z0-9._-]{3,40}$/.test(normalized)) {
    res.status(400).json({ error: 'O usuário/login deve conter entre 3 e 40 letras, números, ponto, traço ou sublinhado.' });
    return;
  }

  const store = loadStore();
  if (store.localUsers.some((u) => u.username === normalized)) {
    res.status(409).json({ error: `O login "${normalized}" já está em uso por outro usuário.` });
    return;
  }

  const nowIso = new Date().toISOString();
  const uid = createDocId('loc');
  const { salt, hash } = hashLocalPassword(parsed.data.password);

  const newUser: StoredLocalUser = {
    uid,
    nome: parsed.data.nome.trim(),
    username: normalized,
    role: parsed.data.role,
    ativo: true,
    passwordHash: hash,
    passwordSalt: salt,
    createdBy: req.adminUser?.uid || 'admin_ti',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.localUsers.unshift(newUser);
  store.directoryUsers = store.directoryUsers.filter((d) => d.id !== uid);
  store.directoryUsers.push({
    id: uid,
    name: newUser.nome,
    role: ROLE_LABELS[newUser.role],
  });
  if (newUser.role === 'admin_ti' && !store.adminUids.includes(uid)) {
    store.adminUids.push(uid);
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'users',
    action: 'create',
    docId: uid,
    payload: {
      uid: newUser.uid,
      nome: newUser.nome,
      username: newUser.username,
      authType: 'local',
      role: newUser.role,
      ativo: true,
    },
    createdAt: nowIso,
    sourceKeyNome: 'Sistema local',
  });
  saveStore(store);

  res.status(201).json({ data: sanitizeLocalUser(newUser) });
});

app.patch('/api/admin/local-users/:uid', requireAdminFirebaseToken, (req: AuthedApiRequest, res) => {
  const parsed = patchLocalUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos para atualizar usuário.' });
    return;
  }

  const store = loadStore();
  const target = store.localUsers.find((u) => u.uid === req.params.uid);
  if (!target) {
    res.status(404).json({ error: 'Usuário local não encontrado.' });
    return;
  }

  if (req.params.uid === req.adminUser?.uid) {
    if (parsed.data.ativo === false || (parsed.data.role && parsed.data.role !== 'admin_ti')) {
      res.status(400).json({ error: 'Não é possível desativar ou remover o próprio acesso administrador.' });
      return;
    }
  }

  if (parsed.data.username) {
    const normalized = normalizeUsername(parsed.data.username);
    if (!/^[a-z0-9._-]{3,40}$/.test(normalized)) {
      res.status(400).json({ error: 'O login deve ter 3 a 40 caracteres (letras, números, ., _ ou -).' });
      return;
    }
    if (store.localUsers.some((u) => u.uid !== target.uid && u.username === normalized)) {
      res.status(409).json({ error: `O login "${normalized}" já está em uso.` });
      return;
    }
    target.username = normalized;
  }

  if (parsed.data.nome) target.nome = parsed.data.nome.trim();
  if (parsed.data.role) target.role = parsed.data.role;
  if (typeof parsed.data.ativo === 'boolean') target.ativo = parsed.data.ativo;
  if (parsed.data.password) {
    const { salt, hash } = hashLocalPassword(parsed.data.password);
    target.passwordSalt = salt;
    target.passwordHash = hash;
  }
  const nowIso = new Date().toISOString();
  target.updatedAt = nowIso;

  store.directoryUsers = store.directoryUsers.filter((d) => d.id !== target.uid);
  if (target.ativo) {
    store.directoryUsers.push({
      id: target.uid,
      name: target.nome,
      role: ROLE_LABELS[target.role],
    });
  }

  if (target.ativo && target.role === 'admin_ti') {
    if (!store.adminUids.includes(target.uid)) store.adminUids.push(target.uid);
  } else {
    store.adminUids = store.adminUids.filter((id) => id !== target.uid);
  }

  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'users',
    action: 'update',
    docId: target.uid,
    payload: {
      uid: target.uid,
      nome: target.nome,
      username: target.username,
      authType: 'local',
      role: target.role,
      ativo: target.ativo,
    },
    createdAt: nowIso,
    sourceKeyNome: 'Sistema local',
  });
  saveStore(store);

  res.json({ data: sanitizeLocalUser(target) });
});

app.delete('/api/admin/local-users/:uid', requireAdminFirebaseToken, (req: AuthedApiRequest, res) => {
  if (req.params.uid === req.adminUser?.uid) {
    res.status(400).json({ error: 'Não é possível excluir seu próprio usuário enquanto estiver conectado.' });
    return;
  }
  const store = loadStore();
  const exists = store.localUsers.some((u) => u.uid === req.params.uid);
  if (!exists) {
    res.status(404).json({ error: 'Usuário local não encontrado.' });
    return;
  }

  store.localUsers = store.localUsers.filter((u) => u.uid !== req.params.uid);
  store.directoryUsers = store.directoryUsers.filter((d) => d.id !== req.params.uid);
  store.adminUids = store.adminUids.filter((id) => id !== req.params.uid);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'users',
    action: 'delete',
    docId: req.params.uid,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Sistema local',
  });
  saveStore(store);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Authenticated Workspace Bridge (/api/workspace/*) for Local Username Sessions
// ---------------------------------------------------------------------------
function getSessionRole(req: AuthedApiRequest): UserRole | null {
  return req.adminUser?.role ?? null;
}

function hasWorkspaceRole(req: AuthedApiRequest, allowed: UserRole[]): boolean {
  const role = getSessionRole(req);
  return Boolean(role && allowed.includes(role));
}

function buildCombinedUsersList(store: ReturnType<typeof loadStore>): UserProfile[] {
  const map = new Map<string, UserProfile>();
  for (const u of store.syncedUsers) {
    map.set(u.uid, u);
  }
  for (const lu of store.localUsers) {
    map.set(lu.uid, {
      uid: lu.uid,
      nome: lu.nome,
      username: lu.username,
      authType: 'local',
      role: lu.role,
      ativo: lu.ativo,
      createdAt: lu.createdAt,
      updatedAt: lu.updatedAt,
    });
  }
  return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

app.get('/api/workspace/state', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  const role = getSessionRole(req);
  if (!role) {
    res.status(403).json({ error: 'Perfil de acesso não autorizado.' });
    return;
  }
  const uid = req.adminUser!.uid;
  const store = loadStore();

  const canFinance = role === 'admin_ti' || role === 'gestor';
  const canHr = role === 'admin_ti' || role === 'gestor' || role === 'rh';
  const isAdmin = role === 'admin_ti';

  const visibleMessages = isAdmin
    ? store.messages
    : store.messages.filter((m) => m.recipientType === 'channel' || m.senderId === uid || m.recipientId === uid);

  res.json({
    buses: [...store.buses].sort((a, b) => a.prefixo.localeCompare(b.prefixo)),
    lines: [...store.lines].sort((a, b) => a.codigo.localeCompare(b.codigo)),
    fuelLogs: [...store.fuelLogs].sort((a, b) => b.data.localeCompare(a.data)),
    mileageLogs: [...store.mileageLogs].sort((a, b) => b.data.localeCompare(a.data)),
    maintenances: [...store.maintenances].sort((a, b) => b.data.localeCompare(a.data)),
    financialEntries: canFinance
      ? [...store.financialEntries].sort((a, b) => b.data.localeCompare(a.data))
      : [],
    hrEmployees: canHr
      ? [...store.hrEmployees].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      : [],
    hrExams: canHr
      ? [...store.hrExams].sort((a, b) => b.dataRealizacao.localeCompare(a.dataRealizacao))
      : [],
    hrMedicalLeaves: canHr
      ? [...store.hrMedicalLeaves].sort((a, b) => b.dataInicio.localeCompare(a.dataInicio))
      : [],
    users: isAdmin ? buildCombinedUsersList(store) : [],
    improvementTickets: [...store.improvementTickets].sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso)),
    messages: [...visibleMessages].sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso)),
    directory: buildDirectory(store),
    lastSyncedAt: store.lastSyncedAt,
  });
});

// Buses (admin_ti, gestor_frota)
app.post('/api/workspace/buses', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota'])) {
    res.status(403).json({ error: 'Sem permissão para cadastrar veículos.' });
    return;
  }
  const parsed = createBusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do ônibus inválidos.' });
    return;
  }
  const store = loadStore();
  const id = createDocId('bus');
  const nowIso = new Date().toISOString();
  const bus: Bus = {
    id,
    ...parsed.data,
    placa: parsed.data.placa.toUpperCase(),
    createdBy: req.adminUser!.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.buses.push(bus);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'buses',
    action: 'create',
    docId: id,
    payload: { ...parsed.data, placa: parsed.data.placa.toUpperCase() },
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || req.adminUser!.username || ''}`.trim(),
  });
  saveStore(store);
  res.status(201).json({ data: bus });
});

app.patch('/api/workspace/buses/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota'])) {
    res.status(403).json({ error: 'Sem permissão para editar veículos.' });
    return;
  }
  const parsed = z
    .object({
      prefixo: z.string().trim().min(1).max(24).optional(),
      placa: z.string().trim().min(6).max(12).optional(),
      marca: z.string().trim().min(1).max(60).optional(),
      modelo: z.string().trim().min(1).max(80).optional(),
      ano: z.number().int().min(1970).max(2035).optional(),
      capacidade: z.number().int().min(1).max(160).optional(),
      chassi: z.string().trim().max(40).nullable().optional(),
      kmAtual: z.number().min(0).max(9_999_999).optional(),
      status: z.enum(['ativo', 'manutencao', 'inativo']).optional(),
      linhaId: z.string().trim().max(128).nullable().optional(),
      observacoes: z.string().trim().max(600).nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === req.params.id);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }
  const p = parsed.data;
  if (p.prefixo !== undefined) bus.prefixo = p.prefixo;
  if (p.placa !== undefined) bus.placa = p.placa.toUpperCase();
  if (p.marca !== undefined) bus.marca = p.marca;
  if (p.modelo !== undefined) bus.modelo = p.modelo;
  if (p.ano !== undefined) bus.ano = p.ano;
  if (p.capacidade !== undefined) bus.capacidade = p.capacidade;
  if (p.kmAtual !== undefined) bus.kmAtual = p.kmAtual;
  if (p.status !== undefined) bus.status = p.status;
  if (p.chassi === null || p.chassi === '') delete bus.chassi;
  else if (p.chassi !== undefined) bus.chassi = p.chassi;
  if (p.linhaId === null || p.linhaId === '') delete bus.linhaId;
  else if (p.linhaId !== undefined) bus.linhaId = p.linhaId;
  if (p.observacoes === null || p.observacoes === '') delete bus.observacoes;
  else if (p.observacoes !== undefined) bus.observacoes = p.observacoes;
  bus.updatedAt = new Date().toISOString();

  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'buses',
    action: 'update',
    docId: bus.id,
    payload: { ...p, ...(p.placa ? { placa: p.placa.toUpperCase() } : {}) },
    createdAt: bus.updatedAt as string,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: bus });
});

app.delete('/api/workspace/buses/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.buses.length;
  store.buses = store.buses.filter((b) => b.id !== req.params.id);
  if (store.buses.length === prev) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'buses',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

// Lines (admin_ti, gestor_frota)
const lineSchema = z.object({
  codigo: z.string().trim().min(1).max(32),
  nome: z.string().trim().min(2).max(120),
  origem: z.string().trim().min(2).max(100),
  destino: z.string().trim().min(2).max(100),
  distanciaKm: z.number().min(0).max(10_000),
  horarios: z.string().trim().max(200).optional(),
  ativa: z.boolean().default(true),
  observacoes: z.string().trim().max(500).optional(),
});

app.post('/api/workspace/lines', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota'])) {
    res.status(403).json({ error: 'Sem permissão para cadastrar linhas.' });
    return;
  }
  const parsed = lineSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados da linha inválidos.' });
    return;
  }
  const store = loadStore();
  const id = createDocId('lin');
  const nowIso = new Date().toISOString();
  const line: BusLine = { id, ...parsed.data, createdBy: req.adminUser!.uid, createdAt: nowIso, updatedAt: nowIso };
  store.lines.push(line);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'lines',
    action: 'create',
    docId: id,
    payload: { ...parsed.data },
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.status(201).json({ data: line });
});

app.patch('/api/workspace/lines/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota'])) {
    res.status(403).json({ error: 'Sem permissão para editar linhas.' });
    return;
  }
  const parsed = lineSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const store = loadStore();
  const line = store.lines.find((l) => l.id === req.params.id);
  if (!line) {
    res.status(404).json({ error: 'Linha não encontrada.' });
    return;
  }
  const nowIso = new Date().toISOString();
  Object.assign(line, parsed.data, { updatedAt: nowIso });
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'lines',
    action: 'update',
    docId: line.id,
    payload: parsed.data,
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: line });
});

app.delete('/api/workspace/lines/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.lines.length;
  store.lines = store.lines.filter((l) => l.id !== req.params.id);
  if (store.lines.length === prev) {
    res.status(404).json({ error: 'Linha não encontrada.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'lines',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

// Fuel Logs (create: admin_ti | gestor_frota | mecanico; update: admin_ti | gestor_frota; delete: admin_ti)
app.post('/api/workspace/fuel-logs', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota', 'mecanico'])) {
    res.status(403).json({ error: 'Sem permissão para registrar abastecimento.' });
    return;
  }
  const parsed = createFuelSchema.extend({ origem: z.enum(['web', 'planilha', 'api_openbot', 'android']).default('web') }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do abastecimento inválidos.' });
    return;
  }
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === parsed.data.busId);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }
  if (parsed.data.kmAtual < bus.kmAtual) {
    res.status(400).json({ error: `KM informado (${parsed.data.kmAtual}) menor que o odômetro atual (${bus.kmAtual}).` });
    return;
  }
  const kmAnterior = bus.kmAtual;
  const kmRodado = parsed.data.kmAtual - kmAnterior;
  const valorLitro = Number((parsed.data.valorTotal / parsed.data.litros).toFixed(3));
  const rawConsumo = parsed.data.tanqueCheio && kmRodado > 0 ? Number((kmRodado / parsed.data.litros).toFixed(2)) : undefined;
  const consumoKmL = rawConsumo !== undefined && rawConsumo <= 50 ? rawConsumo : undefined;

  const id = createDocId('fuel');
  const nowIso = new Date().toISOString();
  const payload: Omit<FuelLog, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
    busId: bus.id,
    busPrefixo: bus.prefixo,
    data: parsed.data.data,
    kmAnterior,
    kmAtual: parsed.data.kmAtual,
    litros: parsed.data.litros,
    valorTotal: parsed.data.valorTotal,
    valorLitro,
    tanqueCheio: parsed.data.tanqueCheio,
    ...(parsed.data.posto ? { posto: parsed.data.posto } : {}),
    ...(parsed.data.motorista ? { motorista: parsed.data.motorista } : {}),
    ...(consumoKmL !== undefined ? { consumoKmL } : {}),
    ...(parsed.data.observacoes ? { observacoes: parsed.data.observacoes } : {}),
    origem: parsed.data.origem,
  };
  const log: FuelLog = { id, ...payload, createdBy: req.adminUser!.uid, createdAt: nowIso, updatedAt: nowIso };
  store.fuelLogs.unshift(log);
  bus.kmAtual = parsed.data.kmAtual;
  bus.updatedAt = nowIso;
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'fuel_logs',
    action: 'create',
    docId: id,
    payload,
    busKmUpdate: { busId: bus.id, kmAtual: parsed.data.kmAtual },
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.status(201).json({ data: log });
});

app.patch('/api/workspace/fuel-logs/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota'])) {
    res.status(403).json({ error: 'Sem permissão para editar abastecimento.' });
    return;
  }
  const parsed = z
    .object({
      busId: z.string().trim().min(1),
      data: z.string().regex(dateRegex),
      kmAnterior: z.number().min(0).max(9_999_999),
      kmAtual: z.number().min(0).max(9_999_999),
      litros: z.number().positive().max(2500),
      valorTotal: z.number().min(0).max(100_000),
      tanqueCheio: z.boolean(),
      posto: z.string().trim().max(120).optional(),
      motorista: z.string().trim().max(120).optional(),
      observacoes: z.string().trim().max(400).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const store = loadStore();
  const item = store.fuelLogs.find((f) => f.id === req.params.id);
  const bus = store.buses.find((b) => b.id === parsed.data.busId);
  if (!item || !bus) {
    res.status(404).json({ error: 'Abastecimento ou ônibus não encontrado.' });
    return;
  }
  if (parsed.data.kmAtual < parsed.data.kmAnterior) {
    res.status(400).json({ error: 'KM atual não pode ser menor que o KM anterior.' });
    return;
  }
  const kmRodado = parsed.data.kmAtual - parsed.data.kmAnterior;
  const valorLitro = Number((parsed.data.valorTotal / parsed.data.litros).toFixed(3));
  const rawConsumo = parsed.data.tanqueCheio && kmRodado > 0 ? Number((kmRodado / parsed.data.litros).toFixed(2)) : undefined;
  const consumoKmL = rawConsumo !== undefined && rawConsumo <= 50 ? rawConsumo : undefined;
  const nowIso = new Date().toISOString();

  item.busPrefixo = bus.prefixo;
  item.data = parsed.data.data;
  item.kmAnterior = parsed.data.kmAnterior;
  item.kmAtual = parsed.data.kmAtual;
  item.litros = parsed.data.litros;
  item.valorTotal = parsed.data.valorTotal;
  item.valorLitro = valorLitro;
  item.tanqueCheio = parsed.data.tanqueCheio;
  if (parsed.data.posto) item.posto = parsed.data.posto;
  else delete item.posto;
  if (parsed.data.motorista) item.motorista = parsed.data.motorista;
  else delete item.motorista;
  if (parsed.data.observacoes) item.observacoes = parsed.data.observacoes;
  else delete item.observacoes;
  if (consumoKmL !== undefined) item.consumoKmL = consumoKmL;
  else delete item.consumoKmL;
  item.updatedAt = nowIso;

  let busKmUpdate: { busId: string; kmAtual: number } | undefined;
  if (parsed.data.kmAtual > bus.kmAtual) {
    bus.kmAtual = parsed.data.kmAtual;
    bus.updatedAt = nowIso;
    busKmUpdate = { busId: bus.id, kmAtual: parsed.data.kmAtual };
  }

  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'fuel_logs',
    action: 'update',
    docId: item.id,
    payload: {
      busPrefixo: bus.prefixo,
      data: item.data,
      kmAnterior: item.kmAnterior,
      kmAtual: item.kmAtual,
      litros: item.litros,
      valorTotal: item.valorTotal,
      valorLitro: item.valorLitro,
      tanqueCheio: item.tanqueCheio,
      ...(item.posto ? { posto: item.posto } : {}),
      ...(item.motorista ? { motorista: item.motorista } : {}),
      ...(item.observacoes ? { observacoes: item.observacoes } : {}),
      ...(item.consumoKmL !== undefined ? { consumoKmL: item.consumoKmL } : {}),
    },
    ...(busKmUpdate ? { busKmUpdate } : {}),
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: item });
});

app.delete('/api/workspace/fuel-logs/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.fuelLogs.length;
  store.fuelLogs = store.fuelLogs.filter((f) => f.id !== req.params.id);
  if (store.fuelLogs.length === prev) {
    res.status(404).json({ error: 'Registro não encontrado.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'fuel_logs',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

// Mileage Logs
app.post('/api/workspace/mileage-logs', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota', 'mecanico'])) {
    res.status(403).json({ error: 'Sem permissão para registrar quilometragem.' });
    return;
  }
  const parsed = createMileageSchema.extend({ origem: z.enum(['web', 'planilha', 'api_openbot', 'android']).default('web') }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados de quilometragem inválidos.' });
    return;
  }
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === parsed.data.busId);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }
  if (parsed.data.kmAtual < bus.kmAtual) {
    res.status(400).json({ error: `KM informado (${parsed.data.kmAtual}) menor que o odômetro atual (${bus.kmAtual}).` });
    return;
  }
  const kmAnterior = bus.kmAtual;
  const kmPercorrido = parsed.data.kmAtual - kmAnterior;
  const id = createDocId('km');
  const nowIso = new Date().toISOString();
  const payload: Omit<MileageLog, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
    busId: bus.id,
    busPrefixo: bus.prefixo,
    data: parsed.data.data,
    kmAnterior,
    kmAtual: parsed.data.kmAtual,
    kmPercorrido,
    ...(parsed.data.linhaId ? { linhaId: parsed.data.linhaId } : {}),
    ...(parsed.data.motorista ? { motorista: parsed.data.motorista } : {}),
    ...(parsed.data.observacoes ? { observacoes: parsed.data.observacoes } : {}),
    origem: parsed.data.origem,
  };
  const log: MileageLog = { id, ...payload, createdBy: req.adminUser!.uid, createdAt: nowIso, updatedAt: nowIso };
  store.mileageLogs.unshift(log);
  bus.kmAtual = parsed.data.kmAtual;
  bus.updatedAt = nowIso;
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'mileage_logs',
    action: 'create',
    docId: id,
    payload,
    busKmUpdate: { busId: bus.id, kmAtual: parsed.data.kmAtual },
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.status(201).json({ data: log });
});

app.patch('/api/workspace/mileage-logs/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota'])) {
    res.status(403).json({ error: 'Sem permissão para editar quilometragem.' });
    return;
  }
  const parsed = z
    .object({
      busId: z.string().trim().min(1),
      data: z.string().regex(dateRegex),
      kmAnterior: z.number().min(0).max(9_999_999),
      kmAtual: z.number().min(0).max(9_999_999),
      linhaId: z.string().trim().max(128).optional(),
      motorista: z.string().trim().max(120).optional(),
      observacoes: z.string().trim().max(400).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const store = loadStore();
  const item = store.mileageLogs.find((m) => m.id === req.params.id);
  const bus = store.buses.find((b) => b.id === parsed.data.busId);
  if (!item || !bus) {
    res.status(404).json({ error: 'Registro não encontrado.' });
    return;
  }
  if (parsed.data.kmAtual < parsed.data.kmAnterior) {
    res.status(400).json({ error: 'KM atual não pode ser menor que o KM anterior.' });
    return;
  }
  const nowIso = new Date().toISOString();
  item.busPrefixo = bus.prefixo;
  item.data = parsed.data.data;
  item.kmAnterior = parsed.data.kmAnterior;
  item.kmAtual = parsed.data.kmAtual;
  item.kmPercorrido = parsed.data.kmAtual - parsed.data.kmAnterior;
  if (parsed.data.linhaId) item.linhaId = parsed.data.linhaId;
  else delete item.linhaId;
  if (parsed.data.motorista) item.motorista = parsed.data.motorista;
  else delete item.motorista;
  if (parsed.data.observacoes) item.observacoes = parsed.data.observacoes;
  else delete item.observacoes;
  item.updatedAt = nowIso;

  let busKmUpdate: { busId: string; kmAtual: number } | undefined;
  if (parsed.data.kmAtual > bus.kmAtual) {
    bus.kmAtual = parsed.data.kmAtual;
    bus.updatedAt = nowIso;
    busKmUpdate = { busId: bus.id, kmAtual: parsed.data.kmAtual };
  }

  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'mileage_logs',
    action: 'update',
    docId: item.id,
    payload: {
      busPrefixo: bus.prefixo,
      data: item.data,
      kmAnterior: item.kmAnterior,
      kmAtual: item.kmAtual,
      kmPercorrido: item.kmPercorrido,
      ...(item.linhaId ? { linhaId: item.linhaId } : {}),
      ...(item.motorista ? { motorista: item.motorista } : {}),
      ...(item.observacoes ? { observacoes: item.observacoes } : {}),
    },
    ...(busKmUpdate ? { busKmUpdate } : {}),
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: item });
});

app.delete('/api/workspace/mileage-logs/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.mileageLogs.length;
  store.mileageLogs = store.mileageLogs.filter((m) => m.id !== req.params.id);
  if (store.mileageLogs.length === prev) {
    res.status(404).json({ error: 'Registro não encontrado.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'mileage_logs',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

// Maintenances
app.post('/api/workspace/maintenances', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota', 'mecanico'])) {
    res.status(403).json({ error: 'Sem permissão para registrar manutenção.' });
    return;
  }
  const parsed = createMaintenanceSchema
    .extend({ origem: z.enum(['web', 'planilha', 'api_openbot', 'android']).default('web') })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados da manutenção inválidos.' });
    return;
  }
  const store = loadStore();
  const bus = store.buses.find((b) => b.id === parsed.data.busId);
  if (!bus) {
    res.status(404).json({ error: 'Ônibus não encontrado.' });
    return;
  }
  const id = createDocId('mnt');
  const nowIso = new Date().toISOString();
  const payload: Omit<Maintenance, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
    busId: bus.id,
    busPrefixo: bus.prefixo,
    data: parsed.data.data,
    tipo: parsed.data.tipo,
    descricao: parsed.data.descricao,
    ...(parsed.data.pecas ? { pecas: parsed.data.pecas } : {}),
    ...(parsed.data.fornecedorOficina ? { fornecedorOficina: parsed.data.fornecedorOficina } : {}),
    kmNoServico: parsed.data.kmNoServico,
    valor: parsed.data.valor,
    status: parsed.data.status,
    ...(parsed.data.proximaRevisaoKm !== undefined ? { proximaRevisaoKm: parsed.data.proximaRevisaoKm } : {}),
    ...(parsed.data.proximaRevisaoData ? { proximaRevisaoData: parsed.data.proximaRevisaoData } : {}),
    origem: parsed.data.origem,
  };
  const record: Maintenance = { id, ...payload, createdBy: req.adminUser!.uid, createdAt: nowIso, updatedAt: nowIso };
  store.maintenances.unshift(record);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'maintenances',
    action: 'create',
    docId: id,
    payload,
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.status(201).json({ data: record });
});

app.patch('/api/workspace/maintenances/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota', 'mecanico'])) {
    res.status(403).json({ error: 'Sem permissão para atualizar manutenção.' });
    return;
  }
  const store = loadStore();
  const item = store.maintenances.find((m) => m.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Manutenção não encontrada.' });
    return;
  }
  if (item.status === 'concluida' && getSessionRole(req) !== 'admin_ti') {
    res.status(403).json({ error: 'Apenas o Admin de T.I pode alterar uma manutenção já concluída.' });
    return;
  }
  const parsed = createMaintenanceSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const { busId: _ignoreBusId, origem: _ignoreOrigem, ...rest } = parsed.data;
  const nowIso = new Date().toISOString();
  Object.assign(item, rest, { updatedAt: nowIso });
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'maintenances',
    action: 'update',
    docId: item.id,
    payload: rest,
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: item });
});

app.delete('/api/workspace/maintenances/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.maintenances.length;
  store.maintenances = store.maintenances.filter((m) => m.id !== req.params.id);
  if (store.maintenances.length === prev) {
    res.status(404).json({ error: 'Manutenção não encontrada.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'maintenances',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

// Financial Entries (admin_ti, gestor)
const financialSchema = z.object({
  tipo: z.enum(['entrada_passagem', 'entrada_contrato', 'despesa_extra']),
  categoria: z.string().trim().min(1).max(80),
  descricao: z.string().trim().min(2).max(240),
  busId: z.string().trim().max(128).optional(),
  linhaId: z.string().trim().max(128).optional(),
  data: z.string().regex(dateRegex),
  valor: z.number().min(0).max(100_000_000),
  origemReferencia: z.string().trim().max(120).optional(),
  status: z.enum(['confirmado', 'pendente']),
  origem: z.enum(['web', 'planilha', 'api_openbot', 'android']).default('web'),
});

app.post('/api/workspace/financial-entries', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor'])) {
    res.status(403).json({ error: 'Sem permissão para criar lançamentos financeiros.' });
    return;
  }
  const parsed = financialSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados financeiros inválidos.' });
    return;
  }
  const store = loadStore();
  const id = createDocId('fin');
  const nowIso = new Date().toISOString();
  const entry: FinancialEntry = {
    id,
    ...parsed.data,
    createdBy: req.adminUser!.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.financialEntries.unshift(entry);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'financial_entries',
    action: 'create',
    docId: id,
    payload: { ...parsed.data },
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.status(201).json({ data: entry });
});

app.patch('/api/workspace/financial-entries/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor'])) {
    res.status(403).json({ error: 'Sem permissão para editar lançamentos financeiros.' });
    return;
  }
  const parsed = financialSchema
    .extend({
      busId: z.string().trim().max(128).nullable().optional(),
      linhaId: z.string().trim().max(128).nullable().optional(),
      origemReferencia: z.string().trim().max(120).nullable().optional(),
    })
    .partial()
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const store = loadStore();
  const entry = store.financialEntries.find((e) => e.id === req.params.id);
  if (!entry) {
    res.status(404).json({ error: 'Lançamento não encontrado.' });
    return;
  }
  const p = parsed.data;
  if (p.tipo !== undefined) entry.tipo = p.tipo;
  if (p.categoria !== undefined) entry.categoria = p.categoria;
  if (p.descricao !== undefined) entry.descricao = p.descricao;
  if (p.data !== undefined) entry.data = p.data;
  if (p.valor !== undefined) entry.valor = p.valor;
  if (p.status !== undefined) entry.status = p.status;
  if (p.busId === null || p.busId === '') delete entry.busId;
  else if (p.busId !== undefined) entry.busId = p.busId;
  if (p.linhaId === null || p.linhaId === '') delete entry.linhaId;
  else if (p.linhaId !== undefined) entry.linhaId = p.linhaId;
  if (p.origemReferencia === null || p.origemReferencia === '') delete entry.origemReferencia;
  else if (p.origemReferencia !== undefined) entry.origemReferencia = p.origemReferencia;
  const nowIso = new Date().toISOString();
  entry.updatedAt = nowIso;

  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'financial_entries',
    action: 'update',
    docId: entry.id,
    payload: { ...p },
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: entry });
});

app.delete('/api/workspace/financial-entries/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.financialEntries.length;
  store.financialEntries = store.financialEntries.filter((e) => e.id !== req.params.id);
  if (store.financialEntries.length === prev) {
    res.status(404).json({ error: 'Lançamento não encontrado.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'financial_entries',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

// Improvement Tickets (all active users create/edit own open; admin_ti triage & delete)
const ticketModuloEnum = z.enum([
  'dashboards',
  'frota_config',
  'financeiro',
  'rh',
  'comunicacao',
  'ti_sistema',
  'usuarios',
  'status_sistema',
  'geral',
]);

app.post('/api/workspace/tickets', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  const role = getSessionRole(req);
  if (!role) {
    res.status(403).json({ error: 'Usuário sem perfil ativo.' });
    return;
  }
  const parsed = z
    .object({
      tipo: z.enum(['melhoria', 'bug']),
      titulo: z.string().trim().min(4).max(140),
      descricao: z.string().trim().min(8).max(2000),
      modulo: ticketModuloEnum,
      prioridade: z.enum(['baixa', 'media', 'alta', 'critica']),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Preencha título e descrição válidos.' });
    return;
  }
  const store = loadStore();
  const id = createDocId('tkt');
  const nowIso = new Date().toISOString();
  const uid = req.adminUser!.uid;
  const payload = {
    tipo: parsed.data.tipo,
    titulo: parsed.data.titulo,
    descricao: parsed.data.descricao,
    modulo: parsed.data.modulo,
    prioridade: parsed.data.prioridade,
    status: 'aberto' as const,
    autorUid: uid,
    autorNome: req.adminUser!.nome || req.adminUser!.username || 'Colaborador',
    autorRole: ROLE_LABELS[role],
    createdAtIso: nowIso,
    createdBy: uid,
  };
  const ticket: ImprovementTicket = { id, ...payload, createdAt: nowIso, updatedAt: nowIso };
  store.improvementTickets.unshift(ticket);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'improvement_tickets',
    action: 'create',
    docId: id,
    payload,
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${payload.autorNome}`,
  });
  saveStore(store);
  res.status(201).json({ data: ticket });
});

app.patch('/api/workspace/tickets/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  const role = getSessionRole(req);
  if (!role) {
    res.status(403).json({ error: 'Sem permissão.' });
    return;
  }
  const store = loadStore();
  const ticket = store.improvementTickets.find((t) => t.id === req.params.id);
  if (!ticket) {
    res.status(404).json({ error: 'Chamado não encontrado.' });
    return;
  }
  const isAdmin = role === 'admin_ti';
  if (!isAdmin && (ticket.autorUid !== req.adminUser!.uid || ticket.status !== 'aberto')) {
    res.status(403).json({ error: 'Sem permissão para alterar este chamado.' });
    return;
  }
  const parsed = z
    .object({
      titulo: z.string().trim().min(4).max(140).optional(),
      descricao: z.string().trim().min(8).max(2000).optional(),
      modulo: ticketModuloEnum.optional(),
      prioridade: z.enum(['baixa', 'media', 'alta', 'critica']).optional(),
      status: z.enum(['aberto', 'em_analise', 'em_desenvolvimento', 'resolvido', 'recusado']).optional(),
      respostaAdmin: z.string().trim().max(1500).optional(),
      respondidoPor: z.string().trim().max(120).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const patch: Record<string, unknown> = {};
  if (isAdmin) {
    if (parsed.data.status !== undefined) patch.status = parsed.data.status;
    if (parsed.data.prioridade !== undefined) patch.prioridade = parsed.data.prioridade;
    if (parsed.data.modulo !== undefined) patch.modulo = parsed.data.modulo;
    if (parsed.data.respostaAdmin !== undefined) patch.respostaAdmin = parsed.data.respostaAdmin;
    if (parsed.data.respondidoPor !== undefined) patch.respondidoPor = parsed.data.respondidoPor;
  } else {
    if (parsed.data.titulo !== undefined) patch.titulo = parsed.data.titulo;
    if (parsed.data.descricao !== undefined) patch.descricao = parsed.data.descricao;
    if (parsed.data.modulo !== undefined) patch.modulo = parsed.data.modulo;
    if (parsed.data.prioridade !== undefined) patch.prioridade = parsed.data.prioridade;
  }
  const nowIso = new Date().toISOString();
  Object.assign(ticket, patch, { updatedAt: nowIso });
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'improvement_tickets',
    action: 'update',
    docId: ticket.id,
    payload: patch,
    createdAt: nowIso,
    sourceKeyNome: `Usuário ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: ticket });
});

app.delete('/api/workspace/tickets/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.improvementTickets.length;
  store.improvementTickets = store.improvementTickets.filter((t) => t.id !== req.params.id);
  if (store.improvementTickets.length === prev) {
    res.status(404).json({ error: 'Chamado não encontrado.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'improvement_tickets',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

// Bulk import for fleet managers and Admin TI
app.post('/api/workspace/bulk-import', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'gestor_frota'])) {
    res.status(403).json({ error: 'Sem permissão para importar planilhas.' });
    return;
  }
  const parsed = z
    .object({
      target: z.enum(['buses', 'lines', 'fuel_logs', 'mileage_logs', 'maintenances', 'financial_entries']),
      rows: z.array(z.record(z.string(), z.unknown())).max(1000),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Lote de importação inválido.' });
    return;
  }
  const store = loadStore();
  const nowIso = new Date().toISOString();
  const uid = req.adminUser!.uid;
  const prefixMap = {
    buses: 'bus',
    lines: 'lin',
    fuel_logs: 'fuel',
    mileage_logs: 'km',
    maintenances: 'mnt',
    financial_entries: 'fin',
  };
  let count = 0;
  for (const row of parsed.data.rows) {
    const id = createDocId(prefixMap[parsed.data.target]);
    const payload = {
      ...row,
      ...(parsed.data.target !== 'buses' && parsed.data.target !== 'lines' ? { origem: 'planilha' } : {}),
      createdBy: uid,
    };
    const item = { id, ...payload, createdAt: nowIso, updatedAt: nowIso };
    if (parsed.data.target === 'buses') store.buses.push(item as Bus);
    else if (parsed.data.target === 'lines') store.lines.push(item as BusLine);
    else if (parsed.data.target === 'fuel_logs') store.fuelLogs.unshift(item as FuelLog);
    else if (parsed.data.target === 'mileage_logs') store.mileageLogs.unshift(item as MileageLog);
    else if (parsed.data.target === 'maintenances') store.maintenances.unshift(item as Maintenance);
    else if (parsed.data.target === 'financial_entries') {
      if (!hasWorkspaceRole(req, ['admin_ti', 'gestor'])) continue;
      store.financialEntries.unshift(item as FinancialEntry);
    }
    store.pendingMutations.push({
      mutationId: crypto.randomUUID(),
      collection: parsed.data.target,
      action: 'create',
      docId: id,
      payload,
      createdAt: nowIso,
      sourceKeyNome: `Importação ${req.adminUser!.nome || ''}`.trim(),
    });
    count += 1;
  }
  saveStore(store);
  res.status(201).json({ ok: true, imported: count });
});

// ---------------------------------------------------------------------------
// RH & Saúde Ocupacional (/api/workspace/hr-*) — admin_ti | rh | gestor
// ---------------------------------------------------------------------------
const hrEmployeeSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  matricula: z.string().trim().max(32).optional(),
  cpf: z.string().trim().max(20).optional(),
  cargo: z.string().trim().min(2).max(80),
  setor: z.enum(['operacao', 'manutencao', 'administracao', 'rh', 'ti']),
  dataAdmissao: z.string().regex(dateRegex),
  dataNascimento: z.string().regex(dateRegex).optional(),
  telefone: z.string().trim().max(32).optional(),
  contatoEmergencia: z.string().trim().max(140).optional(),
  tipoSanguineo: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'nao_informado']).optional(),
  alergiasCondicoes: z.string().trim().max(400).optional(),
  cnhNumero: z.string().trim().max(24).optional(),
  cnhCategoria: z.string().trim().max(12).optional(),
  cnhValidade: z.string().regex(dateRegex).optional(),
  toxicologicoValidade: z.string().regex(dateRegex).optional(),
  status: z.enum(['ativo', 'ferias', 'afastado', 'desligado']),
  usuarioVinculadoUid: z.string().trim().max(128).optional(),
  observacoes: z.string().trim().max(600).optional(),
});

app.post('/api/workspace/hr-employees', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'rh', 'gestor'])) {
    res.status(403).json({ error: 'Sem permissão para cadastrar colaboradores no RH.' });
    return;
  }
  const parsed = hrEmployeeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do colaborador inválidos.' });
    return;
  }
  const store = loadStore();
  const id = createDocId('emp');
  const nowIso = new Date().toISOString();
  const employee: HrEmployee = {
    id,
    ...parsed.data,
    createdBy: req.adminUser!.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.hrEmployees.push(employee);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_employees',
    action: 'create',
    docId: id,
    payload: { ...parsed.data },
    createdAt: nowIso,
    sourceKeyNome: `RH ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.status(201).json({ data: employee });
});

app.patch('/api/workspace/hr-employees/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'rh', 'gestor'])) {
    res.status(403).json({ error: 'Sem permissão para editar fichas do RH.' });
    return;
  }
  const parsed = hrEmployeeSchema
    .extend({
      matricula: z.string().trim().max(32).nullable().optional(),
      cpf: z.string().trim().max(20).nullable().optional(),
      dataNascimento: z.string().regex(dateRegex).nullable().optional(),
      telefone: z.string().trim().max(32).nullable().optional(),
      contatoEmergencia: z.string().trim().max(140).nullable().optional(),
      alergiasCondicoes: z.string().trim().max(400).nullable().optional(),
      cnhNumero: z.string().trim().max(24).nullable().optional(),
      cnhCategoria: z.string().trim().max(12).nullable().optional(),
      cnhValidade: z.string().regex(dateRegex).nullable().optional(),
      toxicologicoValidade: z.string().regex(dateRegex).nullable().optional(),
      usuarioVinculadoUid: z.string().trim().max(128).nullable().optional(),
      observacoes: z.string().trim().max(600).nullable().optional(),
    })
    .partial()
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos para atualizar colaborador.' });
    return;
  }
  const store = loadStore();
  const emp = store.hrEmployees.find((e) => e.id === req.params.id);
  if (!emp) {
    res.status(404).json({ error: 'Colaborador não encontrado.' });
    return;
  }
  const p = parsed.data;
  if (p.nome !== undefined) emp.nome = p.nome;
  if (p.cargo !== undefined) emp.cargo = p.cargo;
  if (p.setor !== undefined) emp.setor = p.setor;
  if (p.dataAdmissao !== undefined) emp.dataAdmissao = p.dataAdmissao;
  if (p.status !== undefined) emp.status = p.status;
  if (p.tipoSanguineo !== undefined) emp.tipoSanguineo = p.tipoSanguineo;

  const optKeys = [
    'matricula',
    'cpf',
    'dataNascimento',
    'telefone',
    'contatoEmergencia',
    'alergiasCondicoes',
    'cnhNumero',
    'cnhCategoria',
    'cnhValidade',
    'toxicologicoValidade',
    'usuarioVinculadoUid',
    'observacoes',
  ] as const;
  for (const key of optKeys) {
    const val = p[key];
    if (val === null || val === '') delete emp[key];
    else if (val !== undefined) emp[key] = val;
  }
  const nowIso = new Date().toISOString();
  emp.updatedAt = nowIso;

  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_employees',
    action: 'update',
    docId: emp.id,
    payload: { ...p },
    createdAt: nowIso,
    sourceKeyNome: `RH ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: emp });
});

app.delete('/api/workspace/hr-employees/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.hrEmployees.length;
  store.hrEmployees = store.hrEmployees.filter((e) => e.id !== req.params.id);
  if (store.hrEmployees.length === prev) {
    res.status(404).json({ error: 'Colaborador não encontrado.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_employees',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

const hrExamSchema = z.object({
  employeeId: z.string().trim().min(1).max(128),
  tipo: z.enum([
    'admissional',
    'periodico',
    'toxicologico',
    'audiometria',
    'acuidade_visual',
    'eletrocardiograma',
    'glicemia_hemograma',
    'retorno_trabalho',
    'mudanca_funcao',
    'demissional',
    'vacina',
  ]),
  descricao: z.string().trim().min(2).max(240),
  dataRealizacao: z.string().regex(dateRegex),
  dataVencimento: z.string().regex(dateRegex).optional(),
  clinicaMedico: z.string().trim().max(140).optional(),
  crmMedico: z.string().trim().max(40).optional(),
  resultado: z.enum(['apto', 'apto_restricoes', 'inapto_temporario', 'pendente']),
  restricoesObservacoes: z.string().trim().max(500).optional(),
  status: z.enum(['agendado', 'realizado', 'vencido', 'cancelado']),
  custo: z.number().min(0).max(1_000_000).optional(),
  origem: z.enum(['web', 'planilha', 'api_openbot', 'android']).default('web'),
});

app.post('/api/workspace/hr-exams', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'rh', 'gestor'])) {
    res.status(403).json({ error: 'Sem permissão para registrar exames no RH.' });
    return;
  }
  const parsed = hrExamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do exame inválidos.' });
    return;
  }
  const store = loadStore();
  const emp = store.hrEmployees.find((e) => e.id === parsed.data.employeeId);
  if (!emp) {
    res.status(404).json({ error: 'Colaborador não encontrado.' });
    return;
  }
  const id = createDocId('exm');
  const nowIso = new Date().toISOString();
  const payload = {
    ...parsed.data,
    employeeNome: emp.nome,
  };
  const exam: HrExam = {
    id,
    ...payload,
    createdBy: req.adminUser!.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.hrExams.unshift(exam);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_exams',
    action: 'create',
    docId: id,
    payload,
    createdAt: nowIso,
    sourceKeyNome: `RH ${req.adminUser!.nome || ''}`.trim(),
  });
  if (
    parsed.data.tipo === 'toxicologico' &&
    parsed.data.status === 'realizado' &&
    parsed.data.dataVencimento &&
    (!emp.toxicologicoValidade || parsed.data.dataVencimento > emp.toxicologicoValidade)
  ) {
    emp.toxicologicoValidade = parsed.data.dataVencimento;
    emp.updatedAt = nowIso;
    store.pendingMutations.push({
      mutationId: crypto.randomUUID(),
      collection: 'hr_employees',
      action: 'update',
      docId: emp.id,
      payload: { toxicologicoValidade: parsed.data.dataVencimento },
      createdAt: nowIso,
      sourceKeyNome: `RH ${req.adminUser!.nome || ''}`.trim(),
    });
  }
  saveStore(store);
  res.status(201).json({ data: exam });
});

app.patch('/api/workspace/hr-exams/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'rh', 'gestor'])) {
    res.status(403).json({ error: 'Sem permissão para atualizar exames.' });
    return;
  }
  const parsed = hrExamSchema
    .omit({ employeeId: true, origem: true })
    .extend({
      dataVencimento: z.string().regex(dateRegex).nullable().optional(),
      clinicaMedico: z.string().trim().max(140).nullable().optional(),
      crmMedico: z.string().trim().max(40).nullable().optional(),
      restricoesObservacoes: z.string().trim().max(500).nullable().optional(),
      custo: z.number().min(0).max(1_000_000).nullable().optional(),
    })
    .partial()
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos para atualizar exame.' });
    return;
  }
  const store = loadStore();
  const exam = store.hrExams.find((x) => x.id === req.params.id);
  if (!exam) {
    res.status(404).json({ error: 'Exame não encontrado.' });
    return;
  }
  const p = parsed.data;
  if (p.tipo !== undefined) exam.tipo = p.tipo;
  if (p.descricao !== undefined) exam.descricao = p.descricao;
  if (p.dataRealizacao !== undefined) exam.dataRealizacao = p.dataRealizacao;
  if (p.resultado !== undefined) exam.resultado = p.resultado;
  if (p.status !== undefined) exam.status = p.status;
  if (p.dataVencimento === null || p.dataVencimento === '') delete exam.dataVencimento;
  else if (p.dataVencimento !== undefined) exam.dataVencimento = p.dataVencimento;
  if (p.clinicaMedico === null || p.clinicaMedico === '') delete exam.clinicaMedico;
  else if (p.clinicaMedico !== undefined) exam.clinicaMedico = p.clinicaMedico;
  if (p.crmMedico === null || p.crmMedico === '') delete exam.crmMedico;
  else if (p.crmMedico !== undefined) exam.crmMedico = p.crmMedico;
  if (p.restricoesObservacoes === null || p.restricoesObservacoes === '') delete exam.restricoesObservacoes;
  else if (p.restricoesObservacoes !== undefined) exam.restricoesObservacoes = p.restricoesObservacoes;
  if (p.custo === null) delete exam.custo;
  else if (p.custo !== undefined) exam.custo = p.custo;

  const nowIso = new Date().toISOString();
  exam.updatedAt = nowIso;
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_exams',
    action: 'update',
    docId: exam.id,
    payload: { ...p },
    createdAt: nowIso,
    sourceKeyNome: `RH ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: exam });
});

app.delete('/api/workspace/hr-exams/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.hrExams.length;
  store.hrExams = store.hrExams.filter((x) => x.id !== req.params.id);
  if (store.hrExams.length === prev) {
    res.status(404).json({ error: 'Exame não encontrado.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_exams',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

const hrLeaveSchema = z.object({
  employeeId: z.string().trim().min(1).max(128),
  tipo: z.enum([
    'atestado_medico',
    'acidente_trabalho',
    'licenca_medica',
    'acompanhamento_cronico',
    'restricao_temporaria',
  ]),
  dataInicio: z.string().regex(dateRegex),
  dataFim: z.string().regex(dateRegex),
  diasAfastamento: z.number().int().min(1).max(3650),
  cidGrupo: z.string().trim().max(40).optional(),
  medicoClinica: z.string().trim().max(140).optional(),
  status: z.enum(['ativo', 'encerrado']),
  observacoes: z.string().trim().max(500).optional(),
});

app.post('/api/workspace/hr-medical-leaves', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'rh', 'gestor'])) {
    res.status(403).json({ error: 'Sem permissão para registrar atestados/afastamentos.' });
    return;
  }
  const parsed = hrLeaveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados do atestado inválidos.' });
    return;
  }
  const store = loadStore();
  const emp = store.hrEmployees.find((e) => e.id === parsed.data.employeeId);
  if (!emp) {
    res.status(404).json({ error: 'Colaborador não encontrado.' });
    return;
  }
  const id = createDocId('med');
  const nowIso = new Date().toISOString();
  const payload = {
    ...parsed.data,
    employeeNome: emp.nome,
  };
  const leave: HrMedicalLeave = {
    id,
    ...payload,
    createdBy: req.adminUser!.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.hrMedicalLeaves.unshift(leave);
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_medical_leaves',
    action: 'create',
    docId: id,
    payload,
    createdAt: nowIso,
    sourceKeyNome: `RH ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.status(201).json({ data: leave });
});

app.patch('/api/workspace/hr-medical-leaves/:id', requireAnyFirebaseUser, (req: AuthedApiRequest, res) => {
  if (!hasWorkspaceRole(req, ['admin_ti', 'rh', 'gestor'])) {
    res.status(403).json({ error: 'Sem permissão para atualizar atestados.' });
    return;
  }
  const parsed = hrLeaveSchema
    .omit({ employeeId: true })
    .extend({
      cidGrupo: z.string().trim().max(40).nullable().optional(),
      medicoClinica: z.string().trim().max(140).nullable().optional(),
      observacoes: z.string().trim().max(500).nullable().optional(),
    })
    .partial()
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos para atualizar atestado.' });
    return;
  }
  const store = loadStore();
  const leave = store.hrMedicalLeaves.find((l) => l.id === req.params.id);
  if (!leave) {
    res.status(404).json({ error: 'Registro não encontrado.' });
    return;
  }
  const p = parsed.data;
  if (p.tipo !== undefined) leave.tipo = p.tipo;
  if (p.dataInicio !== undefined) leave.dataInicio = p.dataInicio;
  if (p.dataFim !== undefined) leave.dataFim = p.dataFim;
  if (p.diasAfastamento !== undefined) leave.diasAfastamento = p.diasAfastamento;
  if (p.status !== undefined) leave.status = p.status;
  if (p.cidGrupo === null || p.cidGrupo === '') delete leave.cidGrupo;
  else if (p.cidGrupo !== undefined) leave.cidGrupo = p.cidGrupo;
  if (p.medicoClinica === null || p.medicoClinica === '') delete leave.medicoClinica;
  else if (p.medicoClinica !== undefined) leave.medicoClinica = p.medicoClinica;
  if (p.observacoes === null || p.observacoes === '') delete leave.observacoes;
  else if (p.observacoes !== undefined) leave.observacoes = p.observacoes;

  const nowIso = new Date().toISOString();
  leave.updatedAt = nowIso;
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_medical_leaves',
    action: 'update',
    docId: leave.id,
    payload: { ...p },
    createdAt: nowIso,
    sourceKeyNome: `RH ${req.adminUser!.nome || ''}`.trim(),
  });
  saveStore(store);
  res.json({ data: leave });
});

app.delete('/api/workspace/hr-medical-leaves/:id', requireAdminFirebaseToken, (req, res) => {
  const store = loadStore();
  const prev = store.hrMedicalLeaves.length;
  store.hrMedicalLeaves = store.hrMedicalLeaves.filter((l) => l.id !== req.params.id);
  if (store.hrMedicalLeaves.length === prev) {
    res.status(404).json({ error: 'Registro não encontrado.' });
    return;
  }
  store.pendingMutations.push({
    mutationId: crypto.randomUUID(),
    collection: 'hr_medical_leaves',
    action: 'delete',
    docId: req.params.id,
    payload: {},
    createdAt: new Date().toISOString(),
    sourceKeyNome: 'Admin TI',
  });
  saveStore(store);
  res.json({ ok: true });
});

registerOpenBotRoutes(app, { requireApiKey, requireAnyValidApiKey });
registerCrmRoutes(app, { requireAnyFirebaseUser, requireAdminFirebaseToken });

// Return JSON 404 for unknown /api/* paths
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint de API não encontrado.' });
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Assets
// ---------------------------------------------------------------------------
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Amambai Garagem de Ônibus ativo em http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Erro ao iniciar servidor:', err);
  process.exit(1);
});
