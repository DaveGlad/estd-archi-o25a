#!/usr/bin/env bash
#
# Deploys one environment of the contest site from images already in the registry.
#
#   ./deploy.sh <dev|preprod|prod> <tag>
#
# Called by the Jenkinsfile. Written as a script rather than inline pipeline steps so that
# an operator can run exactly what the CI runs when the CI is the thing that is broken,
# which is the moment a deployment procedure is actually needed.
#
# It PULLS, it never builds. An image built on the target host is not the artefact the
# pipeline tested: different base layer cache, different clock, possibly different source.
# Requirement 4c exists so that what runs is what was tested.

set -Eeuo pipefail

ENVIRONMENT="${1:-}"
TAG="${2:-}"

readonly COMPOSE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../docker" && pwd)"
readonly COMPOSE_FILE="${COMPOSE_DIR}/compose.prod.yml"

die() { echo "deploy: $*" >&2; exit 1; }

case "$ENVIRONMENT" in
  dev|preprod|prod) ;;
  *) die "usage: deploy.sh <dev|preprod|prod> <tag>" ;;
esac

[[ -n "$TAG" ]] || die "a tag is required, 'latest' is not deployable, see CST D.2"
[[ "$TAG" != "latest" ]] || die "refusing to deploy 'latest': a deployed artefact must be identifiable and reversible"

# Environment files live on the HOST, not in the checkout.
#
# The pipeline runs this script from a build workspace, which is a fresh clone on a
# throw-away agent: an env file there would either be absent -- the failure this
# replaces -- or, far worse, committed. These files hold the database password, the
# session secret and the till API keys.
#
# /etc/theetiptop/env is root-owned and 0700. The fallback to the compose directory keeps
# a developer's local `docker compose --env-file` habit working unchanged.
readonly HOST_ENV_DIR="${THEETIPTOP_ENV_DIR:-/etc/theetiptop/env}"
if [[ -f "${HOST_ENV_DIR}/.env.${ENVIRONMENT}" ]]; then
  readonly ENV_FILE="${HOST_ENV_DIR}/.env.${ENVIRONMENT}"
else
  readonly ENV_FILE="${COMPOSE_DIR}/.env.${ENVIRONMENT}"
fi
[[ -f "$ENV_FILE" ]] || die "no env file for '${ENVIRONMENT}': looked in ${HOST_ENV_DIR} then ${COMPOSE_DIR}"

readonly PROJECT="theetiptop-${ENVIRONMENT}"

# Only production is published. compose.prod.yml names its Traefik routers literally --
# two environments from the same file would declare the same router twice, and Traefik
# keeps whichever container started last. dev and preprod therefore run unrouted,
# reachable from the host and from nothing else.
#
# HOW PRODUCTION IS ROUTED IS DECIDED BY THE ENV FILE, NOT BY THIS SCRIPT.
#
# compose.prod.yml is the target shape: three subdomains, three certificates, a cookie
# scoped to the parent domain. compose.singlehost.yml is the fallback written for the
# months when only the provider's own hostname resolved, and it serves the three
# applications from one name behind path prefixes.
#
# The signal is SINGLE_HOST. It is the only variable the fallback needs and the target
# shape has no use for, so its presence in the env file *is* the statement "this host has
# no real domain yet". Deciding from it rather than from a flag passed on the command line
# means the switch happens by editing the file that holds the hostnames, in one place,
# instead of by remembering to pass an argument -- and it means an operator who has not
# finished the DNS cannot accidentally deploy routers for names that do not resolve.
#
# Ordering matters on the way in: SITE_HOST, API_HOST, ADMIN_HOST and COOKIE_DOMAIN must
# already be correct in the env file before SINGLE_HOST is removed, or compose.prod.yml
# renders `Host(``)` and Traefik loads a router that matches nothing.
COMPOSE_FILES=(-f "$COMPOSE_FILE")
if [[ "$ENVIRONMENT" == "prod" ]]; then
  # Read from the env file rather than the ambient environment: this script is normally
  # run by Jenkins, whose own environment has nothing to do with the target host's.
  if grep -qE '^[[:space:]]*SINGLE_HOST[[:space:]]*=[[:space:]]*[^[:space:]]' "$ENV_FILE"; then
    echo "    routage : hote unique (SINGLE_HOST), prefixes de chemin"
    COMPOSE_FILES+=(-f "${COMPOSE_DIR}/compose.singlehost.yml")
  else
    echo "    routage : sous-domaines (compose.prod.yml seul)"
    # Fail here rather than let Traefik publish a router matching the empty string.
    for requis in SITE_HOST API_HOST ADMIN_HOST COOKIE_DOMAIN; do
      grep -qE "^[[:space:]]*${requis}[[:space:]]*=[[:space:]]*[^[:space:]]" "$ENV_FILE" \
        || die "${requis} est vide dans ${ENV_FILE}, et SINGLE_HOST n'est pas defini : refus de deployer des routeurs sans nom"
    done
  fi
