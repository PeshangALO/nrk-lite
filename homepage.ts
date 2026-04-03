import { fetchFeed, FEEDS, Article } from "./feed";

export interface HomepageViewModel {
  newsflash: Article[]; // 8 text-only latest headlines (top list)
  hero: Article;        // 1 full-width lead story with image
  featured: Article[];  // 2 side-by-side cards with images
  grid: Article[];      // 9 articles in 3-column grid
  stream: Article[];    // remaining articles for infinite scroll
}

// ── Fetch & merge ─────────────────────────────────────────────────────────────

async function fetchAllFeeds(): Promise<Article[]> {
  const results = await Promise.allSettled(
    Object.values(FEEDS).map(({ url, category }) => fetchFeed(url, category))
  );
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

// ── Deduplicate by URL ────────────────────────────────────────────────────────

function dedupe(articles: Article[]): Article[] {
  const seen = new Set<string>();
  return articles.filter((a) => {
    if (seen.has(a.link)) return false;
    seen.add(a.link);
    return true;
  });
}

// ── Topic key ─────────────────────────────────────────────────────────────────
// Extract a rough topic cluster from the title to avoid adjacent similar stories.

const STOPWORDS = new Set([
  "og", "i", "på", "er", "det", "en", "et", "de", "som", "til", "av",
  "for", "med", "har", "han", "hun", "vi", "ikke", "om", "at", "fra",
  "etter", "skal", "seg", "kan", "vil", "var", "the", "a", "an", "in",
  "to", "of", "and", "is", "it", "that", "on", "are", "was",
]);

function topicKey(title: string): string {
  const words = title
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOPWORDS.has(w));
  return words.slice(0, 2).join(":");
}

// ── Selection ─────────────────────────────────────────────────────────────────
// Pick `count` articles from pool ensuring topic diversity.
// requireImage=true skips articles without an imageUrl.

function pick(
  pool: Article[],
  count: number,
  used: Set<string>,
  { requireImage = true, topicCap = 1 }: { requireImage?: boolean; topicCap?: number } = {}
): Article[] {
  const topicCount = new Map<string, number>();
  const result: Article[] = [];

  for (const a of pool) {
    if (result.length >= count) break;
    if (used.has(a.link)) continue;
    if (requireImage && !a.imageUrl) continue;

    const topic = topicKey(a.title);
    if ((topicCount.get(topic) ?? 0) >= topicCap) continue;

    result.push(a);
    used.add(a.link);
    topicCount.set(topic, (topicCount.get(topic) ?? 0) + 1);
  }

  return result;
}

// ── Build ─────────────────────────────────────────────────────────────────────

export async function buildHomepage(): Promise<HomepageViewModel> {
  // Merge both feeds, dedupe, sort newest-first
  const all = dedupe(await fetchAllFeeds()).sort(
    (a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime()
  );

  const used = new Set<string>();

  // Newsflash: 8 latest text-only headlines (no image required), topic-diverse
  const newsflash = pick(all, 8, used, { requireImage: false, topicCap: 1 });

  // Hero: first remaining article with an image
  const hero = all.find((a) => a.imageUrl && !used.has(a.link));
  if (!hero) throw new Error("No article with image available");
  used.add(hero.link);

  // Featured: 2 side-by-side cards with images
  const featured = pick(all, 2, used, { requireImage: true, topicCap: 1 });

  // Grid: 9 articles in 3-column grid, max 2 per topic for variety
  const grid = pick(all, 9, used, { requireImage: true, topicCap: 2 });

  // Stream: everything left with an image, for infinite scroll
  const usedSnapshot = new Set(used);
  const stream = all.filter((a) => a.imageUrl && !usedSnapshot.has(a.link));

  return { newsflash, hero, featured, grid, stream };
}
