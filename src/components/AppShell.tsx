import React, { useState } from 'react';
import {
  LayoutDashboard,
  Bus,
  Route,
  Fuel,
  Wrench,
  Wallet,
  MessageSquare,
  Inbox,
  KeyRound,
  FileSpreadsheet,
  Users,
  Menu,
  X,
  LogOut,
  WifiOff,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { ROLE_LABELS, type NavSection, type UserRole } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { useToast } from './Toast';

interface NavItem {
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Visão Geral',
    shortLabel: 'Início',
    icon: LayoutDashboard,
    roles: ['admin_ti', 'gestor', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'frota',
    label: 'Frota de Ônibus',
    shortLabel: 'Frota',
    icon: Bus,
    roles: ['admin_ti', 'gestor', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'linhas',
    label: 'Linhas e Alocações',
    shortLabel: 'Linhas',
    icon: Route,
    roles: ['admin_ti', 'gestor', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'abastecimentos',
    label: 'Abastecimentos & KM',
    shortLabel: 'Abastecer',
    icon: Fuel,
    roles: ['admin_ti', 'gestor', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'manutencoes',
    label: 'Manutenções',
    shortLabel: 'Manutenção',
    icon: Wrench,
    roles: ['admin_ti', 'gestor', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'financeiro',
    label: 'Financeiro',
    shortLabel: 'Financeiro',
    icon: Wallet,
    roles: ['admin_ti', 'gestor'],
  },
  {
    id: 'mensagens',
    label: 'Mensagens',
    shortLabel: 'Chat',
    icon: MessageSquare,
    roles: ['admin_ti', 'gestor', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'crm',
    label: 'CRM & Agentes',
    shortLabel: 'CRM',
    icon: Inbox,
    roles: ['admin_ti', 'gestor', 'gestor_frota'],
  },
  {
    id: 'importar',
    label: 'Importar Planilhas',
    shortLabel: 'Planilhas',
    icon: FileSpreadsheet,
    roles: ['admin_ti', 'gestor', 'gestor_frota'],
  },
  {
    id: 'api',
    label: 'API OpenBot & Android',
    shortLabel: 'API',
    icon: KeyRound,
    roles: ['admin_ti'],
  },
  {
    id: 'usuarios',
    label: 'Usuários & Backup',
    shortLabel: 'Usuários',
    icon: Users,
    roles: ['admin_ti'],
  },
];

interface AppShellProps {
  active: NavSection;
  onNavigate: (section: NavSection) => void;
  title: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  active,
  onNavigate,
  title,
  subtitle,
  headerAction,
  children,
}) => {
  const { profile, role, emailVerified, resendVerificationEmail, refreshUserSession, logout } = useAuth();
  const { unreadMessagesCount } = useData();
  const isOnline = useOnlineStatus();
  const { showToast } = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => role && item.roles.includes(role));
  const mobileQuickItems = visibleItems.filter((item) =>
    ['dashboard', 'frota', 'abastecimentos', 'mensagens'].includes(item.id)
  );

  const handleNav = (id: NavSection) => {
    onNavigate(id);
    setDrawerOpen(false);
  };

  const handleResend = async () => {
    setSendingVerify(true);
    try {
      await resendVerificationEmail();
      showToast('E-mail de verificação enviado. Verifique sua caixa de entrada.', 'success');
    } catch {
      showToast('Aguarde um instante antes de reenviar o e-mail.', 'error');
    } finally {
      setSendingVerify(false);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#1D4ED8] flex items-center justify-center shrink-0">
            <Bus className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-semibold tracking-tight text-white whitespace-nowrap truncate">
            Amambai
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-2 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Menu principal">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-left">{item.label}</span>
              {item.id === 'mensagens' && unreadMessagesCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums shrink-0 ${
                    isActive ? 'bg-white/20 text-white' : 'bg-[#1D4ED8] text-white'
                  }`}
                >
                  {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-2.5 shrink-0">
        <PWAInstallButton variant="sidebar" />
        <div className="px-2 py-1.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white truncate">{profile?.nome || 'Colaborador'}</p>
            <p className="text-[11px] text-slate-400 truncate">
              {role ? ROLE_LABELS[role] : '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer"
            title="Sair do sistema"
            aria-label="Sair do sistema"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Sidebar fixa desktop */}
      <aside className="hidden lg:block lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Gaveta mobile / tablet */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Área principal */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Barra superior */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 h-14 lg:h-16 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100 min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">Garagem Amambai</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{title}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!isOnline && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                <span>Offline</span>
              </div>
            )}
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {role ? ROLE_LABELS[role] : ''}
            </span>
          </div>
        </header>

        {/* Aviso de e-mail não verificado */}
        {!emailVerified && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <MailCheck className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Confirme seu e-mail para liberar gravações e alterações no banco de dados.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={sendingVerify}
                onClick={() => void handleResend()}
                className="px-3 py-1.5 rounded-md bg-white border border-amber-300 text-amber-900 font-medium hover:bg-amber-100 whitespace-nowrap cursor-pointer"
              >
                {sendingVerify ? 'Enviando...' : 'Reenviar e-mail'}
              </button>
              <button
                type="button"
                onClick={() => void refreshUserSession()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-amber-700 text-white font-medium hover:bg-amber-800 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Já confirmei
              </button>
            </div>
          </div>
        )}

        {/* Cabeçalho da página + ação primária sempre no canto direito (desktop) */}
        <main className="flex-1 px-4 lg:px-8 py-5 lg:py-7 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
                {title}
              </h1>
              {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
            </div>
            {headerAction && <div className="shrink-0 flex flex-wrap gap-2">{headerAction}</div>}
          </div>

          {children}
        </main>
      </div>

      {/* Barra inferior mobile (<= 15% altura, alvos >= 44px) */}
      <nav
        aria-label="Atalhos rápidos"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 h-16 px-1"
      >
        {mobileQuickItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium min-h-[44px] cursor-pointer ${
                isActive ? 'text-[#1D4ED8]' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.id === 'mensagens' && unreadMessagesCount > 0 && (
                  <span className="absolute -top-1 -right-2 px-1 rounded-full bg-[#1D4ED8] text-white text-[9px] font-mono tabular-nums leading-tight">
                    {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                  </span>
                )}
              </div>
              <span className="truncate max-w-full">{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 min-h-[44px] cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          <span>Menu</span>
        </button>
      </nav>
    </div>
  );
};
