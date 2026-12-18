# The Carbon Ledger — common tasks.   Run `make` to list them.
#
# Dev-machine targets: data, test, dev, build, bundle, run, smoke, deploy-remote, images-bundle.
# Server-side targets (prod-*, ssl, backup) are meant to be run on the VPS in the project directory.

SHELL := /usr/bin/env bash
COMPOSE := docker compose --env-file .env.prod -f docker-compose.prod.yml
VERSION ?= latest
export VERSION
PYTHON ?= $(shell command -v python3 || command -v python)

.DEFAULT_GOAL := help

.PHONY: help
help: ## Show this list
	@grep -hE '^[a-zA-Z0-9_.-]+:.*## ' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

# ---------------------------------------------------------------------- data

.PHONY: data fetch-data build-data
fetch-data: ## Download the raw source files into data/raw/ (+ checksums)
	$(PYTHON) preprocessing/fetch_data.py

build-data: ## Raw CSV -> the JSON files in web/public/data/
	$(PYTHON) preprocessing/build_dataset.py

data: fetch-data build-data ## Download and process everything

# --------------------------------------------------------------- development

.PHONY: install dev build test test-py test-web test-server
install: ## Install the web dependencies
	cd web && npm ci

dev: ## Vite dev server with hot reload on http://localhost:5173
	cd web && npm run dev

build: ## Type-check and build the site into web/dist/
	cd web && npm run build

test: test-py test-web test-server ## Run every test suite

test-py: ## Preprocessing unit tests
	$(PYTHON) -m unittest discover -s preprocessing/tests -t .

test-web: ## Web unit tests + type-check
	cd web && npm run typecheck && npm test

test-server: ## Vet and test the Go server
	cd server && go vet ./... && go test ./...

run: build ## Serve the built site + admin API on http://localhost:8080 (password: devpassword)
	cd server && ADMIN_PASSWORD=$${ADMIN_PASSWORD:-devpassword} DATA_DIR=./data SEED_DIR=../web/dist go run .

.PHONY: bundle
bundle: ## Build dist-bundle/carbon-ledger-site-<version>.tar.gz + .sha256 (what a release contains)
	./scripts/make-bundle.sh

# ---------------------------------------------------------------- production

.PHONY: check-env prod-build prod-up up-prebuilt prod-down prod-restart prod-logs prod-ps ssl
check-env:
	@test -f .env.prod || { echo "Error: .env.prod not found. Run ./scripts/bootstrap-vps.sh first." >&2; exit 1; }

prod-build: check-env ## Build the image (web + server)
	$(COMPOSE) build

prod-up: check-env ## Start / update the stack (re-reads .env.prod)
	$(COMPOSE) up -d --remove-orphans

up-prebuilt: check-env ## Start the stack from an already-loaded image (no build)
	$(COMPOSE) up -d --no-build --remove-orphans

prod-down: check-env ## Stop the stack (releases in the volume are kept)
	$(COMPOSE) down

prod-restart: check-env ## Restart the container
	$(COMPOSE) restart

prod-logs: check-env ## Follow the server log
	$(COMPOSE) logs -f --tail=100

prod-ps: check-env ## Container status
	$(COMPOSE) ps

ssl: check-env ## Get/renew the SSL certificate and configure host nginx (CHALLENGE=dns for DNS-01)
	CHALLENGE=$(or $(CHALLENGE),http) ./scripts/deploy-host-nginx.sh

.PHONY: new-password backup
new-password: check-env ## Generate a new admin password and restart
	@pw=$$(openssl rand -base64 12 | tr -d '\n=+/'); \
	sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$$pw|" .env.prod; \
	$(COMPOSE) up -d; \
	echo "New admin password: $$pw"

backup: ## Copy the uploaded releases out of the container into ./backups/
	@mkdir -p backups
	@d=backups/releases-$$(date +%Y%m%d-%H%M%S); \
	docker cp carbon-ledger:/data $$d && echo "Saved $$d"

# ------------------------------------------------------- checks and deployment

.PHONY: deploy-check deploy-health smoke
deploy-check: ## Pre-flight checks before deploying
	./scripts/deploy-check.sh

deploy-health: ## Health check (HOST=https://ledger.geekliam.space for a remote one)
	@if [ -n "$(HOST)" ]; then REMOTE=1 API_URL=$(HOST) ./scripts/health.sh; else ./scripts/health.sh; fi

smoke: ## End-to-end API test (API_URL=... ADMIN_PASSWORD=...)
	./scripts/smoke-test.sh

.PHONY: deploy-remote images-bundle load-images
deploy-remote: ## Push this project to the VPS and deploy it (SSH=root@host SSH_PORT=22)
	./scripts/deploy-remote.sh $(SSH)

images-bundle: ## Build the Docker image here and pack it into dist/ (for servers that cannot build)
	./scripts/build-images.sh

load-images: ## (on the server) load the image bundle
	./scripts/load-images.sh
