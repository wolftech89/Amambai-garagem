-- Schema definitivo V1/V2 — Sistema para UM cliente só (sem tenant_id).
-- PostgreSQL 16 + pgvector

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ---------------------------------------------------------------------------
-- 1. Contatos (Ficha base + LGPD + Score + Opt-out)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS contatos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  telefone TEXT UNIQUE NOT NULL,
  documento_final4 TEXT CHECK (documento_final4 IS NULL OR char_length(documento_final4) = 4),
  email TEXT,
  telegram_id TEXT,
  origem TEXT NOT NULL DEFAULT 'whatsapp',
  score INT NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND 100),
  temperatura TEXT NOT NULL DEFAULT 'frio' CHECK (temperatura IN ('quente', 'morno', 'frio')),
  sentimento TEXT NOT NULL DEFAULT 'neutro' CHECK (sentimento IN ('positivo', 'neutro', 'atencao', 'irritado')),
  risco_cancelamento INT NOT NULL DEFAULT 0 CHECK (risco_cancelamento BETWEEN 0 AND 100),
  opt_out BOOLEAN NOT NULL DEFAULT FALSE,
  identidade_verificada BOOLEAN NOT NULL DEFAULT FALSE,
  observacoes TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 2. Processos (Funil real, próxima ação obrigatória e rotting)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS processos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contato_id UUID NOT NULL REFERENCES contatos(id) ON DELETE RESTRICT,
  codigo TEXT UNIQUE NOT NULL,
  titulo TEXT NOT NULL,
  etapa TEXT NOT NULL,
  responsavel TEXT NOT NULL,
  valor NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  proxima_acao TEXT NOT NULL,
  proxima_acao_em TIMESTAMPTZ NOT NULL,
  etapa_alterada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ultima_atualizacao_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS atualizacoes_processo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  processo_id UUID NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  autor TEXT NOT NULL,
  mensagem_interna TEXT NOT NULL,
  mensagem_cliente TEXT,
  anexo_url TEXT,
  aprovado_por TEXT,
  enviado_cliente BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. Conversas e Mensagens (Inbox Única + Custo de IA + CSAT)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conversas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contato_id UUID NOT NULL REFERENCES contatos(id) ON DELETE RESTRICT,
  canal TEXT NOT NULL CHECK (canal IN ('whatsapp', 'telegram', 'instagram', 'site')),
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'aguardando_humano', 'aguardando_cliente', 'resolvida')),
  responsavel TEXT,
  resumo TEXT,
  sentimento TEXT NOT NULL DEFAULT 'neutro' CHECK (sentimento IN ('positivo', 'neutro', 'atencao', 'irritado')),
  objecao_detectada TEXT,
  resolvida BOOLEAN NOT NULL DEFAULT FALSE,
  csat INT CHECK (csat IS NULL OR csat BETWEEN 1 AND 5),
  tokens_entrada INT NOT NULL DEFAULT 0,
  tokens_saida INT NOT NULL DEFAULT 0,
  custo_ia_usd NUMERIC(12,6) NOT NULL DEFAULT 0,
  ultima_mensagem_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  primeira_resposta_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mensagens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversa_id UUID NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
  autor TEXT NOT NULL CHECK (autor IN ('cliente', 'ia_atendimento', 'ia_qualificador', 'humano', 'sistema')),
  texto TEXT,
  transcricao TEXT,
  tipo_midia TEXT CHECK (tipo_midia IS NULL OR tipo_midia IN ('texto', 'audio', 'imagem', 'documento')),
  anexo_url TEXT,
  dados_extraidos JSONB,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 4. Tarefas, Agendamentos e Cobranças Asaas (Pix)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tarefas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  processo_id UUID REFERENCES processos(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL,
  dono TEXT NOT NULL,
  vence_em TIMESTAMPTZ NOT NULL,
  feita BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agendamentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contato_id UUID NOT NULL REFERENCES contatos(id) ON DELETE RESTRICT,
  processo_id UUID REFERENCES processos(id) ON DELETE SET NULL,
  titulo TEXT NOT NULL,
  data_hora TIMESTAMPTZ NOT NULL,
  duracao_min INT NOT NULL DEFAULT 30,
  responsavel TEXT,
  status TEXT NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado', 'confirmado', 'remarcado', 'cancelado', 'concluido')),
  lembrete_enviado BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cobrancas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  processo_id UUID REFERENCES processos(id) ON DELETE SET NULL,
  contato_id UUID NOT NULL REFERENCES contatos(id) ON DELETE RESTRICT,
  asaas_id TEXT UNIQUE,
  descricao TEXT NOT NULL,
  valor NUMERIC(14,2) NOT NULL CHECK (valor > 0),
  vencimento DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'vencido', 'cancelado')),
  pix_copia_cola TEXT,
  link_pagamento TEXT,
  comprovante_url TEXT,
  comprovante_analise JSONB,
  lembretes_enviados INT NOT NULL DEFAULT 0,
  pago_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 5. Fila de Aprovação Humana (Telegram Agente 03)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aprovacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  processo_id UUID REFERENCES processos(id) ON DELETE CASCADE,
  contato_id UUID NOT NULL REFERENCES contatos(id) ON DELETE RESTRICT,
  conversa_id UUID REFERENCES conversas(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('atualizacao_processo', 'resposta_escalada', 'cobranca_lembrete')),
  rascunho_mensagem TEXT NOT NULL,
  resumo_contexto TEXT,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovado', 'editado_enviado', 'escalado', 'rejeitado')),
  aprovado_por TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decidido_em TIMESTAMPTZ
);

