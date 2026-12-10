'use client'

import OwnerMark from '@/components/OwnerMark'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { isOwner } from '@/lib/constants'
import { useAppSelector } from '@/lib/redux/hook'
import { supabase } from '@/lib/supabase/client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'

type Person = {
  name: string
  role: string
  registered: boolean
  ap: boolean
}

type Item = {
  id: number
  household_id: number
  household: string | null
  town: string
  barangay: string
  purok: string | null
  location_id: number | null
  sp: string | null
  all_nr: boolean
  head: string
  people: Person[]
  has_ap: boolean
  /** Cleared on this visit (still listed, so it can be undone). */
  cleared?: boolean
}

// Largest number of families sent in one request.
const BATCH = 300

async function api(path: string, init?: RequestInit) {
  const {
    data: { session }
  } = await supabase.auth.getSession()
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session?.access_token ?? ''}`
    }
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error ?? response.statusText)
  return body
}

export default function ForCheckingPage() {
  const user = useAppSelector((s) => s.user.user)
  const router = useRouter()
  const allowed = isOwner(user?.email)

  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [town, setTown] = useState('OZAMIZ CITY')
  const [barangay, setBarangay] = useState('')
  const [search, setSearch] = useState('')
  const [apOnly, setApOnly] = useState(true)
  const [saving, setSaving] = useState<Set<number>>(new Set())
  const [confirmAll, setConfirmAll] = useState(false)

  useEffect(() => {
    if (!user) return
    if (!allowed) router.replace('/')
  }, [router, user, allowed])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const body = await api('/api/for-checking')
      setItems(body.items)
    } catch (e) {
      toast.error(`Could not load the families: ${(e as Error).message}`)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (allowed) load()
  }, [allowed, load])

  // Families counted everywhere below: the AP filter applies to all counts.
  const counted = useMemo(
    () => (apOnly ? items.filter((i) => i.has_ap) : items),
    [items, apOnly]
  )

  // Every town/barangay in the list; "left" follows the AP filter.
  const groupBy = useCallback(
    (key: 'town' | 'barangay', list: Item[]) => {
      const left = new Map<string, number>()
      for (const i of list) {
        const pending = !i.cleared && (!apOnly || i.has_ap) ? 1 : 0
        left.set(i[key], (left.get(i[key]) ?? 0) + pending)
      }
      return [...left.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    },
    [apOnly]
  )
  const towns = useMemo(() => groupBy('town', items), [groupBy, items])
  const barangays = useMemo(
    () => groupBy('barangay', items.filter((i) => i.town === town)),
    [groupBy, items, town]
  )

  const totalLeft = counted.filter((i) => !i.cleared).length

  const visible = useMemo(() => {
    if (!town || !barangay) return []
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    return counted
      .filter((i) => i.town === town && i.barangay === barangay)
      .filter((i) => {
        const text = [i.household ?? '', i.sp ?? '', ...i.people.map((p) => p.name)]
          .join(' ')
          .toLowerCase()
        return words.every((w) => text.includes(w))
      })
      .sort((a, b) => a.head.localeCompare(b.head))
  }, [counted, town, barangay, search])
  const pending = visible.filter((i) => !i.cleared)

  const setForChecking = async (targets: Item[], forChecking: boolean) => {
    if (targets.length === 0) return
    const allIds = targets.map((t) => t.id)
    setSaving((prev) => new Set([...prev, ...allIds]))
    let saved = 0
    try {
      for (let n = 0; n < allIds.length; n += BATCH) {
        const body = await api('/api/for-checking', {
          method: 'POST',
          body: JSON.stringify({
            ids: allIds.slice(n, n + BATCH),
            for_checking: forChecking
          })
        })
        const updated = new Set<number>(body.updated)
        saved += updated.size
        setItems((prev) =>
          prev.map((i) => (updated.has(i.id) ? { ...i, cleared: !forChecking } : i))
        )

        // Keep a record of which families changed, in the barangay's user logs.
        const done = targets.filter((t) => updated.has(t.id))
        if (done.length > 0) {
          const { error } = await supabase.rpc('log_action', {
            p_location_id: done[0].location_id,
            p_system_user_id: user?.system_user_id,
            p_user_name: user?.name,
            p_action: forChecking ? 'Marked For Checking' : 'Cleared For Checking',
            p_details: `Family IDs: ${done.map((t) => t.id).join(', ')}`
          })
          if (error) console.error('Could not log the change:', error)
        }
      }
      if (saved < allIds.length) {
        toast.error(
          `${allIds.length - saved} already changed elsewhere. Reload the page to see the latest.`
        )
      } else if (saved > 1) {
        toast.success(`${saved.toLocaleString()} families cleared.`)
      }
    } catch (e) {
      toast.error(`Could not save: ${(e as Error).message}`)
    }
    setSaving((prev) => {
      const next = new Set(prev)
      allIds.forEach((id) => next.delete(id))
      return next
    })
  }

  if (!allowed) return null

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          For Checking Review <OwnerMark />
        </h1>
        <p className="text-sm text-muted-foreground">
          Families marked &quot;for checking&quot;. Reports counts them, but the
          AR (Ozamiz) PDFs leave them out. Clear the mark on a family that is
          correct, and it will print if it has an AP member. Leave the others as
          they are.
        </p>
        {!loading && (
          <p className="text-sm mt-1">
            <span className="font-medium">{totalLeft.toLocaleString()}</span> left
            in all municipalities
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={town}
          onValueChange={(v) => {
            setTown(v)
            setBarangay('')
          }}
        >
          <SelectTrigger className="w-64">
            <SelectValue placeholder="Municipality" />
          </SelectTrigger>
          <SelectContent>
            {towns.map(([t, left]) => (
              <SelectItem key={t} value={t}>
                {t} · {left.toLocaleString()} left
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          key={town}
          value={barangay}
          onValueChange={setBarangay}
          disabled={!town || barangays.length === 0}
        >
          <SelectTrigger className="w-72">
            <SelectValue placeholder="Barangay" />
          </SelectTrigger>
          <SelectContent>
            {barangays.map(([b, left]) => (
              <SelectItem key={b} value={b}>
                {b} · {left.toLocaleString()} left
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, household or SP"
          className="w-64"
        />

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={apOnly}
            onChange={(e) => setApOnly(e.target.checked)}
          />
          Only families with an AP member
        </label>
      </div>

      {loading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : !barangay ? (
        <div className="text-sm text-muted-foreground">
          Choose a barangay to see its families.
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>
            {visible.length.toLocaleString()} shown ·{' '}
            {pending.length.toLocaleString()} still for checking
          </span>
          {pending.length > 1 && (
            <Button
              size="sm"
              variant="outline"
              disabled={saving.size > 0}
              onClick={() => setConfirmAll(true)}
            >
              Clear all {pending.length.toLocaleString()} shown
            </Button>
          )}
        </div>
      )}

      <div className="space-y-2">
        {!loading &&
          visible.map((i) => (
            <FamilyCard
              key={i.id}
              item={i}
              saving={saving.has(i.id)}
              onClear={() => setForChecking([i], false)}
              onUndo={() => setForChecking([i], true)}
            />
          ))}
      </div>

      <Dialog open={confirmAll} onOpenChange={setConfirmAll}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Clear {pending.length.toLocaleString()} families?
            </DialogTitle>
            <DialogDescription>
              This removes the &quot;for checking&quot; mark from every family
              shown in {barangay}. Those with an AP member will print in the AR
              PDFs.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmAll(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setConfirmAll(false)
                setForChecking(pending, false)
              }}
            >
              Clear {pending.length.toLocaleString()} families
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function FamilyCard({
  item,
  saving,
  onClear,
  onUndo
}: {
  item: Item
  saving: boolean
  onClear: () => void
  onUndo: () => void
}) {
  return (
    <div
      className={`border rounded-md p-3 text-sm grid gap-3 md:grid-cols-[1fr_1fr_auto] ${
        item.cleared ? 'border-green-500 bg-green-50 dark:bg-green-950/30' : ''
      }`}
    >
      <div className="space-y-1">
        <div className="text-xs uppercase text-muted-foreground">
          Head of family
        </div>
        <div className="font-semibold">{item.head}</div>
        <div className="text-xs text-muted-foreground">
          Household: {item.household || '—'} · Purok: {item.purok || '—'}
        </div>
        <div className="text-xs text-muted-foreground">SP: {item.sp || '—'}</div>
        <div className="flex flex-wrap gap-1">
          {item.has_ap ? (
            <Tag color="green">Has AP member</Tag>
          ) : (
            <Tag color="orange">No AP member</Tag>
          )}
          {item.all_nr && <Tag color="orange">All NR</Tag>}
        </div>
      </div>

      <ul className="space-y-0.5">
        {item.people.map((p, n) => (
          <li key={n}>
            {p.name}{' '}
            <span className="text-xs text-muted-foreground">
              {p.role} · {p.registered ? 'Registered' : 'Not registered'}
            </span>{' '}
            {p.ap && <Tag color="green">AP</Tag>}
          </li>
        ))}
      </ul>

      <div className="flex md:flex-col gap-2 md:w-32">
        {item.cleared ? (
          <>
            <div className="text-xs font-medium">Cleared</div>
            <Button size="sm" variant="outline" disabled={saving} onClick={onUndo}>
              Undo
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            className="bg-green-600 hover:bg-green-700 text-white"
            disabled={saving}
            onClick={onClear}
          >
            Clear mark
          </Button>
        )}
        {item.location_id && (
          <Button size="sm" variant="outline" asChild>
            <Link href={`/households/${item.location_id}`} target="_blank">
              Open barangay
            </Link>
          </Button>
        )}
      </div>
    </div>
  )
}

function Tag({
  color,
  children
}: {
  color: 'green' | 'orange'
  children: React.ReactNode
}) {
  const cls =
    color === 'green'
      ? 'bg-green-100 text-green-700'
      : 'bg-orange-100 text-orange-700'
  return <span className={`text-xs px-2 py-0.5 rounded ${cls}`}>{children}</span>
}
