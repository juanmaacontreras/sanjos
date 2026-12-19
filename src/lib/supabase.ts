import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // Implicit flow so the admin sign-in link works even if the mail app opens another browser.
    flowType: 'implicit',
    storageKey: 'sanjos-auth',
  },
  realtime: { params: { eventsPerSecond: 20 } },
})

export const PHOTO_BUCKET = 'people-photos'

export function photoUrl(path: string | null | undefined): string | null {
  if (!path) return null
  return `${url}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`
}

export type Person = {
  id: string
  full_name: string
  nickname: string | null
  photo_path: string | null
  created_at: string
}

export type Category = {
  id: string
  name: string
  description: string | null
  position: number
  created_at: string
}

export type Nomination = { category_id: string; person_id: string }

export type Round = {
  id: string
  category_id: string
  status: 'open' | 'closed'
  opened_at: string
  closed_at: string | null
}

export type Vote = {
  id: string
  round_id: string
  voter_id: string
  person_id: string
  created_at: string
  updated_at: string
}

/** Turns a Postgres/RPC error into a Spanish message for the UI. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e)
  if (msg.includes('round_not_open')) return 'La votación ya se cerró.'
  if (msg.includes('not_nominated')) return 'Esa persona no está nominada en esta terna.'
  if (msg.includes('forbidden')) return 'No tenés permiso para hacer eso.'
  if (msg.toLowerCase().includes('rate limit')) return 'Demasiados intentos. Esperá un minuto y probá de nuevo.'
  if (msg.toLowerCase().includes('fetch')) return 'Sin conexión. Probá de nuevo en un toque.'
  return msg
}
