import { z } from "zod";

const NRK_RSS_URL = "https://www.nrk.no/toppsaker.rss";
const CACHE_TTL_MS = 60 * 1000; // 1 minute

const ArticleSchema = z.object({
  title: z.string(),
  link: z.string().url(),
  pubDate: z.string(),
  imageUrl: z.string().url().optional(),
});

export type Article = z.infer<typeof ArticleSchema>;

let cache: { articles: Article[]; fetchedAt: number } | null = null;

function parseRSS(xml: string): Article[] {
  const items = xml.match(/<item>([\s\S]*?)<\/item>/g) ?? [];

  return items.flatMap((item) => {
    const title = item.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1]
      ?? item.match(/<title>(.*?)<\/title>/)?.[1]
      ?? "";
    const link = item.match(/<link>(.*?)<\/link>/)?.[1]
      ?? item.match(/<guid[^>]*>(.*?)<\/guid>/)?.[1]
      ?? "";
    const pubDate = item.match(/<pubDate>(.*?)<\/pubDate>/)?.[1] ?? "";
    const imageUrl = item.match(/<media:content[^>]+medium="image"[^>]+url="([^"]+)"/)?.[1]
      ?? item.match(/<media:content[^>]+url="([^"]+)"[^>]+medium="image"/)?.[1];

    const result = ArticleSchema.safeParse({ title, link, pubDate, imageUrl });
    return result.success ? [result.data] : [];
  });
}

export async function fetchFeed(): Promise<Article[]> {
  const now = Date.now();

  if (cache && now - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.articles;
  }

  const res = await fetch(NRK_RSS_URL);
  if (!res.ok) throw new Error(`Failed to fetch RSS: ${res.status}`);

  const xml = await res.text();
  const articles = parseRSS(xml);

  cache = { articles, fetchedAt: now };
  return articles;
}
