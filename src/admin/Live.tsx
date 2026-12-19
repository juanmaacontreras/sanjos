import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { friendlyError, supabase, type Category, type Round, type Vote } from '../lib/supabase'
import { nomineesOf, tally, type Snapshot } from '../lib/live'
import { Avatar, Spinner } from '../components/ui'
import { useConfirm } from './confirm'

const EXPECTED_VOTERS = 30

export default function Live({ snap, votes }: { snap: Snapshot; votes: Vote[] }) {
  const [confirm, confirmNode] = useConfirm()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const openRound = snap.rounds.find((r) => r.status === 'open') ?? null
  const lastRoundOf = useMemo(() => {
    const m = new Map<string, Round>()
    for (const r of snap.rounds) {
      const prev = m.get(r.category_id)
      if (!prev || prev.opened_at < r.opened_at) m.set(r.category_id, r)
    }
    return m
  }, [snap.rounds])

  const run = async (key: string, fn: () => PromiseLike<{ error: unknown }>) => {
    setBusy(key)
    setError(null)
    const { error: e } = await fn()
    setBusy(null)
    if (e) setError(friendlyError(e))
  }

  const openFor = async (c: Category) => {
    if (openRound && openRound.category_id !== c.id) {
      const other = snap.categories.find((x) => x.id === openRound.category_id)
      const ok = await confirm({
        title: `¿Abrir «${c.name}»?`,
        body: `Se va a cerrar la votación de «${other?.name ?? 'otra terna'}», que está abierta.`,
        ok: 'Cerrar y abrir',
      })
      if (!ok) return
    }
    const prev = lastRoundOf.get(c.id)
    if (prev) {
      const ok = await confirm({
        title: `«${c.name}» ya se votó`,
        body: 'Abrir de nuevo crea una votación nueva desde cero. Si querés seguir con los votos que ya tiene, usá «Reabrir».',
        ok: 'Votar de nuevo',
      })
      if (!ok) return
    }
    await run(`open-${c.id}`, () => supabase.rpc('open_round', { p_category_id: c.id }))
    setExpanded(c.id)
  }

  const reopen = async (c: Category, r: Round) => {
    if (openRound && openRound.id !== r.id) {
      const ok = await confirm({
        title: `¿Reabrir «${c.name}»?`,
        body: 'Se va a cerrar la votación que está abierta ahora.',
        ok: 'Reabrir',
      })
      if (!ok) return
    }
    await run(`reopen-${c.id}`, () => supabase.rpc('reopen_round', { p_round_id: r.id }))
    setExpanded(c.id)
  }

  const reset = async (c: Category) => {
    const ok = await confirm({
      title: `¿Reiniciar «${c.name}»?`,
      body: 'Se borran todos los votos de esta terna y vuelve a «sin votar». No se puede deshacer.',
      ok: 'Reiniciar',
      danger: true,
    })
    if (!ok) return
    await run(`reset-${c.id}`, () => supabase.rpc('reset_category', { p_category_id: c.id }))
  }

  return (
    <div className="space-y-3">
      {confirmNode}
      <h2 className="px-1 pt-2 font-display text-3xl">En vivo</h2>
      {error && <p className="rounded-xl border border-[#6b2b24] px-3 py-2 text-sm text-[#f0a596]">{error}</p>}
      {snap.categories.length === 0 && <p className="px-1 text-muted">Todavía no hay ternas. Creá una en «Ternas».</p>}

      {snap.categories.map((c, i) => {
        const r = lastRoundOf.get(c.id)
        const isOpen = r?.status === 'open'
        const nominees = nomineesOf(snap, c.id)
        const roundVotes = r ? votes.filter((v) => v.round_id === r.id) : []
        const t = tally(nominees, roundVotes)
        const show = isOpen || expanded === c.id
        const winners = t.rows.filter((x) => x.rank === 1 && x.count > 0)

        return (
          <motion.section
            layout
            key={c.id}
            className={`overflow-hidden rounded-3xl border ${isOpen ? 'border-gold/60' : 'border-line'} bg-ink-2/80`}
          >
            <button
              className="flex w-full items-start gap-3 p-4 text-left"
              onClick={() => setExpanded(show && !isOpen ? null : c.id)}
            >
              <span className="mt-1 w-6 shrink-0 font-display text-lg text-gold/70">{i + 1}</span>
              <span className="flex-1">
                <span className="block font-semibold leading-snug">{c.name}</span>
                <span className="mt-1 block text-xs text-muted">
                  {nominees.length} {nominees.length === 1 ? 'nominado' : 'nominados'} ·{' '}
                  {isOpen ? (
                    <span className="font-semibold text-gold">ABIERTA</span>
                  ) : r ? (
                    winners.length > 1 ? (
                      <span className="text-amber-300">Empate: {winners.map((w) => w.person.full_name).join(' / ')}</span>
                    ) : winners.length === 1 ? (
                      <span className="text-cream">🏆 {winners[0].person.full_name}</span>
                    ) : (
                      'cerrada sin votos'
                    )
                  ) : (
                    'sin votar'
                  )}
                </span>
              </span>
              {isOpen && <span className="mt-1 h-2.5 w-2.5 animate-pulse rounded-full bg-gold" />}
            </button>

            <AnimatePresence initial={false}>
              {show && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="px-4 pb-4"
                >
                  {r && (
                    <>
                      <div className="flex items-baseline justify-between">
                        <p className="text-4xl font-semibold tabular-nums text-cream">
                          {t.total} <span className="text-base text-muted">{t.total === 1 ? 'voto' : 'votos'}</span>
                        </p>
                        <p className="text-xs text-muted">de ~{EXPECTED_VOTERS}</p>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                        <motion.div
                          className="h-full bg-gold"
                          animate={{ width: `${Math.min(100, (t.total / EXPECTED_VOTERS) * 100)}%` }}
                        />
                      </div>
                      {t.topTie && (
                        <p className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm font-semibold text-amber-200">
                          ⚖︎ Empate en el primer puesto
                        </p>
                      )}
                      <Results rows={t.rows} />
                    </>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {isOpen ? (
                      <button
                        className="btn btn-gold flex-1"
                        disabled={!!busy}
                        onClick={() => run(`close-${c.id}`, () => supabase.rpc('close_round', { p_round_id: r!.id }))}
                      >
                        {busy === `close-${c.id}` ? <Spinner /> : 'Cerrar votación'}
                      </button>
                    ) : (
                      <button className="btn btn-gold flex-1" disabled={!!busy || nominees.length === 0} onClick={() => openFor(c)}>
                        {busy === `open-${c.id}` ? <Spinner /> : r ? 'Votar de nuevo' : 'Abrir votación'}
                      </button>
                    )}
                    {r && !isOpen && (
                      <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => reopen(c, r)}>
                        Reabrir
                      </button>
                    )}
                    {r && (
                      <button className="btn btn-danger btn-sm" disabled={!!busy} onClick={() => reset(c)}>
                        Reiniciar votos de esta terna
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        )
      })}
    </div>
  )
}

function Results({ rows }: { rows: ReturnType<typeof tally>['rows'] }) {
  return (
    <ol className="mt-4 space-y-2.5">
      {rows.map((row) => {
        const lead = row.rank === 1 && row.count > 0
        return (
          <motion.li layout key={row.person.id} className="flex items-center gap-3">
            <span className={`w-5 text-right font-display text-sm ${lead ? 'text-gold' : 'text-muted'}`}>
              {row.tied ? `=${row.rank}` : row.rank}
            </span>
            <Avatar person={row.person} size={36} ring={lead} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold">
                  {row.person.full_name}
                  {row.tied && <span className="ml-2 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">empate</span>}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted">
                  <b className="text-cream">{row.count}</b> · {row.pct.toFixed(0)}%
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-line/70">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: lead ? 'linear-gradient(90deg,#9c7d3f,#f1dca4)' : '#5c5446' }}
                  initial={false}
                  animate={{ width: `${row.pct}%` }}
                  transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                />
              </div>
            </div>
          </motion.li>
        )
      })}
    </ol>
  )
}