else
  # Dev and preprod: ALWAYS norouting first, for the five loopback ports the functional
  # fixtures need, then the environment's routers on top if it has a name to answer on.
  #
  # The signal is the same SINGLE_HOST as production, read from the same file, and that
  # symmetry is the point: one variable decides whether an environment is published, and
  # an operator who has not finished the DNS simply has not written it yet. No flag to
  # remember, no second place to look.
  #
  # The two overrides are not interchangeable in order. norouting turns Traefik off with
  # `!override` and publishes the ports; the routers file turns Traefik back on, also with
  # `!override`. Last one wins on the label map, and the ports survive because they are a
  # different key. Swap them and the environment is unreachable from both sides.
  COMPOSE_FILES+=(-f "${COMPOSE_DIR}/compose.norouting.yml")

  ROUTERS="${COMPOSE_DIR}/compose.${ENVIRONMENT}-routers.yml"
  if grep -qE '^[[:space:]]*SINGLE_HOST[[:space:]]*=[[:space:]]*[^[:space:]]' "$ENV_FILE"; then
    # A missing file here is a deployment that would silently go unpublished, which is the
    # failure this whole block exists to prevent. Say so and stop.
    [[ -f "$ROUTERS" ]] || die "SINGLE_HOST est defini dans ${ENV_FILE} mais ${ROUTERS} n'existe pas : refus de deployer un environnement qui se croit publie"
    echo "    routage : hote unique (SINGLE_HOST), prefixes de chemin, acces protege"
    COMPOSE_FILES+=(-f "$ROUTERS")
  else
    echo "    routage : aucun, joignable sur la boucle locale uniquement"
  fi
fi

echo "==> ${ENVIRONMENT}: deploying ${TAG}"

# What is running right now, so a failure has something to roll back to. Read before
# anything is touched: once `up` has started, the previous tag is no longer observable.
PREVIOUS_TAG="$(docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" -p "$PROJECT" \
  ps --format '{{.Image}}' 2>/dev/null | grep -o '/api:[^ ]*' | head -1 | cut -d: -f2 || true)"
echo "    currently running: ${PREVIOUS_TAG:-nothing}"

# IMAGE_TAG is exported, not written into the env file.
#
# Writing it there was the first shape, so an operator could read which tag was deployed.
# It is wrong twice over: the file holds secrets and is mounted READ-ONLY into the build
# agents -- the deployment failed with a bare `exit 4` from sed, three stages after the
# images were pushed -- and a deployment tag is an input, not state that belongs in a
# credentials file.
#
# Compose gives shell variables precedence over --env-file, so this simply wins. Which tag
# is running is answered by `docker compose ps`, which cannot drift from reality.
export IMAGE_TAG="$TAG"

# The front images are built per environment, so their tag carries it. See the comment on
# the `web` service in compose.prod.yml.
export FRONT_IMAGE_TAG="${TAG}-${ENVIRONMENT}"

