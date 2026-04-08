import { fetchFeed, FEEDS } from "./feed.js";
import type { Article } from "./feed.js";

export interface HomepageRoom extends Article {
  size: 25 | 33 | 50 | 66 | 75 | 100;
  wrapperClasses: string;
  roomClasses: string;
  floorId: string;
  kicker?: string;
  label?: string;
}

export interface HomepageFloor {
  id: string;
  kind: "rooms" | "district" | "latest";
  classes: string;
  title?: string;
  rooms: HomepageRoom[];
}

export interface HomepageViewModel {
  newsflash: Article[];
  topPackage?: HomepageFloor;
  hero: HomepageRoom;
  featured: HomepageRoom[];
  breaking?: HomepageRoom;
  floors: HomepageFloor[];
}

type PartialArticle = Pick<Article, "title" | "link"> & Partial<Omit<Article, "title" | "link">>;

const FRONTPAGE_START_REGEX = /data-ec-list="nrkno_forside_floor_\d+"/;
const FLOOR_REGEX = /(<section class="([^"]*kur-floor[^"]*)"[\s\S]*?data-ec-list="([^"]+)"[\s\S]*?<\/section>)/g;
const ROOM_BLOCK_REGEX =
  /(<div\s+data-testid="kur-room-id-[^"]+"\s+class="([^"]*kur-room-wrapper[^"]*)"[\s\S]*?<div\s+class="([^"]*kur-room[^"]*)"[\s\S]*?data-ec-id="[^"]+"[\s\S]*?<\/a\s*>\s*<\/div>\s*<\/div>)/g;
const FALLBACK_PUBDATE = new Date(0).toUTCString();
const REGION_CATEGORIES = new Set([
  "Buskerud",
  "Innlandet",
  "Møre og Romsdal",
  "Nordland",
  "Rogaland",
  "Stor-Oslo",
  "Sørlandet",
  "Troms og Finnmark",
  "Trøndelag",
  "Vestfold og Telemark",
  "Vestland",
  "Østfold",
]);

async function fetchFrontpageFeed(): Promise<Article[]> {
  const { url, category } = FEEDS.toppsaker;
  return fetchFeed(url, category);
}

async function fetchSecondaryFeeds(): Promise<Article[]> {
  const results = await Promise.allSettled(
    Object.entries(FEEDS)
      .filter(([key]) => key !== "toppsaker")
      .map(([, { url, category }]) => fetchFeed(url, category))
  );
  return results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
}

async function fetchFrontpageHtml(): Promise<string> {
  const res = await fetch("https://www.nrk.no/");
  if (!res.ok) throw new Error(`Failed to fetch NRK frontpage: ${res.status}`);
  return res.text();
}

