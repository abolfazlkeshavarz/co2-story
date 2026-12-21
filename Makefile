# The Carbon Ledger — common tasks.   Run `make` to list them.
#
# Dev-machine targets: data, test, dev, build, bundle, run, smoke, deploy-remote, images-bundle.
# Server-side targets (prod-*, ssl, backup) are meant to be run on the VPS in the project directory.

SHELL := bash
COMPOSE := docker compose --env-file .env.prod -f docker-compose.prod.yml
VERSION ?= latest
export VERSION
ifeq ($(OS),Windows_NT)
PYTHON ?= python
else
PYTHON ?= $(shell command -v python3 || command -v python)
endif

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
	bash ./scripts/make-bundle.sh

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
	CHALLENGE=$(or $(CHALLENGE),http) bash ./scripts/deploy-host-nginx.sh

.PHONY: env admin-password new-password backup
env: ## Create .env.prod with generated secrets (DOMAIN=... LETSENCRYPT_EMAIL=... HTTP_PORT=...)
	bash ./scripts/init-env.sh

admin-password: check-env ## Set a new admin password and restart (PASSWORD='...' to choose it)
	bash ./scripts/rotate-admin-password.sh

new-password: admin-password ## Alias of admin-password

backup: ## Copy the uploaded releases out of the container into ./backups/
	@mkdir -p backups
	@d=backups/releases-$$(date +%Y%m%d-%H%M%S); \
	docker cp carbon-ledger:/data $$d && echo "Saved $$d"

# ------------------------------------------------------- checks and deployment

.PHONY: deploy-check deploy-health smoke
deploy-check: ## Pre-flight checks before deploying
	bash ./scripts/deploy-check.sh

deploy-health: ## Health check (HOST=https://ledger.geekliam.space for a remote one)
	@if [ -n "$(HOST)" ]; then REMOTE=1 API_URL=$(HOST) bash ./scripts/health.sh; else bash ./scripts/health.sh; fi

smoke: ## End-to-end API test (API_URL=... ADMIN_PASSWORD=...)
	bash ./scripts/smoke-test.sh

.PHONY: deploy-remote images-bundle load-images docker-test
deploy-remote: ## Push this project to the VPS and deploy it (SSH=root@host SSH_PORT=22)
	bash ./scripts/deploy-remote.sh $(SSH)

images-bundle: ## Build the Docker image here and pack it into dist/ (for servers that cannot build)
	bash ./scripts/build-images.sh

load-images: ## (on the server) load the image bundle
	bash ./scripts/load-images.sh

docker-test: ## Run the built image in a throw-away container and check it end to end
	bash ./scripts/docker-test.sh

# --------------------------------------------------- admin CLI (talks to the API)

.PHONY: admin-status admin-releases admin-activate admin-delete admin-live admin-live-refresh
admin-status: ## Server version and active release (API_URL=... ADMIN_PASSWORD=...)
	bash ./scripts/admin.sh status

admin-releases: ## List releases
	bash ./scripts/admin.sh releases

admin-activate: ## Make a release live / roll back (ID=<release id>)
	bash ./scripts/admin.sh activate $(ID)

admin-delete: ## Delete an inactive release (ID=<release id>)
	bash ./scripts/admin.sh delete $(ID)

admin-live: ## Live-data collector status
	bash ./scripts/admin.sh live

admin-live-refresh: ## Fetch the live sources now
	bash ./scripts/admin.sh live-refresh
