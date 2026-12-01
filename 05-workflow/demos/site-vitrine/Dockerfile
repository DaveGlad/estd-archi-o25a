# Image of the brochure site: Nginx, the built files, nothing else.
#
# Two stages, and the first one is not an optimisation. Building inside the image means the
# toolchain, the 79 npm packages and the uncompressed sources never reach the artefact that
# runs in production: the final image holds static files and a web server, so there is no
# interpreter in it for anyone to reach.

# ------------------------------------------------------------------ 1. build
FROM node:24-bookworm-slim AS build

WORKDIR /app

# The manifests first, on their own layer. They change far less often than the content, so
# the install is read from the layer cache on every build that only touches the site.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY src ./src
COPY scripts ./scripts

# Recorded in the build manifest, so the deployed files say which commit they came from.
ARG GIT_COMMIT=local
ENV GIT_COMMIT=${GIT_COMMIT}

RUN npm run build && node scripts/budget.mjs

# ------------------------------------------------------------------ 2. serve
#
# `nginx-unprivileged`, not `nginx`.
#
# The stock image runs its master as root for a port below 1024 that this deployment does
# not need: the listener is on 8080 and Traefik does the publishing. The unprivileged
# variant is the same Nginx, already running as uid 101, already listening on 8080, and
# already writing its pid somewhere a non-root process can write.
#
# The alternative was `nginx:alpine` plus a `chown` and a `USER` line, which is what this
# file did first. It started fine until the container was run with `--read-only`, and then
# failed twice over: the entrypoint could not render its template into /etc/nginx/conf.d,
# and Nginx could not create /run/nginx.pid. Both were solvable with more tmpfs mounts of
# the right ownership, and all of it was work to make a root image behave like this one.
FROM nginxinc/nginx-unprivileged:1.29-alpine AS serve

# The base image's own packages, brought up to date.
#
# The image is rebuilt when Nginx moves, not when Alpine publishes a security update, so a
# freshly pulled copy can already carry fixed vulnerabilities, in zlib and in libtiff,
# which arrives through the image-filter module's dependency on libgd. The scan stage found
# exactly those two and stopped the build, which is the gate working.
#
# This does trade byte-for-byte reproducibility for currency: two builds of the same commit
# a month apart no longer produce the same layer. That is the right way round for an image
# whose only job is to serve static files. Nothing in it is ours to break, and the
# alternative is shipping a known hole and silencing the scanner that found it.
USER root
RUN apk --no-cache upgrade

# The configuration is rendered HERE, not at start up.
#
# The official entrypoint can expand ${BUILD_COMMIT} from /etc/nginx/templates when the
# container starts, and that is the documented way to do it. It also means the container
# must be able to write to /etc/nginx/conf.d, which a read-only root filesystem forbids,
# and the failure arrives as an entrypoint line nobody reads followed by a health check
# that quietly times out.
#
# The commit is already known at build time: it is the ARG below. Substituting it now
# gives a container with nothing left to write, which is what makes `--read-only`
# straightforward instead of a negotiation.
ARG GIT_COMMIT=local

COPY nginx/default.conf.template /tmp/default.conf.template
RUN sed "s|__BUILD_COMMIT__|${GIT_COMMIT}|g" /tmp/default.conf.template \
      > /etc/nginx/conf.d/default.conf \
 && rm /tmp/default.conf.template \
 && grep -q "${GIT_COMMIT}" /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist /usr/share/nginx/html

# Back to the unprivileged user the base image defines, after the two steps that genuinely
# need root: the package upgrade, and writing the rendered configuration into
# /etc/nginx/conf.d, which uid 101 may read but not write.
USER 101

EXPOSE 8080

# Checked by the orchestrator rather than assumed. `/health` is a fixed string served by
# Nginx itself, so it answers even when a deployment has emptied the document root, which
# is precisely the failure a health check on `/` would miss.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
