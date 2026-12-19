import type { ReactNode } from 'react'
import { photoUrl, type Person } from '../lib/supabase'

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  const first = parts[0][0] ?? ''
  const last = parts.length > 1 ? parts[parts.length - 1][0] : (parts[0][1] ?? '')
  return (first + last).toUpperCase()
}

export function Avatar({ person, size = 96, ring = false }: { person: Person; size?: number; ring?: boolean }) {
  const src = photoUrl(person.photo_path)
  const h = hash(person.full_name)
  const hue = h % 360
  const hue2 = (hue + 40 + (h % 60)) % 360
  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-full"
      style={{
        width: size,
        height: size,
        boxShadow: ring ? '0 0 0 2px #0b0a09, 0 0 0 4px #d4b26a, 0 8px 30px rgba(212,178,106,.35)' : '0 0 0 1px rgba(255,255,255,.06)',
        transition: 'box-shadow .25s ease',
      }}
    >
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center font-display font-medium"
          style={{
            background: `radial-gradient(120% 120% at 20% 10%, hsl(${hue} 45% 42%), hsl(${hue2} 50% 16%))`,
            fontSize: size * 0.36,
            color: 'rgba(255,248,230,.92)',
            letterSpacing: '0.02em',
          }}
        >
          {initials(person.full_name)}
        </div>
      )}
    </div>
  )
}

export function Backdrop({ children }: { children: ReactNode }) {
  return (
    <div className="grain relative min-h-full overflow-x-hidden">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(70% 45% at 50% -5%, rgba(212,178,106,.20), transparent 70%), radial-gradient(60% 40% at 50% 110%, rgba(120,80,30,.18), transparent 70%), #0b0a09',
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  )
}

export function Wordmark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'text-6xl' : size === 'sm' ? 'text-xl' : 'text-3xl'
  return (
    <div className="flex flex-col items-center select-none">
      <span className={`font-display gold-text font-medium tracking-[0.18em] ${cls}`}>SANJOS</span>
    </div>
  )
}

export function Laurel({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 24" className={className} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1">
        <path d="M2 12 H46" />
        <path d="M74 12 H118" />
        <path d="M60 4 L64 12 L60 20 L56 12 Z" fill="currentColor" />
      </g>
    </svg>
  )
}

export function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
}
