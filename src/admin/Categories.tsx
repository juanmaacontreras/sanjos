import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { friendlyError, supabase, type Category, type Person } from '../lib/supabase'
import { nomineesOf, type Snapshot } from '../lib/live'
import { Avatar, Spinner } from '../components/ui'
import { useBackClose } from '../lib/back'
import { useConfirm } from './confirm'
import { PersonEditor } from './People'

export default function Categories({ snap }: { snap: Snapshot }) {
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [moving, setMoving] = useState(false)

  const move = async (idx: number, dir: -1 | 1) => {
    const list = [...snap.categories]
    const j = idx + dir
    if (j < 0 || j >= list.length) return
    ;[list[idx], list[j]] = [list[j], list[idx]]
    setMoving(true)
    const results = await Promise.all(
      list.map((c, i) => (c.position === i ? null : supabase.from('categories').update({ position: i }).eq('id', c.id))),
    )
    setMoving(false)
    const e = results.find((r) => r?.error)?.error
    setError(e ? friendlyError(e) : null)
  }

  return (
    <div>
      <div className="flex items-center justify-between px-1 pt-2">
        <h2 className="font-display text-3xl">Ternas</h2>
        <button className="btn btn-gold btn-sm" onClick={() => setEditing('new')}>
          + Nueva
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-[#f0a596]">{error}</p>}
      <ul className="mt-4 space-y-2">
        {snap.categories.map((c, i) => {
          const nominees = nomineesOf(snap, c.id)
          return (
            <motion.li layout key={c.id} className="flex items-stretch rounded-3xl border border-line bg-ink-2/80">
              <button className="flex-1 p-4 text-left" onClick={() => setEditing(c)}>
                <span className="block font-semibold leading-snug">{c.name}</span>
                <span className="mt-2 flex -space-x-2">
                  {nominees.slice(0, 8).map((p) => (
                    <Avatar key={p.id} person={p} size={26} />
                  ))}
                  <span className="pl-4 text-xs leading-[26px] text-muted">{nominees.length} {nominees.length === 1 ? 'nominado' : 'nominados'}</span>
                </span>
              </button>
              <div className="flex flex-col border-l border-line">
                <button
                  aria-label="Subir"
                  className="flex-1 px-4 text-muted disabled:opacity-25"
                  disabled={i === 0 || moving}
                  onClick={() => move(i, -1)}
                >
                  ▲
                </button>
                <button
                  aria-label="Bajar"
                  className="flex-1 border-t border-line px-4 text-muted disabled:opacity-25"
                  disabled={i === snap.categories.length - 1 || moving}
                  onClick={() => move(i, 1)}
                >
                  ▼
                </button>
              </div>
            </motion.li>
          )
        })}
      </ul>
      <AnimatePresence>
        {editing && (
          <CategoryEditor
            snap={snap}
            category={editing === 'new' ? null : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function CategoryEditor({ snap, category, onClose }: { snap: Snapshot; category: Category | null; onClose: () => void }) {
  useBackClose(onClose)
  const [name, setName] = useState(category?.name ?? '')
  const [description, setDescription] = useState(category?.description ?? '')
  const [current, setCurrent] = useState<Category | null>(category)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState<string | null>(null)
  const [confirm, confirmNode] = useConfirm()

  const nominees = current ? nomineesOf(snap, current.id) : []
  const nomineeIds = new Set(nominees.map((p) => p.id))
  const matches = snap.people.filter(
    (p) => !nomineeIds.has(p.id) && `${p.full_name} ${p.nickname ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()),
  )

  const saveMeta = async () => {
    setBusy(true)
    setError(null)
    const row = { name: name.trim(), description: description.trim() || null }
    const res = current
      ? await supabase.from('categories').update(row).eq('id', current.id).select().single()
      : await supabase
          .from('categories')
          .insert({ ...row, position: snap.categories.length })
          .select()
          .single()
    setBusy(false)
    if (res.error) return setError(friendlyError(res.error))
    setCurrent(res.data as Category)
    return res.data as Category
  }

  const add = async (p: Person) => {
    const cat = current ?? (await saveMeta())
    if (!cat) return
    const { error: e } = await supabase.from('nominations').insert({ category_id: cat.id, person_id: p.id })
    if (e && !e.message.includes('duplicate')) setError(friendlyError(e))
    setQ('')
  }
  const removeNominee = async (p: Person) => {
    if (!current) return
    const { error: e } = await supabase.from('nominations').delete().eq('category_id', current.id).eq('person_id', p.id)
    if (e) setError(friendlyError(e))
  }
  const remove = async () => {
    if (!current) return
    const ok = await confirm({
      title: `¿Borrar «${current.name}»?`,
      body: 'Se borran también sus nominaciones y sus votos.',
      ok: 'Borrar',
      danger: true,
    })
    if (!ok) return
    const { error: e } = await supabase.from('categories').delete().eq('id', current.id)
    if (e) return setError(friendlyError(e))
    onClose()
  }

  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {confirmNode}
      <motion.div
        className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-line bg-ink-2 p-6 pb-[max(24px,env(safe-area-inset-bottom))] sm:rounded-3xl"
        initial={{ y: 60 }}
        animate={{ y: 0 }}
        exit={{ y: 60 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-2xl">{current ? 'Editar terna' : 'Nueva terna'}</h3>
        <label className="mt-5 block text-xs uppercase tracking-widest text-muted">Nombre</label>
        <input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="mt-4 block text-xs uppercase tracking-widest text-muted">Descripción (opcional)</label>
        <textarea
          className="field mt-1 min-h-[84px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <button className="btn btn-gold mt-3 w-full" disabled={!name.trim() || busy} onClick={saveMeta}>
          {busy ? <Spinner /> : current ? 'Guardar cambios' : 'Crear terna'}
        </button>

        {current && (
          <>
            <p className="mt-7 text-xs uppercase tracking-widest text-muted">Nominados ({nominees.length})</p>
            <ul className="mt-2 space-y-2">
              {nominees.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-ink-3/70 px-3 py-2">
                  <Avatar person={p} size={34} />
                  <span className="flex-1 text-sm font-semibold">{p.full_name}</span>
                  <button className="px-2 text-muted" aria-label={`Sacar a ${p.full_name}`} onClick={() => removeNominee(p)}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            <input
              className="field mt-3"
              placeholder="Agregar nominado: buscá por nombre…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q.trim() && (
              <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto">
                {matches.slice(0, 12).map((p) => (
                  <li key={p.id}>
                    <button className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-ink-3" onClick={() => add(p)}>
                      <Avatar person={p} size={30} />
                      <span className="flex-1 text-sm">{p.full_name}</span>
                      <span className="text-gold">+</span>
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-line px-3 py-2 text-left text-sm text-gold"
                    onClick={() => setCreating(q.trim())}
                  >
                    + Crear «{q.trim()}» y nominar
                  </button>
                </li>
              </ul>
            )}
          </>
        )}
        {error && <p className="mt-3 text-sm text-[#f0a596]">{error}</p>}
        <div className="mt-6 flex gap-2">
          {current && (
            <button className="btn btn-danger btn-sm" onClick={remove}>
              Borrar terna
            </button>
          )}
          <button className="btn btn-ghost flex-1" onClick={onClose}>
            Listo
          </button>
        </div>
      </motion.div>
      <AnimatePresence>
        {creating !== null && (
          <PersonEditor
            person={null}
            initialName={creating}
            onClose={() => setCreating(null)}
            onSaved={(p) => void add(p)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  )
}
