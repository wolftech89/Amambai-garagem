import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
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
import type {
  Bus,
  BusLine,
  ChatMessage,
  ChatParticipant,
  FinancialEntry,
  FuelLog,
  HrEmployee,
  HrExam,
  HrMedicalLeave,
  ImprovementTicket,
  LocalUserPublic,
  Maintenance,
  MileageLog,
  TicketModule,
  TicketPriority,
  TicketStatus,
  TicketType,
  UserProfile,
  UserRole,
} from '../types';
import { ROLE_LABELS } from '../types';
import { generateId } from '../utils/format';
import { useAuth } from './AuthContext';
import { useToast } from '../components/Toast';

interface PendingApiMutation {
  mutationId: string;
  collection:
    | 'buses'
    | 'lines'
    | 'fuel_logs'
    | 'mileage_logs'
    | 'maintenances'
    | 'financial_entries'
    | 'messages'
    | 'improvement_tickets'
    | 'hr_employees'
    | 'hr_exams'
    | 'hr_medical_leaves'
    | 'users';
  action: 'create' | 'update' | 'delete';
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
  hrEmployees: HrEmployee[];
  hrExams: HrExam[];
  hrMedicalLeaves: HrMedicalLeave[];
  users: UserProfile[];
  localUsers: LocalUserPublic[];
  messages: ChatMessage[];
  improvementTickets: ImprovementTicket[];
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
  updateFuelLog: (
    id: string,
    input: {
      busId: string;
      data: string;
      kmAnterior: number;
      kmAtual: number;
      litros: number;
      valorTotal: number;
      tanqueCheio: boolean;
      posto?: string;
      motorista?: string;
      observacoes?: string;
    }
  ) => Promise<void>;
  deleteFuelLog: (id: string) => Promise<void>;
  addMileageLog: (input: Omit<MileageLog, 'id' | 'kmAnterior' | 'kmPercorrido' | 'createdBy' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateMileageLog: (
    id: string,
    input: {
      busId: string;
      data: string;
      kmAnterior: number;
      kmAtual: number;
      linhaId?: string;
      motorista?: string;
      observacoes?: string;
    }
  ) => Promise<void>;
  deleteMileageLog: (id: string) => Promise<void>;
  saveMaintenance: (data: Omit<Maintenance, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteMaintenance: (id: string) => Promise<void>;
  saveFinancialEntry: (data: Omit<FinancialEntry, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteFinancialEntry: (id: string) => Promise<void>;
  saveHrEmployee: (data: Omit<HrEmployee, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteHrEmployee: (id: string) => Promise<void>;
  saveHrExam: (data: Omit<HrExam, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteHrExam: (id: string) => Promise<void>;
  saveHrMedicalLeave: (data: Omit<HrMedicalLeave, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  deleteHrMedicalLeave: (id: string) => Promise<void>;
  updateUserProfile: (uid: string, patch: { nome?: string; role?: UserRole; ativo?: boolean }) => Promise<void>;
  refreshLocalUsers: () => Promise<void>;
  createImprovementTicket: (input: {
    tipo: TicketType;
    titulo: string;
    descricao: string;
    modulo: TicketModule;
    prioridade: TicketPriority;
  }) => Promise<void>;
  updateImprovementTicket: (
    id: string,
    patch: {
      titulo?: string;
      descricao?: string;
      modulo?: TicketModule;
      prioridade?: TicketPriority;
      status?: TicketStatus;
      respostaAdmin?: string;
      respondidoPor?: string;
    }
  ) => Promise<void>;
  deleteImprovementTicket: (id: string) => Promise<void>;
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
  const { user, profile, authMode, authReady, role, getIdToken } = useAuth();
  const { showToast } = useToast();

  const [buses, setBuses] = useState<Bus[]>([]);
  const [lines, setLines] = useState<BusLine[]>([]);
  const [fuelLogs, setFuelLogs] = useState<FuelLog[]>([]);
  const [mileageLogs, setMileageLogs] = useState<MileageLog[]>([]);
  const [maintenances, setMaintenances] = useState<Maintenance[]>([]);
  const [financialEntries, setFinancialEntries] = useState<FinancialEntry[]>([]);
  const [hrEmployees, setHrEmployees] = useState<HrEmployee[]>([]);
  const [hrExams, setHrExams] = useState<HrExam[]>([]);
  const [hrMedicalLeaves, setHrMedicalLeaves] = useState<HrMedicalLeave[]>([]);
  const [firestoreUsers, setFirestoreUsers] = useState<UserProfile[]>([]);
  const [localUsers, setLocalUsers] = useState<LocalUserPublic[]>([]);
  const [improvementTickets, setImprovementTickets] = useState<ImprovementTicket[]>([]);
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
  const isLocalMode = authMode === 'local';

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

  const apiRequest = useCallback(
    async <T,>(url: string, options?: RequestInit): Promise<T> => {
      const token = await getIdToken();
      if (!token) throw new Error('Sessão expirada. Faça login novamente.');
      const res = await fetch(url, {
        ...options,
        headers: {
          ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
          Authorization: `Bearer ${token}`,
          ...(options?.headers || {}),
        },
      });
      const json = (await res.json()) as T & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `Erro HTTP ${res.status}`);
      }
      return json;
    },
    [getIdToken]
  );

  const refreshLocalUsers = useCallback(async () => {
    if (activeRole !== 'admin_ti' || !activeUid) {
      setLocalUsers([]);
      return;
    }
    try {
      const res = await apiRequest<{ data: LocalUserPublic[] }>('/api/admin/local-users');
      if (Array.isArray(res.data)) setLocalUsers(res.data);
    } catch {
      // Transient failure
    }
  }, [activeRole, activeUid, apiRequest]);

  const fetchWorkspaceState = useCallback(
    async (silent = false) => {
      if (!isLocalMode || !activeUid) return;
      if (!silent) setLoading(true);
      try {
        const data = await apiRequest<{
          buses: Bus[];
          lines: BusLine[];
          fuelLogs: FuelLog[];
          mileageLogs: MileageLog[];
          maintenances: Maintenance[];
          financialEntries: FinancialEntry[];
          hrEmployees: HrEmployee[];
          hrExams: HrExam[];
          hrMedicalLeaves: HrMedicalLeave[];
          users: UserProfile[];
          improvementTickets: ImprovementTicket[];
          messages: ChatMessage[];
          directory: ChatParticipant[];
          lastSyncedAt: string | null;
        }>('/api/workspace/state');
        setBuses(data.buses || []);
        setLines(data.lines || []);
        setFuelLogs(data.fuelLogs || []);
        setMileageLogs(data.mileageLogs || []);
        setMaintenances(data.maintenances || []);
        setFinancialEntries(data.financialEntries || []);
        setHrEmployees(data.hrEmployees || []);
        setHrExams(data.hrExams || []);
        setHrMedicalLeaves(data.hrMedicalLeaves || []);
        setFirestoreUsers(data.users || []);
        setImprovementTickets(data.improvementTickets || []);
        setFirestoreMessages([]);
        setServerMessages(data.messages || []);
        setApiDirectory(data.directory || []);
        setLastApiSyncAt(data.lastSyncedAt || null);
      } catch {
        // Offline or transient error
      } finally {
        setLoading(false);
      }
    },
    [isLocalMode, activeUid, apiRequest]
  );

  const refreshChatDirectory = useCallback(async () => {
    if (!activeUid) return;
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
  }, [activeUid, getIdToken]);

  useEffect(() => {
    if (!authReady) return;
    if (!activeUid || !activeRole) {
      setBuses([]);
      setLines([]);
      setFuelLogs([]);
      setMileageLogs([]);
      setMaintenances([]);
      setFinancialEntries([]);
      setHrEmployees([]);
      setHrExams([]);
      setHrMedicalLeaves([]);
      setFirestoreUsers([]);
      setLocalUsers([]);
      setImprovementTickets([]);
      setFirestoreMessages([]);
      setServerMessages([]);
      setApiDirectory([]);
      setLoading(false);
      return;
    }

    if (isLocalMode) {
      void fetchWorkspaceState(false);
      if (activeRole === 'admin_ti') {
        void refreshLocalUsers();
      }
      const interval = setInterval(() => {
        void fetchWorkspaceState(true);
      }, 12_000);
      return () => clearInterval(interval);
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

    if (activeRole === 'admin_ti' || activeRole === 'gestor' || activeRole === 'rh') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'hr_employees'), orderBy('nome'), limit(300)),
          (snap) => {
            setHrEmployees(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HrEmployee, 'id'>) })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'hr_employees')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'hr_exams'), orderBy('dataRealizacao', 'desc'), limit(400)),
          (snap) => {
            setHrExams(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HrExam, 'id'>) })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'hr_exams')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'hr_medical_leaves'), orderBy('dataInicio', 'desc'), limit(300)),
          (snap) => {
            setHrMedicalLeaves(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HrMedicalLeave, 'id'>) }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'hr_medical_leaves')
        )
      );
    } else {
      setHrEmployees([]);
      setHrExams([]);
      setHrMedicalLeaves([]);
    }

    if (activeRole === 'admin_ti') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), orderBy('nome'), limit(100)),
          (snap) => {
            setFirestoreUsers(snap.docs.map((d) => d.data() as UserProfile));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
      void refreshLocalUsers();
    } else {
      setFirestoreUsers([]);
      setLocalUsers([]);
    }

    unsubs.push(
      onSnapshot(
        query(collection(db, 'improvement_tickets'), orderBy('createdAtIso', 'desc'), limit(150)),
        (snap) => {
          setImprovementTickets(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ImprovementTicket, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'improvement_tickets')
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, activeUid, activeRole, isLocalMode, fetchWorkspaceState, refreshLocalUsers]);

  // Initial load of chat directory + agent messages
  useEffect(() => {
    if (!authReady || !activeUid || isLocalMode) return;
    void refreshChatDirectory();
  }, [authReady, activeUid, isLocalMode, refreshChatDirectory]);

  const users = useMemo<UserProfile[]>(() => {
    const map = new Map<string, UserProfile>();
    for (const u of firestoreUsers) {
      map.set(u.uid, u);
    }
    for (const lu of localUsers) {
      map.set(lu.uid, {
        uid: lu.uid,
        nome: lu.nome,
        username: lu.username,
        authType: 'local',
        role: lu.role,
        ativo: lu.ativo,
        createdAt: lu.createdAt,
        updatedAt: lu.updatedAt,
      });
    }
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [firestoreUsers, localUsers]);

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
      if (activeRole !== 'admin_ti' || isLocalMode || !user || syncingRef.current) return;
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
            hrEmployees: stripMeta(hrEmployees as unknown as Record<string, unknown>[]),
            hrExams: stripMeta(hrExams as unknown as Record<string, unknown>[]),
            hrMedicalLeaves: stripMeta(hrMedicalLeaves as unknown as Record<string, unknown>[]),
            improvementTickets: stripMeta(improvementTickets as unknown as Record<string, unknown>[]),
            messages: stripMeta(firestoreMessages as unknown as Record<string, unknown>[]),
            users: stripMeta(firestoreUsers as unknown as Record<string, unknown>[]),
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

        // Commit pending mutations originated from Local Users / OpenBot / Android REST API into Firestore
        if (json.pendingMutations && json.pendingMutations.length > 0 && user.emailVerified) {
          const batch = writeBatch(db);
          const appliedIds: string[] = [];
          for (const mut of json.pendingMutations.slice(0, 50)) {
            const targetRef = doc(db, mut.collection, mut.docId);
            if (mut.action === 'delete') {
              batch.delete(targetRef);
            } else if (mut.collection === 'messages') {
              batch.set(targetRef, {
                ...stripUndefined(mut.payload),
                createdBy: user.uid,
                createdAt: serverTimestamp(),
              });
            } else if (mut.collection === 'users') {
              if (mut.action === 'create') {
                batch.set(targetRef, {
                  ...stripUndefined(mut.payload),
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              } else {
                batch.update(targetRef, {
                  ...stripUndefined(mut.payload),
                  updatedAt: serverTimestamp(),
                });
              }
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
            `${appliedIds.length} atualização(ões) locais/API sincronizadas com a nuvem.`,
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
      isLocalMode,
      user,
      getIdToken,
      users,
      firestoreUsers,
      buses,
      lines,
      fuelLogs,
      mileageLogs,
      maintenances,
      financialEntries,
      hrEmployees,
      hrExams,
      hrMedicalLeaves,
      improvementTickets,
      firestoreMessages,
      refreshChatDirectory,
      showToast,
    ]
  );

  // Debounced auto-sync for Admin TI (Firebase Auth)
  useEffect(() => {
    if (activeRole !== 'admin_ti' || isLocalMode || loading || !user) return;
    const timer = setTimeout(() => {
      void syncWithRestApi(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [
    activeRole,
    isLocalMode,
    loading,
    user,
    buses.length,
    lines.length,
    fuelLogs.length,
    mileageLogs.length,
    maintenances.length,
    financialEntries.length,
    hrEmployees.length,
    hrExams.length,
    hrMedicalLeaves.length,
    improvementTickets.length,
    firestoreMessages.length,
    users.length,
    localUsers.length,
    syncWithRestApi,
  ]);

  const requireVerified = () => {
    if (isLocalMode) {
      if (!profile) throw new Error('Usuário não autenticado.');
      return profile.uid;
    }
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

    if (!isLocalMode) {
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
    }

    // Mirror (or primary send in local mode) to Express server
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
      if (isLocalMode) {
        await fetchWorkspaceState(true);
      }
    } catch {
      if (isLocalMode) throw new Error('Falha ao enviar mensagem.');
    }
    markMessagesRead();
  };

  const saveBus = async (
    data: Omit<Bus, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    if (isLocalMode) {
      const payload = {
        ...data,
        placa: data.placa.toUpperCase().trim(),
        prefixo: data.prefixo.trim(),
        marca: data.marca.trim(),
        modelo: data.modelo.trim(),
        chassi: data.chassi?.trim() || (existingId ? null : undefined),
        linhaId: data.linhaId || (existingId ? null : undefined),
        observacoes: data.observacoes?.trim() || (existingId ? null : undefined),
      };
      if (existingId) {
        await apiRequest(`/api/workspace/buses/${encodeURIComponent(existingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/workspace/buses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      await fetchWorkspaceState(true);
      showToast(existingId ? 'Ônibus atualizado.' : 'Ônibus cadastrado na frota.', 'success');
      return;
    }

    const id = existingId || generateId('bus');
    const clean = stripUndefined({
      ...data,
      placa: data.placa.toUpperCase().trim(),
      prefixo: data.prefixo.trim(),
    });
    try {
      if (existingId) {
        await updateDoc(doc(db, 'buses', id), {
          prefixo: data.prefixo.trim(),
          placa: data.placa.toUpperCase().trim(),
          marca: data.marca.trim(),
          modelo: data.modelo.trim(),
          ano: data.ano,
          capacidade: data.capacidade,
          kmAtual: data.kmAtual,
          status: data.status,
          chassi: data.chassi?.trim() ? data.chassi.trim() : deleteField(),
          linhaId: data.linhaId ? data.linhaId : deleteField(),
          observacoes: data.observacoes?.trim() ? data.observacoes.trim() : deleteField(),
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
    if (isLocalMode) {
      await apiRequest(`/api/workspace/buses/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Ônibus removido.', 'success');
      return;
    }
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
    if (isLocalMode) {
      const clean = stripUndefined({ ...data });
      if (existingId) {
        await apiRequest(`/api/workspace/lines/${encodeURIComponent(existingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(clean),
        });
      } else {
        await apiRequest('/api/workspace/lines', {
          method: 'POST',
          body: JSON.stringify(clean),
        });
      }
      await fetchWorkspaceState(true);
      showToast(existingId ? 'Linha atualizada.' : 'Linha cadastrada.', 'success');
      return;
    }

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
    if (isLocalMode) {
      await apiRequest(`/api/workspace/lines/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Linha removida.', 'success');
      return;
    }
    try {
      await deleteDoc(doc(db, 'lines', id));
      showToast('Linha removida.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `lines/${id}`);
    }
  };

  const allocateBusToLine = async (busId: string, linhaId: string) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/buses/${encodeURIComponent(busId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ linhaId: linhaId || null }),
      });
      await fetchWorkspaceState(true);
      showToast('Alocação de linha atualizada.', 'success');
      return;
    }
    try {
      await updateDoc(doc(db, 'buses', busId), {
        linhaId: linhaId || deleteField(),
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
    if (isLocalMode) {
      await apiRequest('/api/workspace/fuel-logs', {
        method: 'POST',
        body: JSON.stringify(stripUndefined({ ...input })),
      });
      await fetchWorkspaceState(true);
      showToast('Abastecimento registrado e KM atualizado.', 'success');
      return;
    }

    const bus = buses.find((b) => b.id === input.busId);
    if (!bus) throw new Error('Selecione um ônibus válido.');
    if (input.kmAtual < bus.kmAtual) {
      throw new Error(`KM informado (${input.kmAtual}) menor que o odômetro atual (${bus.kmAtual}).`);
    }

    const kmAnterior = bus.kmAtual;
    const kmRodado = input.kmAtual - kmAnterior;
    const valorLitro = Number((input.valorTotal / input.litros).toFixed(3));
    const rawConsumo =
      input.tanqueCheio && kmRodado > 0 ? Number((kmRodado / input.litros).toFixed(2)) : undefined;
    const consumoKmL = rawConsumo !== undefined && rawConsumo <= 50 ? rawConsumo : undefined;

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

  const updateFuelLog = async (
    id: string,
    input: {
      busId: string;
      data: string;
      kmAnterior: number;
      kmAtual: number;
      litros: number;
      valorTotal: number;
      tanqueCheio: boolean;
      posto?: string;
      motorista?: string;
      observacoes?: string;
    }
  ) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/fuel-logs/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(stripUndefined({ ...input })),
      });
      await fetchWorkspaceState(true);
      showToast('Abastecimento atualizado.', 'success');
      return;
    }

    const bus = buses.find((b) => b.id === input.busId);
    if (!bus) throw new Error('Ônibus vinculado não encontrado.');
    if (input.kmAtual < input.kmAnterior) {
      throw new Error(`KM atual (${input.kmAtual}) não pode ser menor que o KM anterior (${input.kmAnterior}).`);
    }

    const kmRodado = input.kmAtual - input.kmAnterior;
    const valorLitro = Number((input.valorTotal / input.litros).toFixed(3));
    const rawConsumo =
      input.tanqueCheio && kmRodado > 0 ? Number((kmRodado / input.litros).toFixed(2)) : undefined;
    const consumoKmL = rawConsumo !== undefined && rawConsumo <= 50 ? rawConsumo : undefined;

    const batch = writeBatch(db);
    batch.update(doc(db, 'fuel_logs', id), {
      busPrefixo: bus.prefixo,
      data: input.data,
      kmAnterior: input.kmAnterior,
      kmAtual: input.kmAtual,
      litros: input.litros,
      valorTotal: input.valorTotal,
      valorLitro,
      tanqueCheio: input.tanqueCheio,
      posto: input.posto?.trim() ? input.posto.trim() : deleteField(),
      motorista: input.motorista?.trim() ? input.motorista.trim() : deleteField(),
      observacoes: input.observacoes?.trim() ? input.observacoes.trim() : deleteField(),
      consumoKmL: consumoKmL !== undefined ? consumoKmL : deleteField(),
      updatedAt: serverTimestamp(),
    });

    if (input.kmAtual > bus.kmAtual) {
      batch.update(doc(db, 'buses', bus.id), {
        kmAtual: input.kmAtual,
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      showToast('Abastecimento atualizado.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `fuel_logs/${id}`);
    }
  };

  const deleteFuelLog = async (id: string) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/fuel-logs/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Abastecimento removido.', 'success');
      return;
    }
    try {
      await deleteDoc(doc(db, 'fuel_logs', id));
      showToast('Abastecimento removido.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `fuel_logs/${id}`);
    }
  };

  const addMileageLog = async (
    input: Omit<MileageLog, 'id' | 'kmAnterior' | 'kmPercorrido' | 'createdBy' | 'createdAt' | 'updatedAt'>
  ) => {
    const uid = requireVerified();
    if (isLocalMode) {
      await apiRequest('/api/workspace/mileage-logs', {
        method: 'POST',
        body: JSON.stringify(stripUndefined({ ...input })),
      });
      await fetchWorkspaceState(true);
      showToast('Quilometragem registrada.', 'success');
      return;
    }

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

  const updateMileageLog = async (
    id: string,
    input: {
      busId: string;
      data: string;
      kmAnterior: number;
      kmAtual: number;
      linhaId?: string;
      motorista?: string;
      observacoes?: string;
    }
  ) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/mileage-logs/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(stripUndefined({ ...input })),
      });
      await fetchWorkspaceState(true);
      showToast('Leitura de KM atualizada.', 'success');
      return;
    }

    const bus = buses.find((b) => b.id === input.busId);
    if (!bus) throw new Error('Ônibus vinculado não encontrado.');
    if (input.kmAtual < input.kmAnterior) {
      throw new Error(`KM atual (${input.kmAtual}) não pode ser menor que o KM anterior (${input.kmAnterior}).`);
    }
    const kmPercorrido = input.kmAtual - input.kmAnterior;

    const batch = writeBatch(db);
    batch.update(doc(db, 'mileage_logs', id), {
      busPrefixo: bus.prefixo,
      data: input.data,
      kmAnterior: input.kmAnterior,
      kmAtual: input.kmAtual,
      kmPercorrido,
      linhaId: input.linhaId ? input.linhaId : deleteField(),
      motorista: input.motorista?.trim() ? input.motorista.trim() : deleteField(),
      observacoes: input.observacoes?.trim() ? input.observacoes.trim() : deleteField(),
      updatedAt: serverTimestamp(),
    });

    if (input.kmAtual > bus.kmAtual) {
      batch.update(doc(db, 'buses', bus.id), {
        kmAtual: input.kmAtual,
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      showToast('Leitura de KM atualizada.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `mileage_logs/${id}`);
    }
  };

  const deleteMileageLog = async (id: string) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/mileage-logs/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Leitura de KM removida.', 'success');
      return;
    }
    try {
      await deleteDoc(doc(db, 'mileage_logs', id));
      showToast('Leitura de KM removida.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `mileage_logs/${id}`);
    }
  };

  const saveMaintenance = async (
    data: Omit<Maintenance, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    const bus = buses.find((b) => b.id === data.busId);
    if (isLocalMode) {
      const clean = stripUndefined({
        ...data,
        busPrefixo: bus?.prefixo || data.busPrefixo,
      });
      if (existingId) {
        delete clean.origem;
        delete clean.busId;
        await apiRequest(`/api/workspace/maintenances/${encodeURIComponent(existingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(clean),
        });
      } else {
        await apiRequest('/api/workspace/maintenances', {
          method: 'POST',
          body: JSON.stringify(clean),
        });
      }
      await fetchWorkspaceState(true);
      showToast(existingId ? 'Manutenção atualizada.' : 'Manutenção registrada.', 'success');
      return;
    }

    const id = existingId || generateId('mnt');
    const clean = stripUndefined({
      ...data,
      busPrefixo: bus?.prefixo || data.busPrefixo,
    });
    try {
      if (existingId) {
        const updatePayload = { ...clean };
        delete updatePayload.origem;
        delete updatePayload.busId;
        await updateDoc(doc(db, 'maintenances', id), {
          ...updatePayload,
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
    if (isLocalMode) {
      await apiRequest(`/api/workspace/maintenances/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Manutenção removida.', 'success');
      return;
    }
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
    if (isLocalMode) {
      const payload = {
        ...data,
        busId: data.busId || (existingId ? null : undefined),
        linhaId: data.linhaId || (existingId ? null : undefined),
        origemReferencia: data.origemReferencia?.trim() || (existingId ? null : undefined),
      };
      if (existingId) {
        await apiRequest(`/api/workspace/financial-entries/${encodeURIComponent(existingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/workspace/financial-entries', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      await fetchWorkspaceState(true);
      showToast(existingId ? 'Lançamento atualizado.' : 'Lançamento financeiro salvo.', 'success');
      return;
    }

    const id = existingId || generateId('fin');
    const clean = stripUndefined({ ...data });
    try {
      if (existingId) {
        const updatePayload: Record<string, unknown> = {
          tipo: data.tipo,
          categoria: data.categoria,
          descricao: data.descricao,
          data: data.data,
          valor: data.valor,
          status: data.status,
          busId: data.busId ? data.busId : deleteField(),
          linhaId: data.linhaId ? data.linhaId : deleteField(),
          origemReferencia: data.origemReferencia?.trim() ? data.origemReferencia.trim() : deleteField(),
          updatedAt: serverTimestamp(),
        };
        await updateDoc(doc(db, 'financial_entries', id), updatePayload);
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
    if (isLocalMode) {
      await apiRequest(`/api/workspace/financial-entries/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Lançamento removido.', 'success');
      return;
    }
    try {
      await deleteDoc(doc(db, 'financial_entries', id));
      showToast('Lançamento removido.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `financial_entries/${id}`);
    }
  };

  // -------------------------------------------------------------------------
  // RH & Saúde Ocupacional CRUD (hr_employees, hr_exams, hr_medical_leaves)
  // -------------------------------------------------------------------------
  const saveHrEmployee = async (
    data: Omit<HrEmployee, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    if (isLocalMode) {
      const payload = {
        ...data,
        matricula: data.matricula?.trim() || (existingId ? null : undefined),
        cpf: data.cpf?.trim() || (existingId ? null : undefined),
        dataNascimento: data.dataNascimento || (existingId ? null : undefined),
        telefone: data.telefone?.trim() || (existingId ? null : undefined),
        contatoEmergencia: data.contatoEmergencia?.trim() || (existingId ? null : undefined),
        alergiasCondicoes: data.alergiasCondicoes?.trim() || (existingId ? null : undefined),
        cnhNumero: data.cnhNumero?.trim() || (existingId ? null : undefined),
        cnhCategoria: data.cnhCategoria?.trim() || (existingId ? null : undefined),
        cnhValidade: data.cnhValidade || (existingId ? null : undefined),
        toxicologicoValidade: data.toxicologicoValidade || (existingId ? null : undefined),
        usuarioVinculadoUid: data.usuarioVinculadoUid || (existingId ? null : undefined),
        observacoes: data.observacoes?.trim() || (existingId ? null : undefined),
      };
      if (existingId) {
        await apiRequest(`/api/workspace/hr-employees/${encodeURIComponent(existingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/workspace/hr-employees', {
          method: 'POST',
          body: JSON.stringify(stripUndefined(payload)),
        });
      }
      await fetchWorkspaceState(true);
      showToast(existingId ? 'Ficha do colaborador atualizada.' : 'Colaborador cadastrado no RH.', 'success');
      return;
    }

    const id = existingId || generateId('emp');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'hr_employees', id), {
          nome: data.nome.trim(),
          cargo: data.cargo.trim(),
          setor: data.setor,
          dataAdmissao: data.dataAdmissao,
          status: data.status,
          tipoSanguineo: data.tipoSanguineo || 'nao_informado',
          matricula: data.matricula?.trim() ? data.matricula.trim() : deleteField(),
          cpf: data.cpf?.trim() ? data.cpf.trim() : deleteField(),
          dataNascimento: data.dataNascimento ? data.dataNascimento : deleteField(),
          telefone: data.telefone?.trim() ? data.telefone.trim() : deleteField(),
          contatoEmergencia: data.contatoEmergencia?.trim() ? data.contatoEmergencia.trim() : deleteField(),
          alergiasCondicoes: data.alergiasCondicoes?.trim() ? data.alergiasCondicoes.trim() : deleteField(),
          cnhNumero: data.cnhNumero?.trim() ? data.cnhNumero.trim() : deleteField(),
          cnhCategoria: data.cnhCategoria?.trim() ? data.cnhCategoria.trim() : deleteField(),
          cnhValidade: data.cnhValidade ? data.cnhValidade : deleteField(),
          toxicologicoValidade: data.toxicologicoValidade ? data.toxicologicoValidade : deleteField(),
          usuarioVinculadoUid: data.usuarioVinculadoUid ? data.usuarioVinculadoUid : deleteField(),
          observacoes: data.observacoes?.trim() ? data.observacoes.trim() : deleteField(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'hr_employees', id), {
          ...stripUndefined({
            ...data,
            nome: data.nome.trim(),
            cargo: data.cargo.trim(),
          }),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(existingId ? 'Ficha do colaborador atualizada.' : 'Colaborador cadastrado no RH.', 'success');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `hr_employees/${id}`);
    }
  };

  const deleteHrEmployee = async (id: string) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/hr-employees/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Colaborador removido do RH.', 'success');
      return;
    }
    try {
      await deleteDoc(doc(db, 'hr_employees', id));
      showToast('Colaborador removido do RH.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `hr_employees/${id}`);
    }
  };

  const saveHrExam = async (
    data: Omit<HrExam, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    const emp = hrEmployees.find((e) => e.id === data.employeeId);
    const employeeNome = emp?.nome || data.employeeNome || 'Colaborador';

    if (isLocalMode) {
      const payload = {
        ...data,
        employeeNome,
        dataVencimento: data.dataVencimento || (existingId ? null : undefined),
        clinicaMedico: data.clinicaMedico?.trim() || (existingId ? null : undefined),
        crmMedico: data.crmMedico?.trim() || (existingId ? null : undefined),
        restricoesObservacoes: data.restricoesObservacoes?.trim() || (existingId ? null : undefined),
        custo: data.custo !== undefined && Number.isFinite(data.custo) ? data.custo : existingId ? null : undefined,
      };
      if (existingId) {
        delete (payload as Record<string, unknown>).employeeId;
        delete (payload as Record<string, unknown>).origem;
        await apiRequest(`/api/workspace/hr-exams/${encodeURIComponent(existingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/workspace/hr-exams', {
          method: 'POST',
          body: JSON.stringify(stripUndefined(payload)),
        });
      }
      await fetchWorkspaceState(true);
      showToast(existingId ? 'Exame atualizado.' : 'Exame médico registrado.', 'success');
      return;
    }

    const id = existingId || generateId('exm');
    try {
      const batch = writeBatch(db);
      if (existingId) {
        batch.update(doc(db, 'hr_exams', id), {
          employeeNome,
          tipo: data.tipo,
          descricao: data.descricao.trim(),
          dataRealizacao: data.dataRealizacao,
          resultado: data.resultado,
          status: data.status,
          dataVencimento: data.dataVencimento ? data.dataVencimento : deleteField(),
          clinicaMedico: data.clinicaMedico?.trim() ? data.clinicaMedico.trim() : deleteField(),
          crmMedico: data.crmMedico?.trim() ? data.crmMedico.trim() : deleteField(),
          restricoesObservacoes: data.restricoesObservacoes?.trim()
            ? data.restricoesObservacoes.trim()
            : deleteField(),
          custo: data.custo !== undefined && Number.isFinite(data.custo) ? data.custo : deleteField(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'hr_exams', id), {
          ...stripUndefined({
            ...data,
            employeeNome,
            descricao: data.descricao.trim(),
          }),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (
        data.tipo === 'toxicologico' &&
        data.status === 'realizado' &&
        data.dataVencimento &&
        emp &&
        (!emp.toxicologicoValidade || data.dataVencimento > emp.toxicologicoValidade)
      ) {
        batch.update(doc(db, 'hr_employees', emp.id), {
          toxicologicoValidade: data.dataVencimento,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      showToast(existingId ? 'Exame atualizado.' : 'Exame médico registrado.', 'success');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `hr_exams/${id}`);
    }
  };

  const deleteHrExam = async (id: string) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/hr-exams/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Exame removido.', 'success');
      return;
    }
    try {
      await deleteDoc(doc(db, 'hr_exams', id));
      showToast('Exame removido.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `hr_exams/${id}`);
    }
  };

  const saveHrMedicalLeave = async (
    data: Omit<HrMedicalLeave, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const uid = requireVerified();
    const emp = hrEmployees.find((e) => e.id === data.employeeId);
    const employeeNome = emp?.nome || data.employeeNome || 'Colaborador';

    if (isLocalMode) {
      const payload = {
        ...data,
        employeeNome,
        cidGrupo: data.cidGrupo?.trim() || (existingId ? null : undefined),
        medicoClinica: data.medicoClinica?.trim() || (existingId ? null : undefined),
        observacoes: data.observacoes?.trim() || (existingId ? null : undefined),
      };
      if (existingId) {
        delete (payload as Record<string, unknown>).employeeId;
        await apiRequest(`/api/workspace/hr-medical-leaves/${encodeURIComponent(existingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/workspace/hr-medical-leaves', {
          method: 'POST',
          body: JSON.stringify(stripUndefined(payload)),
        });
      }
      await fetchWorkspaceState(true);
      showToast(existingId ? 'Atestado atualizado.' : 'Atestado / acompanhamento registrado.', 'success');
      return;
    }

    const id = existingId || generateId('med');
    try {
      if (existingId) {
        await updateDoc(doc(db, 'hr_medical_leaves', id), {
          employeeNome,
          tipo: data.tipo,
          dataInicio: data.dataInicio,
          dataFim: data.dataFim,
          diasAfastamento: data.diasAfastamento,
          status: data.status,
          cidGrupo: data.cidGrupo?.trim() ? data.cidGrupo.trim() : deleteField(),
          medicoClinica: data.medicoClinica?.trim() ? data.medicoClinica.trim() : deleteField(),
          observacoes: data.observacoes?.trim() ? data.observacoes.trim() : deleteField(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'hr_medical_leaves', id), {
          ...stripUndefined({
            ...data,
            employeeNome,
          }),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(existingId ? 'Atestado atualizado.' : 'Atestado / acompanhamento registrado.', 'success');
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `hr_medical_leaves/${id}`);
    }
  };

  const deleteHrMedicalLeave = async (id: string) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/hr-medical-leaves/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Registro de saúde removido.', 'success');
      return;
    }
    try {
      await deleteDoc(doc(db, 'hr_medical_leaves', id));
      showToast('Registro de saúde removido.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `hr_medical_leaves/${id}`);
    }
  };

  const updateUserProfile = async (
    uid: string,
    patch: { nome?: string; role?: UserRole; ativo?: boolean }
  ) => {
    requireVerified();
    const isLocalUser = localUsers.some((lu) => lu.uid === uid) || uid.startsWith('loc_');

    if (isLocalUser) {
      await apiRequest(`/api/admin/local-users/${encodeURIComponent(uid)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await refreshLocalUsers();
      if (isLocalMode) {
        await fetchWorkspaceState(true);
      }
    }

    if (!isLocalMode) {
      try {
        await updateDoc(doc(db, 'users', uid), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        if (!isLocalUser) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
        }
      }
    }
    showToast('Perfil de usuário atualizado.', 'success');
  };

  const createImprovementTicket = async (input: {
    tipo: TicketType;
    titulo: string;
    descricao: string;
    modulo: TicketModule;
    prioridade: TicketPriority;
  }) => {
    const uid = requireVerified();
    if (isLocalMode) {
      await apiRequest('/api/workspace/tickets', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      await fetchWorkspaceState(true);
      showToast(
        input.tipo === 'bug'
          ? 'Bug registrado para análise.'
          : 'Solicitação de melhoria enviada com sucesso.',
        'success'
      );
      return;
    }

    const id = generateId('tkt');
    const nowIso = new Date().toISOString();
    const autorNome = profile?.nome || 'Colaborador';
    const autorRole = role ? ROLE_LABELS[role] : '';
    const payload = stripUndefined({
      tipo: input.tipo,
      titulo: input.titulo.trim(),
      descricao: input.descricao.trim(),
      modulo: input.modulo,
      prioridade: input.prioridade,
      status: 'aberto',
      autorUid: uid,
      autorNome,
      ...(autorRole ? { autorRole } : {}),
      createdAtIso: nowIso,
      createdBy: uid,
    });
    try {
      await setDoc(doc(db, 'improvement_tickets', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(
        input.tipo === 'bug'
          ? 'Bug registrado para análise.'
          : 'Solicitação de melhoria enviada com sucesso.',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `improvement_tickets/${id}`);
    }
  };

  const updateImprovementTicket = async (
    id: string,
    patch: {
      titulo?: string;
      descricao?: string;
      modulo?: TicketModule;
      prioridade?: TicketPriority;
      status?: TicketStatus;
      respostaAdmin?: string;
      respondidoPor?: string;
    }
  ) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/tickets/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(stripUndefined({ ...patch })),
      });
      await fetchWorkspaceState(true);
      showToast('Chamado atualizado.', 'success');
      return;
    }

    const clean = stripUndefined({ ...patch });
    try {
      await updateDoc(doc(db, 'improvement_tickets', id), {
        ...clean,
        updatedAt: serverTimestamp(),
      });
      showToast('Chamado atualizado.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `improvement_tickets/${id}`);
    }
  };

  const deleteImprovementTicket = async (id: string) => {
    requireVerified();
    if (isLocalMode) {
      await apiRequest(`/api/workspace/tickets/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await fetchWorkspaceState(true);
      showToast('Chamado removido.', 'success');
      return;
    }
    try {
      await deleteDoc(doc(db, 'improvement_tickets', id));
      showToast('Chamado removido.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `improvement_tickets/${id}`);
    }
  };

  const bulkImport = async (
    target: 'buses' | 'lines' | 'fuel_logs' | 'mileage_logs' | 'maintenances' | 'financial_entries',
    rows: Record<string, unknown>[]
  ): Promise<number> => {
    const uid = requireVerified();
    if (isLocalMode) {
      const res = await apiRequest<{ imported: number }>('/api/workspace/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ target, rows }),
      });
      await fetchWorkspaceState(true);
      return res.imported;
    }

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
        hrEmployees,
        hrExams,
        hrMedicalLeaves,
        users,
        localUsers,
        messages,
        improvementTickets,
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
        updateFuelLog,
        deleteFuelLog,
        addMileageLog,
        updateMileageLog,
        deleteMileageLog,
        saveMaintenance,
        deleteMaintenance,
        saveFinancialEntry,
        deleteFinancialEntry,
        saveHrEmployee,
        deleteHrEmployee,
        saveHrExam,
        deleteHrExam,
        saveHrMedicalLeave,
        deleteHrMedicalLeave,
        updateUserProfile,
        refreshLocalUsers,
        createImprovementTicket,
        updateImprovementTicket,
        deleteImprovementTicket,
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
