/**
 * Idempotent seed: admin user, people, categories, nominations and photos.
 * Usage: npx tsx --env-file=.env.local scripts/seed.ts
 * Photos: seed/photos/<slug>.jpg (any size) are cropped square, resized to 512 px WebP and uploaded.
 */
import { createClient } from '@supabase/supabase-js'
import { existsSync, readFileSync } from 'node:fs'
import sharp from 'sharp'

const url = process.env.VITE_SUPABASE_URL!
const service = process.env.SUPABASE_SERVICE_ROLE_KEY!
const adminEmail = process.env.ADMIN_EMAIL
const db = createClient(url, service, { auth: { persistSession: false } })

import { CATEGORIES, PEOPLE, type P } from '../seed/data.ts'

async function must<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return data
}

async function ensureAdmin() {
  if (!adminEmail) return console.log('ADMIN_EMAIL not set: skipping admin')
  await must(db.from('admin_emails').upsert({ email: adminEmail }))
  const list = await db.auth.admin.listUsers({ perPage: 1000 })
  let user = list.data.users.find((u) => u.email?.toLowerCase() === adminEmail.toLowerCase())
  if (!user) {
    const r = await db.auth.admin.createUser({ email: adminEmail, email_confirm: true })
    if (r.error) throw r.error
    user = r.data.user
  }
  await must(db.from('admins').upsert({ user_id: user.id }))
  console.log('admin ok')
}

async function photoFor(key: string, p: P): Promise<string | null> {
  if (!p.photo) return null
  const file = `seed/photos/${p.photo}.jpg`
  if (!existsSync(file)) return null
  const buf = await sharp(readFileSync(file)).resize(512, 512, { fit: 'cover' }).webp({ quality: 84 }).toBuffer()
  const path = `seed-${key}.webp`
  const { error } = await db.storage.from('people-photos').upload(path, buf, {
    contentType: 'image/webp',
    upsert: true,
    cacheControl: '3600',
  })
  if (error) throw error
  return path
}

async function main() {
  await ensureAdmin()
  const existing = await must(db.from('people').select('id,full_name,photo_path'))
  const ids: Record<string, string> = {}
  for (const [key, p] of Object.entries(PEOPLE)) {
    const photo = await photoFor(key, p)
    const found = existing.find((e) => e.full_name === p.name)
    if (found) {
      ids[key] = found.id
      if (photo && found.photo_path !== photo) await must(db.from('people').update({ photo_path: photo }).eq('id', found.id))
    } else {
      const row = await must(
        db.from('people').insert({ full_name: p.name, nickname: p.nick ?? null, photo_path: photo }).select('id').single(),
      )
      ids[key] = (row as { id: string }).id
    }
  }
  const cats = await must(db.from('categories').select('id,name'))
  for (const [i, c] of CATEGORIES.entries()) {
    let id = cats.find((x) => x.name === c.name)?.id
    if (!id) {
      const row = await must(db.from('categories').insert({ name: c.name, description: c.description, position: i }).select('id').single())
      id = (row as { id: string }).id
    }
    for (const n of c.nominees) {
      await must(db.from('nominations').upsert({ category_id: id, person_id: ids[n] }, { ignoreDuplicates: true }))
    }
  }
  const counts = await Promise.all(['people', 'categories', 'nominations'].map((t) => db.from(t).select('*', { count: 'exact', head: true })))
  console.log('people/categories/nominations:', counts.map((c) => c.count).join('/'))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
