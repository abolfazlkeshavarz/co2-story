# Three stages: build the web app (Node), compile the server (Go), then ship
# only the static binary and the built site in an otherwise empty image.
#
# Registry mirrors can be used without editing this file:
#   docker build --build-arg GO_IMAGE=my.mirror/library/golang:1.23-alpine .
ARG NODE_IMAGE=node:22-alpine
ARG GO_IMAGE=golang:1.23-alpine

# ---- 1. web ---------------------------------------------------------------
FROM ${NODE_IMAGE} AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
ARG APP_VERSION=dev
ARG APP_COMMIT=local
ARG VITE_REPO_URL=
ENV APP_VERSION=${APP_VERSION} APP_COMMIT=${APP_COMMIT} VITE_REPO_URL=${VITE_REPO_URL}
RUN npm run build

# ---- 2. server ------------------------------------------------------------
FROM ${GO_IMAGE} AS server
WORKDIR /src
COPY server/go.mod ./
COPY server/*.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server . \
 && mkdir -p /out/data

# ---- 3. runtime -----------------------------------------------------------
# "scratch" = an empty image: no shell, no package manager, nothing to patch.
FROM scratch
# The live-data collector calls HTTPS APIs, and scratch has no root certificates.
COPY --from=server /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=server /out/server /app/server
COPY --from=web /web/dist /app/site
# /data is created owned by the unprivileged user so a fresh named volume
# mounted over it inherits the right ownership.
COPY --from=server --chown=65534:65534 /out/data /data
USER 65534:65534
ENV PORT=8080 DATA_DIR=/data SEED_DIR=/app/site
EXPOSE 8080
ENTRYPOINT ["/app/server"]
