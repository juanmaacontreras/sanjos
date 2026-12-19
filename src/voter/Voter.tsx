import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { friendlyError, supabase, type Person, type Vote } from '../lib/supabase'
import { nomineesOf, useRealtimeRefetch, useSnapshot } from '../lib/live'
import { Avatar, Backdrop, Laurel, Spinner, Wordmark } from '../components/ui'

const ease = [0.22, 1, 0.36, 1] as const

/** Signs in anonymously once per device; the session persists in localStorage. */
function useAnonSession() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uid, setUid] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let retry: number | undefined
    const run = async () => {
      const { data } = await supabase.auth.getSession()
      if (data.session) {
        if (!cancelled) {
          setUid(data.session.user.id)
          setReady(true)
        }
        return
      }
      const { data: d, error: e } = await supabase.auth.signInAnonymously()
      if (cancelled) return
      if (e || !d.user) {
        setError(friendlyError(e))
        retry = window.setTimeout(run, 5000)
        return
      }
      setError(null)
      setUid(d.user.id)
      setReady(true)
    }
    void run()
    return () => {
      cancelled = true
      window.clearTimeout(retry)
    }
  }, [])
  return { ready, error, uid }
}

export default function Voter() {
  const { ready, error: authError, uid } = useAnonSession()
  const snap = useSnapshot(ready)
  const openRound = useMemo(() => snap.rounds.find((r) => r.status === 'open') ?? null, [snap.rounds])
  const category = openRound ? snap.categories.find((c) => c.id === openRound.category_id) ?? null : null
  const nominees = useMemo(() => (category ? nomineesOf(snap, category.id) : []), [snap, category])

  // My vote in the open round.
  const [myVote, setMyVote] = useState<Vote | null>(null)
  const roundId = openRound?.id ?? null
  const fetchMyVote = useCallback(async () => {
    if (!roundId || !uid) {
      setMyVote(null)
      return
    }
    const { data } = await supabase.from('votes').select('*').eq('round_id', roundId).eq('voter_id', uid).maybeSingle()
    setMyVote((data as Vote) ?? null)
  }, [roundId, uid])
  useEffect(() => {
    void fetchMyVote()
  }, [fetchMyVote])
  useRealtimeRefetch('myvote', ['votes'], fetchMyVote, ready && !!roundId)

  // "Closed" interstitial when the round I was looking at closes.
  const [justClosed, setJustClosed] = useState(false)
  const lastRound = useRef<string | null>(null)
  useEffect(() => {
    if (lastRound.current && lastRound.current !== roundId) {
      setJustClosed(true)
      const t = window.setTimeout(() => setJustClosed(false), 3500)
      lastRound.current = roundId
      return () => window.clearTimeout(t)
    }
    lastRound.current = roundId
  }, [roundId])

  const [changing, setChanging] = useState(false)
  useEffect(() => setChanging(false), [roundId])

  let state: 'loading' | 'waiting' | 'voting' | 'voted' | 'closed'
  if (!ready || !snap.loaded) state = 'loading'
  else if (justClosed && !openRound) state = 'closed'
  else if (!openRound || !category) state = 'waiting'
  else if (myVote && !changing) state = 'voted'
  else state = 'voting'

  return (
    <Backdrop>
      <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 pt-[max(20px,env(safe-area-inset-top))]">
        <header className="flex items-center justify-center py-3">
          <AnimatePresence>
            {state !== 'waiting' && state !== 'loading' && (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <Wordmark size="sm" />
              </motion.div>
            )}
          </AnimatePresence>
        </header>
        <main className="flex flex-1 flex-col">
          <AnimatePresence mode="wait">
            {state === 'loading' && <Loading key="loading" error={authError} />}
            {state === 'waiting' && <Waiting key="waiting" />}
            {state === 'closed' && <Closed key="closed" />}
            {state === 'voting' && category && openRound && (
              <Voting
                key={`voting-${openRound.id}`}
                roundId={openRound.id}
                title={category.name}
                description={category.description}
                nominees={nominees}
                initial={myVote?.person_id ?? null}
                onDone={async () => {
                  await fetchMyVote()
                  setChanging(false)
                }}
              />
            )}
            {state === 'voted' && category && myVote && (
              <Voted
                key={`voted-${openRound?.id}`}
                title={category.name}
                person={snap.people.find((p) => p.id === myVote.person_id) ?? null}
                onChange={() => setChanging(true)}
              />
            )}
          </AnimatePresence>
        </main>
        {!snap.connected && snap.loaded && (
          <p className="pb-3 text-center text-[11px] tracking-wide text-muted/70">Reconectando…</p>
        )}
      </div>
    </Backdrop>
  )
}

function Loading({ error }: { error: string | null }) {
  return (
    <motion.div
      className="flex flex-1 flex-col items-center justify-center gap-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <Wordmark size="lg" />
      <p className="text-sm text-muted">{error ? `${error} Reintentando…` : 'Cargando…'}</p>
    </motion.div>
  )
}

