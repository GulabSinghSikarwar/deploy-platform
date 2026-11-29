import type { DeploymentStatus } from '../types'
import { cn, statusColor, statusDot } from '../lib/utils'

interface StatusBadgeProps {
  status: DeploymentStatus
  className?: string
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize',
        statusColor(status),
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', statusDot(status))} />
      {status}
    </span>
  )
}
