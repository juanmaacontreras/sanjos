/** ~40 anonymous voters vote concurrently in one round, then in a second round. Counts must be exact. */
import { anonUser, check, cleanupTestData, done, makeFixture, openRound, service } from './testlib.ts'

const VOTERS = Number(process.env.VOTERS ?? 40)
const { cat, nominees } = await makeFixture(4)
const { cat: cat2, nominees: nominees2 } = await makeFixture(3)

console.log(`signing in ${VOTERS} anonymous voters…`)
const voters = []
for (let i = 0; i < VOTERS; i += 10) {
  voters.push(...(await Promise.all(Array.from({ length: Math.min(10, VOTERS - i) }, () => anonUser()))))
}

async function roundTest(categoryId: string, noms: { id: string }[], label: string) {
  const roundId = await openRound(categoryId)
  const expected = new Map<string, number>()
  const t0 = Date.now()
  const results = await Promise.all(
    voters.map(async (v, i) => {
      // Everyone votes once; every third voter changes their mind right after.
      const first = noms[i % noms.length].id
      let r = await v.client.rpc('cast_vote', { p_round_id: roundId, p_person_id: first })
      if (r.error) return r.error.message
      let final = first
      if (i % 3 === 0) {
        final = noms[(i + 1) % noms.length].id
        r = await v.client.rpc('cast_vote', { p_round_id: roundId, p_person_id: final })
        if (r.error) return r.error.message
      }
      expected.set(final, (expected.get(final) ?? 0) + 1)
      return null
    }),
  )
  const ms = Date.now() - t0
  const errors = results.filter(Boolean)
  check(`${label}: all ${VOTERS} votes accepted`, errors.length === 0, errors[0] ?? `${ms} ms`)
  const { data } = await service.from('votes').select('person_id').eq('round_id', roundId)
  check(`${label}: exactly one row per voter`, data?.length === VOTERS, `rows ${data?.length}`)
  const got = new Map<string, number>()
  for (const v of data ?? []) got.set(v.person_id, (got.get(v.person_id) ?? 0) + 1)
  const same = noms.every((n) => (got.get(n.id) ?? 0) === (expected.get(n.id) ?? 0))
  check(`${label}: per-nominee counts exact`, same, noms.map((n) => `${got.get(n.id) ?? 0}/${expected.get(n.id) ?? 0}`).join(' '))
  return roundId
}

const r1 = await roundTest(cat.id, nominees, 'round 1')
await roundTest(cat2.id, nominees2, 'round 2')
const first = await service.from('rounds').select('status').eq('id', r1).single()
check('opening round 2 closed round 1', first.data?.status === 'closed')
const open = await service.from('rounds').select('*', { count: 'exact', head: true }).eq('status', 'open')
check('only one open round', open.count === 1)

await cleanupTestData()
done()
