/**
 * Uploads photos for existing people without touching anything else.
 * Usage: npx tsx --env-file=.env.local scripts/set-photos.ts "Full Name=file.jpg" ...
 * Files are read from seed/photos/, center-cropped, resized to 512 px WebP.
 */
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { service } from './testlib.ts'

for (const arg of process.argv.slice(2)) {
  const [name, file] = arg.split('=')
  const { data: people } = await service.from('people').select('id,full_name').eq('full_name', name)
  if (!people?.length) {
    console.log(`MISSING  ${name}`)
    continue
  }
  const buf = await sharp(readFileSync(`seed/photos/${file}`)).resize(512, 512, { fit: 'cover' }).webp({ quality: 84 }).toBuffer()
  const path = `p-${people[0].id.slice(0, 8)}-${Date.now().toString(36)}.webp`
  const up = await service.storage.from('people-photos').upload(path, buf, { contentType: 'image/webp', upsert: true })
  if (up.error) throw up.error
  for (const p of people) await service.from('people').update({ photo_path: path }).eq('id', p.id)
  console.log(`OK       ${name}${people.length > 1 ? ` (${people.length} rows)` : ''}`)
}
