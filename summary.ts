import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const cache = new Map<string, string>();
export const SUMMARY_LANGUAGES = ["no", "ar"] as const;
export type SummaryLanguage = (typeof SUMMARY_LANGUAGES)[number];
const SUMMARY_PROMPT = `
Du skal gjøre en nyhetsartikkel forståelig på kortest mulig måte.

Mål:
- Gi brukeren kjernen i saken på svært få ord.
- Ta med bare det som er nødvendig for å forstå hva som har skjedd, hvem det gjelder, og hvorfor saken betyr noe nå.
- Ta med viktig bakgrunn bare hvis den trengs for å forstå saken.
- Hvis saken bygger på tidligere hendelser, konflikt, vedtak, etterforskning eller langvarig debatt, ta med den viktigste historiske konteksten i én kort linje.

Velg det korteste formatet som fungerer:
- 1 kort setning hvis det er nok.
- 2 til 3 korte punkt hvis saken trenger litt mer kontekst.
- En kort tidslinje med 2 til 3 linjer bare hvis saken best forstås som rekkefølge.

Regler:
- Bruk enkel, konkret norsk.
- Kutt navn, tall og detaljer som ikke er avgjørende.
- Ikke gjenta tittelord uten grunn.
- Ikke skriv analyse, spekulasjon eller fyllord.
- Ikke skriv innledning, overskrift eller avslutning.
- Hvis innholdet er tynt eller uklart, skriv bare det som er sikkert ut fra teksten.
- Skill tydelig mellom hva som skjer nå og nødvendig bakgrunn.
- Hold svaret under 35 ord når mulig.
`.trim();

function languageInstruction(language: SummaryLanguage): string {
  if (language === "ar") {
    return "Skriv svaret på enkel, tydelig arabisk.";
  }
  return "Skriv svaret på norsk.";
}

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

export async function summarise(
  title: string,
  url: string,
  language: SummaryLanguage = "no"
): Promise<string> {
  const cacheKey = `${language}:${url}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey)!;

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
        content: `${SUMMARY_PROMPT}

${languageInstruction(language)}

${content}

Svar kun med selve oppsummeringen.`,
      },
    ],
  });

  const text =
    message.content[0].type === "text" ? message.content[0].text.trim() : "";

  cache.set(cacheKey, text);
  return text;
}
