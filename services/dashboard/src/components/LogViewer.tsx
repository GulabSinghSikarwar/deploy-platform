import { useEffect, useRef } from 'react'
import { cn } from '../lib/utils'

interface LogViewerProps {
  lines: string[]
  isLive?: boolean
  className?: string
}

export function LogViewer({ lines, isLive = false, className }: LogViewerProps) {
  const bottomRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isLive) return
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [lines, isLive])

  return (
    <div
      ref={containerRef}
      className={cn(
        'overflow-auto rounded-lg border border-border bg-black/40 p-4 font-mono text-xs',
        className,
      )}
    >
      {lines.length === 0 ? (
        <div className="text-muted">Waiting for logs…</div>
      ) : (
        lines.map((line, i) => (
          <div key={i} className="log-line whitespace-pre-wrap break-all text-zinc-300">
            <span className="mr-3 select-none text-zinc-600">{String(i + 1).padStart(4, ' ')}</span>
            {line}
          </div>
        ))
      )}
      <div ref={bottomRef} />
    </div>
  )
}
