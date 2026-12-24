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
import { registerOpenBotRoutes } from './server/openbotRoutes.ts';
import {
  appendAuditLog,
  createDocId,
  generateApiKeySecret,
  loadStore,
  sanitizePublicKey,
  saveStore,
  verifyApiKey,
  type StoredApiKey,
} from './server/store.ts';
import type {
  ApiScope,
  Bus,
  BusLine,
  ChatMessage,
  FinancialEntry,
  FuelLog,
  Maintenance,
  MileageLog,
} from './src/types.ts';
import type { DirectoryUser } from './server/store.ts';

const BOOTSTRAPPED_ADMIN_EMAIL = 'rodrigolonewolf@gmail.com';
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

interface AuthedApiRequest extends Request {
  apiKey?: StoredApiKey;
  adminUser?: { uid: string; email: string };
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

async function requireAdminFirebaseToken(req: AuthedApiRequest, res: Response, next: NextFunction) {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    res.status(401).json({ error: 'Token de autenticação ausente.' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email || '').toLowerCase();
    const isVerified = decoded.email_verified === true;
    const store = loadStore();
    const isBootstrapped = isVerified && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const isRegisteredAdmin = isVerified && store.adminUids.includes(decoded.uid);

    if (!isBootstrapped && !isRegisteredAdmin) {
      res.status(403).json({ error: 'Acesso restrito ao Administrador de T.I.' });
      return;
    }

    req.adminUser = { uid: decoded.uid, email };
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
  const users = store.directoryUsers.map((u) => ({
    id: u.id,
    name: u.name,
    type: 'user' as const,
    subtitle: u.role,
  }));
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
    ...users,
    ...agents,
  ];
}

const createMessageSchema = z.object({
  recipientId: z.string().trim().min(1).max(128),
  body: z.string().trim().min(1).max(2000),
});

async function requireAnyFirebaseUser(req: AuthedApiRequest, res: Response, next: NextFunction) {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    res.status(401).json({ error: 'Token de autenticação ausente.' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.adminUser = { uid: decoded.uid, email: (decoded.email || '').toLowerCase() };
    next();
  } catch {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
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
    directoryUsers?: DirectoryUser[];
    adminUids?: string[];
  };
  const store = loadStore();
  if (Array.isArray(body.buses)) store.buses = body.buses;
  if (Array.isArray(body.lines)) store.lines = body.lines;
  if (Array.isArray(body.fuelLogs)) store.fuelLogs = body.fuelLogs;
  if (Array.isArray(body.mileageLogs)) store.mileageLogs = body.mileageLogs;
  if (Array.isArray(body.maintenances)) store.maintenances = body.maintenances;
  if (Array.isArray(body.financialEntries)) store.financialEntries = body.financialEntries;
  if (Array.isArray(body.directoryUsers)) store.directoryUsers = body.directoryUsers;
  if (Array.isArray(body.messages)) {
    const merged = new Map<string, ChatMessage>();
    for (const m of store.messages) merged.set(m.id, m);
    for (const m of body.messages) merged.set(m.id, m);
    store.messages = Array.from(merged.values())
      .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso))
      .slice(-500);
  }
  if (Array.isArray(body.adminUids)) {
    store.adminUids = Array.from(new Set(body.adminUids.filter((u) => typeof u === 'string')));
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
