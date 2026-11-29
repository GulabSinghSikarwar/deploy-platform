import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ArrowLeft, ExternalLink, XCircle } from 'lucide-react'
import { projectsApi } from '../api/projects'
import { StatusBadge } from '../components/StatusBadge'
import { LogViewer } from '../components/LogViewer'
import { Button } from '../components/Button'
import { formatDate, shortSha } from '../lib/utils'

const ACTIVE = new Set(['queued', 'building', 'uploading'])

export function DeploymentDetailPage() {
  const { projectId, deploymentId } = useParams<{
    projectId: string
    deploymentId: string
  }>()
  const queryClient = useQueryClient()
  const [logLines, setLogLines] = useState<string[]>([])

  const { data: deployment, isLoading } = useQuery({
    queryKey: ['deployment', deploymentId],
    queryFn: () => projectsApi.getDeployment(deploymentId!),
    enabled: !!deploymentId,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status && ACTIVE.has(status) ? 3000 : false
    },
  })

  // Simulated / real log streaming via SSE or polling
  useEffect(() => {
    if (!deploymentId) return
    const isLive = deployment && ACTIVE.has(deployment.status)

    // Try EventSource for live logs (log-streamer service)
    const base = import.meta.env.VITE_LOGS_URL ?? '/api'
    let es: EventSource | null = null

    try {
      es = new EventSource(`${base}/logs/${deploymentId}`)
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data)
          if (data.line) setLogLines((prev) => [...prev, data.line])
          if (data.history && Array.isArray(data.history)) {
            setLogLines(data.history)
          }
        } catch {
          setLogLines((prev) => [...prev, ev.data])
        }
      }
      es.onerror = () => {
        // Fallback: keep existing lines; polling of deployment still runs
      }
    } catch {
      // EventSource not available
    }

    // Seed with a placeholder when building
    if (isLive && logLines.length === 0) {
      setLogLines(['Connecting to build logs…'])
    }

    return () => {
      es?.close()
    }
  }, [deploymentId, deployment?.status])

  const cancelMutation = useMutation({
    mutationFn: () => projectsApi.cancelDeployment(deploymentId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deployment', deploymentId] })
    },
  })

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="h-8 w-48 animate-pulse rounded bg-surface" />
      </div>
    )
  }

  if (!deployment) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 text-center text-muted">
        Deployment not found
      </div>
    )
  }

  const isActive = ACTIVE.has(deployment.status)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link
        to={`/projects/${projectId}`}
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to project
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold tracking-tight">Deployment</h1>
            <StatusBadge status={deployment.status} />
          </div>
          <div className="mt-2 space-y-1 text-sm text-muted">
            {deployment.commit_sha && (
              <div>
                Commit <span className="font-mono text-fg">{shortSha(deployment.commit_sha)}</span>
                {deployment.commit_message && ` — ${deployment.commit_message}`}
              </div>
            )}
            <div>Started {formatDate(deployment.started_at ?? deployment.created_at)}</div>
            {deployment.finished_at && <div>Finished {formatDate(deployment.finished_at)}</div>}
          </div>
        </div>
        <div className="flex gap-2">
          {deployment.status === 'live' && deployment.url && (
            <a href={deployment.url} target="_blank" rel="noopener noreferrer">
              <Button variant="secondary" size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                Visit site
              </Button>
            </a>
          )}
          {isActive && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => cancelMutation.mutate()}
              loading={cancelMutation.isPending}
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel
            </Button>
          )}
        </div>
      </div>

      {deployment.error && (
        <div className="mb-6 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {deployment.error}
        </div>
      )}

      {deployment.url && (
        <div className="mb-6 rounded-lg border border-border bg-surface px-4 py-3">
          <div className="text-xs text-muted">Live URL</div>
          <a
            href={deployment.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 block truncate font-mono text-sm text-accent hover:underline"
          >
            {deployment.url}
          </a>
        </div>
      )}

      <h2 className="mb-3 text-sm font-medium text-muted">Build logs</h2>
      <LogViewer lines={logLines} isLive={isActive} className="h-[480px]" />
    </div>
  )
}
