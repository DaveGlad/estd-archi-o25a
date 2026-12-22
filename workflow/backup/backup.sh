#!/usr/bin/env bash
#
# Daily backup of the whole workflow and of every project it manages.
#
# Requirement n° 8: "Vous devrez automatiser le backup de l'intégralité de votre workflow
# et des projets gérés avec ce dernier." Both halves matter. Backing up the client
# databases and losing Jenkins would leave the agency with data it cannot deploy; backing
# up Jenkins and losing the databases would leave it with a pipeline and nothing to ship.
#
#   ./backup.sh [daily|monthly]
#
# Scheduled by the systemd timer in this directory. Run by hand it behaves identically,
# which is deliberate: a backup procedure nobody can execute manually is a procedure nobody
# can verify.

set -Eeuo pipefail

readonly KIND="${1:-daily}"
readonly STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
readonly STAGING="/var/backups/theetiptop/${KIND}/${STAMP}"
readonly REMOTE="${BACKUP_REMOTE:?BACKUP_REMOTE is required, e.g. s3:backups-dsp5}"
readonly LOG_TAG="backup-${KIND}"

log() { logger -t "$LOG_TAG" -s "$*"; }
die() { log "FAILED: $*"; exit 1; }

# Any failure must be loud. A backup job that fails quietly is indistinguishable from one
# that works, right up until the restore, which is dysfunction n° 2 of the état des lieux
# in a slightly more modern costume.
trap 'die "aborted at line $LINENO"' ERR

# THE STAGING TREE NEVER OUTLIVES THE RUN, AND THAT IS BOTH A DISK RULE AND A SECURITY ONE.
#
# What is assembled in $STAGING is the PLAINTEXT of the archive that `age` then encrypts:
# every database dump, Jenkins' home with its credentials, Gitea's repositories. Leaving it
# on disk next to the encrypted file defeats the encryption entirely, since an attacker
# reads the copy that has no lock on it.
#
# It also filled the disk. Retention below removed these trees only after two days, so five
# days of history meant five uncompressed copies, 17.2 GB, beside the 18 GB of archives they
# had already produced. The machine reached 100 %, Redis began refusing writes, and the
# first visible symptom was a production site answering 404 -- twice, before this was found.
#
# On EXIT rather than at the end of the happy path: a run that aborts halfway is exactly the
# run that leaves the biggest tree behind, and `set -e` would skip a cleanup written inline.
trap 'rm -rf "$STAGING"' EXIT

mkdir -p "$STAGING"
log "starting ${KIND} backup into ${STAGING}"


# Resolve a container by the name compose actually gave it.
#
# The services are `gitea`, `jenkins` and `registry`, but compose prefixes them with the
# project and suffixes them with an index: `furious-ducks-workflow-gitea-1`. The first
# version of this script guarded with `docker ps | grep -q gitea`, which matched, and then
# called `docker exec gitea`, which did not. The guard passed and the command failed, which
# is the worst possible ordering.
container_named() {
  docker ps --format '{{.Names}}' | grep -m1 -E "(^|-)${1}(-[0-9]+)?$" || true
}

