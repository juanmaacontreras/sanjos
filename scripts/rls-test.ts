/** Security checks against the real project, as anonymous voters. */
import { anonUser, check, cleanupTestData, done, makeFixture, openRound, service } from './testlib.ts'

const { cat, nominees, outsider } = await makeFixture(3)
const roundId = await openRound(cat.id)
const a = await anonUser()
const b = await anonUser()

// Legit votes
let r = await a.client.rpc('cast_vote', { p_round_id: roundId, p_person_id: nominees[0].id })
check('voter A can vote for a nominee', !r.error, r.error?.message)
r = await b.client.rpc('cast_vote', { p_round_id: roundId, p_person_id: nominees[1].id })
check('voter B can vote', !r.error, r.error?.message)

// Reading others' votes
const mine = await a.client.from('votes').select('*').eq('round_id', roundId)
check('A sees only their own vote', mine.data?.length === 1 && mine.data[0].voter_id === a.id, `saw ${mine.data?.length}`)
const bAsA = await a.client.from('votes').select('*').eq('voter_id', b.id)
check("A cannot read B's vote", (bAsA.data?.length ?? 0) === 0)

// Direct insert / update
const ins = await a.client.from('votes').insert({ round_id: roundId, voter_id: a.id, person_id: nominees[2].id })
check('direct insert into votes is rejected', !!ins.error, ins.error?.message)
const upd = await a.client.from('votes').update({ person_id: nominees[2].id }).eq('voter_id', a.id).select()
check('direct update of votes is rejected', !!upd.error || (upd.data?.length ?? 0) === 0, upd.error?.message)
const del = await a.client.from('votes').delete().eq('voter_id', b.id).select()
check("A cannot delete votes", (del.data?.length ?? 0) === 0)

// Voting twice updates instead of duplicating
r = await a.client.rpc('cast_vote', { p_round_id: roundId, p_person_id: nominees[2].id })
const allA = await service.from('votes').select('*').eq('round_id', roundId).eq('voter_id', a.id)
check('second vote updates (one row, new choice)', !r.error && allA.data?.length === 1 && allA.data[0].person_id === nominees[2].id)

// Non-nominee
r = await a.client.rpc('cast_vote', { p_round_id: roundId, p_person_id: outsider.id })
check('vote for a non-nominee is rejected', !!r.error && r.error.message.includes('not_nominated'), r.error?.message)

// Admin-only RPCs
r = await a.client.rpc('open_round', { p_category_id: cat.id })
check('anon cannot open a round', !!r.error, r.error?.message)
r = await a.client.rpc('close_round', { p_round_id: roundId })
check('anon cannot close a round', !!r.error)
r = await a.client.rpc('reset_all_votes')
check('anon cannot reset votes', !!r.error)
const total = await service.from('votes').select('*', { count: 'exact', head: true }).eq('round_id', roundId)
check('votes intact after attempts', total.count === 2, `count ${total.count}`)

// Closed round
await service.from('rounds').update({ status: 'closed', closed_at: new Date().toISOString() }).eq('id', roundId)
r = await a.client.rpc('cast_vote', { p_round_id: roundId, p_person_id: nominees[0].id })
check('vote in a closed round is rejected', !!r.error && r.error.message.includes('round_not_open'), r.error?.message)

// Only one open round at a time (DB constraint)
const r1 = await service.from('rounds').insert({ category_id: cat.id }).select().single()
const r2 = await service.from('rounds').insert({ category_id: cat.id }).select().single()
check('database allows at most one open round', !r1.error && !!r2.error, r2.error?.message)
await service.from('rounds').delete().eq('category_id', cat.id)

// Writes to content tables
const wc = await a.client.from('categories').insert({ name: '__test hack' })
check('anon cannot insert categories', !!wc.error)
const wp = await a.client.from('people').insert({ full_name: '__test hack' })
check('anon cannot insert people', !!wp.error)
const wn = await a.client.from('nominations').insert({ category_id: cat.id, person_id: outsider.id })
check('anon cannot insert nominations', !!wn.error)
const up = await a.client.from('people').update({ full_name: 'hacked' }).eq('id', nominees[0].id).select()
const still = await service.from('people').select('full_name').eq('id', nominees[0].id).single()
check('anon cannot update people', (up.data?.length ?? 0) === 0 && still.data?.full_name !== 'hacked')
const dc = await a.client.from('categories').delete().eq('id', cat.id).select()
check('anon cannot delete categories', (dc.data?.length ?? 0) === 0)
const rr = await a.client.from('rounds').insert({ category_id: cat.id })
check('anon cannot insert rounds', !!rr.error)
const st = await a.client.storage.from('people-photos').upload(`__test-${Date.now()}.txt`, new Blob(['x']), { contentType: 'text/plain' })
check('anon cannot upload to storage', !!st.error, st.error?.message)
const adm = await a.client.from('admins').select('*')
check('anon sees no admins', (adm.data?.length ?? 0) === 0)
const isAdm = await a.client.rpc('is_admin')
check('is_admin() is false for anon', isAdm.data === false)

// Visibility: only the open category and its nominees
await service.from('rounds').delete().eq('category_id', cat.id)
const hidden = await a.client.from('categories').select('id')
const hiddenP = await a.client.from('people').select('id')
const hiddenN = await a.client.from('nominations').select('person_id')
check('with no open round anon sees no categories/people/nominations',
  (hidden.data?.length ?? 0) === 0 && (hiddenP.data?.length ?? 0) === 0 && (hiddenN.data?.length ?? 0) === 0)
await openRound(cat.id)
const vis = await a.client.from('categories').select('id')
const visP = await a.client.from('people').select('id')
check('with a round open anon sees only that category', vis.data?.length === 1 && vis.data[0].id === cat.id)
check('…and only its nominees', visP.data?.length === nominees.length && !visP.data.some((p) => p.id === outsider.id))
await service.from('rounds').delete().eq('category_id', cat.id)

await cleanupTestData()
done()
