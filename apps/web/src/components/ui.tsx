import { useState, type ButtonHTMLAttributes, type Ref, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { ChevronRightIcon } from './icons'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost'; busy?: boolean; ref?: Ref<HTMLButtonElement> }

export function Button({ variant = 'primary', busy = false, className = '', disabled, children, ...rest }: ButtonProps) {
  const look = {
    primary: 'bg-accent text-on-accent font-semibold',
    secondary: 'border border-accent text-accent font-semibold',
    ghost: 'text-accent',
  }[variant]
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`flex min-h-touch items-center justify-center gap-2 rounded-pill px-5 text-base disabled:opacity-50 ${look} ${className}`}
    >
      {busy && <Spinner />}
      {children}
    </button>
  )
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-5 animate-spin rounded-pill border-2 border-current border-t-transparent ${className}`}
    />
  )
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: ReactNode; ref?: Ref<HTMLInputElement> }

export function TextField({ label, hint, error, id, className = '', ...rest }: FieldProps) {
  const inputId = id ?? `f-${label.replace(/\W+/g, '-').toLowerCase()}`
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="font-medium">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`min-h-touch rounded-card border border-border bg-card-raised px-4 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none ${className}`}
        {...rest}
      />
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-sm text-warn">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-card bg-card p-4 ${className}`}>{children}</section>
}

export function FullScreenMessage({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-full max-w-[480px] flex-col items-center justify-center gap-4 px-page text-center">
      {children}
    </main>
  )
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: { value: string; label: string }[] }

export function SelectField({ label, options, id, className = '', ...rest }: SelectProps) {
  const selectId = id ?? `s-${label.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectId} className="font-medium">
        {label}
      </label>
      <select
        id={selectId}
        className={`min-h-touch rounded-card border border-border bg-card-raised px-4 text-base text-text focus:border-accent focus:outline-none ${className}`}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** A row of pill buttons that behaves as a radio group. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  scroll = false,
}: {
  label: string
  value: T
  options: { value: T; label: string; lang?: string }[]
  onChange: (v: T) => void
  disabled?: boolean
  /** One row that scrolls sideways (edge to edge) instead of wrapping. */
  scroll?: boolean
}) {
  return (
    <div role="radiogroup" aria-label={label} className={scroll ? '-mx-page no-scrollbar flex gap-2 overflow-x-auto px-page' : 'flex flex-wrap gap-2'}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            lang={o.lang}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={`min-h-touch ${scroll ? 'shrink-0' : 'max-w-full'} rounded-pill px-5 font-medium disabled:opacity-50 ${
              active ? 'bg-accent text-on-accent' : 'bg-card-raised text-text'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** A destructive action that asks for confirmation in place (no browser dialog). */
export function ConfirmAction({
  label,
  question,
  confirmLabel,
  cancelLabel,
  onConfirm,
  disabled = false,
  quiet = false,
}: {
  label: string
  question: ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => Promise<void>
  disabled?: boolean
  /** A plain text button instead of the red-outlined one, for what is less than destructive. */
  quiet?: boolean
}) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!asking) {
    return (
      <Button variant={quiet ? 'ghost' : 'secondary'} className={quiet ? 'text-muted' : 'border-warn text-warn'} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </Button>
    )
  }
  return (
    <div role="alertdialog" aria-label={label} className="flex flex-col gap-3 rounded-card border border-warn p-4">
      <p>{question}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="flex-auto bg-warn text-on-accent"
          busy={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await onConfirm()
            } finally {
              setBusy(false)
              setAsking(false)
            }
          }}
        >
          {confirmLabel}
        </Button>
        <Button variant="ghost" className="flex-auto" onClick={() => setAsking(false)}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  )
}

/**
 * A card that folds away: a full-width row (title, what is chosen now, chevron) that opens
 * the controls below it. Keeps screens with many controls short.
 */
export function Fold({ id, title, summary, open, onToggle, children }: { id: string; title: string; summary?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="rounded-card bg-card px-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className="flex min-h-touch w-full items-center justify-between gap-2 py-2 text-left"
      >
        <span className="min-w-0">
          <span className="block font-semibold text-accent">{title}</span>
          {summary && <span className="block truncate text-sm text-muted">{summary}</span>}
        </span>
        <ChevronRightIcon width={20} height={20} className={`shrink-0 text-accent transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-4 pb-4 pt-1">
          {children}
        </div>
      )}
    </section>
  )
}