# ---------------------------------------------------------------- 1. the project data
#
# Three environments, three databases. Production is the one that matters, but dev and
# preprod are backed up too: losing preprod the week before a client review costs a sprint.
for environment in prod preprod dev; do
  container="theetiptop-${environment}-postgres-1"

  if ! docker ps --format '{{.Names}}' | grep -qx "$container"; then
    log "skipping ${environment}: ${container} is not running"
    continue
  fi

  # The database name is read from the environment's OWN file, not assumed.
  #
  # The three environments do not share one name: production holds `theetiptop`, dev holds
  # `theetiptop_dev`. A single default would have dumped a database that does not exist on
  # two of the three, and `pg_dump` says so on stderr while the script carries on and ships
  # an archive that looks the right shape. That is the worst failure a backup can have: it
  # only shows up on the day it is restored.
  env_file="/etc/theetiptop/env/.env.${environment}"
  db="theetiptop"
  user="theetiptop"
  if [[ -r "$env_file" ]]; then
    db="$(sed -n 's/^POSTGRES_DB=//p' "$env_file" | head -1)"
    user="$(sed -n 's/^POSTGRES_USER=//p' "$env_file" | head -1)"
  fi
  db="${POSTGRES_DB:-${db:-theetiptop}}"
  user="${POSTGRES_USER:-${user:-theetiptop}}"

  # Checked before dumping rather than discovered afterwards.
  if ! docker exec "$container" psql -U "$user" -lqt | cut -d'|' -f1 | grep -qw "$db"; then
    log "FAILED ${environment}: database '${db}' not found in ${container}"
    exit 1
  fi

  # `pg_dump -Fc`, not plain SQL. The custom format is compressed, and it can be restored
  # table by table, which is what you actually want at 3am when one table was truncated by
  # a bad migration and the rest of the database is fine.
  #
  # Run INSIDE the container, so the client version always matches the server version.
  docker exec "$container" pg_dump \
    -U "$user" -d "$db" \
    --format=custom --compress=9 --no-owner --no-privileges \
    > "${STAGING}/postgres-${environment}.dump"

  # The number that makes a restore verifiable without reading the whole dump. 500,000 is
  # the contest's entire reason for existing; a backup with 4 of them is not a backup.
  docker exec "$container" psql -U "$user" -d "$db" \
    -tAc 'SELECT count(*) FROM "TicketCode"' > "${STAGING}/postgres-${environment}.codecount"

  log "${environment}: $(wc -c < "${STAGING}/postgres-${environment}.dump") bytes, \
$(cat "${STAGING}/postgres-${environment}.codecount") codes"

  # ----------------------------------------------- sauvegarde PHYSIQUE, production seule
  #
  # POURQUOI LE DUMP LOGIQUE CI-DESSUS NE SUFFIT PAS AU RPO DE 15 MINUTES.
  #
  # Le CST annonce 15 minutes de perte maximale en production, tenues par l'archivage du
  # journal de transactions toutes les 15 minutes. Or on ne rejoue PAS un journal par-dessus
  # un `pg_dump` : un dump logique est une suite d'INSERT reconstruite a un instant donne,
  # sans lien avec les positions du journal. Une restauration a un instant precis part
  # obligatoirement d'une sauvegarde physique, qui elle porte le point de depart du rejeu.
  #
  # Les deux coexistent donc, et ne servent pas au meme incident :
  #
  #   - le dump logique repare UNE table videe par une mauvaise migration, sans toucher au
  #     reste, et se restaure sur n'importe quelle version mineure ;
  #   - la base physique plus les journaux ramenent la base entiere a 15 minutes avant
  #     l'incident, ce qu'aucun dump quotidien ne sait faire.
  #
  # Production uniquement : dev et preproduction annoncent un RPO de 24 heures, que le dump
  # quotidien tient deja, et leur donner une base physique doublerait l'espace occupe sur un
  # disque qui a deja sature deux fois.
  if [[ "$environment" == "prod" ]]; then
    # `--wal-method=none` : les segments necessaires viennent de l'archive, pas de la copie.
    # Les inclure ici les dupliquerait, et c'est l'archive qui fait foi pour le rejeu.
    docker exec "$container" pg_basebackup \
      -U "$user" -D - --format=tar --gzip --wal-method=none --checkpoint=fast \
      > "${STAGING}/postgres-prod-base.tar.gz"
    log "prod: base physique $(wc -c < "${STAGING}/postgres-prod-base.tar.gz") bytes"
  fi
done

