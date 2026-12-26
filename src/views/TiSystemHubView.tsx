import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Inbox, ShieldCheck, Lock, Server, Bot } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isOwnerTiUser } from '../firebase';
import type { TiSystemTab } from '../types';
import { ApiConsoleView } from './ApiConsoleView';
import { CrmView } from './crm/CrmView';

interface TiSystemHubViewProps {
  activeTab: TiSystemTab;
  onTabChange: (tab: TiSystemTab) => void;
  openCreateSignal: number;
}

export const TiSystemHubView: React.FC<TiSystemHubViewProps> = ({
  activeTab,
  onTabChange,
  openCreateSignal,
}) => {
  const { user, profile } = useAuth();
  const isOwner = isOwnerTiUser(profile?.email || user?.email);

  const [apiCreateSignal, setApiCreateSignal] = useState(0);
  const lastSignalRef = useRef(openCreateSignal);

  useEffect(() => {
    if (openCreateSignal > lastSignalRef.current) {
      lastSignalRef.current = openCreateSignal;
      if (activeTab === 'api') {
        setApiCreateSignal((prev) => prev + 1);
      }
    }
  }, [openCreateSignal, activeTab]);

  if (!isOwner) {
    return (
      <div className="hud-panel p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-amber-400 mx-auto" />
        <h2 className="font-scifi text-lg font-semibold text-white">Acesso exclusivo de T.I</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Esta área contém configurações internas de agentes, chaves de API e regras do sistema visíveis apenas ao administrador principal.
        </p>
      </div>
    );
  }

  const tabs: { id: TiSystemTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'api', label: 'Chaves de API & OpenBot', icon: KeyRound },
    { id: 'crm', label: 'CRM & Agentes', icon: Inbox },
    { id: 'regras', label: 'Arquitetura & Regras', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-5">
      <div className="hud-panel p-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500 text-[#0B1017] font-semibold border border-cyan-400/45'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="px-2.5 py-1 text-[11px] font-mono text-cyan-300">
          Modo exclusivo: {profile?.email}
        </span>
      </div>

      {activeTab === 'api' && <ApiConsoleView openCreateSignal={apiCreateSignal} />}
      {activeTab === 'crm' && <CrmView />}
      {activeTab === 'regras' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="hud-panel p-5 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <h2 className="font-scifi text-base font-semibold text-white">
                  Matriz de permissões e visibilidade (RBAC)
                </h2>
              </div>
              <div className="divide-y divide-slate-800/80 text-xs">
                <div className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-cyan-200">Admin Principal T.I (Seu usuário)</p>
                    <p className="text-slate-400">Acesso completo às 10 páginas: Dashboards, Relatórios, Frota, Financeiro, RH &amp; Saúde, Chat, T.I/Agentes, Usuários, Status e Melhorias.</p>
                  </div>
                  <span className="font-mono text-emerald-400 shrink-0">Pág. 1–10</span>
                </div>
                <div className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-100">Admin de T.I (Outros administradores)</p>
                    <p className="text-slate-400">Dashboards, relatórios, frota, financeiro, RH &amp; saúde, chat, cadastro de usuários, status e melhorias.</p>
                  </div>
                  <span className="font-mono text-cyan-300 shrink-0">Sem T.I/Agentes</span>
                </div>
                <div className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-100">Gestor</p>
                    <p className="text-slate-400">Dashboards, relatórios, consulta da frota, financeiro, RH &amp; saúde, chat, status e melhorias.</p>
                  </div>
                  <span className="font-mono text-slate-300 shrink-0">8 áreas</span>
                </div>
                <div className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-100">Recursos Humanos (RH)</p>
                    <p className="text-slate-400">Dashboards, relatórios (RH/Geral), RH &amp; saúde ocupacional, chat, status e melhorias.</p>
                  </div>
                  <span className="font-mono text-slate-300 shrink-0">6 áreas</span>
                </div>
                <div className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-100">Gestor de Frota</p>
                    <p className="text-slate-400">Dashboards, relatórios, frota, linhas, planilhas, manutenção, chat, status e melhorias.</p>
                  </div>
                  <span className="font-mono text-slate-300 shrink-0">6 áreas</span>
                </div>
                <div className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-100">Mecânico</p>
                    <p className="text-slate-400">Dashboards, relatórios, abastecimentos, leituras de KM, oficina, chat, status e melhorias.</p>
                  </div>
                  <span className="font-mono text-slate-300 shrink-0">6 áreas</span>
                </div>
              </div>
            </section>

            <section className="hud-panel p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-cyan-400" />
                <h2 className="font-scifi text-base font-semibold text-white">
                  Infraestrutura &amp; Banco de Dados
                </h2>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D] flex items-center justify-between gap-2">
                  <span className="text-slate-400">Projeto Firebase</span>
                  <span className="font-mono text-cyan-200">zippy-signifier-0tpdm</span>
                </div>
                <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D] flex items-center justify-between gap-2">
                  <span className="text-slate-400">Autenticação API Externa</span>
                  <span className="font-mono text-slate-100">Scrypt Hash + Escopos (/api/v1/*)</span>
                </div>
                <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D] flex items-center justify-between gap-2">
                  <span className="text-slate-400">Regras Firestore Ativas</span>
                  <span className="font-mono text-emerald-400">Validado + Deploy Concluído</span>
                </div>
                <div className="p-3 rounded-lg border border-slate-700/45 bg-[#10151D] flex items-center justify-between gap-2">
                  <span className="text-slate-400">Coleções de RH &amp; Melhorias</span>
                  <span className="font-mono text-slate-100">/hr_* · /improvement_tickets</span>
                </div>
              </div>
            </section>
          </div>

          <section className="hud-panel p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-cyan-400" />
              <h2 className="font-scifi text-base font-semibold text-white">
                Boas práticas para operação com OpenBot
              </h2>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
              <li>Crie chaves separadas por função (ex.: Atendimento &amp; CRM, Auditor Noturno, Frota &amp; Oficina) na aba <strong>Chaves de API &amp; OpenBot</strong>.</li>
              <li>Use o botão <strong>Copiar guia para OpenBot</strong> para passar manifesto, setup e URLs de webhook sem expor tokens privados no front-end.</li>
              <li>Sempre mantenha uma chave com os escopos <code className="font-mono text-cyan-200">messages:read</code> e <code className="font-mono text-cyan-200">messages:write</code> para o agente responder no Chat da equipe.</li>
            </ul>
          </section>
        </div>
      )}
    </div>
  );
};
