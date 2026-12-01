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
FROM nginx:1.29-alpine AS serve

# envsubst would otherwise replace $uri, $host and every other Nginx variable in the
# template with an empty string, and the server would fail to start on a syntax error
# several lines away from the cause.
ENV NGINX_ENVSUBST_FILTER=BUILD_COMMIT
ARG GIT_COMMIT=local
ENV BUILD_COMMIT=${GIT_COMMIT}

COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

# Unprivileged. The official image runs its workers as `nginx` but its master as root, for
# a port below 1024 it no longer needs: the listener is on 8080 and Traefik does the
# publishing. Dropping root removes the one escalation path a static site could offer.
RUN chown -R nginx:nginx /usr/share/nginx/html /var/cache/nginx /etc/nginx/conf.d \
 && touch /var/run/nginx.pid && chown nginx:nginx /var/run/nginx.pid

USER nginx
EXPOSE 8080

# Checked by the orchestrator rather than assumed. `/health` is a fixed string served by
# Nginx itself, so it answers even when a deployment has emptied the document root, which
# is precisely the failure a health check on `/` would miss.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
