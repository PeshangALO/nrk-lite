import { fetchFeed, FEEDS, Article } from "./feed";

export interface HomepageViewModel {
  hero: Article;
  featured: Article[];  // 2 articles, medium cards
  grid: Article[];      // up to 8 articles, small cards
  latest: Article[];    // 6 articles for the ticker (no image required)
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

  // Hero: first article with an image
  const withImage = all.filter((a) => a.imageUrl);
  const hero = withImage[0];
  if (!hero) throw new Error("No article with image available");
  used.add(hero.link);

  // Featured: 2 articles, each from a different topic cluster than hero and each other
  const featured = pick(all, 2, used, { requireImage: true, topicCap: 1 });

  // Grid: 8 articles, max 2 per topic cluster for variety
  const grid = pick(all, 8, used, { requireImage: true, topicCap: 2 });

  // Ticker (latest): next 6 articles regardless of image, topic-diverse
  const latest = pick(all, 6, used, { requireImage: false, topicCap: 1 });

  // Stream: everything left with an image, for infinite scroll
  const usedSnapshot = new Set(used);
  const stream = all.filter((a) => a.imageUrl && !usedSnapshot.has(a.link));

  return { hero, featured, grid, latest, stream };
}
