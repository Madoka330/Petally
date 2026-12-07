"use client";

import { useState } from "react";
import { BookOpen, Camera, ImagePlus, RotateCcw } from "lucide-react";

type SheetMode = "empty" | "sample";

export function SpecimenStage() {
  const [mode, setMode] = useState<SheetMode>("empty");
  const [notice, setNotice] = useState<string | null>(null);

  function handlePendingAction(source: "camera" | "album") {
    const label = source === "camera" ? "手机拍照" : "相册选图";
    setNotice(
      `${label}入口将在阶段 2 正式接通。现在这张标本纸已经搭好，可以先点下方的“看一张标本卡示例”感受识别结果的排版。`
    );
  }

  return (
    <section
      aria-label="花卉采集标本纸"
      className="animate-sheet-reveal flex flex-col gap-3"
    >
      <div className="rounded-xl border border-line bg-sheet p-4 sm:p-6">
        {/* 标本纸顶部页码与状态行 */}
        <div className="mb-4 flex items-center justify-between border-b border-line pb-3 text-xs text-ink-muted">
          <span className="font-latin text-sm italic tracking-wide text-ink">
            Herbarium Sheet
          </span>
          <span className="tabular-nums">
            {mode === "empty" ? "待采集 · 空白纸面" : "版式示例 · 非真实识别"}
          </span>
        </div>

        {mode === "empty" ? (
          <div>
            {/* 待采集照片装裱框：带四角几何定位线 */}
            <div className="relative flex aspect-[4/3] flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-mount/60 px-6 py-8 text-center">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 left-3 h-3 w-3 border-t border-l border-ink/35"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 right-3 h-3 w-3 border-t border-r border-ink/35"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 left-3 h-3 w-3 border-b border-l border-ink/35"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3 bottom-3 h-3 w-3 border-r border-b border-ink/35"
              />

              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-line-strong bg-sheet text-moss">
                <Camera className="h-5 w-5" strokeWidth={1.5} />
              </div>

              <p className="font-serif text-lg font-medium text-ink">
                放进一朵刚遇见的花
              </p>
              <p className="mt-1.5 max-w-[26ch] text-sm leading-relaxed text-ink-muted">
                花朵尽量居中、光线柔和，花瓣和叶片越清楚，辨认越准。
              </p>
            </div>

            {/* 手机单手友好的核心操作按钮 */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handlePendingAction("camera")}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-moss px-4 text-sm font-medium text-sheet transition-colors duration-200 hover:bg-moss-hover active:scale-[0.99]"
              >
                <Camera className="h-4 w-4" strokeWidth={1.6} />
                <span>拍一朵花</span>
              </button>

              <button
                type="button"
                onClick={() => handlePendingAction("album")}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line-strong bg-sheet px-4 text-sm font-medium text-ink transition-colors duration-200 hover:bg-mount active:scale-[0.99]"
              >
                <ImagePlus className="h-4 w-4" strokeWidth={1.6} />
                <span>从相册选图</span>
              </button>
            </div>

            {notice && (
              <p
                role="status"
                className="mt-3 rounded-lg border border-line bg-paper px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted"
              >
                {notice}
              </p>
            )}
          </div>
        ) : (
          <div>
            {/* 示例标本卡：诚实标明为版式示意 */}
            <div className="relative flex aspect-[4/3] flex-col items-center justify-center rounded-lg border border-line bg-mount/70 px-6 text-center">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 left-3 h-3 w-3 border-t border-l border-ink/30"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3 bottom-3 h-3 w-3 border-r border-b border-ink/30"
              />
              <p className="font-latin text-lg italic text-ink/75">
                Photo Mounting Frame
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                用户拍下的花朵照片会裱装在这里，成为整张卡片唯一的色彩中心
              </p>
            </div>

            <div className="mt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-ink">
                    山茶
                  </h2>
                  <p className="font-latin mt-0.5 text-base italic text-ink-muted">
                    Camellia japonica
                  </p>
                </div>
                <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-xs text-ochre">
                  山茶科 · 山茶属
                </span>
              </div>

              <p className="mt-4 text-sm leading-7 text-ink">
                厚实发亮的深绿革质叶配上一整朵层叠饱满的花瓣，冬天到早春最容易在公园墙角遇见它。花瓣摸起来带一点蜡质韧感，落花时常常整朵轻轻坠在地上，而不是零散飘开。
              </p>

              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-xs">
                <div>
                  <dt className="text-ink-muted">常见花期</dt>
                  <dd className="mt-1 font-medium text-ink tabular-nums">
                    1 月 – 4 月
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">养护一句话</dt>
                  <dd className="mt-1 font-medium text-ink">
                    喜散射光与微酸湿润土，怕积水暴晒
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}
      </div>

      {/* 切换按钮：低调放在标本纸外侧下方 */}
      <div className="flex items-center justify-between px-1 text-xs text-ink-muted">
        <span>
          {mode === "empty"
            ? "阶段 1 · 首页骨架已就绪"
            : "以上文字仅作版式参考"}
        </span>
        <button
          type="button"
          onClick={() => {
            setNotice(null);
            setMode(mode === "empty" ? "sample" : "empty");
          }}
          className="inline-flex min-h-10 -mr-2.5 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-2 font-medium text-moss underline decoration-moss/35 underline-offset-4 transition-colors hover:bg-mount/80 hover:text-moss-hover hover:decoration-moss"
        >
          {mode === "empty" ? (
            <>
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>看一张标本卡示例</span>
            </>
          ) : (
            <>
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>回到待采集纸面</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
