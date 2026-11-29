# Deploy Platform — Dashboard

React + TypeScript + Vite + Tailwind frontend for the Deploy Platform.

## Stack

- React 19 + TypeScript
- Vite 6
- Tailwind CSS 4
- React Router 7
- TanStack Query
- Lucide icons

## Pages

| Route | Description |
| --- | --- |
| `/login` | GitHub OAuth login |
| `/` | Projects list |
| `/new` | Create project |
| `/projects/:id` | Project detail + deployment history |
| `/projects/:id/deployments/:depId` | Deployment detail + live logs |
| `/projects/:id/settings` | Env vars & settings |

## Development

```bash
cp .env.example .env   # optional
npm install
npm run dev            # http://localhost:5173
```

API requests are proxied to `http://localhost:3000` (see `vite.config.ts`).

Environment variables:

- `VITE_API_URL` — API base (default `/api`)
- `VITE_LOGS_URL` — log streamer base for SSE (default `/api`)

## Build

```bash
npm run build
npm run preview
```

## Structure

```
src/
  api/          # HTTP client + endpoints
  components/   # Layout, StatusBadge, LogViewer, Button, Input, EmptyState
  pages/        # Route-level pages
  types/        # Shared TypeScript types
  lib/          # utils (cn, date, status colors)
```
