import fs from 'node:fs';
import path from 'node:path';

export interface DeployAsset {
  id: string;
  filename: string;
  label: string;
  description: string;
}

export const DEPLOY_ASSETS: DeployAsset[] = [
  {
    id: 'docker-compose',
    filename: 'docker-compose.yml',
    label: 'docker-compose.yml',
    description: 'PostgreSQL + pgvector, Redis, App Node.js, Evolution piloto e backup diário cifrado',
  },
  {
    id: 'dockerfile',
    filename: 'Dockerfile',
    label: 'Dockerfile',
    description: 'Build multi-stage leve para notebook (i7 16GB) e migração para VPS',
  },
  {
    id: 'schema',
    filename: 'schema.sql',
    label: 'schema.sql',
    description: 'Schema completo PostgreSQL 16 + pgvector (sem tenant_id) com view de rotting',
  },
  {
    id: 'env',
    filename: '.env.example',
    label: 'deploy/.env.example',
    description: 'Variáveis de ambiente necessárias (sem segredos reais)',
  },
  {
    id: 'backup',
    filename: 'backup.sh',
    label: 'backup.sh',
    description: 'Script de backup diário cifrado AES-256-CBC com SHA-256 e retenção',
  },
  {
    id: 'restore-test',
    filename: 'restore-test.sh',
    label: 'restore-test.sh',
    description: 'Teste automatizado de descriptografia e restauração em banco temporário',
  },
  {
    id: 'prompts',
    filename: 'prompts.md',
    label: 'prompts.md',
    description: 'Prompts de produção dos Agentes 00–04 com proteção contra prompt injection',
  },
];

export function readDeployAsset(id: string): { meta: DeployAsset; content: string } | null {
  const meta = DEPLOY_ASSETS.find((a) => a.id === id);
  if (!meta) return null;
  const baseDir = path.resolve(process.cwd(), 'deploy');
  const target = path.resolve(baseDir, meta.filename);
  if (!target.startsWith(baseDir + path.sep)) return null;
  if (!fs.existsSync(target)) return null;
  return {
    meta,
    content: fs.readFileSync(target, 'utf8'),
  };
}
