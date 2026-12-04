import { COOKIE, isValidSession } from '@/lib/server/catadmanSpAccess'
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import { cookies } from 'next/headers'
import { Toaster } from 'react-hot-toast'
import './catadman-sp.css'
import PasscodeGate from './PasscodeGate'
import VoterSpList from './VoterSpList'

export const dynamic = 'force-dynamic'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })

export const metadata: Metadata = {
  title: 'Catadman-Manabay · SP List',
  robots: { index: false, follow: false }
}

export const viewport: Viewport = {
  themeColor: '#071d4f',
  viewportFit: 'cover',
  width: 'device-width',
  initialScale: 1
}

export default async function CatadmanSpPage() {
  const signedIn = isValidSession((await cookies()).get(COOKIE)?.value)

  return (
    <div className={`${inter.variable} cm-root screen-page min-h-svh antialiased`}>
      {signedIn ? <VoterSpList /> : <PasscodeGate />}
      <Toaster
        position="top-center"
        toastOptions={{
          className: '!rounded-2xl !text-[0.95rem] !shadow-lg',
          style: { fontFamily: 'var(--font-inter), ui-sans-serif, system-ui' }
        }}
      />
    </div>
  )
}
