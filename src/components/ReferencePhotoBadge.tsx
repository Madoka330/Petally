"use client";

import { useEffect, useState } from "react";
import { ExternalLink, ImageOff } from "lucide-react";
import type { ReferencePhotoResult } from "@/types/flower";

const clientPhotoCache = new Map<string, ReferencePhotoResult>();

async function fetchReferencePhoto(
  name: string,
  latinName: string,
  signal: AbortSignal
): Promise<ReferencePhotoResult | null> {
  const key = `${latinName.trim().toLowerCase()}|${name.trim().toLowerCase()}`;
  const cached = clientPhotoCache.get(key);
  if (cached) return cached;

  const qs = new URLSearchParams();
  if (latinName.trim()) qs.set("latinName", latinName.trim());
  if (name.trim()) qs.set("name", name.trim());

  try {
    const res = await fetch(`/api/reference-photo?${qs.toString()}`, {
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as ReferencePhotoResult;
    clientPhotoCache.set(key, data);
    return data;
  } catch {
    return null;
  }
}

interface ReferencePhotoBadgeProps {
  name: string;
  latinName?: string;
  /** 紧凑模式用于折叠展开后的次要候选 */
  compact?: boolean;
}

export function ReferencePhotoBadge({
  name,
  latinName = "",
  compact = false,
}: ReferencePhotoBadgeProps) {
  const cacheKey = `${latinName.trim().toLowerCase()}|${name.trim().toLowerCase()}`;
  const [data, setData] = useState<ReferencePhotoResult | null>(
    () => clientPhotoCache.get(cacheKey) ?? null
  );
  const [loaded, setLoaded] = useState(() => clientPhotoCache.has(cacheKey));
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    if (clientPhotoCache.has(cacheKey)) return;
    const controller = new AbortController();
    void fetchReferencePhoto(name, latinName, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result) {
          setData(result);
        }
        setLoaded(true);
      }
    );
    return () => controller.abort();
  }, [cacheKey, latinName, name]);

  const fallbackSearchUrl =
    data?.searchUrl ||
    `https://www.bing.com/images/search?q=${encodeURIComponent(`${name} ${latinName} 花卉`.trim())}`;

  const sizeClass = compact ? "h-12 w-12" : "h-14 w-14";

  if (!loaded) {
    return (
      <div
        aria-label="正在加载参考图"
        className={`${sizeClass} shrink-0 animate-pulse rounded-lg border border-line bg-mount`}
      />
    );
  }

  if (data?.imageUrl && !imgBroken) {
    return (
      <a
        href={fallbackSearchUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        title={`标准植物参考图（来源：${data.attribution || data.source}），点击可查看更多实拍核对`}
        className={`group relative ${sizeClass} block shrink-0 overflow-hidden rounded-lg border border-line-strong bg-mount`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={data.imageUrl}
          alt={`${name} 标准参考图`}
          onError={() => setImgBroken(true)}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
        <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-ink/60 py-0.5 text-center text-[9px] leading-none text-sheet">
          参考图
        </span>
      </a>
    );
  }

  return (
    <a
      href={fallbackSearchUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title="点此打开图片搜索核对花朵实拍"
      className={`${sizeClass} flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-line-strong bg-paper px-1 text-center text-[10px] text-ink-muted transition-colors hover:border-moss hover:text-moss`}
    >
      <ImageOff className="h-3 w-3 opacity-70" strokeWidth={1.6} />
      <span className="inline-flex items-center gap-0.5 leading-none">
        搜图
        <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.6} />
      </span>
    </a>
  );
}
