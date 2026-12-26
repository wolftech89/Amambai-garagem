import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import type { CrmSnapshot } from '../../types/crm';
import { CrmInboxTab } from './CrmInboxTab';
import { CrmPipelineTab } from './CrmPipelineTab';
import { CrmTelegramTab } from './CrmTelegramTab';
import { CrmBillingAgendaTab } from './CrmBillingAgendaTab';
import { CrmAuditDeployTab } from './CrmAuditDeployTab';

type CrmTab = 'inbox' | 'funil' | 'telegram' | 'financeiro' | 'auditoria';

const TABS: { id: CrmTab; label: string }[] = [
  { id: 'inbox', label: 'Inbox 360' },
  { id: 'funil', label: 'Processos & Funil' },
  { id: 'telegram', label: 'Telegram & Aprovações' },
  { id: 'financeiro', label: 'Pix, Agenda & Base' },
  { id: 'auditoria', label: 'Auditor & Deploy' },
];

export const CrmView: React.FC = () => {
  const { role, getIdToken } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<CrmTab>('inbox');
  const [snapshot, setSnapshot] = useState<CrmSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const token = await getIdToken();
      if (!token) throw new Error('Sessão expirada. Entre novamente.');
      const res = await fetch(path, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(init?.headers || {}),
        },
      });
      const json = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `Erro HTTP ${res.status}`);
      }
      return json;
    },
    [getIdToken]
  );

  const loadSnapshot = useCallback(async () => {
    try {
      const data = await apiFetch<CrmSnapshot>('/api/crm/snapshot');
      setSnapshot(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao carregar CRM.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiFetch, showToast]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadSnapshot();
  };

  if (loading || !snapshot) {
    return (
      <div className="space-y-4">
        <div className="h-12 rounded-xl bg-[#141A23] border border-cyan-500/20 animate-pulse" />
        <div className="h-96 rounded-xl bg-[#141A23] border border-cyan-500/20 animate-pulse" />
      </div>
    );
  }

  const pendingApprovals = snapshot.approvals.filter((a) => a.status === 'pendente').length;
  const isAdmin = role === 'admin_ti';

  return (
    <div className="space-y-5">
      {/* Navegação por abas + atualizar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 hud-panel p-1.5">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70'
                    : 'text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-100'
                }`}
              >
                {t.label}
                {t.id === 'telegram' && pendingApprovals > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-semibold text-[10px] font-mono">
                    {pendingApprovals}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-cyan-500/20 bg-[#141A23] text-xs font-medium text-slate-300 hover:bg-cyan-500/10 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {tab === 'inbox' && (
        <CrmInboxTab
          data={snapshot}
          apiFetch={apiFetch}
          onRefresh={loadSnapshot}
          notify={(msg, type = 'success') => showToast(msg, type)}
        />
      )}
      {tab === 'funil' && (
        <CrmPipelineTab
          data={snapshot}
          apiFetch={apiFetch}
          onRefresh={loadSnapshot}
          notify={(msg, type = 'success') => showToast(msg, type)}
        />
      )}
      {tab === 'telegram' && (
        <CrmTelegramTab
          data={snapshot}
          apiFetch={apiFetch}
          onRefresh={loadSnapshot}
          notify={(msg, type = 'success') => showToast(msg, type)}
        />
      )}
      {tab === 'financeiro' && (
        <CrmBillingAgendaTab
          data={snapshot}
          isAdmin={isAdmin}
          apiFetch={apiFetch}
          onRefresh={loadSnapshot}
          notify={(msg, type = 'success') => showToast(msg, type)}
        />
      )}
      {tab === 'auditoria' && (
        <CrmAuditDeployTab
          data={snapshot}
          isAdmin={isAdmin}
          apiFetch={apiFetch}
          onRefresh={loadSnapshot}
          notify={(msg, type = 'success') => showToast(msg, type)}
        />
      )}
    </div>
  );
};
