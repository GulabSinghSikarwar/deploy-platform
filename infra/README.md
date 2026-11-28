# infra

```
infra/
  docker/
    build-sandbox/          Image for isolated user builds
  k8s/
    base/                   Environment-agnostic manifests, one folder per concern
      namespaces/           deploy-platform + deploy-builds
      config/               ConfigMap (+ secret.example.yaml, applied separately)
      data/                 postgres/, redis/ (StatefulSet + Service)
      apps/                 api/, build-worker/, request-handler/, log-streamer/, dashboard/
      build/                RBAC, quotas, network isolation, job-template.yaml (reference)
      networking/           Ingress (platform + wildcard user sites), platform NetworkPolicy
      autoscaling/          HPAs
    overlays/
      dev/                  Local cluster: 1 replica, *.localtest.me, no TLS
      prod/                 Real domain, TLS, pinned image tags
    optional/               Add-ons applied only if you use them
      cert-manager/         ClusterIssuers (HTTP-01 + wildcard DNS-01 via Cloudflare)
      keda/                 Build-worker autoscaling on queue depth
```
