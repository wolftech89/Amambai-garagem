import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  analyzeMediaAttachment,
  createAsaasPixCharge,
  generateCopilotSummary,
  processInboundMessage,
  runNightlyAudit,
  runTelegramCommand,
  sendTelegramNotification,
} from './crmAgents.ts';
import {
  appendCrmAudit,
  createCrmId,
  getIntegrationStatus,
  loadCrmStore,
  normalizePhone,
  saveCrmStore,
} from './crmStore.ts';
import { DEPLOY_ASSETS, readDeployAsset } from './deployFiles.ts';
import type {
  CrmAppointment,
  CrmCharge,
  CrmContact,
  CrmKnowledgeItem,
  CrmProcess,
  CrmProcessStage,
  CrmTask,
} from '../src/types/crm.ts';

interface AuthReq extends Request {
  adminUser?: { uid: string; email: string };
}

type AuthMiddleware = (req: AuthReq, res: Response, next: NextFunction) => void | Promise<void>;

function safeEqualSecret(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const stageSchema = z.enum([
  'novo',
  'qualificacao',
  'proposta',
  'aguardando_pagamento',
  'em_execucao',
  'concluido',
  'cancelado',
]);

const channelSchema = z.enum(['whatsapp', 'telegram', 'instagram', 'site']);

const createContactSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  telefone: z.string().trim().min(6).max(32),
  documentoFinal4: z.string().regex(/^\d{4}$/).optional().or(z.literal('')),
  email: z.string().email().max(160).optional().or(z.literal('')),
  origem: channelSchema.default('whatsapp'),
  observacoes: z.string().trim().max(500).optional(),
});

const createProcessSchema = z.object({
  contatoId: z.string().trim().min(1).max(128),
  codigo: z.string().trim().min(2).max(40),
  titulo: z.string().trim().min(2).max(160),
  etapa: stageSchema.default('novo'),
  responsavel: z.string().trim().min(1).max(80),
  valor: z.number().min(0).max(100_000_000).default(0),
  proximaAcao: z.string().trim().min(2).max(200),
  proximaAcaoEm: z.string().min(10).max(40),
});

const updateProcessSchema = z.object({
  etapa: stageSchema.optional(),
  responsavel: z.string().trim().min(1).max(80).optional(),
  valor: z.number().min(0).max(100_000_000).optional(),
  proximaAcao: z.string().trim().min(2).max(200).optional(),
  proximaAcaoEm: z.string().min(10).max(40).optional(),
  notaInterna: z.string().trim().max(800).optional(),
  rascunhoCliente: z.string().trim().max(1200).optional(),
});