function decodeEntities(value: string | undefined): string {
  return (value ?? "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function textFromHtml(value: string | undefined): string {
  return decodeEntities(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeLink(link: string): string {
  try {
    const url = new URL(decodeEntities(link));
    return `${url.origin}${decodeURIComponent(url.pathname)}`.replace(/\/+$/, "");
  } catch {
    return decodeEntities(link).replace(/\/+$/, "");
  }
}

function sortNewestFirst<T extends { pubDate: string }>(articles: T[]): T[] {
  return [...articles].sort(
    (a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime()
  );
}

function dedupeByLink<T extends { link: string }>(articles: T[]): T[] {
  const seen = new Set<string>();
  return articles.filter((article) => {
    const key = normalizeLink(article.link);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildArticleIndex(articles: Article[]): Map<string, Article> {
  return new Map(articles.map((article) => [normalizeLink(article.link), article]));
}

function parseTitleParts(titleHtml: string | undefined): { title: string; kicker?: string } {
  const kickerHtml = titleHtml?.match(/<small>([\s\S]*?)<\/small>/)?.[1];
  const kicker = textFromHtml(kickerHtml) || undefined;
  const title = textFromHtml(titleHtml?.replace(/<small>[\s\S]*?<\/small>/, ""));
  return { title: title || kicker || "", kicker };
}

function mergeArticle(article: PartialArticle, byLink: Map<string, Article>): Article {
  const fallback = byLink.get(normalizeLink(article.link));
  return {
    title: article.title || fallback?.title || "",
    link: decodeEntities(article.link),
    pubDate: article.pubDate || fallback?.pubDate || FALLBACK_PUBDATE,
    imageUrl: fallback?.imageUrl || article.imageUrl,
    category: article.category || fallback?.category,
  };
}

function parseBestImageUrl(block: string): string | undefined {
  const srcsetMatches = [
    ...block.matchAll(/data-srcset="([^"]+)"/g),
    ...block.matchAll(/srcset="([^"]+)"/g),
  ];

  for (const [, srcset] of srcsetMatches) {
    const candidates = srcset
      .split(",")
      .map((part) => part.trim())
      .map((part) => {
        const [url, width] = part.split(/\s+/);
        return {
          url: decodeEntities(url),
          width: Number.parseInt(width ?? "0", 10) || 0,
        };
      })
      .filter((candidate) => candidate.url);

    if (candidates.length > 0) {
      return candidates.sort((a, b) => b.width - a.width)[0].url;
    }
  }

  return block.match(/<meta itemprop="contentUrl" content="([^"]+)"/)?.[1];
}

function parseRoomSize(wrapperClasses: string): HomepageRoom["size"] {
  const size = Number.parseInt(wrapperClasses.match(/kur-room--size-(\d+)/)?.[1] ?? "100", 10);
  if (size === 25 || size === 33 || size === 50 || size === 66 || size === 75 || size === 100) {
    return size;
  }
  return 100;
}

function parseRoom(
  block: string,
  wrapperClasses: string,
  roomClasses: string,
  floorId: string,
  byLink: Map<string, Article>
): HomepageRoom | null {
  const link = block.match(/<a href="([^"]+)"/)?.[1];
  const titleHtml = block.match(/<h[23][^>]*class="kur-room__title[^"]*"[\s\S]*?<span>\s*([\s\S]*?)\s*<\/span>\s*<\/h[23]/)?.[1];
  const labelHtml = block.match(/kur-label__tag[^>]*>([\s\S]*?)<\/span>/)?.[1];
  const { title, kicker } = parseTitleParts(titleHtml);

  if (!title || !link) return null;

  const article = mergeArticle(
    {
      title,
      link: decodeEntities(link),
      imageUrl: parseBestImageUrl(block),
    },
    byLink
  );

  return {
    ...article,
    size: parseRoomSize(wrapperClasses),
    wrapperClasses,
    roomClasses,
    floorId,
    kicker,
    label: textFromHtml(labelHtml) || undefined,
  };
}

function buildDistrictFloor(id: string, articles: Article[]): HomepageFloor | null {
  const rooms = sortNewestFirst(articles)
    .filter((article) => REGION_CATEGORIES.has(article.category ?? "") && article.imageUrl)
    .slice(0, 4)
    .map((article) => ({
      ...article,
      size: 25 as const,
      wrapperClasses: "district-room",
      roomClasses: "district-room",
      floorId: id,
    }));

  if (rooms.length === 0) return null;

  return {
    id,
    kind: "district",
    classes: "district-floor",
    title: "Nyheter fra ditt distrikt",
    rooms,
  };
}

function parseFrontpageFloors(html: string, byLink: Map<string, Article>, secondary: Article[]): HomepageFloor[] {
  const startMatch = html.match(FRONTPAGE_START_REGEX);
  if (!startMatch || startMatch.index == null) return [];

  const relevant = html.slice(startMatch.index);
  const floors: HomepageFloor[] = [];

  for (const match of relevant.matchAll(FLOOR_REGEX)) {
    const [, block, classes, id] = match;
    const rooms: HomepageRoom[] = [];

    for (const roomMatch of block.matchAll(ROOM_BLOCK_REGEX)) {
      const [, roomBlock, wrapperClasses, roomClasses] = roomMatch;
      const room = parseRoom(roomBlock, wrapperClasses, roomClasses, id, byLink);
      if (room) rooms.push(room);
    }

    if (rooms.length > 0) {
      floors.push({ id, kind: "rooms", classes, rooms });
      continue;
    }

    if (block.includes('id="ditt-distrikt"')) {
      const districtFloor = buildDistrictFloor(id, secondary);
      if (districtFloor) floors.push(districtFloor);
    }
  }

  return floors;
}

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
    .filter((word) => word.length > 3 && !STOPWORDS.has(word));
  return words.slice(0, 2).join(":");
}

function pickFromPools<T extends Article>(
  pools: T[][],
  count: number,
  used: Set<string>,
  { requireImage = true, topicCap = 1 }: { requireImage?: boolean; topicCap?: number } = {}
): T[] {
  const topicCount = new Map<string, number>();
  const result: T[] = [];

  for (const pool of pools) {
    for (const article of pool) {
      if (result.length >= count) return result;

      const key = normalizeLink(article.link);
      if (used.has(key)) continue;
      if (requireImage && !article.imageUrl) continue;

      const topic = topicKey(article.title);
      if ((topicCount.get(topic) ?? 0) >= topicCap) continue;

      result.push(article);
      used.add(key);
      topicCount.set(topic, (topicCount.get(topic) ?? 0) + 1);
    }
  }

  return result;
}

function firstMatching<T extends Article>(
  pools: T[][],
  used: Set<string>,
  predicate: (article: T) => boolean
): T | undefined {
  for (const pool of pools) {
    const article = pool.find((candidate) => predicate(candidate) && !used.has(normalizeLink(candidate.link)));
    if (article) return article;
  }
}

function removeUsedRooms(floors: HomepageFloor[], used: Set<string>): HomepageFloor[] {
  return floors.flatMap((floor) => {
    if (floor.kind !== "rooms") return [floor];
    const rooms = floor.rooms.filter((room) => !used.has(normalizeLink(room.link)));
    return rooms.length > 0 ? [{ ...floor, rooms }] : [];
  });
}

function isSisteStripeRoom(room: HomepageRoom | undefined): room is HomepageRoom {
  return Boolean(
    room &&
    (
      room.wrapperClasses.includes("sistestripe") ||
      room.roomClasses.includes("is-breaking") ||
      room.label?.toLowerCase() === "siste"
    )
  );
}

function shouldMergeLatestPackage(leadFloor: HomepageFloor | undefined, relatedFloor: HomepageFloor | undefined): boolean {
  return Boolean(
    leadFloor &&
    relatedFloor &&
    leadFloor.kind === "rooms" &&
    relatedFloor.kind === "rooms" &&
    leadFloor.classes.includes("kur-floor--mix") &&
    relatedFloor.classes.includes("kur-floor--mix") &&
    leadFloor.rooms.length === 1 &&
    isSisteStripeRoom(leadFloor.rooms[0]) &&
    relatedFloor.rooms.length >= 2 &&
    relatedFloor.rooms.length <= 4 &&
    relatedFloor.rooms.every((room) => Boolean(room.imageUrl))
  );
}

function mergeLatestPackageFloors(floors: HomepageFloor[]): HomepageFloor[] {
  const merged: HomepageFloor[] = [];

  for (let i = 0; i < floors.length; i += 1) {
    const current = floors[i];
    const next = floors[i + 1];

    if (shouldMergeLatestPackage(current, next)) {
      merged.push({
        id: `${current.id}__latest`,
        kind: "latest",
        classes: `${current.classes} latest-package ${next.classes}`,
        rooms: [...current.rooms, ...next.rooms],
      });
      i += 1;
      continue;
    }

    merged.push(current);
  }

  return merged;
}

function isTopPackageFloor(floor: HomepageFloor | undefined): floor is HomepageFloor {
  return Boolean(
    floor &&
    floor.kind === "rooms" &&
    floor.rooms.length >= 3 &&
    floor.rooms[0]?.imageUrl &&
    floor.rooms[0]?.size >= 75 &&
    (floor.classes.includes("kur-floor--top") || floor.classes.includes("kur-floor--dark-apartment"))
  );
}

function findTopPackageFloor(floors: HomepageFloor[]): HomepageFloor | undefined {
  return floors.find((floor) => isTopPackageFloor(floor));
}

function buildFallbackRoom(article: Article, floorId: string, size: HomepageRoom["size"] = 33): HomepageRoom {
  return {
    ...article,
    size,
    wrapperClasses: `kur-room-wrapper kur-room--size-${size}`,
    roomClasses: article.imageUrl ? "kur-room kur-room--has-artwork" : "kur-room kur-room--sistestripe",
    floorId,
  };
}

function buildFallbackFloors(articles: Article[]): HomepageFloor[] {
  const imageArticles = articles.filter((article) => article.imageUrl);
  const chunks: HomepageFloor[] = [];

  for (let i = 0; i < imageArticles.length; i += 3) {
    const rooms = imageArticles.slice(i, i + 3).map((article) => buildFallbackRoom(article, `fallback-${i}`, 33));
    if (rooms.length > 0) {
      chunks.push({ id: `fallback-${i}`, kind: "rooms", classes: "fallback-floor", rooms });
    }
  }

  return chunks;
}

export async function buildHomepage(): Promise<HomepageViewModel> {
  const [frontpageFeed, secondaryFeed, frontpageHtml] = await Promise.all([
    fetchFrontpageFeed(),
    fetchSecondaryFeeds(),
    fetchFrontpageHtml().catch(() => null),
  ]);

  const frontpage = sortNewestFirst(dedupeByLink(frontpageFeed));
  const secondary = sortNewestFirst(dedupeByLink(secondaryFeed));
  const newsflash = pickFromPools([frontpage, secondary], 8, new Set<string>(), {
    requireImage: false,
    topicCap: 1,
  });

  if (!frontpageHtml) {
    const fallbackRooms = frontpage.map((article) => buildFallbackRoom(article, "fallback-root", 33));
    const usedFallback = new Set<string>();
    const heroFallback = firstMatching([fallbackRooms], usedFallback, (article) => Boolean(article.imageUrl));
    if (!heroFallback) throw new Error("No article with image available");
    usedFallback.add(normalizeLink(heroFallback.link));
    const featuredFallback = pickFromPools([fallbackRooms], 2, usedFallback, { requireImage: true, topicCap: 99 });
    const breakingFallback = firstMatching([fallbackRooms], usedFallback, (article) => !article.imageUrl);
    if (breakingFallback) usedFallback.add(normalizeLink(breakingFallback.link));
    return {
      newsflash,
      topPackage: undefined,
      hero: heroFallback,
      featured: featuredFallback,
      breaking: breakingFallback,
      floors: buildFallbackFloors(frontpage.filter((article) => !usedFallback.has(normalizeLink(article.link)))),
    };
  }

  const byLink = buildArticleIndex([...frontpage, ...secondary]);
  const parsedFloors = mergeLatestPackageFloors(parseFrontpageFloors(frontpageHtml, byLink, secondary));
  const parsedRooms = parsedFloors.flatMap((floor) => floor.kind === "rooms" ? floor.rooms : []);

  if (parsedRooms.length < 3) {
    return {
      newsflash,
      topPackage: undefined,
      hero: buildFallbackRoom(frontpage[0], "fallback-root", 100),
      featured: frontpage.slice(1, 3).map((article) => buildFallbackRoom(article, "fallback-root", 50)),
      floors: buildFallbackFloors(frontpage.slice(3)),
    };
  }

  const topPackage = findTopPackageFloor(parsedFloors);
  const selectionFloors = topPackage
    ? parsedFloors.filter((floor) => floor.id !== topPackage.id)
    : parsedFloors;
  const selectionRooms = selectionFloors.flatMap((floor) => floor.kind === "rooms" ? floor.rooms : []);
  const used = new Set<string>();
  if (topPackage) {
    for (const room of topPackage.rooms) {
      used.add(normalizeLink(room.link));
    }
  }

  const heroPool = selectionRooms.length > 0 ? selectionRooms : parsedRooms;
  const selectionPools = [heroPool];
  const hero = firstMatching(selectionPools, used, (room) => Boolean(room.imageUrl));
  if (!hero) throw new Error("No article with image available");
  used.add(normalizeLink(hero.link));

  const featured = pickFromPools(selectionPools, 2, used, {
    requireImage: true,
    topicCap: 99,
  });

  const breaking = firstMatching(
    selectionPools,
    used,
    (room) => !room.imageUrl || Boolean(room.label) || room.wrapperClasses.includes("sistestripe")
  );
  if (breaking) used.add(normalizeLink(breaking.link));

  return {
    newsflash,
    topPackage,
    hero,
    featured,
    breaking,
    floors: removeUsedRooms(selectionFloors, used),
  };
}
