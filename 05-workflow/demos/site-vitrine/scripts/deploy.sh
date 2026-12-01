#!/usr/bin/env bash
#
# Deploys one tag of the brochure site to one environment.
#
#     ./scripts/deploy.sh dev  9f2c1ab4de77
#     ./scripts/deploy.sh prod v1.3.0
#
# Called by the pipeline, and runnable by hand with the same arguments. That symmetry is
# not a convenience: a deployment procedure that only the CI can execute is a procedure
# nobody can verify, and the first time anyone tries is during an incident.

set -Eeuo pipefail

ENVIRONMENT="${1:?usage: deploy.sh <dev|prod> <tag>}"
TAG="${2:?usage: deploy.sh <dev|prod> <tag>}"

REGISTRY="${REGISTRY:-srv1581779.hstgr.cloud}"
IMAGE="${REGISTRY}/demo/site-vitrine:${TAG}"
CONTAINER="demo-site-vitrine-${ENVIRONMENT}"

case "$ENVIRONMENT" in
  dev)  PORT=3300 ;;
  prod) PORT=3301 ;;
  *) echo "environnement inconnu : ${ENVIRONMENT}" >&2; exit 2 ;;
esac

log() { printf '  %s\n' "$*"; }

log "deploiement de ${IMAGE} vers ${ENVIRONMENT}, port ${PORT}"

docker pull "$IMAGE"

# The new container is started BEFORE the old one is removed, and it has to answer its own
# health check first. Stopping first would mean every deployment, including the ones that
# turn out to be broken, produces a window with nothing serving.
NEW="${CONTAINER}-${TAG}"
docker rm -f "$NEW" 2>/dev/null || true

docker run -d --name "$NEW" \
  --restart unless-stopped \
  --read-only --tmpfs /var/cache/nginx --tmpfs /var/run \
  --security-opt no-new-privileges \
  --label "site=demo-site-vitrine" \
  --label "env=${ENVIRONMENT}" \
  "$IMAGE" >/dev/null

log "attente de la sonde de sante"
for attempt in $(seq 1 30); do
  state="$(docker inspect -f '{{.State.Health.Status}}' "$NEW" 2>/dev/null || echo starting)"
  [[ "$state" == "healthy" ]] && break
  if [[ "$state" == "unhealthy" ]]; then
    log "le nouveau conteneur est en echec, l'ancien reste en place"
    docker logs --tail 40 "$NEW" || true
    docker rm -f "$NEW"
    exit 1
  fi
  sleep 2
done

if [[ "$state" != "healthy" ]]; then
  log "sonde toujours ${state} apres 60 s, l'ancien reste en place"
  docker rm -f "$NEW"
  exit 1
fi

# Only now is the port taken over. The swap is the one moment of interruption, and it
# lasts the time of two docker commands rather than the time of a pull and a boot.
OLD="$(docker ps -aq --filter "name=^${CONTAINER}$" || true)"
[[ -n "$OLD" ]] && docker rm -f "$OLD" >/dev/null

docker rm -f "$NEW" >/dev/null
docker run -d --name "$CONTAINER" \
  --restart unless-stopped \
  -p "127.0.0.1:${PORT}:8080" \
  --read-only --tmpfs /var/cache/nginx --tmpfs /var/run \
  --security-opt no-new-privileges \
  --label "site=demo-site-vitrine" \
  --label "env=${ENVIRONMENT}" \
  "$IMAGE" >/dev/null

log "verification de la page servie"
for attempt in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/" || echo 000)"
  [[ "$code" == "200" ]] && break
  sleep 2
done

[[ "$code" == "200" ]] || { log "la page d'accueil repond ${code}"; exit 1; }

served="$(curl -sI "http://127.0.0.1:${PORT}/" | tr -d '\r' | sed -n 's/^X-Build-Commit: //p')"
log "en ligne : ${served:-inconnu} sur le port ${PORT}"

# Old images accumulate on the host at one per deployment. Keeping the last five leaves
# room to roll back by hand without the disk filling up quietly.
docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' "${REGISTRY}/demo/site-vitrine" \
  | tail -n +6 | awk '{print $2}' | xargs -r docker rmi -f >/dev/null 2>&1 || true
