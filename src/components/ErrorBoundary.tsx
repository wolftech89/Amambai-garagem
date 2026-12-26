import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Erro inesperado.' };
  }

  componentDidCatch(error: Error) {
    console.error('Erro na interface:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen hud-canvas flex items-center justify-center p-6">
          <div className="max-w-md w-full hud-panel p-6 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-3" />
            <h2 className="font-scifi text-lg font-semibold text-white">Algo saiu do esperado</h2>
            <p className="mt-2 text-sm text-slate-400">
              Ocorreu uma falha ao carregar esta tela. Verifique sua conexão e tente novamente.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded border border-cyan-400/70 bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar sistema
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
