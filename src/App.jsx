import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, getToken, setToken } from './api'
import Login from './Login'
import { Abg, Daily } from './Inventory'
import { PRICES, TYPES, WARD_CODES, daysSince, niceDate, onHand, parseTanks, peso, todayISO, wardStyle } from './lib'
import { NoteCell, Stat, field } from './ui'

function useStore(onAuthFail) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const busy = useRef(0)

  const load = useCallback(async () => {
    if (busy.current) return
    try { setData(await api.state()); setError('') }
    catch (e) { if (e.status === 401) onAuthFail(); else setError('Cannot reach the server. Check the internet connection.') }
  }, [onAuthFail])

  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [load])

  const run = async (apply, request) => {
    setData((d) => apply(d)); busy.current++
    try { await request(); setError('') }
    catch (e) {
      if (e.status === 401) { onAuthFail(); return }
      setError(`Could not save: ${e.message}. Showing the latest saved data.`)
      busy.current--; await load(); busy.current++
    } finally { busy.current-- }
  }

  const upsert = (list, match, patch) => (list.some(match) ? list.map((x) => (match(x) ? { ...x, ...patch } : x)) : [...list, patch])
  return {
    data, error, clearError: () => setError(''),
    addRecords: (list) => run((d) => ({ ...d, records: [...d.records, ...list] }), () => api.addRecords(list)),
    updateRecords: (groups) => run(
      (d) => ({ ...d, records: d.records.map((r) => { const g = groups.find((x) => x.ids.includes(r.id)); return g ? { ...r, ...g.patch } : r }) }),
      async () => { for (const g of groups) await api.updateRecords(g.ids, g.patch) }),
    addUnmatched: (rec) => run((d) => ({ ...d, records: [...d.records, rec] }), () => api.addUnmatched(rec)),
    matchUnmatched: (held, target) => run(
      (d) => ({
        ...d,
        records: d.records.filter((r) => r.id !== held.id).map((r) => r.id === target.id
          ? { ...r, tankNo: held.tankNo, consumedDate: held.consumedDate, ward: held.ward, amount: held.amount, note: ['Receipt no. ' + target.tankNo, target.note].filter(Boolean).join(' · ').slice(0, 200) }
          : r),
      }),
      () => api.matchUnmatched(held.id, target.id)),
    removeRecord: (id) => run((d) => ({ ...d, records: d.records.filter((r) => r.id !== id) }), () => api.removeRecord(id)),
    setDaily: (date, tankType, field, value) => run(
      (d) => ({ ...d, daily: upsert(d.daily, (x) => x.date === date && x.tankType === tankType, { date, tankType, [field]: value }) }),
      () => api.putDaily({ date, tankType, field, value })),
    setAbg: (date, field, value) => run(
      (d) => ({ ...d, abg: upsert(d.abg, (x) => x.date === date, { date, [field]: value }) }),
      () => api.putAbg({ date, field, value })),
    saveSettings: (s) => run((d) => ({ ...d, settings: s }), () => api.putSettings(s)),
  }
}

function Status({ r }) {
  return r.consumedDate
    ? <span className="rounded-full bg-aqua/15 px-2.5 py-0.5 text-xs font-semibold text-teal-700">Consumed</span>
    : <span className="rounded-full bg-gold px-2.5 py-0.5 text-xs font-bold text-ink">Details missing</span>
}

