import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const cache = new Map<string, string>();

async function fetchArticleText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; NRKLite/1.0)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching article`);
  const html = await res.text();

  // Extract text from <p> tags — good enough for NRK articles
  const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim())
    .filter((t) => t.length > 40);

  return paragraphs.slice(0, 20).join("\n");
}

export async function summarise(title: string, url: string): Promise<string> {
  if (cache.has(url)) return cache.get(url)!;

  let articleText = "";
  try {
    articleText = await fetchArticleText(url);
  } catch (e) {
    console.error("[summary] Failed to fetch article text:", e);
  }

  const content = articleText
    ? `Tittel: ${title}\n\nArtikkelinnhold:\n${articleText}`
    : `Tittel: ${title}`;

  const message = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 150,
    messages: [
      {
        role: "user",
        content: `Skriv et nøytralt sammendrag på 1–2 setninger på norsk av denne nyhetsartikkelen.

${content}

Svar kun med sammendraget, ingen innledning eller forklaring.`,
      },
    ],
  });

  const text =
    message.content[0].type === "text" ? message.content[0].text.trim() : "";

  cache.set(url, text);
  return text;
}
