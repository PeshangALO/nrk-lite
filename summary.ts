import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const cache = new Map<string, string>();

export async function summarise(title: string, url: string): Promise<string> {
  if (cache.has(url)) return cache.get(url)!;

  const message = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 150,
    messages: [
      {
        role: "user",
        content: `Skriv et nøytralt sammendrag på 1–2 setninger på norsk av denne nyhetsartikkelen basert på tittelen.

Tittel: ${title}
URL: ${url}

Svar kun med sammendraget, ingen innledning eller forklaring.`,
      },
    ],
  });

  const text =
    message.content[0].type === "text" ? message.content[0].text.trim() : "";

  cache.set(url, text);
  return text;
}
