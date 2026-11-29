# Deploy Platform: Step-by-Step Build Plan

A stage-by-stage plan for building the platform, from a first working deployment to webhooks, pipelines, and Kubernetes. Each stage has a goal, tasks, a deliverable, and a "done when" check. Do the stages in order; do not start a stage until the previous one works.

**Stack:** Node.js, Express, BullMQ + Redis, Docker, Cloudflare R2, Postgres, React (Vite + Tailwind), Kubernetes later.

## Roadmap at a Glance

| Phase | Stages | Outcome |
| --- | --- | --- |
| A. Foundation | 0 to 1 | Repo, infra, and a manual deploy working end to end |
| B. Core Platform | 2 to 6 | Queue, database, isolated builds, R2, subdomain serving |
| C. Product | 7 to 9 | Live logs, dashboard, login |
| D. Automation | 10 to 12 | Webhooks, auto-redeploy, env vars, rollbacks, custom domains |
| E. Production | 13 to 16 | Security hardening, observability, Kubernetes, CI/CD |

---

## Phase A: Foundation

### Stage 0: Project Setup

**Goal:** a repo where every service runs locally.

**Tasks**

- Use the existing `deploy-platform` scaffold and run `docker compose up -d postgres redis`.
- Create a Cloudflare R2 bucket and an API token (Object Read and Write); fill `.env`.
- In each service folder run `npm init`, add TypeScript (recommended), ESLint, and Prettier.
- Create a shared config loader (read env vars, fail fast if one is missing).
- Add `GET /healthz` to every service.

**Deliverable:** five services that start and answer `/healthz`.

**Done when:** `docker compose up` brings up Postgres and Redis healthy, and each service responds on its port.

### Stage 1: Manual Deployment (No Queue, No Docker Sandbox)

**Goal:** prove the core idea in the simplest possible way.

**Tasks**

- API: `POST /deploy` accepts a GitHub URL and generates an ID with `nanoid`.
- Clone the repo with `simple-git` into a temp folder.
- Run `npm install && npm run build` using `child_process`.
- Detect the output folder (`dist` for Vite, `build` for CRA).
- Copy the output to a local folder `outputs/<id>/`.
- Request handler: read the subdomain from the `Host` header, serve files from `outputs/<id>/`, and fall back to `index.html` for unknown paths.
- Test with `http://<id>.localhost:3001`.

**Deliverable:** paste a repo URL, get a working local site.

**Done when:** a Vite React app and a CRA app both deploy and load, including a deep link like `/about` after refresh.

> This stage runs untrusted code on your machine. Only test with your own repos until Stage 5.

---

## Phase B: Core Platform

### Stage 2: Cloudflare R2 Storage

**Goal:** replace local disk with object storage.

**Tasks**

- Add the S3 client configured for the R2 endpoint.
- After a build, upload every file under `outputs/<id>/` with the right `Content-Type` (use `mime-types`).
- Set `Cache-Control`: long cache for hashed assets, `no-cache` for `index.html`.
- Request handler: fetch the object from R2 by key `outputs/<id>/<path>` and stream it to the response.
- Handle 404 and the SPA fallback to `index.html`.
- Delete the local temp folder after upload.

**Deliverable:** deployed sites live in R2 and are served from there.

**Done when:** you can delete the local `outputs/` folder and the site still loads.

### Stage 3: Job Queue (BullMQ + Redis)

**Goal:** builds run in the background without blocking the API.

**Tasks**

- Create a `builds` queue in the API; `POST /deploy` now only enqueues and returns `{ id, status: "queued" }`.
- Move clone, build, and upload into the `build-worker` service as a BullMQ Worker.
- Set concurrency (start with 2) and retry policy (for example 2 attempts, exponential backoff).
- Add job timeout handling and a clean failure path.
- Add Bull Board for a quick queue dashboard.

**Deliverable:** API responds instantly; worker processes jobs.

**Done when:** submitting 5 deploys at once returns immediately and the worker processes them two at a time.

### Stage 4: Database (Postgres)

**Goal:** persistent state instead of in-memory guesses.

**Tasks**

- Add Prisma or Drizzle and create migrations.
- Tables:
  - `users` (id, github\_id, email, created\_at)
  - `projects` (id, user\_id, name, repo\_url, branch, build\_command, output\_dir, created\_at)
  - `deployments` (id, project\_id, status, commit\_sha, url, error, started\_at, finished\_at)
  - `env_vars` (id, project\_id, key, encrypted\_value)
- Statuses: `queued`, `building`, `uploading`, `live`, `failed`, `canceled`.
- API writes the row on submit; worker updates status at each step.
- Endpoints: `GET /projects`, `GET /projects/:id/deployments`, `GET /deployments/:id`.

**Deliverable:** deployment history and accurate status.

**Done when:** restarting every service does not lose any deployment record.

### Stage 5: Isolated Builds (Docker Sandbox)

**Goal:** stop running strangers' code on your host. **Do this before letting anyone else use the platform.**

**Tasks**