function Deliver({ data, store, pending }) {
  const { records } = data
  const [date, setDate] = useState(todayISO())
  const [type, setType] = useState('MO2')
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  const [fresh, setFresh] = useState(new Set())
  const [q, setQ] = useState('')
  const box = useRef(null)
  const delivered = records.filter((r) => r.deliveredDate === date).reverse()
  const hits = q ? records.filter((r) => r.tankNo.includes(q)).sort((a, b) => b.deliveredDate.localeCompare(a.deliveredDate)).slice(0, 50) : []

  const add = (input = text) => {
    const { numbers, bad } = parseTanks(input, type)
    const waiting = new Set(pending.map((r) => r.tankNo))
    const added = numbers.map((n) => ({ id: crypto.randomUUID(), tankNo: n, tankType: type, deliveredDate: date, consumedDate: null, ward: null, amount: null, note: null }))
    const again = [...new Set(numbers.filter((n) => waiting.has(n)))]
    if (added.length) store.addRecords(added)
    setFresh(new Set(added.map((r) => r.id)))
    setMsg([again.length && `Added again, still waiting from before: ${again.join(', ')}`, bad.length && `Not valid: ${bad.join(', ')}`].filter(Boolean).join('. '))
    setText('')
    box.current?.focus()
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="MO2 on hand" value={onHand(data, 'MO2')} tone="text-brand" />
        <Stat label="Portable on hand" value={onHand(data, 'Portable')} tone="text-brand" />
        <Stat label="Waiting for use" value={pending.length} />
        <Stat label="MO2 delivered on this date" value={delivered.filter((r) => r.tankType === 'MO2').length} />
        <Stat label="Portable delivered on this date" value={delivered.filter((r) => r.tankType === 'Portable').length} />
      </div>
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-sm font-medium">Delivery date
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={field} />
          </label>
          <label className="text-sm font-medium">Tank type
            <select value={type} onChange={(e) => setType(e.target.value)} className={field}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </label>
          <label className="min-w-56 flex-1 text-sm font-medium">Tank number
            <input ref={box} autoFocus inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') add() }}
              onPaste={(e) => { e.preventDefault(); add(text + ' ' + e.clipboardData.getData('text')) }}
              className={field + ' w-full text-2xl font-bold tracking-wider'} />
          </label>
          <button onClick={() => add()} className="rounded-xl bg-brand px-6 py-3 font-bold text-white hover:bg-brand/90">Add</button>
        </div>
        {msg && <p className="mt-3 text-sm font-medium text-alert">{msg}</p>}
      </section>
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-bold">{q ? `Search results (${hits.length})` : `Delivered on ${niceDate(date)} (${delivered.length})`}</h2>
          <label className="text-sm font-medium">Find a tank
            <input inputMode="numeric" value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} className={field} />
          </label>
        </div>
        {q && (
          <div className="mt-3 space-y-2">
            {!hits.length && <p className="text-ink/60">No tank found with that number.</p>}
            {hits.map((r) => (
              <div key={r.id} className="flex items-center gap-3 rounded-xl border border-ink/10 px-3 py-2">
                <p className="w-24 text-lg font-bold">{r.tankNo}</p>
                <p className="flex-1 text-sm text-ink/70">
                  {r.tankType} · delivered {niceDate(r.deliveredDate)} · <b className="text-ink">{r.consumedDate ? `consumed ${niceDate(r.consumedDate)}, ${r.ward}` : 'waiting'}</b>
                  {r.note && <span> · {r.note}</span>}
                </p>
                <button aria-label={`Remove ${r.tankNo}`} onClick={() => store.removeRecord(r.id)} className="rounded px-2 text-xl text-ink/50 hover:bg-alert/10 hover:text-alert">×</button>
              </div>
            ))}
          </div>
        )}
        {!q && <div className="mt-3 grid grid-cols-2 gap-4">
        {TYPES.map((t) => {
          const list = delivered.filter((r) => r.tankType === t)
          return (
            <div key={t} className="min-w-0 rounded-xl border border-ink/10 p-3">
              <h3 className="text-sm font-bold text-ink/70">{t} ({list.length})</h3>
              {!list.length && <p className="mt-1 text-ink/60">Nothing yet.</p>}
              <div className="mt-1 flex flex-wrap gap-2">
                {list.map((r) => (
                  <span key={r.id} className={`inline-flex items-center gap-1 rounded-lg py-1 pl-3 pr-1 text-lg font-semibold ${fresh.has(r.id) ? 'bg-brand/15 ring-2 ring-brand' : r.consumedDate ? 'bg-aqua/15' : 'bg-gold/30'}`}>
                    {r.tankNo}
                    <button aria-label={`Remove ${r.tankNo}`} onClick={() => store.removeRecord(r.id)}
                      className="rounded px-1.5 text-ink/50 hover:bg-alert/10 hover:text-alert">×</button>
                  </span>
                ))}
              </div>
            </div>
          )
        })}
        </div>}
      </section>
    </div>
  )
}

