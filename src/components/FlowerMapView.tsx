"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Camera,
  Compass,
  Eye,
  ImagePlus,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  X,
} from "lucide-react";
import {
  buildCitySummaries,
  clusterSightingsByScreenDistance,
  computeGeoBounds,
  extractMappedSightings,
  type FlowerCluster,
  type MappedSighting,
} from "@/lib/mapClustering";
import {
  applyBotanicalHerbariumTheme,
  OPENFREEMAP_HERBARIUM_PROVIDER,
  OSM_FALLBACK_PROVIDER,
  type MapTileProviderId,
} from "@/lib/mapStyle";
import type { CollectedEntry, FlowerSpecies } from "@/types/flower";

interface FlowerMapViewProps {
  collection: Record<string, CollectedEntry>;
  allSpecies: FlowerSpecies[];
  isDemoActive: boolean;
  hasRealCollection: boolean;
  onOpenSpecies: (speciesId: string) => void;
  onTriggerCapture: (mode: "camera" | "album") => void;
  onEnableDemo: () => void;
}

interface ActiveBouquetState {
  placeSummary: string;
  sightingIds: string[];
}

const DEFAULT_CENTER: [number, number] = [119.8, 31.1];
const DEFAULT_ZOOM = 5.4;

function buildMarkerElement(
  cluster: FlowerCluster,
  isSelected: boolean,
  onClick: () => void
): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = isSelected ? "petally-pin petally-pin--active" : "petally-pin";
  btn.setAttribute(
    "aria-label",
    cluster.items.length > 1
      ? `${cluster.placeSummary}，共 ${cluster.items.length} 帧标本`
      : `${cluster.primary.species.name}，${cluster.placeSummary}`
  );

  // 3 帧及以上：露出第 2 层错开的薄标本纸环（不用红点数字，一眼看出叠放层次）
  if (cluster.items.length >= 3) {
    const ring2 = document.createElement("span");
    ring2.className = "petally-pin-ring petally-pin-ring-2";
    const thirdSwatch = cluster.items[2]?.species.colorSwatch;
    if (thirdSwatch) {
      ring2.style.background = `linear-gradient(135deg, #FCFDF9 35%, ${thirdSwatch}55 100%)`;
    }
    btn.appendChild(ring2);
  }

  // 2 帧及以上：露出第 1 层错开的薄标本纸环
  if (cluster.items.length >= 2) {
    const ring1 = document.createElement("span");
    ring1.className = "petally-pin-ring petally-pin-ring-1";
    const secondSwatch = cluster.items[1]?.species.colorSwatch;
    if (secondSwatch) {
      ring1.style.background = `linear-gradient(135deg, #FCFDF9 35%, ${secondSwatch}66 100%)`;
    }
    btn.appendChild(ring1);
  }

  // 最上层核心圆形花朵徽章
  const core = document.createElement("span");
  core.className = "petally-pin-core";

  const coverImage =
    cluster.primary.sighting.thumbUrl || cluster.primary.sighting.photoUrl;

  if (coverImage) {
    const img = document.createElement("img");
    img.src = coverImage;
    img.alt = cluster.primary.species.name;
    core.appendChild(img);
  } else {
    // 演示预览条目无实拍图时，用柔和植物颜料圆片承接
    core.style.background = `radial-gradient(circle at 38% 35%, #FCFDF9 0%, ${cluster.primary.species.colorSwatch}99 72%, ${cluster.primary.species.colorSwatch}CC 100%)`;
    const dot = document.createElement("span");
    dot.style.width = "10px";
    dot.style.height = "10px";
    dot.style.borderRadius = "9999px";
    dot.style.backgroundColor = "#FCFDF9";
    dot.style.border = "1px solid rgba(26, 43, 34, 0.25)";
    core.appendChild(dot);
  }

  btn.appendChild(core);

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });

  return btn;
}