# The registry requires authentication, and the push stage logs out when it is done --
# deliberately, so a build does not leave a credential lying on a shared agent. The pull
# therefore needs its own login, or compose stops on "no basic auth credentials" with the
# images sitting right there in the registry.
#
# Optional: an operator running this by hand against a local registry needs no login, and
# `docker pull` will say so clearly if one was required.
if [[ -n "${REGISTRY_USER:-}" && -n "${REGISTRY_PASSWORD:-}" && -n "${REGISTRY:-}" ]]; then
  echo "==> authenticating to ${REGISTRY}"
  printf '%s' "$REGISTRY_PASSWORD" | docker login "$REGISTRY" -u "$REGISTRY_USER" --password-stdin
  # Logged out on every exit path, success or failure.
  trap 'docker logout "$REGISTRY" >/dev/null 2>&1 || true' EXIT
fi

echo "==> pulling images"
docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" -p "$PROJECT" pull --quiet

# The migration job runs on its own, before the applications, and the compose file makes
# the three services wait on `service_completed_successfully`. A container that comes up
# against a schema it does not match is a far worse failure than a deployment that stops
# here: it serves wrong answers instead of refusing to start.
echo "==> migrating the database"
docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" -p "$PROJECT" run --rm migrate

echo "==> starting the applications"
# `--wait` blocks on the healthchecks declared in each image, so this script does not
# report success while a container is still crash-looping.
if ! docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" -p "$PROJECT" up -d --wait --remove-orphans; then
  echo "deploy: ${TAG} did not become healthy" >&2

  if [[ -n "$PREVIOUS_TAG" ]]; then
    # Roll the IMAGES back, never the database. The migration that just ran may already
    # have rewritten data, and `migrate deploy` has no down step by design, a reversed
    # migration on live data is how you turn an outage into data loss. Recovering a schema
    # is a restore from backup, a human decision, not something a deploy script takes.
    echo "deploy: rolling images back to ${PREVIOUS_TAG}" >&2
    export IMAGE_TAG="$PREVIOUS_TAG"
    docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" -p "$PROJECT" up -d --wait --remove-orphans
    echo "deploy: rolled back. The schema was NOT reverted, check it against ${PREVIOUS_TAG}." >&2
  fi

  exit 1
fi

echo "==> ${ENVIRONMENT} is running ${TAG}"
docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" -p "$PROJECT" ps

# Images pile up fast at three deployments a day. Pruning only what is dangling leaves the
# previous tags in place, which is what makes the rollback above possible.
#
# NEVER FATAL, and this is not defensive habit. The Docker daemon serializes prunes and
# refuses a second one outright: "a prune operation is already running". Two environments
# deploying at the same minute is the normal case here, not a rare race, because the
# develop branch and a production tag are built by the same controller. Build #45 of
# `develop` proved it: every stage green, the dev containers up and healthy on the new
# tag, and the build reported FAILURE because of this one line of housekeeping.
#
# A deployment that worked must not be reported as a failure, and the operator must not be
# told to roll back something that is serving traffic correctly. The disk cost of a skipped
# prune is bounded, and the next deployment collects what this one left behind.
docker image prune -f --filter 'dangling=true' > /dev/null 2>&1 \
  || echo "    prune ignore (concurrent avec un autre deploiement), reporte au prochain"

# Retention: the five most recent tags of each image, and no more.
#
# Pruning dangling images is not enough here, and the host proved it. Every build tags
# four images with its commit -- api, migrate, web, admin -- and none of them is ever
# dangling, because they all carry a tag. At three builds a day across dev, preprod and
# production that is twelve tagged images a day, roughly two gigabytes, on a 99 Go disk
# shared with Jenkins, Gitea, the registry and three running environments.
#
# The disk reached 99 % twice. The first time it killed a release build mid-export, with a
# log that simply stopped; the second it failed `Build images` on the release branch. A
# build that runs out of disk does not say "out of disk", which is what makes this worth
# fixing at the source rather than by hand.
#
# Five is the same depth the site-vitrine demo keeps, and it is deliberate rather than
# round: `deploy.sh` can roll back to the previous tag, and keeping five leaves room to do
# it several times, or to roll back past a bad release, without keeping a month of them.
#
# `docker images` lists newest first, so `tail -n +6` is everything after the fifth. An
# image a container is running cannot be removed -- the daemon refuses -- so the running
# tags survive this on their own, without the script having to know which they are.
#
# The guard matters more than it looks. `REGISTRY` and `IMAGE_NAMESPACE` come from the
# pipeline's `environment` block, so they are set when Jenkins runs this. An operator
# running the script by hand has neither, and without the test the filter would read
# `/theetiptop/api`, match nothing, and the retention would do nothing at all while
# appearing to work. A housekeeping step that silently stops is how the disk filled in the
# first place.
if [[ -n "${REGISTRY:-}" ]]; then
  for depot in api migrate web admin; do
    docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' \
      "${REGISTRY}/${IMAGE_NAMESPACE:-theetiptop}/${depot}" 2>/dev/null \
      | tail -n +6 | awk '{print $2}' | xargs -r docker rmi >/dev/null 2>&1 || true
  done