-- ---------------------------------------------------------------------------
-- 6. Base de Conhecimento (pgvector) & Auditoria Noturna
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS base_conhecimento (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria TEXT NOT NULL,
  pergunta TEXT NOT NULL,
  resposta_aprovada TEXT NOT NULL,
  embedding vector(768),
  aprovado_por TEXT,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auditorias_noturnas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  data_referencia DATE NOT NULL,
  nota_qualidade INT CHECK (nota_qualidade BETWEEN 0 AND 100),
  cinco_prioridades JSONB NOT NULL DEFAULT '[]'::jsonb,
  alertas_risco JSONB NOT NULL DEFAULT '[]'::jsonb,
  sugestoes_faq JSONB NOT NULL DEFAULT '[]'::jsonb,
  exemplos_reais JSONB NOT NULL DEFAULT '[]'::jsonb,
  custo_ia_usd NUMERIC(12,6) NOT NULL DEFAULT 0,
  entregue_telegram BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 7. Auditoria Imutável (Salesforce-style)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auditoria (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ator TEXT NOT NULL,
  acao TEXT NOT NULL,
  entidade TEXT,
  entidade_id TEXT,
  detalhe JSONB NOT NULL DEFAULT '{}'::jsonb,
  custo_ia_usd NUMERIC(12,6) DEFAULT 0,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Índices operacionais e de busca semântica
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_processos_etapa_parado ON processos (etapa, ultima_atualizacao_em);
CREATE INDEX IF NOT EXISTS idx_processos_contato ON processos (contato_id);
CREATE INDEX IF NOT EXISTS idx_conversas_status_ultima ON conversas (status, ultima_mensagem_em DESC);
CREATE INDEX IF NOT EXISTS idx_mensagens_conversa_data ON mensagens (conversa_id, criado_em ASC);
CREATE INDEX IF NOT EXISTS idx_cobrancas_status_venc ON cobrancas (status, vencimento);
CREATE INDEX IF NOT EXISTS idx_aprovacoes_status ON aprovacoes (status, criado_em ASC);
CREATE INDEX IF NOT EXISTS idx_auditoria_data ON auditoria (criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_kb_embedding ON base_conhecimento USING hnsw (embedding vector_cosine_ops);

-- View de cards apodrecendo (rotting > 3 dias sem atualização)
CREATE OR REPLACE VIEW vw_processos_parados AS
SELECT
  p.*,
  c.nome AS contato_nome,
  c.telefone AS contato_telefone,
  EXTRACT(DAY FROM (NOW() - p.ultima_atualizacao_em))::INT AS dias_parado
FROM processos p
JOIN contatos c ON c.id = p.contato_id
WHERE p.etapa NOT IN ('concluido', 'cancelado', 'perdido')
  AND p.ultima_atualizacao_em < NOW() - INTERVAL '3 days';
