import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  sendEmailVerification,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  AUTH_BYPASS_ENABLED,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  getSecondaryAuth,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';

const OPEN_ACCESS_PROFILE: UserProfile = {
  uid: 'open_admin_ti',
  nome: 'Rodrigo ( informática )',
  email: BOOTSTRAPPED_ADMIN_EMAIL,
  username: 'admin',
  authType: 'local',
  role: 'admin_ti',
  ativo: true,
};
import type { LocalUserPublic, UserProfile, UserRole } from '../types';

export type AuthMode = 'firebase' | 'local' | null;

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authMode: AuthMode;
  authReady: boolean;
  emailVerified: boolean;
  role: UserRole | null;
  accessDeniedMessage: string | null;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithUsername: (username: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  registerCollaborator: (input: {
    nome: string;
    email: string;
    password: string;
    role: UserRole;
  }) => Promise<UserProfile>;
  createLocalCollaborator: (input: {
    nome: string;
    username: string;
    password: string;
    role: UserRole;
  }) => Promise<LocalUserPublic>;
  updateLocalCollaborator: (
    uid: string,
    patch: {
      nome?: string;
      username?: string;
      password?: string;
      role?: UserRole;
      ativo?: boolean;
    }
  ) => Promise<LocalUserPublic>;
  deleteLocalCollaborator: (uid: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  refreshUserSession: () => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(
    AUTH_BYPASS_ENABLED ? OPEN_ACCESS_PROFILE : null
  );
  const [authMode, setAuthMode] = useState<AuthMode>(AUTH_BYPASS_ENABLED ? 'local' : null);
  const [authReady, setAuthReady] = useState(AUTH_BYPASS_ENABLED);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

  // Kept strictly in memory (never localStorage or sessionStorage)
  const localTokenRef = useRef<string | null>(AUTH_BYPASS_ENABLED ? 'open-access' : null);

  const resolveProfile = useCallback(async (firebaseUser: User) => {
    setAccessDeniedMessage(null);
    const userRef = doc(db, 'users', firebaseUser.uid);
    const isBootstrap =
      firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
      firebaseUser.emailVerified;

    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        if (!data.ativo && !isBootstrap) {
          setProfile(null);
          setAccessDeniedMessage(
            'Seu acesso está desativado. Solicite a liberação ao Administrador de T.I.'
          );
          return;
        }
        if (isBootstrap && data.nome !== 'Rodrigo ( informática )') {
          const updated: UserProfile = {
            ...data,
            nome: 'Rodrigo ( informática )',
            role: 'admin_ti',
            ativo: true,
            authType: 'firebase',
          };
          try {
            await setDoc(
              userRef,
              { nome: 'Rodrigo ( informática )', authType: 'firebase', updatedAt: serverTimestamp() },
              { merge: true }
            );
          } catch {
            // Ignore offline merge failure
          }
          setProfile(updated);
          return;
        }
        setProfile(data);
        return;
      }

      if (isBootstrap) {
        const adminProfile: UserProfile = {
          uid: firebaseUser.uid,
          nome: 'Rodrigo ( informática )',
          email: firebaseUser.email || BOOTSTRAPPED_ADMIN_EMAIL,
          authType: 'firebase',
          role: 'admin_ti',
          ativo: true,
        };
        await setDoc(userRef, {
          ...adminProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setProfile(adminProfile);
        return;
      }

      setProfile(null);
      setAccessDeniedMessage(
        'Esta conta ainda não está autorizada na Garagem Amambai. Solicite ao Administrador de T.I o cadastro do seu acesso.'
      );
    } catch (err) {
      if (isBootstrap) {
        setProfile({
          uid: firebaseUser.uid,
          nome: 'Rodrigo ( informática )',
          email: firebaseUser.email || BOOTSTRAPPED_ADMIN_EMAIL,
          authType: 'firebase',
          role: 'admin_ti',
          ativo: true,
        });
      } else {
        handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
      }
    }
  }, []);

  useEffect(() => {
    if (AUTH_BYPASS_ENABLED) {
      setAuthMode('local');
      setProfile(OPEN_ACCESS_PROFILE);
      setAccessDeniedMessage(null);
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        if (localTokenRef.current) {
          setAuthReady(true);
          return;
        }
        setAuthMode(null);
        setProfile(null);
        setAccessDeniedMessage(null);
        setAuthReady(true);
        return;
      }
      localTokenRef.current = null;
      setAuthMode('firebase');
      try {
        await resolveProfile(firebaseUser);
      } catch {
        setAccessDeniedMessage('Não foi possível validar o perfil de acesso no momento.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [resolveProfile]);

  const getIdToken = useCallback(async () => {
    if (AUTH_BYPASS_ENABLED) {
      return localTokenRef.current || 'open-access';
    }
    if (localTokenRef.current) {
      return localTokenRef.current;
    }
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const loginWithEmail = async (email: string, password: string) => {
    setAccessDeniedMessage(null);
    localTokenRef.current = null;
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const loginWithUsername = async (username: string, password: string) => {
    setAccessDeniedMessage(null);
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const json = (await res.json()) as { token?: string; user?: LocalUserPublic; error?: string };
    if (!res.ok || !json.token || !json.user) {
      throw new Error(json.error || 'Usuário ou senha incorretos.');
    }
    localTokenRef.current = json.token;
    setUser(null);
    setAuthMode('local');
    setProfile({
      uid: json.user.uid,
      nome: json.user.nome,
      username: json.user.username,
      authType: 'local',
      role: json.user.role,
      ativo: json.user.ativo,
    });
    setAuthReady(true);
  };

  const loginWithGoogle = async () => {
    setAccessDeniedMessage(null);
    localTokenRef.current = null;
    await signInWithPopup(auth, googleProvider);
  };

  const registerCollaborator = async (input: {
    nome: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<UserProfile> => {
    const secondaryAuth = getSecondaryAuth();
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      input.email.trim(),
      input.password
    );
    const newUid = credential.user.uid;
    try {
      await sendEmailVerification(credential.user);
    } catch {
      // Verification email can also be resent later
    }
    await signOut(secondaryAuth);

    const newProfile: UserProfile = {
      uid: newUid,
      nome: input.nome.trim(),
      email: input.email.trim().toLowerCase(),
      authType: 'firebase',
      role: input.role,
      ativo: true,
    };

    try {
      await setDoc(doc(db, 'users', newUid), {
        ...newProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${newUid}`);
    }
    return newProfile;
  };

  const createLocalCollaborator = async (input: {
    nome: string;
    username: string;
    password: string;
    role: UserRole;
  }): Promise<LocalUserPublic> => {
    const token = await getIdToken();
    if (!token) throw new Error('Sessão de administrador não encontrada.');
    const res = await fetch('/api/admin/local-users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(input),
    });
    const json = (await res.json()) as { data?: LocalUserPublic; error?: string };
    if (!res.ok || !json.data) {
      throw new Error(json.error || 'Erro ao criar usuário local.');
    }
    return json.data;
  };

  const updateLocalCollaborator = async (
    uid: string,
    patch: {
      nome?: string;
      username?: string;
      password?: string;
      role?: UserRole;
      ativo?: boolean;
    }
  ): Promise<LocalUserPublic> => {
    const token = await getIdToken();
    if (!token) throw new Error('Sessão de administrador não encontrada.');
    const res = await fetch(`/api/admin/local-users/${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    const json = (await res.json()) as { data?: LocalUserPublic; error?: string };
    if (!res.ok || !json.data) {
      throw new Error(json.error || 'Erro ao atualizar usuário local.');
    }
    if (localTokenRef.current && profile?.uid === uid) {
      setProfile({
        uid: json.data.uid,
        nome: json.data.nome,
        username: json.data.username,
        authType: 'local',
        role: json.data.role,
        ativo: json.data.ativo,
      });
    }
    return json.data;
  };

  const deleteLocalCollaborator = async (uid: string): Promise<void> => {
    const token = await getIdToken();
    if (!token) throw new Error('Sessão de administrador não encontrada.');
    const res = await fetch(`/api/admin/local-users/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(json.error || 'Erro ao excluir usuário local.');
    }
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const refreshUserSession = async () => {
    if (localTokenRef.current) {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${localTokenRef.current}` },
      });
      if (!res.ok) {
        localTokenRef.current = null;
        setAuthMode(null);
        setProfile(null);
        return;
      }
      const json = (await res.json()) as { user?: LocalUserPublic };
      if (json.user) {
        setProfile({
          uid: json.user.uid,
          nome: json.user.nome,
          username: json.user.username,
          authType: 'local',
          role: json.user.role,
          ativo: json.user.ativo,
        });
      }
      return;
    }

    if (auth.currentUser) {
      await auth.currentUser.reload();
      setUser(auth.currentUser);
      await resolveProfile(auth.currentUser);
    }
  };

  const logout = async () => {
    if (AUTH_BYPASS_ENABLED) {
      return;
    }
    localTokenRef.current = null;
    setAuthMode(null);
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
    setUser(null);
    setProfile(null);
    setAccessDeniedMessage(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authMode,
        authReady,
        emailVerified: authMode === 'local' ? true : Boolean(user?.emailVerified),
        role: profile?.role ?? null,
        accessDeniedMessage,
        loginWithEmail,
        loginWithUsername,
        loginWithGoogle,
        registerCollaborator,
        createLocalCollaborator,
        updateLocalCollaborator,
        deleteLocalCollaborator,
        resendVerificationEmail,
        requestPasswordReset,
        refreshUserSession,
        logout,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  return ctx;
}
