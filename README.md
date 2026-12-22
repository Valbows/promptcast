# Promptcast

A shared production desk for System Prompt, built with Next.js, TypeScript and Supabase Postgres. Use a private deployment accessible to the two hosts. Each profile is claimed by its first sign-in. Set up both before sharing access more widely.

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

Choose Host sign in and set a password for your own profile. Signed-out readers see a sample rundown. Signed-in hosts share a studio with the same initial draft, separate private notes and a two-second sync interval. The topic library includes selected public chapters from Episodes 33 and 35 and topics from saved episodes.

Use **Topic library → Import chapters** to paste a prior episode link and timestamped chapter titles, one per line. Select the chapters to add. Previously imported timestamps are skipped.

Use Formats to save a reusable schedule, or save one from a rundown. Reorder segments by dragging or using the edit menu. Select an overrun to preview rebalancing. Go live locks the episode, starts the script timer and allows handoff. A second host can take control after 15 seconds without a controller heartbeat. Refreshing the same tab rejoins the current recording and preserves the hide-notes preference when tab storage is available.

Set OPENAI_API_KEY and PERPLEXITY_API_KEY on the server or enter both through AI settings for the current tab. Discovery uses the selected slot. Research sends the topic and shared perspectives to Perplexity Search and OpenAI Responses for sourced suggestions. Review excerpts against the original before pinning. The automated provider test uses fixtures.