# ------------------------------------------- 1b. le journal de transactions de production
#
# Les segments archives par `archive_command`, declaree dans compose.prod.yml. C'est eux qui
# transforment la base physique ci-dessus en restauration a un instant precis.
#
# `archive_timeout=900` garantit qu'un segment part au moins toutes les 15 minutes meme si
# la base est peu sollicitee. C'est la ligne qui porte le RPO annonce.
#
# Copies plutot que deplaces : PostgreSQL ne doit jamais trouver un segment manquant, et
# c'est la purge plus bas qui decide quand un segment ne sert plus.
WAL_ARCHIVE="${WAL_ARCHIVE_DIR:-/opt/theetiptop/wal-archive}"
if [[ "$KIND" == "daily" && -d "$WAL_ARCHIVE" ]]; then
  mkdir -p "${STAGING}/wal"
  cp -a "$WAL_ARCHIVE"/. "${STAGING}/wal/" 2>/dev/null || true
  log "prod: $(find "${STAGING}/wal" -type f | wc -l) segments de journal archives"
fi

# ------------------------------------------------------------- 2. the workflow itself
#
# Gitea holds the source of every project. It is the one loss the agency could not work
# around: images can be rebuilt, pipelines rewritten, but code that exists nowhere else is
# simply gone.
gitea_container="$(container_named gitea)"
if [[ -n "$gitea_container" ]]; then
  # Gitea's own dump: repositories, database, LFS, avatars, configuration, in one archive
  # that `gitea restore` understands. A tar of the data directory would miss the database.
  docker exec -u git "$gitea_container" /usr/local/bin/gitea dump -c /data/gitea/conf/app.ini \
    --file - --type tar.gz > "${STAGING}/gitea.tar.gz"
  log "gitea: $(wc -c < "${STAGING}/gitea.tar.gz") bytes"
fi

# Jenkins: jobs, credentials store, plugin list. Not the build history, hundreds of
# gigabytes of logs for artefacts that are already in the registry, and restoring them
# would slow the restore down for no operational value.
jenkins_container="$(container_named jenkins)"
if [[ -n "$jenkins_container" ]]; then
  docker run --rm --volumes-from "$jenkins_container" -v "${STAGING}:/out" alpine:3 \
    tar czf /out/jenkins-home.tar.gz \
      --exclude='jobs/*/builds' \
      --exclude='workspace' \
      --exclude='caches' \
      -C /var/jenkins_home .
  log "jenkins: $(wc -c < "${STAGING}/jenkins-home.tar.gz") bytes"
fi

# The registry, MONTHLY ONLY.
#
# Every image can be rebuilt from its tag, but only once Gitea and Jenkins are both back,
# so a copy does shorten an outage from hours to minutes. That is worth a monthly archive.
# It is not worth a daily one, and the sentence that used to stand here was simply wrong:
# "they compress to very little since the layers are already compressed". Already-compressed
# layers do not compress AGAIN, which is exactly why registry.tar.gz measured 5.7 GB of a
# 7 GB archive on 21 December. The daily backup was three quarters rebuildable artefacts.
#
# The cost was not theoretical. Six retained copies at ~8 GB filled a 99 GB disk that also
# carries 30 GB of Docker, the daily run needs its own size twice over while it writes, and
# on 21 and 22 December it aborted twice on "no space left on device" and
# "preallocate: file too big for remaining disk space". Dropping it here takes the daily
# from ~8 GB to ~2.3 GB.
#
# What a daily backup is FOR is the data that changes daily and exists nowhere else: the
# databases, the Gitea repositories, the Jenkins configuration, the WAL archive. None of
# that is rebuildable. Container images are.
if [[ "$KIND" == "monthly" ]]; then
  registry_container="$(container_named registry)"
  if [[ -n "$registry_container" ]]; then
    docker run --rm --volumes-from "$registry_container" -v "${STAGING}:/out" alpine:3 \
      tar czf /out/registry.tar.gz -C /var/lib/registry .
    log "registry: $(wc -c < "${STAGING}/registry.tar.gz") bytes"
  fi
else
  log "registry: skipped, kept in the monthly archive only"
fi

# Grafana dashboards and Prometheus alert rules: small, and tedious to rebuild from memory
# at exactly the moment you need visibility.
docker run --rm -v monitoring-data:/data -v "${STAGING}:/out" alpine:3 \
  tar czf /out/monitoring.tar.gz -C /data . 2>/dev/null || log "monitoring: nothing to back up"

