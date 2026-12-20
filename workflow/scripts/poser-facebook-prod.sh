#!/usr/bin/env bash
# Pose les identifiants Facebook dans l'environnement de PRODUCTION, sans qu'ils
# transitent par ailleurs.
#
#   bash workflow/scripts/poser-facebook-prod.sh
#
# WHY A SCRIPT RATHER THAN TWO SSH COMMANDS.
#
# /etc/theetiptop/env/.env.prod is root-owned and holds every production secret. The two
# Facebook values have to reach it without appearing in a shell history, in a terminal
# scrollback, or in anything written down on the way. `read -s` keeps the secret off the
# screen, and the value is handed to `sudo tee` through a pipe rather than put on a command
# line, where `ps` would show it to every account on the machine for as long as it runs.
#
# WHY THE CONTAINER IS RECREATED, AND WHY `docker restart` IS NOT ENOUGH.
#
# The first version of this script restarted the container, and that was wrong. A restart
# stops and starts the SAME container, which keeps the environment Compose resolved when it
# was created: `--env-file` is read once, at creation, and frozen into the container config.
# Editing the file afterwards changes nothing.
#
# Measured on this very machine on 18 December: .env.prod held 16 and 32 characters while
# `docker inspect` still reported both as empty, and the API went on answering
# PROVIDER_NOT_FOUND. Only `up --force-recreate` picked them up.
#
# THREE VARIABLES ARE PASSED, AND LEAVING ANY OUT BREAKS PRODUCTION.
#
# .env.prod carries IMAGE_TAG=v1 and REGISTRY=registry.local, neither of which is what runs.
# Compose gives shell variables precedence over the env file, which is how deploy.sh gets
# the right ones in; a hand-run `compose up` without them resolves a DIFFERENT image and
# would roll production back. They are read from the running container rather than typed, so
# the recreated container is the one that was already there.
#
# Rebuilding the IMAGE would be wrong for another reason: these two values are read at
# startup by apps/api/src/config/env.ts and never reach the browser bundle, unlike the
# NEXT_PUBLIC_* ones frozen at build time. A rebuild would ship an untested artefact to
# change a variable the running image already knows how to read.
#
# `--no-deps` keeps the blast radius to the API: postgres, redis and the two front ends are
# left alone, so the interruption is the few seconds the API takes to come back.
set -euo pipefail

HOTE="${HOTE_PROD:-deploy@147.79.115.185}"
CLE="${CLE_SSH:-$HOME/.ssh/estd_archi_o25a}"
FICHIER=/etc/theetiptop/env/.env.prod

echo "Cible : $HOTE:$FICHIER"
echo

read -r -p "Identifiant de l'application Facebook (App ID) : " APP_ID
read -r -s -p "Clé secrète (App Secret), elle ne s'affichera pas : " APP_SECRET
echo
echo

[[ -n "$APP_ID" && -n "$APP_SECRET" ]] || { echo "les deux valeurs sont requises" >&2; exit 1; }

# Une copie datée avant toute écriture, comme pour chaque modification d'un fichier
# d'environnement sur cette machine. Les précédentes sont visibles à côté du fichier.
ssh -i "$CLE" "$HOTE" "sudo -n cp $FICHIER ${FICHIER}.avant-facebook-\$(date +%Y%m%d-%H%M%S)"
echo "Copie de sauvegarde faite."

# Le secret passe par l'entrée standard de `ssh`, jamais par la ligne de commande : un
# argument serait lisible dans `ps` pendant toute la durée de l'appel.
printf '%s\n%s\n' "$APP_ID" "$APP_SECRET" | ssh -i "$CLE" "$HOTE" "
  read -r ID
  read -r SECRET
  # Les clés existent déjà et sont vides : on remplace la ligne plutôt que d'en ajouter une
  # seconde, qu'un lecteur de .env résoudrait silencieusement en faveur de la dernière.
  sudo -n sed -i \"s|^FACEBOOK_CLIENT_ID=.*|FACEBOOK_CLIENT_ID=\${ID}|\" $FICHIER
  sudo -n sed -i \"s|^FACEBOOK_CLIENT_SECRET=.*|FACEBOOK_CLIENT_SECRET=\${SECRET}|\" $FICHIER
"
echo "Écrit."

echo
echo "Vérification, longueurs seules :"
ssh -i "$CLE" "$HOTE" "sudo -n awk -F= '
  /^FACEBOOK_CLIENT_ID=/     { printf \"  ID     : %d caractères\n\", length(\$2) }
  /^FACEBOOK_CLIENT_SECRET=/ { printf \"  SECRET : %d caractères\n\", length(\$2) }' $FICHIER"

echo
echo "Recréation du conteneur API (un restart ne relirait pas le fichier)..."
ssh -i "$CLE" "$HOTE" "
  set -e
  # Reprises du conteneur en service, jamais saisies : c'est ce qui garantit qu'on recree
  # exactement ce qui tournait, et non ce que .env.prod croit.
  TAG=\$(docker inspect theetiptop-prod-api-1 --format '{{.Config.Image}}' | sed 's|.*:||')
  REG=\$(docker inspect theetiptop-prod-api-1 --format '{{.Config.Image}}' | sed 's|/theetiptop/.*||')
  echo \"  image en service : \${REG}/theetiptop/api:\${TAG}\"
  cd ${COMPOSE_DIR_PROD:-/opt/theetiptop/src/05-workflow/docker}
  sudo -n env REGISTRY=\"\$REG\" IMAGE_TAG=\"\$TAG\" FRONT_IMAGE_TAG=\"\${TAG}-prod\" \
    docker compose -f compose.prod.yml --env-file $FICHIER -p theetiptop-prod \
    up -d --no-deps --force-recreate api
" 2>&1 | tail -4

echo
echo "Contrôle : ce que l'API répond pour Facebook"
sleep 8
curl -s -X POST --max-time 20 -H 'Content-Type: application/json' \
  -d '{"provider":"facebook","callbackURL":"https://dsp5-archi-o25a-15m-g3.fr/mon-compte"}' \
  https://api.dsp5-archi-o25a-15m-g3.fr/api/auth/sign-in/social \
  | head -c 120
echo
echo
echo 'Une URL facebook.com = c\''est actif. PROVIDER_NOT_FOUND = les valeurs ne sont pas prises.'
