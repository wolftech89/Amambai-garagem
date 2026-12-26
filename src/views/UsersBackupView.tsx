import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, EyeOff, KeyRound, Pencil, ShieldCheck, Trash2, UserCheck, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { ROLE_LABELS, type UserProfile, type UserRole } from '../types';
import { exportToJson, todayISO } from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

function suggestUsername(nome: string): string {
  return nome
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 32);
}

export const UsersBackupView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const {
    createLocalCollaborator,
    updateLocalCollaborator,
    deleteLocalCollaborator,
    profile: currentProfile,
  } = useAuth();
  const {
    users,
    localUsers,
    buses,
    lines,
    fuelLogs,
    mileageLogs,
    maintenances,
    financialEntries,
    hrEmployees,
    hrExams,
    hrMedicalLeaves,
    updateUserProfile,
    refreshLocalUsers,
  } = useData();
  const { showToast } = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [usernameEditedManually, setUsernameEditedManually] = useState(false);
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [form, setForm] = useState({
    nome: '',
    username: '',
    password: '',
    role: 'mecanico' as UserRole,
  });

  const [editUser, setEditUser] = useState<UserProfile | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [showEditPwd, setShowEditPwd] = useState(false);
  const [editForm, setEditForm] = useState({
    nome: '',
    username: '',
    role: 'mecanico' as UserRole,
    ativo: true,
    newPassword: '',
  });

  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  useEffect(() => {
    if (openCreateSignal > 0) {
      setForm({ nome: '', username: '', password: '', role: 'mecanico' });
      setUsernameEditedManually(false);
      setShowCreatePwd(false);
      setCreateOpen(true);
    }
  }, [openCreateSignal]);

  const stats = useMemo(() => {
    const ativos = users.filter((u) => u.ativo).length;
    const locais = users.filter((u) => u.authType === 'local' || Boolean(u.username)).length;
    return { total: users.length, ativos, locais };
  }, [users]);

  const handleNomeChange = (val: string) => {
    setForm((prev) => ({
      ...prev,
      nome: val,
      username: usernameEditedManually ? prev.username : suggestUsername(val),
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.nome.trim().length < 2) {
      showToast('Informe o nome completo do usuário.', 'error');
      return;
    }
    const cleanUsername = suggestUsername(form.username);
    if (cleanUsername.length < 3) {
      showToast('O usuário/login precisa ter ao menos 3 caracteres.', 'error');
      return;
    }
    if (form.password.length < 6) {
      showToast('A senha precisa ter no mínimo 6 caracteres.', 'error');
      return;
    }
    setCreating(true);
    try {
      await createLocalCollaborator({
        nome: form.nome.trim(),
        username: cleanUsername,
        password: form.password,
        role: form.role,
      });
      await refreshLocalUsers();
      showToast(`Usuário "${cleanUsername}" criado com senha local (sem e-mail).`, 'success');
      setCreateOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao cadastrar usuário.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (u: UserProfile) => {
    setEditUser(u);
    setShowEditPwd(false);
    setEditForm({
      nome: u.nome,
      username: u.username || '',
      role: u.role,
      ativo: u.ativo,
      newPassword: '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    if (editForm.nome.trim().length < 2) {
      showToast('Informe um nome válido.', 'error');
      return;
    }
    if (editForm.newPassword && editForm.newPassword.length < 6) {
      showToast('A nova senha deve ter ao menos 6 caracteres.', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      const isLocal =
        editUser.authType === 'local' ||
        localUsers.some((lu) => lu.uid === editUser.uid) ||
        editUser.uid.startsWith('loc_');

      if (isLocal) {
        const cleanUser = suggestUsername(editForm.username);
        if (cleanUser.length < 3) {
          showToast('O login precisa ter ao menos 3 caracteres.', 'error');
          setSavingEdit(false);
          return;
        }
        await updateLocalCollaborator(editUser.uid, {
          nome: editForm.nome.trim(),
          username: cleanUser,
          role: editForm.role,
          ativo: editForm.ativo,
          ...(editForm.newPassword ? { password: editForm.newPassword } : {}),
        });
        await refreshLocalUsers();
        showToast(
          editForm.newPassword ? 'Usuário e senha atualizados.' : 'Dados do usuário atualizados.',
          'success'
        );
      } else {
        await updateUserProfile(editUser.uid, {
          nome: editForm.nome.trim(),
          role: editForm.role,
          ativo: editForm.ativo,
        });
      }
      setEditUser(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar usuário.', 'error');
    } finally {
      setSavingEdit(false);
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

  const handleDeleteLocal = async (uid: string) => {
    try {
      await deleteLocalCollaborator(uid);
      await refreshLocalUsers();
      setConfirmDeleteUid(null);
      showToast('Usuário removido do banco de acessos.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao remover usuário.', 'error');
    }
  };

  const handleFullBackup = () => {
    exportToJson(`backup-amambai-garagem-${todayISO()}.json`, {
      exportedAt: new Date().toISOString(),
      version: 3,
      data: {
        buses,
        lines,
        fuelLogs,
        mileageLogs,
        maintenances,
        financialEntries,
        hrEmployees,
        hrExams,
        hrMedicalLeaves,
        users: users.map((u) => ({
          uid: u.uid,
          nome: u.nome,
          ...(u.username ? { username: u.username } : {}),
          ...(u.email ? { email: u.email } : {}),
          authType: u.authType || (u.username ? 'local' : 'firebase'),
          role: u.role,
          ativo: u.ativo,
        })),
      },
    });
    showToast('Backup completo baixado em JSON.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* KPIs de acesso */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="hud-panel p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Usuários cadastrados</p>
            <p className="mt-1 font-scifi text-2xl font-semibold text-white tabular-nums">{stats.total}</p>
          </div>
          <Users className="w-6 h-6 text-cyan-400/75 shrink-0" />
        </div>
        <div className="hud-panel p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Contas ativas</p>
            <p className="mt-1 font-scifi text-2xl font-semibold text-emerald-400 tabular-nums">{stats.ativos}</p>
          </div>
          <UserCheck className="w-6 h-6 text-emerald-400/75 shrink-0" />
        </div>
        <div className="hud-panel p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Contas locais (sem e-mail)</p>
            <p className="mt-1 font-scifi text-2xl font-semibold text-cyan-300 tabular-nums">{stats.locais}</p>
          </div>
          <KeyRound className="w-6 h-6 text-cyan-300/75 shrink-0" />
        </div>
      </section>

      {/* Informação clara sobre banco de usuários local */}
      <div className="flex items-start gap-2.5 p-4 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-xs text-slate-200">
        <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
        <p>
          Os usuários criados aqui utilizam <strong>nome de login + senha salvos com criptografia no banco do sistema</strong>, sem necessidade de conta Google ou e-mail. Você pode criar, editar, trocar a senha ou desativar o acesso a qualquer momento.
        </p>
      </div>

      {/* Lista de colaboradores */}
      <section className="hud-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-cyan-500/20 flex items-center justify-between gap-3">
          <h2 className="font-scifi text-base font-semibold text-white">Banco de usuários do sistema</h2>
          <button
            type="button"
            onClick={() => {
              setForm({ nome: '', username: '', password: '', role: 'mecanico' });
              setUsernameEditedManually(false);
              setShowCreatePwd(false);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-cyan-400/50 bg-cyan-500/15 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Criar usuário sem e-mail
          </button>
        </div>

        <div className="divide-y divide-slate-800/80">
          {users.map((u) => {
            const isSelf = u.uid === currentProfile?.uid;
            const isLocal =
              u.authType === 'local' ||
              localUsers.some((lu) => lu.uid === u.uid) ||
              u.uid.startsWith('loc_');

            return (
              <div key={u.uid} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-sm text-slate-100 truncate">{u.nome}</span>
                    <span
                      className={`px-2 py-0.5 rounded-sm text-[10px] font-mono border ${
                        u.ativo
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                          : 'bg-rose-500/15 text-rose-300 border-rose-400/35'
                      }`}
                    >
                      {u.ativo ? 'Ativo' : 'Desativado'}
                    </span>
                    <span className="px-2 py-0.5 rounded-sm text-[10px] font-mono border border-cyan-500/25 bg-[#10151D] text-cyan-200">
                      {isLocal ? 'Acesso local (sem e-mail)' : 'Conta Google'}
                    </span>
                    {isSelf && (
                      <span className="px-2 py-0.5 rounded-sm text-[10px] font-mono bg-cyan-500/20 text-cyan-200">
                        Você
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 font-mono truncate">
                    {u.username ? `Usuário: ${u.username}` : u.email || u.uid}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <select
                    disabled={isSelf}
                    value={u.role}
                    onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-200 disabled:bg-slate-900/60 disabled:text-slate-500"
                    aria-label={`Perfil de ${u.nome}`}
                  >
                    {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>

                  {isLocal && (
                    <button
                      type="button"
                      onClick={() => openEditModal(u)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-medium text-cyan-200 hover:bg-cyan-500/10 cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar / Senha
                    </button>
                  )}

                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(u)}
                      className="px-3 py-2 min-h-[38px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer whitespace-nowrap"
                    >
                      {u.ativo ? 'Desativar' : 'Reativar'}
                    </button>
                  )}

                  {isLocal && !isSelf &&
                    (confirmDeleteUid === u.uid ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDeleteLocal(u.uid)}
                          className="px-2.5 py-2 min-h-[38px] rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUid(null)}
                          className="px-2.5 py-2 min-h-[38px] rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteUid(u.uid)}
                        className="p-2 min-h-[38px] rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                        title="Excluir usuário"
                        aria-label={`Excluir ${u.nome}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Backup manual em JSON */}
      <section className="hud-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-white">Backup local em JSON</h2>
          <p className="text-xs text-slate-400 mt-1">
            Baixe uma cópia completa de {buses.length} ônibus, {lines.length} linhas, {fuelLogs.length} abastecimentos,{' '}
            {mileageLogs.length} leituras de KM, {maintenances.length} manutenções, {financialEntries.length} lançamentos financeiros e{' '}
            {hrEmployees.length} prontuários / {hrExams.length} exames de RH.
          </p>
        </div>
        <button
          type="button"
          onClick={handleFullBackup}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-cyan-500/15 text-cyan-200 border border-cyan-400/45 text-sm font-medium hover:bg-cyan-500/25 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Baixar backup JSON
        </button>
      </section>

      {/* Modal Criar Usuário Sem E-mail */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Cadastrar usuário (sem e-mail)"
        subtitle="O acesso ficará salvo no banco de usuários do sistema usando nome de login e senha local."
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="user-form"
              disabled={creating}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {creating ? 'Salvando...' : 'Criar acesso'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Nome completo *</label>
            <input
              required
              value={form.nome}
              onChange={(e) => handleNomeChange(e.target.value)}
              placeholder="Ex: Carlos Eduardo"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Usuário / Login de acesso *
            </label>
            <input
              required
              value={form.username}
              onChange={(e) => {
                setUsernameEditedManually(true);
                setForm({ ...form, username: suggestUsername(e.target.value) });
              }}
              placeholder="Ex: carlos.eduardo"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Sem e-mail: use letras minúsculas, números, ponto (.), traço (-) ou sublinhado (_).
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Senha de acesso *</label>
            <div className="relative">
              <input
                type={showCreatePwd ? 'text' : 'password'}
                required
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Mínimo 6 caracteres"
                className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-lg border border-cyan-500/25 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowCreatePwd((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-200 cursor-pointer"
                aria-label="Mostrar ou ocultar senha"
              >
                {showCreatePwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Perfil de acesso *</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
            >
              <option value="mecanico">Mecânico (frota, KM, abastecimento, manutenção)</option>
              <option value="gestor_frota">Gestor de Frota (frota, linhas, planilhas, manutenção)</option>
              <option value="rh">Recursos Humanos (RH, exames de rotina, ASO e saúde)</option>
              <option value="gestor">Gestor (visão geral, financeiro, RH e relatórios)</option>
              <option value="admin_ti">Admin de T.I (acesso total + usuários + sistema)</option>
            </select>
          </div>
        </form>
      </Modal>

      {/* Modal Editar Usuário Local / Redefinir Senha */}
      <Modal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title="Editar usuário e senha"
        subtitle={editUser ? `Login atual: ${editUser.username || editUser.email || editUser.uid}` : ''}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditUser(null)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="edit-user-form"
              disabled={savingEdit}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {savingEdit ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </>
        }
      >
        {editUser && (
          <form id="edit-user-form" onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Nome completo *</label>
              <input
                required
                value={editForm.nome}
                onChange={(e) => setEditForm({ ...editForm, nome: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Usuário / Login *</label>
              <input
                required
                value={editForm.username}
                onChange={(e) => setEditForm({ ...editForm, username: suggestUsername(e.target.value) })}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Perfil *</label>
                <select
                  disabled={editUser.uid === currentProfile?.uid}
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
                >
                  {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Situação</label>
                <select
                  disabled={editUser.uid === currentProfile?.uid}
                  value={editForm.ativo ? 'ativo' : 'inativo'}
                  onChange={(e) => setEditForm({ ...editForm, ativo: e.target.value === 'ativo' })}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm bg-[#141A23]"
                >
                  <option value="ativo">Ativo</option>
                  <option value="inativo">Desativado</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Nova senha (deixe em branco para manter a atual)
              </label>
              <div className="relative">
                <input
                  type={showEditPwd ? 'text' : 'password'}
                  minLength={6}
                  value={editForm.newPassword}
                  onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })}
                  placeholder="Digite apenas se desejar alterar a senha"
                  className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-lg border border-cyan-500/25 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowEditPwd((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-200 cursor-pointer"
                  aria-label="Mostrar ou ocultar nova senha"
                >
                  {showEditPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