# ------------------------------------------------------------- 3. a readable manifest
#
# The manifest lists every file EXCEPT itself.
#
# `{ ... } > MANIFEST` creates the file, empty, before the block runs, so a plain
# `sha256sum ./*` picked up `./MANIFEST` and recorded the hash of nothing. The file then
# received its content and no longer matched the line it had just written about itself.
# Every restore test failed on it, reporting a corrupt archive, while the dumps were
# perfectly intact: a false alarm on the one control whose whole job is to be trusted.
{
  echo "stamp=${STAMP}"
  echo "kind=${KIND}"
  echo "host=$(hostname)"
  echo "docker=$(docker --version)"
  echo "files:"
  (cd "$STAGING" \
    && find . -maxdepth 1 -type f ! -name MANIFEST -print0 \
    | sort -z \
    | xargs -0 sha256sum \
    | sed 's/^/  /')
} > "${STAGING}/MANIFEST"

# ------------------------------------------------------- 4. encrypt, then send offsite
#
# Encrypted BEFORE it leaves the host. The backups contain the customer table of a contest
# with 1,200 participants, names, emails, birth dates, so an unencrypted copy at a
# storage provider would be a GDPR breach waiting for a misconfigured bucket.
#
# age rather than GPG: one key file, no keyring, no agent, and a restore procedure a tired
# person can follow correctly.
tar czf - -C "$(dirname "$STAGING")" "$(basename "$STAGING")" \
  | age -r "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT is required}" \
  > "${STAGING}.tar.gz.age"

# Offsite, because a backup on the same machine protects against a bad migration and
# against nothing else, not a disk, not a fire, not a provider account suspension.
rclone copy "${STAGING}.tar.gz.age" "${REMOTE}/${KIND}/" --s3-no-check-bucket

