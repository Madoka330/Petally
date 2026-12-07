"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  BookOpen,
  Calendar,
  Camera,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Loader2,
  Map as MapIcon,
  Palette,
  Search,
  X,
} from "lucide-react";
import {
  COLOR_META,
  DEMO_COLLECTED_ENTRIES,
  PRESET_FLOWERS,
  SEASON_META,
} from "@/data/flowers";
import {
  deleteSightingFromDb,
  loadHerbariumSnapshot,
  saveCustomSpeciesToDb,
  saveSightingToDb,
  setSpeciesCoverInDb,
  updateSightingInDb,
} from "@/lib/db";
import { extractExifMetadata } from "@/lib/exif";
import {
  compressFlowerPhoto,
  formatTodaySpecimenDate,
  type CompressedFlowerPhoto,
} from "@/lib/image";
import { buildPlaceSuggestions } from "@/lib/location";
import type {
  CollectedEntry,
  CollectionFilter,
  ColorKey,
  DevMockAiMode,
  FlowerSighting,
  FlowerSpecies,
  GeoPoint,
  GroupByMode,
  SeasonKey,
} from "@/types/flower";
import { CaptureRecordModal } from "./CaptureRecordModal";
import { DevSandboxDrawer } from "./DevSandboxDrawer";
import { FlowerMapView } from "./FlowerMapView";
import {
  SpecimenDetailModal,
  type SightingEditPatch,
} from "./SpecimenDetailModal";

interface FlowerGroup {
  key: string;
  title: string;
  subtitle?: string;
  swatch?: string;
  items: FlowerSpecies[];
  collectedCount: number;
  isExtraGroup?: boolean;
}

interface PendingDraft {
  photo: CompressedFlowerPhoto;
  initialDate: string;
  initialCoords?: GeoPoint;
  autoTryGps: boolean;
  preselectedSpeciesId: string | null;
}

const GROUP_TABS: { id: GroupByMode; label: string; icon: typeof Calendar }[] =
  [
    { id: "season", label: "按花期", icon: Calendar },
    { id: "family", label: "按科属", icon: Layers },
    { id: "color", label: "按花色", icon: Palette },
  ];

const FILTER_TABS: { id: CollectionFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "in-season", label: "当季可寻" },
  { id: "collected", label: "已点亮" },
  { id: "uncollected", label: "未点亮" },
];

const IS_DEV = process.env.NODE_ENV === "development";

type ViewMode = "dex" | "map";

