import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AnimatePresence, motion } from 'framer-motion'
import { friendlyError, supabase } from '../lib/supabase'
import { useSnapshot, useVotes } from '../lib/live'
import { useBackClose } from '../lib/back'
import { Backdrop, Spinner, Wordmark } from '../components/ui'
import Live from './Live'
import Categories from './Categories'
import People from './People'

type Tab = 'live' | 'categories' | 'people'

function useAdminSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session || session.user.is_anonymous) {
      setIsAdmin(null)
      return
    }
    supabase.rpc('is_admin').then(({ data }) => setIsAdmin(!!data))
  }, [session])

  return { session, isAdmin, loading }
}

export default function Admin() {
  const { session, isAdmin, loading } = useAdminSession()
  const signedIn = !!session && !session.user.is_anonymous

  return (
    <Backdrop>
      <div className="mx-auto min-h-[100dvh] max-w-xl px-4 pt-[max(14px,env(safe-area-inset-top))] pb-28">
        {loading ? (
          <div className="flex min-h-[60dvh] items-center justify-center text-muted">
            <Spinner />
          </div>
        ) : !signedIn ? (
          <Login />
        ) : isAdmin === null ? (
          <div className="flex min-h-[60dvh] items-center justify-center text-muted">
            <Spinner />
          </div>
        ) : !isAdmin ? (
          <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 text-center">
            <Wordmark />
            <p className="text-muted">Esta cuenta ({session!.user.email}) no es admin.</p>
            <button className="btn btn-ghost" onClick={() => supabase.auth.signOut()}>
              Salir
            </button>
          </div>
        ) : (
          <Panel email={session!.user.email ?? ''} />
        )}
      </div>
    </Backdrop>
  )
}

function Login() {
  const [email, setEmail] = useState(() => localStorage.getItem('sanjos-admin-email') ?? '')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async () => {
    setBusy(true)
    setError(null)
    localStorage.setItem('sanjos-admin-email', email.trim())
    const { error: e } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}${import.meta.env.BASE_URL}admin` },
    })
    setBusy(false)
    if (e) setError(friendlyError(e))
    else setStep('code')
  }

  const verify = async () => {
    setBusy(true)
    setError(null)
    const { error: e } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    setBusy(false)
    if (e) setError('Código inválido o vencido.')
  }

  return (
    <div className="flex min-h-[80dvh] flex-col items-center justify-center">
      <Wordmark size="lg" />
      <p className="mt-2 text-xs uppercase tracking-[0.3em] text-gold/70">Admin</p>
      <div className="mt-10 w-full max-w-sm space-y-3">
        {step === 'email' ? (
          <>
            <input
              className="field"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="Tu mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button className="btn btn-gold w-full" disabled={!email.includes('@') || busy} onClick={send}>
              {busy ? <Spinner /> : 'Mandame el acceso'}
            </button>
          </>
        ) : (
          <>
            <p className="text-center text-sm leading-relaxed text-muted">
              Te mandamos un mail a <span className="text-cream">{email}</span>. Abrilo en este celular y tocá el
              link, o escribí acá el código si viene uno.
            </p>
            <input
              className="field text-center text-2xl tracking-[0.4em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="······"
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
            <button className="btn btn-gold w-full" disabled={code.length < 6 || busy} onClick={verify}>
              {busy ? <Spinner /> : 'Entrar'}
            </button>
            <button className="btn btn-ghost btn-sm w-full" onClick={() => setStep('email')}>
              Volver
            </button>
          </>
        )}
        {error && <p className="text-center text-sm text-[#f0a596]">{error}</p>}
      </div>
    </div>
  )
}

function Panel({ email }: { email: string }) {
  const [tab, setTab] = useState<Tab>('live')
  const snap = useSnapshot(true)
  const { votes } = useVotes(true)
  const [menu, setMenu] = useState(false)
  useBackClose(() => setTab('live'), tab !== 'live')

  return (
    <>
      <header className="flex items-center justify-between py-2">
        <Wordmark size="sm" />
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${snap.connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`}
            title={snap.connected ? 'En vivo' : 'Reconectando'}
          />
          <button className="btn btn-ghost btn-sm" aria-label="Ajustes" onClick={() => setMenu(true)}>
            ⚙︎
          </button>
        </div>
      </header>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="pt-2"
        >
          {tab === 'live' && <Live snap={snap} votes={votes} />}
          {tab === 'categories' && <Categories snap={snap} />}
          {tab === 'people' && <People snap={snap} />}
        </motion.div>
      </AnimatePresence>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink/90 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-xl grid-cols-3">
          {(
            [
              ['live', 'En vivo'],
              ['categories', 'Ternas'],
              ['people', 'Personas'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`relative py-4 text-sm font-semibold ${tab === k ? 'text-gold' : 'text-muted'}`}
            >
              {label}
              {tab === k && <motion.span layoutId="tabbar" className="absolute inset-x-8 top-0 h-[2px] bg-gold" />}
            </button>
          ))}
        </div>
      </nav>

      <AnimatePresence>{menu && <Settings email={email} onClose={() => setMenu(false)} />}</AnimatePresence>
    </>
  )
}

function Settings({ email, onClose }: { email: string; onClose: () => void }) {
  useBackClose(onClose)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const PHRASE = 'BORRAR'

  const wipe = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('reset_all_votes')
    setBusy(false)
    setMsg(error ? friendlyError(error) : 'Listo: se borraron todos los votos y rondas.')
    setTyped('')
  }

  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        className="w-full max-w-xl rounded-t-3xl border border-line bg-ink-2 p-6 pb-[max(24px,env(safe-area-inset-bottom))]"
        initial={{ y: 60 }}
        animate={{ y: 0 }}
        exit={{ y: 60 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-2xl">Ajustes</h3>
        <p className="mt-1 text-sm text-muted">Sesión: {email}</p>
        <div className="mt-6 rounded-2xl border border-[#6b2b24]/70 p-4">
          <p className="font-semibold text-[#f0a596]">Borrar todos los votos</p>
          <p className="mt-1 text-sm text-muted">
            Borra todas las rondas y votos (las ternas y personas quedan). Escribí <b className="text-cream">{PHRASE}</b> para
            confirmar.
          </p>
          <input className="field mt-3" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={PHRASE} />
          <button className="btn btn-danger mt-3 w-full" disabled={typed !== PHRASE || busy} onClick={wipe}>
            {busy ? <Spinner /> : 'Borrar todo'}
          </button>
          {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
        </div>
        <div className="mt-4 flex gap-2">
          <button className="btn btn-ghost flex-1" onClick={() => supabase.auth.signOut()}>
            Cerrar sesión
          </button>
          <button className="btn btn-gold flex-1" onClick={onClose}>
            Listo
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}