const createChargeSchema = z.object({
  contatoId: z.string().trim().min(1).max(128),
  processoId: z.string().trim().max(128).optional(),
  descricao: z.string().trim().min(2).max(200),
  valor: z.number().positive().max(10_000_000),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const createAppointmentSchema = z.object({
  contatoId: z.string().trim().min(1).max(128),
  processoId: z.string().trim().max(128).optional(),
  titulo: z.string().trim().min(2).max(160),
  dataHora: z.string().min(10).max(40),
  duracaoMin: z.number().int().min(10).max(480).default(30),
  responsavel: z.string().trim().max(80).optional(),
});

const createKbSchema = z.object({
  categoria: z.string().trim().min(2).max(60),
  pergunta: z.string().trim().min(3).max(300),
  respostaAprovada: z.string().trim().min(3).max(1500),
});

const settingsSchema = z.object({
  empresaNome: z.string().trim().min(2).max(120).optional(),
  horarioInicio: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  horarioFim: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  diasUteis: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  bufferMensagensSegundos: z.number().int().min(0).max(60).optional(),
  diasRotting: z.number().int().min(1).max(90).optional(),
  limiteCustoConversaUsd: z.number().min(0.01).max(50).optional(),
  exigirAprovacaoAtualizacao: z.boolean().optional(),
  mensagemForaHorario: z.string().trim().min(5).max(500).optional(),
});

export function registerCrmRoutes(
  app: Express,
  auth: {
    requireAnyFirebaseUser: AuthMiddleware;
    requireAdminFirebaseToken: AuthMiddleware;
  }
) {
  const { requireAnyFirebaseUser, requireAdminFirebaseToken } = auth;

  // Snapshot completo do CRM
  app.get('/api/crm/snapshot', requireAnyFirebaseUser, (_req, res) => {
    const store = loadCrmStore();
    res.json({
      ...store,
      integrations: getIntegrationStatus(),
    });
  });

  // Contatos
  app.post('/api/crm/contacts', requireAnyFirebaseUser, (req: AuthReq, res) => {
    const parsed = createContactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados do contato inválidos.', details: parsed.error.flatten().fieldErrors });
      return;
    }
    const store = loadCrmStore();
    const normPhone = normalizePhone(parsed.data.telefone);
    if (normPhone && store.contacts.some((c) => normalizePhone(c.telefone) === normPhone)) {
      res.status(409).json({ error: 'Já existe um contato cadastrado com esse telefone.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const contact: CrmContact = {
      id: createCrmId('cnt'),
      nome: parsed.data.nome,
      telefone: parsed.data.telefone,
      ...(parsed.data.documentoFinal4 ? { documentoFinal4: parsed.data.documentoFinal4 } : {}),
      ...(parsed.data.email ? { email: parsed.data.email } : {}),
      origem: parsed.data.origem,
      score: 30,
      temperatura: 'frio',
      sentimento: 'neutro',
      riscoCancelamento: 0,
      optOut: false,
      identidadeVerificada: false,
      ...(parsed.data.observacoes ? { observacoes: parsed.data.observacoes } : {}),
      criadoEm: nowIso,
      atualizadoEm: nowIso,
    };
    store.contacts.unshift(contact);
    saveCrmStore(store);
    appendCrmAudit({
      ator: req.adminUser?.email || 'equipe',
      acao: 'contato_criado',
      entidade: 'contato',
      entidadeId: contact.id,
      detalhe: { nome: contact.nome, origem: contact.origem },
      custoIaUsd: 0,
    });
    res.status(201).json({ data: contact });
  });

  app.post('/api/crm/contacts/:id/verify', requireAnyFirebaseUser, (req: AuthReq, res) => {
    const store = loadCrmStore();
    const contact = store.contacts.find((c) => c.id === req.params.id);
    if (!contact) {
      res.status(404).json({ error: 'Contato não encontrado.' });
      return;
    }
    contact.identidadeVerificada = true;
    contact.atualizadoEm = new Date().toISOString();
    saveCrmStore(store);
    appendCrmAudit({
      ator: req.adminUser?.email || 'equipe',
      acao: 'identidade_confirmada_manualmente',
      entidade: 'contato',
      entidadeId: contact.id,
      detalhe: {},
      custoIaUsd: 0,
    });
    res.json({ data: contact });
  });

  // Processos (Funil com próxima ação obrigatória e aprovação antes de enviar ao cliente)
  app.post('/api/crm/processes', requireAnyFirebaseUser, (req: AuthReq, res) => {
    const parsed = createProcessSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Preencha todos os campos obrigatórios (incluindo próxima ação e prazo).' });
      return;
    }
    const store = loadCrmStore();
    if (!store.contacts.some((c) => c.id === parsed.data.contatoId)) {
      res.status(404).json({ error: 'Contato não encontrado.' });
      return;
    }
    if (store.processes.some((p) => p.codigo.toUpperCase() === parsed.data.codigo.toUpperCase())) {
      res.status(409).json({ error: 'Já existe um processo com esse código.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const proc: CrmProcess = {
      id: createCrmId('prc'),
      contatoId: parsed.data.contatoId,
      codigo: parsed.data.codigo.toUpperCase(),
      titulo: parsed.data.titulo,
      etapa: parsed.data.etapa,
      responsavel: parsed.data.responsavel,
      valor: parsed.data.valor,
      proximaAcao: parsed.data.proximaAcao,
      proximaAcaoEm: parsed.data.proximaAcaoEm,
      etapaAlteradaEm: nowIso,
      ultimaAtualizacaoEm: nowIso,
      atualizacoes: [
        {
          id: createCrmId('upd'),
          autor: req.adminUser?.email || 'equipe',
          mensagemInterna: `Processo aberto na etapa "${parsed.data.etapa}".`,
          enviadoCliente: false,
          criadoEm: nowIso,
        },
      ],
      criadoEm: nowIso,
    };
    store.processes.unshift(proc);
    saveCrmStore(store);
    appendCrmAudit({
      ator: req.adminUser?.email || 'equipe',
      acao: 'processo_criado',
      entidade: 'processo',
      entidadeId: proc.id,
      detalhe: { codigo: proc.codigo, etapa: proc.etapa, valor: proc.valor },
      custoIaUsd: 0,
    });
    res.status(201).json({ data: proc });
  });

  app.patch('/api/crm/processes/:id', requireAnyFirebaseUser, async (req: AuthReq, res) => {
    const parsed = updateProcessSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados de atualização inválidos.' });
      return;
    }
    const store = loadCrmStore();
    const proc = store.processes.find((p) => p.id === req.params.id);
    if (!proc) {
      res.status(404).json({ error: 'Processo não encontrado.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const prevStage: CrmProcessStage = proc.etapa;
    if (parsed.data.etapa && parsed.data.etapa !== prevStage) {
      proc.etapa = parsed.data.etapa;
      proc.etapaAlteradaEm = nowIso;
    }
    if (parsed.data.responsavel) proc.responsavel = parsed.data.responsavel;
    if (typeof parsed.data.valor === 'number') proc.valor = parsed.data.valor;
    if (parsed.data.proximaAcao) proc.proximaAcao = parsed.data.proximaAcao;
    if (parsed.data.proximaAcaoEm) proc.proximaAcaoEm = parsed.data.proximaAcaoEm;
    proc.ultimaAtualizacaoEm = nowIso;

    let approvalCreated = null;
    if (parsed.data.notaInterna || parsed.data.rascunhoCliente) {
      proc.atualizacoes.push({
        id: createCrmId('upd'),
        autor: req.adminUser?.email || 'equipe',
        mensagemInterna: parsed.data.notaInterna || `Atualização de etapa: ${proc.etapa}`,
        ...(parsed.data.rascunhoCliente ? { mensagemCliente: parsed.data.rascunhoCliente } : {}),
        enviadoCliente: false,
        criadoEm: nowIso,
      });
    }

    if (parsed.data.rascunhoCliente && parsed.data.rascunhoCliente.trim()) {
      approvalCreated = {
        id: createCrmId('apr'),
        processoId: proc.id,
        contatoId: proc.contatoId,
        tipo: 'atualizacao_processo' as const,
        rascunhoMensagem: parsed.data.rascunhoCliente.trim(),
        resumoContexto: `Processo ${proc.codigo} (${proc.titulo}) · Etapa: ${proc.etapa}`,
        status: 'pendente' as const,
        criadoEm: nowIso,
      };
      store.approvals.unshift(approvalCreated);
      void sendTelegramNotification(
        `📝 Nova aprovação pendente\nProcesso: ${proc.codigo}\nRascunho: ${approvalCreated.rascunhoMensagem.slice(0, 200)}`
      );
    }

    saveCrmStore(store);
    appendCrmAudit({
      ator: req.adminUser?.email || 'equipe',
      acao: 'processo_atualizado',
      entidade: 'processo',
      entidadeId: proc.id,
      detalhe: { prevStage, novaEtapa: proc.etapa, gerouAprovacao: Boolean(approvalCreated) },
      custoIaUsd: 0,
    });
    res.json({ data: proc, approval: approvalCreated });
  });

  // Inbox Única — receber mensagem do cliente (ou testar Gerenciador + Gemini ao vivo)
  app.post('/api/crm/inbox/inbound', requireAnyFirebaseUser, async (req, res) => {
    const parsed = z
      .object({
        contatoId: z.string().trim().max(128).optional(),
        telefone: z.string().trim().max(32).optional(),
        nome: z.string().trim().max(120).optional(),
        canal: channelSchema.default('whatsapp'),
        texto: z.string().trim().min(1).max(2000),
        runAi: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Informe uma mensagem válida.' });
      return;
    }
    try {
      const result = await processInboundMessage(parsed.data);
      res.status(201).json({ data: result });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao processar mensagem pelo agente.',
      });
    }
  });

  // Resposta manual humana + CSAT + resolver
  app.post('/api/crm/conversations/:id/reply', requireAnyFirebaseUser, (req: AuthReq, res) => {
    const parsed = z
      .object({
        texto: z.string().trim().min(1).max(2000),
        resolver: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Mensagem vazia ou inválida.' });
      return;
    }
    const store = loadCrmStore();
    const conv = store.conversations.find((c) => c.id === req.params.id);
    if (!conv) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const msg = {
      id: createCrmId('msg'),
      conversaId: conv.id,
      autor: 'humano' as const,
      texto: parsed.data.texto,
      tipoMidia: 'texto' as const,
      criadoEm: nowIso,
    };
    store.messages.push(msg);
    conv.ultimaMensagemEm = nowIso;
    if (!conv.primeiraRespostaEm) conv.primeiraRespostaEm = nowIso;
    if (parsed.data.resolver) {
      conv.status = 'resolvida';
      conv.resolvida = true;
    } else {
      conv.status = 'aguardando_cliente';
    }
    saveCrmStore(store);
    appendCrmAudit({
      ator: req.adminUser?.email || 'equipe',
      acao: parsed.data.resolver ? 'conversa_resolvida_humano' : 'resposta_humana',
      entidade: 'conversa',
      entidadeId: conv.id,
      detalhe: {},
      custoIaUsd: 0,
    });
    res.status(201).json({ data: msg, conversation: conv });
  });

  app.post('/api/crm/conversations/:id/csat', requireAnyFirebaseUser, (req, res) => {
    const parsed = z.object({ csat: z.number().int().min(1).max(5) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Nota CSAT deve ser de 1 a 5.' });
      return;
    }
    const store = loadCrmStore();
    const conv = store.conversations.find((c) => c.id === req.params.id);
    if (!conv) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    conv.csat = parsed.data.csat;
    saveCrmStore(store);
    if (parsed.data.csat <= 2) {
      void sendTelegramNotification(
        `⚠️ Alerta CSAT baixo (${parsed.data.csat}/5) na conversa ${conv.id}. Verifique no CRM.`
      );
    }
    res.json({ data: conv });
  });

  // Copilot (Resumo 3 linhas + sentimento + resposta pronta)
  app.post('/api/crm/conversations/:id/copilot', requireAnyFirebaseUser, async (req, res) => {
    try {
      const result = await generateCopilotSummary(req.params.id);
      res.json({ data: result });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao gerar resumo Copilot.',
      });
    }
  });

  // Análise Multimodal (áudio, documento, comprovante Pix via Gemini)
  app.post('/api/crm/media/analyze', requireAnyFirebaseUser, async (req, res) => {
    const parsed = z
      .object({
        mimeType: z.string().trim().min(3).max(80),
        base64Data: z.string().min(20).max(3_200_000),
        contexto: z.enum(['comprovante_pix', 'documento', 'audio']),
        chargeId: z.string().trim().max(128).optional(),
        conversaId: z.string().trim().max(128).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Arquivo inválido ou muito grande (máx. ~2 MB).' });
      return;
    }
    try {
      const result = await analyzeMediaAttachment({
        mimeType: parsed.data.mimeType,
        base64Data: parsed.data.base64Data,
        contexto: parsed.data.contexto,
      });
      const store = loadCrmStore();
      if (parsed.data.chargeId) {
        const ch = store.charges.find((c) => c.id === parsed.data.chargeId);
        if (ch) {
          ch.comprovanteAnalise = result.dadosExtraidos;
          saveCrmStore(store);
        }
      }
      if (parsed.data.conversaId) {
        const conv = store.conversations.find((c) => c.id === parsed.data.conversaId);
        if (conv) {
          store.messages.push({
            id: createCrmId('msg'),
            conversaId: conv.id,
            autor: 'cliente',
            texto: `[Anexo: ${parsed.data.contexto}] ${result.texto}`,
            transcricao: parsed.data.contexto === 'audio' ? result.texto : undefined,
            tipoMidia:
              parsed.data.contexto === 'audio'
                ? 'audio'
                : parsed.data.contexto === 'comprovante_pix'
                  ? 'imagem'
                  : 'documento',
            dadosExtraidos: result.dadosExtraidos,
            criadoEm: new Date().toISOString(),
          });
          conv.custoIaUsd = Number((conv.custoIaUsd + result.custoIaUsd).toFixed(6));
          saveCrmStore(store);
        }
      }
      res.json({ data: result });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao analisar arquivo com Gemini.',
      });
    }
  });

  // Agente 03 — Fila de Aprovações e Comandos Telegram
  app.post('/api/crm/approvals/:id/decide', requireAnyFirebaseUser, (req: AuthReq, res) => {
    const parsed = z
      .object({
        decision: z.enum(['aprovado', 'editado_enviado', 'escalado', 'rejeitado']),
        mensagemFinal: z.string().trim().max(1500).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Decisão inválida.' });
      return;
    }
    const store = loadCrmStore();
    const apr = store.approvals.find((a) => a.id === req.params.id);
    if (!apr) {
      res.status(404).json({ error: 'Aprovação não encontrada.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const textToSend = (parsed.data.mensagemFinal || apr.rascunhoMensagem).trim();
    apr.status = parsed.data.decision;
    apr.rascunhoMensagem = textToSend;
    apr.aprovadoPor = req.adminUser?.email || 'equipe';
    apr.decididoEm = nowIso;

    if (parsed.data.decision === 'aprovado' || parsed.data.decision === 'editado_enviado') {
      if (apr.processoId) {
        const proc = store.processes.find((p) => p.id === apr.processoId);
        if (proc) {
          proc.atualizacoes.push({
            id: createCrmId('upd'),
            autor: apr.aprovadoPor,
            mensagemInterna: 'Atualização aprovada e liberada para o cliente.',
            mensagemCliente: textToSend,
            aprovadoPor: apr.aprovadoPor,
            enviadoCliente: true,
            criadoEm: nowIso,
          });
          proc.ultimaAtualizacaoEm = nowIso;
        }
      }
      if (apr.conversaId) {
        const conv = store.conversations.find((c) => c.id === apr.conversaId);
        if (conv) {
          store.messages.push({
            id: createCrmId('msg'),
            conversaId: conv.id,
            autor: 'humano',
            texto: textToSend,
            tipoMidia: 'texto',
            criadoEm: nowIso,
          });
          conv.status = 'aguardando_cliente';
          conv.ultimaMensagemEm = nowIso;
        }
      }
    }

    saveCrmStore(store);
    appendCrmAudit({
      ator: apr.aprovadoPor,
      acao: `aprovacao_${parsed.data.decision}`,
      entidade: 'aprovacao',
      entidadeId: apr.id,
      detalhe: { tipo: apr.tipo },
      custoIaUsd: 0,
    });
    res.json({ data: apr });
  });

  app.post('/api/crm/telegram/command', requireAnyFirebaseUser, (req, res) => {
    const parsed = z.object({ command: z.string().trim().min(1).max(60) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Comando inválido.' });
      return;
    }
    const output = runTelegramCommand(parsed.data.command);
    res.json({ output });
  });

  // Tarefas e Agendamentos
  app.post('/api/crm/tasks', requireAnyFirebaseUser, (req, res) => {
    const parsed = z
      .object({
        titulo: z.string().trim().min(2).max(180),
        dono: z.string().trim().min(1).max(80),
        venceEm: z.string().min(10).max(40),
        processoId: z.string().trim().max(128).optional(),
        contatoId: z.string().trim().max(128).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados da tarefa inválidos.' });
      return;
    }
    const store = loadCrmStore();
    const task: CrmTask = {
      id: createCrmId('tsk'),
      ...parsed.data,
      feita: false,
      criadoEm: new Date().toISOString(),
    };
    store.tasks.unshift(task);
    saveCrmStore(store);
    res.status(201).json({ data: task });
  });

  app.patch('/api/crm/tasks/:id', requireAnyFirebaseUser, (req, res) => {
    const store = loadCrmStore();
    const task = store.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Tarefa não encontrada.' });
      return;
    }
    task.feita = !task.feita;
    saveCrmStore(store);
    res.json({ data: task });
  });

  app.post('/api/crm/appointments', requireAnyFirebaseUser, (req, res) => {
    const parsed = createAppointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados de agendamento inválidos.' });
      return;
    }
    const store = loadCrmStore();
    const appt: CrmAppointment = {
      id: createCrmId('apt'),
      ...parsed.data,
      status: 'agendado',
      lembreteEnviado: false,
      criadoEm: new Date().toISOString(),
    };
    store.appointments.unshift(appt);
    saveCrmStore(store);
    res.status(201).json({ data: appt });
  });

  app.patch('/api/crm/appointments/:id', requireAnyFirebaseUser, (req, res) => {
    const parsed = z
      .object({ status: z.enum(['agendado', 'confirmado', 'remarcado', 'cancelado', 'concluido']) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status inválido.' });
      return;
    }
    const store = loadCrmStore();
    const appt = store.appointments.find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Agendamento não encontrado.' });
      return;
    }
    appt.status = parsed.data.status;
    saveCrmStore(store);
    res.json({ data: appt });
  });

  // Cobranças Pix (Asaas opcional via ASAAS_API_KEY)
  app.post('/api/crm/charges', requireAnyFirebaseUser, async (req: AuthReq, res) => {
    const parsed = createChargeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dados da cobrança inválidos.' });
      return;
    }
    const store = loadCrmStore();
    const contact = store.contacts.find((c) => c.id === parsed.data.contatoId);
    if (!contact) {
      res.status(404).json({ error: 'Contato não encontrado.' });
      return;
    }
    const charge: CrmCharge = {
      id: createCrmId('chg'),
      contatoId: parsed.data.contatoId,
      ...(parsed.data.processoId ? { processoId: parsed.data.processoId } : {}),
      descricao: parsed.data.descricao,
      valor: parsed.data.valor,
      vencimento: parsed.data.vencimento,
      status: 'pendente',
      lembretesEnviados: 0,
      criadoEm: new Date().toISOString(),
    };
    let mode: 'asaas_live' | 'local' = 'local';
    try {
      const asaas = await createAsaasPixCharge(contact, charge);
      mode = asaas.mode;
      if (asaas.asaasId) charge.asaasId = asaas.asaasId;
      if (asaas.pixCopiaCola) charge.pixCopiaCola = asaas.pixCopiaCola;
      if (asaas.linkPagamento) charge.linkPagamento = asaas.linkPagamento;
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Erro ao conectar no Asaas.',
      });
      return;
    }
    store.charges.unshift(charge);
    saveCrmStore(store);
    appendCrmAudit({
      ator: req.adminUser?.email || 'equipe',
      acao: 'cobranca_pix_criada',
      entidade: 'cobranca',
      entidadeId: charge.id,
      detalhe: { valor: charge.valor, vencimento: charge.vencimento, mode },
      custoIaUsd: 0,
    });
    res.status(201).json({ data: charge, mode });
  });

  app.patch('/api/crm/charges/:id', requireAnyFirebaseUser, (req, res) => {
    const parsed = z
      .object({ status: z.enum(['pendente', 'pago', 'vencido', 'cancelado']) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status inválido.' });
      return;
    }
    const store = loadCrmStore();
    const ch = store.charges.find((c) => c.id === req.params.id);
    if (!ch) {
      res.status(404).json({ error: 'Cobrança não encontrada.' });
      return;
    }
    ch.status = parsed.data.status;
    if (parsed.data.status === 'pago') ch.pagoEm = new Date().toISOString();
    saveCrmStore(store);
    res.json({ data: ch });
  });

  // Base de Conhecimento aprovada
  app.post('/api/crm/knowledge', requireAnyFirebaseUser, (req: AuthReq, res) => {
    const parsed = createKbSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Preencha categoria, pergunta e resposta aprovada.' });
      return;
    }
    const store = loadCrmStore();
    const item: CrmKnowledgeItem = {
      id: createCrmId('kb'),
      categoria: parsed.data.categoria,
      pergunta: parsed.data.pergunta,
      respostaAprovada: parsed.data.respostaAprovada,
      aprovadoPor: req.adminUser?.email || 'equipe',
      ativo: true,
      criadoEm: new Date().toISOString(),
    };
    store.knowledgeBase.unshift(item);
    saveCrmStore(store);
    res.status(201).json({ data: item });
  });

  app.delete('/api/crm/knowledge/:id', requireAdminFirebaseToken, (req, res) => {
    const store = loadCrmStore();
    store.knowledgeBase = store.knowledgeBase.filter((k) => k.id !== req.params.id);
    saveCrmStore(store);
    res.json({ ok: true });
  });

  // Agente 04 — Auditor Noturno (execução sob demanda)
  app.post('/api/crm/audit/run', requireAdminFirebaseToken, async (_req, res) => {
    try {
      const audit = await runNightlyAudit();
      const summary = `🌅 AUDITOR NOTURNO (${audit.dataReferencia})\nNota: ${audit.notaQualidade}/100\n\n5 prioridades:\n${audit.cincoPrioridades
        .map((p, i) => `${i + 1}. ${p}`)
        .join('\n')}`;
      audit.entregueTelegram = await sendTelegramNotification(summary);
      const store = loadCrmStore();
      const target = store.nightlyAudits.find((a) => a.id === audit.id);
      if (target) target.entregueTelegram = audit.entregueTelegram;
      saveCrmStore(store);
      res.status(201).json({ data: audit });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao executar Auditor Noturno.',
      });
    }
  });

  // Configurações do Gerenciador (somente Admin TI)
  app.patch('/api/crm/settings', requireAdminFirebaseToken, (req, res) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Configurações inválidas.' });
      return;
    }
    const store = loadCrmStore();
    store.settings = { ...store.settings, ...parsed.data };
    saveCrmStore(store);
    res.json({ data: store.settings });
  });

  // Exportação total LGPD (JSON, somente Admin TI)
  app.get('/api/crm/export', requireAdminFirebaseToken, (_req, res) => {
    const store = loadCrmStore();
    res.setHeader('Content-Disposition', 'attachment; filename="crm-export-lgpd.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      ...store,
    });
  });

  // Arquivos Docker Compose / SQL / Backup / Prompts para baixar ou copiar
  app.get('/api/crm/deploy', requireAdminFirebaseToken, (_req, res) => {
    res.json({ assets: DEPLOY_ASSETS });
  });

  app.get('/api/crm/deploy/:id', requireAdminFirebaseToken, (req, res) => {
    const asset = readDeployAsset(req.params.id);
    if (!asset) {
      res.status(404).json({ error: 'Arquivo não encontrado.' });
      return;
    }
    res.json(asset);
  });

  // -------------------------------------------------------------------------
  // Webhooks externos protegidos por secret (fail-closed)
  // -------------------------------------------------------------------------
  app.post('/api/webhooks/whatsapp', async (req, res) => {
    const expected = process.env.WHATSAPP_WEBHOOK_SECRET;
    if (!expected) {
      res.status(503).json({ error: 'WHATSAPP_WEBHOOK_SECRET não configurado no servidor.' });
      return;
    }
    const provided = req.header('x-webhook-secret') || req.header('x-api-key');
    if (!safeEqualSecret(provided, expected)) {
      res.status(401).json({ error: 'Assinatura de webhook inválida.' });
      return;
    }
    const parsed = z
      .object({
        telefone: z.string().trim().min(6).max(32),
        nome: z.string().trim().max(120).optional(),
        texto: z.string().trim().min(1).max(2000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Payload inválido.' });
      return;
    }
    try {
      const result = await processInboundMessage({ ...parsed.data, canal: 'whatsapp', runAi: true });
      res.json({ ok: true, conversaId: result.conversation.id, reply: result.replyMessage?.texto || null });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erro interno.' });
    }
  });

  app.post('/api/webhooks/telegram', (req, res) => {
    const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expected) {
      res.status(503).json({ error: 'TELEGRAM_WEBHOOK_SECRET não configurado no servidor.' });
      return;
    }
    const provided = req.header('x-telegram-bot-api-secret-token');
    if (!safeEqualSecret(provided, expected)) {
      res.status(401).json({ error: 'Token secreto do Telegram inválido.' });
      return;
    }
    const text = (req.body as { message?: { text?: string } })?.message?.text || '';
    if (text.startsWith('/')) {
      const output = runTelegramCommand(text);
      void sendTelegramNotification(output);
      res.json({ ok: true, output });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/webhooks/asaas', (req, res) => {
    const expected = process.env.ASAAS_WEBHOOK_TOKEN;
    if (!expected) {
      res.status(503).json({ error: 'ASAAS_WEBHOOK_TOKEN não configurado no servidor.' });
      return;
    }
    const provided = req.header('asaas-access-token');
    if (!safeEqualSecret(provided, expected)) {
      res.status(401).json({ error: 'Token Asaas inválido.' });
      return;
    }
    const payload = req.body as { event?: string; payment?: { id?: string; externalReference?: string } };
    const store = loadCrmStore();
    const ch = store.charges.find(
      (c) =>
        (payload.payment?.id && c.asaasId === payload.payment.id) ||
        (payload.payment?.externalReference && c.id === payload.payment.externalReference)
    );
    if (ch && (payload.event === 'PAYMENT_RECEIVED' || payload.event === 'PAYMENT_CONFIRMED')) {
      ch.status = 'pago';
      ch.pagoEm = new Date().toISOString();
      saveCrmStore(store);
      appendCrmAudit({
        ator: 'webhook_asaas',
        acao: 'pagamento_confirmado',
        entidade: 'cobranca',
        entidadeId: ch.id,
        detalhe: { event: payload.event, valor: ch.valor },
        custoIaUsd: 0,
      });
      void sendTelegramNotification(`💰 Pix confirmado!\n${ch.descricao} — R$ ${ch.valor.toFixed(2)}`);
    }
    res.json({ ok: true });
  });
}