- Write `infra/docker/build-sandbox/Dockerfile`: Node LTS, git, non-root user, no secrets baked in.
- Worker runs each build with `docker run --rm` and limits: `--memory`, `--cpus`, `--pids-limit`, a hard timeout, and a read-only root filesystem with a writable `/workspace`.
- Restrict networking so builds can reach npm and GitHub but not your internal services.
- Pass only the repo URL, branch, and build env vars into the container. Never pass platform secrets.
- Support multiple Node versions (read `engines` in `package.json` or let users choose).
- Support package managers: npm, yarn, pnpm (detect from the lockfile).
- Auto-detect the framework and output directory, with a manual override in the project settings.

**Deliverable:** every build runs in a throwaway container.

**Done when:** a malicious test repo (a `postinstall` script that tries to read host files or env vars) cannot access anything on the host.

### Stage 6: Subdomain Serving and Routing

**Goal:** production-like URLs.

**Tasks**

- Local: use `*.localhost`. Production: wildcard DNS `*.yourdomain.com` pointing at the request handler.
- Look up the deployment by subdomain; use a short Redis or in-memory cache for the mapping.
- Support readable project subdomains (`my-app.yourdomain.com`) in addition to per-deployment URLs (`my-app-abc123.yourdomain.com`).
- Point the project URL at the latest `live` deployment.
- Add security headers and gzip/brotli compression.
- Return a friendly page for unknown or failed deployments.

**Deliverable:** stable project URLs plus unique per-deployment URLs.

**Done when:** redeploying updates the project URL while old deployment URLs still work.

---

## Phase C: Product

### Stage 7: Live Build Logs

**Goal:** users watch builds happen.

**Tasks**

- Worker streams container stdout and stderr line by line to Redis pub/sub channel `logs:<deployment-id>`.
- Also append logs to a Redis list (or R2 file) so late viewers can replay them.
- `log-streamer` service exposes WebSocket or Server-Sent Events; browser subscribes by deployment ID.
- On completion, save the full log to R2 (`logs/<id>.txt`) and clear the Redis list.
- Mask secrets (env var values) in log output.

**Deliverable:** real-time logs in the browser.

**Done when:** opening the log page mid-build shows previous lines and continues live.

### Stage 8: Dashboard (React)

**Goal:** a usable UI.

**Tasks**

- Pages: Login, Projects list, New Project (repo URL, branch, build settings), Project detail, Deployment detail with logs, Settings (env vars, domains).
- Components: status badge, log viewer with auto-scroll, deployment table, redeploy button, cancel button.
- Data fetching: React Query; polling or WebSocket for status.
- Show the live URL and a "Visit" button on success.
- Empty, loading, and error states on every page.

**Deliverable:** end-to-end flow from the browser only.

**Done when:** a new user can create a project, watch it build, and open the site without using curl.

### Stage 9: Authentication and Ownership

**Goal:** only the owner can see and change a project.

**Tasks**

- GitHub OAuth login (Passport or Octokit); store the user and access token (encrypted).
- Session via HTTP-only cookie or JWT.
- List the user's GitHub repos in the New Project screen; support private repos using the OAuth token.
- Authorization checks on every endpoint (user must own the project).
- Rate limit `POST /deploy` per user and limit concurrent builds per user.

**Deliverable:** multi-user platform.

**Done when:** user A cannot read, deploy, or delete user B's project, verified by tests.

---

## Phase D: Automation (Pipeline and Hooks)

Start this phase only after basic deployment works reliably (Stages 0 to 9).

### Stage 10: GitHub Webhooks and Auto-Deploy

**Goal:** push to GitHub, get a new deployment automatically.

**Tasks**

- Create a GitHub App (preferred) or register repository webhooks with Octokit when a project is created.
- Endpoint `POST /webhooks/github`: verify the `X-Hub-Signature-256` HMAC before doing anything.
- Handle events: `push` (deploy if the branch matches), `pull_request` opened/synchronize (preview deployment), `delete` branch (clean up previews).
- Deduplicate deliveries using `X-GitHub-Delivery`.
- Cancel an older queued or building deployment when a newer commit arrives on the same branch.
- Store the commit SHA, author, and message on each deployment.
- Report status back to GitHub using the Commit Status or Checks API.
- Post the preview URL as a PR comment.

**Deliverable:** git-push deployments and PR previews.

**Done when:** pushing to `main` updates production and opening a PR creates a unique preview URL, with a status check on the PR.

### Stage 11: Environment Variables and Build Settings

**Goal:** real apps need config.

**Tasks**

- Dashboard UI to add, edit, and delete variables per project, with scopes: production, preview.
- Encrypt values at rest (AES-GCM with a key from a secret, or a KMS).
- Inject at build time as environment variables. Remind users that React bakes `VITE_*` and `REACT_APP_*` values into public JavaScript, so secrets must not go there.
- Custom build command, install command, output directory, root directory (for monorepos), and Node version.

**Deliverable:** configurable builds.

**Done when:** an app reading `import.meta.env.VITE_API_URL` shows different values in production and preview.

### Stage 12: Rollbacks, Build Cache, and Custom Domains

**Goal:** polish features users expect.

**Tasks**

