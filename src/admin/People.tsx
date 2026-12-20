import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { friendlyError, supabase, type Person } from '../lib/supabase'
import type { Snapshot } from '../lib/live'
import { Avatar, Spinner } from '../components/ui'
import { useBackClose } from '../lib/back'
import { useConfirm } from './confirm'
import { Cropper, uploadPhoto } from './photo'

export default function People({ snap }: { snap: Snapshot }) {
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Person | 'new' | null>(null)
  const list = snap.people.filter((p) =>
    `${p.full_name} ${p.nickname ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()),
  )

  return (
    <div>
      <div className="flex items-center justify-between px-1 pt-2">
        <h2 className="font-display text-3xl">Personas</h2>
        <button className="btn btn-gold btn-sm" onClick={() => setEditing('new')}>
          + Nueva
        </button>
      </div>
      <input className="field mt-4" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="mt-3 divide-y divide-line/70 rounded-3xl border border-line bg-ink-2/80">
        {list.map((p) => (
          <li key={p.id}>
            <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setEditing(p)}>
              <Avatar person={p} size={44} />
              <span className="flex-1">
                <span className="block font-semibold">{p.full_name}</span>
                {p.nickname && <span className="text-sm italic text-muted">“{p.nickname}”</span>}
              </span>
              <span className="text-xs text-muted">
                {snap.nominations.filter((n) => n.person_id === p.id).length || ''}
              </span>
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="px-4 py-6 text-center text-muted">Nadie por acá.</li>}
      </ul>
      <AnimatePresence>
        {editing && (
          <PersonEditor person={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
        )}
      </AnimatePresence>
    </div>
  )
}

/** Create or edit a person; calls onSaved with the saved row. */
export function PersonEditor({
  person,
  initialName = '',
  onClose,
  onSaved,
}: {
  person: Person | null
  initialName?: string
  onClose: () => void
  onSaved?: (p: Person) => void
}) {
  useBackClose(onClose)
  const [fullName, setFullName] = useState(person?.full_name ?? initialName)
  const [nickname, setNickname] = useState(person?.nickname ?? '')
  const [photoPath, setPhotoPath] = useState<string | null>(person?.photo_path ?? null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [confirm, confirmNode] = useConfirm()

  const preview: Person = {
    id: person?.id ?? 'new',
    full_name: fullName || '?',
    nickname,
    photo_path: photoPath,
    created_at: '',
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    const row = { full_name: fullName.trim(), nickname: nickname.trim() || null, photo_path: photoPath }
    const res = person
      ? await supabase.from('people').update(row).eq('id', person.id).select().single()
      : await supabase.from('people').insert(row).select().single()
    setBusy(false)
    if (res.error) return setError(friendlyError(res.error))
    onSaved?.(res.data as Person)
    onClose()
  }

  const remove = async () => {
    if (!person) return
    const ok = await confirm({
      title: `¿Borrar a ${person.full_name}?`,
      body: 'También se saca de todas las ternas y se borran sus votos recibidos.',
      ok: 'Borrar',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    const { error: e } = await supabase.from('people').delete().eq('id', person.id)
    setBusy(false)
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
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-line bg-ink-2 p-6 pb-[max(24px,env(safe-area-inset-bottom))] sm:rounded-3xl"
        initial={{ y: 60 }}
        animate={{ y: 0 }}
        exit={{ y: 60 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-2xl">{person ? 'Editar persona' : 'Nueva persona'}</h3>
        <div className="mt-5 flex items-center gap-4">
          <Avatar person={preview} size={84} />
          <div className="flex flex-col gap-2">
            <button className="btn btn-ghost btn-sm" onClick={() => input.current?.click()}>
              {photoPath ? 'Cambiar foto' : 'Subir foto'}
            </button>
            {photoPath && (
              <button className="text-xs text-muted underline" onClick={() => setPhotoPath(null)}>
                Sacar foto
              </button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) setFile(f)
              e.target.value = ''
            }}
          />
        </div>
        <label className="mt-5 block text-xs uppercase tracking-widest text-muted">Nombre y apellido</label>
        <input className="field mt-1" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <label className="mt-4 block text-xs uppercase tracking-widest text-muted">Apodo (opcional)</label>
        <input className="field mt-1" value={nickname} onChange={(e) => setNickname(e.target.value)} />
        {error && <p className="mt-3 text-sm text-[#f0a596]">{error}</p>}
        <div className="mt-6 flex gap-2">
          {person && (
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={remove}>
              Borrar
            </button>
          )}
          <button className="btn btn-ghost flex-1" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-gold flex-1" disabled={!fullName.trim() || busy} onClick={save}>
            {busy ? <Spinner /> : 'Guardar'}
          </button>
        </div>
      </motion.div>
      <AnimatePresence>
        {file && (
          <Cropper
            file={file}
            onCancel={() => setFile(null)}
            onDone={async (blob) => {
              setFile(null)
              setBusy(true)
              try {
                setPhotoPath(await uploadPhoto(fullName || 'persona', blob))
              } catch (e) {
                setError(friendlyError(e))
              } finally {
                setBusy(false)
              }
            }}
          />
        )}
      </AnimatePresence>
    </motion.div>
  )
}
