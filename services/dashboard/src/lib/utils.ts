import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { formatDistanceToNow, format } from 'date-fns'
import type { DeploymentStatus } from '../types'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatRelative(date: string | undefined | null): string {
  if (!date) return '—'
  try {
    return formatDistanceToNow(new Date(date), { addSuffix: true })
  } catch {
    return '—'
  }
}

export function formatDate(date: string | undefined | null): string {
  if (!date) return '—'
  try {
    return format(new Date(date), 'MMM d, yyyy HH:mm')
  } catch {
    return '—'
  }
}

export function shortSha(sha?: string | null): string {
  if (!sha) return '—'
  return sha.slice(0, 7)
}

export function statusColor(status: DeploymentStatus): string {
  switch (status) {
    case 'live':
      return 'bg-success/15 text-success border-success/30'
    case 'failed':
      return 'bg-danger/15 text-danger border-danger/30'
    case 'canceled':
      return 'bg-muted/15 text-muted border-muted/30'
    case 'queued':
      return 'bg-muted/15 text-muted border-muted/30'
    case 'building':
    case 'uploading':
      return 'bg-info/15 text-info border-info/30'
    default:
      return 'bg-muted/15 text-muted border-muted/30'
  }
}

export function statusDot(status: DeploymentStatus): string {
  switch (status) {
    case 'live':
      return 'bg-success'
    case 'failed':
      return 'bg-danger'
    case 'canceled':
      return 'bg-muted'
    case 'queued':
      return 'bg-muted'
    case 'building':
    case 'uploading':
      return 'bg-info animate-pulse'
    default:
      return 'bg-muted'
  }
}
