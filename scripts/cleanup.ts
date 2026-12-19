/** Wipes test data, all votes and rounds, and anonymous users. Keeps people/categories/nominations. */
import { cleanupTestData, deleteAnonUsers, service } from './testlib.ts'

await cleanupTestData()
await service.from('votes').delete().not('id', 'is', null)
await service.from('rounds').delete().not('id', 'is', null)
const n = await deleteAnonUsers()
const counts = await Promise.all(
  ['people', 'categories', 'nominations', 'rounds', 'votes'].map((t) => service.from(t).select('*', { count: 'exact', head: true })),
)
console.log(`deleted ${n} anonymous users`)
console.log('people/categories/nominations/rounds/votes:', counts.map((c) => c.count).join('/'))
