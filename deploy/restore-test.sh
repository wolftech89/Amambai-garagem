#!/bin/sh
set -eu

ENC_FILE="${1:-}"
if [ -z "${ENC_FILE}" ] || [ ! -f "${ENC_FILE}" ]; then
  echo "Uso: restore-test.sh /backups/crm_YYYYMMDD_HHMMSS.dump.enc"
  exit 1
fi

if [ -f "${ENC_FILE}.sha256" ]; then
  echo "Verificando integridade SHA-256..."
  sha256sum -c "${ENC_FILE}.sha256"
fi

TMP_DUMP="/tmp/restore_test_$$.dump"
TEST_DB="crm_restore_verify_$$"
trap 'rm -f "${TMP_DUMP}"; dropdb --if-exists -h "${POSTGRES_HOST:-postgres}" -U "${POSTGRES_USER:-crm_app}" "${TEST_DB}" || true' EXIT

echo "Descriptografando para arquivo temporário..."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in "${ENC_FILE}" \
  -out "${TMP_DUMP}" \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE

echo "Criando banco temporário ${TEST_DB} e restaurando..."
createdb -h "${POSTGRES_HOST:-postgres}" -U "${POSTGRES_USER:-crm_app}" "${TEST_DB}"
pg_restore -h "${POSTGRES_HOST:-postgres}" -U "${POSTGRES_USER:-crm_app}" -d "${TEST_DB}" --no-owner --exit-on-error "${TMP_DUMP}"

echo "Validando contagem de tabelas críticas..."
psql -h "${POSTGRES_HOST:-postgres}" -U "${POSTGRES_USER:-crm_app}" -d "${TEST_DB}" -c "
  SELECT 'contatos' AS tabela, count(*) FROM contatos
  UNION ALL SELECT 'processos', count(*) FROM processos
  UNION ALL SELECT 'conversas', count(*) FROM conversas
  UNION ALL SELECT 'mensagens', count(*) FROM mensagens
  UNION ALL SELECT 'cobrancas', count(*) FROM cobrancas
  UNION ALL SELECT 'auditoria', count(*) FROM auditoria;
"

echo "TESTE DE RESTAURAÇÃO CONCLUÍDO COM SUCESSO."
