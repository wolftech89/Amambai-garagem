import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Power,
  Play,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  ALL_API_SCOPES,
  type ApiAuditLog,
  type ApiKeyInfo,
  type ApiScope,
} from '../types';
import { formatDateTimeBR } from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export const ApiConsoleView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { getIdToken } = useAuth();
  const { lastApiSyncAt, syncingApi, syncWithRestApi } = useData();
  const { showToast } = useToast();

  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [logs, setLogs] = useState<ApiAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newScopes, setNewScopes] = useState<ApiScope[]>([
    'crm:read',
    'crm:write',
    'messages:read',
    'messages:write',
    'fleet:read',
    'lines:read',
    'maintenance:read',
  ]);
  const [creating, setCreating] = useState(false);

  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revealedName, setRevealedName] = useState<string>('Agente OpenBot');
  const [copied, setCopied] = useState(false);

  // Interactive API tester
  const [testEndpoint, setTestEndpoint] = useState('/api/v1/fleet');
  const [testKey, setTestKey] = useState('');
  const [testOutput, setTestOutput] = useState<string>('');
  const [testing, setTesting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const token = await getIdToken();
      if (!token) return;
      const [keysRes, logsRes] = await Promise.all([
        fetch('/api/admin/keys', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/logs', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (keysRes.ok) {
        const kJson = (await keysRes.json()) as {
          data: ApiKeyInfo[];
          pendingMutationsCount: number;
        };
        setKeys(kJson.data);
        setPendingCount(kJson.pendingMutationsCount || 0);
      }
      if (logsRes.ok) {
        const lJson = (await logsRes.json()) as { data: ApiAuditLog[] };
        setLogs(lJson.data);
      }
    } catch {
      showToast('Erro ao carregar chaves da API.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (openCreateSignal > 0) {
      setNewName('');
      setCreateOpen(true);
    }
  }, [openCreateSignal]);

  const toggleScope = (scope: ApiScope) => {
    setNewScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newScopes.length === 0) {
      showToast('Selecione ao menos uma permissão para a chave.', 'error');
      return;
    }
    setCreating(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sessão expirada.');
      const res = await fetch('/api/admin/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nome: newName.trim(), scopes: newScopes }),
      });
      const json = (await res.json()) as { plainKey?: string; error?: string };
      if (!res.ok) throw new Error(json.error || 'Erro ao criar chave.');
      setCreateOpen(false);
      setRevealedName(newName.trim() || 'Agente OpenBot');
      setRevealedKey(json.plainKey || null);
      if (json.plainKey) setTestKey(json.plainKey);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao criar chave.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (key: ApiKeyInfo) => {
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(`/api/admin/keys/${key.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ativo: !key.ativo }),
      });
      if (!res.ok) throw new Error();
      showToast(key.ativo ? 'Chave revogada.' : 'Chave reativada.', 'success');
      await loadData();
    } catch {
      showToast('Erro ao atualizar chave.', 'error');
    }
  };

  const handleDelete = async (key: ApiKeyInfo) => {
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(`/api/admin/keys/${key.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error();
      showToast('Chave removida permanentemente.', 'success');
      await loadData();
    } catch {
      showToast('Erro ao excluir chave.', 'error');
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      showToast('Copiado para a área de transferência.', 'success');
    } catch {
      showToast('Selecione e copie o texto manualmente.', 'error');
    }
  };

  const handleTestCall = async () => {
    setTesting(true);
    try {
      const headers: Record<string, string> = {};
      if (testKey.trim()) headers['X-API-Key'] = testKey.trim();
      const res = await fetch(testEndpoint, { headers });
      const body = await res.json();
      setTestOutput(`HTTP ${res.status}\n\n${JSON.stringify(body, null, 2)}`);
      void loadData();
    } catch (err) {
      setTestOutput(err instanceof Error ? err.message : 'Erro na requisição.');
    } finally {
      setTesting(false);
    }
  };

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://seu-app';

  return (
    <div className="space-y-6">
      {/* Status de sincronização */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-900">Sincronização com o banco em nuvem</h2>
          <p className="text-xs text-slate-600 font-mono tabular-nums">
            Última sincronização: {lastApiSyncAt ? formatDateTimeBR(lastApiSyncAt) : 'Ainda não sincronizado'}
            {pendingCount > 0 ? ` · ${pendingCount} alteração(ões) da API aguardando` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/v1/openapi.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            OpenAPI 3.0
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            disabled={syncingApi}
            onClick={() => void syncWithRestApi(false).then(() => loadData())}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingApi ? 'animate-spin' : ''}`} />
            Sincronizar agora
          </button>
        </div>
      </div>

      {/* Lista de chaves */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Chaves de API ativas e revogadas</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cada chave armazena apenas um hash criptográfico (scrypt) e respeita exclusivamente os escopos marcados.
          </p>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Carregando chaves...</div>
        ) : keys.length === 0 ? (
          <div className="p-8 text-center">
            <KeyRound className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-900">Nenhuma chave de API criada</p>
            <p className="mt-1 text-xs text-slate-500">
              Gere uma chave para que os agentes da OpenBot e o futuro app Android acessem a API REST.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {keys.map((k) => (
              <div key={k.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-slate-900">{k.nome}</span>
                    <span className={`text-xs font-medium ${k.ativo ? 'text-emerald-700' : 'text-red-700'}`}>
                      {k.ativo ? 'Ativa' : 'Revogada'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-600">
                    {k.prefixo}•••••••••••••••• · Último uso: {k.ultimoUsoEm ? formatDateTimeBR(k.ultimoUsoEm) : 'Nunca'}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500">
                    Escopos: {k.scopes.join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(k)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" />
                    {k.ativo ? 'Revogar' : 'Reativar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(k)}
                    className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                    aria-label="Excluir chave"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Testador e guia rápido */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Testar chamada REST</h2>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Endpoint (GET)</label>
              <select
                value={testEndpoint}
                onChange={(e) => setTestEndpoint(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
              >
                <option value="/api/v1/health">/api/v1/health (público)</option>
                <option value="/api/v1/openbot/manifest">/api/v1/openbot/manifest (autoconexão OpenBot)</option>
                <option value="/api/v1/crm/context">/api/v1/crm/context (crm:read)</option>
                <option value="/api/v1/crm/processes">/api/v1/crm/processes (crm:read)</option>
                <option value="/api/v1/crm/approvals">/api/v1/crm/approvals (crm:read)</option>
                <option value="/api/v1/directory">/api/v1/directory (messages:read)</option>
                <option value="/api/v1/fleet">/api/v1/fleet (fleet:read)</option>
                <option value="/api/v1/lines">/api/v1/lines (lines:read)</option>
                <option value="/api/v1/fuel">/api/v1/fuel (fuel:read)</option>
                <option value="/api/v1/maintenance">/api/v1/maintenance (maintenance:read)</option>
                <option value="/api/v1/finance/summary">/api/v1/finance/summary (finance:read)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chave X-API-Key</label>
              <input
                type="password"
                value={testKey}
                onChange={(e) => setTestKey(e.target.value)}
                placeholder="amb_live_..."
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
              />
            </div>
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTestCall()}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {testing ? 'Executando...' : 'Enviar requisição'}
            </button>
          </div>
          {testOutput && (
            <pre className="p-3 rounded-lg bg-[#0F172A] text-slate-100 text-[11px] font-mono overflow-x-auto max-h-64">
              {testOutput}
            </pre>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Exemplos para OpenBot &amp; Android</h2>
          <p className="text-xs text-slate-600">
            Envie a chave no cabeçalho <code className="font-mono text-slate-900">X-API-Key</code> ou{' '}
            <code className="font-mono text-slate-900">Authorization: Bearer</code>.
          </p>
          <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto">
{`# 1) Autoconexão OpenBot (descobre ferramentas permitidas)
curl -H "X-API-Key: amb_live_SUA_CHAVE" \\
  ${originUrl}/api/v1/openbot/manifest

# 2) Ler fila CRM, processos parados e FAQ aprovada
curl -H "X-API-Key: amb_live_SUA_CHAVE" \\
  ${originUrl}/api/v1/crm/context

# 3) Enviar rascunho de resposta para aprovação no Telegram
curl -X POST ${originUrl}/api/v1/crm/conversations/ID/draft \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: amb_live_SUA_CHAVE" \\
  -d '{"texto":"Olá! Confirmamos o recebimento.","sendDirect":false}'`}
          </pre>
          <div className="pt-2 text-xs text-slate-600 space-y-1">
            <p className="font-medium text-slate-900">Principais rotas OpenBot:</p>
            <p className="font-mono text-[11px]">GET /api/v1/openbot/manifest · GET /api/v1/openapi.json</p>
            <p className="font-mono text-[11px]">GET /api/v1/crm/context · contacts · processes · approvals</p>
            <p className="font-mono text-[11px]">POST /api/v1/crm/conversations/:id/draft · /processes/:id/draft · /audit</p>
            <p className="font-mono text-[11px]">GET /api/v1/directory · GET/POST /api/v1/messages</p>
            <p className="font-mono text-[11px]">GET/POST /api/v1/fleet · fuel · mileage · maintenance · finance/summary</p>
          </div>
        </section>
      </div>

      {/* Log de auditoria */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Auditoria de chamadas recentes</h2>
        </div>
        {logs.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">Nenhuma chamada registrada ainda.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">Data / Hora</th>
                  <th className="py-2.5 px-4">Chave</th>
                  <th className="py-2.5 px-4">Endpoint</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-mono">
                {logs.slice(0, 20).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 px-4 text-slate-600 tabular-nums">
                      {formatDateTimeBR(log.timestamp)}
                    </td>
                    <td className="py-2 px-4 text-slate-900 font-sans">{log.keyNome}</td>
                    <td className="py-2 px-4 text-slate-700">
                      {log.metodo} {log.endpoint}
                    </td>
                    <td
                      className={`py-2 px-4 text-right font-semibold tabular-nums ${
                        log.statusHttp >= 400 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {log.statusHttp}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal criar chave */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Gerar nova chave de API"
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="apikey-form"
              disabled={creating}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {creating ? 'Gerando...' : 'Gerar chave'}
            </button>
          </>
        }
      >
        <form id="apikey-form" onSubmit={handleCreate} className="space-y-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nome identificador *</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ex: Agente OpenBot Manutenção / App Android"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-700 block">Modelos rápidos OpenBot (1 clique)</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setNewName('OpenBot Atendimento & CRM');
                  setNewScopes(['crm:read', 'crm:write', 'messages:read', 'messages:write', 'fleet:read', 'lines:read']);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-800 hover:bg-blue-50 cursor-pointer"
              >
                Atendimento &amp; CRM
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewName('OpenBot Auditor Noturno');
                  setNewScopes(['crm:read', 'crm:write', 'finance:read', 'fleet:read', 'fuel:read', 'maintenance:read', 'messages:write']);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-800 hover:bg-blue-50 cursor-pointer"
              >
                Auditor Noturno
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewName('OpenBot Frota & Abastecimento');
                  setNewScopes(['fleet:read', 'fleet:write', 'lines:read', 'fuel:read', 'fuel:write', 'mileage:read', 'mileage:write', 'maintenance:read', 'maintenance:write', 'messages:read', 'messages:write']);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-800 hover:bg-blue-50 cursor-pointer"
              >
                Frota &amp; Oficina
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewName('OpenBot Acesso Total');
                  setNewScopes(ALL_API_SCOPES.map((s) => s.scope));
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-900 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                Acesso total
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Permissões (escopos)</span>
              <div className="flex gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    setNewScopes(['crm:read', 'fleet:read', 'lines:read', 'fuel:read', 'mileage:read', 'maintenance:read', 'messages:read'])
                  }
                  className="text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Somente leitura
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => setNewScopes(ALL_API_SCOPES.map((s) => s.scope))}
                  className="text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Marcar todas
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_API_SCOPES.map((item) => (
                <label
                  key={item.scope}
                  className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={newScopes.includes(item.scope)}
                    onChange={() => toggleScope(item.scope)}
                    className="w-4 h-4 mt-0.5 accent-[#1D4ED8]"
                  />
                  <span className="text-xs leading-snug">
                    <span className="font-medium text-slate-900 block">{item.label}</span>
                    <span className="font-mono text-[11px] text-slate-500">{item.scope}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal exibir segredo uma única vez */}
      <Modal
        open={Boolean(revealedKey)}
        onClose={() => setRevealedKey(null)}
        title="Chave criada — copie agora"
        footer={
          <button
            type="button"
            onClick={() => setRevealedKey(null)}
            className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] cursor-pointer"
          >
            Já copiei a chave
          </button>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              Guarde esta chave em local seguro (ex.: variáveis do agente OpenBot). Por segurança, o valor completo não será exibido novamente.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={revealedKey || ''}
              className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 font-mono text-xs text-slate-900"
            />
            <button
              type="button"
              onClick={() => revealedKey && void copyText(revealedKey)}
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-slate-800 cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          {revealedKey && (
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">Configuração pronta para colar no OpenBot</span>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      JSON.stringify(
                        {
                          agentName: revealedName,
                          baseUrl: originUrl,
                          manifestUrl: `${originUrl}/api/v1/openbot/manifest`,
                          openApiUrl: `${originUrl}/api/v1/openapi.json`,
                          authHeader: 'X-API-Key',
                          apiKey: revealedKey,
                        },
                        null,
                        2
                      )
                    )
                  }
                  className="text-[#1D4ED8] font-medium hover:underline cursor-pointer"
                >
                  Copiar JSON OpenBot
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto">
{JSON.stringify(
  {
    agentName: revealedName,
    baseUrl: originUrl,
    manifestUrl: `${originUrl}/api/v1/openbot/manifest`,
    openApiUrl: `${originUrl}/api/v1/openapi.json`,
    authHeader: 'X-API-Key',
    apiKey: revealedKey,
  },
  null,
  2
)}
              </pre>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};
