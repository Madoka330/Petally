"use client";

import { useCallback, useState } from "react";
import {
  CalendarClock,
  FlaskConical,
  FolderOpen,
  Loader2,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Sprout,
  Trash2,
  X,
} from "lucide-react";
import { DEV_SAMPLE_EXTRA_SPECIES, PRESET_FLOWERS } from "@/data/flowers";
import {
  clearHerbariumDb,
  saveCustomSpeciesToDb,
  saveSightingToDb,
} from "@/lib/db";
import { formatTodaySpecimenDate } from "@/lib/image";
import type {
  CollectedEntry,
  DevMockAiMode,
  FlowerSighting,
  FlowerSpecies,
} from "@/types/flower";

interface LocalTestPhoto {
  name: string;
  sizeKb: number;
  modifiedAt: number;
  url: string;
}

interface DevSandboxDrawerProps {
  realCollection: Record<string, CollectedEntry>;
  customSpecies: FlowerSpecies[];
  activeMonth: number;
  isMonthOverridden: boolean;
  inMapView?: boolean;
  devMockAiMode: DevMockAiMode;
  onSelectMockAiMode: (mode: DevMockAiMode) => void;
  devModelOverride: string | null;
  onSelectModelOverride: (model: string | null) => void;
  onSelectMonth: (month: number | null) => void;
  onFeedTestFile: (file: File) => Promise<void>;
  onDbChanged: (notice: string) => Promise<void>;
}

const MOCK_AI_MODES: { id: DevMockAiMode; label: string }[] = [
  { id: "off", label: "真实 API" },
  { id: "preset-high", label: "秒认预设花" },
  { id: "uncertain-candidates", label: "拿不准3候选" },
  { id: "unlisted-ex", label: "新发现 EX" },
  { id: "non-flower", label: "非花卉" },
];

const MOCK_CAMPUS_SPOTS = [
  { city: "杭州", locationNote: "图书馆东侧草坪", lat: 30.3025, lng: 120.0865 },
  { city: "杭州", locationNote: "图书馆东侧草坪", lat: 30.3027, lng: 120.0868 },
  { city: "杭州", locationNote: "南门林荫道", lat: 30.2998, lng: 120.0882 },
  { city: "杭州", locationNote: "月牙楼北侧花坛", lat: 30.3041, lng: 120.0849 },
  { city: "杭州", locationNote: "启真湖边步道", lat: 30.3016, lng: 120.0904 },
  { city: "苏州", locationNote: "独墅湖边小坡", lat: 31.2734, lng: 120.7365 },
  { city: "上海", locationNote: "徐家汇公园长廊", lat: 31.1995, lng: 121.4418 },
  { city: "南京", locationNote: "鸡鸣寺路坡道", lat: 32.0617, lng: 118.7966 },
];

const MOCK_NOTES = [
  "午饭后散步路过，阳光正好落在花瓣边上。",
  "一阵风吹过，空气里全是淡淡的草木香。",
  "刚下完一场小雨，花瓣上还挂着亮晶晶的水珠。",
  "蹲在花坛边拍了好几张，这一张光线最舒服。",
  "下课顺路拐过来一看，居然比昨天多开了好几朵。",
  "颜色比想象中柔和，傍晚的逆光特别耐看。",
];