export function HerbariumWall() {
  const [viewMode, setViewMode] = useState<ViewMode>("dex");
  const [groupBy, setGroupBy] = useState<GroupByMode>("season");
  const [filter, setFilter] = useState<CollectionFilter>("all");
  const [dexSearch, setDexSearch] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [realCurrentMonth, setRealCurrentMonth] = useState<number>(4);
  const [overrideMonth, setOverrideMonth] = useState<number | null>(null);
  const [devMockAiMode, setDevMockAiMode] = useState<DevMockAiMode>("off");
  const [devModelOverride, setDevModelOverride] = useState<string | null>(null);

  // 真实本地数据库状态（IndexedDB）
  const [dbLoaded, setDbLoaded] = useState(false);
  const [realCollection, setRealCollection] = useState<
    Record<string, CollectedEntry>
  >({});
  const [customSpecies, setCustomSpecies] = useState<FlowerSpecies[]>([]);

  // 演示预览状态（仅在尚未采集真花时可开启体验，绝不污染真实数据）
  const [previewDemo, setPreviewDemo] = useState<boolean>(false);
  const [demoEntries, setDemoEntries] = useState<
    Record<string, CollectedEntry>
  >(DEMO_COLLECTED_ENTRIES);

  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string | null>(
    null
  );
  const [pendingDraft, setPendingDraft] = useState<PendingDraft | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const albumInputRef = useRef<HTMLInputElement>(null);
  const nextCaptureSpeciesIdRef = useRef<string | null>(null);
  const nextCaptureFromCameraRef = useRef<boolean>(false);

  const activeMonth = overrideMonth ?? realCurrentMonth;

  useEffect(() => {
    let cancelled = false;
    loadHerbariumSnapshot()
      .then((snapshot) => {
        if (cancelled) return;
        setRealCurrentMonth(new Date().getMonth() + 1);
        setRealCollection(snapshot.collection);
        setCustomSpecies(snapshot.customSpecies);
      })
      .catch(() => {
        if (!cancelled) {
          setRealCurrentMonth(new Date().getMonth() + 1);
          setStatusNotice("读取本地标本库时遇到一点小问题，刷新页面试试。");
        }
      })
      .finally(() => {
        if (!cancelled) setDbLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = setTimeout(() => setStatusNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [statusNotice]);

  const allSpecies = useMemo<FlowerSpecies[]>(
    () => [...PRESET_FLOWERS, ...customSpecies],
    [customSpecies]
  );

  const realCollectedSpeciesCount = Object.keys(realCollection).length;
  const totalRealSightings = useMemo(
    () =>
      Object.values(realCollection).reduce(
        (sum, entry) => sum + entry.sightings.length,
        0
      ),
    [realCollection]
  );

  const isDemoActive = previewDemo && realCollectedSpeciesCount === 0;

  const activeCollection = useMemo<Record<string, CollectedEntry>>(
    () => (isDemoActive ? demoEntries : realCollection),
    [isDemoActive, demoEntries, realCollection]
  );

  const placeSuggestions = useMemo(
    () => buildPlaceSuggestions(realCollection, undefined, 5),
    [realCollection]
  );

  // 双轨进度：固定分母的精选 48 花 + 不设上限的图鉴外新发现 EX
  const presetTotalCount = PRESET_FLOWERS.length;
  const presetCollectedCount = useMemo(
    () =>
      PRESET_FLOWERS.filter((f) =>
        Boolean(activeCollection[f.id]?.sightings.length)
      ).length,
    [activeCollection]
  );
  const extraCollectedSpecies = useMemo(
    () =>
      isDemoActive
        ? []
        : customSpecies.filter((f) =>
            Boolean(activeCollection[f.id]?.sightings.length)
          ),
    [activeCollection, customSpecies, isDemoActive]
  );
  const extraCollectedCount = extraCollectedSpecies.length;

  const progressPercent =
    presetTotalCount > 0
      ? Math.round((presetCollectedCount / presetTotalCount) * 100)
      : 0;

  const inSeasonSummary = useMemo(() => {
    const blooming = allSpecies.filter((f) =>
      f.bloomMonths?.includes(activeMonth)
    );
    const unlit = blooming.filter(
      (f) => !activeCollection[f.id]?.sightings.length
    );
    return { total: blooming.length, unlit: unlit.length };
  }, [activeCollection, activeMonth, allSpecies]);

  const groupedFlowers = useMemo<FlowerGroup[]>(() => {
    const visibleSpecies = isDemoActive
      ? PRESET_FLOWERS
      : [
          ...PRESET_FLOWERS,
          ...customSpecies.filter((f) =>
            Boolean(activeCollection[f.id]?.sightings.length)
          ),
        ];

    const query = dexSearch.trim().toLowerCase();
    const filtered = visibleSpecies.filter((flower) => {
      const isLit = Boolean(activeCollection[flower.id]?.sightings.length);
      if (filter === "collected" && !isLit) return false;
      if (filter === "uncollected" && isLit) return false;
      if (
        filter === "in-season" &&
        !flower.bloomMonths?.includes(activeMonth)
      ) {
        return false;
      }
      if (query) {
        const haystack =
          `${flower.name} ${flower.latinName} ${flower.family} ${flower.genus} ${flower.bloomPeriod} ${flower.flowerLanguage}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    if (groupBy === "season") {
      const groups: FlowerGroup[] = [];

      // 图鉴外新发现 EX 在按花期视图下置顶展示，一眼看到解锁的隐藏款
      const extraItems = filtered.filter((f) => !f.isPreset);
      if (extraItems.length > 0) {
        groups.push({
          key: "extra-discoveries",
          title: "图鉴外新发现",
          subtitle: "精选 48 花之外的偶遇",
          items: extraItems,
          collectedCount: extraItems.filter((f) =>
            Boolean(activeCollection[f.id]?.sightings.length)
          ).length,
          isExtraGroup: true,
        });
      }

      const presetFiltered = filtered.filter((f) => f.isPreset);
      const seasons: SeasonKey[] = ["spring", "summer", "autumn", "winter"];
      for (const season of seasons) {
        const items = presetFiltered.filter((f) => f.season === season);
        if (items.length === 0) continue;
        const lit = items.filter((f) =>
          Boolean(activeCollection[f.id]?.sightings.length)
        ).length;
        groups.push({
          key: season,
          title: `${SEASON_META[season].label}季`,
          subtitle: SEASON_META[season].months,
          items,
          collectedCount: lit,
        });
      }
      return groups;
    }

    if (groupBy === "color") {
      const colors: ColorKey[] = [
        "white",
        "pink",
        "red",
        "yellow",
        "blue-purple",
      ];
      return colors
        .map((color) => {
          const items = filtered.filter((f) => f.colorGroup === color);
          const lit = items.filter((f) =>
            Boolean(activeCollection[f.id]?.sightings.length)
          ).length;
          return {
            key: color,
            title: COLOR_META[color].label,
            swatch: COLOR_META[color].swatch,
            items,
            collectedCount: lit,
          };
        })
        .filter((g) => g.items.length > 0);
    }

    // groupBy === "family"
    const byFamily = new Map<string, FlowerSpecies[]>();
    for (const flower of filtered) {
      const list = byFamily.get(flower.family) ?? [];
      list.push(flower);
      byFamily.set(flower.family, list);
    }

    return Array.from(byFamily.entries())
      .sort(
        (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "zh-CN")
      )
      .map(([family, items]) => ({
        key: family,
        title: family,
        items,
        collectedCount: items.filter((f) =>
          Boolean(activeCollection[f.id]?.sightings.length)
        ).length,
      }));
  }, [
    activeCollection,
    activeMonth,
    customSpecies,
    dexSearch,
    filter,
    groupBy,
    isDemoActive,
  ]);

  const allGroupsCollapsed =
    groupedFlowers.length > 0 &&
    groupedFlowers.every((g) => Boolean(collapsedGroups[g.key]));

  function toggleGroupCollapsed(groupKey: string) {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  }

  function handleJumpToGroup(groupKey: string) {
    setCollapsedGroups((prev) =>
      prev[groupKey] ? { ...prev, [groupKey]: false } : prev
    );
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`herbarium-group-${groupKey}`);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function handleToggleAllGroups() {
    if (allGroupsCollapsed) {
      setCollapsedGroups({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of groupedFlowers) {
        next[g.key] = true;
      }
      setCollapsedGroups(next);
    }
  }

  const selectedSpecies = selectedSpeciesId
    ? allSpecies.find((f) => f.id === selectedSpeciesId) ?? null
    : null;

  function triggerPhotoPicker(
    mode: "camera" | "album",
    preselectedSpeciesId: string | null = null
  ) {
    nextCaptureSpeciesIdRef.current = preselectedSpeciesId;
    nextCaptureFromCameraRef.current = mode === "camera";
    const input =
      mode === "camera" ? cameraInputRef.current : albumInputRef.current;
    if (input) {
      input.value = "";
      input.click();
    }
  }

  async function processPhotoFile(
    file: File,
    fromCamera: boolean,
    preselectedSpeciesId: string | null
  ) {
    if (!file.type.startsWith("image/")) {
      setStatusNotice("请选择常见图片格式（JPG、PNG、WebP 等）。");
      return;
    }

    setProcessingPhoto(true);
    setStatusNotice(null);

    try {
      const [exifMeta, compressed] = await Promise.all([
        extractExifMetadata(file),
        compressFlowerPhoto(file),
      ]);

      setPendingDraft({
        photo: compressed,
        initialDate: exifMeta.capturedAt || formatTodaySpecimenDate(),
        initialCoords: exifMeta.coordinates,
        autoTryGps: fromCamera && !exifMeta.coordinates,
        preselectedSpeciesId,
      });
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : "处理这张照片时出错，请换一张试试。"
      );
    } finally {
      setProcessingPhoto(false);
    }
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await processPhotoFile(
      file,
      nextCaptureFromCameraRef.current,
      nextCaptureSpeciesIdRef.current
    );
  }

  async function refreshFromDb() {
    const snapshot = await loadHerbariumSnapshot();
    setRealCollection(snapshot.collection);
    setCustomSpecies(snapshot.customSpecies);
  }

  async function handleSaveSighting(
    sighting: FlowerSighting,
    newCustomSpecies?: FlowerSpecies
  ) {
    const wasAlreadyLit = Boolean(
      realCollection[sighting.speciesId]?.sightings.length
    );
    const prevCount = realCollection[sighting.speciesId]?.sightings.length ?? 0;

    if (newCustomSpecies) {
      await saveCustomSpeciesToDb(newCustomSpecies);
    }
    await saveSightingToDb(sighting);
    await refreshFromDb();

    setPreviewDemo(false);
    setPendingDraft(null);
    setSelectedSpeciesId(sighting.speciesId);

    const flowerName =
      newCustomSpecies?.name ??
      allSpecies.find((s) => s.id === sighting.speciesId)?.name ??
      "花卉";

    setStatusNotice(
      newCustomSpecies
        ? `已解锁图鉴外新发现「${newCustomSpecies.name}」并存入本地标本册！`
        : wasAlreadyLit
          ? `已为「${flowerName}」记下第 ${prevCount + 1} 次遇见，保存在本地标本册。`
          : `已点亮「${flowerName}」并稳稳存入本地标本册！`
    );
  }

  async function handleSetCover(speciesId: string, sightingId: string) {
    if (isDemoActive) {
      setDemoEntries((prev) => {
        const target = prev[speciesId];
        if (!target) return prev;
        return {
          ...prev,
          [speciesId]: {
            ...target,
            coverSightingId: sightingId,
          },
        };
      });
      return;
    }

    await setSpeciesCoverInDb(speciesId, sightingId);
    await refreshFromDb();
  }

  async function handleUpdateSighting(
    speciesId: string,
    sightingId: string,
    patch: SightingEditPatch
  ) {
    await updateSightingInDb(sightingId, patch);
    await refreshFromDb();
    const flowerName =
      allSpecies.find((s) => s.id === speciesId)?.name ?? "标本";
    setStatusNotice(`已更新「${flowerName}」的采集标签与手记。`);
  }

  async function handleDeleteSighting(speciesId: string, sightingId: string) {
    await deleteSightingFromDb(speciesId, sightingId);
    await refreshFromDb();
    setStatusNotice("已移除这条采集记录。");
  }

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      {/* 隐藏的真实相机 / 相册文件选择器 */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="hidden"
        aria-hidden="true"
      />
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="hidden"
        aria-hidden="true"
      />

      {/* 顶部栏 */}
      <header
        className={`mx-auto flex w-full max-w-5xl items-center justify-between px-4 sm:px-8 ${
          viewMode === "map" ? "h-16 sm:h-20" : "py-4 sm:py-6"
        }`}
      >
        <div className="flex items-baseline gap-2.5">
          <span className="font-latin text-2xl font-semibold tracking-tight text-ink">
            Petally
          </span>
          <span className="text-xs text-ink-muted">
            {viewMode === "map" ? "赏花足迹地图" : "花卉标本图鉴"}
          </span>
        </div>

        {realCollectedSpeciesCount > 0 ? (
          <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line-strong bg-sheet px-3 py-1 text-xs text-ink-muted tabular-nums">
            <span className="h-2 w-2 rounded-full bg-moss" />
            <span>本地已存 {totalRealSightings} 帧</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setPreviewDemo((v) => !v);
              setStatusNotice(null);
            }}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              isDemoActive
                ? "border-moss bg-moss text-sheet hover:bg-moss-hover"
                : "border-line-strong bg-sheet text-ink hover:bg-mount"
            }`}
          >
            {isDemoActive ? (
              <>
                <EyeOff className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>关闭点亮预览</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>预览点亮效果</span>
              </>
            )}
          </button>
        )}
      </header>

      {/* 主体：图鉴收集墙 或 赏花地图 */}
      {viewMode === "map" ? (
        <FlowerMapView
          collection={activeCollection}
          allSpecies={allSpecies}
          isDemoActive={isDemoActive}
          hasRealCollection={realCollectedSpeciesCount > 0}
          onOpenSpecies={(speciesId) => setSelectedSpeciesId(speciesId)}
          onTriggerCapture={(mode) => triggerPhotoPicker(mode, null)}
          onEnableDemo={() => setPreviewDemo(true)}
        />
      ) : (
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-32 sm:px-8">
        {/* 标题与双轨收集进度 */}
        <section className="pt-1 pb-5 sm:pb-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl">
                四季花卉标本册
              </h1>
              <p className="mt-1.5 text-xs text-ink-muted sm:text-sm">
                收录 48 种四季常见花作为精选主册；偶遇清单外的花，会自动新开隐藏发现页。
              </p>
            </div>

            <div className="flex flex-wrap items-baseline gap-2.5">
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs text-ink-muted">
                  {isDemoActive
                    ? "预览进度"
                    : dbLoaded
                      ? "精选图鉴"
                      : "读取中"}
                </span>
                <span className="font-serif text-xl font-semibold text-ink tabular-nums">
                  {presetCollectedCount}
                  <span className="text-sm font-normal text-ink-muted">
                    {" "}
                    / {presetTotalCount}
                  </span>
                </span>
              </div>

              {extraCollectedCount > 0 && (
                <span className="inline-flex items-center rounded-full border border-ochre/35 bg-ochre/10 px-2.5 py-0.5 text-xs font-medium text-ochre tabular-nums">
                  新发现 +{extraCollectedCount}
                </span>
              )}
            </div>
          </div>

          <div
            aria-label={`精选图鉴收集进度 ${presetCollectedCount} / ${presetTotalCount}`}
            className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-line"
          >
            <div
              className="h-full rounded-full bg-moss transition-[width] duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </section>

        {/* 多维度分类切换、收集状态筛选与轻量搜花 */}
        <section
          aria-label="图鉴分类与筛选"
          className="mb-4 space-y-2.5 border-y border-line py-3"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex w-full rounded-xl border border-line bg-sheet p-1 sm:w-auto">
              {GROUP_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = groupBy === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGroupBy(tab.id)}
                    className={`inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors sm:flex-initial ${
                      active
                        ? "bg-moss text-sheet"
                        : "text-ink-muted hover:bg-mount/70 hover:text-ink"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_TABS.map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                      active
                        ? "border border-line-strong bg-sheet text-ink"
                        : "text-ink-muted hover:bg-mount/60 hover:text-ink"
                    }`}
                  >
                    {tab.id === "in-season" && (
                      <span className="h-1.5 w-1.5 rounded-full bg-ochre" />
                    )}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 轻量搜花框 + 快捷章节跳转条 */}
          <div className="flex flex-col gap-2 pt-0.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.6}
              />
              <input
                type="text"
                value={dexSearch}
                onChange={(e) => setDexSearch(e.target.value)}
                aria-label="搜索花卉图鉴"
                placeholder="搜花名、科属或花期（如 百合、蔷薇科）"
                className="h-9 w-full rounded-lg border border-line-strong bg-sheet pr-8 pl-8 text-xs text-ink placeholder:text-ink-muted/70 focus:border-moss focus:outline-none"
              />
              {dexSearch && (
                <button
                  type="button"
                  onClick={() => setDexSearch("")}
                  aria-label="清空搜索词"
                  className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:bg-mount hover:text-ink"
                >
                  <X className="h-3 w-3" strokeWidth={1.8} />
                </button>
              )}
            </div>

            {groupedFlowers.length > 1 && (
              <div className="flex min-w-0 items-center gap-1.5">
                <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
                  {groupedFlowers.map((group) => (
                    <button
                      key={group.key}
                      type="button"
                      onClick={() => handleJumpToGroup(group.key)}
                      className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                        group.isExtraGroup
                          ? "border-ochre/35 bg-ochre/8 text-ochre hover:bg-ochre/15"
                          : "border-line bg-sheet text-ink-muted hover:border-moss hover:text-ink"
                      }`}
                    >
                      {group.swatch && (
                        <span
                          className="h-2 w-2 rounded-full border border-ink/15"
                          style={{ backgroundColor: group.swatch }}
                        />
                      )}
                      <span>{group.title}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleToggleAllGroups}
                  className="shrink-0 cursor-pointer px-1.5 text-[11px] text-ink-muted transition-colors hover:text-moss"
                >
                  {allGroupsCollapsed ? "全部展开" : "全部收起"}
                </button>
              </div>
            )}
          </div>
        </section>

        {/* 当季可寻提示条 */}
        {filter === "in-season" && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-sheet px-4 py-2.5 text-xs text-ink-muted">
            <span className="tabular-nums">
              当前为 <strong className="font-medium text-ink">{activeMonth} 月</strong>
              ，共 {inSeasonSummary.total} 种花卉正值花期（其中{" "}
              <strong className="font-medium text-moss">
                {inSeasonSummary.unlit}
              </strong>{" "}
              种待点亮）。
            </span>
            {overrideMonth !== null && (
              <button
                type="button"
                onClick={() => setOverrideMonth(null)}
                className="cursor-pointer font-medium text-ochre hover:underline"
              >
                时间机器预览中 · 恢复真实月份
              </button>
            )}
          </div>
        )}

        {/* 图鉴分组网格 */}
        {groupedFlowers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-sheet/60 px-6 py-14 text-center">
            <p className="font-serif text-lg text-ink">
              这一筛选下还没有符合条件的标本
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              点下方「拍一朵花」或「选照片」即可点亮你的第一格真实标本，也可以先切回“全部”逛逛 48 种四季常见花。
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => triggerPhotoPicker("album")}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-moss px-4 text-xs font-medium text-sheet hover:bg-moss-hover"
              >
                <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>选一张花照点亮</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilter("all");
                  setDexSearch("");
                }}
                className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-line-strong bg-sheet px-4 text-xs font-medium text-ink hover:bg-mount"
              >
                查看全部图鉴
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-7">
            {groupedFlowers.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.key]);
              return (
                <section
                  key={group.key}
                  id={`herbarium-group-${group.key}`}
                  className="scroll-mt-4"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroupCollapsed(group.key)}
                    aria-expanded={!isCollapsed}
                    className="mb-3.5 flex w-full cursor-pointer items-baseline justify-between border-b border-line pb-2 text-left transition-colors hover:border-line-strong"
                  >
                    <div className="flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight
                          className="h-4 w-4 text-ink-muted"
                          strokeWidth={1.7}
                        />
                      ) : (
                        <ChevronDown
                          className="h-4 w-4 text-ink-muted"
                          strokeWidth={1.7}
                        />
                      )}
                      {group.swatch && (
                        <span
                          className="h-3 w-3 rounded-full border border-ink/20"
                          style={{ backgroundColor: group.swatch }}
                        />
                      )}
                      <h2 className="font-serif text-lg font-semibold text-ink">
                        {group.title}
                      </h2>
                      {group.subtitle && (
                        <span className="text-xs text-ink-muted tabular-nums">
                          {group.subtitle}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-ink-muted tabular-nums">
                      {group.isExtraGroup
                        ? `已收录 ${group.items.length} 种`
                        : `${group.collectedCount} / ${group.items.length}`}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                      {group.items.map((flower) => {
                        const entry = activeCollection[flower.id];
                        const isLit = Boolean(
                          entry && entry.sightings.length > 0
                        );
                        const isBloomingNow = Boolean(
                          flower.bloomMonths?.includes(activeMonth)
                        );
                        const coverSighting = isLit
                          ? entry.sightings.find(
                              (s) => s.id === entry.coverSightingId
                            ) ?? entry.sightings[0]
                          : null;
                        const coverImage =
                          coverSighting?.thumbUrl || coverSighting?.photoUrl;

                        return (
                          <button
                            key={flower.id}
                            type="button"
                            onClick={() => setSelectedSpeciesId(flower.id)}
                            className={`group flex cursor-pointer flex-col rounded-xl p-2.5 text-left transition-colors duration-200 sm:p-3 ${
                              isLit
                                ? flower.isPreset
                                  ? "border border-line-strong bg-sheet hover:border-moss"
                                  : "border border-ochre/45 bg-sheet hover:border-ochre"
                                : "border border-dashed border-line-strong/90 bg-mount/35 hover:border-ink-muted hover:bg-mount/60"
                            }`}
                          >
                            {/* 卡片顶部元信息行（告别无意义编号，展示实用花期或新发现印记） */}
                            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                              <span
                                className={`min-w-0 truncate ${
                                  !flower.isPreset
                                    ? "font-medium text-ochre"
                                    : isLit
                                      ? "font-medium text-moss"
                                      : "text-ink-muted/85"
                                }`}
                              >
                                {flower.isPreset
                                  ? flower.bloomPeriod
                                  : "新发现"}
                              </span>

                              {isLit ? (
                                <span className="inline-flex shrink-0 items-center gap-1 text-ochre">
                                  {entry.sightings.length > 1 ? (
                                    <span>×{entry.sightings.length}</span>
                                  ) : (
                                    <span
                                      aria-label="已点亮"
                                      className={`h-2 w-2 rounded-full ${
                                        flower.isPreset
                                          ? "bg-moss"
                                          : "bg-ochre"
                                      }`}
                                    />
                                  )}
                                </span>
                              ) : (
                                <span className="inline-flex shrink-0 items-center gap-1.5">
                                  {isBloomingNow && (
                                    <span className="text-[10px] text-ochre">
                                      当季
                                    </span>
                                  )}
                                  <span
                                    title={COLOR_META[flower.colorGroup].label}
                                    className="h-2 w-2 rounded-full border border-ink/15 opacity-70"
                                    style={{
                                      backgroundColor: flower.colorSwatch,
                                    }}
                                  />
                                </span>
                              )}
                            </div>

                            {/* 照片 / 未点亮标本槽位 */}
                            <div
                              className={`relative aspect-[4/3] w-full overflow-hidden rounded-lg ${
                                isLit
                                  ? "border border-line"
                                  : "border border-line/80 bg-mount/65"
                              }`}
                            >
                              {isLit && coverSighting ? (
                                coverImage ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={coverImage}
                                    alt={flower.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div
                                    className="relative flex h-full w-full flex-col items-center justify-center px-2 text-center"
                                    style={{
                                      background: `linear-gradient(150deg, ${flower.colorSwatch}40 0%, #FCFDF9 65%, ${flower.colorSwatch}24 100%)`,
                                    }}
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="pointer-events-none absolute top-2 left-2 h-2 w-2 border-t border-l border-ink/30"
                                    />
                                    <span
                                      aria-hidden="true"
                                      className="pointer-events-none absolute right-2 bottom-2 h-2 w-2 border-r border-b border-ink/30"
                                    />
                                    <span
                                      className="h-3.5 w-3.5 rounded-full border border-ink/15"
                                      style={{
                                        backgroundColor: flower.colorSwatch,
                                      }}
                                    />
                                    <span className="mt-1.5 text-[10px] text-ink-muted">
                                      {coverSighting.cultivarNote?.replace(
                                        "（演示标本）",
                                        ""
                                      ) || "已点亮"}
                                    </span>
                                  </div>
                                )
                              ) : (
                                <div className="relative flex h-full w-full flex-col items-center justify-center px-2 text-center">
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute top-2 left-2 h-2 w-2 border-t border-l border-ink/20"
                                  />
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute right-2 bottom-2 h-2 w-2 border-r border-b border-ink/20"
                                  />
                                  <span className="font-latin text-xs italic text-ink-muted/75">
                                    待采集
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* 底部花名与学名/季节线索 */}
                            <div className="mt-2.5">
                              <div className="flex items-baseline justify-between gap-1">
                                <h3
                                  className={`font-serif text-base font-medium transition-colors ${
                                    isLit
                                      ? "text-ink"
                                      : "text-ink/70 group-hover:text-ink"
                                  }`}
                                >
                                  {flower.name}
                                </h3>
                                <span className="shrink-0 text-[11px] text-ink-muted">
                                  {flower.family}
                                </span>
                              </div>
                              <p
                                className={`mt-0.5 truncate text-[11px] ${
                                  isLit
                                    ? "font-latin italic text-ink-muted"
                                    : "text-ink-muted/80"
                                }`}
                              >
                                {isLit
                                  ? flower.latinName
                                  : `${SEASON_META[flower.season].label}季常见`}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
        </main>
      )}

      {/* 底部极简三段式手账栏（图鉴 · 拍一朵花 · 地图），大拇指单手顺手够得着 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
        {(processingPhoto || statusNotice) && (
          <div
            role="status"
            className="pointer-events-auto mb-2.5 flex max-w-md items-center gap-2.5 rounded-xl border border-line-strong bg-sheet px-4 py-2.5 text-xs leading-relaxed text-ink shadow-sm"
          >
            {processingPhoto && (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-moss" />
            )}
            <span className="flex-1">
              {processingPhoto ? "正在读取照片信息并压片整理…" : statusNotice}
            </span>
            {!processingPhoto && statusNotice && (
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                className="shrink-0 cursor-pointer font-medium text-moss hover:text-moss-hover"
              >
                好
              </button>
            )}
          </div>
        )}

        <nav
          aria-label="主导航"
          className="pointer-events-auto flex items-center gap-1 rounded-full border border-line-strong bg-sheet/96 p-1.5 shadow-sm backdrop-blur-sm sm:gap-1.5"
        >
          <button
            type="button"
            onClick={() => setViewMode("dex")}
            aria-current={viewMode === "dex" ? "page" : undefined}
            className={`inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors sm:px-4 ${
              viewMode === "dex"
                ? "bg-mount text-ink"
                : "text-ink-muted hover:bg-mount/60 hover:text-ink"
            }`}
          >
            <BookOpen className="h-4 w-4" strokeWidth={1.6} />
            <span>图鉴</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={processingPhoto}
              onClick={() => triggerPhotoPicker("camera", null)}
              className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full bg-moss px-4 text-xs font-medium text-sheet transition-colors hover:bg-moss-hover active:scale-[0.99] disabled:opacity-60 sm:px-5 sm:text-sm"
            >
              <Camera className="h-4 w-4" strokeWidth={1.7} />
              <span>拍一朵花</span>
            </button>

            <button
              type="button"
              disabled={processingPhoto}
              onClick={() => triggerPhotoPicker("album", null)}
              aria-label="从相册选图"
              title="从相册选图"
              className="inline-flex h-11 w-10 cursor-pointer items-center justify-center rounded-full border border-line bg-paper text-ink transition-colors hover:bg-mount active:scale-[0.99] disabled:opacity-60 sm:w-auto sm:gap-1.5 sm:px-3.5"
            >
              <ImagePlus className="h-4 w-4" strokeWidth={1.6} />
              <span className="hidden text-xs font-medium sm:inline">相册</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setViewMode("map")}
            aria-current={viewMode === "map" ? "page" : undefined}
            className={`inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors sm:px-4 ${
              viewMode === "map"
                ? "bg-mount text-ink"
                : "text-ink-muted hover:bg-mount/60 hover:text-ink"
            }`}
          >
            <MapIcon className="h-4 w-4" strokeWidth={1.6} />
            <span>地图</span>
          </button>
        </nav>
      </div>

      {/* 仅本地开发可见的 MC 创造模式实验台 */}
      {IS_DEV && (
        <DevSandboxDrawer
          realCollection={realCollection}
          customSpecies={customSpecies}
          activeMonth={activeMonth}
          isMonthOverridden={overrideMonth !== null}
          inMapView={viewMode === "map"}
          devMockAiMode={devMockAiMode}
          onSelectMockAiMode={setDevMockAiMode}
          devModelOverride={devModelOverride}
          onSelectModelOverride={setDevModelOverride}
          onSelectMonth={(month) => setOverrideMonth(month)}
          onFeedTestFile={(file) => processPhotoFile(file, false, null)}
          onDbChanged={async (notice) => {
            await refreshFromDb();
            setPreviewDemo(false);
            setStatusNotice(notice);
          }}
        />
      )}

      {/* 点击任意花朵后弹出的植物标本手账详情 */}
      {selectedSpecies && (
        <SpecimenDetailModal
          species={selectedSpecies}
          entry={activeCollection[selectedSpecies.id]}
          placeSuggestions={placeSuggestions}
          onClose={() => setSelectedSpeciesId(null)}
          onSetCover={handleSetCover}
          onUpdateSighting={isDemoActive ? undefined : handleUpdateSighting}
          onDeleteSighting={isDemoActive ? undefined : handleDeleteSighting}
          onRequestCapture={(speciesId) => {
            setSelectedSpeciesId(null);
            triggerPhotoPicker("album", speciesId);
          }}
        />
      )}

      {/* 拍照 / 选图后的本地收录确认弹窗 */}
      {pendingDraft && (
        <CaptureRecordModal
          draftPhoto={pendingDraft.photo}
          initialDate={pendingDraft.initialDate}
          initialCoords={pendingDraft.initialCoords}
          autoTryGps={pendingDraft.autoTryGps}
          preselectedSpeciesId={pendingDraft.preselectedSpeciesId}
          activeMonth={activeMonth}
          devMockAiMode={IS_DEV ? devMockAiMode : "off"}
          devModelOverride={IS_DEV ? devModelOverride : null}
          allSpecies={allSpecies}
          collection={realCollection}
          onReplacePhoto={() =>
            triggerPhotoPicker("album", pendingDraft.preselectedSpeciesId)
          }
          onClose={() => setPendingDraft(null)}
          onSave={handleSaveSighting}
        />
      )}
    </div>
  );
}
