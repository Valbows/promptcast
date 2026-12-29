# Promptcast

A shared production desk for System Prompt, built with Next.js, TypeScript and Supabase Postgres. Production profiles require invitations. Local development allows first sign-in to create each profile.

## Run

Use Node.js 24 and run `npm ci`. Copy `.env.example` to `.env.local` and set `DATABASE_URL` to a Supabase direct Postgres connection string or pooler connection string. Apply `supabase/migrations/001_studio.sql` with the SQL editor or psql as the database owner. The server uses that role to access the private schema. Browser clients only contact Next.js.

For a local database, set a random POSTGRES_PASSWORD and run these commands. Use that password in the local connection URL and keep it outside Git.

```sh
docker run -d --name promptcast-db --restart unless-stopped -v promptcast-data:/var/lib/postgresql/data -p 127.0.0.1:5447:5432 -e POSTGRES_PASSWORD supabase/postgres:15.8.1.085
docker exec promptcast-db pg_isready -U postgres
docker exec -i promptcast-db psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/001_studio.sql
```

Start local development with `npm run dev`. For production run `npm run build` and `npm start` behind HTTPS. Verify with `npm run check` and `npm test`.

## Production workflow

For Vercel, set the server-side `DATABASE_URL` to a hosted Supabase transaction pooler URI with TLS. Apply both SQL migrations in order. Use a separate database for development and previews. Production requires a single-use invitation to set up a profile. Existing hosts sign in with their usual passwords. In the account menu, choose **Invite Peter** or **Invite Val** and share the code privately. Replacing a code invalidates the previous one. Codes expire after 24 hours.

Only for a fresh production database with no hosts, run the following in the Supabase SQL editor to generate the first Val invitation. Use the returned code in **Host sign in → Val**.

```sql
with invitation as (select gen_random_uuid()::text as code),
created as (
  insert into promptcast.invitations(host, code_hash, expires)
  select 'Val', encode(sha256(convert_to(code, 'UTF8')), 'hex'), now() + interval '24 hours'
  from invitation where not exists (select 1 from promptcast.hosts)
  on conflict (host) do update set code_hash=excluded.code_hash, expires=excluded.expires
  returning host
)
select code from invitation cross join created;
```

Signed-out readers see a sample rundown. Signed-in hosts share a studio with the same initial draft, separate private notes and a two-second sync interval. The topic library includes selected public chapters from Episodes 33 and 35 and topics from saved episodes.

Use **Topic library → Import chapters** to paste a prior episode link and timestamped chapter titles, one per line. Select the chapters to add. Previously imported timestamps are skipped.

Use Formats to save a reusable schedule, or save one from a rundown. Reorder segments by dragging or using the edit menu. Select an overrun to preview rebalancing. Go live locks the episode, starts the script timer and allows handoff. A second host can take control after 15 seconds without a controller heartbeat. Refreshing the same tab rejoins the current recording and preserves the hide-notes preference when tab storage is available.

Set OPENAI_API_KEY and PERPLEXITY_API_KEY on the server or enter both through AI settings for the current tab. Discovery uses the selected slot. Research sends the topic and shared perspectives to Perplexity Search and OpenAI Responses for sourced suggestions. Review excerpts against the original before pinning. The automated provider test uses fixtures.
