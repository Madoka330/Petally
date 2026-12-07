"use client";

import { useMemo, useState } from "react";
import {
  Calendar,
  Camera,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Palette,
} from "lucide-react";
import {
  COLOR_META,
  DEMO_COLLECTED_ENTRIES,
  PRESET_FLOWERS,
  SEASON_META,
} from "@/data/flowers";
import type {
  CollectedEntry,
  CollectionFilter,
  ColorKey,
  FlowerSpecies,
  GroupByMode,
  SeasonKey,
} from "@/types/flower";
import { SpecimenDetailModal } from "./SpecimenDetailModal";

interface FlowerGroup {
  key: string;
  title: string;
  subtitle?: string;
  swatch?: string;
  items: FlowerSpecies[];
  collectedCount: number;
}

const GROUP_TABS: { id: GroupByMode; label: string; icon: typeof Calendar }[] =
  [
    { id: "season", label: "按花期", icon: Calendar },
    { id: "family", label: "按科属", icon: Layers },
    { id: "color", label: "按花色", icon: Palette },
  ];

const FILTER_TABS: { id: CollectionFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "collected", label: "已点亮" },
  { id: "uncollected", label: "未点亮" },
];

export function HerbariumWall() {
  const [groupBy, setGroupBy] = useState<GroupByMode>("season");
  const [filter, setFilter] = useState<CollectionFilter>("all");
  const [previewDemo, setPreviewDemo] = useState<boolean>(false);
  const [demoEntries, setDemoEntries] = useState<
    Record<string, CollectedEntry>
  >(DEMO_COLLECTED_ENTRIES);
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string | null>(
    null
  );
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);

  const activeCollection = useMemo<Record<string, CollectedEntry>>(
    () => (previewDemo ? demoEntries : {}),
    [previewDemo, demoEntries]
  );

  const totalCount = PRESET_FLOWERS.length;
  const collectedCount = Object.keys(activeCollection).length;
  const progressPercent =
    totalCount > 0 ? Math.round((collectedCount / totalCount) * 100) : 0;

  const groupedFlowers = useMemo<FlowerGroup[]>(() => {
    const filtered = PRESET_FLOWERS.filter((flower) => {
      const isLit = Boolean(activeCollection[flower.id]);
      if (filter === "collected") return isLit;
      if (filter === "uncollected") return !isLit;
      return true;
    });

    if (groupBy === "season") {
      const seasons: SeasonKey[] = ["spring", "summer", "autumn", "winter"];
      return seasons
        .map((season) => {
          const items = filtered.filter((f) => f.season === season);
          const lit = items.filter((f) => Boolean(activeCollection[f.id])).length;
          return {
            key: season,
            title: `${SEASON_META[season].label}季`,
            subtitle: SEASON_META[season].months,
            items,
            collectedCount: lit,
          };
        })
        .filter((g) => g.items.length > 0);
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
          const lit = items.filter((f) => Boolean(activeCollection[f.id])).length;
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
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "zh-CN"))
      .map(([family, items]) => ({
        key: family,
        title: family,
        items,
        collectedCount: items.filter((f) => Boolean(activeCollection[f.id]))
          .length,
      }));
  }, [activeCollection, filter, groupBy]);

  const selectedSpecies = selectedSpeciesId
    ? PRESET_FLOWERS.find((f) => f.id === selectedSpeciesId) ?? null
    : null;

  function handleSetCover(speciesId: string, sightingId: string) {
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
  }

  function showStage2Notice(message: string) {
    setCaptureNotice(message);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      {/* 顶部栏 */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4 sm:px-8 sm:py-6">
        <div className="flex items-baseline gap-2.5">
          <span className="font-latin text-2xl font-semibold tracking-tight text-ink">
            Petally
          </span>
          <span className="text-xs text-ink-muted">花卉标本图鉴</span>
        </div>

        <button
          type="button"
          onClick={() => {
            setPreviewDemo((v) => !v);
            setCaptureNotice(null);
          }}
          className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
            previewDemo
              ? "border-moss bg-moss text-sheet hover:bg-moss-hover"
              : "border-line-strong bg-sheet text-ink hover:bg-mount"
          }`}
        >
          {previewDemo ? (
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
      </header>

      {/* 主体：进度条 + 分类筛选 + 图鉴网格 */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-32 sm:px-8">
        {/* 标题与收集进度 */}
        <section className="pt-1 pb-5 sm:pb-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl">
                四季花卉标本册
              </h1>
              <p className="mt-1.5 text-xs text-ink-muted sm:text-sm">
                拍下身边遇见的每一朵花，逐格点亮预置图鉴；遇上清单外的新花，也会自动新开一页收录。
              </p>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-xs text-ink-muted">
                {previewDemo ? "预览进度" : "已点亮"}
              </span>
              <span className="font-serif text-xl font-semibold text-ink tabular-nums">
                {collectedCount}
                <span className="text-sm font-normal text-ink-muted">
                  {" "}
                  / {totalCount}
                </span>
              </span>
            </div>
          </div>

          <div
            aria-label={`图鉴收集进度 ${collectedCount} / ${totalCount}`}
            className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-line"
          >
            <div
              className="h-full rounded-full bg-moss transition-[width] duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </section>

        {/* 多维度分类切换与收集状态筛选 */}
        <section
          aria-label="图鉴分类与筛选"
          className="mb-7 flex flex-col gap-2.5 border-y border-line py-3 sm:flex-row sm:items-center sm:justify-between"
        >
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

          <div className="flex items-center gap-1.5">
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-9 cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                    active
                      ? "border border-line-strong bg-sheet text-ink"
                      : "text-ink-muted hover:bg-mount/60 hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* 图鉴分组网格 */}
        {groupedFlowers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-sheet/60 px-6 py-14 text-center">
            <p className="font-serif text-lg text-ink">
              这一筛选下还没有已点亮的标本
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              你可以点右上角的“预览点亮效果”先看看已点亮手账的样子，或切回“全部”查看 24 种待采集花卉。
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setPreviewDemo(true)}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-moss px-4 text-xs font-medium text-sheet hover:bg-moss-hover"
              >
                <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>开启点亮预览</span>
              </button>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-line-strong bg-sheet px-4 text-xs font-medium text-ink hover:bg-mount"
              >
                查看全部图鉴
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-9">
            {groupedFlowers.map((group) => (
              <section key={group.key}>
                <div className="mb-3.5 flex items-baseline justify-between border-b border-line pb-2">
                  <div className="flex items-center gap-2">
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
                    {group.collectedCount} / {group.items.length}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                  {group.items.map((flower) => {
                    const entry = activeCollection[flower.id];
                    const isLit = Boolean(entry && entry.sightings.length > 0);
                    const coverSighting = isLit
                      ? entry.sightings.find(
                          (s) => s.id === entry.coverSightingId
                        ) ?? entry.sightings[0]
                      : null;

                    return (
                      <button
                        key={flower.id}
                        type="button"
                        onClick={() => setSelectedSpeciesId(flower.id)}
                        className={`group flex cursor-pointer flex-col rounded-xl p-2.5 text-left transition-colors duration-200 sm:p-3 ${
                          isLit
                            ? "border border-line-strong bg-sheet hover:border-moss"
                            : "border border-dashed border-line-strong/90 bg-mount/35 hover:border-ink-muted hover:bg-mount/60"
                        }`}
                      >
                        {/* 卡片顶部编号行 */}
                        <div className="mb-2 flex items-center justify-between text-[11px] tabular-nums">
                          <span
                            className={
                              isLit
                                ? "font-medium text-moss"
                                : "text-ink-muted/85"
                            }
                          >
                            {flower.catalogNo}
                          </span>

                          {isLit ? (
                            <span className="inline-flex items-center gap-1 text-ochre">
                              {entry.sightings.length > 1 ? (
                                <span>×{entry.sightings.length}</span>
                              ) : (
                                <span
                                  aria-label="已点亮"
                                  className="h-2 w-2 rounded-full bg-moss"
                                />
                              )}
                            </span>
                          ) : (
                            <span
                              title={COLOR_META[flower.colorGroup].label}
                              className="h-2 w-2 rounded-full border border-ink/15 opacity-70"
                              style={{ backgroundColor: flower.colorSwatch }}
                            />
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
                            coverSighting.photoUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={coverSighting.photoUrl}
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

                        {/* 底部花名与学名/花期 */}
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
                                : "text-ink-muted/80 tabular-nums"
                            }`}
                          >
                            {isLit ? flower.latinName : flower.bloomPeriod}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* 底部常驻「拍一朵花」悬浮操作栏（大拇指顺手够得着） */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {captureNotice && (
          <div
            role="status"
            className="pointer-events-auto mb-2.5 flex max-w-md items-center gap-3 rounded-xl border border-line-strong bg-sheet px-4 py-2.5 text-xs leading-relaxed text-ink"
          >
            <span className="flex-1">{captureNotice}</span>
            <button
              type="button"
              onClick={() => setCaptureNotice(null)}
              className="shrink-0 cursor-pointer font-medium text-moss hover:text-moss-hover"
            >
              知道了
            </button>
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-line-strong bg-sheet/95 p-1.5 backdrop-blur-sm">
          <button
            type="button"
            onClick={() =>
              showStage2Notice(
                "真实相机拍照将在阶段 2 接通。现在可以先点右上角「预览点亮效果」，再点任意花卡体验标本手账详情页！"
              )
            }
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-moss px-6 text-sm font-medium text-sheet transition-colors hover:bg-moss-hover active:scale-[0.99]"
          >
            <Camera className="h-4 w-4" strokeWidth={1.7} />
            <span>拍一朵花</span>
          </button>

          <button
            type="button"
            onClick={() =>
              showStage2Notice(
                "相册选图与本地压缩将在阶段 2 接通，届时选好花照就能直接预览并存进本地图鉴。"
              )
            }
            aria-label="从相册选图"
            className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-paper px-4 text-xs font-medium text-ink transition-colors hover:bg-mount active:scale-[0.99]"
          >
            <ImagePlus className="h-4 w-4" strokeWidth={1.6} />
            <span>选照片</span>
          </button>
        </div>
      </div>

      {/* 点击任意花朵后弹出的植物标本手账详情 */}
      {selectedSpecies && (
        <SpecimenDetailModal
          species={selectedSpecies}
          entry={activeCollection[selectedSpecies.id]}
          onClose={() => setSelectedSpeciesId(null)}
          onSetCover={handleSetCover}
          onRequestCapture={(flowerName) => {
            setSelectedSpeciesId(null);
            showStage2Notice(
              `阶段 2 接通拍照后，拍下${flowerName}就能立刻用你的照片点亮这一格！`
            );
          }}
        />
      )}
    </div>
  );
}
