"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AiCandidate,
  AiSpeciesDraft,
  CollectedEntry,
  DevMockAiMode,
  FlowerIdentifyResult,
  FlowerSighting,
  FlowerSpecies,
  GeoPoint,
  MatchLevel,
} from "@/types/flower";
import type { CompressedFlowerPhoto } from "@/lib/image";
import {
  buildPlaceSuggestions,
  formatCoordinatesLabel,
  requestCurrentLocation,
  reverseGeocode,
} from "@/lib/location";
import { ReferencePhotoBadge } from "./ReferencePhotoBadge";

interface CaptureRecordModalProps {
  draftPhoto: CompressedFlowerPhoto;
  initialDate: string;
  initialCoords?: GeoPoint;
  autoTryGps?: boolean;
  preselectedSpeciesId?: string | null;
  activeMonth: number;
  devMockAiMode?: DevMockAiMode;
  devModelOverride?: string | null;
  allSpecies: FlowerSpecies[];
  collection: Record<string, CollectedEntry>;
  onReplacePhoto: () => void;
  onClose: () => void;
  onSave: (
    sighting: FlowerSighting,
    newCustomSpecies?: FlowerSpecies
  ) => Promise<void>;
}

const MATCH_LEVEL_META: Record<
  MatchLevel,
  { label: string; badgeClass: string }
> = {
  exact: {
    label: "特征吻合",
    badgeClass: "border-moss/30 bg-moss/12 text-moss",
  },
  close: {
    label: "形态相近",
    badgeClass: "border-ochre/35 bg-ochre/12 text-ochre",
  },
  possible: {
    label: "疑似参考",
    badgeClass: "border-line-strong bg-mount text-ink-muted",
  },
};

type IdentifyApiOutcome =
  | { ok: true; data: FlowerIdentifyResult }
  | { ok: false; code?: string; message: string }
  | { ok: "aborted" };

async function requestIdentifyApi(params: {
  imageDataUrl: string;
  capturedAt: string;
  city?: string;
  activeMonth: number;
  devMockAiMode: DevMockAiMode;
  devModelOverride?: string | null;
  signal?: AbortSignal;
}): Promise<IdentifyApiOutcome> {
  try {
    const res = await fetch("/api/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageDataUrl: params.imageDataUrl,
        context: {
          capturedAt: params.capturedAt,
          city: params.city || undefined,
          activeMonth: params.activeMonth,
        },
        mockMode:
          params.devMockAiMode !== "off" ? params.devMockAiMode : undefined,
        modelOverride: params.devModelOverride || undefined,
      }),
      signal: params.signal,
    });

    const data = (await res.json().catch(() => null)) as
      | FlowerIdentifyResult
      | { error?: string; errorCode?: string }
      | null;

    if (params.signal?.aborted) return { ok: "aborted" };

    if (!res.ok || !data || "error" in data || !("isFlower" in data)) {
      return {
        ok: false,
        code: data && "errorCode" in data ? data.errorCode : undefined,
        message:
          (data && "error" in data && data.error) ||
          "识花服务暂时没响应，请重试或直接手动选花。",
      };
    }

    return { ok: true, data };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: "aborted" };
    }
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: "请求识花接口时网络中断，请稍后重试或直接手动选花。",
    };
  }
}

