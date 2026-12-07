"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Check,
  ImagePlus,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  X,
} from "lucide-react";
import type {
  CollectedEntry,
  FlowerSighting,
  FlowerSpecies,
  GeoPoint,
} from "@/types/flower";
import type { CompressedFlowerPhoto } from "@/lib/image";
import {
  buildPlaceSuggestions,
  formatCoordinatesLabel,
  requestCurrentLocation,
  reverseGeocode,
} from "@/lib/location";

interface CaptureRecordModalProps {
  draftPhoto: CompressedFlowerPhoto;
  initialDate: string;
  initialCoords?: GeoPoint;
  autoTryGps?: boolean;
  preselectedSpeciesId?: string | null;
  allSpecies: FlowerSpecies[];
  collection: Record<string, CollectedEntry>;
  onReplacePhoto: () => void;
  onClose: () => void;
  onSave: (sighting: FlowerSighting) => Promise<void>;
}

export function CaptureRecordModal({
  draftPhoto,
  initialDate,
  initialCoords,
  autoTryGps = false,
  preselectedSpeciesId = null,
  allSpecies,
  collection,
  onReplacePhoto,
  onClose,
  onSave,
}: CaptureRecordModalProps) {
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string>(
    preselectedSpeciesId ?? ""
  );
  const [speciesQuery, setSpeciesQuery] = useState("");
  const [capturedAt, setCapturedAt] = useState(initialDate);
  const [coords, setCoords] = useState<GeoPoint | undefined>(initialCoords);
  const [city, setCity] = useState("");
  const [locationNote, setLocationNote] = useState("");
  const [fieldNote, setFieldNote] = useState("");
  const [cultivarNote, setCultivarNote] = useState("");

  const [locating, setLocating] = useState(
    Boolean(!initialCoords && autoTryGps)
  );
  const [locationStatus, setLocationStatus] = useState<string | null>(
    initialCoords ? "已从照片读取拍摄坐标" : null
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // 记录用户是否已经手动改动过城市/地点，避免异步逆地理编码覆盖用户输入
  const userEditedCityRef = useRef(false);
  const userEditedPlaceRef = useRef(false);

  // ESC 关闭 & 锁定背景滚动
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) onClose();
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, saving]);

  // 初始拿到 EXIF 坐标时，静默做一次逆地理编码预填城市与地名
  useEffect(() => {
    let cancelled = false;

    async function hydrateFromCoords(point: GeoPoint) {
      const geo = await reverseGeocode(point);
      if (cancelled) return;
      if (geo.city && !userEditedCityRef.current) {
        setCity(geo.city);
      }
      if (geo.suggestedPlace && !userEditedPlaceRef.current) {
        setLocationNote(geo.suggestedPlace);
      }
    }

    if (initialCoords) {
      void hydrateFromCoords(initialCoords);
    } else if (autoTryGps) {
      requestCurrentLocation()
        .then((point) => {
          if (cancelled) return;
          setCoords(point);
          setLocationStatus("已获取当前位置");
          return hydrateFromCoords(point);
        })
        .catch(() => {
          // 现场拍花时若未授权定位，安静放行，让用户按需点按钮或手填
        })
        .finally(() => {
          if (!cancelled) setLocating(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [initialCoords, autoTryGps]);

  const placeSuggestions = useMemo(
    () => buildPlaceSuggestions(collection, coords, 5),
    [collection, coords]
  );

  const filteredSpecies = useMemo(() => {
    const q = speciesQuery.trim().toLowerCase();
    if (!q) return allSpecies;
    return allSpecies.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.latinName.toLowerCase().includes(q) ||
        s.family.toLowerCase().includes(q) ||
        s.bloomPeriod.toLowerCase().includes(q)
    );
  }, [allSpecies, speciesQuery]);

  const selectedSpecies = useMemo(
    () => allSpecies.find((s) => s.id === selectedSpeciesId) ?? null,
    [allSpecies, selectedSpeciesId]
  );

  const existingSightingsCount = selectedSpecies
    ? collection[selectedSpecies.id]?.sightings.length ?? 0
    : 0;

  async function handleLocateNow() {
    setLocating(true);
    setLocationStatus(null);
    try {
      const point = await requestCurrentLocation();
      setCoords(point);
      setLocationStatus("已获取当前位置");
      const geo = await reverseGeocode(point);
      if (geo.city && !userEditedCityRef.current) {
        setCity(geo.city);
      }
      if (geo.suggestedPlace && !userEditedPlaceRef.current) {
        setLocationNote(geo.suggestedPlace);
      }
    } catch (err) {
      setLocationStatus(
        err instanceof Error ? err.message : "暂时无法获取当前位置"
      );
    } finally {
      setLocating(false);
    }
  }

  async function handleSubmit() {
    if (!selectedSpecies) {
      setSaveError("先选定一种花，才能把它收进对应的图鉴槽位。");
      return;
    }

    setSaving(true);
    setSaveError(null);

    try {
      const sighting: FlowerSighting = {
        id:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `sighting-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        speciesId: selectedSpecies.id,
        photoUrl: draftPhoto.photoUrl,
        thumbUrl: draftPhoto.thumbUrl,
        capturedAt: capturedAt.trim() || initialDate,
        createdAt: Date.now(),
        city: city.trim() || undefined,
        locationNote: locationNote.trim() || undefined,
        coordinates: coords,
        fieldNote: fieldNote.trim() || undefined,
        cultivarNote: cultivarNote.trim() || undefined,
      };
      await onSave(sighting);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "保存失败，请稍后重试。"
      );
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-record-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 sm:items-center sm:p-6"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="animate-sheet-reveal flex max-h-[93dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-line bg-sheet sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部标题栏 */}
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5 sm:px-6">
          <div>
            <h2
              id="capture-record-title"
              className="font-serif text-lg font-semibold text-ink"
            >
              收录新标本
            </h2>
            <p className="text-[11px] text-ink-muted tabular-nums">
              已本地压片优化：{draftPhoto.originalSizeKb} KB →{" "}
              {draftPhoto.compressedSizeKb} KB
            </p>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="关闭收录窗口"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-mount hover:text-ink disabled:opacity-50"
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>

        {/* 主表单滚动区 */}
        <div className="overflow-y-auto px-5 py-5 sm:px-6">
          {/* 1. 裱装照片预览 */}
          <div className="rounded-xl border border-line bg-paper p-3">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-line bg-mount">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={draftPhoto.photoUrl}
                alt="待收录的花卉照片预览"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={onReplacePhoto}
                className="absolute right-2.5 bottom-2.5 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong bg-sheet/95 px-3 text-xs font-medium text-ink transition-colors hover:bg-mount"
              >
                <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>换一张</span>
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-muted">
              <label className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>采集日期</span>
                <input
                  type="text"
                  value={capturedAt}
                  onChange={(e) => setCapturedAt(e.target.value)}
                  className="w-24 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs text-ink tabular-nums focus:border-line-strong focus:bg-sheet focus:outline-none"
                />
              </label>
              <span className="text-[11px] tabular-nums">
                {draftPhoto.width} × {draftPhoto.height}
              </span>
            </div>
          </div>

          {/* 2. 选择归入的花卉图鉴槽位 */}
          <section className="mt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor="species-search"
                className="text-xs font-medium text-ink"
              >
                归入哪一页图鉴
              </label>
              {selectedSpecies ? (
                <span className="text-xs font-medium text-moss">
                  {existingSightingsCount > 0
                    ? `已选：${selectedSpecies.name}（第 ${existingSightingsCount + 1} 次遇见）`
                    : `将点亮 ${selectedSpecies.catalogNo} ${selectedSpecies.name}`}
                </span>
              ) : (
                <span className="text-xs text-ochre">必选</span>
              )}
            </div>

            <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
              阶段 3 接通 AI 识花后会自动帮你认出花名；现在可以先手动点选一页，把照片稳稳存进本地标本册。
            </p>

            <div className="relative mt-2.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.6}
              />
              <input
                id="species-search"
                type="text"
                value={speciesQuery}
                onChange={(e) => setSpeciesQuery(e.target.value)}
                placeholder="搜花名或科属，比如 樱花、山茶、蔷薇科"
                className="h-9 w-full rounded-lg border border-line-strong bg-paper pr-3 pl-8 text-xs text-ink placeholder:text-ink-muted/70 focus:border-moss focus:bg-sheet focus:outline-none"
              />
            </div>

            <div className="mt-2.5 grid max-h-40 grid-cols-3 gap-1.5 overflow-y-auto rounded-xl border border-line bg-paper/70 p-2 sm:grid-cols-4">
              {filteredSpecies.map((flower) => {
                const isSelected = flower.id === selectedSpeciesId;
                const isAlreadyLit = Boolean(
                  collection[flower.id]?.sightings.length
                );
                return (
                  <button
                    key={flower.id}
                    type="button"
                    onClick={() => {
                      setSelectedSpeciesId(flower.id);
                      setSaveError(null);
                    }}
                    className={`flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors ${
                      isSelected
                        ? "border-moss bg-moss text-sheet"
                        : "border-line bg-sheet text-ink hover:border-line-strong hover:bg-mount/70"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-ink/15"
                      style={{
                        backgroundColor: isSelected
                          ? "#FCFDF9"
                          : flower.colorSwatch,
                      }}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {flower.name}
                    </span>
                    {isSelected ? (
                      <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} />
                    ) : isAlreadyLit ? (
                      <span
                        title="已点亮"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-moss/70"
                      />
                    ) : null}
                  </button>
                );
              })}

              {filteredSpecies.length === 0 && (
                <p className="col-span-full py-4 text-center text-xs text-ink-muted">
                  精选 48 种里没找到“{speciesQuery}”，阶段 3 接通 AI 后会自动为你新开一页 EX 新发现。
                </p>
              )}
            </div>
          </section>

          {/* 3. 采集地：自动坐标 + 自定义地名 + 常用地名胶囊 */}
          <section className="mt-5 border-t border-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                <MapPin className="h-3.5 w-3.5 text-moss" strokeWidth={1.6} />
                <span>采集地（选填，供后续赏花地图落点）</span>
              </span>

              <div className="flex items-center gap-2">
                {coords && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoords(undefined);
                      setLocationStatus("已清除坐标（仅保留文字地名）");
                    }}
                    className="cursor-pointer text-[11px] text-ink-muted hover:text-clay"
                  >
                    清除坐标
                  </button>
                )}
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleLocateNow}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-line-strong bg-sheet px-2.5 text-[11px] font-medium text-ink transition-colors hover:bg-mount disabled:opacity-60"
                >
                  {locating ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <LocateFixed className="h-3 w-3 text-moss" strokeWidth={1.7} />
                  )}
                  <span>{locating ? "定位中…" : "获取当前定位"}</span>
                </button>
              </div>
            </div>

            {(coords || locationStatus) && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                {coords && (
                  <span className="rounded-md bg-mount px-2 py-0.5 font-medium text-moss tabular-nums">
                    {coords.source === "exif" ? "照片坐标" : "当前定位"} ·{" "}
                    {formatCoordinatesLabel(coords)}
                  </span>
                )}
                {locationStatus && <span>{locationStatus}</span>}
              </div>
            )}

            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <input
                type="text"
                value={city}
                onChange={(e) => {
                  userEditedCityRef.current = true;
                  setCity(e.target.value);
                }}
                placeholder="城市（如 杭州）"
                className="h-10 rounded-lg border border-line-strong bg-paper px-3 text-xs text-ink placeholder:text-ink-muted/70 focus:border-moss focus:bg-sheet focus:outline-none"
              />
              <input
                type="text"
                value={locationNote}
                onChange={(e) => {
                  userEditedPlaceRef.current = true;
                  setLocationNote(e.target.value);
                }}
                placeholder="你的地点称呼（如 图书馆东侧草坪）"
                className="col-span-2 h-10 rounded-lg border border-line-strong bg-paper px-3 text-xs text-ink placeholder:text-ink-muted/70 focus:border-moss focus:bg-sheet focus:outline-none"
              />
            </div>

            {/* 无感常用/附近地名胶囊 */}
            {placeSuggestions.length > 0 && (
              <div className="mt-2.5">
                <p className="mb-1.5 text-[11px] text-ink-muted">
                  常用地名（点一下直接填入）
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {placeSuggestions.map((item) => (
                    <button
                      key={item.locationNote}
                      type="button"
                      onClick={() => {
                        userEditedPlaceRef.current = true;
                        setLocationNote(item.locationNote);
                        if (item.city && !city.trim()) {
                          userEditedCityRef.current = true;
                          setCity(item.city);
                        }
                      }}
                      className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-line-strong bg-paper px-2.5 py-1 text-[11px] text-ink transition-colors hover:border-moss hover:bg-mount"
                    >
                      <span>{item.locationNote}</span>
                      {item.isNearby && (
                        <span className="text-[10px] font-medium text-moss">
                          附近
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 4. 自定义手记与细分品种注记 */}
          <section className="mt-5 border-t border-line pt-5">
            <label
              htmlFor="sighting-field-note"
              className="block text-xs font-medium text-ink"
            >
              留一句采集手记（选填）
            </label>
            <textarea
              id="sighting-field-note"
              rows={2}
              value={fieldNote}
              onChange={(e) => setFieldNote(e.target.value)}
              placeholder="比如：下课路过刚好起风，花瓣掉在肩膀上。赶路时也可以先留空，回头再补写。"
              className="mt-2 w-full resize-none rounded-lg border border-line-strong bg-paper px-3 py-2.5 text-xs leading-relaxed text-ink placeholder:text-ink-muted/70 focus:border-moss focus:bg-sheet focus:outline-none"
            />

            <div className="mt-3">
              <label
                htmlFor="sighting-cultivar"
                className="block text-[11px] text-ink-muted"
              >
                细分品种注记（选填，如 染井吉野樱、重瓣红茶花）
              </label>
              <input
                id="sighting-cultivar"
                type="text"
                value={cultivarNote}
                onChange={(e) => setCultivarNote(e.target.value)}
                placeholder="不确定的话留空即可"
                className="mt-1.5 h-9 w-full rounded-lg border border-line bg-paper px-3 text-xs text-ink placeholder:text-ink-muted/65 focus:border-moss focus:bg-sheet focus:outline-none"
              />
            </div>
          </section>

          {saveError && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-clay/30 bg-clay/8 px-3 py-2 text-xs text-clay"
            >
              {saveError}
            </p>
          )}
        </div>

        {/* 底部操作条 */}
        <div className="flex items-center justify-end gap-2.5 border-t border-line bg-sheet px-5 py-3.5 sm:px-6">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="inline-flex h-10 cursor-pointer items-center rounded-xl border border-line-strong bg-paper px-4 text-xs font-medium text-ink transition-colors hover:bg-mount disabled:opacity-50"
          >
            先不存
          </button>
          <button
            type="button"
            disabled={saving || !selectedSpecies}
            onClick={handleSubmit}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-moss px-5 text-xs font-medium text-sheet transition-colors hover:bg-moss-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{saving ? "正在入册…" : "收入标本册"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
