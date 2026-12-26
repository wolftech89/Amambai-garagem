import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  Smartphone,
  Wifi,
  WifiOff,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { isOwnerTiUser, testConnection } from '../firebase';
import { formatDateTimeBR } from '../utils/format';

interface HealthPayload {
  status: string;
  service: string;
  version: string;
  lastSyncedAt: string | null;
  counts?: {
    buses: number;
    lines: number;
    fuelLogs: number;
    maintenances: number;
  };
}

interface AdminSystemStatusPayload {
  ok: boolean;
  serverTime: string;
  uptimeSeconds: number;
  nodeVersion: string;
  memoryRssMb: number;
  lastSyncedAt: string | null;
  pendingMutationsCount: number;
  activeApiKeysCount: number;
  totalApiKeysCount: number;
  auditLogsCount: number;
  integrations: {
    geminiConfigured: boolean;
    telegramConfigured: boolean;
    whatsappConfigured: boolean;
    whatsappProvider: string;
    asaasConfigured: boolean;
    databaseUrlConfigured: boolean;
    redisUrlConfigured: boolean;
  };
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export const SystemStatusView: React.FC = () => {
  const { user, profile, authMode, role, emailVerified, getIdToken } = useAuth();
  const {
    buses,
    lines,
    fuelLogs,
    mileageLogs,
    maintenances,
    improvementTickets,
    hrEmployees,
    hrExams,
    lastApiSyncAt,
  } = useData();
  const isOnline = useOnlineStatus();
  const isOwnerTi = isOwnerTiUser(profile?.email || user?.email);
  const isAdmin = role === 'admin_ti' || isOwnerTi;
  const canSeeHr = role === 'admin_ti' || role === 'gestor' || role === 'rh' || isOwnerTi;

  const [checking, setChecking] = useState(true);
  const [checkedAt, setCheckedAt] = useState<string>('');
  const [firestoreProbe, setFirestoreProbe] = useState<{ ok: boolean; latencyMs: number; error?: string } | null>(null);
  const [apiProbe, setApiProbe] = useState<{
    ok: boolean;
    latencyMs: number;
    payload?: HealthPayload;
    error?: string;
  } | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminSystemStatusPayload | null>(null);
  const [swActive, setSwActive] = useState<'ativo' | 'nao_registrado' | 'indisponivel'>('indisponivel');
  const [standaloneMode, setStandaloneMode] = useState(false);

  const runDiagnostics = useCallback(async () => {
    setChecking(true);
    try {
      if (typeof window !== 'undefined') {
        setStandaloneMode(
          window.matchMedia('(display-mode: standalone)').matches ||
            Boolean((window.navigator as unknown as { standalone?: boolean }).standalone)
        );
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          setSwActive(reg?.active ? 'ativo' : 'nao_registrado');
        } else {
          setSwActive('indisponivel');
        }
      }

      const [fsRes, apiRes] = await Promise.all([
        testConnection(),
        (async () => {
          const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
          try {
            const res = await fetch('/api/v1/health');
            const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
            if (!res.ok) {
              return { ok: false, latencyMs: Math.round(end - start), error: `HTTP ${res.status}` };
            }
            const payload = (await res.json()) as HealthPayload;
            return { ok: true, latencyMs: Math.max(1, Math.round(end - start)), payload };
          } catch (err) {
            const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
            return {
              ok: false,
              latencyMs: Math.round(end - start),
              error: err instanceof Error ? err.message : 'Sem resposta',
            };
          }
        })(),
      ]);

      setFirestoreProbe(fsRes);
      setApiProbe(apiRes);

      if (isAdmin) {
        try {
          const token = await getIdToken();
          if (token) {
            const res = await fetch('/api/admin/system-status', {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
              setAdminStatus((await res.json()) as AdminSystemStatusPayload);
            }
          }
        } catch {
          // Transient error
        }
      }

      setCheckedAt(new Date().toISOString());
    } finally {
      setChecking(false);
    }
  }, [getIdToken, isAdmin]);

  useEffect(() => {
    void runDiagnostics();
  }, [runDiagnostics]);

  const openMaintCount = maintenances.filter((m) => m.status !== 'concluida').length;
  const openTicketsCount = improvementTickets.filter(
    (t) => t.status === 'aberto' || t.status === 'em_analise' || t.status === 'em_desenvolvimento'
  ).length;

  const overallHealthy = isOnline && Boolean(firestoreProbe?.ok) && Boolean(apiProbe?.ok);

  return (
    <div className="space-y-6">
      {/* Banner de diagnóstico geral */}
      <section className="hud-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
              overallHealthy
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-400'
                : 'bg-amber-500/15 border-amber-400/40 text-amber-400'
            }`}
          >
            {overallHealthy ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          </div>
          <div>
            <h2 className="font-scifi text-base font-semibold text-white">
              {checking
                ? 'Verificando serviços em tempo real...'
                : overallHealthy
                  ? 'Todos os serviços operacionais'
                  : 'Atenção: verifique a conectividade de um dos serviços'}
            </h2>
            <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
              Última verificação: {checkedAt ? formatDateTimeBR(checkedAt) : 'Executando...'}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={checking}
          onClick={() => void runDiagnostics()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded border border-cyan-400/50 bg-cyan-500/15 text-cyan-100 text-xs font-medium hover:bg-cyan-500/25 disabled:opacity-60 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'Testando...' : 'Testar novamente'}
        </button>
      </section>

      {/* Probes em tempo real */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="hud-panel p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Banco em nuvem (Firestore)</span>
            <Database className="w-4 h-4 text-cyan-400" />
          </div>
          <p className={`font-scifi text-xl font-semibold ${firestoreProbe?.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
            {firestoreProbe ? (firestoreProbe.ok ? 'Conectado' : 'Offline') : 'Testando...'}
          </p>
          <p className="text-xs font-mono text-slate-400 tabular-nums">
            Latência: {firestoreProbe ? `${firestoreProbe.latencyMs} ms` : '—'}
          </p>
        </div>

        <div className="hud-panel p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Servidor &amp; API</span>
            <Server className="w-4 h-4 text-cyan-400" />
          </div>
          <p className={`font-scifi text-xl font-semibold ${apiProbe?.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
            {apiProbe ? (apiProbe.ok ? 'Operacional' : 'Indisponível') : 'Testando...'}
          </p>
          <p className="text-xs font-mono text-slate-400 tabular-nums">
            {apiProbe?.ok
              ? `Resposta em ${apiProbe.latencyMs} ms · v${apiProbe.payload?.version || '1.0'}`
              : apiProbe?.error || 'Aguardando'}
          </p>
        </div>

        <div className="hud-panel p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Conexão do dispositivo</span>
            {isOnline ? <Wifi className="w-4 h-4 text-emerald-400" /> : <WifiOff className="w-4 h-4 text-amber-400" />}
          </div>
          <p className={`font-scifi text-xl font-semibold ${isOnline ? 'text-emerald-400' : 'text-amber-400'}`}>
            {isOnline ? 'Online' : 'Sem internet'}
          </p>
          <p className="text-xs font-mono text-slate-400">
            {authMode === 'local'
              ? 'Autenticação: Login local ativo'
              : `E-mail: ${emailVerified ? 'Verificado' : 'Pendente'}`}
          </p>
        </div>

        <div className="hud-panel p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Aplicativo PWA / Cache</span>
            <Smartphone className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="font-scifi text-xl font-semibold text-white">
            {standaloneMode ? 'App instalado' : 'Navegador Web'}
          </p>
          <p className="text-xs font-mono text-slate-400">
            Service Worker: {swActive === 'ativo' ? 'Ativo' : swActive === 'nao_registrado' ? 'Standby' : 'Indisponível'}
          </p>
        </div>
      </section>

      {/* Volumetria sincronizada */}
      <section className="hud-panel p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <h2 className="font-scifi text-base font-semibold text-white">
              Registros sincronizados nesta sessão
            </h2>
          </div>
          {lastApiSyncAt && (
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Espelho atualizado: {formatDateTimeBR(lastApiSyncAt)}
            </span>
          )}
        </div>

        <div className={`grid grid-cols-2 sm:grid-cols-3 ${canSeeHr ? 'lg:grid-cols-4 xl:grid-cols-8' : 'lg:grid-cols-6'} gap-3 font-mono tabular-nums`}>
          {[
            { label: 'Ônibus', value: buses.length },
            { label: 'Linhas', value: lines.length },
            { label: 'Abastecimentos', value: fuelLogs.length },
            { label: 'Leituras KM', value: mileageLogs.length },
            { label: 'Manut. abertas', value: openMaintCount },
            { label: 'Melhorias abertas', value: openTicketsCount },
            ...(canSeeHr
              ? [
                  { label: 'Prontuários RH', value: hrEmployees.length },
                  { label: 'Exames RH', value: hrExams.length },
                ]
              : []),
          ].map((item) => (
            <div key={item.label} className="p-3.5 rounded-lg border border-slate-700/45 bg-[#10151D]">
              <p className="text-[11px] font-sans text-slate-400">{item.label}</p>
              <p className="mt-1 text-xl font-semibold text-cyan-200">{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Telemetria avançada (visível apenas para Admin TI / Rodrigo) */}
      {isAdmin && adminStatus && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <section className="hud-panel p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-cyan-400" />
              <h2 className="font-scifi text-base font-semibold text-white">
                Telemetria do processo servidor
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
              <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D]">
                <span className="block text-[11px] font-sans text-slate-400">Tempo ativo</span>
                <span className="text-sm font-semibold text-white">{formatUptime(adminStatus.uptimeSeconds)}</span>
              </div>
              <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D]">
                <span className="block text-[11px] font-sans text-slate-400">Memória RSS</span>
                <span className="text-sm font-semibold text-white">{adminStatus.memoryRssMb} MB</span>
              </div>
              <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D]">
                <span className="block text-[11px] font-sans text-slate-400">Runtime</span>
                <span className="text-sm font-semibold text-cyan-200">{adminStatus.nodeVersion}</span>
              </div>
              <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D]">
                <span className="block text-[11px] font-sans text-slate-400">Chaves API ativas</span>
                <span className="text-sm font-semibold text-white">
                  {adminStatus.activeApiKeysCount}/{adminStatus.totalApiKeysCount}
                </span>
              </div>
              <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D]">
                <span className="block text-[11px] font-sans text-slate-400">Fila pendente</span>
                <span
                  className={`text-sm font-semibold ${
                    adminStatus.pendingMutationsCount > 0 ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {adminStatus.pendingMutationsCount}
                </span>
              </div>
              <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D]">
                <span className="block text-[11px] font-sans text-slate-400">Logs de auditoria</span>
                <span className="text-sm font-semibold text-white">{adminStatus.auditLogsCount}</span>
              </div>
            </div>
          </section>

          <section className="hud-panel p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-400" />
              <h2 className="font-scifi text-base font-semibold text-white">
                Estado das integrações externas
              </h2>
            </div>
            <div className="divide-y divide-slate-800/80 text-xs">
              {[
                { label: 'Gemini AI (GEMINI_API_KEY)', ok: adminStatus.integrations.geminiConfigured },
                { label: 'Telegram Bot (TELEGRAM_BOT_TOKEN)', ok: adminStatus.integrations.telegramConfigured },
                {
                  label: `WhatsApp (${adminStatus.integrations.whatsappProvider})`,
                  ok: adminStatus.integrations.whatsappConfigured,
                },
                { label: 'Asaas Cobranças (ASAAS_API_KEY)', ok: adminStatus.integrations.asaasConfigured },
              ].map((item) => (
                <div key={item.label} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-300">{item.label}</span>
                  <span className={`font-mono font-semibold ${item.ok ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {item.ok ? 'Configurado' : 'Pendente'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
