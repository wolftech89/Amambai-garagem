import React, { useState } from 'react';
import {
  LayoutDashboard,
  Bus,
  Wallet,
  MessageSquare,
  Cpu,
  Users,
  Activity,
  Lightbulb,
  HeartPulse,
  FileBarChart2,
  Menu,
  X,
  LogOut,
  WifiOff,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { AUTH_BYPASS_ENABLED, isOwnerTiUser } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { ROLE_LABELS, type NavSection, type UserRole } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { useToast } from './Toast';

export interface NavItem {
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
  ownerOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboards',
    label: 'Dashboards',
    shortLabel: 'Painéis',
    icon: LayoutDashboard,
    roles: ['admin_ti', 'gestor', 'rh', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'relatorios',
    label: 'Relatórios',
    shortLabel: 'Relatórios',
    icon: FileBarChart2,
    roles: ['admin_ti', 'gestor', 'rh', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'frota_config',
    label: 'Configuração da Frota',
    shortLabel: 'Frota',
    icon: Bus,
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
    id: 'rh',
    label: 'RH & Saúde',
    shortLabel: 'RH',
    icon: HeartPulse,
    roles: ['admin_ti', 'gestor', 'rh'],
  },
  {
    id: 'comunicacao',
    label: 'Comunicação e Chat',
    shortLabel: 'Chat',
    icon: MessageSquare,
    roles: ['admin_ti', 'gestor', 'rh', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'ti_sistema',
    label: 'T.I, Agentes & Sistema',
    shortLabel: 'T.I',
    icon: Cpu,
    roles: ['admin_ti'],
    ownerOnly: true,
  },
  {
    id: 'usuarios',
    label: 'Cadastro de Usuários',
    shortLabel: 'Usuários',
    icon: Users,
    roles: ['admin_ti'],
  },
  {
    id: 'status_sistema',
    label: 'Status do Sistema',
    shortLabel: 'Status',
    icon: Activity,
    roles: ['admin_ti', 'gestor', 'rh', 'gestor_frota', 'mecanico'],
  },
  {
    id: 'melhorias',
    label: 'Melhorias & Bugs',
    shortLabel: 'Melhorias',
    icon: Lightbulb,
    roles: ['admin_ti', 'gestor', 'rh', 'gestor_frota', 'mecanico'],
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
  const { user, profile, role, emailVerified, resendVerificationEmail, refreshUserSession, logout } = useAuth();
  const { unreadMessagesCount, improvementTickets, hrEmployees, hrExams } = useData();
  const isOnline = useOnlineStatus();
  const { showToast } = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);

  const isDashboard = active === 'dashboards';
  const isOwnerTi = isOwnerTiUser(profile?.email || user?.email);
  const visibleItems = NAV_ITEMS.filter(
    (item) => role && item.roles.includes(role) && (!item.ownerOnly || isOwnerTi)
  );
  const mobileQuickItems = visibleItems
    .filter((item) => ['dashboards', 'relatorios', 'frota_config', 'rh', 'comunicacao'].includes(item.id))
    .slice(0, 4);
  const openTicketsCount = improvementTickets.filter(
    (t) => t.status === 'aberto' || t.status === 'em_analise' || t.status === 'em_desenvolvimento'
  ).length;

  const canSeeHr = role === 'admin_ti' || role === 'gestor' || role === 'rh';
  const hrCriticalCount = React.useMemo(() => {
    if (!canSeeHr) return 0;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + 30);
    const cutoffIso = cutoff.toISOString().slice(0, 10);
    const activeIds = new Set(hrEmployees.filter((e) => e.status !== 'desligado').map((e) => e.id));
    let alerts = 0;
    for (const emp of hrEmployees) {
      if (emp.status === 'desligado') continue;
      if (emp.toxicologicoValidade && emp.toxicologicoValidade.slice(0, 10) <= cutoffIso) alerts++;
      if (emp.cnhValidade && emp.cnhValidade.slice(0, 10) <= cutoffIso) alerts++;
    }
    for (const ex of hrExams) {
      if (!activeIds.has(ex.employeeId)) continue;
      if (ex.status === 'cancelado') continue;
      if (ex.status === 'vencido') {
        alerts++;
      } else if (ex.status === 'realizado' && ex.dataVencimento && ex.dataVencimento.slice(0, 10) <= cutoffIso) {
        alerts++;
      }
    }
    return alerts;
  }, [canSeeHr, hrEmployees, hrExams]);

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

  const getBadgeCount = (id: NavSection) => {
    if (id === 'comunicacao') return unreadMessagesCount;
    if (id === 'melhorias') return openTicketsCount;
    if (id === 'rh') return hrCriticalCount;
    return 0;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#10151D] text-slate-200 border-r border-slate-700/40">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-700/35 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/12 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0">
            <Bus className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap truncate">
            Amambai
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-2 -mr-2 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-slate-800/70 cursor-pointer"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Menu principal">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          const badge = getBadgeCount(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                isActive
                  ? 'bg-cyan-500/14 text-cyan-100 border-cyan-400/30'
                  : 'text-slate-300 border-transparent hover:bg-slate-800/60 hover:text-slate-100'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span className="truncate flex-1 text-left">{item.label}</span>
              {badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums shrink-0 ${
                    isActive
                      ? 'bg-cyan-500/90 text-[#0B1017] font-semibold'
                      : 'bg-slate-800 text-cyan-200 border border-slate-700/80'
                  }`}
                >
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-700/35 space-y-2.5 shrink-0">
        <PWAInstallButton variant="sidebar" />
        <div className="px-2 py-1.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-100 truncate">{profile?.nome || 'Colaborador'}</p>
            <p className="text-[11px] text-slate-400 truncate font-mono">
              {role ? ROLE_LABELS[role] : '—'}
            </p>
          </div>
          {!AUTH_BYPASS_ENABLED && (
            <button
              type="button"
              onClick={() => void logout()}
              className="p-2 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-slate-800/70 shrink-0 min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer"
              title="Sair do sistema"
              aria-label="Sair do sistema"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex hud-canvas text-slate-100">
      {/* Sidebar fixa desktop */}
      <aside className="hidden lg:block lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 z-30 no-print">
        {sidebarContent}
      </aside>

      {/* Gaveta mobile / tablet */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Área principal */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Barra superior */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 px-4 lg:px-8 flex items-center justify-between gap-4 border-b border-slate-700/35 bg-[#0D1117]/82 backdrop-blur-md no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-200 hover:bg-slate-800/70 min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">Garagem Amambai</span>
              <span className="hidden sm:inline text-slate-600" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-slate-100 tracking-tight truncate">
                {title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!isOnline && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                <span>Offline</span>
              </div>
            )}
            <span className="hidden md:inline text-xs font-mono text-slate-400 whitespace-nowrap">
              {role ? ROLE_LABELS[role] : ''}
            </span>
          </div>
        </header>

        {/* Aviso de e-mail não verificado */}
        {!emailVerified && (
          <div className="bg-amber-950/50 border-b border-amber-500/30 px-4 lg:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-100">
            <div className="flex items-center gap-2">
              <MailCheck className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Confirme seu e-mail para liberar gravações e alterações no banco de dados.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={sendingVerify}
                onClick={() => void handleResend()}
                className="px-3 py-1.5 rounded bg-[#141A23] border border-amber-500/40 text-amber-200 font-medium hover:bg-amber-500/15 whitespace-nowrap cursor-pointer"
              >
                {sendingVerify ? 'Enviando...' : 'Reenviar e-mail'}
              </button>
              <button
                type="button"
                onClick={() => void refreshUserSession()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-amber-500 text-slate-950 font-semibold hover:bg-amber-400 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Já confirmei
              </button>
            </div>
          </div>
        )}

        {/* Cabeçalho da página + ação primária sempre no canto direito (desktop) */}
        <main className="flex-1 px-4 lg:px-8 py-5 lg:py-7 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {!isDashboard && (
            <div className="hud-panel px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6 no-print">
              <div className="min-w-0">
                <h1 className="font-scifi text-xl sm:text-2xl font-semibold tracking-wide text-white">
                  {title}
                </h1>
                {subtitle && <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>}
              </div>
              {headerAction && <div className="shrink-0 flex flex-wrap gap-2">{headerAction}</div>}
            </div>
          )}

          {children}
        </main>
      </div>

      {/* Barra inferior mobile (<= 15% altura, alvos >= 44px) */}
      <nav
        aria-label="Atalhos rápidos"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#10151D]/95 border-t border-slate-700/40 backdrop-blur-md grid grid-cols-5 h-16 px-1 no-print"
      >
        {mobileQuickItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          const badge = getBadgeCount(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium min-h-[44px] cursor-pointer ${
                isActive ? 'text-cyan-300' : 'text-slate-400 hover:text-cyan-100'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {badge > 0 && (
                  <span className="absolute -top-1 -right-2 px-1 rounded-full bg-cyan-400 text-slate-950 font-semibold text-[9px] font-mono tabular-nums leading-tight">
                    {badge > 9 ? '9+' : badge}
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
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-400 hover:text-cyan-100 min-h-[44px] cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          <span>Menu</span>
        </button>
      </nav>
    </div>
  );
};
