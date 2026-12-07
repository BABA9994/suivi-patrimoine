#!/usr/bin/env bash
# Sauvegarde de la base (pg_dump compressé) dans $PATRIMOINE_SAUVEGARDES ; garde les 30 plus récentes.
#   sauvegarder.sh [étiquette]
set -euo pipefail
DOSSIER="${PATRIMOINE_DOSSIER:-/opt/patrimoine}"
CIBLE="${PATRIMOINE_SAUVEGARDES:-/opt/patrimoine-sauvegardes}"
mkdir -p "$CIBLE" && chmod 700 "$CIBLE"
cd "$DOSSIER"
fichier="$CIBLE/$(date -u +%Y-%m-%d_%H%M)_${1:-quotidienne}.sql.gz"
docker compose exec -T base pg_dump -U patrimoine -d patrimoine --clean --if-exists | gzip -9 > "$fichier"
chmod 600 "$fichier"
ls -1t "$CIBLE"/*.sql.gz | tail -n +31 | xargs -r rm -f
echo "Sauvegarde : $fichier ($(du -h "$fichier" | cut -f1))"
