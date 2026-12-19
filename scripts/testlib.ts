import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const url = process.env.VITE_SUPABASE_URL!
export const anonKey = process.env.VITE_SUPABASE_ANON_KEY!
export const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })

export const TEST_PREFIX = '__test'

export async function anonUser(): Promise<{ client: SupabaseClient; id: string }> {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.signInAnonymously()
  if (error || !data.user) throw error ?? new Error('no user')
  return { client, id: data.user.id }
}

/** Creates a test category with `n` nominees plus one non-nominated person. */
export async function makeFixture(n = 3) {
  const people = []
  for (let i = 0; i < n + 1; i++) {
    const { data, error } = await service
      .from('people')
      .insert({ full_name: `${TEST_PREFIX} Persona ${i + 1}` })
      .select()
      .single()
    if (error) throw error
    people.push(data)
  }
  const { data: cat, error } = await service
    .from('categories')
    .insert({ name: `${TEST_PREFIX} Terna ${Date.now()}`, position: 999 })
    .select()
    .single()
  if (error) throw error
  const nominees = people.slice(0, n)
  const { error: e2 } = await service.from('nominations').insert(nominees.map((p) => ({ category_id: cat.id, person_id: p.id })))
  if (e2) throw e2
  return { cat, nominees, outsider: people[n] }
}

export async function openRound(categoryId: string): Promise<string> {
  await service.from('rounds').update({ status: 'closed', closed_at: new Date().toISOString() }).eq('status', 'open')
  const { data, error } = await service.from('rounds').insert({ category_id: categoryId }).select().single()
  if (error) throw error
  return data.id
}

export async function cleanupTestData() {
  await service.from('categories').delete().like('name', `${TEST_PREFIX}%`)
  await service.from('people').delete().like('full_name', `${TEST_PREFIX}%`)
}

/** Deletes every anonymous auth user (voters from tests). */
export async function deleteAnonUsers(): Promise<number> {
  let n = 0
  for (;;) {
    const { data, error } = await service.auth.admin.listUsers({ perPage: 1000 })
    if (error) throw error
    const anon = data.users.filter((u) => u.is_anonymous)
    if (!anon.length) break
    for (const u of anon) {
      await service.auth.admin.deleteUser(u.id)
      n++
    }
  }
  return n
}

let failures = 0
export function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
export function done() {
  console.log(failures ? `\n${failures} FAILED` : '\nall passed')
  process.exit(failures ? 1 : 0)
}
