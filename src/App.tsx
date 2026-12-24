import { useState, useEffect, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { testConnection } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { LoginView } from './components/LoginView';
import { AppShell, NAV_ITEMS } from './components/AppShell';
import { DashboardView } from './views/DashboardView';
import { FleetView } from './views/FleetView';
import { LinesView } from './views/LinesView';
import { FuelMileageView } from './views/FuelMileageView';
import { MaintenanceView } from './views/MaintenanceView';
import { FinanceView } from './views/FinanceView';
import { MessagesView } from './views/MessagesView';
import { CrmView } from './views/crm/CrmView';
import { ImportView } from './views/ImportView';
import { ApiConsoleView } from './views/ApiConsoleView';
import { UsersBackupView } from './views/UsersBackupView';
import type { NavSection } from './types';

function MainApp() {
  const { authReady, profile, role } = useAuth();
  const [section, setSection] = useState<NavSection>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('miniapp=1')) {
      return 'crm';
    }
    return 'dashboard';
  });
  const [createSignals, setCreateSignals] = useState<Record<string, number>>({});

  useEffect(() => {
    void testConnection();
  }, []);

  // Ensure current section stays allowed for the user's role
  useEffect(() => {
    if (!role) return;
    const item = NAV_ITEMS.find((n) => n.id === section);
    if (!item || !item.roles.includes(role)) {
      setSection('dashboard');
    }
  }, [role, section]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Carregando Amambai Garagem...</div>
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
      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      <Plus className="w-4 h-4 shrink-0" />
      {label}
    </button>
  );

  const meta: Record<NavSection, { title: string; subtitle: string; action?: ReactNode }> = {
    dashboard: {
      title: 'Visão Geral',
      subtitle: 'Acompanhamento diário da frota, consumo, manutenções e financeiro.',
      action:
        role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico' ? (
          <button
            type="button"
            onClick={() => setSection('abastecimentos')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Registrar abastecimento
          </button>
        ) : undefined,
    },
    frota: {
      title: 'Frota de Ônibus',
      subtitle: 'Cadastro de veículos, KM atual, status operacional e histórico completo.',
      action:
        role === 'admin_ti' || role === 'gestor_frota'
          ? primaryButton('Cadastrar ônibus', 'frota')
          : undefined,
    },
    linhas: {
      title: 'Linhas e Alocações',
      subtitle: 'Rotas operadas pela empresa e distribuição de ônibus por linha.',
      action:
        role === 'admin_ti' || role === 'gestor_frota'
          ? primaryButton('Cadastrar linha', 'linhas')
          : undefined,
    },
    abastecimentos: {
      title: 'Abastecimentos & KM',
      subtitle: 'Controle de combustível, média km/L e leituras de odômetro.',
      action:
        role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico'
          ? primaryButton('Novo registro', 'abastecimentos')
          : undefined,
    },
    manutencoes: {
      title: 'Manutenções',
      subtitle: 'Preventivas e corretivas com data, peças, oficina, KM e valor.',
      action:
        role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico'
          ? primaryButton('Nova manutenção', 'manutencoes')
          : undefined,
    },
    financeiro: {
      title: 'Financeiro',
      subtitle: 'Custos por veículo somados às entradas de passagens e contratos.',
      action: primaryButton('Novo lançamento', 'financeiro'),
    },
    mensagens: {
      title: 'Mensagens',
      subtitle: 'Comunicação interna entre todos os usuários cadastrados e os agentes de IA OpenBot.',
    },
    crm: {
      title: 'CRM & Agentes',
      subtitle: 'Inbox única, ficha 360, funil com alerta de parado, aprovações Telegram, Pix Asaas e Auditor Noturno.',
    },
    importar: {
      title: 'Importar Planilhas',
      subtitle: 'Alimente o sistema rapidamente usando suas planilhas antigas em Excel ou CSV.',
    },
    api: {
      title: 'API OpenBot & Android',
      subtitle: 'Gere chaves seguras com permissões individuais para integrações externas.',
      action: primaryButton('Gerar chave de API', 'api'),
    },
    usuarios: {
      title: 'Usuários & Backup',
      subtitle: 'Gerencie perfis de acesso da equipe e baixe cópias de segurança em JSON.',
      action: primaryButton('Novo colaborador', 'usuarios'),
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
      {section === 'dashboard' && <DashboardView onNavigate={setSection} />}
      {section === 'frota' && <FleetView openCreateSignal={createSignals.frota || 0} />}
      {section === 'linhas' && <LinesView openCreateSignal={createSignals.linhas || 0} />}
      {section === 'abastecimentos' && (
        <FuelMileageView openCreateSignal={createSignals.abastecimentos || 0} />
      )}
      {section === 'manutencoes' && (
        <MaintenanceView openCreateSignal={createSignals.manutencoes || 0} />
      )}
      {section === 'financeiro' && (
        <FinanceView openCreateSignal={createSignals.financeiro || 0} />
      )}
      {section === 'mensagens' && <MessagesView />}
      {section === 'crm' && <CrmView />}
      {section === 'importar' && <ImportView />}
      {section === 'api' && <ApiConsoleView openCreateSignal={createSignals.api || 0} />}
      {section === 'usuarios' && (
        <UsersBackupView openCreateSignal={createSignals.usuarios || 0} />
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
