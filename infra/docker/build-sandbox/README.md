# build-sandbox

Image used to build untrusted user projects (Docker locally, Kubernetes Jobs later).

Requirements for the Dockerfile you add here:
- Node LTS + git, plus npm/yarn/pnpm
- Runs as non-root (UID 1000)
- No platform secrets baked in
- Entry script: clone REPO_URL -> install -> build -> print the output dir
