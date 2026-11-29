import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { ArrowLeft, Trash2, Plus } from 'lucide-react'
import { projectsApi } from '../api/projects'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import { formatRelative } from '../lib/utils'

export function SettingsPage() {
  const { projectId } = useParams<{ projectId: string }>()
  const queryClient = useQueryClient()
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  const [scope, setScope] = useState<'production' | 'preview' | 'all'>('all')
  const [error, setError] = useState<string | null>(null)

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId!),
    enabled: !!projectId,
  })

  const { data: envVars, isLoading } = useQuery({
    queryKey: ['env-vars', projectId],
    queryFn: () => projectsApi.envVars(projectId!),
    enabled: !!projectId,
  })

  const addMutation = useMutation({
    mutationFn: () =>
      projectsApi.createEnvVar(projectId!, { key, value, scope }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['env-vars', projectId] })
      setKey('')
      setValue('')
      setError(null)
    },
    onError: (err: Error) => setError(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => projectsApi.deleteEnvVar(projectId!, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['env-vars', projectId] })
    },
  })

  const handleAdd = (e: FormEvent) => {
    e.preventDefault()
    if (!key.trim() || !value.trim()) {
      setError('Key and value are required')
      return
    }
    addMutation.mutate()
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <Link
        to={`/projects/${projectId}`}
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to project
      </Link>

      <h1 className="text-xl font-semibold tracking-tight">
        Settings {project ? `· ${project.name}` : ''}
      </h1>
      <p className="mt-1 text-sm text-muted">Environment variables and build configuration</p>

      <section className="mt-8">
        <h2 className="mb-4 text-sm font-medium">Environment variables</h2>
        <p className="mb-4 text-xs text-muted">
          Values are encrypted at rest. Avoid putting secrets in <code className="text-fg">VITE_*</code> or{' '}
          <code className="text-fg">REACT_APP_*</code> — they are baked into the public JS bundle.
        </p>

        <form onSubmit={handleAdd} className="mb-6 space-y-3 rounded-lg border border-border bg-surface p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Key" placeholder="API_URL" value={key} onChange={(e) => setKey(e.target.value)} />
            <Input
              label="Value"
              placeholder="https://api.example.com"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              type="password"
            />
          </div>
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="mb-1.5 block text-sm font-medium">Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as typeof scope)}
                className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-fg focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              >
                <option value="all">All deployments</option>
                <option value="production">Production only</option>
                <option value="preview">Preview only</option>
              </select>
            </div>
            <Button type="submit" loading={addMutation.isPending} size="sm">
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </div>
          {error && <p className="text-xs text-danger">{error}</p>}
        </form>

        {isLoading && <div className="h-12 animate-pulse rounded bg-surface" />}

        {envVars && envVars.length === 0 && (
          <p className="text-sm text-muted">No environment variables yet.</p>
        )}

        {envVars && envVars.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-2 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Key</th>
                  <th className="px-4 py-2.5 font-medium">Scope</th>
                  <th className="px-4 py-2.5 font-medium">Added</th>
                  <th className="px-4 py-2.5 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {envVars.map((v) => (
                  <tr key={v.id} className="bg-surface">
                    <td className="px-4 py-2.5 font-mono text-xs">{v.key}</td>
                    <td className="px-4 py-2.5 text-xs capitalize text-muted">{v.scope}</td>
                    <td className="px-4 py-2.5 text-xs text-muted">{formatRelative(v.created_at)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => deleteMutation.mutate(v.id)}
                        className="rounded p-1 text-muted hover:bg-danger/15 hover:text-danger"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
