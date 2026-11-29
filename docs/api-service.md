# API Service Documentation (Stage 1 & Stage 2 Roadmap)

The API service (`services/api`) is the control plane for the deploy platform. It validates incoming deployment requests, runs the Stage 1 clone-and-build pipeline, tracks deployment status, and exposes HTTP endpoints for clients and probes.

---

## 1. Current State: Stage 1 (Manual Deployment)

In Stage 1, the entire deployment pipeline runs inside the API process using in-memory state and local disk output (`outputs/<id>/`).

### Architecture & Module Layout

```text
services/api/
  .env                  # Optional Stage 1 overrides (defaults work without it)
  package.json          # ESM ("type": "module"), scripts: dev, build, start, typecheck, test
  tsconfig.json         # Strict TypeScript (nodenext) -> dist/
  src/
    index.ts            # Express app, routes, X-Request-Id tracking, request logging, error middleware
    config.ts           # Loads optional .env, validates env vars, builds deployment URLs
    validate.ts         # GitHub HTTPS URL allowlist & safe git branch validation
    store.ts            # In-memory Map store + 8-char nanoid generation + concurrency slot counter
    git.ts              # Shallow git clone (--depth 1) via simple-git with non-interactive prompt guard
    detect.ts           # Package manager detection, package.json & build script checks, output dir detection
    build.ts            # child_process.spawn runner, NODE_ENV stripping, process-group timeout kill
    deploy.ts           # Background pipeline orchestration, atomic publish to outputs/<id>/, cleanup
    logger.ts           # Structured logger (pretty/json, debug/info/warn/error/silent, child loggers)
    types/cors.d.ts     # TypeScript declaration for cors
  test/
    validate.test.ts    # URL, branch, and config validation tests
    detect-build.test.ts# Package manager, output dir, package.json, NODE_ENV, timeout tests
    logger.test.ts      # Log level filtering, pretty/json formatting, log config tests
    api-and-pipeline.test.ts # HTTP contract, 429 concurrency limit, and local git E2E pipeline tests
```

### What Stage 1 Does

When `POST /deploy` is called:

1. **Validate input** (`src/validate.ts`):
   - `repoUrl` must strictly match `https://github.com/<owner>/<repo>[.git]` (no `file://`, `http://`, `ssh://`, credentials, query strings, fragments, or non-GitHub hosts).
   - `branch` (optional) must be a safe git ref name (no leading `-`, `..`, `//`, `@{`, whitespace, or `.lock` suffix) to prevent git argument injection.
2. **Enforce Stage 1 concurrency limit** (`src/store.ts`):
   - Atomically acquires a build slot up to `MAX_CONCURRENT_BUILDS` (default `1`). If saturated, responds with `429 too_many_builds`.
3. **Create record & respond immediately** (`src/index.ts`, `src/store.ts`):
   - Generates an 8-character lowercase alphanumeric ID via `nanoid` (safe for subdomains).
   - Computes the target URL (`http://<id>.<BASE_DOMAIN>:<REQUEST_HANDLER_PORT>`, e.g. `http://k3x9a2bz.localhost:3001`).
   - Saves the deployment in memory (`status: "building"`, `step: "cloning"`) and returns `202 Accepted` without waiting for the build.
4. **Run the background pipeline** (`src/deploy.ts`):
   - **`cloning`** (`src/git.ts`): shallow-clones (`--depth 1`) into `repos/<id>` with `GIT_TERMINAL_PROMPT=0` so private/missing repos fail fast.
   - **`installing`** (`src/detect.ts`, `src/build.ts`): parses `package.json`, detects `pnpm-lock.yaml` → `pnpm`, `yarn.lock` → `yarn`, otherwise `npm`, and runs `<pm> install` via `spawn` with `NODE_ENV` removed so `devDependencies` (such as Vite or `react-scripts`) are installed.
   - **`building`** (`src/detect.ts`, `src/build.ts`): verifies `scripts.build` exists in `package.json` and runs `<pm> run build` via `spawn` with arguments passed as an array. Enforces `BUILD_TIMEOUT_SECONDS` across the pipeline by killing the POSIX process group (`SIGTERM`, then `SIGKILL` after 5s).
   - **`publishing`** (`src/detect.ts`, `src/deploy.ts`): locates the first existing build directory among `dist`, `build`, and `out`, then copies it via a temporary staging folder into `outputs/<id>/` so re-runs overwrite safely.
   - **`done` / `failed`**: marks status `live` (`step: "done"`, sets `finishedAt`) or `failed` (`url: null`, stores human-readable `error`, preserves the failing `step`).
   - **Cleanup (`finally`)**: always deletes `repos/<id>` and releases the build slot.

