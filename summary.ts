import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const cache = new Map<string, string>();
const SUMMARY_CACHE_VERSION = "v2";
export const SUMMARY_LANGUAGES = ["no", "ar"] as const;
export type SummaryLanguage = (typeof SUMMARY_LANGUAGES)[number];
const SUMMARY_PROMPT = `
Du skal gjøre en nyhetsartikkel rask å forstå uten å miste viktig informasjon.

Mål:
- Gi brukeren kjernen i saken så kort som mulig, men ikke så kort at viktig mening forsvinner.
- Ta med det som trengs for å forstå hva som har skjedd, hvem det gjelder, hvorfor saken betyr noe nå, hva som fortsatt er uklart, og hva som er neste steg hvis det er sentralt.
- Ta med viktig bakgrunn når den faktisk trengs for å forstå saken.
- Ta med reaksjon, avvisning, ansvar eller svar fra den andre parten når det er en vesentlig del av saken.
- Hvis saken bygger på tidligere hendelser, konflikt, vedtak, etterforskning eller langvarig debatt, ta med den viktigste historiske konteksten kort og tydelig.

Velg det korteste formatet som fungerer:
- 1 til 2 korte setninger bare hvis saken er enkel.
- 2 til 5 korte punkt hvis saken trenger mer kontekst.
- En kort tidslinje med 2 til 4 linjer bare hvis saken best forstås som rekkefølge.

Regler:
- Bruk enkel, konkret norsk.
- Behold navn, tall og detaljer når de er viktige for å forstå saken.
- Kutt bare detaljer som ikke endrer meningen.
- Ikke gjenta tittelord uten grunn.
- Ikke skriv analyse, spekulasjon eller fyllord.
- Ikke skriv innledning, overskrift eller avslutning.
- Hvis innholdet er tynt eller uklart, skriv bare det som er sikkert ut fra teksten.
- Skill tydelig mellom hva som skjer nå og nødvendig bakgrunn.
- Prioriter forståelse over ekstrem korthet.
- Sikt som regel på 60 til 120 ord.
- Avslutt alltid med hele setninger. Kutt heller bakgrunn enn å avslutte midt i en setning.
`.trim();

function languageInstruction(language: SummaryLanguage): string {
  if (language === "ar") {
    return `Skriv svaret på enkel, tydelig arabisk.

Bruk dette faste formatet:
**الآن:** det viktigste som har skjedd.
**لماذا مهم:** hvorfor saken betyr noe nå.
**الرد أو المسؤولية:** bare hvis reaksjon, ansvar eller avvisning er sentralt.
**الخلفية:** bare hvis bakgrunn er nødvendig for å forstå saken.`;
  }
  return `Skriv svaret på norsk.

Bruk dette faste formatet:
**Nå:** det viktigste som har skjedd.
**Viktig:** hvorfor saken betyr noe nå.
**Reaksjon/ansvar:** bare hvis reaksjon, ansvar eller avvisning er sentralt.
**Bakgrunn:** bare hvis bakgrunn er nødvendig for å forstå saken.`;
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

Svar kun med selve oppsummeringen i dette formatet. Ikke bruk andre overskrifter.${extraInstruction}`,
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
