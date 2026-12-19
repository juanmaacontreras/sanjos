import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase, type Category, type Nomination, type Person, type Round, type Vote } from './supabase'

export type Snapshot = {
  people: Person[]
  categories: Category[]
  nominations: Nomination[]
  rounds: Round[]
}

const EMPTY: Snapshot = { people: [], categories: [], nominations: [], rounds: [] }
const POLL_MS = 4000

async function fetchSnapshot(): Promise<Snapshot> {
  const [p, c, n, r] = await Promise.all([
    supabase.from('people').select('*').order('full_name'),
    supabase.from('categories').select('*').order('position').order('created_at'),
    supabase.from('nominations').select('category_id,person_id'),
    supabase.from('rounds').select('*').order('opened_at'),
  ])
  const err = p.error || c.error || n.error || r.error
  if (err) throw err
  return {
    people: p.data as Person[],
    categories: c.data as Category[],
    nominations: n.data as Nomination[],
    rounds: r.data as Round[],
  }
}

/**
 * Subscribes to a set of tables. Calls `onChange` (debounced) on any change, polls every
 * POLL_MS while the channel is not SUBSCRIBED, and rebuilds the channel when it drops.
 */
export function useRealtimeRefetch(
  name: string,
  tables: string[],
  onChange: () => void,
  enabled = true,
): boolean {
  const [connected, setConnected] = useState(false)
  const cb = useRef(onChange)
  cb.current = onChange
  const tablesKey = tables.join(',')

  useEffect(() => {
    if (!enabled) return
    let disposed = false
    let channel: RealtimeChannel | null = null
    let debounce: number | undefined
    let poll: number | undefined
    let retry: number | undefined
    let isUp = false

    const fire = () => {
      window.clearTimeout(debounce)
      debounce = window.setTimeout(() => cb.current(), 120)
    }
    const startPoll = () => {
      if (poll) return
      poll = window.setInterval(() => cb.current(), POLL_MS)
    }
    const stopPoll = () => {
      window.clearInterval(poll)
      poll = undefined
    }

    const connect = () => {
      if (disposed) return
      if (channel) supabase.removeChannel(channel)
      let ch = supabase.channel(`${name}-${Math.random().toString(36).slice(2, 8)}`)
      for (const t of tablesKey.split(',')) {
        ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, fire)
      }
      channel = ch
      ch.subscribe((status) => {
        if (disposed || ch !== channel) return
        if (status === 'SUBSCRIBED') {
          isUp = true
          setConnected(true)
          stopPoll()
          cb.current() // catch up on anything missed while offline
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          isUp = false
          setConnected(false)
          startPoll()
          window.clearTimeout(retry)
          retry = window.setTimeout(connect, 3000)
        }
      })
      // Until the first SUBSCRIBED, poll.
      if (!isUp) startPoll()
    }

    connect()

    const wake = () => {
      if (document.visibilityState === 'visible') {
        cb.current()
        if (!isUp) connect()
      }
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    window.addEventListener('focus', wake)

    return () => {
      disposed = true
      window.clearTimeout(debounce)
      window.clearTimeout(retry)
      stopPoll()
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('focus', wake)
      if (channel) supabase.removeChannel(channel)
    }
  }, [name, tablesKey, enabled])

  return connected
}

/** Live snapshot of people, categories, nominations and rounds. */
export function useSnapshot(enabled = true) {
  const [data, setData] = useState<Snapshot>(EMPTY)
  const [loaded, setLoaded] = useState(false)
  const inflight = useRef(false)
  const again = useRef(false)

  const refetch = useCallback(async () => {
    if (inflight.current) {
      again.current = true
      return
    }
    inflight.current = true
    try {
      const s = await fetchSnapshot()
      setData(s)
      setLoaded(true)
    } catch {
      // keep last good data; the poll will retry
    } finally {
      inflight.current = false
      if (again.current) {
        again.current = false
        void refetch()
      }
    }
  }, [])

  useEffect(() => {
    if (enabled) void refetch()
  }, [enabled, refetch])

  const connected = useRealtimeRefetch(
    'snap',
    ['rounds', 'nominations', 'people', 'categories'],
    refetch,
    enabled,
  )
  return { ...data, loaded, connected, refetch }
}

/** All votes visible to the caller (admins: all of them). */
export function useVotes(enabled = true) {
  const [votes, setVotes] = useState<Vote[]>([])
  const refetch = useCallback(async () => {
    const { data, error } = await supabase.from('votes').select('*')
    if (!error && data) setVotes(data as Vote[])
  }, [])
  useEffect(() => {
    if (enabled) void refetch()
  }, [enabled, refetch])
  const connected = useRealtimeRefetch('votes', ['votes'], refetch, enabled)
  return { votes, refetch, connected }
}

export function nomineesOf(s: Snapshot, categoryId: string): Person[] {
  const ids = new Set(s.nominations.filter((n) => n.category_id === categoryId).map((n) => n.person_id))
  return s.people.filter((p) => ids.has(p.id))
}

export type Tally = {
  person: Person
  count: number
  pct: number
  rank: number
  tied: boolean
}

/** Ranked results with standard competition ranking (1,1,3) and tie flags. */
export function tally(nominees: Person[], votes: Vote[]): { rows: Tally[]; total: number; topTie: boolean } {
  const counts = new Map<string, number>()
  for (const v of votes) counts.set(v.person_id, (counts.get(v.person_id) ?? 0) + 1)
  const total = votes.length
  const sorted = [...nominees]
    .map((p) => ({ person: p, count: counts.get(p.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.person.full_name.localeCompare(b.person.full_name))
  const rows: Tally[] = sorted.map((r, i) => {
    const rank = sorted.findIndex((x) => x.count === r.count) + 1
    const same = sorted.filter((x) => x.count === r.count).length
    return { ...r, pct: total ? (r.count / total) * 100 : 0, rank: i === 0 ? 1 : rank, tied: same > 1 && r.count > 0 }
  })
  const topTie = rows.length > 1 && rows[0].count > 0 && rows[0].count === rows[1].count
  return { rows, total, topTie }
}
