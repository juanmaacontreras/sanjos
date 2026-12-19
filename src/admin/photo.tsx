import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { PHOTO_BUCKET, supabase } from '../lib/supabase'
import { Spinner } from '../components/ui'
import { useBackClose } from '../lib/back'

const OUT = 512

export function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Uploads a WebP blob for a person and returns the storage path. */
export async function uploadPhoto(personName: string, blob: Blob): Promise<string> {
  const path = `${slugify(personName) || 'persona'}-${Date.now().toString(36)}.webp`
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, {
    contentType: 'image/webp',
    cacheControl: '31536000',
    upsert: true,
  })
  if (error) throw error
  return path
}

/** Square cropper: drag to move, slider to zoom. Outputs a 512px WebP blob. */
export function Cropper({ file, onCancel, onDone }: { file: File; onCancel: () => void; onDone: (b: Blob) => void }) {
  useBackClose(onCancel)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [off, setOff] = useState({ x: 0, y: 0 })
  const [busy, setBusy] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const VIEW = 280

  useEffect(() => {
    const url = URL.createObjectURL(file)
    const i = new Image()
    i.onload = () => setImg(i)
    i.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  // Base scale: cover the square.
  const base = img ? VIEW / Math.min(img.naturalWidth, img.naturalHeight) : 1
  const scale = base * zoom
  const w = img ? img.naturalWidth * scale : 0
  const h = img ? img.naturalHeight * scale : 0
  const clamp = (o: { x: number; y: number }) => ({
    x: Math.min(0, Math.max(VIEW - w, o.x)),
    y: Math.min(0, Math.max(VIEW - h, o.y)),
  })
  useEffect(() => {
    if (img) setOff(clamp({ x: (VIEW - w) / 2, y: (VIEW - h) / 2 }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img])
  useEffect(() => {
    setOff((o) => clamp(o))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom])

  const save = async () => {
    if (!img) return
    setBusy(true)
    const c = document.createElement('canvas')
    c.width = OUT
    c.height = OUT
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    const sx = -off.x / scale
    const sy = -off.y / scale
    const sw = VIEW / scale
    ctx.drawImage(img, sx, sy, sw, sw, 0, 0, OUT, OUT)
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.86))
    setBusy(false)
    if (blob) onDone(blob)
  }

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="w-full max-w-sm rounded-3xl border border-line bg-ink-2 p-5">
        <p className="mb-3 text-center text-sm text-muted">Arrastrá para encuadrar</p>
        <div
          ref={frame}
          className="relative mx-auto touch-none overflow-hidden rounded-2xl bg-black"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={(e) => {
            ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d) return
            setOff(clamp({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }))
          }}
          onPointerUp={() => (drag.current = null)}
        >
          {img ? (
            <img
              src={img.src}
              alt=""
              draggable={false}
              className="absolute max-w-none select-none"
              style={{ width: w, height: h, left: off.x, top: off.y }}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-muted">
              <Spinner />
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(0,0,0,.45)]" />
        </div>
        <input
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="mt-4 w-full accent-[#d4b26a]"
          aria-label="Zoom"
        />
        <div className="mt-4 flex gap-2">
          <button className="btn btn-ghost flex-1" onClick={onCancel}>
            Cancelar
          </button>
          <button className="btn btn-gold flex-1" disabled={!img || busy} onClick={save}>
            {busy ? <Spinner /> : 'Usar foto'}
          </button>
        </div>
      </div>
    </motion.div>
  )
}
