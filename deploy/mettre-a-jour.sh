#!/usr/bin/env bash
# Mise à jour nocturne : si la branche main du dépôt a changé, sauvegarde la base, reconstruit l'image,
# redémarre les conteneurs et vérifie que le site répond. En cas d'échec : retour à la version précédente.
#   mettre-a-jour.sh            → seulement s'il y a du nouveau
#   mettre-a-jour.sh --forcer   → reconstruit quand même
set -euo pipefail
DOSSIER="${PATRIMOINE_DOSSIER:-/opt/patrimoine}"
cd "$DOSSIER"
journal() { echo "$(date -u +%FT%TZ) $*"; }

git fetch --quiet --tags origin main
AVANT="$(git rev-parse HEAD)"
APRES="$(git rev-parse origin/main)"
if [ "$AVANT" = "$APRES" ] && [ "${1:-}" != "--forcer" ]; then
  journal "Déjà à jour ($(git describe --tags --always))"
  exit 0
fi

journal "Mise à jour $(git rev-parse --short "$AVANT") → $(git rev-parse --short "$APRES")"
"$DOSSIER/deploy/sauvegarder.sh" avant-maj
docker image inspect patrimoine-site:local >/dev/null 2>&1 && docker tag patrimoine-site:local patrimoine-site:precedente

git reset --quiet --hard "$APRES"
if docker compose build --pull && docker compose up -d --remove-orphans; then
  for _ in $(seq 1 36); do
    etat="$(docker inspect -f '{{.State.Health.Status}}' patrimoine-web 2>/dev/null || true)"
    if [ "$etat" = "healthy" ]; then
      journal "En ligne : $(git describe --tags --always)"
      docker image prune -f >/dev/null
      exit 0
    fi
    sleep 5
  done
fi

journal "ÉCHEC : retour à $(git rev-parse --short "$AVANT")"
git reset --quiet --hard "$AVANT"
if docker image inspect patrimoine-site:precedente >/dev/null 2>&1; then
  docker tag patrimoine-site:precedente patrimoine-site:local
fi
docker compose up -d --no-build --remove-orphans
exit 1