/** 用 Canvas 生成一张轻巧的植物压片测试图（约 12~18 KB），方便撒花压测与直观预览 */
function generateMockSpecimenImage(
  species: FlowerSpecies,
  variantIndex = 0
): { photoUrl: string; thumbUrl: string } {
  const draw = (w: number, h: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#F6F7F2");
    grad.addColorStop(0.55, `${species.colorSwatch}48`);
    grad.addColorStop(1, "#EEF2EA");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const cx = w * (0.46 + (variantIndex % 3) * 0.04);
    const cy = h * (0.45 + ((variantIndex + 1) % 2) * 0.05);
    const r = Math.min(w, h) * 0.24;

    ctx.save();
    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5 + variantIndex * 0.4;
      ctx.beginPath();
      ctx.fillStyle = `${species.colorSwatch}B8`;
      ctx.arc(
        cx + Math.cos(angle) * r * 0.52,
        cy + Math.sin(angle) * r * 0.52,
        r * 0.58,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.beginPath();
    ctx.fillStyle = "#E9D38A";
    ctx.arc(cx, cy, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "rgba(26, 43, 34, 0.25)";
    ctx.lineWidth = Math.max(1, w / 400);
    const pad = w * 0.06;
    const mark = w * 0.04;
    ctx.beginPath();
    ctx.moveTo(pad, pad + mark);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + mark, pad);
    ctx.moveTo(w - pad - mark, h - pad);
    ctx.lineTo(w - pad, h - pad);
    ctx.lineTo(w - pad, h - pad - mark);
    ctx.stroke();

    ctx.fillStyle = "rgba(26, 43, 34, 0.65)";
    ctx.font = `italic ${Math.round(w * 0.032)}px Georgia, serif`;
    ctx.fillText(
      `${species.catalogNo} · ${species.latinName}`,
      pad,
      h - pad * 1.1
    );

    return canvas.toDataURL("image/jpeg", 0.8);
  };

  return {
    photoUrl: draw(800, 600),
    thumbUrl: draw(360, 270),
  };
}

export function DevSandboxDrawer({
  realCollection,
  customSpecies,
  activeMonth,
  isMonthOverridden,
  inMapView = false,
  devMockAiMode,
  onSelectMockAiMode,
  devModelOverride,
  onSelectModelOverride,
  onSelectMonth,
  onFeedTestFile,
  onDbChanged,
}: DevSandboxDrawerProps) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<LocalTestPhoto[]>([]);
  const [folderPath, setFolderPath] = useState("test-photos/");
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [apiStatus, setApiStatus] = useState<{
    configured: boolean;
    provider: string;
    model: string;
    availableModels?: Array<{
      id: string;
      displayName: string;
      description: string;
    }>;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const fetchTestPhotos = useCallback(async () => {
    setLoadingPhotos(true);
    try {
      const [photosRes, apiRes] = await Promise.all([
        fetch("/api/dev/test-photos", { cache: "no-store" }),
        fetch("/api/identify?listModels=1", { cache: "no-store" }),
      ]);
      if (photosRes.ok) {
        const data = (await photosRes.json()) as {
          folderPath?: string;
          files?: LocalTestPhoto[];
        };
        if (data.folderPath) setFolderPath(data.folderPath);
        setPhotos(data.files ?? []);
      }
      if (apiRes.ok) {
        const statusData = (await apiRes.json()) as {
          configured: boolean;
          provider: string;
          model: string;
          availableModels?: Array<{
            id: string;
            displayName: string;
            description: string;
          }>;
        };
        setApiStatus(statusData);
      }
    } catch {
      // ignore
    } finally {
      setLoadingPhotos(false);
    }
  }, []);

  async function handleFeedPhoto(photo: LocalTestPhoto) {
    setBusyAction(`feed-${photo.name}`);
    try {
      const res = await fetch(photo.url, { cache: "no-store" });
      if (!res.ok) return;
      const blob = await res.blob();
      const file = new File([blob], photo.name, {
        type: blob.type || "image/jpeg",
      });
      setOpen(false);
      await onFeedTestFile(file);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSeedPresets(count: number) {
    setBusyAction("seed-presets");
    try {
      const unlit = PRESET_FLOWERS.filter(
        (f) => !realCollection[f.id]?.sightings.length
      );
      const pool = unlit.length > 0 ? unlit : PRESET_FLOWERS;
      const picked = [...pool]
        .sort(() => Math.random() - 0.5)
        .slice(0, Math.min(count, pool.length));

      const today = formatTodaySpecimenDate();

      for (let i = 0; i < picked.length; i++) {
        const species = picked[i];
        const spot = MOCK_CAMPUS_SPOTS[i % MOCK_CAMPUS_SPOTS.length];
        const jitterLat = (Math.random() - 0.5) * 0.0008;
        const jitterLng = (Math.random() - 0.5) * 0.0008;
        const imgs = generateMockSpecimenImage(species, i);

        const sighting: FlowerSighting = {
          id: `dev-seed-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          speciesId: species.id,
          photoUrl: imgs.photoUrl,
          thumbUrl: imgs.thumbUrl,
          capturedAt: today,
          createdAt: Date.now() - i * 60_000,
          city: spot.city,
          locationNote: spot.locationNote,
          coordinates: {
            lat: Number((spot.lat + jitterLat).toFixed(6)),
            lng: Number((spot.lng + jitterLng).toFixed(6)),
            source: "manual",
          },
          fieldNote: MOCK_NOTES[i % MOCK_NOTES.length],
          cultivarNote: `${species.name}（创造模式测试样本）`,
        };
        await saveSightingToDb(sighting);
      }

      await onDbChanged(
        `创造模式：已随机点亮 ${picked.length} 朵精选花（自带模拟校园/多城市坐标与手记）`
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSpawnExtraSpecies() {
    setBusyAction("spawn-extra");
    try {
      const existingIds = new Set(customSpecies.map((s) => s.id));
      const nextTemplate = DEV_SAMPLE_EXTRA_SPECIES.find(
        (s) => !existingIds.has(s.id)
      );

      const nextIndex = customSpecies.length + 1;
      const catalogNo = `EX-${String(nextIndex).padStart(2, "0")}`;

      const species: FlowerSpecies = nextTemplate
        ? { ...nextTemplate, catalogNo }
        : {
            id: `ex-custom-${Date.now()}`,
            catalogNo,
            name: `野花标本 #${nextIndex}`,
            latinName: `Flora incognita sp. ${nextIndex}`,
            family: "植物园特藏",
            genus: "野花属",
            season: "summer",
            bloomPeriod: "5 月 – 9 月",
            bloomMonths: [5, 6, 7, 8, 9],
            colorGroup: "blue-purple",
            colorSwatch: "#7D95B8",
            flowerLanguage: "不期而遇的街角小彩蛋，为标本册写下新的一页。",
            hint: "图鉴外新发现的隐藏花卉。",
            isPreset: false,
          };

      await saveCustomSpeciesToDb(species);

      const imgs = generateMockSpecimenImage(species, nextIndex);
      const spot = MOCK_CAMPUS_SPOTS[nextIndex % MOCK_CAMPUS_SPOTS.length];
      await saveSightingToDb({
        id: `dev-ex-${Date.now()}`,
        speciesId: species.id,
        photoUrl: imgs.photoUrl,
        thumbUrl: imgs.thumbUrl,
        capturedAt: formatTodaySpecimenDate(),
        createdAt: Date.now(),
        city: spot.city,
        locationNote: spot.locationNote,
        coordinates: {
          lat: spot.lat,
          lng: spot.lng,
          source: "manual",
        },
        fieldNote: "在精选 48 花清单外撞见的小惊喜，自动新开了一页隐藏标本！",
      });

      await onDbChanged(
        `创造模式：已解锁图鉴外新发现 ${species.catalogNo}「${species.name}」！`
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddSecondEncounter() {
    setBusyAction("add-repeat");
    try {
      const litIds = Object.keys(realCollection);
      const targetSpecies =
        litIds.length > 0
          ? [...PRESET_FLOWERS, ...customSpecies].find(
              (s) => s.id === litIds[0]
            ) ?? PRESET_FLOWERS[0]
          : PRESET_FLOWERS[0];

      const existingCount =
        realCollection[targetSpecies.id]?.sightings.length ?? 0;
      const imgs = generateMockSpecimenImage(targetSpecies, existingCount + 1);
      const spot =
        MOCK_CAMPUS_SPOTS[(existingCount + 2) % MOCK_CAMPUS_SPOTS.length];

      await saveSightingToDb({
        id: `dev-repeat-${Date.now()}`,
        speciesId: targetSpecies.id,
        photoUrl: imgs.photoUrl,
        thumbUrl: imgs.thumbUrl,
        capturedAt: formatTodaySpecimenDate(),
        createdAt: Date.now(),
        city: spot.city,
        locationNote: spot.locationNote,
        coordinates: {
          lat: spot.lat,
          lng: spot.lng,
          source: "manual",
        },
        fieldNote: `第 ${existingCount + 1} 次遇见它，这次光线更透亮，可以试试在详情页切换封面！`,
        cultivarNote: `${targetSpecies.name} · 第 ${existingCount + 1} 帧`,
      });

      await onDbChanged(
        `创造模式：已为「${targetSpecies.name}」追加第 ${existingCount + 1} 次遇见记录`
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearAll() {
    setBusyAction("clear");
    try {
      await clearHerbariumDb();
      setConfirmClear(false);
      await onDbChanged("创造模式：已清空本地全部测试标本与新发现，回到 0 / 48。");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          void fetchTestPhotos();
        }}
        title="打开 MC 创造模式开发者实验台（仅本地开发可见）"
        className={`fixed right-3 z-30 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors sm:top-auto sm:right-5 sm:bottom-5 ${
          inMapView ? "top-[16.25rem]" : "bottom-20"
        } ${
          isMonthOverridden || devMockAiMode !== "off"
            ? "border-ochre bg-sheet text-ochre hover:bg-mount"
            : "border-line-strong bg-sheet/95 text-ink-muted hover:border-moss hover:text-ink"
        }`}
      >
        <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.7} />
        <span>实验台</span>
        {devMockAiMode !== "off" && (
          <span className="rounded bg-ochre/12 px-1.5 py-0.5 text-[10px]">
            模拟AI
          </span>
        )}
        {isMonthOverridden && (
          <span className="rounded bg-ochre/12 px-1.5 py-0.5 text-[10px] tabular-nums">
            {activeMonth}月
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="开发者实验台"
          className="fixed inset-0 z-50 flex justify-end bg-ink/35"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-sm flex-col border-l border-line-strong bg-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <FlaskConical
                  className="h-4 w-4 text-moss"
                  strokeWidth={1.7}
                />
                <div>
                  <h2 className="font-serif text-base font-semibold text-ink">
                    创造模式 · 实验台
                  </h2>
                  <p className="text-[11px] text-ink-muted">
                    仅本地开发可见，正式部署上线后自动隐藏
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="关闭实验台"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-mount hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {/* 1. 本地测试照片夹 */}
              <section>
                <div className="flex items-center justify-between">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                    <FolderOpen
                      className="h-3.5 w-3.5 text-moss"
                      strokeWidth={1.7}
                    />
                    <span>本地测试照片夹</span>
                  </h3>
                  <button
                    type="button"
                    disabled={loadingPhotos}
                    onClick={fetchTestPhotos}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-ink-muted hover:text-moss"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${loadingPhotos ? "animate-spin" : ""}`}
                    />
                    <span>刷新</span>
                  </button>
                </div>

                <p className="mt-1 break-all rounded-lg bg-paper px-2.5 py-1.5 font-mono text-[10px] text-ink-muted">
                  {folderPath}
                </p>

                {photos.length === 0 ? (
                  <div className="mt-2.5 rounded-xl border border-dashed border-line-strong bg-paper/70 px-3.5 py-4 text-xs leading-relaxed text-ink-muted">
                    目前文件夹还是空的。把手机拍的花照（JPG / PNG / WebP）放进上面的文件夹再点「刷新」，就能一键直喂测试（已被
                    `.gitignore` 保护，绝不上云）。
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {photos.map((photo) => (
                      <div
                        key={photo.name}
                        className="flex items-center gap-2.5 rounded-xl border border-line bg-paper p-2"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.url}
                          alt={photo.name}
                          className="h-11 w-11 shrink-0 rounded-lg border border-line object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-ink">
                            {photo.name}
                          </p>
                          <p className="text-[11px] text-ink-muted tabular-nums">
                            {photo.sizeKb} KB · 保留原始 EXIF
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleFeedPhoto(photo)}
                          className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg bg-moss px-2.5 text-[11px] font-medium text-sheet hover:bg-moss-hover disabled:opacity-50"
                        >
                          {busyAction === `feed-${photo.name}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            "直喂测试"
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 1.5 AI 识花模式与后端状态 */}
              <section className="border-t border-line pt-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                    <Sparkles
                      className="h-3.5 w-3.5 text-moss"
                      strokeWidth={1.7}
                    />
                    <span>AI 识花模式</span>
                  </h3>
                  {apiStatus && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        apiStatus.configured
                          ? "bg-moss/12 text-moss"
                          : "bg-ochre/12 text-ochre"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          apiStatus.configured ? "bg-moss" : "bg-ochre"
                        }`}
                      />
                      <span>
                        {apiStatus.configured ? "Key 已就绪" : "未填 Key"}
                      </span>
                    </span>
                  )}
                </div>

                {apiStatus && (
                  <p className="mt-1 text-[11px] text-ink-muted">
                    当前使用：{apiStatus.provider} ·{" "}
                    <code className="rounded bg-paper px-1 py-0.5 font-mono text-[10px] text-ink">
                      {devModelOverride || apiStatus.model}
                    </code>
                  </p>
                )}

                {/* 实时拉取当前 Gemini Key 支持的模型清单，一键免重启切换 */}
                {apiStatus?.configured &&
                  apiStatus.provider === "gemini" &&
                  apiStatus.availableModels &&
                  apiStatus.availableModels.length > 0 && (
                    <div className="mt-2.5">
                      <label
                        htmlFor="dev-gemini-model-select"
                        className="block text-[11px] text-ink-muted"
                      >
                        当前 Key 实时可用模型（点选即切，无需重启）：
                      </label>
                      <select
                        id="dev-gemini-model-select"
                        value={devModelOverride ?? ""}
                        onChange={(e) =>
                          onSelectModelOverride(e.target.value || null)
                        }
                        className="mt-1 h-8 w-full cursor-pointer rounded-lg border border-line-strong bg-paper px-2.5 text-[11px] text-ink focus:border-moss focus:bg-sheet focus:outline-none"
                      >
                        <option value="">
                          跟随 .env.local 默认（{apiStatus.model}）
                        </option>
                        {apiStatus.availableModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id} — {m.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                  选「真实 API」走 `.env.local` 里的模型；选下方模拟项可零费用测完 4 种界面分支。
                </p>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {MOCK_AI_MODES.map((m) => {
                    const active = devMockAiMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelectMockAiMode(m.id)}
                        className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                          active
                            ? m.id === "off"
                              ? "border-moss bg-moss text-sheet"
                              : "border-ochre bg-ochre text-sheet"
                            : "border-line bg-paper text-ink hover:border-line-strong hover:bg-mount"
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 2. 一键撒花生成器 */}
              <section className="border-t border-line pt-5">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                  <Sprout
                    className="h-3.5 w-3.5 text-moss"
                    strokeWidth={1.7}
                  />
                  <span>一键撒花器（模拟数据）</span>
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                  快速填充带经纬度与手记的测试标本，顺手验证双轨进度、常用地名胶囊、换封面和未来的赏花地图。
                </p>

                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleSeedPresets(8)}
                    className="flex min-h-10 w-full cursor-pointer items-center justify-between rounded-xl border border-line-strong bg-paper px-3.5 text-xs font-medium text-ink transition-colors hover:border-moss hover:bg-mount disabled:opacity-50"
                  >
                    <span>随机点亮 8 朵精选花（带多城坐标）</span>
                    {busyAction === "seed-presets" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-moss" />
                    ) : (
                      <PlusCircle className="h-3.5 w-3.5 text-moss" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleSpawnExtraSpecies}
                    className="flex min-h-10 w-full cursor-pointer items-center justify-between rounded-xl border border-line-strong bg-paper px-3.5 text-xs font-medium text-ink transition-colors hover:border-ochre hover:bg-mount disabled:opacity-50"
                  >
                    <span>解锁 1 朵图鉴外新发现（EX 隐藏款）</span>
                    {busyAction === "spawn-extra" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-ochre" />
                    ) : (
                      <PlusCircle className="h-3.5 w-3.5 text-ochre" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleAddSecondEncounter}
                    className="flex min-h-10 w-full cursor-pointer items-center justify-between rounded-xl border border-line-strong bg-paper px-3.5 text-xs font-medium text-ink transition-colors hover:border-moss hover:bg-mount disabled:opacity-50"
                  >
                    <span>追加 1 次重复遇见（测试换封面）</span>
                    {busyAction === "add-repeat" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-moss" />
                    ) : (
                      <PlusCircle className="h-3.5 w-3.5 text-moss" />
                    )}
                  </button>
                </div>
              </section>

              {/* 3. 月份时间机器 */}
              <section className="border-t border-line pt-5">
                <div className="flex items-center justify-between">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                    <CalendarClock
                      className="h-3.5 w-3.5 text-moss"
                      strokeWidth={1.7}
                    />
                    <span>月份时间机器（测「当季可寻」）</span>
                  </h3>
                  {isMonthOverridden && (
                    <button
                      type="button"
                      onClick={() => onSelectMonth(null)}
                      className="cursor-pointer text-[11px] font-medium text-moss hover:underline"
                    >
                      恢复真实月份
                    </button>
                  )}
                </div>

                <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map(
                    (month) => {
                      const active = activeMonth === month;
                      return (
                        <button
                          key={month}
                          type="button"
                          onClick={() => onSelectMonth(month)}
                          className={`h-8 cursor-pointer rounded-lg border text-xs tabular-nums transition-colors ${
                            active
                              ? "border-moss bg-moss font-medium text-sheet"
                              : "border-line bg-paper text-ink hover:border-line-strong hover:bg-mount"
                          }`}
                        >
                          {month} 月
                        </button>
                      );
                    }
                  )}
                </div>
              </section>

              {/* 4. 一键清空本地库 */}
              <section className="border-t border-line pt-5">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-clay">
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
                  <span>重置本地测试仓库</span>
                </h3>
                <p className="mt-1 text-[11px] text-ink-muted">
                  一键清干净当前浏览器里的全部 IndexedDB 标本与 EX 新发现，回到初始 0 / 48。
                </p>

                <div className="mt-3">
                  {confirmClear ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={handleClearAll}
                        className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center rounded-xl bg-clay px-3 text-xs font-medium text-sheet hover:opacity-90 disabled:opacity-50"
                      >
                        {busyAction === "clear" ? "正在清空…" : "确认清空全部数据"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-line-strong bg-paper px-3 text-xs text-ink hover:bg-mount"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-xl border border-clay/35 bg-clay/5 px-3 text-xs font-medium text-clay transition-colors hover:bg-clay/12"
                    >
                      清空本地全部标本数据
                    </button>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
