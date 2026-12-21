# Deployment guide

Two targets share one codebase: **GitHub Pages** (static, no admin tab) and **your own server** (Docker container behind the host's nginx, with the admin tab for checksum-verified updates).

## A. GitHub Pages

Pages is built as a single page (`VITE_SINGLE_PAGE=true`): phases open as `#/phase/N` inside `index.html`. The server build (sections B and C) has one page per phase.

1. Push the repository to GitHub and make it public.
2. *Settings → Pages → Build and deployment → Source: GitHub Actions*.
3. Every push to `main` runs `.github/workflows/pages.yml`, which builds `web/` with a relative base path (so `https://abolfazlkeshavarz.github.io/co2-story/` works) and publishes `web/dist`.

The Admin link is hidden automatically on Pages because `/api/status` does not exist there.

## B. Own VPS and domain (Docker)

Prerequisites: Ubuntu/Debian VPS, an A record for your domain pointing to it, SSH access.

```bash
# from your machine, in the project root (Git Bash on Windows works)
DOMAIN=ledger.geekliam.space LETSENCRYPT_EMAIL=you@example.com \
  ./scripts/deploy-remote.sh root@YOUR_VPS_IP            # add -p PORT for a non-standard SSH port
```

What happens (see the header of each script):

1. The project is copied to `/opt/carbon-ledger` (never overwrites the server's `.env.prod` or data).
2. `scripts/bootstrap-vps.sh` installs Docker, creates `.env.prod` with a generated admin password and session secret, builds the image, starts the container on `127.0.0.1:<free port>`.
3. `scripts/deploy-host-nginx.sh` installs nginx + certbot if missing, obtains a Let's Encrypt certificate, writes this project's vhost only, and reloads nginx. Other projects on the same server are untouched.

The generated admin password is printed once and stored in `/opt/carbon-ledger/.env.prod`.

If the server cannot build (small VPS, restricted registry access): build the image on your machine with `make images-bundle`, copy `dist/carbon-ledger-image.tar.gz` to the server, run `make load-images`; the bootstrap detects the loaded image and skips the build.

Useful commands on the server: `make prod-logs`, `make prod-restart`, `make admin-password`, `make backup`, `make deploy-health`.

Other helpers (run `make` for the full list):

| Command | What it does |
|---|---|
| `make env` | Create `.env.prod` with generated secrets (`DOMAIN=… LETSENCRYPT_EMAIL=… HTTP_PORT=…`). Never overwrites. |
| `make admin-password` | New admin password (`PASSWORD='…'` to choose it); restarts the server only if it is running. |
| `make admin-releases`, `make admin-activate ID=…`, `make admin-delete ID=…` | List, roll back to, or delete releases from the command line (production image has no shell, so this talks to the admin API). |
| `make admin-live`, `make admin-live-refresh` | Live-data collector status, and fetch the sources now. |
| `make docker-test` | Run the built image in a throw-away container and check health, headers, live collection, admin login. |

The admin commands use `API_URL` and `ADMIN_PASSWORD` (default: `.env.prod`, or the dev server on :8080 with `devpassword`).
On Windows, `make` needs Git Bash installed; the Makefile calls `bash` itself.

## C. Updating the running site (no SSH needed)

1. Create a release: `git tag v1.1.0 && git push origin v1.1.0`.
2. The *Release* workflow attaches to the GitHub release:
   - `carbon-ledger-site-1.1.0.tar.gz` – the built website
   - `carbon-ledger-site-1.1.0.tar.gz.sha256` – its checksum (`sha256sum` format)
   - `carbon-ledger-image-1.1.0.tar.gz` – the Docker image (for `docker load`)
   - `SHA256SUMS` – checksums of all of the above
3. Open `https://ledger.geekliam.space/#/admin`, sign in, choose the `.tar.gz`, paste the SHA-256 (or load the `.sha256` file) and press **Verify and deploy**.

### What the server checks

| Step | Behaviour |
|---|---|
| Authentication | Password from `.env.prod`; signed, HTTP-only, `SameSite=Strict` session cookie (8 h); 5 failed logins per 15 min per IP are throttled (429). |
| CSRF | State-changing requests must come from the same origin. |
| Checksum | The upload is streamed to disk while the server computes its SHA-256, then compared in constant time with the value you supplied. On a mismatch the file is deleted and nothing is extracted (HTTP 422 with both hashes). A missing checksum is refused. |
| Archive safety | Only regular files and directories; absolute paths, `..`, symlinks, hard links and devices are rejected; limits on file count and unpacked size; `index.html` must exist. |
| Switching | The new release is unpacked into its own directory and made live by one atomic file rename, so visitors never see a half-installed site. |
| Rollback | The newest five releases are kept; *Activate* on an older one is an instant rollback; the live one cannot be deleted. |

Release bundles are the *website only*. Changes to the Go server or Dockerfile need a new image (`make deploy-remote`).

## D. Checking a deployment

```bash
make deploy-health HOST=https://ledger.geekliam.space
API_URL=https://ledger.geekliam.space ADMIN_PASSWORD=... make smoke   # never installs a release
```
