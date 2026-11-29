import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ExternalLink,
  RefreshCw,
  Settings,
  GitBranch,
  Clock,
} from 'lucide-react'
import { projectsApi } from '../api/projects'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/Button'
import { formatRelative, formatDate, shortSha } from '../lib/utils'

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>()
  const queryClient = useQueryClient()

  const { data: project, isLoading } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId!),
    enabled: !!projectId,
  })

  const { data: deployments, isLoading: loadingDeps } = useQuery({
    queryKey: ['deployments', projectId],
    queryFn: () => projectsApi.deployments(projectId!),
    enabled: !!projectId,
    refetchInterval: 5_000,
  })

  const deployMutation = useMutation({
    mutationFn: () => projectsApi.deploy(projectId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deployments', projectId] })
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
    },
  })

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="h-8 w-48 animate-pulse rounded bg-surface" />
        <div className="mt-6 h-40 animate-pulse rounded-lg bg-surface" />
      </div>
    )
  }

  if (!project) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 text-center text-muted">
        Project not found
      </div>
    )
  }

  const latest = deployments?.[0] ?? project.latest_deployment

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link
        to="/"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" />
        Projects
      </Link>

      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{project.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            <span className="flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5" />
              {project.repo_url.replace('https://github.com/', '')}
            </span>
            <span>{project.branch}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {latest?.status === 'live' && latest.url && (
            <a href={latest.url} target="_blank" rel="noopener noreferrer">
              <Button variant="secondary" size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                Visit
              </Button>
            </a>
          )}
          <Button
            size="sm"
            onClick={() => deployMutation.mutate()}
            loading={deployMutation.isPending}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Redeploy
          </Button>
          <Link to={`/projects/${project.id}/settings`}>
            <Button variant="ghost" size="sm">
              <Settings className="h-3.5 w-3.5" />
              Settings
            </Button>
          </Link>
        </div>
      </div>

      {latest && (
        <div className="mb-8 rounded-xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <StatusBadge status={latest.status} />
              <span className="text-sm text-muted">Latest deployment</span>
            </div>
            <Link
              to={`/projects/${project.id}/deployments/${latest.id}`}
              className="text-sm text-accent hover:underline"
            >
              View details →
            </Link>
          </div>
          {latest.url && (
            <a
              href={latest.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 block truncate font-mono text-sm text-accent hover:underline"
            >
              {latest.url}
            </a>
          )}
          {latest.error && (
            <p className="mt-3 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
              {latest.error}
            </p>
          )}
        </div>
      )}

      <h2 className="mb-4 text-sm font-medium text-muted">Deployment history</h2>

      {loadingDeps && (
        <div className="space-y-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-surface" />
          ))}
        </div>
      )}

      {deployments && deployments.length === 0 && (
        <p className="text-sm text-muted">No deployments yet.</p>
      )}

      {deployments && deployments.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-2 text-xs text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Commit</th>
                <th className="hidden px-4 py-3 font-medium sm:table-cell">Created</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {deployments.map((d) => (
                <tr key={d.id} className="bg-surface transition-colors hover:bg-surface-2">
                  <td className="px-4 py-3">
                    <StatusBadge status={d.status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-mono text-xs">{shortSha(d.commit_sha)}</div>
                    {d.commit_message && (
                      <div className="mt-0.5 max-w-xs truncate text-xs text-muted">
                        {d.commit_message}
                      </div>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 text-xs text-muted sm:table-cell">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatRelative(d.created_at)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/projects/${project.id}/deployments/${d.id}`}
                      className="text-xs text-accent hover:underline"
                    >
                      Logs
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
