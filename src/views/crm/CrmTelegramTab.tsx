import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Terminal, X } from 'lucide-react';
import type { CrmApproval, CrmSnapshot } from '../../types/crm';
import { formatDateTimeBR } from '../../utils/format';

interface CrmTelegramTabProps {
  data: CrmSnapshot;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

const COMMANDS = ['/pendentes', '/parados', '/vencendo', '/resumo', '/caixa'];

export const CrmTelegramTab: React.FC<CrmTelegramTabProps> = ({
  data,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [commandOut, setCommandOut] = useState<string>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const contactMap = useMemo(
    () => new Map(data.contacts.map((c) => [c.id, c])),
    [data.contacts]
  );

  const pendingApprovals = data.approvals.filter((a) => a.status === 'pendente');
  const historyApprovals = data.approvals.filter((a) => a.status !== 'pendente').slice(0, 12);

  const runCmd = async (cmd: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ output: string }>('/api/crm/telegram/command', {
        method: 'POST',
        body: JSON.stringify({ command: cmd }),
      });
      setCommandOut(res.output);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao executar comando.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (
    apr: CrmApproval,
    decision: 'aprovado' | 'editado_enviado' | 'escalado' | 'rejeitado',
    mensagemFinal?: string
  ) => {
    setBusy(true);
    try {
      await apiFetch(`/api/crm/approvals/${apr.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, mensagemFinal }),
      });
      setEditingId(null);
      await onRefresh();
      notify(`Ação "${decision.replace('_', ' ')}" registrada com auditoria.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao decidir aprovação.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const miniAppUrl = `${window.location.origin}/?miniapp=1`;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      {/* Fila de Aprovações */}
      <section className="xl:col-span-2 hud-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-white">
              Fila de aprovações — Agente 03 ({pendingApprovals.length})
            </h3>
            <p className="text-xs text-slate-400">
              Nenhuma atualização importante vai para o cliente sem confirmação humana identificada.
            </p>
          </div>
          <a
            href={miniAppUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:underline"
          >
            Abrir modo Mini App
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {pendingApprovals.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Nenhuma aprovação pendente agora.
          </p>
        ) : (
          <div className="divide-y divide-cyan-500/20">
            {pendingApprovals.map((apr) => {
              const contact = contactMap.get(apr.contatoId);
              const isEditing = editingId === apr.id;
              return (
                <div key={apr.id} className="py-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-100">
                      {contact?.nome || 'Contato'} · {apr.tipo.replace('_', ' ')}
                    </span>
                    <span className="font-mono text-slate-400">
                      {formatDateTimeBR(apr.criadoEm)}
                    </span>
                  </div>
                  {apr.resumoContexto && (
                    <p className="text-xs text-slate-400">{apr.resumoContexto}</p>
                  )}
                  {isEditing ? (
                    <textarea
                      rows={3}
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-200 bg-[#10151D] rounded-lg p-3 whitespace-pre-wrap">
                      {apr.rascunhoMensagem}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(apr, 'editado_enviado', editDraft)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-xs font-medium cursor-pointer"
                        >
                          Salvar e enviar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 rounded-lg border border-cyan-500/25 text-xs text-slate-300 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(apr, 'aprovado')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold border border-emerald-400/70 text-xs hover:bg-emerald-400 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Aprovar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(apr.id);
                            setEditDraft(apr.rascunhoMensagem);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-medium text-slate-200 hover:bg-cyan-500/10 cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(apr, 'escalado')}
                          className="px-3 py-1.5 rounded-lg border border-amber-500/45 bg-amber-950/40 text-xs font-medium text-amber-200 cursor-pointer"
                        >
                          Escalar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(apr, 'rejeitado')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-500/35 text-xs font-medium text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Rejeitar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {historyApprovals.length > 0 && (
          <div className="pt-4 border-t border-cyan-500/20 space-y-2">
            <p className="text-xs font-semibold text-slate-400">Últimas decisões</p>
            <div className="divide-y divide-slate-800/80 text-xs">
              {historyApprovals.map((apr) => (
                <div key={apr.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-300 truncate">
                    {contactMap.get(apr.contatoId)?.nome || 'Contato'} — {apr.status.replace('_', ' ')}
                  </span>
                  <span className="text-slate-400 font-mono shrink-0">
                    {apr.aprovadoPor || '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Terminal de comandos Telegram */}
      <section className="hud-panel p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-cyan-300" />
          <h3 className="text-base font-semibold text-white">Comandos do Telegram</h3>
        </div>
        <p className="text-xs text-slate-400">
          Status do bot:{' '}
          <strong className={data.integrations.telegramConfigured ? 'text-emerald-400' : 'text-amber-400'}>
            {data.integrations.telegramConfigured ? 'Conectado via webhook' : 'Aguardando TELEGRAM_BOT_TOKEN'}
          </strong>
        </p>
        <div className="flex flex-wrap gap-2">
          {COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={busy}
              onClick={() => void runCmd(cmd)}
              className="px-3 py-1.5 rounded-lg bg-cyan-500/15 text-cyan-200 border border-cyan-400/45 text-xs font-mono hover:bg-cyan-500/25 cursor-pointer"
            >
              {cmd}
            </button>
          ))}
        </div>
        <pre className="p-3.5 rounded-lg bg-[#0D1117] text-cyan-100 border border-cyan-500/20 text-xs font-mono whitespace-pre-wrap min-h-[200px] overflow-x-auto">
          {commandOut || 'Clique em um comando acima para ver a resposta instantânea do Agente 03.'}
        </pre>
      </section>
    </div>
  );
};
