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
      <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Fila de aprovações — Agente 03 ({pendingApprovals.length})
            </h3>
            <p className="text-xs text-slate-500">
              Nenhuma atualização importante vai para o cliente sem confirmação humana identificada.
            </p>
          </div>
          <a
            href={miniAppUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline"
          >
            Abrir modo Mini App
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {pendingApprovals.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Nenhuma aprovação pendente agora.
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {pendingApprovals.map((apr) => {
              const contact = contactMap.get(apr.contatoId);
              const isEditing = editingId === apr.id;
              return (
                <div key={apr.id} className="py-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      {contact?.nome || 'Contato'} · {apr.tipo.replace('_', ' ')}
                    </span>
                    <span className="font-mono text-slate-400">
                      {formatDateTimeBR(apr.criadoEm)}
                    </span>
                  </div>
                  {apr.resumoContexto && (
                    <p className="text-xs text-slate-500">{apr.resumoContexto}</p>
                  )}
                  {isEditing ? (
                    <textarea
                      rows={3}
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-800 bg-slate-50 rounded-lg p-3 whitespace-pre-wrap">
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
                          className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium cursor-pointer"
                        >
                          Salvar e enviar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 cursor-pointer"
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
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 cursor-pointer"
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
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(apr, 'escalado')}
                          className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-medium text-amber-900 cursor-pointer"
                        >
                          Escalar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(apr, 'rejeitado')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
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
          <div className="pt-4 border-t border-slate-200 space-y-2">
            <p className="text-xs font-semibold text-slate-500">Últimas decisões</p>
            <div className="divide-y divide-slate-100 text-xs">
              {historyApprovals.map((apr) => (
                <div key={apr.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-700 truncate">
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
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-[#1D4ED8]" />
          <h3 className="text-base font-semibold text-slate-900">Comandos do Telegram</h3>
        </div>
        <p className="text-xs text-slate-500">
          Status do bot:{' '}
          <strong className={data.integrations.telegramConfigured ? 'text-emerald-700' : 'text-amber-700'}>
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
              className="px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-mono hover:bg-slate-800 cursor-pointer"
            >
              {cmd}
            </button>
          ))}
        </div>
        <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono whitespace-pre-wrap min-h-[200px] overflow-x-auto">
          {commandOut || 'Clique em um comando acima para ver a resposta instantânea do Agente 03.'}
        </pre>
      </section>
    </div>
  );
};