else
  echo "    retention des images ignoree : REGISTRY n'est pas defini"
fi

# PLAFOND SUR LE CACHE DE CONSTRUCTION.
#
# C'est la quatrieme fois que le disque sature sur cette machine, et la premiere fois qu'il
# emporte la PRODUCTION. Les trois premieres n'avaient tue que des builds. La quatrieme a
# rempli les 99 Go a 100 %, Redis n'a plus pu ecrire son fichier de persistance :
#
#   # Short write while writing to the AOF file: (nwritten=1522, expected=2054)
#
# A partir de la, l'API repond 503 sur /health, Traefik la retire du routage, et toutes ses
# routes renvoient un 404 qui ne ressemble a rien de connu. Le site est debout, l'API est
# debout, et personne ne peut se connecter. Le chemin entre la cause et le symptome fait
# quatre maillons, et aucun ne dit "plus de place".
#
# La retention ci-dessus borne les IMAGES, pas le cache. Or le cache est le plus gros
# poste : 8,4 Go au moment de l'incident, contre 10 Go d'images reclamables. Il remonte a
# ce niveau en quelques builds, parce que chaque build en ajoute et que rien n'en retire.
#
# `--keep-storage` garde les entrees les plus recemment utilisees jusqu'a la limite et
# supprime le reste. Un build garde donc son cache chaud, et le cache froid ne s'accumule
# plus.
#
# LA LIMITE EST CALEE SUR L'ESPACE LIBRE, PAS SUR LE CONFORT DU BUILD.
#
# Le premier chiffre essaye ici etait 10 Go, parce que le cache se stabilise autour de 8 Go
# pour un cycle complet des quatre images. C'etait faux de raisonnement : apres l'incident
# il restait 5,6 Go libres sur le disque, et autoriser 10 Go de cache aurait rempli le
# disque exactement comme la nuit meme. Un plafond au-dessus de l'espace disponible ne
# plafonne rien.
#
# 4 Go tient dans ce qui reste, avec de la marge pour les couches intermediaires d'un build
# en cours. Le prix est un cache plus souvent froid, donc des builds de douze a dix-huit
# minutes au lieu de huit. C'est le bon echange : un build lent est une gene, un disque
# plein coupe la production.
#
# A reviser le jour ou la machine grossit, ou le jour ou dev et preprod cessent de
# cohabiter avec la production sur 99 Go.
echo "==> plafond du cache de construction"
if docker builder prune -f --keep-storage 4GB > /dev/null 2>&1; then
  echo "    cache borne a 4 Go"
else
  echo "    plafond ignore (concurrent avec un autre build), reporte au prochain"
fi

# Et on dit ou on en est. Le disque est la seule panne recurrente de cette machine, et la
# seule dont le symptome ne nomme jamais la cause : l'ecrire dans le journal du
# deploiement, c'est le seul endroit ou quelqu'un la verra avant qu'elle morde.
LIBRE_PCT="$(df --output=pcent / | tail -1 | tr -d ' %')"
echo "    disque : $(df -h / | awk 'NR==2 {print $4" libres sur "$2", "$5" utilise"}')"
if [[ -n "$LIBRE_PCT" && "$LIBRE_PCT" -ge 90 ]]; then
  echo "    ATTENTION : au-dela de 90 %, Redis cesse d'ecrire et l'API tombe en 503." >&2
fi
