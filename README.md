# Deploy Platform

Vercel-style platform: Git repo -> isolated build -> Cloudflare R2 -> served on a subdomain.

## Structure

- `services/dashboard`        React UI
- `services/api`              REST API, enqueues build jobs
- `services/build-worker`     Clones and builds projects, uploads to R2
- `services/request-handler`  Serves files from R2 by subdomain
- `services/log-streamer`     Streams build logs (Redis pub/sub -> WebSocket/SSE)
- `infra/docker`              Shared Dockerfiles (e.g. build sandbox image)
- `infra/k8s`                 Kubernetes manifests (later)
- `docs`                      Notes and design docs

## Quick start

```bash
cp .env.example .env      # fill in your R2 credentials
docker compose up -d postgres redis
```

Uncomment each app service in `docker-compose.yml` as you add its Dockerfile.

## Roadmap

1. Local flow: clone -> build -> upload to R2 -> serve by subdomain
2. Postgres models and deployment status
3. Live logs
4. Dashboard and GitHub OAuth
5. Webhooks, env vars
6. Kubernetes migration (`infra/k8s`)
