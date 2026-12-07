import type {
  CollectedEntry,
  FlowerSighting,
  FlowerSpecies,
} from "@/types/flower";

/** 地图上带真实坐标的一条花卉采集足迹 */
export interface MappedSighting {
  sighting: FlowerSighting;
  species: FlowerSpecies;
  lng: number;
  lat: number;
  cityLabel: string;
}

/** 顶部「已点亮城市」胶囊条目 */
export interface CitySummary {
  city: string;
  sightingCount: number;
  speciesCount: number;
  center: [number, number];
  bounds: [[number, number], [number, number]];
}

/** 屏幕聚合后的单个点位或「叠放标本纸环」簇 */
export interface FlowerCluster {
  id: string;
  lng: number;
  lat: number;
  items: MappedSighting[];
  primary: MappedSighting;
  /** 柔和的位置摘要（用于底部花束卡片带标题） */
  placeSummary: string;
}

/** 从完整标本库中提取所有带有经纬度坐标的采集记录，按时间倒序排列 */
export function extractMappedSightings(
  collection: Record<string, CollectedEntry>,
  allSpecies: FlowerSpecies[]
): {
  mapped: MappedSighting[];
  unmappedCount: number;
} {
  const speciesMap = new Map<string, FlowerSpecies>();
  for (const sp of allSpecies) {
    speciesMap.set(sp.id, sp);
  }

  const mapped: MappedSighting[] = [];
  let unmappedCount = 0;

  for (const entry of Object.values(collection)) {
    const species = speciesMap.get(entry.speciesId);
    if (!species) continue;

    for (const sighting of entry.sightings) {
      const coords = sighting.coordinates;
      if (
        coords &&
        Number.isFinite(coords.lat) &&
        Number.isFinite(coords.lng) &&
        Math.abs(coords.lat) <= 90 &&
        Math.abs(coords.lng) <= 180
      ) {
        const cleanCity = sighting.city?.trim() || "未标记城市";
        mapped.push({
          sighting,
          species,
          lng: coords.lng,
          lat: coords.lat,
          cityLabel: cleanCity,
        });
      } else {
        unmappedCount += 1;
      }
    }
  }

  mapped.sort((a, b) => {
    const timeDiff = (b.sighting.createdAt ?? 0) - (a.sighting.createdAt ?? 0);
    if (timeDiff !== 0) return timeDiff;
    return b.sighting.capturedAt.localeCompare(a.sighting.capturedAt);
  });

  return { mapped, unmappedCount };
}

/** 汇总所有已点亮城市，按采集帧数降序排列 */
export function buildCitySummaries(mapped: MappedSighting[]): CitySummary[] {
  const groups = new Map<string, MappedSighting[]>();

  for (const item of mapped) {
    const key = item.cityLabel;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }

  return Array.from(groups.entries())
    .map(([city, items]) => {
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      let sumLng = 0;
      let sumLat = 0;
      const speciesSet = new Set<string>();

      for (const it of items) {
        minLng = Math.min(minLng, it.lng);
        maxLng = Math.max(maxLng, it.lng);
        minLat = Math.min(minLat, it.lat);
        maxLat = Math.max(maxLat, it.lat);
        sumLng += it.lng;
        sumLat += it.lat;
        speciesSet.add(it.species.id);
      }

      return {
        city,
        sightingCount: items.length,
        speciesCount: speciesSet.size,
        center: [sumLng / items.length, sumLat / items.length] as [
          number,
          number,
        ],
        bounds: [
          [minLng, minLat],
          [maxLng, maxLat],
        ] as [[number, number], [number, number]],
      };
    })
    .sort((a, b) => {
      if (a.city === "未标记城市") return 1;
      if (b.city === "未标记城市") return -1;
      return (
        b.sightingCount - a.sightingCount ||
        a.city.localeCompare(b.city, "zh-CN")
      );
    });
}

