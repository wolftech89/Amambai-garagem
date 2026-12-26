import { useState, useEffect, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { isOwnerTiUser, testConnection } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { LoginView } from './components/LoginView';
import { AppShell, NAV_ITEMS } from './components/AppShell';
import { DashboardView } from './views/DashboardView';
import { ReportsView } from './views/ReportsView';
import { FleetHubView } from './views/FleetHubView';
import { FinanceView } from './views/FinanceView';
import { HrView } from './views/HrView';
import { MessagesView } from './views/MessagesView';
import { TiSystemHubView } from './views/TiSystemHubView';
import { UsersBackupView } from './views/UsersBackupView';
import { SystemStatusView } from './views/SystemStatusView';
import { FeedbackView } from './views/FeedbackView';
import type { FleetHubTab, HrViewTab, NavSection, TiSystemTab } from './types';

function MainApp() {
  const { authReady, user, profile, role } = useAuth();
  const isOwnerTi = isOwnerTiUser(profile?.email || user?.email);

  const [section, setSection] = useState<NavSection>('dashboards');
  const [fleetTab, setFleetTab] = useState<FleetHubTab>('onibus');
  const [hrTab, setHrTab] = useState<HrViewTab>('visao_geral');
  const [tiTab, setTiTab] = useState<TiSystemTab>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('miniapp=1')) {
      return 'crm';
    }
    return 'api';
  });
  const [createSignals, setCreateSignals] = useState<Record<string, number>>({});

  useEffect(() => {
    void testConnection();
  }, []);

  // Route ?miniapp=1 to Page 5 CRM tab ONLY when Rodrigo owner user is logged in
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('miniapp=1') && isOwnerTi) {
      setSection('ti_sistema');
      setTiTab('crm');
    }
  }, [isOwnerTi]);

  // Enforce role and ownerOnly gates cleanly
  useEffect(() => {
    if (!role) return;
    const item = NAV_ITEMS.find((n) => n.id === section);
    if (!item || !item.roles.includes(role) || (item.ownerOnly && !isOwnerTi)) {
      setSection('dashboards');
    }
  }, [role, section, isOwnerTi]);

  if (!authReady) {
    return (
      <div className="min-h-screen hud-canvas flex items-center justify-center p-6">
        <div className="hud-panel px-6 py-4 text-sm font-mono text-cyan-200 tracking-wide">
          Carregando Amambai Garagem...
        </div>
      </div>
    );
  }

  if (!profile || !role) {
    return <LoginView />;
  }

  const triggerCreate = (key: NavSection) => {
    setCreateSignals((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
  };

  const primaryButton = (label: string, target: NavSection) => (
    <button
      type="button"
      onClick={() => triggerCreate(target)}
      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-cyan-400/40 bg-cyan-500 text-[#0B1017] text-sm font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      <Plus className="w-4 h-4 shrink-0" />
      {label}
    </button>
  );

  const fleetHeaderAction = (): ReactNode => {
    if (fleetTab === 'onibus' && (role === 'admin_ti' || role === 'gestor_frota')) {
      return primaryButton('Cadastrar ônibus', 'frota_config');
    }
    if (fleetTab === 'linhas' && (role === 'admin_ti' || role === 'gestor_frota')) {
      return primaryButton('Cadastrar linha', 'frota_config');
    }
    if (
      fleetTab === 'abastecimentos' &&
      (role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico')
    ) {
      return primaryButton('Novo registro', 'frota_config');
    }
    if (
      fleetTab === 'manutencoes' &&
      (role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico')
    ) {
      return primaryButton('Nova manutenção', 'frota_config');
    }
    return undefined;
  };

  const hrHeaderAction = (): ReactNode => {
    if (hrTab === 'exames' || hrTab === 'calendario') {
      return primaryButton('Registrar exame / ASO', 'rh');
    }
    if (hrTab === 'atestados') {
      return primaryButton('Registrar atestado', 'rh');
    }
    return primaryButton('Novo colaborador', 'rh');
  };

  const meta: Record<NavSection, { title: string; subtitle: string; action?: ReactNode }> = {
    dashboards: {
      title: 'Dashboards',
      subtitle: 'Painéis operacionais, telemetria da frota e indicadores financeiros.',
    },
    relatorios: {
      title: 'Relatórios',
      subtitle: 'Relatório geral consolidado e relatórios detalhados por área com exportação em CSV, JSON e impressão.',
    },
    frota_config: {
      title: 'Configuração da Frota',
      subtitle: 'Cadastro de ônibus, linhas e alocações, abastecimentos, manutenções e planilhas.',
      action: fleetHeaderAction(),
    },
    financeiro: {
      title: 'Financeiro',
      subtitle: 'Custos por veículo somados às entradas de passagens e contratos.',
      action: primaryButton('Novo lançamento', 'financeiro'),
    },
    rh: {
      title: 'RH & Saúde Ocupacional',
      subtitle: 'Exames de rotina, ASO (PCMSO), toxicológico CNH, prontuários e atestados médicos.',
      action: hrHeaderAction(),
    },
    comunicacao: {
      title: 'Comunicação e Chat',
      subtitle: 'Conversas internas entre a equipe cadastrada e os agentes integrados.',
    },
    ti_sistema: {
      title: 'Configuração de T.I, Agentes & Sistema',
      subtitle: 'Chaves de API OpenBot, painel CRM & Agentes, permissões e arquitetura interna.',
      action: tiTab === 'api' ? primaryButton('Gerar chave de API', 'ti_sistema') : undefined,
    },
    usuarios: {
      title: 'Cadastro de Usuários',
      subtitle: 'Gerencie perfis de acesso da equipe e baixe cópias de segurança em JSON.',
      action: primaryButton('Novo colaborador', 'usuarios'),
    },
    status_sistema: {
      title: 'Status do Sistema',
      subtitle: 'Diagnóstico em tempo real do banco em nuvem, servidor, dispositivo e integrações.',
    },
    melhorias: {
      title: 'Melhorias & Bugs',
      subtitle: 'Envie sugestões de melhorias ou reporte bugs para acompanhamento direto da T.I.',
      action: primaryButton('Nova melhoria / bug', 'melhorias'),
    },
  };

  const currentMeta = meta[section];

  return (
    <AppShell
      active={section}
      onNavigate={setSection}
      title={currentMeta.title}
      subtitle={currentMeta.subtitle}
      headerAction={currentMeta.action}
    >
      {section === 'dashboards' && <DashboardView />}
      {section === 'relatorios' && <ReportsView />}
      {section === 'frota_config' && (
        <FleetHubView
          activeTab={fleetTab}
          onTabChange={setFleetTab}
          openCreateSignal={createSignals.frota_config || 0}
        />
      )}
      {section === 'financeiro' && (
        <FinanceView openCreateSignal={createSignals.financeiro || 0} />
      )}
      {section === 'rh' && (
        <HrView
          activeTab={hrTab}
          onTabChange={setHrTab}
          openCreateSignal={createSignals.rh || 0}
        />
      )}
      {section === 'comunicacao' && <MessagesView />}
      {section === 'ti_sistema' && isOwnerTi && (
        <TiSystemHubView
          activeTab={tiTab}
          onTabChange={setTiTab}
          openCreateSignal={createSignals.ti_sistema || 0}
        />
      )}
      {section === 'usuarios' && (
        <UsersBackupView openCreateSignal={createSignals.usuarios || 0} />
      )}
      {section === 'status_sistema' && <SystemStatusView />}
      {section === 'melhorias' && (
        <FeedbackView openCreateSignal={createSignals.melhorias || 0} />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <DataProvider>
            <MainApp />
          </DataProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
