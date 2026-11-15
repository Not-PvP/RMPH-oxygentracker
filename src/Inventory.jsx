import { useState } from 'react'
import { TYPES, abgRows, inventory, niceDate, shortDate, todayISO } from './lib'
import { downloadAbgPdf, downloadInventoryPdf } from './pdf'
import { NumCell, field } from './ui'

const Date2 = ({ iso }) => <><span className="sm:hidden">{shortDate(iso)}</span><span className="hidden sm:inline">{niceDate(iso)}</span></>

const th = 'px-3 py-3 font-semibold'
const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0)

function DateRange({ from, to, setFrom, setTo }) {
  return (
    <>
      <label className="text-sm font-medium">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} /></label>
      <label className="text-sm font-medium">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} /></label>
    </>
  )
}

function StartingBalances({ settings, saveSettings }) {
  const [f, setF] = useState(null)
  const cur = f ?? settings
  const set = (k, v) => setF({ ...cur, [k]: v })
  const num = (k) => (
    <input type="number" min="0" value={cur[k] ?? 0} onChange={(e) => set(k, Math.max(0, parseInt(e.target.value, 10) || 0))} className={field + ' w-28'} />
  )
  const ok = cur.date && [cur.MO2, cur.Portable, cur.ABG].every(Number.isInteger)
  return (
    <details className="rounded-2xl bg-white p-4 shadow-sm">
      <summary className="cursor-pointer font-semibold">Starting balances (first day: {niceDate(settings.date)})</summary>
      <p className="mt-2 text-sm text-ink/60">The number of tanks already in the hospital at the start of the first day. Every day after it is carried over automatically.</p>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <label className="text-sm font-medium">First day<input type="date" value={cur.date} onChange={(e) => set('date', e.target.value)} className={field} /></label>
        <label className="text-sm font-medium">MO2{num('MO2')}</label>
        <label className="text-sm font-medium">Portable{num('Portable')}</label>
        <label className="text-sm font-medium">ABG{num('ABG')}</label>
        <button disabled={!f || !ok} onClick={() => { saveSettings(cur); setF(null) }} className="rounded-xl bg-brand px-5 py-2.5 font-bold text-white disabled:opacity-40">Save</button>
      </div>
    </details>
  )
}

