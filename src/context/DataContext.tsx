import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ROLE_LABELS,
  type Bus,
  type BusLine,
  type ChatMessage,
  type ChatParticipant,
  type FinancialEntry,
  type FuelLog,
  type Maintenance,
  type MileageLog,
  type UserProfile,
  type UserRole,
} from '../types';
import { generateId } from '../utils/format';
import { useAuth } from './AuthContext';
import { useToast } from '../components/Toast';

interface PendingApiMutation {
  mutationId: string;
  collection: 'buses' | 'fuel_logs' | 'mileage_logs' | 'maintenances' | 'messages';
  action: 'create' | 'update';
  docId: string;
  payload: Record<string, unknown>;
  busKmUpdate?: { busId: string; kmAtual: number };
  createdAt: string;
  sourceKeyNome: string;
}

interface DataContextValue {
  buses: Bus[];
  lines: BusLine[];
  fuelLogs: FuelLog[];
  mileageLogs: MileageLog[];
  maintenances: Maintenance[];
  financialEntries: FinancialEntry[];
  users: UserProfile[];
  messages: ChatMessage[];
  chatDirectory: ChatParticipant[];
  unreadMessagesCount: number;
  loading: boolean;
  lastApiSyncAt: string | null;
  syncingApi: boolean;
  saveBus: (data: Omit<Bus, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteBus: (id: string) => Promise<void>;
  saveLine: (data: Omit<BusLine, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteLine: (id: string) => Promise<void>;
  allocateBusToLine: (busId: string, linhaId: string) => Promise<void>;
  addFuelLog: (input: Omit<FuelLog, 'id' | 'kmAnterior' | 'valorLitro' | 'consumoKmL' | 'createdBy' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  addMileageLog: (input: Omit<MileageLog, 'id' | 'kmAnterior' | 'kmPercorrido' | 'createdBy' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  saveMaintenance: (data: Omit<Maintenance, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteMaintenance: (id: string) => Promise<void>;
  saveFinancialEntry: (data: Omit<FinancialEntry, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteFinancialEntry: (id: string) => Promise<void>;
  updateUserProfile: (uid: string, patch: { nome?: string; role?: UserRole; ativo?: boolean }) => Promise<void>;
  sendMessage: (recipient: ChatParticipant, body: string) => Promise<void>;
  markMessagesRead: () => void;
  refreshChatDirectory: () => Promise<void>;
  syncWithRestApi: (silent?: boolean) => Promise<void>;
  bulkImport: (
    target: 'buses' | 'lines' | 'fuel_logs' | 'mileage_logs' | 'maintenances' | 'financial_entries',
    rows: Record<string, unknown>[]
  ) => Promise<number>;
}

const DataContext = createContext<DataContextValue | null>(null);

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== '') {
      out[k] = v;
    } else if (typeof v === 'boolean' || typeof v === 'number') {
      out[k] = v;
    }
  }
  return out;
}

function makeConversationId(a: string, b: string): string {
  if (a === 'geral' || b === 'geral') return 'geral';
  const sorted = [a, b].sort();
  return `dm__${sorted[0]}__${sorted[1]}`;
}

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile, authReady, role, getIdToken } = useAuth();
  const { showToast } = useToast();

  const [buses, setBuses] = useState<Bus[]>([]);
  const [lines, setLines] = useState<BusLine[]>([]);
  const [fuelLogs, setFuelLogs] = useState<FuelLog[]>([]);
  const [mileageLogs, setMileageLogs] = useState<MileageLog[]>([]);
  const [maintenances, setMaintenances] = useState<Maintenance[]>([]);
  const [financialEntries, setFinancialEntries] = useState<FinancialEntry[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [firestoreMessages, setFirestoreMessages] = useState<ChatMessage[]>([]);
  const [serverMessages, setServerMessages] = useState<ChatMessage[]>([]);
  const [apiDirectory, setApiDirectory] = useState<ChatParticipant[]>([]);
  const [lastReadIso, setLastReadIso] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [lastApiSyncAt, setLastApiSyncAt] = useState<string | null>(null);
  const [syncingApi, setSyncingApi] = useState(false);

  const syncingRef = useRef(false);
  const activeUid = profile?.uid ?? null;
  const activeRole = role;

  useEffect(() => {
    if (!activeUid) return;
    const saved = localStorage.getItem(`amambai_chat_last_read_${activeUid}`);
    setLastReadIso(saved || '');
  }, [activeUid]);

  const markMessagesRead = useCallback(() => {
    if (!activeUid) return;
    const now = new Date().toISOString();
    setLastReadIso(now);
    localStorage.setItem(`amambai_chat_last_read_${activeUid}`, now);
  }, [activeUid]);

  const refreshChatDirectory = useCallback(async () => {
    if (!user) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      const [dirRes, msgRes] = await Promise.all([
        fetch('/api/chat/directory', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/chat/messages', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (dirRes.ok) {
        const json = (await dirRes.json()) as { data: ChatParticipant[] };
        if (Array.isArray(json.data)) setApiDirectory(json.data);
      }
      if (msgRes.ok) {
        const json = (await msgRes.json()) as { data: ChatMessage[] };
        if (Array.isArray(json.data)) setServerMessages(json.data);
      }
    } catch {
      // Offline or transient failure
    }
  }, [user, getIdToken]);

  useEffect(() => {
    if (!authReady) return;
    if (!activeUid || !activeRole) {
      setBuses([]);
      setLines([]);
      setFuelLogs([]);
      setMileageLogs([]);
      setMaintenances([]);
      setFinancialEntries([]);
      setUsers([]);
      setFirestoreMessages([]);
      setServerMessages([]);
      setApiDirectory([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let initialized = 0;
    const markDone = () => {
      initialized += 1;
      if (initialized >= 3) setLoading(false);
    };

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'buses'), orderBy('prefixo'), limit(200)),
        (snap) => {
          setBuses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Bus, 'id'>) })));
          markDone();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'buses')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'lines'), orderBy('codigo'), limit(200)),
        (snap) => {
          setLines(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusLine, 'id'>) })));
          markDone();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'lines')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'fuel_logs'), orderBy('data', 'desc'), limit(300)),
        (snap) => {
          setFuelLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FuelLog, 'id'>) })));
          markDone();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'fuel_logs')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'mileage_logs'), orderBy('data', 'desc'), limit(300)),
        (snap) => {
          setMileageLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MileageLog, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'mileage_logs')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'maintenances'), orderBy('data', 'desc'), limit(300)),
        (snap) => {
          setMaintenances(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Maintenance, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'maintenances')
      )
    );

    // Messages (strictly obeying Firestore rules for Admin TI vs non-admin)
    if (activeRole === 'admin_ti') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'messages'), orderBy('createdAtIso', 'desc'), limit(250)),
          (snap) => {
            setFirestoreMessages(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
        )
      );
    } else {
      const buckets: Record<string, ChatMessage[]> = { channel: [], sent: [], recv: [] };
      const flush = () => {
        const map = new Map<string, ChatMessage>();
        Object.values(buckets).forEach((arr) => arr.forEach((m) => map.set(m.id, m)));
        setFirestoreMessages(Array.from(map.values()));
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'messages'), where('recipientType', '==', 'channel'), limit(150)),
          (snap) => {
            buckets.channel = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
            flush();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'messages'), where('senderId', '==', activeUid), limit(150)),
          (snap) => {
            buckets.sent = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
            flush();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'messages'), where('recipientId', '==', activeUid), limit(150)),
          (snap) => {
            buckets.recv = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
            flush();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
        )
      );
    }

    if (activeRole === 'admin_ti' || activeRole === 'gestor') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'financial_entries'), orderBy('data', 'desc'), limit(300)),
          (snap) => {
            setFinancialEntries(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FinancialEntry, 'id'>) }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'financial_entries')
        )
      );
    } else {
      setFinancialEntries([]);
    }

    if (activeRole === 'admin_ti') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), orderBy('email'), limit(100)),
          (snap) => {
            setUsers(snap.docs.map((d) => d.data() as UserProfile));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
    } else {
      setUsers([]);
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, activeUid, activeRole]);

  // Initial load of chat directory + agent messages
  useEffect(() => {
    if (!authReady || !activeUid) return;
    void refreshChatDirectory();
  }, [authReady, activeUid, refreshChatDirectory]);

  const messages = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const m of serverMessages) map.set(m.id, m);
    for (const m of firestoreMessages) map.set(m.id, m);
    return Array.from(map.values()).sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  }, [firestoreMessages, serverMessages]);

  const chatDirectory = useMemo<ChatParticipant[]>(() => {
    const map = new Map<string, ChatParticipant>();
    map.set('geral', {
      id: 'geral',
      name: 'Canal Geral da Garagem',
      type: 'channel',
      subtitle: 'Todos os colaboradores e agentes',
    });
    for (const p of apiDirectory) {
      map.set(p.id, p);
    }
    for (const u of users) {
      if (!u.ativo) continue;
      map.set(u.uid, {
        id: u.uid,
        name: u.nome,
        type: 'user',
        subtitle: ROLE_LABELS[u.role],
      });
    }
    if (profile) {
      map.set(profile.uid, {
        id: profile.uid,
        name: profile.nome,
        type: 'user',
        subtitle: ROLE_LABELS[profile.role],
      });
    }
    return Array.from(map.values());
  }, [apiDirectory, users, profile]);

  const unreadMessagesCount = useMemo(() => {
    if (!activeUid) return 0;
    return messages.filter((m) => {
      if (m.senderId === activeUid) return false;
      if (!lastReadIso) return true;
      return m.createdAtIso > lastReadIso;
    }).length;
  }, [messages, activeUid, lastReadIso]);

  const syncWithRestApi = useCallback(
    async (silent = false) => {
      if (activeRole !== 'admin_ti' || !user || syncingRef.current) return;
      syncingRef.current = true;
      if (!silent) setSyncingApi(true);
      try {
        const token = await getIdToken();
        if (!token) return;
        const adminUids = users.filter((u) => u.ativo && u.role === 'admin_ti').map((u) => u.uid);
        if (!adminUids.includes(user.uid)) adminUids.push(user.uid);

        const stripMeta = <T extends Record<string, unknown>>(arr: T[]) =>
          arr.map((item) => {
            const copy = { ...item };
            delete copy.createdAt;
            delete copy.updatedAt;
            return copy;
          });

        const directoryUsers = users
          .filter((u) => u.ativo)
          .map((u) => ({
            id: u.uid,
            name: u.nome,
            role: ROLE_LABELS[u.role],
          }));

        const res = await fetch('/api/admin/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            buses: stripMeta(buses as unknown as Record<string, unknown>[]),
            lines: stripMeta(lines as unknown as Record<string, unknown>[]),
            fuelLogs: stripMeta(fuelLogs as unknown as Record<string, unknown>[]),
            mileageLogs: stripMeta(mileageLogs as unknown as Record<string, unknown>[]),
            maintenances: stripMeta(maintenances as unknown as Record<string, unknown>[]),
            financialEntries: stripMeta(financialEntries as unknown as Record<string, unknown>[]),
            messages: stripMeta(firestoreMessages as unknown as Record<string, unknown>[]),
            directoryUsers,
            adminUids,
          }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          lastSyncedAt: string;
          pendingMutations: PendingApiMutation[];
        };
        setLastApiSyncAt(json.lastSyncedAt);

        // Commit pending mutations originated from OpenBot / Android REST API into Firestore
        if (json.pendingMutations && json.pendingMutations.length > 0 && user.emailVerified) {
          const batch = writeBatch(db);
          const appliedIds: string[] = [];
          for (const mut of json.pendingMutations.slice(0, 50)) {
            const targetRef = doc(db, mut.collection, mut.docId);
            if (mut.collection === 'messages') {
              batch.set(targetRef, {
                ...stripUndefined(mut.payload),
                createdBy: user.uid,
                createdAt: serverTimestamp(),
              });
            } else if (mut.action === 'create') {
              batch.set(targetRef, {
                ...stripUndefined(mut.payload),
                createdBy: user.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.update(targetRef, {
                ...stripUndefined(mut.payload),
                updatedAt: serverTimestamp(),
              });
            }
            if (mut.busKmUpdate) {
              batch.update(doc(db, 'buses', mut.busKmUpdate.busId), {
                kmAtual: mut.busKmUpdate.kmAtual,
                updatedAt: serverTimestamp(),
              });
            }
            appliedIds.push(mut.mutationId);
          }
          await batch.commit();
          await fetch('/api/admin/pending/ack', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ ids: appliedIds }),
          });
          showToast(
            `${appliedIds.length} atualização(ões) recebidas da API OpenBot/Android sincronizadas.`,
            'success'
          );
        } else if (!silent) {
          showToast('Espelho da API REST sincronizado com o banco em nuvem.', 'success');
        }
        void refreshChatDirectory();
      } catch {
        if (!silent) {
          showToast('Não foi possível sincronizar com a API REST agora.', 'error');
        }
      } finally {
        syncingRef.current = false;
        if (!silent) setSyncingApi(false);
      }
    },
    [
      activeRole,
      user,
      getIdToken,
      users,
      buses,
      lines,
      fuelLogs,
      mileageLogs,
      maintenances,
      financialEntries,
      firestoreMessages,
      refreshChatDirectory,
      showToast,
    ]
  );

  // Debounced auto-sync for Admin TI
  useEffect(() => {
    if (activeRole !== 'admin_ti' || loading || !user) return;
    const timer = setTimeout(() => {
      void syncWithRestApi(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [
    activeRole,
    loading,
    user,
    buses.length,
    lines.length,
    fuelLogs.length,
    mileageLogs.length,
    maintenances.length,
    financialEntries.length,
    firestoreMessages.length,
    users.length,
    syncWithRestApi,
  ]);

  const requireVerified = () => {
    if (!user) throw new Error('Usuário não autenticado.');
    if (!user.emailVerified) {
      throw new Error('Verifique seu e-mail para gravar alterações no banco de dados.');
    }
    return user.uid;
  };

  const sendMessage = async (recipient: ChatParticipant, body: string) => {
    const uid = requireVerified();
    const cleanBody = body.trim();
    if (!cleanBody) return;
    const id = generateId('msg');
    const nowIso = new Date().toISOString();
    const senderName = profile?.nome || 'Usuário';
    const senderRole = role ? ROLE_LABELS[role] : '';
    const conversationId = makeConversationId(uid, recipient.id);

    const payload = stripUndefined({
      conversationId,
      senderId: uid,
      senderName,
      senderType: 'user',
      senderRole,
      recipientId: recipient.id,
      recipientName: recipient.name,
      recipientType: recipient.type,
      body: cleanBody,
      createdAtIso: nowIso,
      origem: 'web',
      createdBy: uid,
    });

    try {
      await setDoc(doc(db, 'messages', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `messages/${id}`);
    }

    // Mirror to Express server so AI agents receive it right away via GET /api/v1/messages
    try {
      const token = await getIdToken();
      if (token) {
        await fetch('/api/chat/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            id,
            recipientId: recipient.id,
            body: cleanBody,
            senderName,
            senderRole,
          }),
        });
      }
    } catch {
      // Admin sync will catch up later
    }
    markMessagesRead();
  };

  const saveBus = async (
    data: Omit<Bus, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    const id = existingId || generateId('bus');
    const clean = stripUndefined({
      ...data,
      placa: data.placa.toUpperCase().trim(),
      prefixo: data.prefixo.trim(),
    });
    try {
      if (existingId) {
        await updateDoc(doc(db, 'buses', id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'buses', id), {
          ...clean,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(existingId ? 'Ônibus atualizado.' : 'Ônibus cadastrado na frota.', 'success');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `buses/${id}`);
    }
  };

  const deleteBus = async (id: string) => {
    requireVerified();
    try {
      await deleteDoc(doc(db, 'buses', id));
      showToast('Ônibus removido.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `buses/${id}`);
    }
  };

  const saveLine = async (
    data: Omit<BusLine, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    const id = existingId || generateId('lin');
    const clean = stripUndefined({ ...data });
    try {
      if (existingId) {
        await updateDoc(doc(db, 'lines', id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'lines', id), {
          ...clean,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(existingId ? 'Linha atualizada.' : 'Linha cadastrada.', 'success');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `lines/${id}`);
    }
  };

  const deleteLine = async (id: string) => {
    requireVerified();
    try {
      await deleteDoc(doc(db, 'lines', id));
      showToast('Linha removida.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `lines/${id}`);
    }
  };

  const allocateBusToLine = async (busId: string, linhaId: string) => {
    requireVerified();
    try {
      await updateDoc(doc(db, 'buses', busId), {
        linhaId,
        updatedAt: serverTimestamp(),
      });
      showToast('Alocação de linha atualizada.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `buses/${busId}`);
    }
  };

  const addFuelLog = async (
    input: Omit<FuelLog, 'id' | 'kmAnterior' | 'valorLitro' | 'consumoKmL' | 'createdBy' | 'createdAt' | 'updatedAt'>
  ) => {
    const uid = requireVerified();
    const bus = buses.find((b) => b.id === input.busId);
    if (!bus) throw new Error('Selecione um ônibus válido.');
    if (input.kmAtual < bus.kmAtual) {
      throw new Error(`KM informado (${input.kmAtual}) menor que o odômetro atual (${bus.kmAtual}).`);
    }

    const kmAnterior = bus.kmAtual;
    const kmRodado = input.kmAtual - kmAnterior;
    const valorLitro = Number((input.valorTotal / input.litros).toFixed(3));
    const consumoKmL =
      input.tanqueCheio && kmRodado > 0 ? Number((kmRodado / input.litros).toFixed(2)) : undefined;

    const id = generateId('fuel');
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'fuel_logs', id),
      stripUndefined({
        ...input,
        busPrefixo: bus.prefixo,
        kmAnterior,
        valorLitro,
        ...(consumoKmL !== undefined ? { consumoKmL } : {}),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    batch.update(doc(db, 'buses', bus.id), {
      kmAtual: input.kmAtual,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      showToast('Abastecimento registrado e KM atualizado.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `fuel_logs/${id}`);
    }
  };

  const addMileageLog = async (
    input: Omit<MileageLog, 'id' | 'kmAnterior' | 'kmPercorrido' | 'createdBy' | 'createdAt' | 'updatedAt'>
  ) => {
    const uid = requireVerified();
    const bus = buses.find((b) => b.id === input.busId);
    if (!bus) throw new Error('Selecione um ônibus válido.');
    if (input.kmAtual < bus.kmAtual) {
      throw new Error(`KM informado (${input.kmAtual}) menor que o odômetro atual (${bus.kmAtual}).`);
    }
    const kmAnterior = bus.kmAtual;
    const kmPercorrido = input.kmAtual - kmAnterior;
    const id = generateId('km');

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'mileage_logs', id),
      stripUndefined({
        ...input,
        busPrefixo: bus.prefixo,
        kmAnterior,
        kmPercorrido,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    batch.update(doc(db, 'buses', bus.id), {
      kmAtual: input.kmAtual,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      showToast('Quilometragem registrada.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `mileage_logs/${id}`);
    }
  };

  const saveMaintenance = async (
    data: Omit<Maintenance, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    const bus = buses.find((b) => b.id === data.busId);
    const id = existingId || generateId('mnt');
    const clean = stripUndefined({
      ...data,
      busPrefixo: bus?.prefixo || data.busPrefixo,
    });
    try {
      if (existingId) {
        await updateDoc(doc(db, 'maintenances', id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'maintenances', id), {
          ...clean,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(existingId ? 'Manutenção atualizada.' : 'Manutenção registrada.', 'success');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `maintenances/${id}`);
    }
  };

  const deleteMaintenance = async (id: string) => {
    requireVerified();
    try {
      await deleteDoc(doc(db, 'maintenances', id));
      showToast('Manutenção removida.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `maintenances/${id}`);
    }
  };

  const saveFinancialEntry = async (
    data: Omit<FinancialEntry, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    const id = existingId || generateId('fin');
    const clean = stripUndefined({ ...data });
    try {
      if (existingId) {
        await updateDoc(doc(db, 'financial_entries', id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'financial_entries', id), {
          ...clean,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(existingId ? 'Lançamento atualizado.' : 'Lançamento financeiro salvo.', 'success');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `financial_entries/${id}`);
    }
  };

  const deleteFinancialEntry = async (id: string) => {
    requireVerified();
    try {
      await deleteDoc(doc(db, 'financial_entries', id));
      showToast('Lançamento removido.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `financial_entries/${id}`);
    }
  };

  const updateUserProfile = async (
    uid: string,
    patch: { nome?: string; role?: UserRole; ativo?: boolean }
  ) => {
    requireVerified();
    try {
      await updateDoc(doc(db, 'users', uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      showToast('Perfil de usuário atualizado.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const bulkImport = async (
    target: 'buses' | 'lines' | 'fuel_logs' | 'mileage_logs' | 'maintenances' | 'financial_entries',
    rows: Record<string, unknown>[]
  ): Promise<number> => {
    const uid = requireVerified();
    const prefixMap = {
      buses: 'bus',
      lines: 'lin',
      fuel_logs: 'fuel',
      mileage_logs: 'km',
      maintenances: 'mnt',
      financial_entries: 'fin',
    };
    const CHUNK = 200;
    let committed = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const slice = rows.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const row of slice) {
        const id = generateId(prefixMap[target]);
        batch.set(doc(db, target, id), {
          ...stripUndefined(row),
          ...(target !== 'buses' && target !== 'lines' ? { origem: 'planilha' } : {}),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      committed += slice.length;
    }
    return committed;
  };

  return (
    <DataContext.Provider
      value={{
        buses,
        lines,
        fuelLogs,
        mileageLogs,
        maintenances,
        financialEntries,
        users,
        messages,
        chatDirectory,
        unreadMessagesCount,
        loading,
        lastApiSyncAt,
        syncingApi,
        saveBus,
        deleteBus,
        saveLine,
        deleteLine,
        allocateBusToLine,
        addFuelLog,
        addMileageLog,
        saveMaintenance,
        deleteMaintenance,
        saveFinancialEntry,
        deleteFinancialEntry,
        updateUserProfile,
        sendMessage,
        markMessagesRead,
        refreshChatDirectory,
        syncWithRestApi,
        bulkImport,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData deve ser usado dentro de DataProvider.');
  return ctx;
}
