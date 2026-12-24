import React, { useState } from 'react';
import { Download, UserPlus, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { ROLE_LABELS, type UserProfile, type UserRole } from '../types';
import { exportToJson, todayISO } from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export const UsersBackupView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { registerCollaborator, profile: currentProfile } = useAuth();
  const { users, buses, lines, fuelLogs, mileageLogs, maintenances, financialEntries, updateUserProfile } =
    useData();
  const { showToast } = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    nome: '',
    email: '',
    password: '',
    role: 'mecanico' as UserRole,
  });

  React.useEffect(() => {
    if (openCreateSignal > 0) {
      setForm({ nome: '', email: '', password: '', role: 'mecanico' });
      setCreateOpen(true);
    }
  }, [openCreateSignal]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password.length < 6) {
      showToast('A senha provisória precisa ter ao menos 6 caracteres.', 'error');
      return;
    }
    setCreating(true);
    try {
      await registerCollaborator(form);
      showToast('Colaborador cadastrado. Peça para ele confirmar o e-mail enviado.', 'success');
      setCreateOpen(false);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        showToast(
          'Ative o método "E-mail/senha" no Console do Firebase (Authentication > Métodos de login).',
          'error'
        );
      } else if (code === 'auth/email-already-in-use') {
        showToast('Este e-mail já está cadastrado no Firebase.', 'error');
      } else {
        showToast(err instanceof Error ? err.message : 'Erro ao cadastrar colaborador.', 'error');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (u: UserProfile, newRole: UserRole) => {
    try {
      await updateUserProfile(u.uid, { role: newRole });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao alterar perfil.', 'error');
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    try {
      await updateUserProfile(u.uid, { ativo: !u.ativo });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar status.', 'error');
    }
  };

  const handleFullBackup = () => {
    exportToJson(`backup-amambai-garagem-${todayISO()}.json`, {
      exportedAt: new Date().toISOString(),
      version: 1,
      data: {
        buses,
        lines,
        fuelLogs,
        mileageLogs,
        maintenances,
        financialEntries,
        users: users.map((u) => ({ uid: u.uid, nome: u.nome, email: u.email, role: u.role, ativo: u.ativo })),
      },
    });
    showToast('Backup completo baixado em JSON.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Aviso útil sobre E-mail/Senha */}
      <div className="flex items-start gap-2.5 p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-slate-800">
        <AlertCircle className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-medium text-slate-900">Cadastro por e-mail e senha</p>
          <p>
            Para criar contas de e-mail/senha aqui pelo painel, certifique-se de que o provedor{' '}
            <strong>E-mail/senha</strong> está ativado em Firebase Console → Authentication → Sign-in method (projeto{' '}
            <code className="font-mono">zippy-signifier-0tpdm</code>).
          </p>
        </div>
      </div>

      {/* Lista de colaboradores */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Equipe e controle de acessos</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {users.map((u) => {
            const isSelf = u.uid === currentProfile?.uid;
            return (
              <div key={u.uid} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm text-slate-900 truncate">{u.nome}</span>
                    <span className={`text-xs font-medium ${u.ativo ? 'text-emerald-700' : 'text-red-700'}`}>
                      {u.ativo ? 'Ativo' : 'Desativado'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-mono truncate">{u.email}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <select
                    disabled={isSelf}
                    value={u.role}
                    onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 disabled:bg-slate-100"
                    aria-label={`Perfil de ${u.nome}`}
                  >
                    {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(u)}
                      className="px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {u.ativo ? 'Desativar' : 'Reativar'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Backup manual em JSON */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Backup local em JSON</h2>
          <p className="text-xs text-slate-600 mt-1">
            Baixe uma cópia completa de {buses.length} ônibus, {lines.length} linhas, {fuelLogs.length} abastecimentos,{' '}
            {mileageLogs.length} leituras de KM, {maintenances.length} manutenções e {financialEntries.length} lançamentos financeiros.
          </p>
        </div>
        <button
          type="button"
          onClick={handleFullBackup}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#0F172A] text-white text-sm font-medium hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Baixar backup JSON
        </button>
      </section>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Cadastrar colaborador"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="user-form"
              disabled={creating}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {creating ? 'Criando...' : 'Criar acesso'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nome completo *</label>
            <input
              required
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              placeholder="Ex: Carlos Eduardo"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">E-mail *</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="colaborador@empresa.com.br"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Senha provisória *</label>
            <input
              type="password"
              required
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Mínimo 6 caracteres"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Perfil de acesso *</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="mecanico">Mecânico (frota, KM, abastecimento, manutenção)</option>
              <option value="gestor_frota">Gestor de Frota (frota, linhas, planilhas, manutenção)</option>
              <option value="gestor">Gestor (visão geral, financeiro, relatórios)</option>
              <option value="admin_ti">Admin de T.I (acesso total + API OpenBot + usuários)</option>
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
};
