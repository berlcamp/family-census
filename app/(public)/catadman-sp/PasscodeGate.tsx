'use client'

import { cn } from '@/lib/utils'
import { AlertCircle, Loader2, LockKeyhole } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import Screen, { Brand } from './Screen'
import { button, card, input, label } from './styles'

export default function PasscodeGate() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!code.trim()) return
    setPending(true)
    setError(undefined)
    try {
      const res = await fetch('/api/catadman-sp/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code })
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Could not sign in.')
      router.refresh()
    } catch (err) {
      setError((err as Error).message)
      setCode('')
      setPending(false)
    }
  }

  return (
    <Screen
      hero={
        <>
          <Brand />
          <p className="mt-4 text-2xl font-bold tracking-tight">Enter passcode</p>
          <p className="mt-1 text-sm text-blue-100">
            This page lists the barangay&apos;s names and their service providers.
          </p>
        </>
      }
    >
      <form onSubmit={submit} className={cn(card, 'space-y-4 p-4 md:p-6')}>
        <div className="flex items-center gap-3">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-600">
            <LockKeyhole className="size-6" />
          </div>
          <p className="text-[0.95rem] text-slate-600">Ask your coordinator for the code.</p>
        </div>

        {error && (
          <p role="alert" className="flex items-center gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
            <AlertCircle className="size-4 shrink-0" /> {error}
          </p>
        )}

        <div>
          <label htmlFor="passcode" className={label}>
            Passcode
          </label>
          <input
            id="passcode"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={!!error}
            className={cn(input, 'tabular text-center text-xl tracking-[0.4em]')}
            placeholder="••••••"
          />
        </div>

        <button type="submit" disabled={pending || !code.trim()} className={button}>
          {pending && <Loader2 className="size-5 animate-spin" />}
          Continue
        </button>
      </form>
    </Screen>
  )
}
