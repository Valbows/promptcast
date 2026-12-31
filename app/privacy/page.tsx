export default function Privacy() {
  return (
    <main className="stack">
      <h1>Promptcast privacy and deletion</h1>
      <p>
        Promptcast is a private workspace for Val and Peter. By using YouTube
        features you agree to the{" "}
        <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>.
        Promptcast uses YouTube API Services. See the{" "}
        <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.
      </p>
      <p>
        Public searches send your query and filters to Google. YouTube
        thumbnails load from Google, which receives your browser request. Public
        results are cached temporarily. Google Trends receives the region you
        select.
      </p>
      <p>
        Only Val can connect Google. Read-only access verifies the configured
        channel and lets Val review its uploads. The server stores an encrypted
        refresh token and the channel ID. Choose Discover topics → My channel →
        Disconnect and delete to remove the connection and request revocation.
        You can also{" "}
        <a href="https://myaccount.google.com/connections">
          remove Google access
        </a>
        .
      </p>
      <p>
        Both hosts can access shared links, editorial questions, preferences and
        scripts. Remove a shared pick from Shortlist. Copies saved in the
        rundown or library persist separately. Contact Val, the studio
        administrator, to request deletion of saved data.
      </p>
      <p>
        Generating angles sends the discussion question to Perplexity and the
        question, timing, previous topic titles and web sources to OpenAI.
        Private notes and channel credentials stay out of these requests.
      </p>
      <p>
        Story search sends your search text to Perplexity. OpenAI receives the
        topic, question, audience insight you enter, supplied positions, related
        coverage and selected excerpts. Drafting and revisions also use the
        debate, timing, relevant prompts and edit request. Both hosts can see
        the brief, links and outline once you save a story.
      </p>
      <a href="/">Return to Promptcast</a>
    </main>
  );
}
