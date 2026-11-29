import { Github, Rocket } from 'lucide-react'
import { authApi } from '../api/projects'
import { Button } from '../components/Button'

export function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm space-y-8 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent/15">
            <Rocket className="h-6 w-6 text-accent" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Deploy Platform</h1>
          <p className="text-sm text-muted">
            Ship static sites from GitHub to production in seconds.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-6">
          <a href={authApi.githubLoginUrl()}>
            <Button className="w-full" size="lg">
              <Github className="h-5 w-5" />
              Continue with GitHub
            </Button>
          </a>
          <p className="mt-4 text-xs text-muted">
            We only request access to public repos by default. Private repos need additional
            permissions.
          </p>
        </div>
      </div>
    </div>
  )
}
