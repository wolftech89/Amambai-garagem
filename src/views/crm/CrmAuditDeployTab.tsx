import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { CrmFaqSuggestion, CrmSnapshot } from '../../types/crm';
import { formatDateTimeBR } from '../../utils/format';

interface DeployAssetMeta {
  id: string;
  filename: string;
  label: string;
  description: string;
}

interface CrmAuditDeployTabProps {
  data: CrmSnapshot;
  isAdmin: boolean;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export const CrmAuditDeployTab: React.FC<CrmAuditDeployTabProps> = ({
  data,
  isAdmin,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [busy, setBusy] = useState(false);
  const [deployAssets, setDeployAssets] = useState<DeployAssetMeta[]>([]);
  const [selectedAsset, setSelectedAsset] = useState<{ label: string; content: string } | null>(null);

  const [empresaNome, setEmpresaNome] = useState(data.settings.empresaNome);
  const [horarioInicio, setHorarioInicio] = useState(data.settings.horarioInicio);
  const [horarioFim, setHorarioFim] = useState(data.settings.horarioFim);
  const [bufferSeg, setBufferSeg] = useState(String(data.settings.bufferMensagensSegundos));
  const [diasRotting, setDiasRotting] = useState(String(data.settings.diasRotting));
  const [limiteCusto, setLimiteCusto] = useState(String(data.settings.limiteCustoConversaUsd));

  useEffect(() => {
    if (!isAdmin) return;
    void apiFetch<{ assets: DeployAssetMeta[] }>('/api/crm/deploy')
      .then((res) => setDeployAssets(res.assets || []))
      .catch(() => {});
  }, [isAdmin, apiFetch]);

  const handleRunNightlyAudit = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/crm/audit/run', { method: 'POST' });
      await onRefresh();
      notify('Auditor Noturno concluído com sucesso.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao executar Auditor Noturno.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveFaq = async (faq: CrmFaqSuggestion) => {
    try {
      await apiFetch('/api/crm/knowledge', {
        method: 'POST',
        body: JSON.stringify({
          categoria: 'Auditor Noturno',
          pergunta: faq.pergunta,
          respostaAprovada: faq.respostaSugerida,
        }),
      });
      await onRefresh();
      notify('Sugestão de FAQ aprovada na Base de Conhecimento.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao aprovar FAQ.', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/crm/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          empresaNome: empresaNome.trim(),
          horarioInicio,
          horarioFim,
          bufferMensagensSegundos: Number(bufferSeg) || 10,
          diasRotting: Number(diasRotting) || 3,
          limiteCustoConversaUsd: Number(limiteCusto) || 0.25,
        }),
      });
      await onRefresh();
      notify('Configurações do Gerenciador salvas.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao salvar configurações.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportLgpd = async () => {
    try {
      const payload = await apiFetch<unknown>('/api/crm/export');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `crm-export-lgpd-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('Exportação completa LGPD baixada.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro na exportação LGPD.', 'error');
    }
  };

  const openDeployFile = async (id: string) => {
    try {
      const res = await apiFetch<{ meta: DeployAssetMeta; content: string }>(`/api/crm/deploy/${id}`);
      setSelectedAsset({ label: res.meta.label, content: res.content });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao abrir arquivo.', 'error');
    }
  };

  const totalCostUsd = data.conversations.reduce((acc, c) => acc + c.custoIaUsd, 0);
  const latestAudit = data.nightlyAudits[0];

  const integrationList = [
    { label: 'Gemini API (servidor)', ok: data.integrations.geminiConfigured },
    { label: 'Bot Telegram', ok: data.integrations.telegramConfigured },
    { label: `WhatsApp (${data.integrations.whatsappProvider})`, ok: data.integrations.whatsappConfigured },
    { label: 'Asaas Pix', ok: data.integrations.asaasConfigured },
    { label: 'PostgreSQL / pgvector', ok: data.integrations.databaseUrlConfigured },
    { label: 'Redis (fila/buffer)', ok: data.integrations.redisUrlConfigured },
  ];

  return (
    <div className="space-y-6">
      {/* Agente 04 — Auditor Noturno */}
      <section className="hud-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-300" />
            <div>
              <h3 className="text-base font-semibold text-white">
                Agente 04 — Auditor Noturno (07:00)
              </h3>
              <p className="text-xs text-slate-400">
                Custo acumulado de IA: <span className="font-mono">US$ {totalCostUsd.toFixed(4)}</span>
              </p>
            </div>
          </div>
          {isAdmin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunNightlyAudit()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-xs font-medium hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {busy ? 'Auditando...' : 'Executar auditoria agora'}
            </button>
          )}
        </div>

        {!latestAudit ? (
          <p className="py-6 text-center text-sm text-slate-400">
            Nenhuma auditoria executada ainda. Clique em "Executar auditoria agora" para gerar as 5 prioridades do dia.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-sm">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-400">
                Nota de qualidade: <span className="text-slate-100 font-mono">{latestAudit.notaQualidade}/100</span> · {latestAudit.dataReferencia}
              </p>
              <p className="text-xs font-semibold text-slate-200">5 prioridades para hoje:</p>
              <ol className="list-decimal list-inside space-y-1 text-xs text-slate-300">
                {latestAudit.cincoPrioridades.map((p, idx) => (
                  <li key={idx}>{p}</li>
                ))}
              </ol>
              {latestAudit.alertasRisco.length > 0 && (
                <>
                  <p className="pt-2 text-xs font-semibold text-rose-400">Alertas de risco:</p>
                  <ul className="list-disc list-inside space-y-1 text-xs text-rose-300">
                    {latestAudit.alertasRisco.map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-200">Sugestões de FAQ para a base:</p>
              {latestAudit.sugestoesFaq.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma nova FAQ sugerida neste ciclo.</p>
              ) : (
                latestAudit.sugestoesFaq.map((faq, idx) => (
                  <div key={idx} className="p-3 rounded-lg bg-[#10151D] border border-cyan-500/20 space-y-1 text-xs">
                    <p className="font-semibold text-slate-100">{faq.pergunta}</p>
                    <p className="text-slate-400">{faq.respostaSugerida}</p>
                    <button
                      type="button"
                      onClick={() => void handleApproveFaq(faq)}
                      className="mt-1 inline-flex items-center gap-1 text-cyan-300 font-medium hover:underline cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Aprovar na Base
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>

      {isAdmin && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Configurações do Gerenciador + Status de integrações (sem inputs de chave) */}
          <section className="hud-panel p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-300" />
              <h3 className="text-base font-semibold text-white">Gerenciador & Segurança</h3>
            </div>
            <form onSubmit={(e) => void handleSaveSettings(e)} className="grid grid-cols-2 gap-2.5 text-xs">
              <input
                value={empresaNome}
                onChange={(e) => setEmpresaNome(e.target.value)}
                placeholder="Nome da empresa cliente"
                className="col-span-2 px-3 py-2 rounded-lg border border-cyan-500/25"
              />
              <label className="space-y-1">
                <span className="text-slate-400">Início atendimento</span>
                <input
                  type="time"
                  value={horarioInicio}
                  onChange={(e) => setHorarioInicio(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-cyan-500/25"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Fim atendimento</span>
                <input
                  type="time"
                  value={horarioFim}
                  onChange={(e) => setHorarioFim(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-cyan-500/25"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Buffer mensagens (s)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={bufferSeg}
                  onChange={(e) => setBufferSeg(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Dias para card parado</span>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={diasRotting}
                  onChange={(e) => setDiasRotting(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 font-mono"
                />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="text-slate-400">Limite de custo IA por conversa (US$)</span>
                <input
                  type="number"
                  step="0.01"
                  value={limiteCusto}
                  onChange={(e) => setLimiteCusto(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 font-mono"
                />
              </label>
              <div className="col-span-2 flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 font-medium cursor-pointer"
                >
                  Salvar regras
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportLgpd()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-cyan-500/25 text-slate-200 font-medium cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar tudo (LGPD)
                </button>
              </div>
            </form>

            <div className="pt-3 border-t border-slate-800/80 divide-y divide-slate-800/80 text-xs">
              {integrationList.map((i) => (
                <div key={i.label} className="py-1.5 flex items-center justify-between">
                  <span className="text-slate-300">{i.label}</span>
                  <span className={i.ok ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                    {i.ok ? 'Configurado no servidor' : 'Pendente no ambiente'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Kit Docker Compose / PostgreSQL / Backup / Prompts */}
          <section className="hud-panel p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-cyan-300" />
              <div>
                <h3 className="text-base font-semibold text-white">
                  Kit Docker Compose & Backup (Notebook → VPS)
                </h3>
                <p className="text-xs text-slate-400">
                  Arquivos prontos em <code>/deploy</code> — clique para visualizar ou copiar.
                </p>
              </div>
            </div>
            <div className="divide-y divide-slate-800/80">
              {deployAssets.map((asset) => (
                <div key={asset.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-slate-100">{asset.label}</p>
                    <p className="text-slate-400 truncate">{asset.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openDeployFile(asset.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-cyan-500/20 text-slate-300 hover:bg-cyan-500/10 shrink-0 cursor-pointer"
                  >
                    Ver
                  </button>
                </div>
              ))}
            </div>
            {selectedAsset && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-100">{selectedAsset.label}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(selectedAsset.content);
                      notify(`${selectedAsset.label} copiado.`);
                    }}
                    className="inline-flex items-center gap-1 text-cyan-300 font-medium cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar conteúdo
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-[#0D1117] text-cyan-100 border border-cyan-500/20 text-[11px] font-mono max-h-64 overflow-auto whitespace-pre">
                  {selectedAsset.content}
                </pre>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Auditoria Imutável */}
      <section className="hud-panel p-5 space-y-3">
        <h3 className="text-base font-semibold text-white">
          Log de auditoria imutável ({data.auditLog.length})
        </h3>
        {data.auditLog.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">Nenhum evento registrado ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-cyan-500/20 text-slate-400">
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 px-3">Ator</th>
                  <th className="py-2 px-3">Ação</th>
                  <th className="py-2 pl-3 text-right">Custo IA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {data.auditLog.slice(0, 30).map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2 pr-3 font-mono text-slate-400 whitespace-nowrap">
                      {formatDateTimeBR(ev.criadoEm)}
                    </td>
                    <td className="py-2 px-3 text-slate-200">{ev.ator}</td>
                    <td className="py-2 px-3 font-mono text-slate-300">{ev.acao}</td>
                    <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-400">
                      {ev.custoIaUsd > 0 ? `US$ ${ev.custoIaUsd.toFixed(4)}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
