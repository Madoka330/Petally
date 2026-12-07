import type {
  CollectedEntry,
  GeoPoint,
  PlaceSuggestion,
} from "@/types/flower";
import { distanceInMeters } from "./exif";

export interface ReverseGeocodeResult {
  city?: string;
  suggestedPlace?: string;
}

/**
 * 调用浏览器原生定位 API 获取当前坐标（需要用户点击允许，且正式部署时需 HTTPS）。
 */
export function requestCurrentLocation(): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("当前浏览器不支持定位功能，可以手动填写地名。"));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          source: "gps",
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error("定位权限未开启，你可以手动填写地名或留空。"));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error("获取定位超时，你可以稍后重试或直接填地名。"));
        } else {
          reject(new Error("暂时无法获取当前位置，你可以手动填写地名。"));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 60000,
      }
    );
  });
}

/**
 * 轻量逆地理编码（开源 Nominatim）：把经纬度翻译成“城市 + 大概地名”。
 * 4 秒超时或离线时安静降级，绝不卡住保存流程。
 */
export async function reverseGeocode(
  coords: Pick<GeoPoint, "lat" | "lng">
): Promise<ReverseGeocodeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      coords.lat
    )}&lon=${encodeURIComponent(coords.lng)}&accept-language=zh-CN`;

    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return {};

    const data = (await res.json()) as {
      address?: Record<string, string | undefined>;
      name?: string;
    };
    const addr = data.address ?? {};

    const rawCity =
      addr.city || addr.municipality || addr.town || addr.county || addr.state;
    const city = rawCity ? rawCity.replace(/市$/, "") : undefined;

    const placeParts = [
      data.name || addr.amenity || addr.tourism || addr.leisure || addr.building,
      addr.road || addr.neighbourhood || addr.suburb,
    ].filter((v): v is string => Boolean(v && v.trim()));

    const uniqueParts = Array.from(new Set(placeParts));
    const suggestedPlace = uniqueParts.slice(0, 2).join(" · ") || undefined;

    return { city, suggestedPlace };
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 无感常用地名胶囊：
 * 从已保存的真实采集记录里提炼出你用过的自定义地名。
 * 如果这次照片带有坐标，距离 250 米以内用过的地点会自动浮到最前面。
 */
export function buildPlaceSuggestions(
  collection: Record<string, CollectedEntry>,
  currentCoords?: GeoPoint,
  limit = 5
): PlaceSuggestion[] {
  const grouped = new Map<
    string,
    {
      locationNote: string;
      city?: string;
      useCount: number;
      lastUsedAt: number;
      nearestDistance?: number;
    }
  >();

  for (const entry of Object.values(collection)) {
    for (const s of entry.sightings) {
      if (s.isDemo) continue;
      const note = s.locationNote?.trim();
      if (!note) continue;

      const timestamp = s.createdAt ?? Date.parse(s.capturedAt.replace(/\./g, "-")) ?? 0;
      const dist =
        currentCoords && s.coordinates
          ? Math.round(distanceInMeters(currentCoords, s.coordinates))
          : undefined;

      const existing = grouped.get(note);
      if (!existing) {
        grouped.set(note, {
          locationNote: note,
          city: s.city?.trim() || undefined,
          useCount: 1,
          lastUsedAt: Number.isFinite(timestamp) ? timestamp : 0,
          nearestDistance: dist,
        });
      } else {
        existing.useCount += 1;
        if (timestamp > existing.lastUsedAt) {
          existing.lastUsedAt = timestamp;
          if (s.city?.trim()) existing.city = s.city.trim();
        }
        if (
          dist !== undefined &&
          (existing.nearestDistance === undefined || dist < existing.nearestDistance)
        ) {
          existing.nearestDistance = dist;
        }
      }
    }
  }

  return Array.from(grouped.values())
    .map((item) => ({
      locationNote: item.locationNote,
      city: item.city,
      useCount: item.useCount,
      lastUsedAt: item.lastUsedAt,
      distanceMeters: item.nearestDistance,
      isNearby:
        item.nearestDistance !== undefined && item.nearestDistance <= 250,
    }))
    .sort((a, b) => {
      if (a.isNearby !== b.isNearby) return a.isNearby ? -1 : 1;
      if (a.isNearby && b.isNearby && a.distanceMeters !== undefined && b.distanceMeters !== undefined) {
        return a.distanceMeters - b.distanceMeters;
      }
      return b.lastUsedAt - a.lastUsedAt || b.useCount - a.useCount;
    })
    .slice(0, limit);
}

export function formatCoordinatesLabel(coords: GeoPoint): string {
  const latDir = coords.lat >= 0 ? "N" : "S";
  const lngDir = coords.lng >= 0 ? "E" : "W";
  return `${Math.abs(coords.lat).toFixed(4)}°${latDir}, ${Math.abs(coords.lng).toFixed(4)}°${lngDir}`;
}