/** 计算一组坐标点的外接地理边界 */
export function computeGeoBounds(
  items: { lng: number; lat: number }[]
): [[number, number], [number, number]] | null {
  if (items.length === 0) return null;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const it of items) {
    minLng = Math.min(minLng, it.lng);
    maxLng = Math.max(maxLng, it.lng);
    minLat = Math.min(minLat, it.lat);
    maxLat = Math.max(maxLat, it.lat);
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

function buildPlaceSummary(items: MappedSighting[]): string {
  if (items.length === 1) {
    const one = items[0];
    if (one.sighting.locationNote) {
      return one.sighting.city
        ? `${one.sighting.city} · ${one.sighting.locationNote}`
        : one.sighting.locationNote;
    }
    return one.cityLabel;
  }

  const distinctLocations = Array.from(
    new Set(
      items
        .map((it) => it.sighting.locationNote?.trim())
        .filter((v): v is string => Boolean(v))
    )
  );
  const distinctCities = Array.from(
    new Set(items.map((it) => it.cityLabel).filter((c) => c !== "未标记城市"))
  );

  if (distinctLocations.length === 1) {
    return distinctCities.length === 1
      ? `${distinctCities[0]} · ${distinctLocations[0]}`
      : distinctLocations[0];
  }

  if (distinctCities.length === 1) {
    return `${distinctCities[0]} · ${distinctLocations.length || items.length} 处花迹`;
  }

  if (distinctCities.length > 1) {
    return `${distinctCities.slice(0, 2).join("、")}${distinctCities.length > 2 ? ` 等 ${distinctCities.length} 城` : ""}`;
  }

  return `${items.length} 帧标本花迹`;
}

/**
 * 基于当前地图屏幕像素距离做实时防挤压聚合：
 * - 任何两朵花在屏幕上的间距小于 radiusPx（默认 56px）时，合并为一枚「叠放标本纸环」；
 * - 放大到校园或街区尺度时自动自然散开，缩小到跨城尺度时柔和合并，永远不互相盖住。
 */
export function clusterSightingsByScreenDistance(
  items: MappedSighting[],
  projectFn: (lngLat: [number, number]) => { x: number; y: number },
  radiusPx = 56
): FlowerCluster[] {
  if (items.length === 0) return [];

  const projected = items.map((item) => ({
    item,
    point: projectFn([item.lng, item.lat]),
  }));

  const radiusSq = radiusPx * radiusPx;
  const rawClusters: {
    anchorX: number;
    anchorY: number;
    members: MappedSighting[];
  }[] = [];

  for (const entry of projected) {
    let matched: (typeof rawClusters)[number] | null = null;
    let bestDistSq = radiusSq;

    for (const cluster of rawClusters) {
      const dx = entry.point.x - cluster.anchorX;
      const dy = entry.point.y - cluster.anchorY;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestDistSq) {
        bestDistSq = distSq;
        matched = cluster;
      }
    }

    if (matched) {
      const n = matched.members.length;
      matched.anchorX = (matched.anchorX * n + entry.point.x) / (n + 1);
      matched.anchorY = (matched.anchorY * n + entry.point.y) / (n + 1);
      matched.members.push(entry.item);
    } else {
      rawClusters.push({
        anchorX: entry.point.x,
        anchorY: entry.point.y,
        members: [entry.item],
      });
    }
  }

  return rawClusters.map((cluster) => {
    const count = cluster.members.length;
    const avgLng =
      cluster.members.reduce((sum, m) => sum + m.lng, 0) / count;
    const avgLat =
      cluster.members.reduce((sum, m) => sum + m.lat, 0) / count;
    const primary = cluster.members[0];
    const id = cluster.members
      .map((m) => m.sighting.id)
      .sort()
      .join("|");

    return {
      id,
      lng: avgLng,
      lat: avgLat,
      items: cluster.members,
      primary,
      placeSummary: buildPlaceSummary(cluster.members),
    };
  });
}
