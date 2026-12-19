import { useCallback, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useBackClose } from '../lib/back'

type Req = { title: string; body?: string; ok: string; danger?: boolean; resolve: (v: boolean) => void }

/** Promise-based confirmation sheet: `if (await confirm({...})) ...` */
export function useConfirm(): [(r: Omit<Req, 'resolve'>) => Promise<boolean>, ReactNode] {
  const [req, setReq] = useState<Req | null>(null)
  const confirm = useCallback(
    (r: Omit<Req, 'resolve'>) => new Promise<boolean>((resolve) => setReq({ ...r, resolve })),
    [],
  )
  const done = (v: boolean) => {
    req?.resolve(v)
    setReq(null)
  }
  useBackClose(() => done(false), req !== null)
  const node = (
    <AnimatePresence>
      {req && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => done(false)}
        >
          <motion.div
            role="dialog"
            className="w-full max-w-md rounded-t-3xl border border-line bg-ink-2 p-6 pb-[max(24px,env(safe-area-inset-bottom))] sm:rounded-3xl"
            initial={{ y: 40 }}
            animate={{ y: 0 }}
            exit={{ y: 40 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-2xl leading-tight">{req.title}</h3>
            {req.body && <p className="mt-2 text-sm leading-relaxed text-muted">{req.body}</p>}
            <div className="mt-6 flex gap-2">
              <button className="btn btn-ghost flex-1" onClick={() => done(false)}>
                Cancelar
              </button>
              <button className={`btn flex-1 ${req.danger ? 'btn-danger' : 'btn-gold'}`} onClick={() => done(true)}>
                {req.ok}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
  return [confirm, node]
}
