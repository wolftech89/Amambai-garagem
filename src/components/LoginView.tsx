import React, { useState } from 'react';
import { Bus, Lock, Mail, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

export const LoginView: React.FC = () => {
  const { loginWithEmail, loginWithGoogle, requestPasswordReset, accessDeniedMessage, user, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'E-mail ou senha incorretos.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'O login por e-mail/senha ainda precisa ser ativado no Console do Firebase (Authentication > Métodos de login). Enquanto isso, entre com sua conta Google de Administrador.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Janela de login fechada antes da conclusão.';
    }
    return 'Não foi possível concluir o acesso. Verifique sua conexão e tente novamente.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await requestPasswordReset(email);
        setInfo('Se o e-mail estiver cadastrado, enviamos um link para redefinir sua senha.');
      } else {
        await loginWithEmail(email, password);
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
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Painel institucional escuro */}
      <aside className="hidden lg:flex lg:w-[440px] xl:w-[500px] bg-[#0F172A] text-white flex-col justify-between p-10 shrink-0">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#1D4ED8] flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg font-semibold tracking-tight font-[var(--font-display)]">
              Amambai Garagem
            </span>
          </div>
          <h1 className="mt-14 text-3xl font-semibold leading-tight tracking-tight text-white">
            Controle completo da frota, da manutenção e dos custos da garagem.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Plataforma única para gestores, gestores de frota, mecânicos e administração de T.I — com operação offline no Windows e Android, importação de planilhas antigas e API REST pronta para agentes OpenBot.
          </p>
        </div>

        <div className="space-y-4 border-t border-slate-800 pt-6 text-xs text-slate-400">
          <div className="flex items-center justify-between gap-4">
            <span>Perfis protegidos</span>
            <span className="text-slate-200 font-medium">Admin TI · Gestor · Frota · Mecânico</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span>Sincronização</span>
            <span className="text-slate-200 font-medium">Nuvem gratuita + cache offline</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span>Integração externa</span>
            <span className="text-slate-200 font-medium font-mono">API REST /api/v1</span>
          </div>
        </div>
      </aside>

      {/* Área de login */}
      <main className="flex-1 flex flex-col justify-center items-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="w-9 h-9 rounded-lg bg-[#0F172A] flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg font-semibold tracking-tight text-slate-900">
              Amambai Garagem
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <h2 className="text-xl font-semibold text-slate-900">
              {mode === 'login' ? 'Acessar sistema' : 'Recuperar senha'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {mode === 'login'
                ? 'Entre com o e-mail e senha fornecidos pelo Administrador de T.I.'
                : 'Informe seu e-mail cadastrado para receber o link de redefinição.'}
            </p>

            {accessDeniedMessage && (
              <div className="mt-4 flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <div className="space-y-2">
                  <p>{accessDeniedMessage}</p>
                  {user && (
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="underline font-medium text-amber-950 cursor-pointer"
                    >
                      Sair desta conta ({user.email})
                    </button>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="mt-4 flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div className="mt-4 flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                <span>{info}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  E-mail
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@empresa.com.br"
                    className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                  />
                </div>
              </div>

              {mode === 'login' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="text-xs font-medium text-slate-700">
                      Senha
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setInfo(null);
                      }}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Esqueceu a senha?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Digite sua senha"
                      className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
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
                  className="w-full min-h-[42px] text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Voltar para o login
                </button>
              )}
            </form>

            {mode === 'login' && (
              <>
                <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                  <div className="flex-1 h-px bg-slate-200" />
                  <span>ou</span>
                  <div className="flex-1 h-px bg-slate-200" />
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleGoogle()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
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
                  Primeiro acesso do Administrador de T.I pode ser feito com Google.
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
