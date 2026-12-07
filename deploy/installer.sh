#!/usr/bin/env bash
# Installation (ou réinstallation) des commandes et minuteurs du serveur. À lancer avec sudo depuis le dossier du dépôt.
# Prérequis : Docker, le dépôt cloné dans /opt/patrimoine, le fichier .env rempli (voir .env.example).
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo"; exit 1; }
DOSSIER="${PATRIMOINE_DOSSIER:-/opt/patrimoine}"
cd "$DOSSIER"
[ -f .env ] || { echo ".env manquant (copier .env.example)"; exit 1; }
chmod 600 .env
chmod +x deploy/*.sh deploy/bin/*
for f in deploy/bin/*; do install -m 755 "$f" "/usr/local/bin/$(basename "$f")"; done
for f in deploy/systemd/*; do install -m 644 "$f" "/etc/systemd/system/$(basename "$f")"; done
systemctl daemon-reload
systemctl enable --now patrimoine-maj.timer patrimoine-sauvegarde.timer
echo "Installé. État : patrimoine-etat"
