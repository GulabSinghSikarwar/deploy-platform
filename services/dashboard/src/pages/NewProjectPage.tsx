import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { projectsApi } from '../api/projects'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import type { CreateProjectInput } from '../types'

export function NewProjectPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState<CreateProjectInput>({
    name: '',
    repo_url: '',
    branch: 'main',
    build_command: '',
    output_dir: '',
    root_directory: '',
    node_version: '20',
  })
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: projectsApi.create,
    onSuccess: (project) => {
      navigate(`/projects/${project.id}`)
    },
    onError: (err: Error) => setError(err.message),
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!form.name.trim() || !form.repo_url.trim()) {
      setError('Name and repository URL are required')
      return
    }
    mutation.mutate({
      ...form,
      build_command: form.build_command || undefined,
      output_dir: form.output_dir || undefined,
      root_directory: form.root_directory || undefined,
    })
  }

  const set = (key: keyof CreateProjectInput) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  return (
    <div className="mx-auto max-w-xl px-4 py-8 sm:px-6">
      <div className="mb-8">
        <h1 className="text-xl font-semibold tracking-tight">New Project</h1>
        <p className="mt-1 text-sm text-muted">Connect a GitHub repository to deploy</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <Input
          label="Project name"
          placeholder="my-awesome-app"
          value={form.name}
          onChange={set('name')}
          required
        />
        <Input
          label="Repository URL"
          placeholder="https://github.com/user/repo"
          value={form.repo_url}
          onChange={set('repo_url')}
          hint="Must be a public GitHub repository for now"
          required
        />
        <Input
          label="Branch"
          placeholder="main"
          value={form.branch}
          onChange={set('branch')}
        />

        <details className="rounded-lg border border-border bg-surface">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-muted hover:text-fg">
            Advanced build settings
          </summary>
          <div className="space-y-4 border-t border-border px-4 py-4">
            <Input
              label="Install command"
              placeholder="npm install (auto-detected)"
              value={form.install_command ?? ''}
              onChange={set('install_command')}
            />
            <Input
              label="Build command"
              placeholder="npm run build (auto-detected)"
              value={form.build_command ?? ''}
              onChange={set('build_command')}
            />
            <Input
              label="Output directory"
              placeholder="dist or build (auto-detected)"
              value={form.output_dir ?? ''}
              onChange={set('output_dir')}
            />
            <Input
              label="Root directory"
              placeholder="./ (for monorepos)"
              value={form.root_directory ?? ''}
              onChange={set('root_directory')}
            />
            <Input
              label="Node version"
              placeholder="20"
              value={form.node_version ?? ''}
              onChange={set('node_version')}
            />
          </div>
        </details>

        {error && (
          <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <Button type="submit" loading={mutation.isPending}>
            Create & Deploy
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate(-1)}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  )
}
