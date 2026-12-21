#!/usr/bin/env bash
#
# Metriques par conteneur, ecrites la ou node_exporter les ramasse.
#
# WHY THIS EXISTS AND cADVISOR DOES NOT COVER IT.
#
# cAdvisor is scraped and does report cgroup metrics, but it drops every Docker container
# before naming it. Its log says why, once per container, every housekeeping round:
#
#   failed to identify the read-write layer ID for container "<id>"
#   open /rootfs/var/lib/docker/image/overlayfs/layerdb/mounts/<id>/mount-id: no such file
#
# Docker on this host uses the containerd-backed `overlayfs` storage driver, where
# /var/lib/docker/image/ holds nothing but identity-cache.db: there is no layerdb to read,
# because images live in containerd's content store. cAdvisor v0.52 looks for the classic
# layout, fails, and discards the container handler along with its `name` label. Measured:
# 731 cgroup ids exposed, 0 carrying a name. Tried and rejected: --docker_only, and
# --disable_metrics=disk,diskIO. The lookup happens when the handler is created, so no flag
# reaches it.
#
# The consequence is the one that matters during an incident. "Is the API slow because of
# the database, or because its own container is being throttled" is unanswerable when every
# series is keyed by an opaque container id.
#
# `docker stats` answers it, and the textfile collector is already the agreed route for
# anything that cannot be scraped directly, see backup.sh which reports the same way.
#
# WHY A TEMPORARY FILE AND A MOVE.
#
# node_exporter reads the directory on its own schedule. Writing in place means it can read
# a half-written file and expose a truncated metric, or none at all for that scrape. `mv`
# within the same filesystem is atomic, so the collector sees either the previous dump or
# the complete new one.
set -euo pipefail

DESTINATION=${DESTINATION:-/var/lib/node_exporter/textfile}
FICHIER="$DESTINATION/conteneurs.prom"
TEMPORAIRE="$FICHIER.$$"

trap 'rm -f "$TEMPORAIRE"' EXIT

{
  echo '# HELP conteneur_cpu_pourcent Part de CPU consommee par le conteneur, en pourcent.'
  echo '# TYPE conteneur_cpu_pourcent gauge'
  echo '# HELP conteneur_memoire_octets Memoire resident du conteneur.'
  echo '# TYPE conteneur_memoire_octets gauge'
  echo '# HELP conteneur_memoire_pourcent Memoire du conteneur rapportee a sa limite.'
  echo '# TYPE conteneur_memoire_pourcent gauge'
} > "$TEMPORAIRE"

# `--no-stream` prend un instantane et rend la main. Sans lui, docker stats ne se termine
# jamais et le minuteur s'empile.
docker stats --no-stream --format '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}' \
  | while IFS=$'\t' read -r nom cpu memoire memoire_pct; do
      [[ -z "$nom" ]] && continue

      cpu=${cpu%\%}
      memoire_pct=${memoire_pct%\%}

      # "123.4MiB / 7.76GiB" : seule la partie gauche nous interesse, et elle est convertie
      # en octets ici plutot que dans une requete PromQL, ou l'unite serait invisible.
      brut=${memoire%% /*}
      valeur=$(printf '%s' "$brut" | sed 's/[A-Za-z]*$//')
      unite=$(printf '%s' "$brut" | sed 's/[0-9.]*//')

      case "$unite" in
        B)             facteur=1 ;;
        kB|KiB)        facteur=1024 ;;
        MB|MiB)        facteur=1048576 ;;
        GB|GiB)        facteur=1073741824 ;;
        TB|TiB)        facteur=1099511627776 ;;
        *)             facteur=1 ;;
      esac

      octets=$(awk -v v="$valeur" -v f="$facteur" 'BEGIN { printf "%.0f", v * f }')

      printf 'conteneur_cpu_pourcent{nom="%s"} %s\n' "$nom" "${cpu:-0}"
      printf 'conteneur_memoire_octets{nom="%s"} %s\n' "$nom" "$octets"
      printf 'conteneur_memoire_pourcent{nom="%s"} %s\n' "$nom" "${memoire_pct:-0}"
    done >> "$TEMPORAIRE"

{
  echo '# HELP conteneur_en_service 1 si le conteneur tourne, 0 sinon.'
  echo '# TYPE conteneur_en_service gauge'
  echo '# HELP conteneur_redemarrages Nombre de redemarrages depuis la creation.'
  echo '# TYPE conteneur_redemarrages counter'
  echo '# HELP conteneur_demarre_le Date de demarrage du conteneur, en temps Unix.'
  echo '# TYPE conteneur_demarre_le gauge'
} >> "$TEMPORAIRE"

# `-a` : un conteneur arrete est exactement celui qu'on cherche pendant un incident, et il
# n'apparait pas dans `docker stats`. Sans cette boucle, un conteneur qui vient de mourir
# disparait du tableau de bord au lieu de s'y afficher en rouge.
docker ps -a --format '{{.Names}}' | while read -r nom; do
  [[ -z "$nom" ]] && continue

  lecture=$(docker inspect "$nom" \
    --format '{{if .State.Running}}1{{else}}0{{end}} {{.RestartCount}} {{.State.StartedAt}}' 2>/dev/null) || continue

  read -r en_service redemarrages demarre_le <<< "$lecture"
  horodatage=$(date -d "$demarre_le" +%s 2>/dev/null || echo 0)

  printf 'conteneur_en_service{nom="%s"} %s\n' "$nom" "$en_service"
  printf 'conteneur_redemarrages{nom="%s"} %s\n' "$nom" "$redemarrages"
  printf 'conteneur_demarre_le{nom="%s"} %s\n' "$nom" "$horodatage"
done >> "$TEMPORAIRE"

mv "$TEMPORAIRE" "$FICHIER"
