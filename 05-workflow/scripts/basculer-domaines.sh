#!/usr/bin/env bash
#
# Moves production from the provider's single hostname to the two real domains.
#
#   sudo ./basculer-domaines.sh --verifier     # reads, changes nothing
#   sudo ./basculer-domaines.sh --appliquer
#
# RUN THIS ON THE VPS. It edits the env files that live on the host and are deliberately
# absent from the repository, then tells you what to deploy. It does NOT deploy: the
# application goes out through the pipeline, on a tag, behind the human approval that
# requirement 4 asks for, and a script that bypassed that would make the approval theatre.
#
# WHAT MAKES THIS A SCRIPT RATHER THAN A PARAGRAPH IN THE RUNBOOK.
#
# The move is four edits in two files, and getting three of them right is worse than
# getting none right. compose.prod.yml renders `Host(``)` from an unset SITE_HOST and
# Traefik loads a router matching the empty string; a missing COOKIE_DOMAIN leaves the
# session cookie host-only and every authenticated call from the site comes back 401, with
# a site that looks perfectly healthy from the outside. Both failures are silent and both
# were written down months ago. A script does them together or not at all.
#
# Idempotent: run it twice and the second run reports that there is nothing to do.

set -Eeuo pipefail

readonly SITE_DOMAIN='dsp5-archi-o25a-15m-g3.fr'
readonly WORKFLOW_DOMAIN='wk-archi-o25a-15m-g3.fr'

readonly ENV_PROD='/etc/theetiptop/env/.env.prod'
readonly ENV_WORKFLOW='/opt/theetiptop/src/05-workflow/.env.workflow'

MODE="${1:-}"
case "$MODE" in
  --verifier|--appliquer) ;;
  *) echo "usage: $0 --verifier | --appliquer" >&2; exit 2 ;;
esac

die() { echo "bascule: $*" >&2; exit 1; }
titre() { printf '\n==> %s\n' "$*"; }

[[ -f "$ENV_PROD" ]] || die "introuvable : ${ENV_PROD}"

# --- 1. Le DNS d'abord, toujours ------------------------------------------------
#
# Let's Encrypt answers a request for a name that does not resolve with a failure, and the
# failures count against the quota: five per hour and per domain. Checking first costs a
# second; burning the quota costs an hour, in the middle of the only window there is.
titre "Verification DNS"
IP_LOCALE="$(curl -fsS --max-time 10 https://api.ipify.org || true)"
[[ -n "$IP_LOCALE" ]] || die "impossible de determiner l'adresse publique de cette machine"
echo "    cette machine : ${IP_LOCALE}"

NOMS=(
  "$SITE_DOMAIN" "api.${SITE_DOMAIN}" "admin.${SITE_DOMAIN}" "www.${SITE_DOMAIN}"
  "$WORKFLOW_DOMAIN" "jenkins.${WORKFLOW_DOMAIN}" "git.${WORKFLOW_DOMAIN}"
  "grafana.${WORKFLOW_DOMAIN}" "registry.${WORKFLOW_DOMAIN}"
  "prometheus.${WORKFLOW_DOMAIN}" "proxy.${WORKFLOW_DOMAIN}"
)

ECARTS=0
for nom in "${NOMS[@]}"; do
  resolu="$(getent ahostsv4 "$nom" 2>/dev/null | awk 'NR==1{print $1}')"
  if [[ "$resolu" == "$IP_LOCALE" ]]; then
    printf '    ok     %-44s %s\n' "$nom" "$resolu"
  else
    printf '    ECART  %-44s %s\n' "$nom" "${resolu:-ne resout pas}"
    ECARTS=$((ECARTS + 1))
  fi
done

if (( ECARTS > 0 )); then
  die "${ECARTS} nom(s) ne pointent pas ici. Corriger le DNS AVANT de demander un certificat : chaque echec compte dans le quota Let's Encrypt (5 par heure et par domaine)."
