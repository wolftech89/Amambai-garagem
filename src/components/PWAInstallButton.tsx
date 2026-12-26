import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './Modal';

export const PWAInstallButton: React.FC<{ variant?: 'sidebar' | 'header' }> = ({
  variant = 'sidebar',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] rounded-lg border border-slate-700/60 bg-[#141A23] text-cyan-200 text-xs font-medium hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : 'inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border border-slate-700/60 bg-[#141A23] text-cyan-200 text-xs font-medium hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={baseClass}>
        <Download className="w-4 h-4 shrink-0" />
        Instalar aplicativo
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowGuide(true)} className={baseClass}>
          <Smartphone className="w-4 h-4 shrink-0" />
          Instalar no iOS
        </button>
        <Modal
          open={showGuide}
          onClose={() => setShowGuide(false)}
          title="Instalar Amambai no iPhone ou iPad"
          footer={
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded border border-cyan-400/70 bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400 cursor-pointer"
            >
              Entendi
            </button>
          }
        >
          <ol className="space-y-3 text-sm text-slate-300 list-decimal list-inside">
            <li>Toque no ícone <strong className="text-white">Compartilhar</strong> na barra do Safari.</li>
            <li>Role a lista e escolha <strong className="text-white">Adicionar à Tela de Início</strong>.</li>
            <li>Confirme tocando em <strong className="text-white">Adicionar</strong> no canto superior direito.</li>
          </ol>
        </Modal>
      </>
    );
  }

  return null;
};
