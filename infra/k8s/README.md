# Kubernetes manifests

Layout: `base/` (shared) + `overlays/<env>/` (per-environment changes). Always apply an overlay, not base.

## Prerequisites
ingress-nginx, metrics-server, a NetworkPolicy-capable CNI (Calico/Cilium).
For prod also: cert-manager (apply `optional/cert-manager/...` after editing). KEDA is optional.

## Deploy (dev)
```bash
kubectl apply -f base/namespaces/namespaces.yaml
cp base/config/secret.example.yaml base/config/secret.yaml   # edit; git-ignored
kubectl apply -f base/config/secret.yaml
kubectl apply -k overlays/dev
kubectl -n deploy-platform get pods
```

## Deploy (prod)
Edit `overlays/prod/kustomization.yaml` (domain, registry tags), then `kubectl apply -k overlays/prod`.

## Preview rendered YAML
`kubectl kustomize overlays/dev`

## Notes
- `base/build/job-template.yaml` is a reference the build worker uses from code; it is not applied.
- Secrets are applied separately and never committed.
- Each service must expose `GET /healthz`.
- The `deploy-builds` namespace enforces Pod Security `restricted`; the build image must run non-root.
