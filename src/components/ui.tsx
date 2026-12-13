import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import type { Tone } from '../lib/weeks'
import acrtMark from '../assets/acrt-mark.svg'
import { RevealText, celebrate } from './Flair'
import { chrome } from '../lib/sound'
import { buzz, replay } from './Fidgets'

/** ACRT header lockup: the black-hole mark beside the wordmark. */
export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const s = { sm: { mark: 'h-9 w-9', word: 'text-[22px]' }, md: { mark: 'h-12 w-12', word: 'text-[28px]' }, lg: { mark: 'h-24 w-24', word: 'text-6xl' } }[size]
  return (
    <span
      className="inline-flex select-none items-center gap-2.5"
      aria-label="ACRT"
      onPointerDown={(e) => {
        replay(e.currentTarget.firstElementChild as HTMLElement, 'logo-spin')
        buzz([8, 40, 8])
      }}
    >
      <img src={acrtMark} alt="" draggable={false} className={`breathe ${s.mark}`} />
      <span className={`font-brand leading-none font-black tracking-[0.08em] text-[#eef0f2] ${s.word}`} style={{ fontStretch: '125%' }}>
        ACRT
      </span>
    </span>
  )
}

export function PageTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <h1 className="font-display text-2xl font-bold tracking-wide lg:text-3xl">{typeof children === 'string' ? <RevealText text={children} /> : children}</h1>
      {right}
    </div>
  )
}

const TONES: Record<Tone, string> = {
  good: 'bg-mint/15 text-mint ring-1 ring-mint/40 shadow-[0_0_18px_-4px_rgb(159_245_208_/_0.7)]',
  warn: 'bg-warn/15 text-warn ring-1 ring-warn/40',
  bad: 'bg-bad/15 text-bad ring-1 ring-bad/40',
  quiet: 'bg-white/5 text-dim ring-1 ring-white/10',
}

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`pill inline-flex cursor-default items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${TONES[tone]}`}>{children}</span>
}

export function GlowButton({ children, onClick, type = 'button', disabled }: { children: ReactNode; onClick?: () => void; type?: 'button' | 'submit'; disabled?: boolean }) {
  return (
    <motion.button
      whileHover={{ scale: 1.05, y: -2 }}
      whileTap={{ scale: 0.96 }}
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="glow-btn inline-flex items-center justify-center gap-2 chrome-fill rounded-full px-4 py-2.5 text-sm font-bold text-chrome-ink disabled:opacity-50"
    >
      {children}
    </motion.button>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="card flex gap-1 p-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`relative flex-1 rounded-2xl py-2 text-sm font-semibold transition-colors ${o.value === value ? 'text-chrome-ink' : 'text-dim'}`}
        >
          {o.value === value && <motion.span layoutId={`seg-${options.map((x) => x.value).join()}`} className="glow-btn chrome-fill absolute inset-0 rounded-2xl" />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

/** Loads with `fn` and reloads on demand. */
export function useData<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    fn()
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => {
    load()
  }, [load])
  return { data, error, reload: load }
}

export function Loading({ error }: { error?: string | null }) {
  if (error) return <p className="card p-5 text-sm text-bad">Couldn’t load: {error}</p>
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="card h-24 animate-pulse" />
      ))}
    </div>
  )
}

export type Field = {
  key: string
  label: string
  type: 'text' | 'number' | 'date' | 'time' | 'url' | 'textarea' | 'checkbox' | 'select'
  options?: string[]
  step?: string
  placeholder?: string
}

export type Values = Record<string, string | boolean>

/** A bottom sheet with a form: the one way every record is added or edited. */
export function EditSheet({
  open,
  title,
  fields,
  initial,
  onClose,
  onSave,
  onDelete,
  saveLabel = 'Save',
}: {
  open: boolean
  title: string
  fields: Field[]
  initial: Values
  onClose: () => void
  onSave: (v: Values) => Promise<void>
  onDelete?: () => Promise<void>
  saveLabel?: string
}) {
  const [values, setValues] = useState<Values>(initial)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (open) {
      setValues(initial)
      setErr(null)
      setConfirming(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function run(action: () => Promise<void>, msg: string | null = 'Saved') {
    setBusy(true)
    setErr(null)
    try {
      await action()
      if (msg) {
        chrome.save()
        celebrate(msg)
      } else chrome.tick()
      onClose()
    } catch (e) {
      chrome.error()
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center lg:items-center">
          <motion.div
            className="pb-safe pointer-events-auto max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/20 bg-panel shadow-[0_-10px_40px_-10px_rgb(255_255_255_/_0.25)] lg:rounded-3xl lg:border"
            initial={{ y: '100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
          >
            <form
              className="space-y-4 p-5 pb-7"
              onSubmit={(e) => {
                e.preventDefault()
                void run(() => onSave(values))
              }}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">{title}</h2>
                <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-dim hover:bg-white/5">
                  <X size={20} />
                </button>
              </div>
              {fields.map((f) => (
                <FieldInput key={f.key} field={f} value={values[f.key]} onChange={(v) => setValues((p) => ({ ...p, [f.key]: v }))} />
              ))}
              {err && <p className="text-sm text-bad">{err}</p>}
              <div className="flex items-center justify-between gap-3 px-1 pt-2">
                {onDelete ? (
                  confirming ? (
                    <button type="button" disabled={busy} onClick={() => void run(onDelete, null)} className="rounded-full bg-bad/20 px-4 py-2.5 text-sm font-bold text-bad">
                      Tap again to delete
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirming(true)} className="px-1 text-sm font-semibold text-bad">
                      Delete
                    </button>
                  )
                ) : (
                  <span />
                )}
                <GlowButton type="submit" disabled={busy}>
                  {busy ? 'Saving…' : saveLabel}
                </GlowButton>
              </div>
            </form>
          </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  )
}

export function FieldInput({ field, value, onChange }: { field: Field; value: string | boolean | undefined; onChange: (v: string | boolean) => void }) {
  const base = 'w-full rounded-xl border border-line bg-ink/70 px-3 py-2.5 outline-none focus:border-white/50 focus:shadow-[0_0_0_3px_rgb(255_255_255_/_0.1)]'
  if (field.type === 'checkbox')
    return (
      <label className="flex items-center justify-between rounded-xl border border-line bg-ink/70 px-3 py-3">
        <span className="text-sm">{field.label}</span>
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[#e9ebee]" />
      </label>
    )
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold uppercase tracking-wider text-dim">{field.label}</span>
      {field.type === 'textarea' ? (
        <textarea rows={3} className={base} value={String(value ?? '')} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : field.type === 'select' ? (
        <select className={base} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input
          className={base}
          type={field.type}
          inputMode={field.type === 'number' ? 'decimal' : undefined}
          step={field.step ?? (field.type === 'number' ? 'any' : undefined)}
          value={String(value ?? '')}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  )
}

/** Form text to a number column value: empty means null. */
export const numOrNull = (v: string | boolean | undefined) => {
  if (typeof v !== 'string' || v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
export const textOrNull = (v: string | boolean | undefined) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
export const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
