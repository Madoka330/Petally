import { SpecimenStage } from "@/components/SpecimenStage";

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      {/* 简洁页眉 */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8 sm:py-7">
        <div className="flex items-baseline gap-2.5">
          <span className="font-latin text-2xl font-semibold tracking-tight text-ink">
            Petally
          </span>
          <span className="text-xs text-ink-muted">植物标本手账</span>
        </div>

        <span className="rounded-full border border-line bg-sheet px-3 py-1 text-xs text-ink-muted tabular-nums">
          v0.1
        </span>
      </header>

      {/* 主体：手机单列自然流，桌面端呈“左文右纸”手账跨页感 */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-5 pt-2 pb-10 sm:px-8 sm:py-8">
        <div className="grid w-full grid-cols-1 items-center gap-10 md:grid-cols-12 md:gap-12">
          <div className="md:col-span-5">
            <h1 className="font-serif text-3xl leading-[1.35] font-semibold tracking-[-0.02em] text-ink sm:text-4xl">
              把路边偶遇的花，
              <br />
              做成一张标本卡。
            </h1>

            <p className="mt-4 max-w-[34ch] text-sm leading-7 text-ink-muted sm:text-[15px]">
              拍下或选一张花卉照片，交给视觉模型辨认它的中文名、拉丁学名、花期和脾气，留作一页安静的植物记录。
            </p>

            <div className="mt-7 border-t border-line pt-5">
              <dl className="space-y-2.5 text-xs text-ink-muted">
                <div className="flex items-baseline justify-between gap-4">
                  <dt>记录方式</dt>
                  <dd className="text-ink">手机实拍 / 相册选图</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt>卡片内容</dt>
                  <dd className="text-ink">花名、学名、特征与养护一句</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt>纸面原则</dt>
                  <dd className="text-ink">留白克制，花本身是主角</dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="md:col-span-7">
            <SpecimenStage />
          </div>
        </div>
      </main>

      {/* 朴素页脚 */}
      <footer className="mx-auto flex w-full max-w-5xl items-center justify-between border-t border-line/80 px-5 py-4 text-xs text-ink-muted sm:px-8">
        <span>Petally</span>
        <span>为日常路过的每一朵花留一页笔记</span>
      </footer>
    </div>
  );
}
