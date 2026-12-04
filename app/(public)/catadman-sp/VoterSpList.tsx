'use client'

import { cn } from '@/lib/utils'
import {
  AlertCircle,
  Check,
  Loader2,
  LogOut,
  MapPin,
  RotateCw,
  Search,
  UserRoundX,
  X
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import Screen, { Brand } from './Screen'
import { card, heroIconButton, inputSm, outlineButton } from './styles'

type Voter = { id: number; fullname: string; sp_id: number | null; purok: string | null }
type Provider = { id: number; name: string; barangay: string | null; local: boolean }

const PAGE_SIZE = 50
const NO_SP = 'none'
const NO_PUROK = 'none'
const ALL = ''

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

class SignedOut extends Error {}

async function api<T>(init?: RequestInit): Promise<T> {
  const res = await fetch('/api/catadman-sp', {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
    cache: 'no-store'
  })
  const json = await res.json().catch(() => ({}))
  if (res.status === 401) throw new SignedOut(json.error)
  if (!res.ok) throw new Error(json.error || 'Something went wrong.')
  return json as T
}

export default function VoterSpList() {
  const router = useRouter()
  const [voters, setVoters] = useState<Voter[] | null>(null)
  const [providers, setProviders] = useState<Provider[]>([])
  const [loadError, setLoadError] = useState<string>()
  const [saving, setSaving] = useState<Set<number>>(new Set())
  const [justSaved, setJustSaved] = useState<number | null>(null)

  const [name, setName] = useState('')
  const [purok, setPurok] = useState(ALL)
  const [sp, setSp] = useState(ALL)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const deferredName = useDeferredValue(name)

  const signedOut = useCallback(() => {
    toast.error('Please enter the passcode again.')
    router.refresh()
  }, [router])

  const load = useCallback(async () => {
    setLoadError(undefined)
    setVoters(null)
    try {
      const data = await api<{ voters: Voter[]; providers: Provider[] }>()
      setVoters(data.voters)
      setProviders(data.providers)
    } catch (e) {
      if (e instanceof SignedOut) return signedOut()
      setLoadError((e as Error).message)
    }
  }, [signedOut])

  useEffect(() => {
    load()
  }, [load])

  async function logout() {
    await fetch('/api/catadman-sp/session', { method: 'DELETE' }).catch(() => {})
    router.refresh()
  }

  const spById = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers])
  const spLabel = useCallback(
    (id: number | null) => (id == null ? 'NO SP' : spById.get(id)?.name ?? `SP #${id} (not in SP list)`),
    [spById]
  )

  const localSps = useMemo(
    () => providers.filter((p) => p.local).sort((a, b) => collator.compare(a.name, b.name)),
    [providers]
  )
  const otherSps = useMemo(
    () => providers.filter((p) => !p.local).sort((a, b) => collator.compare(a.name, b.name)),
    [providers]
  )

  // Filter options with counts
  const puroks = useMemo(() => {
    const counts = new Map<string, number>()
    let none = 0
    for (const v of voters ?? []) {
      if (v.purok) counts.set(v.purok, (counts.get(v.purok) ?? 0) + 1)
      else none++
    }
    return {
      list: [...counts.entries()].sort((a, b) => collator.compare(a[0], b[0])),
      none
    }
  }, [voters])

  const spFilterOptions = useMemo(() => {
    const counts = new Map<number, number>()
    let none = 0
    for (const v of voters ?? []) {
      if (v.sp_id == null) none++
      else counts.set(v.sp_id, (counts.get(v.sp_id) ?? 0) + 1)
    }
    const ids = new Set([...counts.keys(), ...localSps.map((p) => p.id)])
    return {
      list: [...ids]
        .map((id) => ({ id, name: spLabel(id), count: counts.get(id) ?? 0 }))
        .sort((a, b) => collator.compare(a.name, b.name)),
      none
    }
  }, [voters, localSps, spLabel])

  const filtered = useMemo(() => {
    if (!voters) return []
    const words = deferredName.trim().toUpperCase().split(/[\s,]+/).filter(Boolean)
    return voters
      .filter((v) => {
        if (words.length) {
          const n = v.fullname.toUpperCase()
          if (!words.every((w) => n.includes(w))) return false
        }
        if (purok === NO_PUROK ? v.purok != null : purok !== ALL && v.purok !== purok) return false
        if (sp === NO_SP ? v.sp_id != null : sp !== ALL && String(v.sp_id) !== sp) return false
        return true
      })
      .sort((a, b) => collator.compare(a.fullname, b.fullname))
  }, [voters, deferredName, purok, sp])

  useEffect(() => setLimit(PAGE_SIZE), [deferredName, purok, sp])

  const total = voters?.length ?? 0
  const withoutSp = voters?.filter((v) => v.sp_id == null).length ?? 0
  const filtering = name.trim() !== '' || purok !== ALL || sp !== ALL

  async function changeSp(voter: Voter, value: string) {
    const spId = value === NO_SP ? null : Number(value)
    if (spId === voter.sp_id) return
    const before = voter.sp_id
    const setVoterSp = (id: number | null) =>
      setVoters((list) => list?.map((v) => (v.id === voter.id ? { ...v, sp_id: id } : v)) ?? null)

    setVoterSp(spId)
    setSaving((s) => new Set(s).add(voter.id))
    try {
      const res = await api<{ familiesUpdated: number }>({
        method: 'PATCH',
        body: JSON.stringify({ voterId: voter.id, spId })
      })
      const fam = res.familiesUpdated
      toast.success(
        `${voter.fullname} → ${spLabel(spId)}` +
          (fam > 0 ? ` · ${fam} ${fam === 1 ? 'family' : 'families'} updated` : '')
      )
      setJustSaved(voter.id)
      setTimeout(() => setJustSaved((id) => (id === voter.id ? null : id)), 1800)
    } catch (e) {
      setVoterSp(before)
      if (e instanceof SignedOut) return signedOut()
      toast.error((e as Error).message)
    } finally {
      setSaving((s) => {
        const next = new Set(s)
        next.delete(voter.id)
        return next
      })
    }
  }

  return (
    <Screen
      wide
      hero={
        <>
          <div className="flex items-center justify-between gap-3">
            <Brand />
            <button type="button" onClick={logout} aria-label="Sign out" className={heroIconButton}>
              <LogOut className="size-5" />
            </button>
          </div>
          <p className="mt-4 text-2xl font-bold tracking-tight">Service Providers</p>
          <p className="mt-1 text-sm text-blue-100">
            Pick an SP from the list to change it.
          </p>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <Stat label="Total" value={voters ? total.toLocaleString() : '—'} />
            <Stat label="With SP" value={voters ? (total - withoutSp).toLocaleString() : '—'} />
            <Stat label="No SP" value={voters ? withoutSp.toLocaleString() : '—'} />
          </div>
        </>
      }
    >
      {/* Filters */}
      <div className={cn(card, 'grid gap-3 p-4 md:grid-cols-[1.4fr_0.8fr_1.2fr]')}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-[1.1rem] -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Search name"
            aria-label="Filter by name"
            className={cn(inputSm, 'pl-10')}
          />
        </div>
        <select
          value={purok}
          onChange={(e) => setPurok(e.target.value)}
          aria-label="Filter by purok"
          disabled={!voters}
          className={cn(inputSm, 'cm-select')}
        >
          <option value={ALL}>All puroks</option>
          {puroks.list.map(([p, n]) => (
            <option key={p} value={p}>
              Purok {p} ({n})
            </option>
          ))}
          {puroks.none > 0 && <option value={NO_PUROK}>No purok ({puroks.none})</option>}
        </select>
        <select
          value={sp}
          onChange={(e) => setSp(e.target.value)}
          aria-label="Filter by SP"
          disabled={!voters}
          className={cn(inputSm, 'cm-select')}
        >
          <option value={ALL}>All SPs</option>
          <option value={NO_SP}>NO SP ({spFilterOptions.none})</option>
          {spFilterOptions.list.map((o) => (
            <option key={o.id} value={String(o.id)}>
              {o.name} ({o.count})
            </option>
          ))}
        </select>
      </div>

      {loadError ? (
        <div className={cn(card, 'flex flex-col items-center gap-3 px-6 py-10 text-center')}>
          <div className="grid size-14 place-items-center rounded-2xl bg-red-50 text-red-600">
            <AlertCircle className="size-7" />
          </div>
          <p className="text-base font-semibold text-slate-900">Couldn&apos;t load the list</p>
          <p className="max-w-xs text-[0.95rem] text-slate-600">{loadError}</p>
          <button type="button" onClick={load} className={outlineButton}>
            <RotateCw className="size-4" /> Try again
          </button>
        </div>
      ) : !voters ? (
        <ListSkeleton />
      ) : (
        <>
          <div className="flex items-center justify-between px-1 pt-1">
            <h2 className="text-sm font-semibold text-slate-500">
              {filtering
                ? `${filtered.length.toLocaleString()} of ${total.toLocaleString()} names`
                : `${total.toLocaleString()} names`}
            </h2>
            {filtering && (
              <button
                type="button"
                onClick={() => {
                  setName('')
                  setPurok(ALL)
                  setSp(ALL)
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-blue-700 hover:bg-blue-50"
              >
                <X className="size-4" /> Clear filters
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className={cn(card, 'flex flex-col items-center gap-3 px-6 py-10 text-center')}>
              <div className="grid size-14 place-items-center rounded-2xl bg-blue-50 text-blue-600">
                <UserRoundX className="size-7" />
              </div>
              <p className="text-base font-semibold text-slate-900">No names match</p>
              <p className="max-w-xs text-[0.95rem] text-slate-600">
                Try a shorter name, or another purok or SP.
              </p>
            </div>
          ) : (
            <ul className={cn(card, 'divide-y divide-slate-100 overflow-hidden')}>
              {filtered.slice(0, limit).map((v) => {
                const isSaving = saving.has(v.id)
                const saved = justSaved === v.id
                const inList = v.sp_id == null || spById.has(v.sp_id)
                return (
                  <li
                    key={v.id}
                    className="grid gap-3 px-4 py-3.5 md:grid-cols-[1fr_minmax(0,22rem)] md:items-center md:gap-6 md:px-5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[0.95rem] font-semibold text-slate-900">{v.fullname}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-[0.8rem] text-slate-500">
                        <MapPin className="size-3.5 shrink-0" />
                        {v.purok ? `Purok ${v.purok}` : 'No purok on record'}
                      </p>
                    </div>
                    <div className="relative">
                      <select
                        value={v.sp_id == null ? NO_SP : String(v.sp_id)}
                        onChange={(e) => changeSp(v, e.target.value)}
                        disabled={isSaving}
                        aria-label={`SP of ${v.fullname}`}
                        className={cn(
                          inputSm,
                          'cm-select font-medium',
                          v.sp_id == null && 'border-amber-300 bg-amber-50 text-amber-800',
                          saved && 'border-emerald-400 ring-4 ring-emerald-500/15'
                        )}
                      >
                        <option value={NO_SP}>NO SP</option>
                        {!inList && v.sp_id != null && (
                          <option value={String(v.sp_id)}>{spLabel(v.sp_id)}</option>
                        )}
                        <optgroup label="Catadman-Manabay SPs">
                          {localSps.map((p) => (
                            <option key={p.id} value={String(p.id)}>
                              {p.name}
                            </option>
                          ))}
                        </optgroup>
                        {otherSps.length > 0 && (
                          <optgroup label="Other barangays">
                            {otherSps.map((p) => (
                              <option key={p.id} value={String(p.id)}>
                                {p.name} · {p.barangay ?? '—'}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      {(isSaving || saved) && (
                        <span className="pointer-events-none absolute right-9 top-1/2 -translate-y-1/2">
                          {isSaving ? (
                            <Loader2 className="size-4 animate-spin text-blue-600" />
                          ) : (
                            <Check className="size-4 text-emerald-600" strokeWidth={3} />
                          )}
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {filtered.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE_SIZE * 2)}
              className={cn(outlineButton, 'h-12 w-full rounded-2xl')}
            >
              Show more · {(filtered.length - limit).toLocaleString()} left
            </button>
          )}
        </>
      )}
    </Screen>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/10 px-3 py-2.5 ring-1 ring-white/15">
      <p className="text-[0.7rem] font-medium uppercase tracking-wide text-blue-100">{label}</p>
      <p className="tabular mt-0.5 text-xl font-bold">{value}</p>
    </div>
  )
}

function ListSkeleton() {
  return (
    <ul className={cn(card, 'divide-y divide-slate-100 overflow-hidden')} aria-busy>
      {Array.from({ length: 8 }).map((_, i) => (
        <li key={i} className="grid gap-3 px-4 py-4 md:grid-cols-[1fr_minmax(0,22rem)] md:items-center md:px-5">
          <div className="space-y-2">
            <div className="skeleton h-4 w-48 rounded-md" />
            <div className="skeleton h-3 w-20 rounded-md" />
          </div>
          <div className="skeleton h-11 rounded-xl" />
        </li>
      ))}
    </ul>
  )
}