function TypeTable({ type, rows, setDaily }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-extrabold">{type === 'MO2' ? 'MO2' : 'Portable'}</h2>
      <div className="space-y-2 sm:hidden">
        {rows.map((r) => {
          const save = (f, value) => setDaily(r.date, type, f, value)
          return (
            <div key={r.date} className="rounded-2xl bg-white p-3 shadow-sm">
              <div className="flex items-baseline justify-between">
                <p className="font-bold">{niceDate(r.date)}</p>
                <p className="text-sm text-ink/60">Beg {r.begin} · Total {r.total}</p>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-xs font-medium text-ink/60">Delivery
                  {r.counted ? <p className="py-2 text-base font-bold text-brand">{r.delivered} <span className="text-xs font-medium text-ink/50">from tank list</span></p>
                    : <NumCell full value={r.manualDelivered} onSave={(v) => save('delivered', v)} label={`${type} delivery ${r.date}`} />}
                </label>
                <label className="text-xs font-medium text-ink/60">Return<NumCell full value={r.manualReturned} onSave={(v) => save('returned', v)} label={`${type} return ${r.date}`} /></label>
                <label className="text-xs font-medium text-ink/60">Replace<NumCell full value={r.replace} onSave={(v) => save('replace', v)} label={`${type} replace ${r.date}`} /></label>
                <label className="text-xs font-medium text-ink/60">Pull out<NumCell full value={r.pullOut} onSave={(v) => save('pullOut', v)} label={`${type} pull out ${r.date}`} /></label>
              </div>
              <p className="mt-2 text-right text-sm text-ink/60">End balance <b className={`text-2xl ${r.end < 0 ? 'text-alert' : 'text-ink'}`}>{r.end}</b></p>
            </div>
          )
        })}
        <div className="rounded-2xl bg-yellow-200 p-3 text-sm font-bold">
          Total: delivery {sum(rows, 'delivered')} · return {sum(rows, 'returned')} · replace {sum(rows, 'replace')} · pull out {sum(rows, 'pullOut')}
        </div>
      </div>
      <div className="hidden overflow-x-auto rounded-2xl bg-white shadow-sm sm:block">
        <table className="w-full text-center text-sm">
          <thead className="bg-yellow-200 text-ink">
            <tr>{['Date', 'Beg bal', 'Delivery', 'Replace', 'Total', 'Return', 'Pull out', 'End bal'].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const save = (field, value) => setDaily(r.date, type, field, value)
              return (
                <tr key={r.date} className="border-b border-ink/5">
                  <td className="px-3 py-2 text-left font-semibold">{niceDate(r.date)}</td>
                  <td className="px-3 py-2">{r.begin}</td>
                  <td className="px-3 py-2">
                    {r.counted
                      ? <span title="Counted from the tank numbers typed in Deliver" className="font-bold text-brand">{r.delivered}</span>
                      : <NumCell value={r.manualDelivered} onSave={(v) => save('delivered', v)} label={`${type} delivery ${r.date}`} />}
                  </td>
                  <td className="px-3 py-2"><NumCell value={r.replace} onSave={(v) => save('replace', v)} label={`${type} replace ${r.date}`} /></td>
                  <td className="px-3 py-2">{r.total}</td>
                  <td className="px-3 py-2"><NumCell value={r.manualReturned} onSave={(v) => save('returned', v)} label={`${type} return ${r.date}`} /></td>
                  <td className="px-3 py-2"><NumCell value={r.pullOut} onSave={(v) => save('pullOut', v)} label={`${type} pull out ${r.date}`} /></td>
                  <td className={`px-3 py-2 text-base font-extrabold ${r.end < 0 ? 'text-alert' : ''}`}>{r.end}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="bg-yellow-200 font-bold">
              <td className="px-3 py-3 text-left">Total</td><td />
              <td className="px-3 py-3">{sum(rows, 'delivered')}</td><td className="px-3 py-3">{sum(rows, 'replace')}</td><td />
              <td className="px-3 py-3">{sum(rows, 'returned')}</td><td className="px-3 py-3">{sum(rows, 'pullOut')}</td><td />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

export function Daily({ data, setDaily, saveSettings }) {
  const [from, setFrom] = useState(todayISO().slice(0, 8) + '01')
  const [to, setTo] = useState(todayISO())
  const [filter, setFilter] = useState('All')
  const valid = from && to && from <= to
  const types = filter === 'All' ? TYPES : [filter]
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
        <label className="text-sm font-medium">Tank type
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className={field}>
            <option value="All">All (MO2 and Portable)</option><option value="MO2">MO2 only</option><option value="Portable">Portable only</option>
          </select>
        </label>
        <button onClick={() => downloadInventoryPdf(data, from, to, filter)} disabled={!valid}
          className="rounded-xl bg-brand px-5 py-2.5 font-bold text-white disabled:opacity-40">Download record (PDF)</button>
      </div>
      <p className="text-sm text-ink/60">Type the Return count each day. Delivery is counted from the tank numbers entered in Deliver; for tanks without numbers (such as Portable), type the delivery count here.</p>
      <StartingBalances settings={data.settings} saveSettings={saveSettings} />
      {!valid ? <p className="rounded-2xl bg-white p-6 text-center text-ink/60">Choose a valid date range.</p>
        : types.map((t) => <TypeTable key={t} type={t} rows={inventory(data, t, from, to)} setDaily={setDaily} />)}
    </div>
  )
}

export function Abg({ data, setAbg }) {
  const [from, setFrom] = useState(todayISO().slice(0, 8) + '01')
  const [to, setTo] = useState(todayISO())
  const valid = from && to && from <= to
  const rows = valid ? abgRows(data, from, to) : []
  const today = abgRows(data, todayISO(), todayISO())[0]
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-sm font-medium text-ink/60">ABG on hand today</p>
          <p className="mt-1 text-3xl font-extrabold text-brand">{today ? today.end : data.settings.ABG || 0}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
        <button onClick={() => downloadAbgPdf(data, from, to)} disabled={!valid}
          className="rounded-xl bg-brand px-5 py-2.5 font-bold text-white disabled:opacity-40">Download record (PDF)</button>
      </div>
      <p className="text-sm text-ink/60">Type how many ABG were delivered and how many were consumed each day. The balance carries over to the next day.</p>
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        {!rows.length ? <p className="p-6 text-center text-ink/60">Choose a valid date range.</p> : (
          <table className="w-full text-center text-sm">
            <thead className="bg-yellow-200"><tr>{['Date', 'Beg bal', 'Delivered (+)', 'Consumed (−)', 'End bal'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.date} className="border-b border-ink/5">
                  <td className="px-2 sm:px-3 py-2 text-left font-semibold"><Date2 iso={r.date} /></td>
                  <td className="px-2 sm:px-3 py-2">{r.begin}</td>
                  <td className="px-2 sm:px-3 py-2"><NumCell value={r.manualDelivered} onSave={(v) => setAbg(r.date, 'delivered', v)} label={`ABG delivered ${r.date}`} /></td>
                  <td className="px-2 sm:px-3 py-2"><NumCell value={r.manualConsumed} onSave={(v) => setAbg(r.date, 'consumed', v)} label={`ABG consumed ${r.date}`} /></td>
                  <td className={`px-2 sm:px-3 py-2 text-base font-extrabold ${r.end < 0 ? 'text-alert' : ''}`}>{r.end}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="bg-yellow-200 font-bold">
              <td className="px-2 sm:px-3 py-3 text-left">Total</td><td />
              <td className="px-2 sm:px-3 py-3">{sum(rows, 'delivered')}</td><td className="px-2 sm:px-3 py-3">{sum(rows, 'consumed')}</td><td />
            </tr></tfoot>
          </table>
        )}
      </div>
      {rows.some((r) => r.end < 0) && <p className="text-sm font-medium text-alert">A negative balance means more were consumed than were on hand. Check the numbers for that day or the day before.</p>}
    </div>
  )
}