export function FlowerMapView({
  collection,
  allSpecies,
  isDemoActive,
  hasRealCollection,
  onOpenSpecies,
  onTriggerCapture,
  onEnableDemo,
}: FlowerMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const providerRef = useRef<MapTileProviderId>("openfreemap-herbarium");
  const hasLoadedStyleRef = useRef(false);
  const prevMappedCountRef = useRef(0);

  const [selectedCity, setSelectedCity] = useState<string>("all");
  const [activeBouquet, setActiveBouquet] = useState<ActiveBouquetState | null>(
    null
  );
  const [providerId, setProviderId] = useState<MapTileProviderId>(
    "openfreemap-herbarium"
  );
  const [mapFailed, setMapFailed] = useState(false);

  const { mapped, unmappedCount } = useMemo(
    () => extractMappedSightings(collection, allSpecies),
    [collection, allSpecies]
  );
  const cities = useMemo(() => buildCitySummaries(mapped), [mapped]);

  const effectiveCity = useMemo(() => {
    if (selectedCity === "all") return "all";
    return cities.some((c) => c.city === selectedCity) ? selectedCity : "all";
  }, [cities, selectedCity]);

  const mappedById = useMemo(() => {
    const dict = new Map<string, MappedSighting>();
    for (const item of mapped) {
      dict.set(item.sighting.id, item);
    }
    return dict;
  }, [mapped]);

  // 根据最新数据库实时投影当前展开的花束卡片（删除/编辑后立刻同步）
  const bouquetItems = useMemo(() => {
    if (!activeBouquet) return [];
    return activeBouquet.sightingIds
      .map((id) => mappedById.get(id))
      .filter((item): item is MappedSighting => Boolean(item));
  }, [activeBouquet, mappedById]);

  const mappedRef = useRef<MappedSighting[]>(mapped);
  const activeBouquetIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mappedRef.current = mapped;
  }, [mapped]);

  useEffect(() => {
    activeBouquetIdsRef.current = new Set(
      activeBouquet ? activeBouquet.sightingIds : []
    );
  }, [activeBouquet]);

  const fitToSightings = useCallback(
    (items: { lng: number; lat: number }[], animate = true) => {
      const map = mapRef.current;
      if (!map || items.length === 0) return;

      if (items.length === 1) {
        map.flyTo({
          center: [items[0].lng, items[0].lat],
          zoom: 15,
          duration: animate ? 650 : 0,
        });
        return;
      }

      const bounds = computeGeoBounds(items);
      if (!bounds) return;

      const [[minLng, minLat], [maxLng, maxLat]] = bounds;
      const isSameSpot =
        Math.abs(maxLng - minLng) < 0.0005 &&
        Math.abs(maxLat - minLat) < 0.0005;

      if (isSameSpot) {
        map.flyTo({
          center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2],
          zoom: 16,
          duration: animate ? 650 : 0,
        });
        return;
      }

      map.fitBounds(bounds, {
        padding: { top: 96, bottom: 132, left: 52, right: 56 },
        maxZoom: 16,
        duration: animate ? 700 : 0,
      });
    },
    []
  );

  const renderClusters = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const marker of markersRef.current) {
      marker.remove();
    }
    markersRef.current = [];

    const currentItems = mappedRef.current;
    if (currentItems.length === 0) return;

    const clusters = clusterSightingsByScreenDistance(
      currentItems,
      (lngLat) => {
        const pt = map.project(lngLat);
        return { x: pt.x, y: pt.y };
      },
      56
    );

    const selectedIds = activeBouquetIdsRef.current;

    for (const cluster of clusters) {
      const isSelected =
        selectedIds.size > 0 &&
        cluster.items.some((item) => selectedIds.has(item.sighting.id));

      const el = buildMarkerElement(cluster, isSelected, () => {
        setActiveBouquet({
          placeSummary: cluster.placeSummary,
          sightingIds: cluster.items.map((it) => it.sighting.id),
        });
        // 点击点位时略微把地图中心往下偏移一点，让点位稳稳留在底部花束卡片上方
        map.easeTo({
          center: [cluster.lng, cluster.lat],
          padding: { top: 72, bottom: 230, left: 24, right: 24 },
          duration: 380,
        });
      });

      const marker = new Marker({
        element: el,
        anchor: "center",
      })
        .setLngLat([cluster.lng, cluster.lat])
        .addTo(map);

      markersRef.current.push(marker);
    }
  }, []);

  // 初始化 MapLibre 实例
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const initialItems = mappedRef.current;
    const initialCenter: [number, number] =
      initialItems.length > 0
        ? [initialItems[0].lng, initialItems[0].lat]
        : DEFAULT_CENTER;

    setWorkerUrl("/maplibre-gl-worker.mjs");

    const map = new MapLibreMap({
      container,
      style: OPENFREEMAP_HERBARIUM_PROVIDER.style,
      center: initialCenter,
      zoom: initialItems.length > 0 ? 11 : DEFAULT_ZOOM,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });

    map.addControl(new AttributionControl({ compact: true }), "bottom-left");

    mapRef.current = map;
    providerRef.current = "openfreemap-herbarium";
    hasLoadedStyleRef.current = false;

    const handleStyleLoad = () => {
      hasLoadedStyleRef.current = true;
      if (providerRef.current === "openfreemap-herbarium") {
        applyBotanicalHerbariumTheme(map);
      }
      renderClusters();
    };

    const handleLoad = () => {
      if (mappedRef.current.length > 0) {
        fitToSightings(mappedRef.current, false);
        prevMappedCountRef.current = mappedRef.current.length;
      }
      renderClusters();
    };

    const handleMoveOrZoom = () => {
      renderClusters();
    };

    const handleMapClick = () => {
      setActiveBouquet(null);
    };

    const handleError = () => {
      if (
        !hasLoadedStyleRef.current &&
        providerRef.current === "openfreemap-herbarium"
      ) {
        providerRef.current = "osm-fallback";
        setProviderId("osm-fallback");
        map.setStyle(OSM_FALLBACK_PROVIDER.style);
      } else if (!hasLoadedStyleRef.current) {
        setMapFailed(true);
      }
    };

    map.on("style.load", handleStyleLoad);
    map.on("load", handleLoad);
    map.on("moveend", handleMoveOrZoom);
    map.on("zoomend", handleMoveOrZoom);
    map.on("click", handleMapClick);
    map.on("error", handleError);

    return () => {
      for (const marker of markersRef.current) {
        marker.remove();
      }
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [fitToSightings, renderClusters]);

  // 数据变化或选中花束变化时刷新点位；首次从 0 变成有定位花朵时自动聚焦
  useEffect(() => {
    renderClusters();
    if (prevMappedCountRef.current === 0 && mapped.length > 0) {
      fitToSightings(mapped, true);
    }
    prevMappedCountRef.current = mapped.length;
  }, [mapped, activeBouquet, renderClusters, fitToSightings]);

  function handleSelectCity(city: string) {
    setSelectedCity(city);
    setActiveBouquet(null);
    if (city === "all") {
      fitToSightings(mapped, true);
      return;
    }
    const target = mapped.filter((item) => item.cityLabel === city);
    if (target.length > 0) {
      fitToSightings(target, true);
    }
  }

  function handleZoom(delta: number) {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      zoom: Math.max(2, Math.min(18, map.getZoom() + delta)),
      duration: 240,
    });
  }

  return (
    <section
      aria-label="赏花地图"
      className="relative flex-1 overflow-hidden border-t border-line bg-paper"
    >
      {/* MapLibre 画布容器 */}
      <div
        ref={mapContainerRef}
        className="h-[calc(100dvh-4rem)] w-full sm:h-[calc(100dvh-5rem)]"
      />

      {/* 顶部悬浮「已点亮城市」胶囊条 */}
      {mapped.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3 sm:top-4 sm:px-6">
          <div className="no-scrollbar pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-full border border-line-strong bg-sheet/95 p-1.5 shadow-sm backdrop-blur-sm">
            <button
              type="button"
              onClick={() => handleSelectCity("all")}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                effectiveCity === "all"
                  ? "bg-moss text-sheet"
                  : "text-ink-muted hover:bg-mount hover:text-ink"
              }`}
            >
              <Compass className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>
                全部足迹 · {mapped.length}
              </span>
            </button>

            {cities.map((cityItem) => {
              const active = effectiveCity === cityItem.city;
              return (
                <button
                  key={cityItem.city}
                  type="button"
                  onClick={() => handleSelectCity(cityItem.city)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                    active
                      ? "bg-moss text-sheet"
                      : "text-ink hover:bg-mount"
                  }`}
                >
                  <span>{cityItem.city}</span>
                  <span
                    className={
                      active ? "text-sheet/80" : "text-ink-muted"
                    }
                  >
                    {cityItem.sightingCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 右上侧克制的缩放与归位控件（避开右下角实验台入口） */}
      <div className="absolute top-16 right-3 z-20 flex flex-col overflow-hidden rounded-xl border border-line-strong bg-sheet/95 shadow-sm backdrop-blur-sm sm:top-20 sm:right-5">
        <button
          type="button"
          onClick={() => handleZoom(1.2)}
          aria-label="放大地图"
          className="flex h-9 w-9 cursor-pointer items-center justify-center border-b border-line text-ink transition-colors hover:bg-mount"
        >
          <Plus className="h-4 w-4" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          onClick={() => handleZoom(-1.2)}
          aria-label="缩小地图"
          className="flex h-9 w-9 cursor-pointer items-center justify-center border-b border-line text-ink transition-colors hover:bg-mount"
        >
          <Minus className="h-4 w-4" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedCity("all");
            setActiveBouquet(null);
            if (mapped.length > 0) {
              fitToSightings(mapped, true);
            } else {
              mapRef.current?.flyTo({
                center: DEFAULT_CENTER,
                zoom: DEFAULT_ZOOM,
                duration: 500,
              });
            }
          }}
          aria-label="重置视野查看全部花迹"
          title="查看全部花迹"
          className="flex h-9 w-9 cursor-pointer items-center justify-center text-ink transition-colors hover:bg-mount"
        >
          <LocateFixed className="h-4 w-4" strokeWidth={1.6} />
        </button>
      </div>

      {/* 温和提示：部分无定位标本说明或底图切换状态 */}
      {(unmappedCount > 0 || providerId === "osm-fallback" || mapFailed) && (
        <div className="pointer-events-none absolute top-16 left-3 z-20 flex flex-col items-start gap-1.5 sm:top-20 sm:left-5">
          {unmappedCount > 0 && mapped.length > 0 && (
            <span className="rounded-full border border-line bg-sheet/92 px-3 py-1 text-[11px] text-ink-muted backdrop-blur-sm tabular-nums">
              另有 {unmappedCount} 帧标本未记录定位
            </span>
          )}
          {providerId === "osm-fallback" && !mapFailed && (
            <span className="rounded-full border border-line bg-sheet/92 px-3 py-1 text-[11px] text-ink-muted backdrop-blur-sm">
              已切换至备用手账底图
            </span>
          )}
          {mapFailed && (
            <span className="rounded-full border border-clay/40 bg-sheet px-3 py-1 text-[11px] text-clay">
              底图加载较慢，请检查网络后刷新试试
            </span>
          )}
        </div>
      )}

      {/* 暂无带定位花迹时的安静空状态卡片 */}
      {mapped.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4 pb-20">
          <div className="pointer-events-auto w-full max-w-sm rounded-2xl border border-line-strong bg-sheet/96 px-6 py-6 text-center shadow-sm backdrop-blur-sm">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-mount text-moss">
              <MapPin className="h-4 w-4" strokeWidth={1.7} />
            </div>
            <h2 className="font-serif text-lg font-semibold text-ink">
              地图上还没有花朵足迹
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              拍下带 GPS 信息的花朵，或在收录时点一下定位，就会在这里落成一枚圆形标本。密集的花坛会自动叠成薄纸环，不会挤成一团。
            </p>
            {unmappedCount > 0 && (
              <p className="mt-2 text-[11px] text-ochre tabular-nums">
                当前本地已有 {unmappedCount} 帧标本，但它们还没有坐标信息。
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => onTriggerCapture("camera")}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-moss px-3.5 text-xs font-medium text-sheet hover:bg-moss-hover"
              >
                <Camera className="h-3.5 w-3.5" strokeWidth={1.7} />
                <span>拍一朵带定位的花</span>
              </button>
              <button
                type="button"
                onClick={() => onTriggerCapture("album")}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong bg-paper px-3.5 text-xs font-medium text-ink hover:bg-mount"
              >
                <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>从相册选图</span>
              </button>
              {!hasRealCollection && !isDemoActive && (
                <button
                  type="button"
                  onClick={onEnableDemo}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-sheet px-3.5 text-xs font-medium text-ink-muted hover:bg-mount hover:text-ink"
                >
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>先看示例花迹</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 底部横滑「花束卡片带」：点按任意花朵或叠放纸环后抽出 */}
      {bouquetItems.length > 0 && activeBouquet && (
        <div className="animate-sheet-reveal pointer-events-none absolute inset-x-0 bottom-[5.25rem] z-30 flex justify-center px-3 sm:bottom-[5.5rem] sm:px-6">
          <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-line-strong bg-sheet/98 p-3 shadow-md backdrop-blur-sm sm:p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
              <div className="flex min-w-0 items-center gap-2">
                <MapPin
                  className="h-3.5 w-3.5 shrink-0 text-moss"
                  strokeWidth={1.7}
                />
                <span className="truncate text-xs font-medium text-ink">
                  {activeBouquet.placeSummary}
                </span>
                <span className="shrink-0 text-[11px] text-ink-muted tabular-nums">
                  · {bouquetItems.length} 帧标本
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveBouquet(null)}
                aria-label="收起花束卡片"
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-mount hover:text-ink"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.7} />
              </button>
            </div>

            <div className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-0.5">
              {bouquetItems.map((item) => {
                const imgSrc = item.sighting.thumbUrl || item.sighting.photoUrl;
                return (
                  <button
                    key={item.sighting.id}
                    type="button"
                    onClick={() => onOpenSpecies(item.species.id)}
                    className="group flex w-[256px] shrink-0 snap-start cursor-pointer items-center gap-3 rounded-xl border border-line bg-paper p-2 text-left transition-colors hover:border-moss hover:bg-sheet sm:w-[276px]"
                  >
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-line bg-mount">
                      {imgSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={imgSrc}
                          alt={item.species.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-full w-full items-center justify-center"
                          style={{
                            background: `linear-gradient(145deg, ${item.species.colorSwatch}52 0%, #FCFDF9 75%)`,
                          }}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-ink/20"
                            style={{
                              backgroundColor: item.species.colorSwatch,
                            }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-1.5">
                        <span className="truncate font-serif text-sm font-semibold text-ink group-hover:text-moss">
                          {item.species.name}
                        </span>
                        <span className="shrink-0 text-[10px] text-ink-muted">
                          {item.species.isPreset ? item.species.family : "新发现"}
                        </span>
                      </div>

                      <p className="mt-0.5 truncate text-[11px] text-ink-muted tabular-nums">
                        {item.sighting.capturedAt}
                        {item.sighting.locationNote
                          ? ` · ${item.sighting.locationNote}`
                          : ""}
                      </p>

                      <p className="mt-1 truncate text-[11px] text-ink/80">
                        {item.sighting.fieldNote ||
                          item.sighting.cultivarNote ||
                          item.species.flowerLanguage}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
