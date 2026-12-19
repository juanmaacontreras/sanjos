# Sanjos

Live voting app for the Sanjos awards night. Voters open the link on their phones and vote
for one nominee per category ("terna"); the admin opens and closes each vote from `/admin`
and sees the results live.

- Frontend: Vite + React + TypeScript + Tailwind + Framer Motion, hosted on GitHub Pages
  (`https://juanmaacontreras.github.io/sanjos/`).
- Backend: Supabase (Postgres, RLS, Realtime, Auth, Storage). Schema in `supabase/migrations`.

## How it works

- Voters sign in anonymously (silently) on first load; one vote per device per round,
  changeable while the round is open. Votes go only through the `cast_vote` RPC.
- The admin signs in with an email link/code; only users in `admins` (filled from
  `admin_emails` on sign-up) can write anything.
- Realtime keeps every screen in sync; when the channel is down the app polls every 4 s
  and reconnects by itself.

## Setup

`.env.local` (gitignored) needs:

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...   # scripts only, never shipped to the browser
SUPABASE_DB_PASSWORD=...
ADMIN_EMAIL=...
```

```
npm ci
npm run dev                                   # http://localhost:5173/sanjos/
npx supabase db push --remote                 # apply migrations
npx supabase config push                      # auth settings (anon sign-ins, rate limits)
```

## Seed

Real names live in `seed/data.ts` (gitignored; see `seed/data.example.ts`) and photos in
`seed/photos/<name>.jpg`. The seed is idempotent:

```
npx tsx --env-file=.env.local scripts/seed.ts
```

## Tests

```
npx tsx --env-file=.env.local scripts/rls-test.ts     # security checks as an anonymous user
npx tsx --env-file=.env.local scripts/load-test.ts    # ~40 concurrent voters, exact counts
npx playwright test                                   # full mobile flow, screenshots in screenshots/
npx tsx --env-file=.env.local scripts/cleanup.ts      # wipe test votes, rounds and test users
```

## Deploy

Push to `main`: `.github/workflows/pages.yml` builds and publishes to GitHub Pages.
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are repository variables (the anon key is
public by design; RLS protects the data).

## Reset votes

From the app: `/admin` → ⚙︎ → "Borrar todos los votos" (type BORRAR). Per category:
"Reiniciar votos de esta terna" in "En vivo". From the terminal: `scripts/cleanup.ts`.
