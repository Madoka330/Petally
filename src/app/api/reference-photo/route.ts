import { NextResponse, type NextRequest } from "next/server";
import type { ReferencePhotoResult } from "@/types/flower";

interface CachedEntry {
  result: ReferencePhotoResult;
  expiresAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;
const FETCH_TIMEOUT_MS = 4_500;
const photoCache = new Map<string, CachedEntry>();

function buildBingSearchUrl(name: string, latinName: string): string {
  const query = name ? `${name} ${latinName} 花卉` : `${latinName} flower`;
  return `https://www.bing.com/images/search?q=${encodeURIComponent(query.trim())}`;
}

/** 清理学名中的 spp. / × / var. 等后缀，提高植物图库命中率 */
function cleanLatinForLookup(raw: string): string {
  return raw
    .replace(/\bspp?\.?/gi, "")
    .replace(/[×✕]/g, " ")
    .replace(/\b(var|subsp|cv|f)\.\s*\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJsonWithTimeout<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "PetallyBotanicalNotebook/1.0 (https://github.com/Madoka330/Petally)",
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryINaturalist(
  latinQuery: string
): Promise<{ imageUrl: string; attribution?: string } | null> {
  if (!latinQuery) return null;
  const url = `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(latinQuery)}&per_page=3`;
  const data = await fetchJsonWithTimeout<{
    results?: Array<{
      name?: string;
      iconic_taxon_name?: string;
      default_photo?: {
        square_url?: string;
        medium_url?: string;
        attribution?: string;
      };
    }>;
  }>(url);

  const plantMatch =
    data?.results?.find(
      (r) => r.iconic_taxon_name === "Plantae" && r.default_photo?.medium_url
    ) ?? data?.results?.find((r) => Boolean(r.default_photo?.medium_url));

  const photo = plantMatch?.default_photo;
  const imageUrl = photo?.medium_url || photo?.square_url;
  if (!imageUrl) return null;

  return {
    imageUrl,
    attribution: photo?.attribution || "iNaturalist",
  };
}

async function queryWikipedia(
  query: string,
  lang: "en" | "zh"
): Promise<{ imageUrl: string; attribution?: string } | null> {
  if (!query) return null;
  const title = query.replace(/\s+/g, "_");
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const data = await fetchJsonWithTimeout<{
    thumbnail?: { source?: string };
    title?: string;
  }>(url);

  if (!data?.thumbnail?.source) return null;
  return {
    imageUrl: data.thumbnail.source,
    attribution: lang === "zh" ? "维基百科" : "Wikipedia",
  };
}

export async function GET(req: NextRequest) {
  const rawLatin = (req.nextUrl.searchParams.get("latinName") || "").trim();
  const rawName = (req.nextUrl.searchParams.get("name") || "").trim();

  if (!rawLatin && !rawName) {
    return NextResponse.json(
      { error: "请提供植物中文名或拉丁学名。" },
      { status: 400 }
    );
  }

  const cleanLatin = cleanLatinForLookup(rawLatin);
  const cacheKey = `${cleanLatin.toLowerCase()}|${rawName.toLowerCase()}`;
  const now = Date.now();
  const cached = photoCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return NextResponse.json(cached.result);
  }

  const searchUrl = buildBingSearchUrl(rawName, cleanLatin);
  let result: ReferencePhotoResult = {
    imageUrl: null,
    source: "none",
    searchUrl,
  };

  // 1. 优先查询 iNaturalist 植物专业图库（按拉丁学名准确度最高）
  const inat = await queryINaturalist(cleanLatin || rawName);
  if (inat) {
    result = {
      imageUrl: inat.imageUrl,
      source: "inaturalist",
      attribution: inat.attribution,
      searchUrl,
    };
  } else {
    // 2. 备用查询英文/中文维基百科摘要缩略图
    const wikiEn = cleanLatin ? await queryWikipedia(cleanLatin, "en") : null;
    const wiki = wikiEn ?? (rawName ? await queryWikipedia(rawName, "zh") : null);
    if (wiki) {
      result = {
        imageUrl: wiki.imageUrl,
        source: "wikipedia",
        attribution: wiki.attribution,
        searchUrl,
      };
    }
  }

  if (photoCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = photoCache.keys().next().value;
    if (oldestKey) photoCache.delete(oldestKey);
  }
  photoCache.set(cacheKey, { result, expiresAt: now + CACHE_TTL_MS });

  return NextResponse.json(result);
}
