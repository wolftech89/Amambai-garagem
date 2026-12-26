import React, { useState } from 'react';
import { Bus, Lock, User, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

export const LoginView: React.FC = () => {
  const {
    loginWithUsername,
    loginWithEmail,
    loginWithGoogle,
    requestPasswordReset,
    accessDeniedMessage,
    user,
    logout,
  } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Usuário, e-mail ou senha incorretos.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Para contas sem e-mail, digite seu nome de usuário local (ex: joao.silva). Para Administrador TI, use Entrar com conta Google.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Janela de login fechada antes da conclusão.';
    }
    if (err instanceof Error && err.message) {
      return err.message;
    }
    return 'Não foi possível concluir o acesso. Verifique sua conexão e tente novamente.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const cleanId = identifier.trim();
      if (mode === 'reset') {
        if (!cleanId.includes('@')) {
          setError('Contas locais sem e-mail devem solicitar a nova senha ao Administrador de T.I.');
          return;
        }
        await requestPasswordReset(cleanId);
        setInfo('Se o e-mail estiver cadastrado, enviamos um link para redefinir sua senha.');
      } else if (cleanId.includes('@')) {
        await loginWithEmail(cleanId, password);
      } else {
        await loginWithUsername(cleanId, password);
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen hud-canvas text-slate-100 flex flex-col lg:flex-row">
      {/* Painel institucional com arte de precisão */}
      <aside className="hidden lg:flex lg:w-[460px] xl:w-[540px] relative overflow-hidden bg-[#10151D] border-r border-slate-700/35 text-slate-100 flex-col justify-between p-10 shrink-0">
        <img
          src="/src/assets/images/precision_fleet_hero_1798285930511.jpg"
          alt="Ilustração técnica de ônibus moderno em titânio"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55 pointer-events-none select-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#0D1117]/88 via-[#0D1117]/65 to-[#0D1117]/94 pointer-events-none"
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-cyan-500/12 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5" />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight text-white">
              Amambai Garagem
            </span>
          </div>
          <h1 className="mt-14 font-display text-3xl font-semibold leading-tight tracking-tight text-slate-50">
            Controle completo da frota, da saúde ocupacional e dos custos da garagem.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300/90">
            Plataforma unificada para gestão executiva, frota, oficina, financeiro, RH &amp; saúde e administração de T.I — com acesso local sem necessidade de e-mail e operação em desktop e celular.
          </p>
        </div>

        <div className="relative z-10 space-y-3.5 border-t border-slate-700/40 pt-6 text-xs text-slate-400">
          <div className="flex items-center justify-between gap-4">
            <span>Perfis protegidos</span>
            <span className="text-cyan-200 font-medium">Admin TI · Gestor · RH · Frota · Mecânico</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span>Autenticação da equipe</span>
            <span className="text-slate-200 font-medium">Usuário e senha locais (sem e-mail)</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span>Integração externa</span>
            <span className="text-cyan-300 font-medium font-mono">API REST /api/v1</span>
          </div>
        </div>
      </aside>

      {/* Área de login */}
      <main className="flex-1 flex flex-col justify-center items-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="w-9 h-9 rounded bg-cyan-500/15 border border-cyan-400/50 text-cyan-300 flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5" />
            </div>
            <span className="font-scifi text-lg font-semibold tracking-wide text-white">
              Amambai Garagem
            </span>
          </div>

          <div className="hud-panel p-6 sm:p-8">
            <h2 className="font-scifi text-xl font-semibold text-white tracking-wide">
              {mode === 'login' ? 'Acessar sistema' : 'Recuperar senha'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              {mode === 'login'
                ? 'Entre com o usuário e senha cadastrados no sistema pelo Administrador de T.I.'
                : 'Para contas vinculadas a e-mail, informe o endereço abaixo. Usuários locais pedem redefinição à T.I.'}
            </p>

            {accessDeniedMessage && (
              <div className="mt-4 flex items-start gap-2.5 p-3 rounded bg-amber-950/50 border border-amber-500/40 text-xs text-amber-100">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <div className="space-y-2">
                  <p>{accessDeniedMessage}</p>
                  {user && (
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="underline font-medium text-amber-300 cursor-pointer"
                    >
                      Sair desta conta ({user.email})
                    </button>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="mt-4 flex items-start gap-2.5 p-3 rounded bg-rose-950/50 border border-rose-500/40 text-xs text-rose-100">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div className="mt-4 flex items-start gap-2.5 p-3 rounded bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-100">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <span>{info}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-identifier" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Usuário (ou e-mail)
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-cyan-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-identifier"
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Ex: carlos.silva"
                    className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-lg bg-[#10151D] border border-slate-700/60 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400/70"
                  />
                </div>
              </div>

              {mode === 'login' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="text-xs font-medium text-slate-300">
                      Senha
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setInfo(null);
                      }}
                      className="text-xs font-medium text-cyan-300 hover:underline cursor-pointer"
                    >
                      Esqueceu a senha?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-cyan-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Digite sua senha"
                      className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-lg bg-[#10151D] border border-slate-700/60 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400/70"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-cyan-400/40 bg-cyan-500 text-[#0B1017] text-sm font-semibold hover:bg-cyan-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Aguarde...'
                  : mode === 'login'
                    ? 'Entrar'
                    : 'Enviar link de recuperação'}
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setInfo(null);
                  }}
                  className="w-full min-h-[42px] text-xs font-medium text-slate-400 hover:text-cyan-200 cursor-pointer"
                >
                  Voltar para o login
                </button>
              )}
            </form>

            {mode === 'login' && (
              <>
                <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
                  <div className="flex-1 h-px bg-slate-700/50" />
                  <span>ou</span>
                  <div className="flex-1 h-px bg-slate-700/50" />
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleGoogle()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-700/60 bg-[#10151D] text-sm font-medium text-slate-100 hover:border-cyan-400/45 hover:bg-slate-800/70 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                  Entrar com conta Google
                </button>
                <p className="mt-3 text-[11px] text-center text-slate-500">
                  Acesso principal do Administrador de T.I com conta Google.
                </p>
              </>
            )}
          </div>

          <div className="mt-4 flex justify-center">
            <PWAInstallButton variant="header" />
          </div>
        </div>
      </main>
    </div>
  );
};