function WardTag({ ward, ring, onClick }) {
  const cls = `rounded-full font-bold ${onClick ? 'grow px-3.5 py-1 text-center text-sm' : 'px-2.5 py-0.5 text-xs'} ${ring ? 'ring-2 ring-ink' : 'ring-1 ring-black/15'}`
  if (onClick) return <button type="button" onClick={onClick} style={wardStyle(ward)} className={cls}>{ward}</button>
  return <span style={wardStyle(ward)} className={cls}>{ward}</span>
}

function HeldRow({ h, pending, store }) {
  const [wrong, setWrong] = useState('')
  const options = pending.filter((r) => r.tankType === h.tankType).sort((a, b) => a.deliveredDate.localeCompare(b.deliveredDate))
  const target = options.find((r) => r.tankNo === wrong)
  return (
    <div style={{ background: wardStyle(h.ward).background }} className="flex flex-wrap items-end gap-3 rounded-xl p-3">
      <div className="min-w-32">
        <p className="text-lg font-bold">{h.tankNo}</p>
        <p className="text-xs text-ink/70">{h.tankType} · consumed {niceDate(h.consumedDate)} · {h.ward}</p>
      </div>
      <label className="min-w-40 flex-1 text-xs font-medium">Wrong number from the receipt
        <input list={`wrong-${h.id}`} inputMode="numeric" value={wrong} onChange={(e) => setWrong(e.target.value.replace(/\D/g, ''))} className={field + ' w-full text-base'} />
        <datalist id={`wrong-${h.id}`}>{options.map((r) => <option key={r.id} value={r.tankNo} />)}</datalist>
      </label>
      <button onClick={() => store.matchUnmatched(h, target)} disabled={!target} className="rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">Replace in waiting</button>
      <button onClick={() => store.removeRecord(h.id)} className="text-sm font-semibold text-alert underline">Remove</button>
    </div>
  )
}

