import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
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
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  getSecondaryAuth,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type { UserProfile, UserRole } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  emailVerified: boolean;
  role: UserRole | null;
  accessDeniedMessage: string | null;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  registerCollaborator: (input: {
    nome: string;
    email: string;
    password: string;
    role: UserRole;
  }) => Promise<UserProfile>;
  resendVerificationEmail: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  refreshUserSession: () => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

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
          const updated: UserProfile = { ...data, nome: 'Rodrigo ( informática )', role: 'admin_ti', ativo: true };
          try {
            await setDoc(
              userRef,
              { nome: 'Rodrigo ( informática )', updatedAt: serverTimestamp() },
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
        'Esta conta ainda não está autorizada na Garagem Amambai. Solicite ao Administrador de T.I o cadastro do seu e-mail.'
      );
    } catch (err) {
      if (isBootstrap) {
        setProfile({
          uid: firebaseUser.uid,
          nome: 'Rodrigo ( informática )',
          email: firebaseUser.email || BOOTSTRAPPED_ADMIN_EMAIL,
          role: 'admin_ti',
          ativo: true,
        });
      } else {
        handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setAccessDeniedMessage(null);
        setAuthReady(true);
        return;
      }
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

  const loginWithEmail = async (email: string, password: string) => {
    setAccessDeniedMessage(null);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const loginWithGoogle = async () => {
    setAccessDeniedMessage(null);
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

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const refreshUserSession = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setUser(auth.currentUser);
      await resolveProfile(auth.currentUser);
    }
  };

  const logout = async () => {
    await firebaseSignOut(auth);
    setProfile(null);
    setAccessDeniedMessage(null);
  };

  const getIdToken = async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        emailVerified: Boolean(user?.emailVerified),
        role: profile?.role ?? null,
        accessDeniedMessage,
        loginWithEmail,
        loginWithGoogle,
        registerCollaborator,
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
