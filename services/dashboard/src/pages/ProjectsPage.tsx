import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FolderGit2, Plus, ExternalLink } from 'lucide-react'
import { projectsApi } from '../api/projects'
import { StatusBadge } from '../components/StatusBadge'
import { EmptyState } from '../components/EmptyState'
import { Button } from '../components/Button'
import { formatRelative, shortSha } from '../lib/utils'

export function ProjectsPage() {
  const { data: projects, isLoading, error } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
    refetchInterval: 10_000,
  })

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-muted">Your deployed applications</p>
        </div>
        <Link to="/new">
          <Button>
            <Plus className="h-4 w-4" />
            New Project
          </Button>
        </Link>
      </div>

      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-lg border border-border bg-surface" />
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {(error as Error).message}
        </div>
      )}

      {!isLoading && !error && projects?.length === 0 && (
        <EmptyState
          icon={<FolderGit2 className="h-10 w-10" />}
          title="No projects yet"
          description="Connect a GitHub repository to deploy your first site."
          action={
            <Link to="/new">
              <Button>
                <Plus className="h-4 w-4" />
                Create Project
              </Button>
            </Link>
          }
        />
      )}

      {projects && projects.length > 0 && (
        <div className="space-y-2">
          {projects.map((project) => {
            const dep = project.latest_deployment
            return (
              <Link
                key={project.id}
                to={`/projects/${project.id}`}
                className="group flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-4 transition-colors hover:border-zinc-600 hover:bg-surface-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <h2 className="truncate font-medium group-hover:text-accent">{project.name}</h2>
                    {dep && <StatusBadge status={dep.status} />}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span className="truncate">{project.repo_url.replace('https://github.com/', '')}</span>
                    <span>·</span>
                    <span>{project.branch}</span>
                    {dep?.commit_sha && (
                      <>
                        <span>·</span>
                        <span className="font-mono">{shortSha(dep.commit_sha)}</span>
                      </>
                    )}
                    {dep?.created_at && (
                      <>
                        <span>·</span>
                        <span>{formatRelative(dep.created_at)}</span>
                      </>
                    )}
                  </div>
                </div>
                {dep?.status === 'live' && dep.url && (
                  <a
                    href={dep.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="ml-4 flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-muted transition-colors hover:bg-border hover:text-fg"
                  >
                    Visit
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