### How Immediate Response + Live Phase Updates Work

`POST /deploy` returns immediately while the build progresses across phases via **fire-and-forget async execution** over a shared **in-memory store** (`DeploymentStore`):

1. **Synchronous record creation (`src/index.ts`, `src/store.ts`):** `POST /deploy` calls `store.create(...)` to insert `{ status: "building", step: "cloning", ... }` into the in-memory `Map`.
2. **Non-awaited pipeline launch (`src/index.ts`):** `runPipeline(...)` is invoked **without `await`** (`void runPipeline(...).catch(...)`). Because an `async` function only runs synchronously up to its first `await` (`await deps.cloneRepo(...)`), control returns immediately to Express, which sends `202 Accepted` in milliseconds.
3. **Background phase progression (`src/deploy.ts`):** `cloneRepo` (`simple-git`), `installDependencies`/`runBuild` (`child_process.spawn`), and `publishOutput` (`fs/promises`) all execute asynchronously on Node's event loop / child processes without blocking HTTP requests. Between each `await`, `runDeployPipeline` calls `store.update(id, { step: ... })` (`cloning` → `installing` → `building` → `publishing` → `done` / `failed`).
4. **Client polling (`src/index.ts`, `src/store.ts`):** Each `GET /deployments/:id` reads `store.get(id)` from the same `Map`, returning the latest `status` and `step` snapshot written by the background pipeline.

> In **Stages 3–4**, this same contract splits across processes: `POST /deploy` writes `"queued"` to Postgres and enqueues a BullMQ job on Redis, while `services/build-worker` runs the pipeline and updates Postgres as each phase progresses.

### Observability & Logging (`src/logger.ts`)

- Every HTTP request gets an `X-Request-Id` header (forwarded if valid, otherwise generated UUID) and logs method, path, status code, duration (`durationMs`), and `deploymentId`.
- Every deployment logs `deploy.started`, per-step `deploy.step` / `deploy.step.done` timings, `deploy.live`, and `deploy.failed` (including the last 10 output lines on non-zero `install`/`build` exits).
- Setting `LOG_LEVEL=debug` streams every `stdout`/`stderr` line from `install` and `build`; `LOG_FORMAT=json` switches output to single-line JSON.

### Stage 1 HTTP Endpoints

| Endpoint | Success | Error Responses |
|---|---|---|
| `GET /healthz` | `200 { "status": "ok" }` | — |
| `POST /deploy` | `202 { "id", "status": "building", "url" }` | `400 invalid_repo_url`, `400 invalid_branch`, `400 invalid_json`, `429 too_many_builds`, `500 internal_error` |
| `GET /deployments/:id` | `200` full deployment record | `404 not_found` |

### Configuration (`src/config.ts`)

All variables have Stage 1 defaults and are validated on startup (invalid values fail fast):

| Variable | Default | Purpose |
|---|---|---|
| `API_PORT` | `3000` | HTTP server port |
| `BASE_DOMAIN` | `localhost` | Base domain for deployment URLs |
| `REQUEST_HANDLER_PORT` | `3001` | Port appended to non-80/443 deployment URLs |
| `OUTPUTS_DIR` | `./outputs` | Local directory for published builds |
| `REPOS_DIR` | `./repos` | Temporary directory for cloned repos |
| `BUILD_TIMEOUT_SECONDS` | `600` | Pipeline timeout in seconds |
| `MAX_CONCURRENT_BUILDS` | `1` | Stage 1 concurrent build cap |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`, or `silent` |
| `LOG_FORMAT` | `pretty` | `pretty` or `json` |

### Running & Testing

```bash
cd services/api
npm run typecheck   # tsc --noEmit
npm test            # tsx --test test/*.test.ts (12 unit + E2E tests)
npm run dev         # tsx watch src/index.ts
```

### Known Stage 1 Limitations

- Deployment records are stored in an in-memory `Map` and are lost on restart.
- Builds run inside the API process on the host (no queue, no Docker isolation) — only deploy trusted repos until Stage 5.
- Built sites are stored on local disk (`outputs/<id>/`), tying serving to the same machine.
- No authentication, rate limiting per user, or project management endpoints yet.

---

## 2. What's Next: Stage 2 (Cloudflare R2 Storage)

The next step in [Deploy Platform Step-by-Step Build Plan.md](file:///home/gulab/devlopment/senior-dev-proj/deploy-platform/Deploy%20Platform%20Step-by-Step%20Build%20Plan.md) is **Stage 2: Cloudflare R2 Storage**.

**Goal:** Replace local `outputs/<id>/` disk storage with S3-compatible object storage in Cloudflare R2 so built sites are durable and `services/request-handler` can serve deployments without sharing a local filesystem with the builder.

### What Needs to Be Implemented in `services/api` for Stage 2

1. **Dependencies**
   - Install `@aws-sdk/client-s3` (R2 S3-compatible API client).
   - Install `mime-types` (and `@types/mime-types`) to determine `Content-Type` per file.

2. **Configuration (`src/config.ts`)**
   - Load and validate the R2 environment variables already defined in [.env.example](file:///home/gulab/devlopment/senior-dev-proj/deploy-platform/.env.example):
     - `R2_ACCOUNT_ID`
     - `R2_ACCESS_KEY_ID`
     - `R2_SECRET_ACCESS_KEY`
     - `R2_BUCKET`
   - Construct the R2 S3 endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`.
   - Fail fast at startup if any required R2 credential is missing.

