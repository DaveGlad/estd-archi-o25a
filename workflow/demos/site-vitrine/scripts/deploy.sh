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

REGISTRY="${REGISTRY:-registry.wk-archi-o25a-15m-g3.fr}"
IMAGE="${REGISTRY}/demo/site-vitrine:${TAG}"
CONTAINER="demo-site-vitrine-${ENVIRONMENT}"

case "$ENVIRONMENT" in
  dev)  PORT=3300 ;;
  prod) PORT=3301 ;;
  *) echo "environnement inconnu : ${ENVIRONMENT}" >&2; exit 2 ;;
esac

log() { printf '  %s\n' "$*"; }

log "deploiement de ${IMAGE} vers ${ENVIRONMENT}, port ${PORT}"

# Pulled, never taken from whatever sits in the local daemon.
#
# It is what makes this script work from a host that did not build the image, and it is
# the only thing that proves the artefact actually reached the registry rather than just
# the build agent. The registry is private, so the credentials have to be present; the
# pipeline supplies them, and a person running this by hand logs in first.
if [[ -n "${REGISTRY_USER:-}" && -n "${REGISTRY_PASSWORD:-}" ]]; then
  echo "$REGISTRY_PASSWORD" | docker login "$REGISTRY" -u "$REGISTRY_USER" --password-stdin >/dev/null
  trap 'docker logout "$REGISTRY" >/dev/null 2>&1 || true' EXIT
fi

docker pull "$IMAGE"

# The new container is started BEFORE the old one is removed, and it has to answer its own
# health check first. Stopping first would mean every deployment, including the ones that
# turn out to be broken, produces a window with nothing serving.
NEW="${CONTAINER}-${TAG}"
docker rm -f "$NEW" 2>/dev/null || true

# `--read-only`, and the image is built so that it costs nothing.
#
# Two writable mounts, both of them caches Nginx manages itself. The configuration is
# rendered at BUILD time, so the container writes no file at start up, which is what
# makes the read-only root a one line flag rather than a list of tmpfs mounts with the
# right ownership on each.
docker run -d --name "$NEW" \
  --restart unless-stopped \
  --read-only --tmpfs /var/cache/nginx --tmpfs /tmp \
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
  --read-only --tmpfs /var/cache/nginx --tmpfs /tmp \
  --security-opt no-new-privileges \
  --label "site=demo-site-vitrine" \
  --label "env=${ENVIRONMENT}" \
  "$IMAGE" >/dev/null

# Checked from INSIDE the container, not from wherever this script happens to run.
#
# The first version fetched `http://127.0.0.1:${PORT}/`, which is correct on the host and
# wrong everywhere else. The pipeline runs this on a build agent that is itself a
# container: it talks to the host's Docker daemon through the mounted socket, so the
# container it just started is published on the HOST's loopback and not on its own. The
# check timed out against a port that was never on its interface, after a deployment that
# had in fact succeeded. The client project's warm-up step had the same defect.
#
# `docker exec` needs no network assumption at all, and it works identically from the
# host, from an agent and from a laptop pointed at a remote daemon.
#
# `|| echo 000` is NOT appended to the command substitution. Written that way, a curl that
# prints nothing and fails produces `000`, and a curl that prints `000` and fails produces
# `000000`, which matches no comparison and reports a status that does not exist. The
# status is captured first, then defaulted.
log "verification de la page servie"
probe() {
  docker exec "$CONTAINER" wget -q -S -O /dev/null http://127.0.0.1:8080/ 2>&1 \
    | tr -d '\r' | sed -n 's/^ *HTTP\/[0-9.]* \([0-9]*\).*/\1/p' | head -1
}

code=''
for attempt in $(seq 1 30); do
  code="$(probe)"
  [[ -z "$code" ]] && code='000'
  [[ "$code" == "200" ]] && break
  sleep 2
done

[[ "$code" == "200" ]] || { log "la page d'accueil repond ${code}"; docker logs --tail 30 "$CONTAINER"; exit 1; }

served="$(docker exec "$CONTAINER" wget -q -S -O /dev/null http://127.0.0.1:8080/ 2>&1 \
  | tr -d '\r' | sed -n 's/^ *X-Build-Commit: //p' | head -1)"
log "en ligne : ${served:-inconnu} sur le port ${PORT}"

# The PUBLISHED port is deliberately not checked here.
#
# It is the one thing `docker exec` cannot prove: a container that serves perfectly and is
# published on the wrong interface looks healthy from inside. But it cannot be checked
# from here either, because "here" is usually a build agent whose loopback is not the
# host's, so the check would fail on every single run and teach the team to ignore it.
#
# A first attempt added it anyway, as a warning. Under `set -Eeuo pipefail` the failing
# curl inside a command substitution carried its status straight out and killed the
# script with exit code 7, after a deployment that had completely succeeded. The same
# shape of mistake as the rclone listing in the backup's restore test.
#
# The published port belongs to the pipeline's smoke test, which runs in a container on
# `--network host` and therefore sees what a visitor sees. One check, in the one place it
# can be true.

# Old images accumulate on the host at one per deployment. Keeping the last five leaves
# room to roll back by hand without the disk filling up quietly.
docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' "${REGISTRY}/demo/site-vitrine" \
  | tail -n +6 | awk '{print $2}' | xargs -r docker rmi -f >/dev/null 2>&1 || true
