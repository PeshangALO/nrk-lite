import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const cache = new Map<string, string>();
const SUMMARY_CACHE_VERSION = "v3";
export const SUMMARY_LANGUAGES = ["no", "ar"] as const;
export type SummaryLanguage = (typeof SUMMARY_LANGUAGES)[number];
const SUMMARY_PROMPT = `
Du skal skrive en kort, men informasjonsrik oppsummering av en nyhetsartikkel.

Inkluder når det finnes dekning i teksten:
- hva saken handler om
- hvorfor tiltaket, testen eller saken gjennomføres
- argumenter for og imot
- hva sentrale berørte mener, for eksempel lærere og elever når det er relevant
- eventuell konflikt, uenighet eller hovedproblemstilling

Regler:
- Skriv som ett kort avsnitt på 5 til 8 setninger.
- Bruk enkel, konkret journalistisk stil.
- Bygg bare på det som faktisk står i tittelen og artikkelteksten.
- Ikke bruk overskrift, punktliste, etiketter eller innledning.
- Ikke skriv analyse, spekulasjon eller fyllord.
- Hvis noen av punktene over ikke omtales i teksten, hopp over dem i stedet for å gjette.
- Behold navn, tall og detaljer når de er viktige for å forstå saken.
- Avslutt alltid med hele setninger.
`.trim();

function languageInstruction(language: SummaryLanguage): string {
  if (language === "ar") {
    return `Skriv svaret på enkel, tydelig arabisk som ett kort avsnitt på 5 til 8 setninger. Ikke bruk overskrifter eller punktliste.`;
  }
  return `Skriv svaret på norsk som ett kort avsnitt på 5 til 8 setninger. Ikke bruk overskrifter eller punktliste.`;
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
    .filter((t) => t.length > 20);

  return paragraphs.slice(0, 30).join("\n");
}

function looksComplete(text: string): boolean {
  return /[.!?؟:]["')\]]?\s*$/.test(text);
}

async function generateSummary(
  content: string,
  language: SummaryLanguage,
  maxTokens: number,
  extraInstruction = ""
): Promise<{ text: string; stopReason: string | null | undefined }> {
  const message = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: maxTokens,
    messages: [
      {
        role: "user",
        content: `${SUMMARY_PROMPT}

${languageInstruction(language)}

${content}

Svar kun med selve oppsummeringen.${extraInstruction}`,
      },
    ],
  });

  const text =
    message.content[0].type === "text" ? message.content[0].text.trim() : "";

  return { text, stopReason: message.stop_reason };
}

export async function summarise(
  title: string,
  url: string,
  language: SummaryLanguage = "no"
): Promise<string> {
  const cacheKey = `${SUMMARY_CACHE_VERSION}:${language}:${url}`;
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

  let { text, stopReason } = await generateSummary(content, language, 450);

  if (!looksComplete(text) || stopReason === "max_tokens") {
    const retried = await generateSummary(
      content,
      language,
      650,
      " Sørg for at alle linjer er fullført og at svaret ikke stopper midt i en setning."
    );
    text = retried.text || text;
    stopReason = retried.stopReason;
  }

  cache.set(cacheKey, text);
  return text;
}
