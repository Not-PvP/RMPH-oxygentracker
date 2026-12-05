export const field = 'mt-1 block rounded-xl border border-ink/20 bg-white px-3 py-2'

export function Stat({ label, value, tone = 'text-ink' }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-sm font-medium text-ink/60">{label}</p>
      <p className={`mt-1 text-3xl font-extrabold ${tone}`}>{value}</p>
    </div>
  )
}

// Number typed straight into a table cell; saves when you leave the cell or press Enter. Empty clears it.
export function NumCell({ value, onSave, label, full = false }) {
  return (
    <input type="number" min="0" inputMode="numeric" aria-label={label} defaultValue={value ?? ''} key={String(value)}
      onBlur={(e) => {
        const raw = e.target.value.trim()
        const v = raw === '' ? null : Math.max(0, parseInt(raw, 10) || 0)
        if (v !== (value ?? null)) onSave(v)
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
      className={`${full ? 'w-full py-2' : 'w-16 py-1 sm:w-20'} rounded-lg border border-ink/20 bg-white px-2 text-center font-semibold`} />
  )
}

export function NoteCell({ value, onSave, label }) {
  return (
    <input type="text" maxLength={200} aria-label={label} placeholder="Add note" defaultValue={value ?? ''} key={String(value)}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (value ?? null)) onSave(v) }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
      className="w-full rounded-lg border border-ink/20 bg-white px-2 py-1 text-sm" />
  )
}