function Waiting({ pending, held, store, wards }) {
  const [hNo, setHNo] = useState('')
  const [hType, setHType] = useState('MO2')
  const [hMsg, setHMsg] = useState('')
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState(new Set())
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [f, setF] = useState({ date: todayISO(), ward: '' })
  const [order, setOrder] = useState('latest')
  const dir = order === 'latest' ? -1 : 1
  const list = pending
    .filter((r) => r.tankNo.includes(q.trim()) && (!dq || r.deliveredDate === dq))
    .sort((a, b) => dir * a.deliveredDate.localeCompare(b.deliveredDate) || a.tankNo.localeCompare(b.tankNo))
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const allOn = list.length > 0 && list.every((r) => sel.has(r.id))
  const ward = f.ward.trim().toUpperCase()
  const apply = () => {
    if (!sel.size || !ward) return
    const groups = TYPES.map((t) => ({
      ids: pending.filter((r) => sel.has(r.id) && r.tankType === t).map((r) => r.id),
      patch: { consumedDate: f.date, ward, amount: PRICES[t] },
    })).filter((g) => g.ids.length)
    store.updateRecords(groups)
    setSel(new Set())
  }
  const setAside = () => {
    const { numbers, bad } = parseTanks(hNo, hType)
    if (!ward) return setHMsg('Choose a ward above first.')
    if (bad.length || numbers.length !== 1) return setHMsg('Enter one valid tank number.')
    const no = numbers[0]
    if (pending.some((r) => r.tankNo === no && r.tankType === hType)) return setHMsg(`${no} is already in Waiting. Select it there instead.`)
    if (held.some((r) => r.tankNo === no && r.tankType === hType)) return setHMsg(`${no} is already set aside.`)
    store.addUnmatched({ id: crypto.randomUUID(), tankNo: no, tankType: hType, deliveredDate: f.date, consumedDate: f.date, ward, amount: PRICES[hType], note: null, unmatched: true })
    setHNo(''); setHMsg('')
  }
  return (
    <div className="space-y-4">
      <section className="sticky top-0 z-10 rounded-2xl bg-white p-4 shadow-md">
        <p className="text-sm font-bold sm:text-base">Mark selected tanks as consumed ({sel.size} selected)</p>
        <div className="mt-2 grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
          <label className="text-sm font-medium">Date consumed<input type="date" value={f.date} onChange={(e) => e.target.value && setF({ ...f, date: e.target.value })} className={field} /></label>
          <label className="text-sm font-medium">Ward
            <input list="ward-list" value={f.ward} onChange={(e) => setF({ ...f, ward: e.target.value })} placeholder="Choose or type" className={field + ' w-full uppercase sm:w-44'} />
            <datalist id="ward-list">{wards.map((w) => <option key={w} value={w} />)}</datalist>
          </label>
          <button onClick={apply} disabled={!sel.size || !ward} className="col-span-2 rounded-xl bg-brand px-5 py-3 font-bold text-white disabled:opacity-40">Mark as consumed</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {WARD_CODES.map((w) => <WardTag key={w} ward={w} ring={ward === w} onClick={() => setF({ ...f, ward: w })} />)}
        </div>
      </section>
      <div className="flex flex-wrap items-end gap-4">
        <label className="text-sm font-medium">Find a tank<input value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} className={field} /></label>
        <label className="text-sm font-medium">Delivered on
          <span className="flex items-center gap-2">
            <input type="date" value={dq} onChange={(e) => setDq(e.target.value)} className={field} />
            {dq && <button onClick={() => setDq('')} className="mt-1 rounded-xl border border-ink/20 bg-white px-3 py-2 font-semibold">Clear</button>}
          </span>
        </label>
        <label className="text-sm font-medium">Sort by date
          <select value={order} onChange={(e) => setOrder(e.target.value)} className={field}>
            <option value="latest">Latest first</option><option value="earliest">Earliest first</option>
          </select>
        </label>
        <button onClick={() => setSel(allOn ? new Set() : new Set(list.map((r) => r.id)))} className="rounded-xl border border-ink/20 bg-white px-4 py-2.5 font-semibold">
          {allOn ? 'Clear selection' : `Select all shown (${list.length})`}
        </button>
      </div>
      <div className="space-y-2 sm:hidden">
        {list.slice(0, 300).map((r) => (
          <div key={r.id} className="rounded-2xl border-l-4 border-l-gold bg-gold/20 p-3 shadow-sm">
            <label className="flex items-center gap-3">
              <input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} className="size-6 shrink-0" aria-label={`Select ${r.tankNo}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold">{r.tankNo}</span>
                <span className="block text-sm text-ink/70">{r.tankType} · delivered {niceDate(r.deliveredDate)} · {daysSince(r.deliveredDate)} days</span>
              </span>
            </label>
            <div className="mt-2"><NoteCell value={r.note} label={`Note for ${r.tankNo}`} onSave={(v) => store.updateRecords([{ ids: [r.id], patch: { note: v } }])} /></div>
          </div>
        ))}
        {!list.length && <p className="rounded-2xl bg-white p-6 text-center text-ink/60">No tanks waiting.</p>}
      </div>
      <div className="hidden overflow-x-auto rounded-2xl bg-white shadow-sm sm:block">
        {!list.length ? <p className="p-6 text-center text-ink/60">No tanks waiting. Delivered tanks appear here until they are consumed.</p> : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-ink/10 text-ink/60"><tr>{['', 'Tank no.', 'Type', 'Delivered', 'Days waiting', 'Note'].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {list.slice(0, 300).map((r) => (
                <tr key={r.id} onClick={() => toggle(r.id)} className="cursor-pointer border-b border-l-4 border-b-ink/5 border-l-gold bg-gold/20 hover:bg-gold/35">
                  <td className="px-4 py-3"><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} onClick={(e) => e.stopPropagation()} className="size-4" aria-label={`Select ${r.tankNo}`} /></td>
                  <td className="px-4 py-3 font-bold">{r.tankNo}</td>
                  <td className="px-4 py-3">{r.tankType}</td>
                  <td className="px-4 py-3">{niceDate(r.deliveredDate)}</td>
                  <td className="px-4 py-3">{daysSince(r.deliveredDate)}</td>
                  <td className="min-w-56 px-4 py-2"><NoteCell value={r.note} label={`Note for ${r.tankNo}`} onSave={(v) => store.updateRecords([{ ids: [r.id], patch: { note: v } }])} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {list.length > 300 && <p className="p-3 text-center text-sm text-ink/60">Showing the first 300 of {list.length}. Use “Find a tank” to narrow down. “Select all shown” selects all {list.length}.</p>}
      </div>
      <button onClick={() => setOpen(true)} aria-label="Tank not in Waiting"
        className="fixed bottom-20 right-4 z-30 flex size-14 items-center justify-center rounded-full bg-brand text-3xl font-bold text-white shadow-lg">
        !{held.length > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-gold px-1.5 text-xs font-bold leading-5 text-ink">{held.length}</span>}
      </button>
      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 p-3 sm:items-center" onClick={() => setOpen(false)}>
          <section onClick={(e) => e.stopPropagation()} className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">Tank not in Waiting</h2>
              <button onClick={() => setOpen(false)} aria-label="Close" className="px-2 text-2xl font-bold text-ink/50">×</button>
            </div>
            <p className="mt-1 text-xs text-ink/60">Real tank number that is not in Waiting. Uses the date and ward chosen at the top, and is not counted in the inventory until matched to the wrong receipt number.</p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-sm font-medium">Type
                <select value={hType} onChange={(e) => setHType(e.target.value)} className={field}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
              </label>
              <label className="min-w-40 flex-1 text-sm font-medium">Actual tank number
                <input autoFocus inputMode="numeric" value={hNo} onChange={(e) => setHNo(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') setAside() }} className={field + ' w-full font-bold'} />
              </label>
              <button onClick={setAside} className="rounded-xl bg-brand px-5 py-2.5 font-bold text-white">Set aside</button>
            </div>
            {hMsg && <p className="mt-2 text-sm font-medium text-alert">{hMsg}</p>}
            {held.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="text-sm font-bold">Set aside ({held.length})</p>
                {held.map((h) => <HeldRow key={h.id} h={h} pending={pending} store={store} />)}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

const PAGE_SIZE = 200

function Pagination({ page, setPage, total, pageSize }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  const nums = []
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 2) nums.push(i)
    else if (nums[nums.length - 1] !== '…') nums.push('…')
  }
  const btn = (active) => `min-w-9 rounded-lg px-2.5 py-1.5 text-sm font-semibold ${active ? 'bg-brand text-white' : 'bg-white text-ink hover:bg-mist'}`
  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 p-3">
      <button disabled={page <= 1} onClick={() => setPage(page - 1)} className={btn(false) + ' disabled:opacity-30'}>Prev</button>
      {nums.map((n, i) => n === '…'
        ? <span key={'e' + i} className="px-1 text-sm text-ink/40">…</span>
        : <button key={n} onClick={() => setPage(n)} className={btn(n === page)}>{n}</button>)}
      <button disabled={page >= pages} onClick={() => setPage(page + 1)} className={btn(false) + ' disabled:opacity-30'}>Next</button>
    </div>
  )
}

function Records({ records, store }) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('consumed')
  const [type, setType] = useState('All')
  const [ward, setWard] = useState('')
  const [order, setOrder] = useState('latest')
  const [page, setPage] = useState(1)
  const day = (r) => r.consumedDate || r.deliveredDate
  const dir = order === 'latest' ? -1 : 1
  const wardChips = [...WARD_CODES, ...new Set(records.map((r) => r.ward).filter((w) => w && !WARD_CODES.includes(w)))]
  const list = records
    .filter((r) => r.tankNo.includes(q.trim()) && (type === 'All' || r.tankType === type) && (status === 'all' || (status === 'pending') === !r.consumedDate) && (!ward || r.ward === ward))
    .sort((a, b) => dir * day(a).localeCompare(day(b)) || dir * a.deliveredDate.localeCompare(b.deliveredDate) || a.tankNo.localeCompare(b.tankNo))
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const safePage = Math.min(page, pages)
  const shown = list.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  useEffect(() => { setPage(1) }, [q, status, type, ward, order])
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <label className="text-sm font-medium">Find a tank<input value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} className={field} /></label>
        <label className="text-sm font-medium">Tank type
          <select value={type} onChange={(e) => setType(e.target.value)} className={field}>
            <option value="All">All</option>{TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Show
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={field}>
            <option value="all">All tanks</option><option value="pending">Details missing only</option><option value="consumed">Consumed only</option>
          </select>
        </label>
        <label className="text-sm font-medium">Sort by date
          <select value={order} onChange={(e) => setOrder(e.target.value)} className={field}>
            <option value="latest">Latest first</option><option value="earliest">Earliest first</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setWard('')} className={`grow rounded-full bg-white px-3.5 py-1 text-center text-sm font-bold ${ward ? 'ring-1 ring-black/15' : 'ring-2 ring-ink'}`}>All wards</button>
        {wardChips.map((w) => <WardTag key={w} ward={w} ring={ward === w} onClick={() => setWard(ward === w ? '' : w)} />)}
      </div>
      <p className="text-sm text-ink/60">{list.length} tanks{pages > 1 ? ` · page ${safePage} of ${pages}` : ''}</p>
      <div className="space-y-2 sm:hidden">
        {shown.map((r) => (
          <div key={r.id} style={r.consumedDate && r.ward ? { background: wardStyle(r.ward).background } : undefined} className={`rounded-2xl p-3 shadow-sm ${r.consumedDate ? (r.ward ? '' : 'bg-white') : 'border-l-4 border-l-gold bg-gold/20'}`}>
            <div className="flex items-center justify-between gap-2"><span className="text-lg font-bold">{r.tankNo}</span><Status r={r} /></div>
            <p className="text-sm text-ink/70">{r.tankType} · delivered {niceDate(r.deliveredDate)}</p>
            {r.consumedDate && <p className="text-sm text-ink/70">Consumed {niceDate(r.consumedDate)} · <WardTag ward={r.ward} />{r.amount ? ` · ${peso(r.amount)}` : ''}</p>}
            {r.note && <p className="mt-1 text-xs text-ink/60">{r.note}</p>}
            {r.consumedDate && <button className="mt-1 text-sm font-semibold text-brand underline"
              onClick={() => store.updateRecords([{ ids: [r.id], patch: { consumedDate: null, ward: null, amount: null } }])}>Undo consumed</button>}
          </div>
        ))}
        {!list.length && <p className="rounded-2xl bg-white p-6 text-center text-ink/60">No records match.</p>}
        <Pagination page={safePage} setPage={setPage} total={list.length} pageSize={PAGE_SIZE} />
      </div>
      <div className="hidden overflow-x-auto rounded-2xl bg-white shadow-sm sm:block">
        {!list.length ? <p className="p-6 text-center text-ink/60">No records match.</p> : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-ink/10 text-ink/60"><tr>{['Tank no.', 'Status', 'Type', 'Delivered', 'Consumed', 'Ward', 'Amount', 'Note', ''].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} style={r.consumedDate && r.ward ? { background: wardStyle(r.ward).background } : undefined} className={`border-b border-ink/5 ${r.consumedDate ? '' : 'border-l-4 border-l-gold bg-gold/20'}`}>
                  <td className="px-4 py-3 font-bold">{r.tankNo}</td>
                  <td className="px-4 py-3"><Status r={r} /></td>
                  <td className="px-4 py-3">{r.tankType}</td>
                  <td className="px-4 py-3">{niceDate(r.deliveredDate)}</td>
                  <td className="px-4 py-3">{r.consumedDate ? niceDate(r.consumedDate) : ''}</td>
                  <td className="px-4 py-3">{r.ward && <WardTag ward={r.ward} />}</td>
                  <td className="px-4 py-3">{r.amount ? peso(r.amount) : ''}</td>
                  <td className="max-w-64 px-4 py-3 text-xs text-ink/60">{r.note}</td>
                  <td className="px-4 py-3">{r.consumedDate && (
                    <button className="text-brand underline" onClick={() => store.updateRecords([{ ids: [r.id], patch: { consumedDate: null, ward: null, amount: null } }])}>Undo consumed</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pagination page={safePage} setPage={setPage} total={list.length} pageSize={PAGE_SIZE} />
      </div>
    </div>
  )
}

const TABS = [['deliver', 'Deliver'], ['waiting', 'Waiting'], ['records', 'Records'], ['daily', 'Daily'], ['abg', 'ABG']]

function Tracker({ onLogout }) {
  const store = useStore(onLogout)
  const [tab, setTab] = useState('deliver')
  const [seen, setSeen] = useState(() => new Set(['deliver']))
  const scrolls = useRef({})
  const go = (k) => {
    scrolls.current[tab] = window.scrollY
    setSeen((s) => new Set(s).add(k))
    setTab(k)
  }
  useLayoutEffect(() => { window.scrollTo(0, scrolls.current[tab] || 0) }, [tab])
  const { data } = store
  const view = useMemo(() => (data ? { ...data, records: data.records.filter((r) => !r.unmatched) } : null), [data])
  const held = useMemo(() => (data ? data.records.filter((r) => r.unmatched) : []), [data])
  const pending = useMemo(() => (view ? view.records.filter((r) => !r.consumedDate) : []), [view])
  const wards = useMemo(() => {
    const seen = new Set(WARD_CODES)
    if (view) for (const r of view.records) if (r.ward) seen.add(r.ward)
    return [...seen]
  }, [view])

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-4 pb-28 pt-4">
      <header className="mb-6 flex items-center gap-3">
        <img src="/logo.png" alt="Hospital logo" className="h-14 w-14" />
        <div className="flex-1">
          <h1 className="text-xl font-extrabold leading-tight text-alert">CMC Oxygen Tracker</h1>
          <p className="text-sm text-ink/60">Capiz Medical Center</p>
        </div>
        <button onClick={onLogout} className="rounded-xl border border-ink/20 bg-white px-3 py-2 text-sm font-semibold">Log out</button>
      </header>
      {store.error && (
        <p className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-alert/10 px-4 py-3 text-sm font-medium text-alert">
          {store.error}<button onClick={store.clearError} className="font-bold">×</button>
        </p>
      )}
      {!data ? <p className="p-6 text-center text-ink/60">Loading…</p> : (
        <>
          {seen.has('deliver') && <div hidden={tab !== 'deliver'}><Deliver data={view} store={store} pending={pending} /></div>}
          {seen.has('waiting') && <div hidden={tab !== 'waiting'}><Waiting pending={pending} held={held} store={store} wards={wards} /></div>}
          {seen.has('records') && <div hidden={tab !== 'records'}><Records records={view.records} store={store} /></div>}
          {seen.has('daily') && <div hidden={tab !== 'daily'}><Daily data={view} setDaily={store.setDaily} /></div>}
          {seen.has('abg') && <div hidden={tab !== 'abg'}><Abg data={view} setAbg={store.setAbg} /></div>}
        </>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-ink/10 bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-5xl grid-cols-5">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => go(k)} className={`relative py-4 text-[13px] font-semibold sm:text-sm ${tab === k ? 'text-brand' : 'text-ink/60'}`}>
              {l}{k === 'waiting' && pending.length > 0 && <span className="absolute right-0 top-1 rounded-full bg-gold px-1.5 text-[10px] font-bold leading-4 text-ink">{pending.length}</span>}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}

export default function App() {
  const [authed, setAuthed] = useState(() => !!getToken())
  const logout = useCallback(() => { setToken(null); setAuthed(false) }, [])
  return authed ? <Tracker onLogout={logout} /> : <Login onLogin={() => setAuthed(true)} />
}