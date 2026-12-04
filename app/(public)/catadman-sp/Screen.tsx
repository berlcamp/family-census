import { cn } from '@/lib/utils'

/**
 * One screen, as in the car-rental app: a blue hero on top, a pale sheet
 * sliding up over it. On a laptop the whole page turns blue and the sheet
 * becomes a wide rounded panel.
 */
export default function Screen({
  hero,
  children,
  wide = false
}: {
  hero: React.ReactNode
  children: React.ReactNode
  wide?: boolean
}) {
  return (
    <div
      className={cn(
        'mx-auto flex min-h-svh w-full max-w-md flex-col md:min-h-0 md:px-8 md:pb-12 md:pt-6',
        wide ? 'md:max-w-5xl' : 'md:max-w-xl'
      )}
    >
      <header className="brand-gradient screen-hero px-5 pb-12 pt-[max(env(safe-area-inset-top),0.75rem)] text-white md:px-2 md:pb-8">
        {hero}
      </header>
      <main className="sheet relative -mt-7 flex-1 rounded-t-[1.75rem] px-4 pb-[max(env(safe-area-inset-bottom),2.5rem)] pt-5 md:mt-0 md:flex-none md:rounded-[2rem] md:p-8 md:shadow-2xl md:shadow-blue-950/30">
        <div className="rise-in space-y-4">{children}</div>
      </main>
    </div>
  )
}

export function Brand() {
  return (
    <div className="flex h-14 items-center gap-2.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-blue-700 shadow-lg shadow-blue-950/30">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[0.95rem] font-bold tracking-tight">Catadman-Manabay</span>
        <span className="block text-[0.7rem] font-medium text-blue-100">SP List · Ozamiz City</span>
      </span>
    </div>
  )
}
