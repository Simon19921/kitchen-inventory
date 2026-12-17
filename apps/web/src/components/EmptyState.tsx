import type { ReactNode } from 'react'

export function EmptyState({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card bg-card px-6 py-10 text-center text-muted">
      <div className="text-accent">{icon}</div>
      <p className="max-w-[32ch]">{children}</p>
    </div>
  )
}