export function CaptureRecordModal({
  draftPhoto,
  initialDate,
  initialCoords,
  autoTryGps = false,
  preselectedSpeciesId = null,
  activeMonth,
  devMockAiMode = "off",
  devModelOverride = null,
  allSpecies,
  collection,
  onReplacePhoto,
  onClose,
  onSave,
}: CaptureRecordModalProps) {
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string>(
    preselectedSpeciesId ?? ""
  );
  const [useAiUnlisted, setUseAiUnlisted] = useState(false);
  const [showOtherCandidates, setShowOtherCandidates] = useState(false);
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

  // AI 识花状态（若从某朵花详情页直接点“记录新一次遇见”，先保留预选花种，按需手动触发 AI）
  const [identifying, setIdentifying] = useState(!preselectedSpeciesId);
  const [aiResult, setAiResult] = useState<FlowerIdentifyResult | null>(null);
  const [aiError, setAiError] = useState<{
    code?: string;
    message: string;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const userEditedCityRef = useRef(false);
  const userEditedPlaceRef = useRef(false);
  const userEditedCultivarRef = useRef(false);
  const userPickedSpeciesRef = useRef(Boolean(preselectedSpeciesId));
  const cityRef = useRef(city);
  const capturedAtRef = useRef(capturedAt);
  const allSpeciesRef = useRef(allSpecies);

  useEffect(() => {
    cityRef.current = city;
  }, [city]);

  useEffect(() => {
    capturedAtRef.current = capturedAt;
  }, [capturedAt]);

  useEffect(() => {
    allSpeciesRef.current = allSpecies;
  }, [allSpecies]);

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
          // 现场拍花时若未授权定位，安静放行
        })
        .finally(() => {
          if (!cancelled) setLocating(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [initialCoords, autoTryGps]);

  const applyAiOutcome = useCallback(
    (result: FlowerIdentifyResult, forceApply: boolean) => {
      setAiResult(result);
      setAiError(null);
      setShowOtherCandidates(false);

      if (!result.isFlower) {
        if (forceApply || !userPickedSpeciesRef.current) {
          setSelectedSpeciesId("");
          setUseAiUnlisted(false);
        }
        return;
      }

      if (result.cultivarNote && !userEditedCultivarRef.current) {
        setCultivarNote(result.cultivarNote);
      }

      if (!forceApply && userPickedSpeciesRef.current) {
        return;
      }

      // 1) 命中 48 种预设且特征吻合（high）：自动选中该槽位
      if (result.matchedPresetId && result.confidence === "high") {
        setSelectedSpeciesId(result.matchedPresetId);
        setUseAiUnlisted(false);
        return;
      }

      // 2) 图鉴外新发现：先看本地是否已收录同名新发现，避免重复建页
      if (result.unlistedSpecies && result.confidence === "high") {
        const existingCustom = allSpeciesRef.current.find(
          (s) =>
            !s.isPreset &&
            s.name.trim().toLowerCase() ===
              result.unlistedSpecies!.name.trim().toLowerCase()
        );
        if (existingCustom) {
          setSelectedSpeciesId(existingCustom.id);
          setUseAiUnlisted(false);
        } else {
          setSelectedSpeciesId("");
          setUseAiUnlisted(true);
        }
        return;
      }

      // 3) 把握不高（medium / low）：留给用户从展开的 Top-3 候选里点选确认
      setUseAiUnlisted(false);
    },
    []
  );

  const runAiIdentification = useCallback(
    (forceApply: boolean) => {
      setIdentifying(true);
      setAiError(null);
      void requestIdentifyApi({
        imageDataUrl: draftPhoto.photoUrl,
        capturedAt: capturedAtRef.current,
        city: cityRef.current || undefined,
        activeMonth,
        devMockAiMode,
        devModelOverride,
      }).then((outcome) => {
        if (outcome.ok === "aborted") return;
        if (outcome.ok) {
          applyAiOutcome(outcome.data, forceApply);
        } else {
          setAiResult(null);
          setAiError({ code: outcome.code, message: outcome.message });
        }
        setIdentifying(false);
      });
    },
    [
      activeMonth,
      applyAiOutcome,
      devMockAiMode,
      devModelOverride,
      draftPhoto.photoUrl,
    ]
  );

  // 打开新照片时自动触发一次 AI 识花（80ms 轻量防抖，避免 React StrictMode 开发模式重复消耗额度）
  useEffect(() => {
    if (preselectedSpeciesId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void requestIdentifyApi({
        imageDataUrl: draftPhoto.photoUrl,
        capturedAt: capturedAtRef.current,
        city: cityRef.current || undefined,
        activeMonth,
        devMockAiMode,
        devModelOverride,
        signal: controller.signal,
      }).then((outcome) => {
        if (outcome.ok === "aborted") return;
        if (outcome.ok) {
          applyAiOutcome(outcome.data, false);
        } else {
          setAiResult(null);
          setAiError({ code: outcome.code, message: outcome.message });
        }
        setIdentifying(false);
      });
    }, 80);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    activeMonth,
    applyAiOutcome,
    devMockAiMode,
    devModelOverride,
    draftPhoto.photoUrl,
    preselectedSpeciesId,
  ]);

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

  const activeUnlistedDraft: AiSpeciesDraft | null =
    useAiUnlisted && aiResult?.isFlower && aiResult.unlistedSpecies
      ? aiResult.unlistedSpecies
      : null;

  const existingSightingsCount = selectedSpecies
    ? collection[selectedSpecies.id]?.sightings.length ?? 0
    : 0;

  const canSubmit = Boolean(selectedSpecies || activeUnlistedDraft);

  const matchedPresetSpecies = aiResult?.matchedPresetId
    ? allSpecies.find((s) => s.id === aiResult.matchedPresetId) ?? null
    : null;

  // 在「高把握」模式下，把除第 1 名外的相近候选（第 2、3 名）抽出来，供折叠后懒加载核对
  const secondaryCandidates = useMemo<AiCandidate[]>(() => {
    if (!aiResult?.isFlower || !aiResult.candidates?.length) return [];
    const primaryName =
      matchedPresetSpecies?.name ?? aiResult.unlistedSpecies?.name ?? "";
    const primaryId = matchedPresetSpecies?.id;
    return aiResult.candidates.filter((c, idx) => {
      if (idx === 0) {
        if (primaryId && c.matchedPresetId === primaryId) return false;
        if (primaryName && c.name === primaryName) return false;
      }
      return true;
    });
  }, [aiResult, matchedPresetSpecies]);

  function handleSelectCandidate(cand: AiCandidate) {
    const candSpecies = cand.matchedPresetId
      ? allSpecies.find((s) => s.id === cand.matchedPresetId)
      : null;

    if (candSpecies) {
      userPickedSpeciesRef.current = true;
      setSelectedSpeciesId(candSpecies.id);
      setUseAiUnlisted(false);
      setSaveError(null);
      return;
    }

    if (
      aiResult?.unlistedSpecies &&
      cand.name === aiResult.unlistedSpecies.name
    ) {
      userPickedSpeciesRef.current = true;
      setSelectedSpeciesId("");
      setUseAiUnlisted(true);
      setSaveError(null);
      return;
    }

    setSpeciesQuery(cand.name);
  }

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
    if (!selectedSpecies && !activeUnlistedDraft) {
      setSaveError("先选定一种花（或确认上方 AI 识别的新发现），再收入标本册。");
      return;
    }

    setSaving(true);
    setSaveError(null);

    try {
      let targetSpeciesId = selectedSpecies?.id ?? "";
      let newCustomSpecies: FlowerSpecies | undefined;

      if (!selectedSpecies && activeUnlistedDraft) {
        const slug = `extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        newCustomSpecies = {
          id: slug,
          catalogNo: "EX",
          name: activeUnlistedDraft.name,
          latinName: activeUnlistedDraft.latinName,
          family: activeUnlistedDraft.family,
          genus: activeUnlistedDraft.genus,
          season: activeUnlistedDraft.season,
          bloomPeriod: activeUnlistedDraft.bloomPeriod,
          bloomMonths: activeUnlistedDraft.bloomMonths,
          colorGroup: activeUnlistedDraft.colorGroup,
          colorSwatch: activeUnlistedDraft.colorSwatch,
          flowerLanguage: activeUnlistedDraft.flowerLanguage,
          hint: activeUnlistedDraft.hint,
          isPreset: false,
        };
        targetSpeciesId = newCustomSpecies.id;
      }

      const sighting: FlowerSighting = {
        id:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `sighting-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        speciesId: targetSpeciesId,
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

      await onSave(sighting, newCustomSpecies);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "保存失败，请稍后重试。"
      );
      setSaving(false);
    }
  }

  function renderCandidateRow(cand: AiCandidate, compact = false) {
    const candSpecies = cand.matchedPresetId
      ? allSpecies.find((s) => s.id === cand.matchedPresetId)
      : null;
    const isChosen = Boolean(
      (candSpecies && !useAiUnlisted && selectedSpeciesId === candSpecies.id) ||
        (useAiUnlisted && aiResult?.unlistedSpecies?.name === cand.name)
    );
    const levelMeta = MATCH_LEVEL_META[cand.matchLevel ?? "close"];

    return (
      <div
        key={`${cand.name}-${cand.matchedPresetId ?? "custom"}`}
        role="button"
        tabIndex={0}
        onClick={() => handleSelectCandidate(cand)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleSelectCandidate(cand);
          }
        }}
        className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
          isChosen
            ? "border-moss bg-moss/10"
            : "border-line-strong bg-sheet hover:border-moss hover:bg-mount/50"
        }`}
      >
        <ReferencePhotoBadge
          name={cand.name}
          latinName={cand.latinName || candSpecies?.latinName}
          compact={compact}
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-serif text-xs font-semibold text-ink">
              {cand.name}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] leading-none font-medium ${levelMeta.badgeClass}`}
            >
              {levelMeta.label}
            </span>
            {(cand.latinName || candSpecies?.latinName) && (
              <span className="truncate font-latin text-[11px] italic text-ink-muted">
                {cand.latinName || candSpecies?.latinName}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] leading-snug text-ink-muted">
            {cand.reason}
          </p>
        </div>

        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
            isChosen
              ? "bg-moss text-sheet"
              : "border border-line-strong bg-paper text-moss"
          }`}
        >
          {isChosen ? "已选定" : candSpecies ? "选这个" : "搜一下"}
        </span>
      </div>
    );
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

          {/* 2. AI 植物辨认区（Top-3 排序 + 植物博物分档 + 异步参考图核对） */}
          <section className="mt-4" aria-live="polite">
            {identifying ? (
              <div className="flex items-center gap-3 rounded-xl border border-line-strong bg-paper px-4 py-3.5">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-moss" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-ink">
                    {devMockAiMode !== "off"
                      ? "实验台模拟 AI 识花中…"
                      : "AI 正在细看花瓣、花蕊与叶片特征…"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    趁这几秒，你也可以顺手写下地点或手记。
                  </p>
                </div>
              </div>
            ) : aiError ? (
              <div className="rounded-xl border border-line-strong bg-paper px-4 py-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-ochre"
                      strokeWidth={1.7}
                    />
                    <div>
                      <p className="text-xs font-medium text-ink">
                        {aiError.code === "NOT_CONFIGURED"
                          ? "尚未连接视觉大模型 API"
                          : "这次 AI 识花没能跑通"}
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                        {aiError.message}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAiIdentification(true)}
                    className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-line-strong bg-sheet px-2.5 text-[11px] font-medium text-ink hover:bg-mount"
                  >
                    <RefreshCw className="h-3 w-3" strokeWidth={1.7} />
                    <span>重试</span>
                  </button>
                </div>
              </div>
            ) : aiResult ? (
              !aiResult.isFlower ? (
                /* 情形 A：非花卉照片的礼貌提醒 */
                <div className="rounded-xl border border-clay/35 bg-clay/5 px-4 py-3.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-clay"
                      strokeWidth={1.7}
                    />
                    <div>
                      <p className="text-xs font-medium text-clay">
                        这张照片看起来不太像花
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-ink">
                        {aiResult.nonFlowerMessage}
                      </p>
                      <p className="mt-1 text-[11px] text-ink-muted">
                        观察线索：{aiResult.visualClue}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={onReplacePhoto}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-moss px-3 text-xs font-medium text-sheet hover:bg-moss-hover"
                      >
                        <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.6} />
                        <span>换一张花照</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => runAiIdentification(true)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-line-strong bg-sheet px-3 text-xs text-ink hover:bg-mount"
                      >
                        <RefreshCw className="h-3 w-3" strokeWidth={1.7} />
                        <span>再认一次</span>
                      </button>
                    </div>
                    <span className="text-[10px] text-ink-muted tabular-nums">
                      {aiResult.meta.model} ·{" "}
                      {(aiResult.meta.latencyMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                </div>
              ) : aiResult.unlistedSpecies && !matchedPresetSpecies ? (
                /* 情形 B：图鉴外新发现（无流水号，附标准参考图核对 + 可展开相近候选） */
                <div
                  className={`rounded-xl border px-4 py-3.5 transition-colors ${
                    useAiUnlisted
                      ? "border-ochre bg-ochre/6"
                      : "border-line-strong bg-paper"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-ochre">
                        <Sparkles className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>发现图鉴外新花</span>
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] leading-none font-medium ${
                          MATCH_LEVEL_META[
                            aiResult.confidence === "high"
                              ? "exact"
                              : aiResult.confidence === "medium"
                                ? "close"
                                : "possible"
                          ].badgeClass
                        }`}
                      >
                        {
                          MATCH_LEVEL_META[
                            aiResult.confidence === "high"
                              ? "exact"
                              : aiResult.confidence === "medium"
                                ? "close"
                                : "possible"
                          ].label
                        }
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => runAiIdentification(true)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-ink-muted hover:text-ink"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>重认</span>
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-start gap-3">
                    <ReferencePhotoBadge
                      name={aiResult.unlistedSpecies.name}
                      latinName={aiResult.unlistedSpecies.latinName}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-serif text-base font-semibold text-ink">
                          {aiResult.unlistedSpecies.name}
                        </span>
                        <span className="font-latin text-xs italic text-ink-muted">
                          {aiResult.unlistedSpecies.latinName}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        {aiResult.unlistedSpecies.family} ·{" "}
                        {aiResult.unlistedSpecies.genus} · 花期{" "}
                        {aiResult.unlistedSpecies.bloomPeriod}
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink">
                        “{aiResult.unlistedSpecies.flowerLanguage}”
                      </p>
                    </div>
                  </div>

                  <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                    观察线索：{aiResult.visualClue}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        userPickedSpeciesRef.current = true;
                        setUseAiUnlisted(true);
                        setSelectedSpeciesId("");
                        setSaveError(null);
                      }}
                      className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
                        useAiUnlisted
                          ? "bg-ochre text-sheet"
                          : "border border-ochre/50 bg-sheet text-ochre hover:bg-ochre/10"
                      }`}
                    >
                      {useAiUnlisted && (
                        <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
                      )}
                      <span>
                        {useAiUnlisted
                          ? "已选定为「新发现」入册"
                          : "按「新发现」为它新开一页"}
                      </span>
                    </button>
                    <span className="text-[10px] text-ink-muted tabular-nums">
                      {aiResult.meta.model} ·{" "}
                      {(aiResult.meta.latencyMs / 1000).toFixed(1)}s
                    </span>
                  </div>

                  {secondaryCandidates.length > 0 && (
                    <div className="mt-3 border-t border-ochre/20 pt-2.5">
                      <button
                        type="button"
                        onClick={() => setShowOtherCandidates((v) => !v)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-ink"
                      >
                        {showOtherCandidates ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {showOtherCandidates
                            ? "收起相近候选"
                            : `查看其他 ${secondaryCandidates.length} 个相近候选`}
                        </span>
                      </button>
                      {showOtherCandidates && (
                        <div className="mt-2 space-y-1.5">
                          {secondaryCandidates.map((cand) =>
                            renderCandidateRow(cand, true)
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : aiResult.confidence !== "high" &&
                aiResult.candidates &&
                aiResult.candidates.length > 0 ? (
                /* 情形 C：把握不高，默认展开按把握排序的 Top-3 候选 + 异步标准参考图 */
                <div className="rounded-xl border border-ochre/45 bg-ochre/5 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ochre">
                      <Sparkles className="h-3.5 w-3.5" strokeWidth={1.7} />
                      <span>
                        按匹配度排出的 {aiResult.candidates.length}{" "}
                        个候选（可对照右侧参考图点选）
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => runAiIdentification(true)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-ink-muted hover:text-ink"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>重认</span>
                    </button>
                  </div>

                  <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
                    观察线索：{aiResult.visualClue}
                  </p>

                  <div className="mt-2.5 space-y-2">
                    {aiResult.candidates.map((cand) =>
                      renderCandidateRow(cand, false)
                    )}
                  </div>

                  <p className="mt-2 text-right text-[10px] text-ink-muted tabular-nums">
                    {aiResult.meta.model} ·{" "}
                    {(aiResult.meta.latencyMs / 1000).toFixed(1)}s
                  </p>
                </div>
              ) : matchedPresetSpecies ? (
                /* 情形 D：特征吻合（高把握）秒认预设花种 + 参考图对比 + 折叠第 2、3 名懒加载 */
                <div className="rounded-xl border border-moss/35 bg-moss/6 px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-moss">
                        <Sparkles className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>AI 认出是「{matchedPresetSpecies.name}」</span>
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] leading-none font-medium ${MATCH_LEVEL_META.exact.badgeClass}`}
                      >
                        {MATCH_LEVEL_META.exact.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => runAiIdentification(true)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-ink-muted hover:text-ink"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>重认</span>
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-start gap-3">
                    <ReferencePhotoBadge
                      name={matchedPresetSpecies.name}
                      latinName={matchedPresetSpecies.latinName}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-latin text-xs italic text-ink-muted">
                        {matchedPresetSpecies.latinName} ·{" "}
                        <span className="font-sans not-italic">
                          {matchedPresetSpecies.family}
                        </span>
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-ink">
                        观察线索：{aiResult.visualClue}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-ink-muted">
                    {secondaryCandidates.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowOtherCandidates((v) => !v)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-moss hover:underline"
                      >
                        {showOtherCandidates ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {showOtherCandidates
                            ? "收起相近候选"
                            : `查看其他 ${secondaryCandidates.length} 个相近候选`}
                        </span>
                      </button>
                    ) : (
                      <span>如果和参考图不像，直接在下面改选就行。</span>
                    )}
                    <span className="tabular-nums">
                      {aiResult.meta.model} ·{" "}
                      {(aiResult.meta.latencyMs / 1000).toFixed(1)}s
                    </span>
                  </div>

                  {/* 折叠展开后才渲染第 2、3 名，参考图按需懒加载不浪费请求 */}
                  {showOtherCandidates && secondaryCandidates.length > 0 && (
                    <div className="mt-2.5 space-y-1.5 border-t border-moss/20 pt-2.5">
                      {secondaryCandidates.map((cand) =>
                        renderCandidateRow(cand, true)
                      )}
                    </div>
                  )}
                </div>
              ) : null
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-line bg-paper px-4 py-2.5">
                <span className="text-xs text-ink-muted">
                  已为你预选当前图鉴页，也可以让 AI 帮忙核对一下品种。
                </span>
                <button
                  type="button"
                  onClick={() => runAiIdentification(false)}
                  className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-line-strong bg-sheet px-2.5 text-[11px] font-medium text-moss hover:bg-mount"
                >
                  <Sparkles className="h-3 w-3" strokeWidth={1.7} />
                  <span>AI 核对</span>
                </button>
              </div>
            )}
          </section>

          {/* 3. 选择归入的花卉图鉴槽位 */}
          <section className="mt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor="species-search"
                className="text-xs font-medium text-ink"
              >
                归入哪一页图鉴
              </label>
              {activeUnlistedDraft ? (
                <span className="text-xs font-medium text-ochre">
                  将新开「新发现 · {activeUnlistedDraft.name}」
                </span>
              ) : selectedSpecies ? (
                <span className="text-xs font-medium text-moss">
                  {existingSightingsCount > 0
                    ? `已选：${selectedSpecies.name}（第 ${existingSightingsCount + 1} 次遇见）`
                    : `将点亮 ${selectedSpecies.name}`}
                </span>
              ) : (
                <span className="text-xs text-ochre">请确认花种</span>
              )}
            </div>

            <div className="relative mt-2">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.6}
              />
              <input
                id="species-search"
                type="text"
                value={speciesQuery}
                onChange={(e) => setSpeciesQuery(e.target.value)}
                placeholder="搜花名或科属微调，比如 山茶、月季、菊科"
                className="h-9 w-full rounded-lg border border-line-strong bg-paper pr-3 pl-8 text-xs text-ink placeholder:text-ink-muted/70 focus:border-moss focus:bg-sheet focus:outline-none"
              />
            </div>

            <div className="mt-2.5 grid max-h-40 grid-cols-3 gap-1.5 overflow-y-auto rounded-xl border border-line bg-paper/70 p-2 sm:grid-cols-4">
              {filteredSpecies.map((flower) => {
                const isSelected =
                  !useAiUnlisted && flower.id === selectedSpeciesId;
                const isAlreadyLit = Boolean(
                  collection[flower.id]?.sightings.length
                );
                return (
                  <button
                    key={flower.id}
                    type="button"
                    onClick={() => {
                      userPickedSpeciesRef.current = true;
                      setSelectedSpeciesId(flower.id);
                      setUseAiUnlisted(false);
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
                  图鉴里没搜到“{speciesQuery}”。可以清空搜索词，或点上方「重认」让 AI 生成新发现页。
                </p>
              )}
            </div>
          </section>

          {/* 4. 采集地：自动坐标 + 自定义地名 + 常用地名胶囊 */}
          <section className="mt-5 border-t border-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                <MapPin className="h-3.5 w-3.5 text-moss" strokeWidth={1.6} />
                <span>采集地（选填，供赏花地图落点）</span>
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
                    <LocateFixed
                      className="h-3 w-3 text-moss"
                      strokeWidth={1.7}
                    />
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

          {/* 5. 自定义手记与细分品种注记 */}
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
                细分品种注记（选填，AI 识别后会自动预填）
              </label>
              <input
                id="sighting-cultivar"
                type="text"
                value={cultivarNote}
                onChange={(e) => {
                  userEditedCultivarRef.current = true;
                  setCultivarNote(e.target.value);
                }}
                placeholder="如 染井吉野樱、重瓣红茶花，不确定留空即可"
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
            disabled={saving || !canSubmit}
            onClick={handleSubmit}
            className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-5 text-xs font-medium text-sheet transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              activeUnlistedDraft
                ? "bg-ochre hover:opacity-90"
                : "bg-moss hover:bg-moss-hover"
            }`}
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {saving
                ? "正在入册…"
                : activeUnlistedDraft
                  ? "按新发现收入标本册"
                  : "收入标本册"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