fi

# --- 2. Ce qui va changer -------------------------------------------------------
titre "Fichier d'environnement de production"

valeur_de() { grep -E "^[[:space:]]*${1}[[:space:]]*=" "$2" 2>/dev/null | head -1 | cut -d= -f2- || true; }

for v in SINGLE_HOST SITE_HOST API_HOST ADMIN_HOST COOKIE_DOMAIN SITE_URL API_URL ADMIN_URL; do
  lu="$(valeur_de "$v" "$ENV_PROD")"
  printf '    %-16s %s\n' "$v" "${lu:-(vide ou absent)}"
done

if [[ "$MODE" == '--verifier' ]]; then
  titre "Mode verification : aucun fichier modifie"
  exit 0
fi

# --- 3. L'edition ---------------------------------------------------------------
#
# A timestamped copy before anything is touched. This file holds the database password,
# the session secret and the till API keys: it is not regenerable from the repository, and
# a bad sed on it is an outage with no way back.
HORODATAGE="$(date +%Y%m%d-%H%M%S)"
SAUVEGARDE="${ENV_PROD}.avant-bascule-${HORODATAGE}"
cp -a "$ENV_PROD" "$SAUVEGARDE"
titre "Sauvegarde : ${SAUVEGARDE}"

# Sets a key to a value, whether it is already there, commented out, or missing.
#
# awk and a temporary file rather than `sed -i`. `sed -i -E` is not the same command on
# the two systems this is written on: GNU sed takes `-i` with no argument, BSD sed takes
# the next token as the backup SUFFIX, so `-i -E` silently makes `-E` the suffix and the
# substitution never happens. The failure is quiet -- the file is simply unchanged -- and
# quiet is the one thing this script must not be, because the next step asks Let's Encrypt
# for certificates on the strength of what it just wrote.
#
# awk also means the VALUE is never parsed as a regular expression. Several of these
# values contain `.`, and the hash written into WORKFLOW_BASIC_AUTH contains `$` and `/`.
poser() {
  local cle="$1" val="$2" fichier="$3" tmp
  tmp="$(mktemp "${fichier}.XXXXXX")"
  awk -v cle="$cle" -v val="$val" '
    BEGIN { pose = 0 }
    {
      ligne = $0
      # The key, optionally commented out, followed by `=`. index()/substr() rather than a
      # dynamic regex so nothing in `cle` is ever interpreted.
      nu = ligne
      sub(/^[ \t]*#?[ \t]*/, "", nu)
      if (!pose && index(nu, cle "=") == 1) { print cle "=" val; pose = 1; next }
      print ligne
    }
    END { if (!pose) print cle "=" val }
  ' "$fichier" > "$tmp"
  # Keep owner and mode: this file is root-owned and 0600, and it holds the database
  # password. A rewrite that widens it is a worse outcome than a failed switch.
  chmod --reference="$fichier" "$tmp" 2>/dev/null || chmod 600 "$tmp"
  mv "$tmp" "$fichier"
}

# Comments a key out, keeping its value readable.
commenter() {
  local cle="$1" fichier="$2" note="$3" tmp
  tmp="$(mktemp "${fichier}.XXXXXX")"
  awk -v cle="$cle" -v note="$note" '
    { if (index($0, cle "=") == 1) { print "# " note; print "# " $0 } else print $0 }
  ' "$fichier" > "$tmp"
  chmod --reference="$fichier" "$tmp" 2>/dev/null || chmod 600 "$tmp"
  mv "$tmp" "$fichier"
}

titre "Ecriture des hotes"
poser SITE_HOST   "$SITE_DOMAIN"            "$ENV_PROD"
poser API_HOST    "api.${SITE_DOMAIN}"      "$ENV_PROD"
poser ADMIN_HOST  "admin.${SITE_DOMAIN}"    "$ENV_PROD"
poser SITE_URL    "https://${SITE_DOMAIN}"  "$ENV_PROD"
poser API_URL     "https://api.${SITE_DOMAIN}"   "$ENV_PROD"
poser ADMIN_URL   "https://admin.${SITE_DOMAIN}" "$ENV_PROD"

# The leading dot is load-bearing. Without it the session cookie is host-only: the API sets
# it on `api.<domaine>` and the browser never sends it back to `<domaine>`, so every
# authenticated call from the site returns 401 while the site itself serves 200 everywhere.
poser COOKIE_DOMAIN ".${SITE_DOMAIN}" "$ENV_PROD"

# SINGLE_HOST is COMMENTED OUT, not deleted. It is the signal deploy.sh reads to choose
# the routing, so removing the line is what performs the switch -- and keeping it visible,
# commented, is what lets an operator put production back on the provider's hostname in
# one edit if the certificates do not come through.
titre "Retrait de SINGLE_HOST"
if grep -qE '^[[:space:]]*SINGLE_HOST[[:space:]]*=' "$ENV_PROD"; then
  commenter SINGLE_HOST "$ENV_PROD" \
    "bascule ${HORODATAGE} : decommenter cette ligne pour revenir a l'hote unique"
  echo "    commente"
else
  echo "    deja absent"
fi

# --- 4. L'authentification de prometheus. et proxy. -----------------------------
if [[ -f "$ENV_WORKFLOW" ]]; then
  titre "Authentification de la supervision"
  if grep -qE '^[[:space:]]*WORKFLOW_BASIC_AUTH[[:space:]]*=[[:space:]]*[^[:space:]]' "$ENV_WORKFLOW"; then
    echo "    WORKFLOW_BASIC_AUTH deja renseigne, inchange"
  elif command -v htpasswd > /dev/null 2>&1; then
    MDP="$(openssl rand -base64 24)"
    HASH="$(htpasswd -nbB supervision "$MDP")"
    poser WORKFLOW_BASIC_AUTH "$HASH" "$ENV_WORKFLOW"
    # Printed once, here, and nowhere else: it is not recoverable from the hash.
    echo "    compte cree  ->  supervision / ${MDP}"
    echo "    A NOTER MAINTENANT, puis a reporter dans le document d'acces du jury."
  else
    echo "    htpasswd absent (apt install apache2-utils). prometheus. et proxy. resteront"
    echo "    non routes tant que WORKFLOW_BASIC_AUTH est vide : c'est voulu, ils n'ont pas"
    echo "    d'authentification a eux."
  fi
fi

# --- 5. La suite, qui n'est pas automatique -------------------------------------
cat <<FIN

==> Fichiers ecrits. Rien n'est deploye.

  1. La pile workflow, depuis /opt/theetiptop/src :

       git pull
       docker compose -f 05-workflow/compose.workflow.yml \\
         --env-file 05-workflow/.env.workflow up -d

     Sans -f compose.workflow-singlehost.yml : c'est son absence qui fait passer
     Jenkins, Gitea, Grafana et le registry sur leurs sous-domaines.

  2. Les certificats, a surveiller pendant la minute qui suit :

       docker compose -f 05-workflow/compose.workflow.yml logs -f traefik | grep -i acme

  3. L'application, par le pipeline et pas a la main. Dans le Jenkinsfile, vider
     PROD_SINGLE_HOST, puis etiqueter :

       git tag -a v1.0.8 -m "bascule sur les noms de domaine" && git push --tags

     Le test de fumee verifiera les trois sous-domaines tout seul.

  4. Google et Facebook : mettre a jour les URI de redirection vers
     https://api.${SITE_DOMAIN}/api/auth/callback/{google,facebook}
     sinon la connexion sociale tombe, et rien dans la chaine ne le signalera.

  Retour arriere : decommenter SINGLE_HOST dans ${ENV_PROD},
  ou restaurer ${SAUVEGARDE}.
FIN
