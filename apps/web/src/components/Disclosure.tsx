import type { ReactNode } from 'react'
import { ChevronRightIcon } from './icons'

/** A closed row that opens what is below it (a native <details>), its title a heading. */
export function Disclosure({
  title,
  id,
  level = 2,
  open,
  className = '',
  titleClass = 'font-semibold',
  children,
}: {
  title: ReactNode
  id?: string
  /** null: the title is not a heading (what is below has its own). */
  level?: 2 | 3 | null
  /** Opens it from the start (or when something turns up that must be seen). */
  open?: boolean
  className?: string
  titleClass?: string
  children: ReactNode
}) {
  const Heading = level ? (`h${level}` as const) : 'span'
  return (
    <details className={`group ${className}`} open={open}>
      <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
        <Heading id={id} className={`min-w-0 ${titleClass}`}>
          {title}
        </Heading>
        <ChevronRightIcon width={20} height={20} className="shrink-0 text-accent transition-transform group-open:rotate-90" />
      </summary>
      <div className="flex flex-col gap-3 pb-4">{children}</div>
    </details>
  )
}
