// Run explicitly with tsx. Uses paid APIs with a public sample and saves nothing.
const { configured, redirectUri } = require("../lib/channel");
const { discoveryEnabled } = require("../lib/session");
const { searchYoutube } = require("../lib/youtube");
const { storyResearch } = require("../lib/story-research");

const topic = "AI model fine-tuning";
const setup = {
  runtime: 30,
  opening: "Val",
  brief: {
    topic,
    question: "When should a small team fine-tune a model?",
    insight: "Should we try better prompts before training?",
    link: "",
    Peter: "",
    Val: "",
    past: "",
    sources: [],
  },
};

async function check(name, run) {
  try {
    console.log("CHECK", name, await run());
  } catch (error) {
    const status = error.message?.match(/returned (\d{3})\./)?.[1];
    console.log("CHECK", name, "failed", status || error.status || "unknown");
  }
}

async function main() {
  console.log(
    "CHECK",
    "oauth",
    Boolean(
      discoveryEnabled &&
      configured() &&
      redirectUri() ===
        "https://promptcast-studio.vercel.app/api/youtube/channel" &&
      process.env.GOOGLE_CLIENT_ID.trim().endsWith(
        ".apps.googleusercontent.com",
      ),
    ),
  );
  await check("youtube", async () => {
    const page = await searchYoutube(
      JSON.stringify({
        q: topic,
        order: "relevance",
        days: "28",
        geo: "US",
        lang: "en",
        duration: "any",
      }),
    );
    return page.value.videos.length;
  });
  await check("perplexity", async () => {
    const result = await storyResearch({ step: "search", query: topic });
    return result.sources.length;
  });
  await check("openai", async () => {
    const { choices } = await storyResearch({ ...setup, step: "debate" });
    console.log("CHECK", "debates", choices.length);
    const outline = await storyResearch({
      ...setup,
      step: "outline",
      debate: choices[0].debate,
    });
    return outline.segments.length;
  });
}
main().catch(() => {
  process.exitCode = 1;
});