function Waiting() {
  return (
    <motion.div
      className="flex flex-1 flex-col items-center justify-center pb-24 text-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
    >
      <div className="relative flex h-64 w-64 items-center justify-center">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="absolute inset-0 rounded-full border border-gold/25"
            initial={{ scale: 0.55, opacity: 0 }}
            animate={{ scale: [0.55, 1.15], opacity: [0, 0.6, 0] }}
            transition={{ duration: 4.5, repeat: Infinity, delay: i * 1.5, ease: 'easeOut' }}
          />
        ))}
        <motion.div
          animate={{ opacity: [0.85, 1, 0.85] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          <Wordmark size="lg" />
        </motion.div>
      </div>
      <Laurel className="mt-2 h-5 w-32 text-gold/60" />
      <p className="mt-6 font-display text-xl italic text-cream/90">Esperando la próxima terna…</p>
      <p className="mt-2 text-sm text-muted">Dejá esta pantalla abierta: cambia sola.</p>
    </motion.div>
  )
}

function Closed() {
  return (
    <motion.div
      className="flex flex-1 flex-col items-center justify-center pb-24 text-center"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4, ease }}
    >
      <Laurel className="h-5 w-32 text-gold/60" />
      <h2 className="mt-5 font-display text-4xl gold-text">Votación cerrada</h2>
      <p className="mt-3 text-muted">Los resultados, en el escenario.</p>
    </motion.div>
  )
}

function Voting(props: {
  roundId: string
  title: string
  description: string | null
  nominees: Person[]
  initial: string | null
  onDone: () => Promise<void>
}) {
  const [selected, setSelected] = useState<string | null>(props.initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const selectedStillThere = props.nominees.some((p) => p.id === selected)

  const pick = (id: string) => {
    setSelected(id)
    setError(null)
    if ('vibrate' in navigator) navigator.vibrate?.(12)
  }

  const submit = async () => {
    if (!selected || busy) return
    setBusy(true)
    setError(null)
    const { error: e } = await supabase.rpc('cast_vote', { p_round_id: props.roundId, p_person_id: selected })
    if (e) {
      setError(friendlyError(e))
      setBusy(false)
      return
    }
    if ('vibrate' in navigator) navigator.vibrate?.([10, 40, 18])
    await props.onDone()
    setBusy(false)
  }

  return (
    <motion.div
      className="flex flex-1 flex-col pb-36"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10, transition: { duration: 0.2 } }}
      transition={{ duration: 0.5, ease }}
    >
      <div className="pt-4 pb-6 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-gold/80">Terna</p>
        <h1 className="mt-3 font-display text-[34px] leading-[1.08] text-cream">{props.title}</h1>
        {props.description && <p className="mx-auto mt-3 max-w-sm text-[15px] leading-relaxed text-muted">{props.description}</p>}
      </div>

      {props.nominees.length === 0 ? (
        <p className="mt-10 text-center text-muted">Todavía no hay nominados. Esperá un toque…</p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {props.nominees.map((p, i) => {
            const on = p.id === selected
            return (
              <motion.button
                key={p.id}
                type="button"
                onClick={() => pick(p.id)}
                aria-pressed={on}
                className="relative flex flex-col items-center rounded-3xl border px-3 pt-5 pb-4 text-center outline-none"
                style={{
                  borderColor: on ? 'rgba(212,178,106,.85)' : 'rgba(255,255,255,.07)',
                  background: on
                    ? 'linear-gradient(180deg, rgba(212,178,106,.16), rgba(212,178,106,.04))'
                    : 'rgba(255,255,255,.025)',
                }}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0, scale: on ? 1.02 : 1 }}
                transition={{ delay: Math.min(i * 0.04, 0.3), duration: 0.4, ease }}
                whileTap={{ scale: 0.96 }}
              >
                <Avatar person={p} size={92} ring={on} />
                <span className="mt-3 text-[15px] font-semibold leading-tight">{p.full_name}</span>
                {p.nickname && <span className="mt-1 text-[13px] italic text-muted">“{p.nickname}”</span>}
                <AnimatePresence>
                  {on && (
                    <motion.span
                      className="absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-full bg-gold text-[13px] font-bold text-ink"
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                    >
                      ✓
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
            )
          })}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-ink via-ink/95 to-transparent px-5 pt-8 pb-[max(20px,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-md">
          {error && <p className="mb-3 text-center text-sm text-[#f0a596]">{error}</p>}
          <button
            type="button"
            className="btn btn-gold w-full text-lg"
            style={{ minHeight: 58 }}
            disabled={!selected || !selectedStillThere || busy}
            onClick={submit}
          >
            {busy ? <Spinner /> : 'Votar'}
          </button>
        </div>
      </div>
    </motion.div>
  )
}

function Voted({ title, person, onChange }: { title: string; person: Person | null; onChange: () => void }) {
  return (
    <motion.div
      className="flex flex-1 flex-col items-center justify-center pb-24 text-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
    >
      <motion.div
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="relative"
      >
        <motion.span
          className="absolute inset-[-14px] rounded-full border border-gold/40"
          initial={{ scale: 0.8, opacity: 1 }}
          animate={{ scale: 1.5, opacity: 0 }}
          transition={{ duration: 1.2, ease: 'easeOut' }}
        />
        {person && <Avatar person={person} size={132} ring />}
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.5, ease }}>
        <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.3em] text-gold/80">Tu voto quedó registrado</p>
        <h2 className="mt-3 font-display text-3xl text-cream">{person?.full_name ?? '—'}</h2>
        <p className="mt-2 text-sm text-muted">en «{title}»</p>
        <button type="button" className="btn btn-ghost mt-10" onClick={onChange}>
          Cambiar voto
        </button>
        <p className="mt-4 text-xs text-muted/80">Podés cambiarlo mientras la votación siga abierta.</p>
      </motion.div>
    </motion.div>
  )
}
