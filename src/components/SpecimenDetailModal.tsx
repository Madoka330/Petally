"use client";

import { useEffect, useState } from "react";
import { Calendar, Camera, Check, ChevronLeft, MapPin, X } from "lucide-react";
import { COLOR_META, SEASON_META } from "@/data/flowers";
import type { CollectedEntry, FlowerSpecies } from "@/types/flower";

interface SpecimenDetailModalProps {
  species: FlowerSpecies;
  entry?: CollectedEntry;
  onClose: () => void;
  onSetCover: (speciesId: string, sightingId: string) => void;
  onRequestCapture: (speciesName: string) => void;
}

export function SpecimenDetailModal({
  species,
  entry,
  onClose,
  onSetCover,
  onRequestCapture,
}: SpecimenDetailModalProps) {
  const isCollected = Boolean(entry && entry.sightings.length > 0);
  const defaultSightingId =
    entry?.coverSightingId ?? entry?.sightings[0]?.id ?? null;
  const [activeSightingId, setActiveSightingId] = useState<string | null>(
    defaultSightingId
  );

  // Sync active sighting when entry or species changes
  const activeSighting =
    entry?.sightings.find((s) => s.id === activeSightingId) ??
    entry?.sightings.find((s) => s.id === entry.coverSightingId) ??
    entry?.sightings[0];

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const colorInfo = COLOR_META[species.colorGroup];
  const seasonInfo = SEASON_META[species.season];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="specimen-detail-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        className="animate-sheet-reveal flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-line bg-sheet sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部手账返回条 */}
        <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-10 -ml-2 cursor-pointer items-center gap-1 rounded-lg px-2 text-sm text-ink-muted transition-colors hover:bg-mount hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.6} />
            <span>返回图鉴</span>
          </button>

          <div className="flex items-center gap-3">
            <span className="text-xs text-ink-muted tabular-nums">
              {species.catalogNo} ·{" "}
              {isCollected ? "已点亮" : "尚未采集"}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-mount hover:text-ink"
            >
              <X className="h-4 w-4" strokeWidth={1.6} />
            </button>
          </div>
        </div>

        {/* 可滚动的植物标本手账正文 */}
        <div className="overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          {isCollected && activeSighting ? (
            <div>
              {/* 照片裱装框 */}
              <div className="rounded-xl border border-line bg-paper p-3">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-line">
                  {activeSighting.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activeSighting.photoUrl}
                      alt={`${species.name}标本照片`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className="relative flex h-full w-full flex-col items-center justify-center px-6 text-center"
                      style={{
                        background: `linear-gradient(155deg, ${species.colorSwatch}38 0%, #F6F7F2 62%, ${species.colorSwatch}22 100%)`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-3 left-3 h-3 w-3 border-t border-l border-ink/30"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-3 bottom-3 h-3 w-3 border-r border-b border-ink/30"
                      />
                      <span
                        className="mb-3 h-5 w-5 rounded-full border border-ink/15"
                        style={{ backgroundColor: species.colorSwatch }}
                      />
                      <p className="font-latin text-xl italic text-ink">
                        {species.latinName}
                      </p>
                      <p className="mt-1.5 text-xs text-ink-muted">
                        演示标本纸面 · 阶段 2 起这里会展示你亲手拍下的照片
                      </p>
                    </div>
                  )}
                </div>

                {/* 照片下方博物馆标签行 */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>采集于 {activeSighting.capturedAt}</span>
                  </span>
                  {activeSighting.locationNote && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>{activeSighting.locationNote}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* 中文花名与拉丁学名 */}
              <div className="mt-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2
                    id="specimen-detail-title"
                    className="font-serif text-3xl font-semibold tracking-[-0.02em] text-ink"
                  >
                    {species.name}
                  </h2>
                  <span className="rounded-full border border-line bg-paper px-3 py-0.5 text-xs text-ink-muted">
                    {species.family} · {species.genus}
                  </span>
                </div>
                <p className="font-latin mt-1 text-lg italic text-ink-muted">
                  {species.latinName}
                </p>
              </div>

              {/* 花语：放在核心位置的书籍式上下细线引文区 */}
              <div className="my-6 border-y border-line py-4">
                <p className="text-xs font-medium text-ochre">花语</p>
                <p className="font-serif mt-2 text-base leading-8 text-ink">
                  “{species.flowerLanguage}”
                </p>
              </div>

              {/* 植物学基础档案 */}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                <div>
                  <dt className="text-xs text-ink-muted">植物分类</dt>
                  <dd className="mt-1 font-medium text-ink">
                    {species.family} · {species.genus}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">常见花期</dt>
                  <dd className="mt-1 font-medium text-ink tabular-nums">
                    {seasonInfo.label}季（{species.bloomPeriod}）
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">主色系</dt>
                  <dd className="mt-1 flex items-center gap-2 font-medium text-ink">
                    <span
                      className="h-3 w-3 rounded-full border border-ink/20"
                      style={{ backgroundColor: colorInfo.swatch }}
                    />
                    <span>{colorInfo.label}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">本次品种注记</dt>
                  <dd className="mt-1 font-medium text-ink">
                    {activeSighting.cultivarNote || species.name}
                  </dd>
                </div>
              </dl>

              {/* 我的采集时间轴（再次遇见记录 + 换封面） */}
              {entry && (
                <div className="mt-7 border-t border-line pt-5">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-xs font-medium text-ink-muted">
                      采集记录
                    </h3>
                    <span className="text-xs text-ink-muted tabular-nums">
                      共遇见 {entry.sightings.length} 次
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    {entry.sightings.map((sighting, idx) => {
                      const isCurrentView = sighting.id === activeSighting.id;
                      const isCover = sighting.id === entry.coverSightingId;
                      return (
                        <div
                          key={sighting.id}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                            isCurrentView
                              ? "border-moss bg-paper"
                              : "border-line bg-sheet hover:bg-paper"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveSightingId(sighting.id)}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                          >
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-xs text-ink-muted tabular-nums"
                              style={{
                                backgroundColor: `${species.colorSwatch}2E`,
                              }}
                            >
                              #{idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-ink">
                                {sighting.cultivarNote || species.name}
                              </p>
                              <p className="text-xs text-ink-muted tabular-nums">
                                {sighting.capturedAt}
                                {sighting.locationNote
                                  ? ` · ${sighting.locationNote}`
                                  : ""}
                              </p>
                            </div>
                          </button>

                          {isCover ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-mount px-2.5 py-1 text-xs font-medium text-moss">
                              <Check className="h-3 w-3" strokeWidth={2} />
                              <span>当前封面</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onSetCover(species.id, sighting.id);
                                setActiveSightingId(sighting.id);
                              }}
                              className="min-h-8 shrink-0 cursor-pointer rounded-full border border-line-strong bg-sheet px-2.5 py-1 text-xs text-ink transition-colors hover:bg-mount"
                            >
                              设为封面
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* 未点亮状态：安静给出寻花线索，勾起出门去拍的兴致 */
            <div>
              <div className="relative flex aspect-[16/9] flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-mount/50 px-6 text-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3.5 left-3.5 h-3 w-3 border-t border-l border-ink/25"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3.5 bottom-3.5 h-3 w-3 border-r border-b border-ink/25"
                />
                <span
                  className="mb-3 h-4 w-4 rounded-full border border-ink/15"
                  style={{ backgroundColor: species.colorSwatch }}
                />
                <p className="font-serif text-lg text-ink/75">
                  这一页标本还空着
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  拍到它并识别确认后，就会用你的照片点亮
                </p>
              </div>

              <div className="mt-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2
                    id="specimen-detail-title"
                    className="font-serif text-2xl font-semibold text-ink"
                  >
                    {species.name}
                  </h2>
                  <span className="text-xs text-ink-muted">
                    {species.family} · {species.genus}
                  </span>
                </div>
                <p className="font-latin mt-0.5 text-base italic text-ink-muted">
                  {species.latinName}
                </p>
              </div>

              <div className="mt-5 rounded-xl border border-line bg-paper p-4">
                <p className="text-xs font-medium text-moss">寻花线索</p>
                <p className="mt-1.5 text-sm leading-7 text-ink">
                  {species.hint}
                </p>
              </div>

              <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 text-sm">
                <div>
                  <dt className="text-xs text-ink-muted">常见花期</dt>
                  <dd className="mt-1 font-medium text-ink tabular-nums">
                    {seasonInfo.label}季（{species.bloomPeriod}）
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">常见花色</dt>
                  <dd className="mt-1 flex items-center gap-2 font-medium text-ink">
                    <span
                      className="h-3 w-3 rounded-full border border-ink/20"
                      style={{ backgroundColor: colorInfo.swatch }}
                    />
                    <span>{colorInfo.label}</span>
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => onRequestCapture(species.name)}
                className="mt-6 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-moss px-4 text-sm font-medium text-sheet transition-colors hover:bg-moss-hover active:scale-[0.99]"
              >
                <Camera className="h-4 w-4" strokeWidth={1.6} />
                <span>拍到{species.name}就点亮它</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