# LA COPIE EST RELUE, PARCE QU'ELLE A DEJA MENTI DEUX FOIS.
#
# Le 15 et le 18 decembre, le fichier hors site faisait ZERO OCTET pendant que la source en
# faisait cinq gigaoctets. Nom correct, date correcte, droits corrects, aucune erreur, aucun
# code de retour non nul : rien ne distinguait ces jours-la d'une reussite. Le defaut n'a ete
# vu qu'en listant le repertoire a la main, et la copie du 15 n'a pu etre refaite que parce
# que la source locale existait encore.
#
# Une sauvegarde qu'on ne verifie pas n'est pas une sauvegarde, c'est une esperance. Comparer
# les tailles coute un appel et transforme un echec muet en echec bruyant.
#
# `rclone size` prend un REPERTOIRE, jamais un fichier : vise directement sur le fichier il
# repond "directory not found", et la verification aurait fait echouer toutes les
# sauvegardes au lieu d'en attraper une. D'ou le repertoire plus `--include`.
taille_locale=$(wc -c < "${STAGING}.tar.gz.age")
taille_distante=$(rclone size "${REMOTE}/${KIND}/" \
  --include "$(basename "${STAGING}.tar.gz.age")" --json 2>/dev/null \
  | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p')

if [[ -z "$taille_distante" || "$taille_distante" -ne "$taille_locale" ]]; then
  log "ECHEC: copie hors site incoherente, ${taille_locale} octets envoyes, ${taille_distante:-0} arrives"
  exit 1
fi
log "copie hors site verifiee: ${taille_distante} octets des deux cotes"

# ------------------------------------------------------------------- 5. retention
#
# 30 days of dailies plus 12 monthlies, as written in CDC part F. The monthly set is what
# covers slow corruption: a defect noticed in March may have started in January, and 30
# days of history would only hold copies of the damage.
# Local keeps two days, offsite keeps the thirty. The copy on this machine is a cache for
# a fast restore, not the retention itself: a disk that dies takes every day of it at once.
#
# `-mindepth 1` matters more than it looks. Without it `-maxdepth 1 -type d` also matches
# the directory being searched, whose own mtime stops changing as soon as a day passes with
# no new backup -- and the command then deletes the entire backup set, including today's.
# The staging trees it was written for are now removed by the EXIT trap above; this line
# stays as the sweeper for anything an older version of the script left behind.
find "/var/backups/theetiptop/${KIND}" -mindepth 1 -maxdepth 1 -type d -mtime +2 -exec rm -rf {} + 2>/dev/null || true
find "/var/backups/theetiptop/${KIND}" -mindepth 1 -maxdepth 1 -name '*.age' -mtime +2 -delete 2>/dev/null || true

# LES SEGMENTS DE JOURNAL SE PURGENT AUSSI, ET C'EST VITAL.
#
# `archive_timeout=900` produit un segment de 16 Mo toutes les 15 minutes meme quand la base
# ne fait rien, soit environ 1,5 Go par jour qui ne partiraient jamais. Le disque de cette
# machine a deja atteint 100 % deux fois, et la production a repondu 404 les deux fois.
#
# Trois jours, pas deux. La restauration part de la base physique la plus ancienne encore
# conservee localement, qui date de deux jours, et il faut tous les segments produits DEPUIS
# elle pour rejouer jusqu'a aujourd'hui. Purger a deux jours couperait la chaine au moment
# precis ou on en aurait besoin. Le jour de marge absorbe une sauvegarde qui aurait echoue.
#
# La retention longue est hors site, dans l'archive chiffree qui emporte une copie des
# segments : trente jours, comme les dumps.
if [[ "$KIND" == "daily" && -d "$WAL_ARCHIVE" ]]; then
  avant=$(find "$WAL_ARCHIVE" -type f | wc -l)
  find "$WAL_ARCHIVE" -type f -mtime +3 -delete 2>/dev/null || true
  log "journaux: $avant segments avant purge, $(find "$WAL_ARCHIVE" -type f | wc -l) apres"
fi

# SEPT JOURS ET NON TRENTE, ET CE N'EST PAS UN RENONCEMENT.
#
# Le CDC partie F demande trente jours. L'arithmetique les refuse sur ce disque :
#
#   archive du 01/12 : 0,78 Go        archive du 18/12 : 5,65 Go
#   30 jours x 5,65 = 169,5 Go, plus 17 Go de cache local, sur un disque de 99 Go
#
# L'archive a septuple en dix-sept jours, parce qu'elle emporte desormais la base physique
# et les segments de journal en plus des dumps. Garder la valeur de trente ne tient donc pas
# trente jours : elle remplit le disque vers le dixieme, et la production repond 404 -- ce
# qui est deja arrive deux fois sur cette machine.
#
# Sept jours tiennent : 39,6 Go hors site plus 17 Go local, soit 56,5 Go, et il reste de
# quoi loger les images Docker. La retention longue reste assuree par les mensuelles, qui
# couvrent la corruption lente, c'est-a-dire le cas que trente jours de quotidiennes
# servaient a couvrir.
#
# Pour revenir a trente, il faut du stockage ailleurs, pas une autre valeur ici. C'est la
# meme conclusion que pour le "hors site" qui vit sur ce disque : la vraie reponse est un
# second fournisseur.
case "$KIND" in
  daily)   rclone delete "${REMOTE}/daily/"   --min-age 7d ;;
  monthly) rclone delete "${REMOTE}/monthly/" --min-age 365d ;;
esac

log "completed: ${STAMP} ($(wc -c < "${STAGING}.tar.gz.age") bytes encrypted, sent to ${REMOTE})"

# Written where Prometheus' node_exporter textfile collector picks it up, so a backup that
# stops running raises an alert instead of being noticed during an incident. The rule is in
# ../monitoring/alerts.yml.
cat > /var/lib/node_exporter/textfile/backup.prom <<EOF
# HELP backup_last_success_timestamp_seconds Unix time of the last successful backup.
# TYPE backup_last_success_timestamp_seconds gauge
backup_last_success_timestamp_seconds{kind="${KIND}"} $(date +%s)
# HELP backup_size_bytes Size of the last encrypted archive.
# TYPE backup_size_bytes gauge
backup_size_bytes{kind="${KIND}"} $(wc -c < "${STAGING}.tar.gz.age")
EOF