3. **R2 Upload Module (e.g. `src/storage.ts`)**
   - Create an `S3Client` configured with `region: 'auto'`, the R2 endpoint, and static access key/secret credentials.
   - Implement `uploadDirectoryToR2(localOutputDir, deploymentId)`:
     - Recursively walk `localOutputDir` (`dist`, `build`, or `out`).
     - Upload each file to key `outputs/<id>/<relative-posix-path>` (normalizing Windows backslashes to `/`).
     - Set `ContentType` using `mime-types` (falling back to `application/octet-stream` if unknown).
     - Set `CacheControl`:
       - `no-cache` (or `public, max-age=0, must-revalidate`) for `index.html` (and root non-hashed files) so new deploys take effect immediately.
       - Long immutable cache (e.g. `public, max-age=31536000, immutable`) for hashed static assets (such as Vite `assets/*` or CRA `static/*` bundles).
   - Upload with bounded concurrency (e.g. 10–20 files in flight) and clean error reporting if any upload fails.

4. **Pipeline Updates (`src/deploy.ts`)**
   - Replace `publishOutput(...)` (local copy to `outputs/<id>/`) with R2 upload.
   - Update deployment status during the upload phase to `status: 'uploading'` (already part of `DeploymentStatus` in `src/store.ts`) before transitioning to `status: 'live'`, `step: 'done'`.
   - Ensure no local `outputs/<id>/` directory is left behind after upload (and `repos/<id>/` is still removed in `finally`).

5. **Tests**
   - Unit tests for relative key normalization (`outputs/<id>/...`), `Content-Type` resolution, and `Cache-Control` rules (`index.html` vs hashed assets).
   - Pipeline integration test with a mocked S3/R2 uploader verifying `uploading` -> `live` state transitions, uploaded keys/headers, and cleanup.

### Paired Work in `services/request-handler` (Stage 2)

To complete the Stage 2 "done when" check (deleting local `outputs/` still serves the site):

- Implement `services/request-handler` (port `3001`) to parse `<id>` from the `Host` header (`<id>.localhost:3001`), fetch `outputs/<id>/<path>` from R2, stream it with its `Content-Type` and `Cache-Control` headers, and fall back to `outputs/<id>/index.html` on `404` / unknown SPA routes.

---

## 3. Roadmap After Stage 2

Once Stage 2 works end to end, `services/api` evolves as follows while keeping `POST /deploy` and `GET /deployments/:id` compatible:

- **Stage 3 (Job Queue — BullMQ + Redis):** Move `deploy.ts`, `git.ts`, `detect.ts`, `build.ts`, and R2 upload into `services/build-worker`; `POST /deploy` only enqueues a job and returns `202 { id, status: "queued" }`.
- **Stage 4 (Database — Postgres):** Replace the in-memory `DeploymentStore` in `src/store.ts` with Postgres (`users`, `projects`, `deployments`, `env_vars`) and add `GET /projects` and `GET /projects/:id/deployments`.
- **Stage 5 (Docker Sandbox):** Run untrusted installs/builds inside throwaway resource-limited Docker containers in `build-worker`.
