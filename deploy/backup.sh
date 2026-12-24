#!/bin/sh
set -eu

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_DIR="/backups"
RAW_FILE="${BACKUP_DIR}/crm_${TIMESTAMP}.dump"
ENC_FILE="${RAW_FILE}.enc"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

mkdir -p "${BACKUP_DIR}"
echo "[$(date -Iseconds)] Iniciando backup lógico do PostgreSQL..."

pg_dump \
  -h "${POSTGRES_HOST:-postgres}" \
  -U "${POSTGRES_USER:-crm_app}" \
  -d "${POSTGRES_DB:-crm_cliente}" \
  -F c \
  -f "${RAW_FILE}"

openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 \
  -in "${RAW_FILE}" \
  -out "${ENC_FILE}" \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE

rm -f "${RAW_FILE}"
sha256sum "${ENC_FILE}" > "${ENC_FILE}.sha256"

# Remove backups antigos acima da janela de retenção
find "${BACKUP_DIR}" -name "crm_*.dump.enc*" -mtime "+${RETENTION_DAYS}" -delete

echo "[$(date -Iseconds)] Backup cifrado salvo em ${ENC_FILE}."
echo "DICA: Sincronize /backups para nuvem externa com rclone (ex.: rclone copy /backups remote:crm-backups)."
