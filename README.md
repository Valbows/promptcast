# Promptcast

A shared production desk for System Prompt, built with Next.js, TypeScript and Supabase Postgres. Production profiles require invitations. Local development allows first sign-in to create each profile.

## Run

Use Node.js 24 and run `npm ci`. Copy `.env.example` to `.env.local` and set `DATABASE_URL` to a Supabase direct Postgres connection string or pooler connection string. Apply `supabase/migrations/001_studio.sql` with the SQL editor or psql as the database owner. The server uses that role to access the private schema. Browser clients only contact Next.js.

For a local database, set a random POSTGRES_PASSWORD and run these commands. Use that password in the local connection URL and keep it outside Git.

```sh
docker run -d --name promptcast-db --restart unless-stopped -v promptcast-data:/var/lib/postgresql/data -p 127.0.0.1:5447:5432 -e POSTGRES_PASSWORD supabase/postgres:15.8.1.085
docker exec promptcast-db pg_isready -U postgres
docker exec -i promptcast-db psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/001_studio.sql
docker exec -i promptcast-db psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/002_invitations.sql
docker exec -i promptcast-db psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/003_discovery.sql
```

Start local development with `npm run dev`. For production run `npm run build` and `npm start` behind HTTPS. Verify with `npm run check` and `npm test`.

## Production workflow

For Vercel, set the server-side `DATABASE_URL` to a hosted Supabase transaction pooler URI with TLS. Apply all SQL migrations in order. Use a separate database for development and previews. Production requires a single-use invitation to set up a profile. Existing hosts sign in with their usual passwords. In the account menu, choose **Invite Peter** or **Invite Val** and share the code privately. Replacing a code invalidates the previous one. Codes expire after 24 hours.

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

## Story episodes

Select **Build story episode** on a topic in the planner or library. Enter a YouTube Studio audience insight, runtime (7–600 minutes) and opener. Optional Perplexity searches use the displayed query. OpenAI uses the topic, question, insight, supplied positions, related coverage and selected excerpts. Choose a debate and check the seven questions, prep, handoffs and missing sources before creating the separate shared draft. Verify factual support and balance against the originals. Private notes stay out of generation.

Use **Edit story** to revise a segment with its adjacent transitions or edit the outline directly. Entering minutes fixes that duration during rebalancing. Review the changes and save to share them. The live reader uses the story prompts alongside the script. Both hosts can lead a segment while one controls the timer.

## Discover topics

Select a timed segment and open **Discover topics**. Google Trends filters the regional Trending now RSS feed by editable terms. Studio links accept up to ten public video URLs with a shared question. Hosts label outliers and confirm Shorts themselves. Manual links are marked unverified. Web leads and angle generation use both AI services. Generation sends your question to Perplexity and passes the question, research excerpts, previous titles and slot timing to OpenAI. Pick an angle to fill a blank slot or append a segment with unpinned evidence. Saving to the library copies the topic and inspiration link. Set DISCOVERY_ENABLED=false to restore the previous web search.

### Google setup

1. In [Google Cloud](https://console.cloud.google.com/apis/library/youtube.googleapis.com), enable YouTube Data API v3. Restrict a server API key to this API and set YOUTUBE_API_KEY. Check search quota in Cloud Console. Each new page uses a search call. Identical searches share a 15-minute cache per server. Trends refreshes after ten minutes and marks cached fallback results stale for up to an hour.
2. For Val’s private uploads, configure Google Auth Platform branding, audience and consent for youtube.readonly. Add Val as a test user during testing. Publish the privacy policy at /privacy and complete applicable verification before public rollout. Create a Web application OAuth client. Register the exact GOOGLE_REDIRECT_URI for each environment, for example https://your-domain.example/api/youtube/channel. Use HTTPS outside localhost.
3. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and YOUTUBE_CHANNEL_ID (the UC… ID from YouTube advanced settings). Set GOOGLE_TOKEN_KEY to a random 32-byte key encoded as 64 hex characters. Keep all credentials in server secrets. Apply migration 003 before connecting.
4. As Val, choose **My channel → Connect Google** and select System Prompt or its Brand Account. Check uploads to confirm the channel. Only the encrypted refresh token and channel ID persist after authorization. Disconnect and delete before rotating the encryption key. This removes local credentials and requests revocation. If revocation fails, remove access in [Google Account](https://myaccount.google.com/connections). Shared editorial picks can be removed independently from Shortlist.
