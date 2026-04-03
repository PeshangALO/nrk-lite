import { z } from "zod";

const CACHE_TTL_MS = 60 * 1000; // 1 minute

const ArticleSchema = z.object({
  title: z.string(),
  link: z.string().url(),
  pubDate: z.string(),
  imageUrl: z.string().url().optional(),
  category: z.string().optional(),
});

export type Article = z.infer<typeof ArticleSchema>;

const caches = new Map<string, { articles: Article[]; fetchedAt: number }>();

function parseRSS(xml: string, category?: string): Article[] {
  const items = xml.match(/<item>([\s\S]*?)<\/item>/g) ?? [];

  return items.flatMap((item) => {
    const title =
      item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] ??
      item.match(/<title>(.*?)<\/title>/)?.[1] ??
      "";
    const link =
      item.match(/<link>(.*?)<\/link>/)?.[1] ??
      item.match(/<guid[^>]*>(.*?)<\/guid>/)?.[1] ??
      "";
    const pubDate = item.match(/<pubDate>(.*?)<\/pubDate>/)?.[1] ?? "";
    const imageUrl =
      item.match(/<media:content[^>]+medium="image"[^>]+url="([^"]+)"/)?.[1] ??
      item.match(/<media:content[^>]+url="([^"]+)"[^>]+medium="image"/)?.[1];

    const result = ArticleSchema.safeParse({ title, link, pubDate, imageUrl, category });
    return result.success ? [result.data] : [];
  });
}

export async function fetchFeed(url: string, category?: string): Promise<Article[]> {
  const now = Date.now();
  const cached = caches.get(url);

  if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.articles;
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch RSS: ${res.status}`);

  const xml = await res.text();
  const articles = parseRSS(xml, category);

  caches.set(url, { articles, fetchedAt: now });
  return articles;
}

export const FEEDS: Record<string, { url: string; category: string }> = {
  // National
  toppsaker:              { url: "https://www.nrk.no/toppsaker.rss",                      category: "Forsiden" },
  nyheter:                { url: "https://www.nrk.no/nyheter/siste.rss",                  category: "Nyheter" },
  norge:                  { url: "https://www.nrk.no/norge/toppsaker.rss",                category: "Innenriks" },
  urix:                   { url: "https://www.nrk.no/urix/toppsaker.rss",                 category: "Urix" },
  sapmi:                  { url: "https://www.nrk.no/sapmi/oddasat.rss",                  category: "NRK Sápmi" },
  sport:                  { url: "https://www.nrk.no/sport/toppsaker.rss",                category: "Sport" },
  kultur:                 { url: "https://www.nrk.no/kultur/toppsaker.rss",               category: "Kultur" },
  livsstil:               { url: "https://www.nrk.no/livsstil/toppsaker.rss",             category: "Livsstil" },
  viten:                  { url: "https://www.nrk.no/viten/toppsaker.rss",                category: "Viten" },
  dokumentar:             { url: "https://www.nrk.no/dokumentar/toppsaker.rss",           category: "Dokumentar" },
  ytring:                 { url: "https://www.nrk.no/ytring/toppsaker.rss",               category: "Ytring" },
  filmpolitiet:           { url: "https://www.nrk.no/filmpolitiet/toppsaker.rss",         category: "Filmpolitiet" },
  musikkanmeldelser:      { url: "https://www.nrk.no/kultur/musikkanmeldelser.rss",       category: "Musikkanmeldelser" },
  mat:                    { url: "https://www.nrk.no/mat/aktuelt.rss",                    category: "Mat" },

  // Regional
  buskerud:               { url: "https://www.nrk.no/buskerud/toppsaker.rss",             category: "Buskerud" },
  innlandet:              { url: "https://www.nrk.no/innlandet/toppsaker.rss",            category: "Innlandet" },
  mr:                     { url: "https://www.nrk.no/mr/toppsaker.rss",                   category: "Møre og Romsdal" },
  nordland:               { url: "https://www.nrk.no/nordland/toppsaker.rss",             category: "Nordland" },
  rogaland:               { url: "https://www.nrk.no/rogaland/toppsaker.rss",             category: "Rogaland" },
  stor_oslo:              { url: "https://www.nrk.no/stor-oslo/toppsaker.rss",            category: "Stor-Oslo" },
  sorlandet:              { url: "https://www.nrk.no/sorlandet/toppsaker.rss",            category: "Sørlandet" },
  tromsogfinnmark:        { url: "https://www.nrk.no/tromsogfinnmark/toppsaker.rss",      category: "Troms og Finnmark" },
  trondelag:              { url: "https://www.nrk.no/trondelag/toppsaker.rss",            category: "Trøndelag" },
  vestfoldogtelemark:     { url: "https://www.nrk.no/vestfoldogtelemark/toppsaker.rss",   category: "Vestfold og Telemark" },
  vestland:               { url: "https://www.nrk.no/vestland/toppsaker.rss",             category: "Vestland" },
  ostfold:                { url: "https://www.nrk.no/ostfold/toppsaker.rss",              category: "Østfold" },
};
