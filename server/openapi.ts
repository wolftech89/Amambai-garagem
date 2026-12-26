export function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Amambai Garagem de Ônibus — API REST',
      version: '1.0.0',
      description:
        'API REST segura autenticada por chave de API (X-API-Key ou Authorization: Bearer) para agentes OpenBot e o futuro aplicativo Android.',
    },
    servers: [{ url: baseUrl || 'http://localhost:3000', description: 'Servidor atual' }],
    security: [{ ApiKeyAuth: [] }, { BearerApiKey: [] }],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Chave gerada no painel Admin de T.I (ex: amb_live_...).',
        },
        BearerApiKey: {
          type: 'http',
          scheme: 'bearer',
          description: 'Alternativa usando Authorization: Bearer amb_live_...',
        },
      },
      schemas: {
        Bus: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            prefixo: { type: 'string' },
            placa: { type: 'string' },
            marca: { type: 'string' },
            modelo: { type: 'string' },
            ano: { type: 'integer' },
            capacidade: { type: 'integer' },
            kmAtual: { type: 'number' },
            status: { type: 'string', enum: ['ativo', 'manutencao', 'inativo'] },
            linhaId: { type: 'string' },
          },
        },
        CreateFuelLog: {
          type: 'object',
          required: ['busId', 'data', 'kmAtual', 'litros', 'valorTotal'],
          properties: {
            busId: { type: 'string' },
            data: { type: 'string', example: '2026-12-24' },
            kmAtual: { type: 'number', example: 184520 },
            litros: { type: 'number', example: 180.5 },
            valorTotal: { type: 'number', example: 1115.49 },
            tanqueCheio: { type: 'boolean', default: true },
            posto: { type: 'string' },
            motorista: { type: 'string' },
            observacoes: { type: 'string' },
          },
        },
        CreateMileageLog: {
          type: 'object',
          required: ['busId', 'data', 'kmAtual'],
          properties: {
            busId: { type: 'string' },
            data: { type: 'string', example: '2026-12-24' },
            kmAtual: { type: 'number', example: 184800 },
            linhaId: { type: 'string' },
            motorista: { type: 'string' },
            observacoes: { type: 'string' },
          },
        },
        CreateMaintenance: {
          type: 'object',
          required: ['busId', 'data', 'tipo', 'descricao', 'kmNoServico', 'valor'],
          properties: {
            busId: { type: 'string' },
            data: { type: 'string', example: '2026-12-24' },
            tipo: {
              type: 'string',
              enum: ['preventiva', 'corretiva', 'pneu', 'eletrica', 'revisao', 'funilaria'],
            },
            descricao: { type: 'string' },
            pecas: { type: 'string' },
            fornecedorOficina: { type: 'string' },
            kmNoServico: { type: 'number' },
            valor: { type: 'number' },
            status: {
              type: 'string',
              enum: ['agendada', 'em_andamento', 'concluida'],
              default: 'agendada',
            },
            proximaRevisaoKm: { type: 'number' },
            proximaRevisaoData: { type: 'string' },
          },
        },
      },
    },
    paths: {
      '/api/v1/health': {
        get: {
          summary: 'Status público da API',
          security: [],
          responses: { '200': { description: 'API disponível' } },
        },
      },
      '/api/v1/fleet': {
        get: {
          summary: 'Listar ônibus da frota (escopo: fleet:read)',
          parameters: [
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'linhaId', in: 'query', schema: { type: 'string' } },
            { name: 'search', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Lista de ônibus' } },
        },
        post: {
          summary: 'Cadastrar novo ônibus (escopo: fleet:write)',
          responses: { '201': { description: 'Ônibus cadastrado' } },
        },
      },
      '/api/v1/fleet/{id}': {
        get: {
          summary: 'Consultar detalhes de um ônibus (escopo: fleet:read)',
          responses: { '200': { description: 'Detalhes do ônibus' }, '404': { description: 'Não encontrado' } },
        },
        patch: {
          summary: 'Atualizar KM, status ou linha de um ônibus (escopo: fleet:write)',
          responses: { '200': { description: 'Ônibus atualizado' } },
        },
      },
      '/api/v1/lines': {
        get: {
          summary: 'Listar linhas e ônibus alocados (escopo: lines:read)',
          responses: { '200': { description: 'Lista de linhas' } },
        },
      },
      '/api/v1/fuel': {
        get: {
          summary: 'Consultar abastecimentos (escopo: fuel:read)',
          parameters: [
            { name: 'busId', in: 'query', schema: { type: 'string' } },
            { name: 'from', in: 'query', schema: { type: 'string' } },
            { name: 'to', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Histórico de abastecimentos' } },
        },
        post: {
          summary: 'Registrar abastecimento (escopo: fuel:write)',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateFuelLog' } } },
          },
          responses: { '201': { description: 'Abastecimento registrado' } },
        },
      },
      '/api/v1/mileage': {
        get: {
          summary: 'Consultar registros de KM (escopo: mileage:read)',
          responses: { '200': { description: 'Histórico de KM' } },
        },
        post: {
          summary: 'Registrar nova leitura de odômetro (escopo: mileage:write)',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateMileageLog' } } },
          },
          responses: { '201': { description: 'KM registrado' } },
        },
      },
      '/api/v1/maintenance': {
        get: {
          summary: 'Consultar manutenções (escopo: maintenance:read)',
          parameters: [
            { name: 'busId', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'tipo', in: 'query', schema: { type: 'string' } },
            { name: 'from', in: 'query', schema: { type: 'string' } },
            { name: 'to', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Lista de manutenções' } },
        },
        post: {
          summary: 'Registrar manutenção (escopo: maintenance:write)',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateMaintenance' } } },
          },
          responses: { '201': { description: 'Manutenção registrada' } },
        },
      },
      '/api/v1/maintenance/{id}': {
        patch: {
          summary: 'Atualizar status/valor de manutenção (escopo: maintenance:write)',
          responses: { '200': { description: 'Manutenção atualizada' } },
        },
      },
      '/api/v1/finance/summary': {
        get: {
          summary: 'Resumo financeiro consolidado (escopo: finance:read)',
          parameters: [
            { name: 'from', in: 'query', schema: { type: 'string' } },
            { name: 'to', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Resumo de custos e entradas' } },
        },
      },
      '/api/v1/directory': {
        get: {
          summary: 'Listar usuários cadastrados e agentes de IA disponíveis para mensagens (escopo: messages:read)',
          responses: { '200': { description: 'Diretório de participantes' } },
        },
      },
      '/api/v1/messages': {
        get: {
          summary: 'Ler mensagens enviadas ao agente ou ao canal geral (escopo: messages:read)',
          parameters: [
            { name: 'conversationId', in: 'query', schema: { type: 'string' } },
            { name: 'since', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Lista de mensagens' } },
        },
        post: {
          summary: 'Enviar mensagem para um usuário, outro agente de IA ou canal geral (escopo: messages:write)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['recipientId', 'body'],
                  properties: {
                    recipientId: { type: 'string', example: 'geral' },
                    body: { type: 'string', example: 'Ônibus AMB-01 atingiu 150.000 km. Recomendo agendar revisão.' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Mensagem enviada' } },
        },
      },
      '/api/v1/openbot/manifest': {
        get: {
          summary: 'Manifesto de autoconexão OpenBot (retorna ferramentas permitidas pela chave)',
          responses: { '200': { description: 'Manifesto do agente OpenBot' } },
        },
      },
      '/api/v1/openbot/setup': {
        get: {
          summary: 'Guia de configuração OpenBot (status booleano de variáveis, URLs de webhook e lista /deploy — sem expor segredos)',
          responses: { '200': { description: 'Checklist de setup e URLs de integração' } },
        },
      },
      '/api/v1/openbot/deploy': {
        get: {
          summary: 'Listar arquivos de implantação disponíveis em /deploy (escopo: crm:read)',
          responses: { '200': { description: 'Lista de templates de deploy' } },
        },
      },
      '/api/v1/openbot/deploy/{id}': {
        get: {
          summary: 'Ler conteúdo de template de implantação em /deploy (escopo: crm:read)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Conteúdo do arquivo template' }, '404': { description: 'Não encontrado' } },
        },
      },
      '/api/v1/crm/context': {
        get: {
          summary: 'Contexto consolidado do CRM para agentes OpenBot (escopo: crm:read)',
          responses: { '200': { description: 'Conversas pendentes, processos parados, cobranças e FAQ aprovada' } },
        },
      },
      '/api/v1/crm/contacts': {
        get: {
          summary: 'Listar contatos CRM (escopo: crm:read)',
          responses: { '200': { description: 'Lista de contatos' } },
        },
      },
      '/api/v1/crm/processes': {
        get: {
          summary: 'Listar processos do funil (escopo: crm:read)',
          responses: { '200': { description: 'Lista de processos' } },
        },
      },
      '/api/v1/crm/approvals': {
        get: {
          summary: 'Listar aprovações pendentes (escopo: crm:read)',
          responses: { '200': { description: 'Fila de aprovações' } },
        },
      },
      '/api/v1/crm/conversations/{id}/draft': {
        post: {
          summary: 'Enviar rascunho de resposta ou resposta direta pelo OpenBot (escopo: crm:write)',
          responses: { '201': { description: 'Rascunho ou resposta registrada' } },
        },
      },
      '/api/v1/crm/processes/{id}/draft': {
        post: {
          summary: 'Registrar nota interna ou rascunho de atualização para aprovação (escopo: crm:write)',
          responses: { '201': { description: 'Atualização registrada' } },
        },
      },
      '/api/v1/crm/tasks': {
        post: {
          summary: 'Criar tarefa vinculada a contato/processo (escopo: crm:write)',
          responses: { '201': { description: 'Tarefa criada' } },
        },
      },
      '/api/v1/crm/audit': {
        post: {
          summary: 'Publicar relatório do Auditor Noturno via OpenBot (escopo: crm:write)',
          responses: { '201': { description: 'Auditoria publicada' } },
        },
      },
    },
  };
}