- **Instant rollback:** because every deployment is immutable in R2, rollback is just repointing the project URL to an older deployment ID.
- **Build cache:** cache `node_modules` or the package manager store keyed by the lockfile hash (store in R2 or a volume) to speed up builds.
- **Custom domains:** user adds `www.theirsite.com`; show the DNS record to create; verify via DNS lookup; issue TLS (Cloudflare for SaaS, or cert-manager with HTTP-01 per domain).
- **Cleanup job:** scheduled task that deletes old deployments and logs beyond a retention limit.
- **Deployment protection:** optional password or auth for preview URLs.

**Deliverable:** production-grade project management features.

**Done when:** you can roll back in one click and a custom domain serves a project over HTTPS.

---

## Phase E: Production

### Stage 13: Security Hardening

**Tasks**

- Validate repo URLs (only `https://github.com/...`) and reject anything else.
- Prevent SSRF and path traversal in the request handler (normalize paths, never allow `..`).
- Build isolation review: no Docker socket in untrusted containers, drop capabilities, seccomp, non-root.
- Enforce per-build limits: CPU, memory, disk, time, log size, output size, and file count.
- Secrets only from environment or a secret manager; never log them.
- Abuse controls: ban list, rate limits, quotas per user, and a way to take a site down.
- Dependency scanning and image scanning in CI.

**Done when:** you have a written threat checklist and a test for each item.

### Stage 14: Observability and Reliability

**Tasks**

- Structured JSON logging with a request/deployment ID (pino).
- Metrics (Prometheus): queue depth, build duration, build failure rate, request latency, R2 errors.
- Dashboards in Grafana and alerts: queue stuck, failure spike, disk or memory pressure.
- Error tracking (Sentry).
- Graceful shutdown: workers finish or requeue the current job on SIGTERM.
- Stalled job handling and idempotent workers (re-running a job must be safe).
- Backups: Postgres automated backups; R2 versioning if needed.

**Done when:** you can see a failing build rate and queue depth on a dashboard, and an alert fires in a test.

### Stage 15: Kubernetes Migration

Manifests already exist in `infra/k8s/`.

**Tasks**

1. Build and push images for all services to a registry (GHCR).
2. Create a local cluster (kind, k3d, or minikube) and apply the manifests with `kubectl apply -k .`.
3. Add `/healthz` readiness and liveness probes to every service.
4. Change the build worker to create **Kubernetes Jobs** in the `deploy-builds` namespace instead of calling Docker (use `build-job-template.yaml`).
5. Stream Job pod logs to Redis (watch the pod, follow its logs).
6. Install ingress-nginx, cert-manager, and metrics-server; configure wildcard TLS via DNS-01.
7. Move to a managed cluster (for example GKE, EKS, DigitalOcean, or Hetzner with k3s).
8. Move Postgres and Redis to managed services for production.
9. Add autoscaling: HPAs for API and request handler, KEDA for build workers on queue depth.
10. Verify network policies block build pods from reaching internal services.

**Done when:** a deployment works end to end on the cluster, and a malicious build cannot reach Redis, Postgres, or the metadata endpoint.

### Stage 16: CI/CD for the Platform Itself

**Tasks**

- GitHub Actions: lint, test, build images, push to registry on merge.
- Environments: dev, staging, production.
- Deploy with Helm, Kustomize, or Argo CD (GitOps).
- Database migrations run as a pre-deploy step.
- Smoke test after each release (deploy a sample app and load it).

**Done when:** merging to `main` updates staging automatically, and production is a manual promotion.

---

## Testing Checklist (Every Stage)

- Unit tests for URL parsing, framework detection, path handling, and webhook signature verification.
- Integration tests with a real Redis and Postgres (Docker Compose or Testcontainers).
- End-to-end test: deploy a sample Vite app and a sample CRA app, then fetch the page.
- Failure tests: bad repo URL, build error, timeout, out-of-memory, huge output.
- Security tests: malicious `postinstall`, path traversal, forged webhook.

## Sample Test Repos to Prepare

1. Minimal Vite + React app
2. Create React App project
3. React Router app with deep links
4. App that fails to build
5. App with an infinite build loop (timeout test)
6. App with a malicious `postinstall` (isolation test)
7. Monorepo with the app in a subfolder
8. App using env vars at build time

## Suggested Timeline

| Weeks | Stages |
| --- | --- |
| 1 | 0, 1 |
| 2 | 2, 3, 4 |
| 3 | 5, 6 |
| 4 | 7, 8 |
| 5 | 9, 10 |
| 6 | 11, 12 |
| 7 to 8 | 13, 14, 15, 16 |

These are rough solo-developer estimates; adjust to your pace.

## Common Pitfalls

- Skipping build isolation "just for now" and then forgetting.
- Not setting correct `Content-Type` and cache headers on R2 uploads.
- Forgetting the SPA fallback, so deep links return 404.
- Letting one build starve the machine; always set limits.
- Trusting webhook payloads without verifying the signature.
- Putting secrets in `VITE_*` variables, which become public.
- Making workers non-idempotent, so a retry causes duplicate or broken deployments.
